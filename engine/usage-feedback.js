// 采用/未采用反馈：记录每条记忆最近被实际采纳（adopted）还是弃用（rejected），
// 持久化到各项目的 .projectmemory/.usage-feedback.json，供遗忘曲线做强化/衰减参考。
// 该文件是派生统计，删除后自动重新累积，不影响 Markdown 事实源。
// 读写沿用 fsutil 的临时文件原子替换、.bak 备份回退与跨进程锁。

import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'

export const FEEDBACK_FILE = '.usage-feedback.json'
export const FEEDBACK_VERSION = 1
// 条目上限：超出后按最后反馈时间裁剪最旧记录，避免长期运行后文件无限增长。
export const MAX_ENTRIES = 500

const OUTCOMES = Object.freeze(['adopted', 'rejected'])
const TITLE_LIMIT = 200

function feedbackPath(root) {
  return join(String(root ?? ''), SHARD_DIR, FEEDBACK_FILE)
}

function emptyData() {
  return { version: FEEDBACK_VERSION, entries: {} }
}

function cleanTitle(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' || text.length > TITLE_LIMIT ? '' : text
}

/** 校验并规整一条反馈记录；字段非法时返回 null。 */
function normalizeEntry(title, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const outcome = OUTCOMES.includes(raw.outcome) ? raw.outcome : ''
  const num = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0)
  const adoptedCount = Math.max(0, Math.floor(Number.isFinite(Number(raw.adoptedCount)) ? Number(raw.adoptedCount) : 0))
  const rejectedCount = Math.max(0, Math.floor(Number.isFinite(Number(raw.rejectedCount)) ? Number(raw.rejectedCount) : 0))
  const lastAt = num(raw.lastAt)
  if (outcome === '' && adoptedCount === 0 && rejectedCount === 0) return null
  return {
    title,
    outcome,
    adoptedAt: num(raw.adoptedAt),
    rejectedAt: num(raw.rejectedAt),
    lastAt,
    adoptedCount,
    rejectedCount,
  }
}

/** 读取反馈数据；主文件损坏/不可解析时从 .bak 回退，两者都不可用时返回空结构。 */
function readData(root) {
  if (typeof root !== 'string' || root === '' || !existsSync(root)) return emptyData()
  const path = feedbackPath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return emptyData()
  for (const candidate of [path, `${path}.bak`]) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      if (!parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) continue
      const entries = {}
      for (const [title, item] of Object.entries(parsed.entries)) {
        const clean = normalizeEntry(cleanTitle(title), item)
        if (clean !== null) entries[clean.title] = clean
      }
      return { version: FEEDBACK_VERSION, entries }
    } catch { /* 主文件损坏则尝试 .bak */ }
  }
  return emptyData()
}

/** 原子写反馈数据：先把上一版复制为 .bak，再临时文件替换主文件。 */
function writeData(root, data) {
  const path = feedbackPath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return
  mkdirSync(dirname(path), { recursive: true })
  try { if (existsSync(path)) copyFileSync(path, `${path}.bak`) } catch { /* 备份失败不阻断本次写入 */ }
  atomicWrite(path, JSON.stringify({ version: FEEDBACK_VERSION, entries: data.entries }, null, 2) + '\n')
}

/** 超过上限时按 lastAt 从旧到新裁剪，时间相同按标题排序兜底。 */
function pruneEntries(entries) {
  const keys = Object.keys(entries)
  if (keys.length <= MAX_ENTRIES) return
  keys.sort((a, b) => (entries[a].lastAt - entries[b].lastAt) || a.localeCompare(b))
  const overflow = keys.length - MAX_ENTRIES
  for (let i = 0; i < overflow; i += 1) delete entries[keys[i]]
}

function copyEntry(entry) {
  return entry ? { ...entry } : null
}

/**
 * 记录一次采用/未采用反馈。
 * @param {string} root 项目工作区根目录
 * @param {string} title 记忆条目标题（作为反馈键）
 * @param {'adopted'|'rejected'} outcome adopted=采用，rejected=未采用
 * @param {number} [now] 时间戳，默认 Date.now()
 * @returns {object|null} 落盘后的记录副本；标题或结论非法时返回 null
 */
