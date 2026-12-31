// 记忆文本格式：Markdown 解析与渲染、分片命名、条目校验与敏感信息扫描。
// 纯函数模块，不读写文件、不缓存；store.js 保留全部兼容导出。

import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { parseBoundaryMeta } from './boundaries.js'

export const MEMORY_FILE = 'PROJECT_MEMORY.md'
export const SHARD_DIR = '.projectmemory'
export const HANDOFF_TITLE = '接手'
export const HANDOFF_TITLE_EN = 'Handoff'
export const HANDOFF_TITLES = Object.freeze([HANDOFF_TITLE, HANDOFF_TITLE_EN])
export const MAX_BODY_CHARS = 8000
export const MAX_TITLE_CHARS = 200
// 读取记忆目录时统一资源上限：单文件、分片数量与总字节数。
export const MAX_MEMORY_FILE_BYTES = 1024 * 1024
export const MAX_MEMORY_TOTAL_BYTES = 4 * 1024 * 1024
export const MAX_MEMORY_SHARDS = 200

const H2 = /^##\s+(.+?)\s*$/
const H1 = /^#\s+(.+?)\s*$/

// Markdown 代码围栏里的 `##` 只是示例文本，不能被当成记忆条目的边界。
// 同时支持常见的反引号和波浪号围栏，要求闭合围栏至少与开始围栏一样长。
function fenceOf(line) {
  const match = /^\s*(`{3,}|~{3,})/.exec(String(line ?? ''))
  return match === null ? null : { char: match[1][0], length: match[1].length }
}

function closesFence(line, fence) {
  if (fence === null) return false
  const match = /^\s*(`{3,}|~{3,})\s*$/.exec(String(line ?? ''))
  return match !== null && match[1][0] === fence.char && match[1].length >= fence.length
}

/** 接手区标题兼容中英文两种写法：`## 接手` 与 `## Handoff`。 */
export function isHandoffTitle(title) {
  const value = String(title ?? '').trim()
  return value === HANDOFF_TITLE || value.toLowerCase() === HANDOFF_TITLE_EN.toLowerCase()
}

/** 按记忆语言返回新建接手区标题。 */
export function handoffTitleForLanguage(language) {
  return language === 'en' ? HANDOFF_TITLE_EN : HANDOFF_TITLE
}

export const sha1 = (text, len = 12) => createHash('sha1').update(String(text)).digest('hex').slice(0, len)
export const nl = (text) => String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
const charCount = (text) => Array.from(String(text ?? '')).length

