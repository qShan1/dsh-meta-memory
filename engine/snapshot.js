// 进程内记忆快照：聚合入口文件与主题分片、按 stat 指纹失效、写入后增量刷新。
// 快照与派生数据不落盘，可随时清空重建；Markdown 始终是唯一事实源。

import { createHash } from 'node:crypto'
import { closeSync, existsSync, fstatSync, lstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  MEMORY_FILE, SHARD_DIR, isHandoffTitle, sha1, parseSections, parseShard, shardNameOf, makeSection,
  MAX_MEMORY_FILE_BYTES, MAX_MEMORY_TOTAL_BYTES, MAX_MEMORY_SHARDS,
} from './format.js'
import { hasSymlinkPath, isLockHeld, withLockSync } from './fsutil.js'
import { journalPathOf, recoverJournal } from './journal.js'

export { MAX_MEMORY_FILE_BYTES, MAX_MEMORY_TOTAL_BYTES, MAX_MEMORY_SHARDS } from './format.js'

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
    return lstatSync(path, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

/** 有界读取普通文件：先看大小再分配缓冲，避免超大文件/半改文件把进程读爆。 */
function readTextFile(path, limitBytes) {
  let fd
  try {
    fd = openSync(path, 'r')
    const stat = fstatSync(fd)
    if (!stat.isFile()) return { text: '', bytes: 0, tooLarge: true }
    if (stat.size > limitBytes) return { text: '', bytes: stat.size, tooLarge: true }
    const buffer = Buffer.allocUnsafe(Math.max(0, stat.size))
    let offset = 0
    while (offset < buffer.length) {
      const read = readSync(fd, buffer, offset, buffer.length - offset, null)
      if (read <= 0) break
      offset += read
    }
    return { text: buffer.subarray(0, offset).toString('utf8'), bytes: offset, tooLarge: false }
  } catch {
    return { text: '', bytes: 0, error: true }
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch { /* 忽略 */ }
    }
  }
}

