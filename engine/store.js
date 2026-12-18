// 多文件记忆存储：入口 <项目根>/PROJECT_MEMORY.md（接手区）+ 主题分片 <项目根>/.projectmemory/*.md。
//
// Markdown 是唯一事实源；进程内快照与检索索引都是派生数据，可随时丢弃重建。
// 旧单文件仍可读，首次写入或显式调用 migrateLegacyMemory 时迁移；迁移失败不改动原文件。
// 写入：跨进程锁（系统临时目录）+ 临时文件 + 原子替换，多文件变更失败时回滚。

import { createHash, randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const MEMORY_FILE = 'PROJECT_MEMORY.md'
export const SHARD_DIR = '.projectmemory'
export const HANDOFF_TITLE = '接手'
export const MAX_BODY_CHARS = 8000

const H2 = /^##\s+(.+?)\s*$/
const H1 = /^#\s+(.+?)\s*$/
const JOURNAL = '.journal.json'
const SWEEP_EVERY = 256

// rootEntryPath → { key, memory, fileStats }。key 是入口文件与分片目录的 stat 指纹。
const memoryCache = new Map()
let sweepCounter = 0

export function clearMemoryCache() {
  memoryCache.clear()
}

const sha1 = (text, len = 12) => createHash('sha1').update(String(text)).digest('hex').slice(0, len)
const nl = (text) => String(text ?? '').replace(/\r\n/g, '\n')
const metaOf = (stat) => (stat === undefined ? null : { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs })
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

const SECRET_PATTERNS = [
  { name: '密钥/令牌', re: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bap]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{12,})\b/ },
  { name: '口令/密钥', re: /(?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*['"]?[^\s'"]{4,}/i },
  { name: '口令/密钥', re: /(?:密码|口令|密钥|令牌)\s*[:：=]\s*\S{3,}/ },
  { name: '私钥', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'Bearer 令牌', re: /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/=-]{12,}/i },
  { name: '内网地址', re: /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/ },
]

/** 扫敏感信息，返回命中类别（空数组=干净）。 */
export function scanSecrets(text) {
  const hits = []
  const source = String(text ?? '')
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(source) && !hits.includes(name)) hits.push(name)
  }
  return hits
}

/** 把 Markdown 切成 `## 标题` 条目；条目外的一级标题与空行忽略。 */
export function parseSections(text) {
  const out = []
  let current = null
  const flush = () => {
    if (current === null) return
    const body = current.lines.join('\n').trim()
    out.push({ title: current.title, body, lines: body === '' ? 0 : body.split('\n').length, chars: body.length })
    current = null
  }
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = H2.exec(line)
    if (m !== null) {
      flush()
      current = { title: m[1].trim(), lines: [] }
      continue
    }
    if (current !== null) current.lines.push(line)
  }
  flush()
  return out
}

/** 解析单个主题分片：首个非空 `# 标题` 作为标题，其余为正文；缺标题时退回文件名。 */
export function parseShard(text, name = '') {
  const lines = nl(text).split('\n')
  let index = 0
  while (index < lines.length && lines[index].trim() === '') index += 1
  const m = index < lines.length ? H1.exec(lines[index]) : null
  if (m !== null) return { title: m[1].trim(), body: lines.slice(index + 1).join('\n').trim() }
  return { title: String(name).replace(/\.md$/i, ''), body: lines.join('\n').trim() }
}

/** 主题标题 → 稳定、无路径穿越的分片文件名（标题 + 短哈希）。 */
export function shardNameOf(title) {
  let base = String(title).replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, '-').replace(/^[. -]+|[. -]+$/g, '').slice(0, 48)
  if (base === '') base = 'topic'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = `t-${base}`
  return `${base}-${sha1(title, 8)}.md`
}

export function shardPathOf(root, title) {
  return join(root, SHARD_DIR, shardNameOf(title))
}

function renderShard(title, body) {
  const clean = nl(body).trim()
  return clean === '' ? `# ${title}\n` : `# ${title}\n\n${clean}\n`
}

