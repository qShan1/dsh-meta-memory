// 最近一次按问题自动召回的内存轨迹：仅用于当前会话的状态菜单展示，不落盘、不进模型上下文。
// 服务重启或会话结束后自然清空；保留最近 60 个会话即可。

const MAX_SESSIONS = 60
const MAX_LEDGER = 200
const traces = new Map()
const ledger = []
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
    matched: Array.isArray(item.matched) ? item.matched.filter((term) => typeof term === 'string').slice(0, 6) : [],
  }
}

/** 记录本轮自动召回结果；返回可序列化副本。 */
export function noteRecallTrace(sessionId, workspace, result) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  if (id === '') return null
  const items = Array.isArray(result?.items) ? result.items.map(cleanItem).filter(Boolean).slice(0, 5) : []
  const trace = {
    workspace: typeof workspace === 'string' ? workspace : '',
    at: Date.now(),
    reason: typeof result?.reason === 'string' ? result.reason : '',
    used: Number.isFinite(result?.used) ? result.used : 0,
    items,
    aliases: Array.isArray(result?.aliases) ? result.aliases.slice(0, 6) : [],
    skipped: Number.isFinite(result?.skipped) ? result.skipped : 0,
    skips: result?.skips && typeof result.skips === 'object'
      ? Object.fromEntries(Object.entries(result.skips).filter(([, count]) => Number.isFinite(count) && count > 0).slice(0, 8))
      : {},
  }
  if (traces.has(id)) traces.delete(id)
  traces.set(id, trace)
  while (traces.size > MAX_SESSIONS) {
    const oldest = traces.keys().next().value
    if (oldest === undefined) break
    traces.delete(oldest)
  }
  if (typeof workspace === 'string' && workspace !== '') {
    ledger.push({
      workspace,
      at: trace.at,
      reason: trace.reason,
      used: trace.used,
      items: items.map((item) => item.title),
      skips: { ...trace.skips },
    })
    while (ledger.length > MAX_LEDGER) ledger.shift()
  }
  return getRecallTrace(id)
}

/** 集中召回账本（进程内，最多 200 条）：返回某工作区最近记录与命中统计。 */
export function recallLedger(workspace, limit = 30) {
  const key = workspaceKey(workspace)
  const rows = [];
  for (let i = ledger.length - 1; i >= 0 && rows.length < limit; i -= 1) {
    const item = ledger[i]
    if (key !== '' && workspaceKey(item.workspace) !== key) continue
    rows.push({ at: item.at, reason: item.reason, used: item.used, items: [...item.items], skips: { ...item.skips } })
  }
  if (rows.length === 0) return { total: 0, hit: 0, empty: 0, usedAvg: 0, topTitles: [], entries: [] }
  let hit = 0, used = 0
  const counts = new Map()
  for (const row of rows) {
    if (row.reason === 'matched' && row.items.length > 0) {
      hit += 1
      used += row.used
      for (const title of row.items) counts.set(title, (counts.get(title) ?? 0) + 1)
    }
  }
  const topTitles = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([title, count]) => ({ title, count }))
  return { total: rows.length, hit, empty: rows.length - hit, usedAvg: hit > 0 ? Math.round(used / hit) : 0, topTitles, entries: rows }
}

/** 读取某会话最近一次自动召回轨迹。 */
export function getRecallTrace(sessionId) {
  const id = typeof sessionId === 'string' ? sessionId : ''
  const trace = id !== '' ? traces.get(id) : null
  if (!trace) return null
  return {
    ...trace,
    items: trace.items.map((item) => ({ ...item, matched: [...item.matched] })),
    aliases: [...trace.aliases],
    skips: { ...(trace.skips ?? {}) },
  }
}

/** 测试用：清空全部轨迹。 */
export function clearRecallTraces() {
  traces.clear()
  ledger.length = 0
}