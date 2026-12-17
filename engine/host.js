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
    if (found !== '') return found
  } catch { /* 忽略 */ }
  return ''
}

/** 当前活跃会话（用于面板列项目、以及无会话时的兜底）。 */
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

/** 已知项目目录：活跃会话的工作目录去重，默认目录殿后。 */
export function listWorkspaces(ctx) {
  const seen = new Map()
  const add = (path) => {
    const value = clean(path)
    if (value === '') return
    const key = value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    if (!seen.has(key)) seen.set(key, value)
  }
  for (const agent of activeAgents(ctx)) add(workspaceOfSession(ctx, agent?.session))
  add(defaultWorkspace(ctx))
  return [...seen.values()]
}

function activeWorkspaces(ctx) {
  const seen = new Set()
  const out = []
  for (const agent of activeAgents(ctx)) {
    const path = workspaceOfSession(ctx, agent?.session)
    const key = path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    if (path !== '' && !seen.has(key)) { seen.add(key); out.push(path) }
  }
  return out
}

/**
 * 面板请求对应的项目目录：
 *   1. `session` 参数且能解析到活跃会话 → 该会话的工作目录；
 *   2. `workspace` 参数且等于某个已知目录 → 该目录；
 *   3. 都没给 → 活跃会话目录优先（多个时取第一个），没有活跃会话才退回默认目录。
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
    const key = requested.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    return known.find((path) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === key) ?? null
  }
  const active = activeWorkspaces(ctx)
  if (active.length > 0) return active[0]
  return defaultWorkspace(ctx) || known[0] || ''
}