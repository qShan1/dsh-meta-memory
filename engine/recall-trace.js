// 最近一次按问题自动召回的内存轨迹：用于当前会话的状态菜单展示，不落盘、不进模型上下文。
// 召回活动统计（按条召回次数、近 7/30 天趋势）单独持久化到各项目的 .projectmemory/.recall-stats.json，
// 重启后不丢；该文件是派生统计，删除后会自动重新累积，不影响 Markdown 事实源。

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'

const MAX_SESSIONS = 60
const MAX_LEDGER = 200
const STATS_FILE = '.recall-stats.json'
const STATS_TITLE_LIMIT = 300
const STATS_DAY_LIMIT = 180
const traces = new Map()
const turnLogs = new Map()
const ledger = []
const MAX_TURN_WRITES = 20
const workspaceKey = (value) => {
  let text = String(value ?? '').trim().replace(/\/+/g, '/')
  if (process.platform === 'win32') text = text.replace(/\\/g, '/').toLowerCase()
  return text.length > 1 ? text.replace(/\/+$/, '') : text
}

function cleanItem(item) {
  if (!item || typeof item.title !== 'string' || item.title === '') return null
  return {
    title: item.title,
    excerpt: typeof item.excerpt === 'string' ? item.excerpt : '',
    ...(typeof item.appliesTo === 'string' && item.appliesTo !== '' ? { appliesTo: item.appliesTo } : {}),
    ...(typeof item.kind === 'string' && item.kind !== '' ? { kind: item.kind } : {}),
    ...(Number.isFinite(item.score) ? { score: item.score } : {}),
    ...(typeof item.reason === 'string' && item.reason !== '' ? { reason: item.reason.slice(0, 200) } : {}),
    // 各路打分与通道（供状态菜单“本轮参考”展开说明；缺省表示该路未命中或未启用）。
    ...(typeof item.retrieval === 'string' && ['lexical', 'both', 'semantic'].includes(item.retrieval) ? { retrieval: item.retrieval } : {}),
    ...(Number.isFinite(item.lexicalScore) ? { lexicalScore: item.lexicalScore } : {}),
    ...(Number.isFinite(item.semanticScore) ? { semanticScore: item.semanticScore } : {}),
    ...(Number.isFinite(item.rerankScore) ? { rerankScore: item.rerankScore } : {}),
    ...(item.titleMatched === true ? { titleMatched: true } : {}),
    ...(item.identifierMatched === true ? { identifierMatched: true } : {}),
    matched: Array.isArray(item.matched) ? item.matched.filter((term) => typeof term === 'string').slice(0, 6) : [],
  }
}

function cleanRetrieval(retrieval) {
  if (!retrieval || typeof retrieval !== 'object') return null
  const mode = ['lexical', 'hybrid', 'lexical+rerank'].includes(retrieval.mode) ? retrieval.mode : 'lexical'
  return {
    mode,
    ...(Number.isFinite(retrieval.rrfK) ? { rrfK: retrieval.rrfK } : {}),
    semantic: typeof retrieval.semantic === 'string' ? retrieval.semantic.slice(0, 40) : 'disabled',
    ...(typeof retrieval.rerank === 'string' ? { rerank: retrieval.rerank.slice(0, 40) } : {}),
  }
}

function localDay(ts) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function statsPath(workspace) {
  return join(String(workspace), SHARD_DIR, STATS_FILE)
}

function emptyStats() {
  return { version: 1, total: 0, hit: 0, usedSum: 0, usedAvg: 0, titles: {}, days: {} }
}

function hasWorkspace(workspace) {
  return typeof workspace === 'string' && workspace !== '' && existsSync(workspace)
}

