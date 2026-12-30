// 进程内记忆快照：聚合入口文件与主题分片、按 stat 指纹失效、写入后增量刷新。
// 快照与派生数据不落盘，可随时清空重建；Markdown 始终是唯一事实源。

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MEMORY_FILE, SHARD_DIR, isHandoffTitle, sha1, parseSections, parseShard, shardNameOf, makeSection } from './format.js'
import { isLockHeld, withLockSync } from './fsutil.js'
import { journalPathOf, recoverJournal } from './journal.js'

// rootEntryPath → { rootMeta, dirMeta, memory, fileStats, hadDir, rootText, shards }。
const memoryCache = new Map()
const MEMORY_CACHE_LIMIT = 64
const JOURNAL = '.journal.json'

export function clearMemoryCache() {
  memoryCache.clear()
}

/** 丢弃单个项目的快照（根目录或完整入口路径均可传入）。 */
export function invalidateMemory(root) {
  const value = String(root ?? '')
  if (value.endsWith(MEMORY_FILE)) memoryCache.delete(value)
  else memoryCache.delete(join(value, MEMORY_FILE))
}

// 进程内快照按最近使用顺序保留，超出上限时淘汰最旧项目，避免长期运行持续占用内存。
function rememberSnapshot(rootPath, entry) {
  memoryCache.delete(rootPath)
  memoryCache.set(rootPath, entry)
  if (memoryCache.size <= MEMORY_CACHE_LIMIT) return
  for (const key of [...memoryCache.keys()]) {
    if (memoryCache.size <= MEMORY_CACHE_LIMIT) break
    if (key !== rootPath) memoryCache.delete(key)
  }
}

const metaOf = (stat) => (stat === undefined ? null : { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs })
const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })
const byShardName = (a, b) => collator.compare(a, b)
const sameMeta = (stat, meta) => (stat === undefined
  ? meta === null
  : meta !== null && stat.size === meta.size && stat.mtimeMs === meta.mtimeMs && stat.ctimeMs === meta.ctimeMs)