const SECRET_PATTERNS = [
  { name: '密钥/令牌', re: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bap]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{12,})\b/i },
  { name: '口令/密钥', re: /(?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*['"]?[^\s'"]{4,}/i },
  { name: '口令/密钥', re: /(?:密码|口令|密钥|令牌)\s*[:：=]\s*\S{3,}/ },
  { name: '私钥', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'Bearer 令牌', re: /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/=-]{12,}/i },
  { name: 'JWT 令牌', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { name: 'URL 内嵌凭据', re: /\bhttps?:\/\/[^\s/@:]+:[^\s/@]+@/i },
  { name: '内网地址', re: /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/ },
]

/** 抹掉错误消息里的本机绝对路径，避免返回给模型或面板时泄露本机目录结构。 */
export function redactLocalPaths(text) {
  return String(text ?? '')
    .replace(/[A-Za-z]:\\[^'"\r\n，。；]*/g, '<本机路径>')
    .replace(/(^|[\s'"（(\[=:])\/(?:Users|home|tmp|var|private|mnt|opt|etc|root)\/[^\s'"\r\n，。；)）]*/g, '$1<本机路径>')
}

/** 扫敏感信息，返回命中类别（空数组=干净）。 */
export function scanSecrets(text) {
  const hits = []
  const source = String(text ?? '')
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(source) && !hits.includes(name)) hits.push(name)
  }
  return hits
}

/** 出口脱敏：把密钥/令牌/口令等敏感值替换为占位符，保留其余可读内容。 */
export function redactSecrets(text) {
  let out = String(text ?? '')
  out = out.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '<私钥已脱敏>')
  out = out.replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bap]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{12,})\b/gi, '<密钥已脱敏>')
  out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '<令牌已脱敏>')
  out = out.replace(/\b(Authorization\s*:\s*Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1<令牌已脱敏>')
  out = out.replace(/\b(https?:\/\/[^\s/@:]+:)[^\s/@]+(@)/gi, '$1<已脱敏>$2')
  out = out.replace(/((?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*['"]?)[^\s'"\r\n，。；;]{4,}/gi, '$1<已脱敏>')
  out = out.replace(/((?:密码|口令|密钥|令牌)\s*[:：=]\s*)[^\s\r\n，。；;]{3,}/g, '$1<已脱敏>')
  return out
}

/** 把 Markdown 切成 `## 标题` 条目；条目外的一级标题与空行忽略。 */
export function parseSections(text) {
  const out = []
  let current = null
  let fence = null
  const flush = () => {
    if (current === null) return
    const body = current.lines.join('\n').trim()
    out.push({ title: current.title, body, lines: body === '' ? 0 : body.split('\n').length, chars: body.length })
    current = null
  }
  for (const line of nl(text).split('\n')) {
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      if (current !== null) current.lines.push(line)
      continue
    }
    const opened = fenceOf(line)
    if (opened !== null) {
      fence = opened
      if (current !== null) current.lines.push(line)
      continue
    }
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
  const base = String(name).replace(/\.md$/i, '')
  const fallback = base.replace(/-[0-9a-f]{8}$/i, '')
  return { title: fallback.trim() === '' ? base : fallback, body: lines.join('\n').trim() }
}

/** 主题标题 → 稳定、无路径穿越的分片文件名（标题 + 短哈希）。 */
export function shardNameOf(title) {
  const clean = String(title).replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, '-').replace(/^[. -]+|[. -]+$/g, '')
  let base = Array.from(clean).slice(0, 48).join('')
  if (base === '') base = 'topic'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = `t-${base}`
  return `${base}-${sha1(title, 8)}.md`
}

export function shardPathOf(root, title) {
  return join(root, SHARD_DIR, shardNameOf(title))
}

export function renderShard(title, body) {
  const clean = nl(body).trim()
  return clean === '' ? `# ${title}\n` : `# ${title}\n\n${clean}\n`
}

export function makeSection(title, body, source, updatedAt = 0) {
  const clean = nl(body).trim()
  return {
    title, body: clean, lines: clean === '' ? 0 : clean.split('\n').length, chars: clean.length, source,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
  }
}

function sectionRange(lines, title) {
  let fence = null
  let start = -1
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      continue
    }
    const opened = fenceOf(line)
    if (opened !== null) {
      fence = opened
      continue
    }
    const m = H2.exec(line)
    if (m !== null && m[1].trim() === title) {
      start = index
      break
    }
  }
  if (start === -1) return null
  fence = null
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      continue
    }
    const opened = fenceOf(line)
    if (opened !== null) {
      fence = opened
      continue
    }
    if (H2.test(line)) return { start, end: i }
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

/** 校验单条记忆，返回错误文案或 null。 */
export function validateEntry(title, body) {
  const cleanTitle = String(title ?? '').trim()
  const cleanBody = nl(body).trim()
  if (cleanTitle === '' || /[\r\n]/.test(cleanTitle)) return '标题不能为空，也不能换行。'
  if (charCount(cleanTitle) > MAX_TITLE_CHARS) return `标题有 ${charCount(cleanTitle)} 个字符，超过上限 ${MAX_TITLE_CHARS}；请缩短。`
  if (cleanBody === '') return '正文不能为空；要删除请传 mode: "delete"。'
  if (parseBoundaryMeta(cleanBody).content.trim() === '') return '正文不能为空（类型/适用条件元信息不算正文）；要删除请传 mode: "delete"。'
  if (isHandoffTitle(cleanTitle) && cleanBody.split('\n').some((line) => /^##\s+/.test(line))) {
    return '接手区（接手 / Handoff）正文不能有以 "## " 开头的行，否则会被当成新条目拆出去；小标题请改用 "###" 或列表。'
  }
  if (charCount(cleanBody) > MAX_BODY_CHARS) return `这一条有 ${charCount(cleanBody)} 个字符，超过单条上限 ${MAX_BODY_CHARS}；请精简或拆成多条。`
  const secrets = scanSecrets(`${cleanTitle}\n${cleanBody}`)
  if (secrets.length > 0) return `内容里有${secrets.join('、')}，记忆里不保存这类信息；删掉后重写。`
  return null
}

/** 生成完整单文件记忆文本（兼容旧格式与测试）。 */
export function renderMemory(sections) {
  const blocks = sections.map((section) => `## ${String(section.title).trim()}\n\n${nl(section.body).trim()}`)
  return `# 项目记忆\n\n${blocks.join('\n\n')}\n`
}
