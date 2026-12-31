// 最小宿主桩：按 DSH 官方公开契约（tools / systemPrompt / webServer / workingDirectory / agents）
// 给一套假服务并记录注册内容。不依赖宿主、不碰真实 DSH profile。
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setWorkspaceTrusted } from '../engine/workspace-trust.js'
import { habitsRoot } from '../engine/habits.js'

const TEST_META_HOME = process.env.DSH_META_MEMORY_HOME || mkdtempSync(join(tmpdir(), 'dsh-test-home-'))
if (!process.env.DSH_META_MEMORY_HOME) process.env.DSH_META_MEMORY_HOME = TEST_META_HOME

export function fakeHost({ cwd = '', defaultDirectory = '', workspaces = [], trusted = true } = {}) {
  if (trusted) {
    for (const path of [cwd, defaultDirectory, ...workspaces.map((item) => typeof item === 'string' ? item : item?.path)]) {
      if (typeof path === 'string' && path !== '') setWorkspaceTrusted(path, true, habitsRoot())
    }
  }
  const tools = new Map()
  const guards = []
  const sections = []
  const routes = new Map()
  const logs = []
  const settingsUpdates = []
  const listeners = new Map()
  const agents = cwd === '' ? [] : [{ session: { id: 's1', header: { cwd } } }]

  const services = {
    tools: {
      restrict: () => { throw Error('requires agent scope') },
      register: (definition) => {
        if (tools.has(definition.name)) throw new Error(`duplicate tool ${definition.name}`)
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
      guard: (guard) => {
        guards.push(guard)
        return () => { const index = guards.indexOf(guard); if (index >= 0) guards.splice(index, 1) }
      },
    },
    systemPrompt: {
      section: (section) => {
        sections.push(section)
        return () => { const index = sections.indexOf(section); if (index >= 0) sections.splice(index, 1) }
      },
    },
    webServer: {
      register: (route) => {
        for (const field of ['kind', 'path', 'handler']) {
          if (route?.[field] === undefined) throw new Error(`webServer.register 缺少 ${field}`)
        }
        if (route.kind !== 'exact' && route.kind !== 'prefix') throw new Error(`未知 kind ${route.kind}`)
        if (typeof route.handler !== 'function') throw new Error('handler 必须是函数')
        if (route.auth !== undefined && !['required', 'anonymous', 'deny'].includes(route.auth) && typeof route.auth !== 'function') {
          throw new Error(`未知 auth ${String(route.auth)}`)
        }
        if (routes.has(route.path)) throw new Error(`duplicate route ${route.path}`)
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
    workingDirectory: {
      get: (session) => session?.header?.cwd ?? '',
      defaultDirectory,
    },
    agents: {
      list: () => agents,
      get: (sessionId) => agents.find((agent) => agent.session.id === sessionId),
    },
    workspaceRegistry: {
      list: () => workspaces.map((path) => (typeof path === 'string' ? { path } : path)),
    },
    settings: {
      async update(namespace, patch) {
        settingsUpdates.push({ namespace, patch })
        return { ...patch }
      },
    },
  }

  const ctx = {
    get(key) { return services[key] },
    effect(fn, label) {
      const result = fn()
      return typeof result === 'function' ? result : () => {}
    },
    on(name, listener) {
      const list = listeners.get(name) ?? []
      list.push(listener)
      listeners.set(name, list)
      return () => {
        const index = list.indexOf(listener)
        if (index >= 0) list.splice(index, 1)
      }
    },
    logger: (ns) => ({
      info: (m) => logs.push(`info ${ns} ${m}`),
      warn: (m) => logs.push(`warn ${ns} ${m}`),
      error: (m) => logs.push(`error ${ns} ${m}`),
    }),
  }

  /** 按 Cordis waterfall 约定跑 tools/pre-execute；测试里只验证我们注册的审批门。 */
  async function preExecute(exec) {
    let next = async () => ({ kind: 'allow' })
    for (const listener of [...(listeners.get('tools/pre-execute') ?? [])].reverse()) {
      const inner = next
      next = () => listener(exec, inner)
    }
    return next()
  }

  function scopedAgent(session) {
    const masks = new Set()
    const restrictCalls = []
    const scoped = { ...services.tools, restrict: ({ deny }) => {
      restrictCalls.push([...deny])
      const mask = new Set(deny)
      masks.add(mask)
      return () => masks.delete(mask)
    } }
    const agent = { session, ctx: { get: key => key === 'tools' ? scoped : services[key] } }
    const visible = () => [...tools.keys()].filter(k => ![...masks].some(mask => mask.has(k)))
    return { agent, visible, masks, restrictCalls }
  }
  return { ctx, tools, scopedAgent, guards, sections, routes, logs, services, settingsUpdates, listeners, preExecute }
}

/** 调一个假路由；handler 自行 writeHead/res.end，这里收结果。默认模拟宿主已认证的 owner peer。 */
export async function callRoute(route, { method = 'GET', url = '/', peer = { principal: { kind: 'owner' } }, body } = {}) {
  const handler = typeof route === 'function' ? route : route?.handler
  if (typeof handler !== 'function') throw new Error('route 没有 handler')
  const req = {
    method,
    url,
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
    },
  }
  const res = {
    status: 0,
    headers: {},
    text: '',
    writeHead(status, headers) { this.status = status; this.headers = headers ?? {} },
    end(chunk) { if (chunk !== undefined) this.text += String(chunk) },
  }
  await handler(req, res, peer)
  let json = null
  try { json = JSON.parse(res.text) } catch { json = null }
  return { status: res.status, headers: res.headers, text: res.text, json }
}