function blockedMemory(root, reason = 'symlink') {
  const rootPath = join(root, MEMORY_FILE)
  return Object.freeze({
    exists: false,
    path: rootPath,
    text: '',
    sections: [],
    chars: 0,
    totalLines: 0,
    updatedAt: 0,
    revision: sha1(''),
    unreadable: true,
    blocked: reason,
    layout: 'blocked',
    rootText: '',
  })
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
  let unreadable = false
  if (rootStat !== undefined && rootStat.isSymbolicLink()) { unreadable = true; rootStat = undefined }
  if (dirStat !== undefined && dirStat.isSymbolicLink()) { unreadable = true; dirStat = undefined }
  const dirExists = dirStat !== undefined && dirStat.isDirectory()
  let rootText = ''
  if (rootStat !== undefined && rootStat.isFile()) {
    if (rootStat.size > MAX_MEMORY_FILE_BYTES) {
      unreadable = true
    } else {
      const read = readTextFile(rootPath, MAX_MEMORY_FILE_BYTES)
      if (read.error || read.tooLarge) unreadable = true
      else rootText = read.text
    }
  } else if (rootStat !== undefined) {
    unreadable = true
  }
  let shardNames = []
  if (dirExists) {
    try {
      const entries = readdirSync(dirPath, { withFileTypes: true })
      if (entries.some((entry) => entry.isSymbolicLink() && entry.name.endsWith('.md') && !entry.name.startsWith('.'))) unreadable = true
      shardNames = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort(byShardName)
      if (shardNames.length > MAX_MEMORY_SHARDS) {
        unreadable = true
        shardNames = shardNames.slice(0, MAX_MEMORY_SHARDS)
      }
    } catch {
      unreadable = true
    }
  }
  let totalBytes = Buffer.byteLength(rootText, 'utf8')
  const shardFiles = []
  for (const name of shardNames) {
    const path = join(dirPath, name)
    try {
      const stat = lstatSync(path)
      if (stat.isSymbolicLink()) { unreadable = true; continue }
      if (!stat.isFile()) continue
      if (stat.size > MAX_MEMORY_FILE_BYTES || totalBytes + stat.size > MAX_MEMORY_TOTAL_BYTES) {
        unreadable = true
        continue
      }
      const read = readTextFile(path, MAX_MEMORY_FILE_BYTES)
      if (read.error || read.tooLarge) { unreadable = true; continue }
      if (totalBytes + read.bytes > MAX_MEMORY_TOTAL_BYTES) { unreadable = true; continue }
      totalBytes += read.bytes
      shardFiles.push({ name, text: read.text, stat })
    } catch {
      unreadable = true
    }
  }
  // 迁移中断兜底：入口仍是旧版且 hash 对得上时，忽略 journal 中尚未搬家完成的分片。
  let skipFiles = null
  if (dirExists && shardFiles.length > 0) {
    try {
      const journalPath = join(dirPath, JOURNAL)
      const journalStat = lstatSync(journalPath)
      if (journalStat.isFile() && !journalStat.isSymbolicLink() && journalStat.size <= MAX_MEMORY_FILE_BYTES) {
        const journalRead = readTextFile(journalPath, MAX_MEMORY_FILE_BYTES)
        if (!journalRead.error && !journalRead.tooLarge) {
          const journal = JSON.parse(journalRead.text)
          if (journal?.op === 'migrate' && journal.legacyRevision === sha1(rootText) && Array.isArray(journal.files)) skipFiles = new Set(journal.files)
        }
      }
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
  if (files.length > MAX_MEMORY_SHARDS) return null
  let totalBytes = Buffer.byteLength(rootText, 'utf8')
  if (totalBytes > MAX_MEMORY_TOTAL_BYTES) return null
  for (const file of files) {
    const bytes = Buffer.byteLength(file.text, 'utf8')
    if (bytes > MAX_MEMORY_FILE_BYTES || totalBytes + bytes > MAX_MEMORY_TOTAL_BYTES) return null
    totalBytes += bytes
  }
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
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  // 入口文件、目录或其下路径是符号链接时一律不跟随，按不可读处理；避免借项目记忆读取项目外文件。
  if (hasSymlinkPath(root, rootPath) || hasSymlinkPath(root, dirPath)) return blockedMemory(root, 'symlink')
  if (existsSync(journalPathOf(root)) && hasSymlinkPath(root, journalPathOf(root)) === false) recoverPendingJournal(root)
  const memory = currentSnapshot(rootPath, dirPath)
  if (memory !== null) return memory
  return buildMemory(root, rootPath, dirPath, statOf(rootPath), statOf(dirPath))
}

/** 取某个条目的正文（不存在返回 null）。冷读只读入口与目标分片，找不到再回退全量聚合。 */
export function getSection(root, title) {
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  if (hasSymlinkPath(root, rootPath) || hasSymlinkPath(root, dirPath)) return null
  const memory = currentSnapshot(rootPath, dirPath)
  const match = (section) => section.title === title || (isHandoffTitle(title) && isHandoffTitle(section.title))
  if (memory !== null) return memory.sections.find(match) ?? null
  if (hasSymlinkPath(root, rootPath) === false) {
    try {
      const rootStat = lstatSync(rootPath)
      if (rootStat.isFile() && rootStat.size <= MAX_MEMORY_FILE_BYTES) {
        const read = readTextFile(rootPath, MAX_MEMORY_FILE_BYTES)
        if (!read.error && !read.tooLarge) {
          const fromRoot = parseSections(read.text).find(match)
          if (fromRoot !== undefined) return makeSection(fromRoot.title, fromRoot.body, MEMORY_FILE)
        }
      }
    } catch { /* 入口不存在或不可读，继续找分片 */ }
  }
  const name = shardNameOf(title)
  const targetPath = join(dirPath, name)
  if (hasSymlinkPath(root, targetPath) === false) {
    try {
      const stat = lstatSync(targetPath)
      if (stat.isFile() && stat.size <= MAX_MEMORY_FILE_BYTES) {
        const read = readTextFile(targetPath, MAX_MEMORY_FILE_BYTES)
        if (!read.error && !read.tooLarge) {
          const parsed = parseShard(read.text, name)
          if (match({ title: parsed.title })) return makeSection(parsed.title, parsed.body, `${SHARD_DIR}/${name}`)
        }
      }
    } catch { /* 目标分片不存在，回退全量扫描 */ }
  }
  return readMemory(root).sections.find(match) ?? null
}