function readStats(workspace) {
  if (!hasWorkspace(workspace)) return emptyStats()
  try {
    if (hasSymlinkPath(workspace, statsPath(workspace))) return emptyStats()
    const data = JSON.parse(readFileSync(statsPath(workspace), 'utf8'))
    if (data === null || typeof data !== 'object') return emptyStats()
    const titles = {}
    if (data.titles && typeof data.titles === 'object') {
      for (const [title, value] of Object.entries(data.titles)) {
        if (typeof title === 'string' && title !== '' && value && typeof value === 'object' && Number.isFinite(value.count) && value.count > 0) {
          titles[title] = { count: value.count, lastAt: Number.isFinite(value.lastAt) ? value.lastAt : 0 }
        }
      }
    }
    const days = {}
    if (data.days && typeof data.days === 'object') {
      for (const [day, value] of Object.entries(data.days)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day) && value && typeof value === 'object') {
          days[day] = {
            total: Number.isFinite(value.total) && value.total > 0 ? value.total : 0,
            hit: Number.isFinite(value.hit) && value.hit > 0 ? value.hit : 0,
          }
        }
      }
    }
    const total = Number.isFinite(data.total) && data.total > 0 ? data.total : 0
    const hit = Number.isFinite(data.hit) && data.hit > 0 ? data.hit : 0
    const usedSum = Number.isFinite(data.usedSum) && data.usedSum > 0 ? data.usedSum : 0
    return { version: 1, total, hit, usedSum, usedAvg: hit > 0 ? Math.round(usedSum / hit) : 0, titles, days }
  } catch {
    return emptyStats()
  }
}

function writeStats(workspace, stats) {
  try {
    if (hasSymlinkPath(workspace, statsPath(workspace))) return
    mkdirSync(join(String(workspace), SHARD_DIR), { recursive: true })
    const entries = Object.entries(stats.titles).sort((a, b) => b[1].count - a[1].count).slice(0, STATS_TITLE_LIMIT)
    const days = Object.entries(stats.days).sort((a, b) => a[0].localeCompare(b[0])).slice(-STATS_DAY_LIMIT)
    const data = {
      version: 1,
      total: stats.total,
      hit: stats.hit,
      usedSum: stats.usedSum,
      titles: Object.fromEntries(entries),
      days: Object.fromEntries(days),
    }
    atomicWrite(statsPath(workspace), JSON.stringify(data, null, 2) + '\n')
  } catch { /* 统计落盘失败不影响召回本身 */ }
}

function bumpStats(workspace, row) {
  if (!hasWorkspace(workspace)) return
  try {
    // 多窗口同时召回时串行读写派生统计；锁超时或落盘失败都不影响召回本身。
    withLockSync(workspace, () => {
      const stats = readStats(workspace)
      const stamp = Number.isFinite(row?.at) ? row.at : Date.now()
      stats.total += 1
      const day = localDay(stamp)
      if (day !== '') {
        const bucket = stats.days[day] ?? { total: 0, hit: 0 }
        bucket.total += 1
        stats.days[day] = bucket
      }
      const itemTitles = Array.isArray(row?.items) ? row.items : []
      const isHit = row?.reason === 'matched' && itemTitles.length > 0
      if (isHit) {
        stats.hit += 1
        stats.usedSum += Number.isFinite(row.used) ? row.used : 0
        if (day !== '' && stats.days[day]) stats.days[day].hit += 1
        for (const title of itemTitles) {
          if (typeof title !== 'string' || title === '') continue
          const entry = stats.titles[title] ?? { count: 0, lastAt: 0 }
          entry.count += 1
          entry.lastAt = Math.max(entry.lastAt, stamp)
          stats.titles[title] = entry
        }
      }
      stats.usedAvg = stats.hit > 0 ? Math.round(stats.usedSum / stats.hit) : 0
      writeStats(workspace, stats)
    })
  } catch { /* 统计落盘或锁超时不影响召回本身 */ }
}

function cleanWrite(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.title !== 'string' || entry.title.trim() === '') return null
  const action = ['add', 'update', 'delete'].includes(entry.action) ? entry.action : 'update'
  return {
    title: entry.title.trim(),
    action,
    at: Number.isFinite(entry.at) ? entry.at : Date.now(),
    ...(typeof entry.backupId === 'string' && entry.backupId !== '' ? { backupId: entry.backupId } : {}),
  }
}

function turnLogOf(sessionId, workspace) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  if (id === '') return null
  let entry = turnLogs.get(id)
  if (!entry) {
    entry = { workspace: typeof workspace === 'string' ? workspace : '', turn: undefined, writes: [], accessed: [] }
    turnLogs.set(id, entry)
  } else if (typeof workspace === 'string' && workspace !== '' && entry.workspace !== '' && workspaceKey(entry.workspace) !== workspaceKey(workspace)) {
    entry.workspace = workspace
    entry.turn = undefined
    entry.writes = []
  } else if (entry.workspace === '' && typeof workspace === 'string') {
    entry.workspace = workspace
  }
  if (turnLogs.get(id) !== entry) turnLogs.set(id, entry)
  // 重新插入，维持最近使用的会话在末尾
  turnLogs.delete(id)
  turnLogs.set(id, entry)
  while (turnLogs.size > MAX_SESSIONS) {
    const oldest = turnLogs.keys().next().value
    if (oldest === undefined) break
    turnLogs.delete(oldest)
  }
  return entry
}

