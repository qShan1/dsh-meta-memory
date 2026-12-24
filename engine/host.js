// 宿主服务访问层：只依赖 DSH 官方公开的 Cordis 服务。
//
//   ctx.tools.register(definition)            → disposer
//   ctx.systemPrompt.section({name, order, text, ...}) → disposer
//   ctx.webServer.register({kind, path, auth, handler}) → disposer
//   ctx.workingDirectory.get(session) / .defaultDirectory
//   ctx.agents.list() / .get(sessionId)       → Agent（agent.session 带 header.cwd）
//
// 所有访问都容错：服务缺失时返回 undefined，由调用方决定降级还是跳过。

export function makeLog(logger, namespace = 'dsh-meta-memory') {
  let sink = logger
  if (typeof logger === 'function') {
    try { sink = logger(namespace) } catch { sink = logger }
  }
  const call = (level, message) => {
    try {
      const fn = sink?.[level]
      if (typeof fn === 'function') fn.call(sink, message)
      else if (level === 'error' && typeof sink?.warn === 'function') sink.warn(message)
    } catch { /* 日志失败不影响主流程 */ }
  }
  return {
    info: (message) => call('info', message),
    warn: (message) => call('warn', message),
    error: (message) => call('error', message),
  }
}

/** 取一个 Cordis 服务；没有就是 undefined。 */
export function service(ctx, key) {
  try {
    const found = typeof ctx?.get === 'function' ? ctx.get(key) : ctx?.[key]
    return found ?? (typeof ctx?.[key] === 'object' ? ctx[key] : undefined)
  } catch {
    return undefined
  }
}

/** 把一次注册挂到插件生命周期上（有 ctx.effect 就用它）。 */
export function bindEffect(ctx, fn, label) {
  if (typeof ctx?.effect === 'function') {
    try { return ctx.effect(fn, label) } catch { /* 退回直接调用 */ }
  }
  return fn()
}

function clean(path) {
  return typeof path === 'string' && path.trim() !== '' ? path.trim() : ''
}

/** 规范化工作目录键：Windows 不区分大小写和斜杠方向；POSIX 保留大小写与反斜杠字符。 */
export function workspaceKey(path) {
  let value = clean(path).replace(/\/+/g, '/')
  if (process.platform === 'win32') value = value.replace(/\\/g, '/').toLowerCase()
  if (value.length > 1) value = value.replace(/\/+$/, '')
  return value
}

/** DSH profile 目录不是用户项目；避免把默认目录兜底到 profile 后读写或展示其中内容。 */
export function isDshProfileDir(path) {
  const value = clean(path).replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase()
  return /(?:^|\/)\.dsh\/profiles\/[^/]+(?:\/|$)/.test(value)
}

// 每个插件实例（ctx）记住最近真正接触过的项目目录：活跃会话退出后，总控仍能列出刚用过的项目。
const recentByCtx = new WeakMap()

/** 记住一个项目目录（按 ctx 隔离，最多 12 个，最近使用在前）。 */
export function rememberWorkspace(ctx, path) {
  const value = clean(path)
  if (value === '') return
  if (ctx === null || (typeof ctx !== 'object' && typeof ctx !== 'function')) return
  const key = workspaceKey(value)
  const list = recentByCtx.get(ctx) ?? []
  const next = [value, ...list.filter((item) => workspaceKey(item) !== key)]
  if (next.length > 12) next.length = 12
  recentByCtx.set(ctx, next)
}

export function recentWorkspaces(ctx) {
  if (ctx === null || (typeof ctx !== 'object' && typeof ctx !== 'function')) return []
  return [...(recentByCtx.get(ctx) ?? [])]
}

/** 一个 Session 的工作目录：workingDirectory 投影优先，会话头 cwd 兜底。 */
export function workspaceOfSession(ctx, session) {
  if (session === undefined || session === null) return ''
  try {
    const wd = service(ctx, 'workingDirectory')
    if (typeof wd?.get === 'function') {
      const found = clean(wd.get(session))
      if (found !== '') return found
    }
  } catch { /* 退回 header */ }
  return clean(session.header?.cwd)
}

/**
 * 命令行工具调用时的工作区：exec.agent → 会话工作目录 → 默认目录。
 * @param {any} ctx
 * @param {any} agent - exec.agent
 */
export function workspaceOfAgent(ctx, agent) {
  const fromSession = workspaceOfSession(ctx, agent?.session)
  if (fromSession !== '') return fromSession
  return defaultWorkspace(ctx)
}

