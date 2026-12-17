// 单文件记忆存储：<项目根>/PROJECT_MEMORY.md。
//
// 模型只有三样东西：
//   - 一个文件（PROJECT_MEMORY.md），人能直接打开读写的 Markdown；
//   - 若干 `## 标题` 条目，其中「接手」是每次会话开头要看的当前状态；
//   - 读/检索/写三条最小路径，没有多文件、索引缓存、句数/行数硬上限或后台进程。
//
// 写入用跨进程锁（锁文件放系统临时目录，不进项目目录）+ 原子替换。

import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, openSync, closeSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const MEMORY_FILE = 'PROJECT_MEMORY.md'
export const HANDOFF_TITLE = '接手'
export const MAX_BODY_CHARS = 8000

const H2 = /^##\s+(.+?)\s*$/

// 进程内只读快照缓存：按 size + mtime + ctime 判新旧，外部编辑也能立刻失效。
// 不落盘、不建索引文件；写入后手动丢弃对应项。
const memoryCache = new Map()

export function clearMemoryCache() {
  memoryCache.clear()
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
    const body = current.lines.join('\n').replace(/\s+$/, '')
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

/** 解析记忆文件路径。 */
function memoryPathOf(root) {
  return join(root, MEMORY_FILE)
}

/** 读项目记忆（不存在时返回 exists:false，不抛错；同一文件版本复用进程内快照）。 */
export function readMemory(root) {
  const path = memoryPathOf(root)
  const empty = { exists: false, path, text: '', sections: [], chars: 0, totalLines: 0, updatedAt: 0, revision: '', unreadable: false }
  let stat
  try {
    stat = statSync(path)
  } catch {
    memoryCache.delete(path)
    return empty
  }
  const key = `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`
  const cached = memoryCache.get(path)
  if (cached !== undefined && cached.key === key) return cached.memory
  try {
    const text = readFileSync(path, 'utf8')
    const sections = parseSections(text)
    const memory = Object.freeze({
      exists: true,
      path,
      text,
      sections,
      chars: sections.reduce((sum, section) => sum + section.title.length + section.body.length, 0),
      totalLines: sections.reduce((sum, section) => sum + section.lines, 0),
      updatedAt: stat.mtimeMs,
      revision: createHash('sha1').update(text).digest('hex').slice(0, 12),
      unreadable: false,
    })
    memoryCache.set(path, { key, memory })
    return memory
  } catch {
    memoryCache.delete(path)
    return { ...empty, path, exists: true, unreadable: true }
  }
}

/** 取某个条目的正文（不存在返回 null）。 */
export function getSection(root, title) {
  const found = readMemory(root).sections.find((section) => section.title === title)
  return found === undefined ? null : found
}

/** 回写一个条目：新增或替换，其余内容原样保留。 */
export function upsertSection(text, title, body) {
  const cleanTitle = String(title).trim()
  const cleanBody = String(body ?? '').replace(/\r\n/g, '\n').trim()
  const source = String(text ?? '').replace(/\r\n/g, '\n')
  const lines = source.trim() === '' ? ['# 项目记忆'] : source.split('\n')
  let start = lines.findIndex((line) => {
    const m = H2.exec(line)
    return m !== null && m[1].trim() === cleanTitle
  })
  if (start === -1) {
    const base = lines.join('\n').replace(/\s+$/, '')
    return `${base}\n\n## ${cleanTitle}\n\n${cleanBody}\n`
  }
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (H2.test(lines[i])) { end = i; break }
  }
  const before = lines.slice(0, start)
  while (before.length > 0 && before[before.length - 1].trim() === '') before.pop()
  const after = lines.slice(end)
  while (after.length > 0 && after[0].trim() === '') after.shift()
  const rebuilt = [...before, '', `## ${cleanTitle}`, '', ...cleanBody.split('\n')]
  if (after.length > 0) rebuilt.push('', ...after)
  return rebuilt.join('\n').replace(/\s+$/, '') + '\n'
}

/** 删除一个条目；找不到原样返回。 */
export function deleteSection(text, title) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => {
    const m = H2.exec(line)
    return m !== null && m[1].trim() === title
  })
  if (start === -1) return String(text ?? '')
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (H2.test(lines[i])) { end = i; break }
  }
  const before = lines.slice(0, start)
  const after = lines.slice(end)
  while (before.length > 0 && before[before.length - 1].trim() === '') before.pop()
  while (after.length > 0 && after[0].trim() === '') after.shift()
  const rebuilt = [...before]
  if (rebuilt.length > 0 && after.length > 0) rebuilt.push('')
  rebuilt.push(...after)
  return rebuilt.join('\n').trimEnd() + '\n'
}

