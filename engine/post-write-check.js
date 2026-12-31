// 写后检查：工具写入记忆后延后校验重复、体积、类型标记等；发现问题只在下一次提示一次。
// 默认关闭，由项目设置 postWriteCheck 控制。状态文件 `.projectmemory/post-write-check.json`
// 只是检查元数据，不是记忆事实源，不参与检索、注入或导出。

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR, isHandoffTitle } from './store.js'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { readMemory } from './snapshot.js'
import { reviewMemory, reviewWriteWarnings } from './review.js'
import { readProjectSettings } from './project-settings.js'

export const POST_WRITE_CHECK_FILE = 'post-write-check.json'
export const POST_WRITE_CHECK_VERSION = 1
export const POST_WRITE_CHECK_DELAY_MS = 1500
export const POST_WRITE_PENDING_LIMIT = 10
export const POST_WRITE_ISSUE_LIMIT = 12

const ACTIONS = new Set(['add', 'update', 'delete'])
// 只有这些整体性问题会被写后检查引用；针对具体条目的重复/冲突/汇报式信号由 reviewWriteWarnings 给出。
const GLOBAL_ISSUE_CODES = new Set(['long_memory', 'sensitive'])

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function positiveInt(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

export function postWriteCheckPath(root) {
  const value = typeof root === 'string' ? root.trim() : ''
  if (value === '') return ''
  return join(value, SHARD_DIR, POST_WRITE_CHECK_FILE)
}

export function defaultPostWriteCheckState() {
  return { version: POST_WRITE_CHECK_VERSION, pending: [], result: null }
}

function parsePending(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const title = cleanText(item.title, 200)
    if (title === '' || seen.has(title)) continue
    seen.add(title)
    out.push({
      title,
      action: ACTIONS.has(item.action) ? item.action : 'update',
      at: positiveInt(item.at),
    })
    if (out.length >= POST_WRITE_PENDING_LIMIT) break
  }
  return out
}

function parseIssue(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const label = cleanText(raw.label, 80)
  const message = cleanText(raw.message, 400)
  if (message === '') return null
  return { code: cleanText(raw.code, 40) || 'write_warning', label: label || '写后提醒', message }
}

function parseResult(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const issues = []
  for (const item of Array.isArray(raw.issues) ? raw.issues : []) {
    const issue = parseIssue(item)
    if (issue !== null && issues.length < POST_WRITE_ISSUE_LIMIT) issues.push(issue)
  }
  const titles = [...new Set((Array.isArray(raw.titles) ? raw.titles : [])
    .map((item) => cleanText(item, 200)).filter((item) => item !== ''))].slice(0, POST_WRITE_PENDING_LIMIT)
  return {
    id: cleanText(raw.id, 120),
    checkedAt: positiveInt(raw.checkedAt),
    titles,
    issues,
    notifiedAt: positiveInt(raw.notifiedAt),
    notifiedSession: cleanText(raw.notifiedSession, 200),
  }
}

function parsePostWriteCheckState(text) {
  try {
    const raw = JSON.parse(text)
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
    return {
      version: POST_WRITE_CHECK_VERSION,
      pending: parsePending(raw.pending),
      result: parseResult(raw.result),
    }
  } catch {
    return null
  }
}