export function recordFeedback(root, title, outcome, now = Date.now()) {
  const key = cleanTitle(title)
  if (key === '' || !OUTCOMES.includes(outcome)) return null
  const stamp = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  return withLockSync(root, () => {
    const data = readData(root)
    const entry = data.entries[key] ?? {
      title: key,
      outcome: '',
      adoptedAt: 0,
      rejectedAt: 0,
      lastAt: 0,
      adoptedCount: 0,
      rejectedCount: 0,
    }
    if (outcome === 'adopted') {
      entry.adoptedAt = stamp
      entry.adoptedCount += 1
    } else {
      entry.rejectedAt = stamp
      entry.rejectedCount += 1
    }
    entry.outcome = outcome
    entry.lastAt = stamp
    data.entries[key] = entry
    pruneEntries(data.entries)
    writeData(root, data)
    return copyEntry(data.entries[key])
  })
}

/** 读取单条反馈记录；没有记录或文件损坏回退失败时返回 null。 */
export function readFeedback(root, title) {
  const key = cleanTitle(title)
  if (key === '') return null
  const data = readData(root)
  return copyEntry(data.entries[key])
}

/** 列出全部反馈记录，按最后反馈时间新到旧排序，返回副本数组。 */
export function listFeedback(root) {
  const data = readData(root)
  return Object.values(data.entries)
    .sort((a, b) => (b.lastAt - a.lastAt) || a.title.localeCompare(b.title))
    .map((entry) => copyEntry(entry))
}

/** 本地日期键 YYYY-MM-DD（按本机时区分桶）。 */
function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/**
 * 把反馈记录汇总成按天的采用/未采用统计，供概览热力图展示。
 * 纯函数，不读盘、不写盘；按本机本地日期分桶，窗口为含今天在内的最近 days 天。
 * 数据文件只保留最近一次采用/未采用时间与累计计数，故每条记录按 adoptedAt 记 1 次采用、
 * 按 rejectedAt 记 1 次未采用，无法还原历史日期的多次反馈。
 * @param {Array<object>} entries listFeedback() 返回的反馈记录数组
 * @param {{ days?: number, now?: number }} [options] days 默认 28（近 4 周），范围 1–365
 * @returns {{ weeks: number, days: number, start: string, end: string,
 *   cells: Array<{ date: string, adopted: number, rejected: number, total: number }>,
 *   totalAdopted: number, totalRejected: number, activeDays: number }}
 */
export function summarizeFeedback(entries, options = {}) {
  const rawDays = Math.floor(Number(options.days))
  const days = Number.isFinite(rawDays) ? Math.min(365, Math.max(1, rawDays)) : 28
  const rawNow = Number(options.now)
  const now = Number.isFinite(rawNow) && rawNow > 0 ? rawNow : Date.now()
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const cells = []
  const index = new Map()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    const cell = { date: localDateKey(day), adopted: 0, rejected: 0, total: 0 }
    cells.push(cell)
    index.set(cell.date, cell)
  }
  const list = Array.isArray(entries) ? entries : []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    const adoptedAt = Number(entry.adoptedAt)
    if (Number.isFinite(adoptedAt) && adoptedAt > 0) {
      const cell = index.get(localDateKey(new Date(adoptedAt)))
      if (cell) { cell.adopted += 1; cell.total += 1 }
    }
    const rejectedAt = Number(entry.rejectedAt)
    if (Number.isFinite(rejectedAt) && rejectedAt > 0) {
      const cell = index.get(localDateKey(new Date(rejectedAt)))
      if (cell) { cell.rejected += 1; cell.total += 1 }
    }
  }
  let totalAdopted = 0
  let totalRejected = 0
  let activeDays = 0
  for (const cell of cells) {
    totalAdopted += cell.adopted
    totalRejected += cell.rejected
    if (cell.total > 0) activeDays += 1
  }
  return {
    weeks: Math.ceil(days / 7),
    days,
    start: cells[0]?.date ?? '',
    end: cells[cells.length - 1]?.date ?? '',
    cells,
    totalAdopted,
    totalRejected,
    activeDays,
  }
}

/** 清空项目全部反馈记录（含 .bak）；供维护流程或测试使用。 */
export function clearFeedback(root) {
  return withLockSync(root, () => {
    const path = feedbackPath(root)
    if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return false
    for (const candidate of [path, `${path}.bak`]) {
      try { unlinkSync(candidate) } catch (error) { if (error?.code !== 'ENOENT') throw error }
    }
    return true
  })
}