function atomicWrite(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(temp, text, 'utf8')
  try {
    renameSync(temp, path)
  } catch {
    try { unlinkSync(temp) } catch { /* 忽略 */ }
    writeFileSync(path, text, 'utf8')
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

/** 跨进程锁：临时目录里的独占锁文件，持有者已退出则回收；超时直接失败，不抢活跃锁。 */
async function withLock(root, fn) {
  const lock = join(tmpdir(), `dsh-memory-${createHash('sha1').update(String(root)).digest('hex').slice(0, 12)}.lock`)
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
      await new Promise((resolve) => setTimeout(resolve, 25))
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
  const cleanBody = String(body ?? '').replace(/\r\n/g, '\n').trim()
  if (cleanTitle === '' || cleanTitle.includes('\n')) return '标题不能为空，也不能换行。'
  if (cleanBody === '') return '正文不能为空；要删除请传 mode: "delete"。'
  if (cleanBody.length > MAX_BODY_CHARS) return `这一条有 ${cleanBody.length} 个字符，超过单条上限 ${MAX_BODY_CHARS}；请精简或拆成多条。`
  const secrets = scanSecrets(`${cleanTitle}\n${cleanBody}`)
  if (secrets.length > 0) return `内容里有${secrets.join('、')}，记忆里不保存这类信息；删掉后重写。`
  return null
}

/** 生成完整记忆文件文本。 */
export function renderMemory(sections) {
  const blocks = sections.map((section) => `## ${String(section.title).trim()}\n\n${String(section.body ?? '').replace(/\r\n/g, '\n').trim()}`)
  return `# 项目记忆\n\n${blocks.join('\n\n')}\n`
}

/**
 * 唯一的写入口。
 * @param {string} root
 * @param {{ title: string, body?: string, mode?: 'upsert'|'delete', oldTitle?: string }} input
 * @returns {Promise<{ok: boolean, message: string, title?: string, mode?: string, lines?: number, created?: boolean, removed?: boolean, revision?: string}>}
 */
export async function saveMemory(root, input) {
  const title = String(input?.title ?? '').trim()
  const mode = input?.mode === 'delete' ? 'delete' : 'upsert'
  if (title === '' || title.includes('\n')) return { ok: false, message: '标题不能为空，也不能换行。', title, mode }
  const body = String(input?.body ?? '').replace(/\r\n/g, '\n').trim()
  if (mode === 'upsert') {
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: invalid, title, mode }
  }
  try {
    return await withLock(root, async () => {
      const memory = readMemory(root)
      const text = memory.exists ? memory.text : ''
      if (mode === 'delete') {
        if (getSection(root, title) === null) return { ok: false, message: `没有找到「${title}」这一条。`, title, mode }
        atomicWrite(memory.path, deleteSection(text, title))
        memoryCache.delete(memory.path)
        return { ok: true, message: `已删除「${title}」。`, title, mode, lines: 0, created: false, removed: true, revision: readMemory(root).revision }
      }
      const old = getSection(root, title)
      const next = upsertSection(text, title, body)
      atomicWrite(memory.path, next)
      memoryCache.delete(memory.path)
      const lines = body.split('\n').length
      const verb = old === null ? '记下了' : '更新了'
      return { ok: true, message: `${verb}「${title}」（${lines} 行）。`, title, mode, lines, created: old === null, removed: false, revision: readMemory(root).revision }
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message, title, mode }
    throw error
  }
}

/** 全量替换记忆（导入/恢复用）：校验全部条目后原子写入。 */
export async function replaceAllMemory(root, sections) {
  if (!Array.isArray(sections) || sections.length === 0) return { ok: false, message: '没有可导入的条目。' }
  const clean = []
  const seen = new Set()
  for (const item of sections) {
    const title = String(item?.title ?? '').trim()
    const body = String(item?.body ?? '').replace(/\r\n/g, '\n').trim()
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: `「${title || '未命名'}」：${invalid}` }
    if (seen.has(title)) return { ok: false, message: `导入内容里有重复标题「${title}」。` }
    seen.add(title)
    clean.push({ title, body })
  }
  const text = renderMemory(clean)
  if (scanSecrets(text).length > 0) return { ok: false, message: '导入内容里有敏感信息，已拒绝写入。' }
  try {
    return await withLock(root, async () => {
      const path = memoryPathOf(root)
      atomicWrite(path, text)
      memoryCache.delete(path)
      return { ok: true, message: `已导入 ${clean.length} 条记忆。`, entries: clean.length, revision: readMemory(root).revision }
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message }
    throw error
  }
}