/** 读取写后检查状态；主文件损坏时回退 .bak，都不可用时回到空状态，不创建文件。 */
export function readPostWriteCheckState(root) {
  const fallback = defaultPostWriteCheckState()
  const path = postWriteCheckPath(root)
  if (path === '' || hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return fallback
  try {
    const parsed = parsePostWriteCheckState(readFileSync(path, 'utf8'))
    if (parsed !== null) return parsed
  } catch { /* 主文件缺失或损坏时尝试 .bak */ }
  try {
    const backup = parsePostWriteCheckState(readFileSync(`${path}.bak`, 'utf8'))
    if (backup !== null) return backup
  } catch { /* 没有可用备份时回到空状态 */ }
  return fallback
}

function writePostWriteCheckState(root, state) {
  const path = postWriteCheckPath(root)
  if (path === '' || hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return false
  try {
    try {
      if (parsePostWriteCheckState(readFileSync(path, 'utf8')) !== null) copyFileSync(path, `${path}.bak`)
    } catch { /* 首次写入或旧文件损坏时无需备份 */ }
    atomicWrite(path, `${JSON.stringify({ ...state, version: POST_WRITE_CHECK_VERSION }, null, 2)}\n`)
    return true
  } catch {
    return false
  }
}

/** 锁内读改写写后检查状态；锁失败或不可写时退回当前值，不影响主流程。 */
function updatePostWriteCheckState(root, mutate) {
  if (typeof root !== 'string' || root.trim() === '') return defaultPostWriteCheckState()
  try {
    return withLockSync(root, () => {
      const current = readPostWriteCheckState(root)
      const next = mutate(current)
      if (next === current) return current
      writePostWriteCheckState(root, next)
      return next
    })
  } catch {
    return readPostWriteCheckState(root)
  }
}

/** 记录一次待检查写入；同一标题只保留最新一条，最多排队 10 条。 */
export function recordPostWritePending(root, { title = '', action = 'update', at = Date.now() } = {}) {
  const name = cleanText(title, 200)
  if (name === '') return readPostWriteCheckState(root)
  return updatePostWriteCheckState(root, (state) => {
    const entry = { title: name, action: ACTIONS.has(action) ? action : 'update', at: positiveInt(at) || Date.now() }
    const pending = [...state.pending.filter((item) => item.title !== name), entry].slice(-POST_WRITE_PENDING_LIMIT)
    return { ...state, pending }
  })
}

function issue(code, label, message) {
  return { code, label, message }
}

function dedupeIssues(list) {
  const out = []
  const seen = new Set()
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue
    const message = cleanText(item.message, 400)
    if (message === '') continue
    const key = `${item.code ?? ''}\n${message}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(issue(cleanText(item.code, 40) || 'write_warning', cleanText(item.label, 80) || '写后提醒', message))
    if (out.length >= POST_WRITE_ISSUE_LIMIT) break
  }
  return out
}

/** 只读计算：只报告本次写入能关联到的问题（条目本身 + 整体体积/敏感信息），不返回全库历史问题。 */
export function collectPostWriteIssues(memory, pending = [], { memoryLimitChars = 0 } = {}) {
  if (memory === null || typeof memory !== 'object' || memory.exists !== true || memory.unreadable === true) return []
  const found = []
  const titles = []
  for (const entry of Array.isArray(pending) ? pending : []) {
    const title = cleanText(entry?.title, 200)
    if (title === '' || entry?.action === 'delete' || titles.includes(title)) continue
    titles.push(title)
  }
  for (const title of titles) {
    let warnings = []
    try { warnings = reviewWriteWarnings(memory, title) } catch { warnings = [] }
    for (const raw of Array.isArray(warnings) ? warnings : []) {
      const message = String(raw ?? '').replace(/^提醒：/u, '').trim()
      if (message !== '') found.push(issue('write_warning', isHandoffTitle(title) ? '接手区提醒' : '写入提醒', message))
    }
  }
  if (titles.length > 0) {
    let review = null
    try { review = reviewMemory(memory) } catch { review = null }
    for (const item of Array.isArray(review?.issues) ? review.issues : []) {
      if (!GLOBAL_ISSUE_CODES.has(item?.code)) continue
      found.push(issue(item.code, item.label ?? '整体提醒', item.message ?? ''))
    }
    const limit = positiveInt(memoryLimitChars)
    const chars = positiveInt(memory.chars)
    if (limit > 0 && chars > limit) {
      found.push(issue('over_limit', '超出记忆上限', `记忆总量 ${chars} 字符，超过项目上限 ${limit} 字符；请整理旧条目或调大项目记忆上限。`))
    }
  }
  return dedupeIssues(found)
}

/** 立即执行排队的写后检查；没有排队写入时不写盘，直接返回上次结果。 */
export function runPostWriteCheck(root, { now = Date.now(), memory, memoryLimitChars } = {}) {
  if (typeof root !== 'string' || root.trim() === '') return null
  const state = readPostWriteCheckState(root)
  if (state.pending.length === 0) return state.result
  let current = memory
  if (current === undefined) {
    try { current = readMemory(root) } catch { current = null }
  }
  let limit = memoryLimitChars
  if (limit === undefined) {
    try { limit = readProjectSettings(root).memoryLimitChars } catch { limit = 0 }
  }
  const at = positiveInt(now) || Date.now()
  const checked = updatePostWriteCheckState(root, (latest) => {
    if (latest.pending.length === 0) return latest
    const pending = latest.pending
    const issues = collectPostWriteIssues(current, pending, { memoryLimitChars: limit })
    const result = {
      id: `${at}-${cleanText(current?.revision, 60)}`.slice(0, 120),
      checkedAt: at,
      titles: pending.map((item) => item.title),
      issues,
      notifiedAt: 0,
      notifiedSession: '',
    }
    return { ...latest, pending: [], result }
  })
  return checked.result
}

/** 写入成功后排队并在延迟后执行；定时器不阻止进程退出。 */
export function schedulePostWriteCheck(root, { title = '', action = 'update', at = Date.now() } = {}, { delayMs = POST_WRITE_CHECK_DELAY_MS } = {}) {
  recordPostWritePending(root, { title, action, at })
  const timer = setTimeout(() => {
    try { runPostWriteCheck(root) } catch { /* 写后检查失败不影响写入 */ }
  }, Math.max(0, Number.isFinite(delayMs) ? Math.round(delayMs) : POST_WRITE_CHECK_DELAY_MS))
  if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
  return timer
}

/** 检查结果里的问题只保留标签给提示行，避免注入过长正文。 */
export function postWriteNoticeText(result, language = 'zh') {
  const issues = Array.isArray(result?.issues) ? result.issues : []
  if (issues.length === 0) return ''
  const titles = (Array.isArray(result?.titles) ? result.titles : []).filter((item) => typeof item === 'string' && item !== '')
  const who = titles.slice(0, 3).map((title) => `「${title}」`).join('')
  const labels = [...new Set(issues.map((item) => item.label).filter(Boolean))].slice(0, 4)
  if (language === 'en') {
    const names = titles.slice(0, 3).map((title) => `"${title}"`).join(', ')
    return `Post-write check: after writing ${names || 'memory'}, ${issues.length} issue(s) found (${labels.join(', ')}). Fix with meta_memory_update if needed; this reminder appears once.`
  }
  return `写后检查：上次写入${who || '记忆'}后发现 ${issues.length} 个问题（${labels.join('、')}）。如确有需要，用 meta_memory_update 修正；仅提醒这一次。`
}

/** 下一次注入时领取一次性提示：同一份检查结果只提示一次；没有问题时也直接消费。 */
export function claimPostWriteNotice(root, { sessionId = '', at = Date.now(), language = 'zh' } = {}) {
  if (typeof root !== 'string' || root.trim() === '') return ''
  try { runPostWriteCheck(root, { now: at }) } catch { /* 排队检查补跑失败时按现有结果处理 */ }
  let line = ''
  updatePostWriteCheckState(root, (state) => {
    const result = state.result
    if (result === null || result.notifiedAt > 0 || result.issues.length === 0) return state
    line = postWriteNoticeText(result, language)
    return {
      ...state,
      result: { ...result, notifiedAt: positiveInt(at) || Date.now(), notifiedSession: cleanText(sessionId, 200) },
    }
  })
  return line
}

/** 概览展示用：有排队写入就先补跑；无结果返回 null。 */
export function describePostWriteCheck(root, { now = Date.now() } = {}) {
  if (typeof root !== 'string' || root.trim() === '') return null
  try { runPostWriteCheck(root, { now }) } catch { /* 失败时展示已有结果 */ }
  const state = readPostWriteCheckState(root)
  if (state.result === null) return state.pending.length > 0 ? { pending: state.pending.length, titles: [], issues: [], checkedAt: 0, notifiedAt: 0 } : null
  const result = state.result
  return {
    pending: state.pending.length,
    id: result.id,
    checkedAt: result.checkedAt,
    titles: result.titles,
    issues: result.issues,
    notifiedAt: result.notifiedAt,
  }
}

/** 用户在面板点「知道了」：只清掉当前检查结果，不改记忆也不动排队项。 */
export function dismissPostWriteCheck(root) {
  if (typeof root !== 'string' || root.trim() === '') return false
  let changed = false
  updatePostWriteCheckState(root, (state) => {
    if (state.result === null) return state
    changed = true
    return { ...state, result: null }
  })
  return changed
}