function statOf(path) {
  try {
    return statSync(path, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

function verifyShardStats(dirPath, fileStats) {
  // 目录 mtime 已由调用方校验；这里只需逐个核对已知分片的 stat，捕获原地改写。
  for (const [name, meta] of fileStats) {
    if (!sameMeta(statOf(join(dirPath, name)), meta)) return false
  }
  return true
}

function assembleMemory(rootPath, rootText, shardFiles, skipFiles, rootStat, dirStat, unreadable) {
  const dirExists = dirStat !== undefined && dirStat.isDirectory()
  const included = skipFiles === null ? shardFiles : shardFiles.filter((file) => !skipFiles.has(file.name))
  const rootSections = parseSections(rootText).map((section) => ({
    ...section,
    source: MEMORY_FILE,
    updatedAt: rootStat?.mtimeMs ?? 0,
  }))
  const shardSections = included.map((file) => {
    const parsed = parseShard(file.text, file.name)
    return makeSection(parsed.title, parsed.body, `${SHARD_DIR}/${file.name}`, file.stat?.mtimeMs ?? 0)
  })
  const sections = [...rootSections, ...shardSections]
  const hasRootTopics = rootSections.some((section) => !isHandoffTitle(section.title))
  const text = shardFiles.length === 0 ? rootText : [rootText, ...included.map((file) => file.text)].filter((part) => part !== '').join('\n')
  const exists = rootStat !== undefined || shardFiles.length > 0
  const updatedAt = Math.max(rootStat?.mtimeMs ?? 0, ...included.map((file) => file.stat.mtimeMs))
  const layout = !exists ? 'missing' : hasRootTopics ? 'legacy' : (shardFiles.length > 0 || dirExists) ? 'multi' : 'entry'
  const memory = Object.freeze({
    exists,
    path: rootPath,
    text,
    sections,
    chars: sections.reduce((sum, section) => sum + section.title.length + section.body.length, 0),
    totalLines: sections.reduce((sum, section) => sum + section.lines, 0),
    updatedAt,
    revision: createHash('sha1').update(text).digest('hex').slice(0, 12),
    unreadable,
    layout,
    rootText,
  })
  const fileStats = dirExists ? new Map(included.map((file) => [file.name, metaOf(file.stat)])) : null
  const shards = new Map(shardFiles.map((file) => [file.name, { text: file.text, stat: file.stat }]))
  rememberSnapshot(rootPath, { rootMeta: metaOf(rootStat), dirMeta: metaOf(dirStat), memory, fileStats, hadDir: dirExists, rootText, shards })
  return memory
}

function buildMemory(root, rootPath, dirPath, rootStat, dirStat) {
  const dirExists = dirStat !== undefined && dirStat.isDirectory()
  let rootText = ''
  let unreadable = false
  if (rootStat !== undefined) {
    try {
      rootText = readFileSync(rootPath, 'utf8')
    } catch {
      unreadable = true
    }
  }
  let shardNames = []
  if (dirExists) {
    try {
      shardNames = readdirSync(dirPath, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort(byShardName)
    } catch {
      unreadable = true
    }
  }
  const shardFiles = []
  for (const name of shardNames) {
    const path = join(dirPath, name)
    try {
      const stat = statOf(path)
      if (stat === undefined) continue
      shardFiles.push({ name, text: readFileSync(path, 'utf8'), stat })
    } catch {
      unreadable = true
    }
  }
  // 迁移中断兜底：入口仍是旧版且 hash 对得上时，忽略 journal 中尚未搬家完成的分片。
  let skipFiles = null
  if (dirExists && shardFiles.length > 0) {
    try {
      const journal = JSON.parse(readFileSync(join(dirPath, JOURNAL), 'utf8'))
      if (journal?.op === 'migrate' && journal.legacyRevision === sha1(rootText) && Array.isArray(journal.files)) skipFiles = new Set(journal.files)
    } catch { /* 无 journal 或已清理 */ }
  }
  return assembleMemory(rootPath, rootText, shardFiles, skipFiles, rootStat, dirStat, unreadable)
}

/** 本进程写入后增量刷新快照，避免重读全部分片；失败时回退为整目录重建。 */
export function refreshAfterWrite(root, change) {
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  const cached = memoryCache.get(rootPath)
  if (cached === undefined || cached.shards === undefined) return null
  const rootText = change.rootText !== undefined ? change.rootText : cached.rootText
  const shards = new Map(cached.shards)
  for (const item of change.shards ?? []) {
    if (item.text === null) shards.delete(item.name)
    else {
      const stat = statOf(join(dirPath, item.name))
      shards.set(item.name, { text: item.text, stat: stat ?? { size: item.text.length, mtimeMs: Date.now(), ctimeMs: Date.now() } })
    }
  }
  const files = [...shards.entries()].map(([name, value]) => ({ name, text: value.text, stat: value.stat })).sort((a, b) => byShardName(a.name, b.name))
  const rootStat = statOf(rootPath)
  const dirStat = statOf(dirPath)
  try {
    return assembleMemory(rootPath, rootText, files, null, rootStat, dirStat, cached.memory.unreadable)
  } catch {
    return null
  }
}

export function revisionAfterWrite(root, change) {
  const memory = refreshAfterWrite(root, change)
  if (memory !== null) return memory.revision
  invalidateMemory(root)
  return readMemory(root).revision
}

/** 校验入口/目录元数据并返回仍然有效的快照；失效或需要重建时返回 null。 */
function currentSnapshot(rootPath, dirPath) {
  const cached = memoryCache.get(rootPath)
  if (cached === undefined) return null
  const rootStat = statOf(rootPath)
  if (!sameMeta(rootStat, cached.rootMeta)) return null
  const dirStat = statOf(dirPath)
  if (!cached.hadDir) {
    if (dirStat !== undefined) return null
    rememberSnapshot(rootPath, cached)
    return cached.memory
  }
  if (!sameMeta(dirStat, cached.dirMeta)) return null
  if (cached.fileStats !== null && !verifyShardStats(dirPath, cached.fileStats)) return null
  rememberSnapshot(rootPath, cached)
  return cached.memory
}

/** 读取路径遇到残留 journal 时尝试恢复（未持锁时加锁重试；失败不影响本次读取）。 */
function recoverPendingJournal(root) {
  if (isLockHeld(root)) return false
  try {
    return withLockSync(root, () => {
      const result = recoverJournal(root)
      if (result.recovered) invalidateMemory(root)
      return result.recovered
    })
  } catch {
    return false
  }
}

/** 读项目记忆（多文件聚合；不存在返回 exists:false；进程内快照按入口+目录元数据失效）。 */
export function readMemory(root) {
  if (existsSync(journalPathOf(root))) recoverPendingJournal(root)
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  const memory = currentSnapshot(rootPath, dirPath)
  if (memory !== null) return memory
  return buildMemory(root, rootPath, dirPath, statOf(rootPath), statOf(dirPath))
}

/** 取某个条目的正文（不存在返回 null）。冷读只读入口与目标分片，找不到再回退全量聚合。 */
export function getSection(root, title) {
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  const memory = currentSnapshot(rootPath, dirPath)
  const match = (section) => section.title === title || (isHandoffTitle(title) && isHandoffTitle(section.title))
  if (memory !== null) return memory.sections.find(match) ?? null
  try {
    const fromRoot = parseSections(readFileSync(rootPath, 'utf8')).find(match)
    if (fromRoot !== undefined) return makeSection(fromRoot.title, fromRoot.body, MEMORY_FILE)
  } catch { /* 入口不存在或不可读，继续找分片 */ }
  const name = shardNameOf(title)
  try {
    const parsed = parseShard(readFileSync(join(dirPath, name), 'utf8'), name)
    if (match({ title: parsed.title })) return makeSection(parsed.title, parsed.body, `${SHARD_DIR}/${name}`)
  } catch { /* 目标分片不存在，回退全量扫描 */ }
  return readMemory(root).sections.find(match) ?? null
}