// 最近一次按问题自动召回的内存轨迹：仅用于当前会话的状态菜单展示，不落盘、不进模型上下文。
// 服务重启或会话结束后自然清空；保留最近 60 个会话即可。

const MAX_SESSIONS = 60
const traces = new Map()

function cleanItem(item) {
  if (!item || typeof item.title !== 'string' || item.title === '') return null
  return {
    title: item.title,
    excerpt: typeof item.excerpt === 'string' ? item.excerpt : '',
    ...(typeof item.appliesTo === 'string' && item.appliesTo !== '' ? { appliesTo: item.appliesTo } : {}),
    ...(typeof item.kind === 'string' && item.kind !== '' ? { kind: item.kind } : {}),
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
  }
  if (traces.has(id)) traces.delete(id)
  traces.set(id, trace)
  while (traces.size > MAX_SESSIONS) {
    const oldest = traces.keys().next().value
    if (oldest === undefined) break
    traces.delete(oldest)
  }
  return getRecallTrace(id)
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
  }
}

/** 测试用：清空全部轨迹。 */
export function clearRecallTraces() {
  traces.clear()
}