/** 新一轮开始时清空上一轮的写入回执；同一轮内的多个 step 保留。 */
export function noteTurnStart(sessionId, workspace, turn) {
  const entry = turnLogOf(sessionId, workspace)
  if (!entry) return null
  if (turn !== undefined && turn !== null && String(turn) !== '') {
    const key = String(turn)
    if (entry.turn !== key) {
      entry.turn = key
      entry.writes = []
    }
  }
  return { turn: entry.turn ?? '', writes: entry.writes.map((item) => ({ ...item })) }
}

/** 记录本轮通过工具完成的一次写入/更新/删除（只存会话内存，不落盘）。 */
export function noteSessionWrite(sessionId, workspace, entry) {
  const clean = cleanWrite(entry)
  const log = turnLogOf(sessionId, workspace)
  if (!clean || !log) return null
  if (typeof workspace === 'string' && workspace !== '') log.workspace = workspace
  log.writes.push({ ...clean })
  while (log.writes.length > MAX_TURN_WRITES) log.writes.shift()
  return { ...clean }
}

/** 记录本会话通过 search/list/read 查阅过的条目标题，供压缩后恢复使用。 */
export function noteSessionAccess(sessionId, workspace, titles) {
  const log = turnLogOf(sessionId, workspace)
  if (!log) return []
  const incoming = (Array.isArray(titles) ? titles : [titles])
    .filter(title => typeof title === 'string' && title.trim() !== '')
    .map(title => title.trim())
  for (const title of incoming) {
    if (!log.accessed.includes(title)) log.accessed.push(title)
  }
  while (log.accessed.length > 40) log.accessed.shift()
  return [...log.accessed]
}

/** 读取本会话累计查阅过的条目标题。 */
export function getSessionAccess(sessionId, workspace = '') {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const log = id !== '' ? turnLogs.get(id) : null
  if (!log) return []
  if (typeof workspace === 'string' && workspace !== '' && log.workspace !== '' && workspaceKey(log.workspace) !== workspaceKey(workspace)) return []
  return [...(log.accessed ?? [])]
}

/** 读取某会话本轮写入回执（旧到新）。 */
export function getSessionWrites(sessionId, workspace = '') {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const log = id !== '' ? turnLogs.get(id) : null
  if (!log) return []
  if (typeof workspace === 'string' && workspace !== '' && log.workspace !== '' && workspaceKey(log.workspace) !== workspaceKey(workspace)) return []
  return log.writes.map((item) => ({ ...item }))
}

/** 撤销某次写入后，只移除对应的那条回执（默认最近一条），保留本轮更早的写入记录。 */
export function removeSessionWrite(sessionId, workspace = '', backupId = '') {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const log = id !== '' ? turnLogs.get(id) : null
  if (!log || log.writes.length === 0) return null
  if (typeof workspace === 'string' && workspace !== '' && log.workspace !== '' && workspaceKey(log.workspace) !== workspaceKey(workspace)) return null
  const wanted = typeof backupId === 'string' ? backupId : ''
  let index = wanted !== '' ? log.writes.map((item) => item.backupId).lastIndexOf(wanted) : -1
  if (index < 0) {
    if (wanted !== '') return null
    index = log.writes.length - 1
  }
  const [removed] = log.writes.splice(index, 1)
  return removed ? { ...removed } : null
}

/** 清空某会话当前轮次的写入回执（例如会话结束或兜底清理）。 */
export function clearSessionWrites(sessionId) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const log = id !== '' ? turnLogs.get(id) : null
  if (log) log.writes = []
}