function makeSection(title, body, source) {
  const clean = nl(body).trim()
  return { title, body: clean, lines: clean === '' ? 0 : clean.split('\n').length, chars: clean.length, source }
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
  const rootSections = parseSections(rootText).map((section) => ({ ...section, source: MEMORY_FILE }))
  const shardSections = included.map((file) => {
    const parsed = parseShard(file.text, file.name)
    return makeSection(parsed.title, parsed.body, `${SHARD_DIR}/${file.name}`)
  })
  const sections = [...rootSections, ...shardSections]
  const hasRootTopics = rootSections.some((section) => section.title !== HANDOFF_TITLE)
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
  memoryCache.set(rootPath, { rootMeta: metaOf(rootStat), dirMeta: metaOf(dirStat), memory, fileStats, hadDir: dirExists, rootText, shards })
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
        .sort()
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
function refreshAfterWrite(root, change) {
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
  const files = [...shards.entries()].map(([name, value]) => ({ name, text: value.text, stat: value.stat })).sort((a, b) => a.name.localeCompare(b.name))
  const rootStat = statOf(rootPath)
  const dirStat = statOf(dirPath)
  try {
    return assembleMemory(rootPath, rootText, files, null, rootStat, dirStat, cached.memory.unreadable)
  } catch {
    return null
  }
}

function revisionAfterWrite(root, change) {
  const memory = refreshAfterWrite(root, change)
  if (memory !== null) return memory.revision
  memoryCache.delete(join(root, MEMORY_FILE))
  return readMemory(root).revision
}

/** 校验入口/目录元数据并返回仍然有效的快照；失效或需要重建时返回 null。 */
function currentSnapshot(rootPath, dirPath) {
  const cached = memoryCache.get(rootPath)
  if (cached === undefined) return null
  const rootStat = statOf(rootPath)
  if (!sameMeta(rootStat, cached.rootMeta)) return null
  if (!cached.hadDir) {
    if (++sweepCounter % SWEEP_EVERY !== 0) return cached.memory
    return statOf(dirPath) === undefined ? cached.memory : null
  }
  const dirStat = statOf(dirPath)
  if (!sameMeta(dirStat, cached.dirMeta)) return null
  if (cached.fileStats !== null && ++sweepCounter % SWEEP_EVERY === 0 && !verifyShardStats(dirPath, cached.fileStats)) return null
  return cached.memory
}

/** 读项目记忆（多文件聚合；不存在返回 exists:false；进程内快照按入口+目录元数据失效）。 */
export function readMemory(root) {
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
  if (memory !== null) return memory.sections.find((section) => section.title === title) ?? null
  try {
    const fromRoot = parseSections(readFileSync(rootPath, 'utf8')).find((section) => section.title === title)
    if (fromRoot !== undefined) return makeSection(fromRoot.title, fromRoot.body, MEMORY_FILE)
  } catch { /* 入口不存在或不可读，继续找分片 */ }
  const name = shardNameOf(title)
  try {
    const parsed = parseShard(readFileSync(join(dirPath, name), 'utf8'), name)
    if (parsed.title === title) return makeSection(parsed.title, parsed.body, `${SHARD_DIR}/${name}`)
  } catch { /* 目标分片不存在，回退全量扫描 */ }
  return readMemory(root).sections.find((section) => section.title === title) ?? null
}

function sectionRange(lines, title) {
  const start = lines.findIndex((line) => {
    const m = H2.exec(line)
    return m !== null && m[1].trim() === title
  })
  if (start === -1) return null
  for (let i = start + 1; i < lines.length; i += 1) {
    if (H2.test(lines[i])) return { start, end: i }
  }
  return { start, end: lines.length }
}

/** 回写一个条目：新增或替换，其余内容原样保留（单文件文本工具，用于入口文件与兼容层）。 */
export function upsertSection(text, title, body) {
  const cleanTitle = String(title).trim()
  const cleanBody = nl(body).trim()
  const source = nl(text)
  const lines = source.trim() === '' ? ['# 项目记忆'] : source.split('\n')
  const range = sectionRange(lines, cleanTitle)
  if (range === null) {
    const base = lines.join('\n').replace(/\s+$/, '')
    return `${base}\n\n## ${cleanTitle}\n\n${cleanBody}\n`
  }
  const before = lines.slice(0, range.start)
  while (before.length > 0 && before[before.length - 1].trim() === '') before.pop()
  const after = lines.slice(range.end)
  while (after.length > 0 && after[0].trim() === '') after.shift()
  const rebuilt = [...before, '', `## ${cleanTitle}`, '', ...cleanBody.split('\n')]
  if (after.length > 0) rebuilt.push('', ...after)
  return rebuilt.join('\n').replace(/\s+$/, '') + '\n'
}

/** 删除一个条目；找不到原样返回。 */
export function deleteSection(text, title) {
  const lines = nl(text).split('\n')
  const range = sectionRange(lines, title)
  if (range === null) return String(text ?? '')
  const before = lines.slice(0, range.start)
  const after = lines.slice(range.end)
  while (before.length > 0 && before[before.length - 1].trim() === '') before.pop()
  while (after.length > 0 && after[0].trim() === '') after.shift()
  const rebuilt = [...before]
  if (rebuilt.length > 0 && after.length > 0) rebuilt.push('')
  rebuilt.push(...after)
  return rebuilt.join('\n').trimEnd() + '\n'
}

function rollbackFiles(backups) {
  for (const item of backups.reverse()) {
    try {
      if (item.text === null) unlinkSync(item.path)
      else atomicWrite(item.path, item.text)
    } catch { /* 尽力回滚 */ }
  }
}

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

function atomicWrite(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`
  try {
    writeFileSync(temp, text, 'utf8')
    for (let attempt = 0; ; attempt += 1) {
      try {
        renameSync(temp, path)
        break
      } catch (error) {
        if (attempt < 2 && ['EPERM', 'EBUSY', 'EACCES'].includes(error?.code)) { sleepSync(8); continue }
        throw error
      }
    }
  } catch (error) {
    try { unlinkSync(temp) } catch { /* 已清理 */ }
    throw error
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

/** 跨进程锁：临时目录里的独占锁文件，持有者已退出则回收；超时直接失败，不抢活跃锁。 */
async function withLock(root, fn) {
  const lock = join(tmpdir(), `dsh-memory-${sha1(String(root))}.lock`)
  const token = `${process.pid}:${Date.now()}:${randomBytes(6).toString('hex')}`
  const deadline = Date.now() + 1500
  let acquired = false
  for (;;) {
    try {
      const fd = openSync(lock, 'wx')
      try { writeFileSync(fd, token) } finally { closeSync(fd) }
      acquired = true
      break
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      try {
        const content = readFileSync(lock, 'utf8')
        const pid = Number.parseInt(content.split(':')[0], 10)
        if (Number.isFinite(pid) && pid > 0 && !alive(pid)) { unlinkSync(lock); continue }
      } catch { /* 锁刚好被释放或不可读，重试 */ }
      if (Date.now() > deadline) {
        const busy = new Error('另一个窗口正在写入记忆，请稍后重试。')
        busy.code = 'LOCK_TIMEOUT'
        throw busy
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
  try {
    return await fn()
  } finally {
    if (acquired) {
      try {
        if (readFileSync(lock, 'utf8') === token) unlinkSync(lock)
      } catch { /* 已释放 */ }
    }
  }
}

/** 校验单条记忆，返回错误文案或 null。 */
export function validateEntry(title, body) {
  const cleanTitle = String(title ?? '').trim()
  const cleanBody = nl(body).trim()
  if (cleanTitle === '' || cleanTitle.includes('\n')) return '标题不能为空，也不能换行。'
  if (cleanBody === '') return '正文不能为空；要删除请传 mode: "delete"。'
  if (cleanBody.length > MAX_BODY_CHARS) return `这一条有 ${cleanBody.length} 个字符，超过单条上限 ${MAX_BODY_CHARS}；请精简或拆成多条。`
  const secrets = scanSecrets(`${cleanTitle}\n${cleanBody}`)
  if (secrets.length > 0) return `内容里有${secrets.join('、')}，记忆里不保存这类信息；删掉后重写。`
  return null
}

/** 生成完整单文件记忆文本（兼容旧格式与测试）。 */
export function renderMemory(sections) {
  const blocks = sections.map((section) => `## ${String(section.title).trim()}\n\n${nl(section.body).trim()}`)
  return `# 项目记忆\n\n${blocks.join('\n\n')}\n`
}

function buildMigratedRoot(rootText, sections) {
  const lines = nl(rootText).split('\n')
  const firstH2 = lines.findIndex((line) => H2.test(line))
  const preamble = (firstH2 === -1 ? lines.join('\n') : lines.slice(0, firstH2).join('\n')).trim() || '# 项目记忆'
  const handoff = sections.find((section) => section.title === HANDOFF_TITLE)
  const parts = [preamble]
  if (handoff !== undefined) parts.push(handoff.body.trim() === '' ? `## ${HANDOFF_TITLE}` : `## ${HANDOFF_TITLE}\n\n${handoff.body.trim()}`)
  return parts.join('\n\n').trimEnd() + '\n'
}

/** 锁内迁移：把入口文件里的非「接手」条目搬到 .projectmemory/，失败回滚并保留原文件。 */
function migrateUnderLock(root) {
  const rootPath = join(root, MEMORY_FILE)
  let raw
  try {
    raw = readFileSync(rootPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, migrated: false, moved: 0, message: '无需迁移：入口文件不存在。' }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：读取入口文件失败（${error.message}），原记忆未改动。` }
  }
  const sections = parseSections(raw)
  const moved = sections.filter((section) => section.title !== HANDOFF_TITLE)
  if (moved.length === 0) return { ok: true, migrated: false, moved: 0, message: '无需迁移：入口文件没有主题条目。' }

  const dirPath = join(root, SHARD_DIR)
  const plan = []
  const used = new Set()
  for (const section of moved) {
    let name = shardNameOf(section.title)
    let seq = 2
    while (used.has(name)) {
      name = shardNameOf(section.title).replace(/\.md$/i, `-${seq}.md`)
      seq += 1
    }
    used.add(name)
    const content = renderShard(section.title, section.body)
    const path = join(dirPath, name)
    let existing = null
    try {
      existing = readFileSync(path, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') return { ok: false, migrated: false, moved: 0, message: `迁移中止：读取目标分片 ${name} 失败，原记忆未改动。` }
    }
    if (existing !== null) {
      const parsed = parseShard(existing, name)
      if (parsed.title !== section.title || parsed.body !== section.body.trim()) {
        return { ok: false, migrated: false, moved: 0, message: `迁移中止：目标分片 ${name} 已存在且内容不同，原记忆未改动。` }
      }
      plan.push({ name, content, exists: true })
    } else {
      plan.push({ name, content, exists: false })
    }
  }

  const newRoot = buildMigratedRoot(raw, sections)
  const journalPath = join(dirPath, JOURNAL)
  const journal = { op: 'migrate', legacyRevision: sha1(raw), files: plan.map((item) => item.name) }
  const created = []
  try {
    atomicWrite(journalPath, JSON.stringify(journal))
  } catch (error) {
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error.message}，原记忆未改动。` }
  }
  try {
    for (const item of plan) {
      if (item.exists) continue
      const path = join(dirPath, item.name)
      atomicWrite(path, item.content)
      created.push(path)
    }
    atomicWrite(rootPath, newRoot)
  } catch (error) {
    for (const path of created) { try { unlinkSync(path) } catch { /* 忽略 */ } }
    try { unlinkSync(journalPath) } catch { /* 忽略 */ }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error.message}，原记忆未改动。` }
  }
  try { unlinkSync(journalPath) } catch { /* 忽略 */ }
  memoryCache.delete(rootPath)
  return { ok: true, migrated: true, moved: moved.length, files: plan.map((item) => item.name), message: `已迁移 ${moved.length} 条主题到 ${SHARD_DIR}/，入口文件只保留接手区。` }
}

/** 显式迁移旧单文件记忆；幂等，失败不破坏原文件。 */
export async function migrateLegacyMemory(root) {
  try {
    return await withLock(root, async () => {
      memoryCache.delete(join(root, MEMORY_FILE))
      return migrateUnderLock(root)
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, migrated: false, moved: 0, message: error.message }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error instanceof Error ? error.message : String(error)}，原记忆未改动。` }
  }
}