/** 部署默认工作目录：workingDirectory.defaultDirectory，否则启动目录之外的兜底为空。 */
export function defaultWorkspace(ctx) {
  try {
    const wd = service(ctx, 'workingDirectory')
    const found = clean(wd?.defaultDirectory)
    if (found !== '' && !isDshProfileDir(found)) return found
  } catch { /* 忽略 */ }
  return ''
}

/** 当前活跃会话（用于面板列项目、以及无会话时的兜底）。 */
/** 是否是子智能体会话（DSH 会话头 origin === 'subagent'；兼容少量旧字段）。 */
export function isSubagentSession(session) {
  if (session === null || typeof session !== 'object') return false
  const origin = String(session.header?.origin ?? session.origin ?? session.kind ?? '').toLowerCase()
  return origin === 'subagent' || origin === 'sub-agent' || origin === 'sub_agent'
}

export function isSubagentAgent(agent) {
  return isSubagentSession(agent?.session)
}

export function activeAgents(ctx) {
  try {
    const agents = service(ctx, 'agents')
    if (typeof agents?.list === 'function') {
      const list = agents.list()
      return Array.isArray(list) ? list : []
    }
  } catch { /* 忽略 */ }
  return []
}

/** 按会话 id 找活跃 Agent。 */
export function agentById(ctx, sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  try {
    const agents = service(ctx, 'agents')
    if (typeof agents?.get === 'function') return agents.get(sessionId)
  } catch { /* 忽略 */ }
  return undefined
}

function dedupeWorkspaces(paths) {
  const seen = new Map()
  for (const path of paths) {
    const value = clean(path)
    if (value === '') continue
    const key = workspaceKey(value)
    if (!seen.has(key)) seen.set(key, value)
  }
  return [...seen.values()]
}

function activeWorkspaces(ctx) {
  return dedupeWorkspaces(activeAgents(ctx).map((agent) => workspaceOfSession(ctx, agent?.session)))
}

/** 一个持久工作区的目录：DSH 0.3 直接带 path；DSH 0.4 起目录归属 Environment，经主目录接口读取。 */
function registryWorkspacePath(registry, entry) {
  const direct = clean(entry?.path ?? entry?.directory)
  if (direct !== '') return direct
  const environmentId = clean(entry?.defaultEnvironmentId)
  if (environmentId === '') return ''
  try {
    return clean(registry?.environments?.mainDirectory?.(environmentId))
  } catch {
    return ''
  }
}

/** DSH 持久工作区登记表（侧栏项目）：重启后仍然保留，用来展示所有已知项目。 */
function registryWorkspaces(ctx) {
  try {
    const registry = service(ctx, 'workspaceRegistry')
    if (typeof registry?.list !== 'function') return []
    const entries = registry.list()
    if (!Array.isArray(entries)) return []
    return dedupeWorkspaces(entries
      .map((entry) => registryWorkspacePath(registry, entry))
      .filter((path) => path !== '' && !isDshProfileDir(path)))
  } catch {
    return []
  }
}

/** 总控目录：活跃会话项目在前，其次是 DSH 持久工作区，再是最近接触过的项目；不含 profile 占位。 */
export function knownWorkspaces(ctx) {
  return dedupeWorkspaces([...activeWorkspaces(ctx), ...registryWorkspaces(ctx), ...recentWorkspaces(ctx)])
}

/** 已知项目目录：活跃会话 + 最近使用；一个都没有时才退回默认目录。 */
export function listWorkspaces(ctx) {
  const known = knownWorkspaces(ctx)
  if (known.length > 0) return known
  const fallback = defaultWorkspace(ctx)
  return fallback === '' ? [] : [fallback]
}

/**
 * 面板请求对应的项目目录：
 *   1. `session` 参数且能解析到活跃会话 → 该会话的工作目录；
 *   2. `workspace` 参数且等于某个已知目录 → 该目录；
 *   3. 都没给 → 活跃会话目录优先，其次最近使用的项目，最后才退回默认目录。
 * @returns {string | null} 空串表示暂无可用目录；null 表示参数指向未知目录。
 */
export function resolveRequestWorkspace(ctx, { session, workspace }) {
  const sessionId = clean(session)
  if (sessionId !== '') {
    const agent = agentById(ctx, sessionId)
    if (agent !== undefined) {
      const found = workspaceOfSession(ctx, agent?.session)
      if (found !== '') return found
    }
  }
  const known = listWorkspaces(ctx)
  const requested = clean(workspace)
  if (requested !== '') {
    const key = workspaceKey(requested)
    return known.find((path) => workspaceKey(path) === key) ?? null
  }
  const active = activeWorkspaces(ctx)
  if (active.length > 0) return active[0]
  const recent = recentWorkspaces(ctx)
  if (recent.length > 0) return recent[0]
  return defaultWorkspace(ctx) || known[0] || ''
}