/** 记录本轮自动召回结果；返回可序列化副本。 */
export function noteRecallTrace(sessionId, workspace, result) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  if (id === '') return null
  turnLogOf(id, workspace)
  const items = Array.isArray(result?.items) ? result.items.map(cleanItem).filter(Boolean).slice(0, 5) : []
  const trace = {
    workspace: typeof workspace === 'string' ? workspace : '',
    at: Date.now(),
    reason: typeof result?.reason === 'string' ? result.reason : '',
    used: Number.isFinite(result?.used) ? result.used : 0,
    items,
    aliases: Array.isArray(result?.aliases) ? result.aliases.slice(0, 6) : [],
    ...(cleanRetrieval(result?.retrieval) !== null ? { retrieval: cleanRetrieval(result.retrieval) } : {}),
    skipped: Number.isFinite(result?.skipped) ? result.skipped : 0,
    skips: result?.skips && typeof result.skips === 'object'
      ? Object.fromEntries(Object.entries(result.skips).filter(([, count]) => Number.isFinite(count) && count > 0).slice(0, 8))
      : {},
  }
  noteSessionAccess(id, workspace, items.map(item => item.title))
  if (traces.has(id)) traces.delete(id)
  traces.set(id, trace)
  while (traces.size > MAX_SESSIONS) {
    const oldest = traces.keys().next().value
    if (oldest === undefined) break
    traces.delete(oldest)
  }
  if (typeof workspace === 'string' && workspace !== '') {
    const row = {
      workspace,
      at: trace.at,
      reason: trace.reason,
      used: trace.used,
      items: items.map((item) => item.title),
      skips: { ...trace.skips },
    }
    ledger.push(row)
    while (ledger.length > MAX_LEDGER) ledger.shift()
    bumpStats(workspace, row)
  }
  return getRecallTrace(id)
}

function windowStats(stats, days) {
  const now = Date.now()
  const today = new Date(now)
  let total = 0
  let hit = 0
  for (let i = 0; i < days; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const bucket = stats.days[key]
    if (bucket) {
      total += bucket.total
      hit += bucket.hit
    }
  }
  return { total, hit, empty: Math.max(0, total - hit) }
}

/** 召回忆总：最近记录（进程内）+ 持久化的按条次数与近 7/30 天趋势。 */
export function recallLedger(workspace, limit = 30) {
  const key = workspaceKey(workspace)
  const rows = []
  for (let i = ledger.length - 1; i >= 0 && rows.length < limit; i -= 1) {
    const item = ledger[i]
    if (key !== '' && workspaceKey(item.workspace) !== key) continue
    rows.push({ at: item.at, reason: item.reason, used: item.used, items: [...item.items], skips: { ...item.skips } })
  }
  const stats = key !== '' ? readStats(workspace) : emptyStats()
  const persisted = key !== '' && stats.total > 0
  const rowHit = rows.filter((row) => row.reason === 'matched' && row.items.length > 0)
  const total = persisted ? stats.total : rows.length
  const hit = persisted ? stats.hit : rowHit.length
  const usedAvg = persisted
    ? stats.usedAvg
    : (rowHit.length > 0 ? Math.round(rowHit.reduce((sum, row) => sum + (Number.isFinite(row.used) ? row.used : 0), 0) / rowHit.length) : 0)
  let topTitles = []
  if (persisted) {
    topTitles = Object.entries(stats.titles)
      .map(([title, value]) => ({ title, count: value.count, lastAt: value.lastAt }))
      .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
      .slice(0, 8)
  } else {
    const counts = new Map()
    for (const row of rowHit) for (const title of row.items) counts.set(title, (counts.get(title) ?? 0) + 1)
    topTitles = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([title, count]) => ({ title, count, lastAt: 0 }))
  }
  return {
    total,
    hit,
    empty: Math.max(0, total - hit),
    usedAvg,
    topTitles,
    trend: persisted ? { d7: windowStats(stats, 7), d30: windowStats(stats, 30) } : { d7: { total: 0, hit: 0, empty: 0 }, d30: { total: 0, hit: 0, empty: 0 } },
    persisted,
    entries: rows,
  }
}

/** 读取某会话最近一次自动召回轨迹。 */
export function getRecallTrace(sessionId) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const trace = id !== '' ? traces.get(id) : null
  if (!trace) return null
  return {
    ...trace,
    ...(trace.retrieval ? { retrieval: { ...trace.retrieval } } : {}),
    items: trace.items.map((item) => ({ ...item, matched: [...item.matched] })),
    aliases: [...trace.aliases],
    skips: { ...(trace.skips ?? {}) },
  }
}

/** 测试用：清空全部轨迹。 */
export function clearRecallTraces() {
  traces.clear()
  turnLogs.clear()
  ledger.length = 0
}