async function saveUnderLock(root, title, mode, inputBody) {
  const rootPath = join(root, MEMORY_FILE)
  let memory = readMemory(root)
  if (memory.layout === 'legacy') {
    const migrated = migrateUnderLock(root)
    if (!migrated.ok) return { ok: false, message: migrated.message, title, mode }
    memory = readMemory(root)
  }
  if (mode === 'delete') {
    const targets = memory.sections.filter((section) => section.title === title)
    if (targets.length === 0) return { ok: false, message: `没有找到「${title}」这一条。`, title, mode }
    const backups = []
    let nextRoot = memory.rootText
    let rootChanged = false
    const names = new Set(targets.filter((section) => section.source !== MEMORY_FILE).map((section) => section.source.slice(SHARD_DIR.length + 1)))
    try {
      if (targets.some((section) => section.source === MEMORY_FILE)) {
        while (parseSections(nextRoot).some((section) => section.title === title)) nextRoot = deleteSection(nextRoot, title)
        backups.push({ path: rootPath, text: memory.rootText })
        atomicWrite(rootPath, nextRoot)
        rootChanged = true
      }
      for (const name of names) {
        const path = join(root, SHARD_DIR, name)
        try {
          const old = readFileSync(path, 'utf8')
          backups.push({ path, text: old })
          unlinkSync(path)
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
      }
    } catch (error) {
      rollbackFiles(backups)
      return { ok: false, message: `删除失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
    }
    const revision = revisionAfterWrite(root, {
      rootText: rootChanged ? nextRoot : undefined,
      shards: [...names].map((name) => ({ name, text: null })),
    })
    return { ok: true, message: `已删除「${title}」。`, title, mode, lines: 0, created: false, removed: true, revision }
  }

  const old = memory.sections.find((section) => section.title === title)
  let body = inputBody
  if (mode === 'append') {
    if (old === undefined) {
      return { ok: false, message: `没有找到「${title}」，不能追加；请用 mode: "upsert" 新建。`, title, mode }
    }
    body = `${old.body.trim()}\n${inputBody.trim()}`.trim()
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: invalid, title, mode }
  }
  const action = mode === 'append' ? '已追加到' : old === undefined ? '记下了' : '更新了'
  if (title === HANDOFF_TITLE) {
    const next = upsertSection(memory.rootText, title, body)
    try {
      if (next !== memory.rootText) atomicWrite(rootPath, next)
    } catch (error) {
      return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
    }
    const revision = next === memory.rootText ? memory.revision : revisionAfterWrite(root, { rootText: next })
    const lines = body.split('\n').length
    return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, revision }
  }

  const rootMissing = statOf(rootPath) === undefined
  const shardName = shardNameOf(title)
  const shardPath = join(root, SHARD_DIR, shardName)
  const nextShard = renderShard(title, body)
  let existing = null
  try { existing = readFileSync(shardPath, 'utf8') } catch { /* 新建 */ }
  let createdShard = false
  let createdRoot = false
  try {
    if (existing !== nextShard) {
      if (existing === null) createdShard = true
      atomicWrite(shardPath, nextShard)
    }
    if (rootMissing) {
      atomicWrite(rootPath, '# 项目记忆\n')
      createdRoot = true
    }
  } catch (error) {
    if (createdRoot) { try { unlinkSync(rootPath) } catch { /* 忽略 */ } }
    if (createdShard) { try { unlinkSync(shardPath) } catch { /* 忽略 */ } }
    if (existing !== null && existing !== nextShard) { try { atomicWrite(shardPath, existing) } catch { /* 忽略 */ } }
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
  }
  const revision = revisionAfterWrite(root, {
    rootText: rootMissing ? '# 项目记忆\n' : undefined,
    shards: [{ name: shardName, text: nextShard }],
  })
  const lines = body === '' ? 0 : body.split('\n').length
  return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, revision }
}

/**
 * 唯一的写入口：upsert（「接手」写入口文件，其余写 .projectmemory/ 分片）、append（向已有条目追加正文）或 delete。
 * @param {string} root
 * @param {{ title: string, body?: string, mode?: 'upsert'|'append'|'delete', oldTitle?: string }} input
 */
export async function saveMemory(root, input) {
  const title = String(input?.title ?? '').trim()
  const rawMode = input?.mode
  const mode = rawMode === undefined || rawMode === null || rawMode === '' ? 'upsert' : rawMode
  if (mode !== 'upsert' && mode !== 'append' && mode !== 'delete') {
    return { ok: false, message: 'mode 只能是 upsert、append 或 delete。', title, mode: 'upsert' }
  }
  if (title === '' || title.includes('\n')) return { ok: false, message: '标题不能为空，也不能换行。', title, mode }
  const body = nl(input?.body).trim()
  if (mode === 'append' && body === '') {
    return { ok: false, message: '追加内容不能为空；要覆盖整条请用 mode: "upsert"。', title, mode }
  }
  if (mode === 'upsert' || mode === 'append') {
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: invalid, title, mode }
  }
  try {
    return await withLock(root, () => saveUnderLock(root, title, mode, body))
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message, title, mode }
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
  }
}

/** 全量替换记忆（导入/恢复用）：校验全部条目后原子写入，失败回滚。 */
export async function replaceAllMemory(root, sections) {
  if (!Array.isArray(sections) || sections.length === 0) return { ok: false, message: '没有可导入的条目。' }
  const clean = []
  const seen = new Set()
  for (const item of sections) {
    const title = String(item?.title ?? '').trim()
    const body = nl(item?.body).trim()
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: `「${title || '未命名'}」：${invalid}` }
    if (seen.has(title)) return { ok: false, message: `导入内容里有重复标题「${title}」。` }
    seen.add(title)
    clean.push({ title, body })
  }
  if (scanSecrets(clean.map((item) => `${item.title}\n${item.body}`).join('\n')).length > 0) {
    return { ok: false, message: '导入内容里有敏感信息，已拒绝写入。' }
  }
  try {
    return await withLock(root, async () => {
      const rootPath = join(root, MEMORY_FILE)
      const dirPath = join(root, SHARD_DIR)
      memoryCache.delete(rootPath)
      let oldRoot = ''
      try { oldRoot = readFileSync(rootPath, 'utf8') } catch { /* 入口不存在 */ }
      const handoff = clean.find((item) => item.title === HANDOFF_TITLE)
      const nextRoot = handoff === undefined ? '# 项目记忆\n' : `# 项目记忆\n\n## ${HANDOFF_TITLE}\n\n${handoff.body}\n`
      const plan = new Map()
      for (const item of clean) {
        if (item.title !== HANDOFF_TITLE) plan.set(shardNameOf(item.title), renderShard(item.title, item.body))
      }
      let existingNames = []
      try {
        existingNames = readdirSync(dirPath, { withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.')).map((entry) => entry.name)
      } catch { /* 目录尚未创建 */ }
      const backups = []
      const moved = []
      const token = randomBytes(4).toString('hex')
      try {
        for (const [name, content] of plan) {
          const path = join(dirPath, name)
          let before = null
          try { before = readFileSync(path, 'utf8') } catch { /* 新建 */ }
          if (before === content) continue
          backups.push({ path, text: before })
          atomicWrite(path, content)
        }
        for (const name of existingNames) {
          if (plan.has(name)) continue
          const path = join(dirPath, name)
          const trash = `${path}.stale-${token}`
          renameSync(path, trash)
          moved.push({ path, trash })
        }
        atomicWrite(rootPath, nextRoot)
      } catch (error) {
        for (const item of moved.reverse()) { try { renameSync(item.trash, item.path) } catch { /* 忽略 */ } }
        rollbackFiles(backups)
        try { if (oldRoot !== '') atomicWrite(rootPath, oldRoot) } catch { /* 忽略 */ }
        return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
      }
      for (const item of moved) { try { unlinkSync(item.trash) } catch { /* 忽略 */ } }
      memoryCache.delete(rootPath)
      return { ok: true, message: `已导入 ${clean.length} 条记忆。`, entries: clean.length, revision: readMemory(root).revision }
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message }
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
  }
}