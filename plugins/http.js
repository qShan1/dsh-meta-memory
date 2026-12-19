// 面板的只读 HTTP 接口（GET，JSON）。
//
// 走 dsh-host-webserver 的公开契约：
//   ctx.webServer.register({ kind: 'exact', path, auth: 'required', handler(req, res, peer) })
// 路径按 DSH 插件的实际约定挂在自己的命名空间下：/dsh-meta-memory/api/*。
// 不要用 /api/*——那是 DSH 宿主 API 的保留前缀，会被宿主网关截走（表现为 402/404）。
//
// 架构：路由表 + 统一错误码；每次请求从 store 的不可变快照取数据，响应带 revision 供面板判断是否变化。
// 只服务人看的面板概览与分段正文；检索与健康度是 AI 工具（meta_memory_search / meta_memory_health），不暴露给人操作。

import { readMemory, MEMORY_FILE, HANDOFF_TITLE, SHARD_DIR, redactLocalPaths } from '../engine/store.js'
import { assessMemory } from '../engine/health.js'
import { configSnapshot } from '../engine/config.js'
import { habitsRoot, readHabits } from '../engine/habits.js'
import { parseSettingsPatch, updateSettings } from '../engine/settings.js'
import { initializeProjectMemory, readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'
import { readAgentRules } from '../engine/rules.js'
import {
  service, bindEffect, listWorkspaces, knownWorkspaces, rememberWorkspace,
  resolveRequestWorkspace, defaultWorkspace, workspaceKey,
} from '../engine/host.js'

export const API_PREFIX = '/dsh-meta-memory/api'
export const ROUTES = Object.freeze(['/overview', '/section', '/settings', '/project-settings', '/initialize'])

function previewOf(body) {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

function send(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { ...JSON_HEADERS, ...extraHeaders })
  res.end(JSON.stringify(payload))
}

function fail(res, status, code, message, extraHeaders = {}) {
  return send(res, status, { ok: false, code, message }, extraHeaders)
}

function statusOf(config) {
  return configSnapshot(config)
}

function habitsInfo(config) {
  try {
    const habits = readHabits(habitsRoot())
    return { enabled: config.autoHabits === true, exists: habits.exists, chars: habits.chars }
  } catch {
    return { enabled: config.autoHabits === true, exists: false, chars: 0 }
  }
}

async function readJsonBody(req) {
  let raw = ''
  if (req !== null && typeof req === 'object' && typeof req[Symbol.asyncIterator] === 'function') {
    for await (const chunk of req) {
      raw += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      if (raw.length > 16384) return { error: '设置内容过大。' }
    }
  } else if (typeof req?.body === 'string') {
    raw = req.body
  }
  if (raw.trim() === '') return { error: '请求体为空。' }
  try {
    return { value: JSON.parse(raw) }
  } catch {
    return { error: '设置内容不是合法的 JSON。' }
  }
}

function sameWorkspace(a, b) {
  const left = workspaceKey(a)
  return left !== '' && left === workspaceKey(b)
}

/** 总控台目录：活跃会话项目 + 最近用过的项目；默认目录只有在确实已有记忆时才列入，避免把 DSH profile 当项目。 */
function hubPayload(ctx, config) {
  const roots = knownWorkspaces(ctx)
  const fallback = defaultWorkspace(ctx)
  if (fallback !== '' && !roots.some((root) => sameWorkspace(root, fallback)) && readMemory(fallback).exists) {
    roots.push(fallback)
  }
  const projects = roots.map((root) => {
    rememberWorkspace(ctx, root)
    const memory = readMemory(root)
    const health = assessMemory(memory)
    return {
      workspace: root,
      state: health.status,
      exists: memory.exists,
      layout: memory.layout,
      entries: memory.sections.length,
      chars: memory.chars,
      totalLines: memory.totalLines,
      updatedAt: memory.updatedAt,
      issues: health.issues.map((issue) => issue.code),
      healthSummary: health.summary,
      projectSettings: readProjectSettings(root),
    }
  })
  return { ok: true, scope: 'hub', status: statusOf(config), habits: habitsInfo(config), projects }
}

/** 路由处理函数表：path → ({ ctx, config, query, root }) => [status, payload] */
function table(ctx, config) {
  return {
    '/overview': ({ root }) => {
      const memory = readMemory(root)
      const health = assessMemory(memory)
      const handoff = memory.sections.find((section) => section.title === HANDOFF_TITLE)?.body ?? ''
      return [200, {
        ok: true,
        revision: memory.revision,
        workspace: root,
        projects: listWorkspaces(ctx),
        file: MEMORY_FILE,
        layout: memory.layout,
        shardDir: SHARD_DIR,
        state: health.status,
        handoff,
        health: {
          status: health.status,
          summary: health.summary,
          issues: health.issues.map((issue) => ({ code: issue.code, label: issue.label })),
        },
        tree: {
          exists: memory.exists,
          unreadable: memory.unreadable,
          entries: memory.sections.length,
          chars: memory.chars,
          totalLines: memory.totalLines,
          updatedAt: memory.updatedAt,
          sections: memory.sections.map((section) => ({
            title: section.title,
            file: section.source,
            lines: section.lines,
            chars: section.chars,
            preview: previewOf(section.body),
          })),
        },
        status: statusOf(config),
        habits: habitsInfo(config),
        projectSettings: readProjectSettings(root),
        rules: readAgentRules(root),
      }]
    },

    '/section': ({ root, query }) => {
      const title = query.get('title') || HANDOFF_TITLE
      const memory = readMemory(root)
      const found = memory.sections.find((section) => section.title === title) ?? null
      if (found === null) return [404, { ok: false, code: 'NOT_FOUND', message: `没有找到「${title}」`, revision: memory.revision }]
      return [200, {
        ok: true,
        revision: memory.revision,
        updatedAt: memory.updatedAt,
        file: found.source ?? MEMORY_FILE,
        title,
        content: found.body,
        lines: found.lines,
        chars: found.chars,
      }]
    },
  }
}

export function apply({ ctx, config, log }) {
  const server = service(ctx, 'webServer')
  if (server === undefined || typeof server.register !== 'function') {
    log.warn('webServer 服务不可用，跳过面板接口')
    return []
  }
  if (!config.httpApi) {
    log.info('面板接口已关闭')
    return []
  }
  const disposers = []
  const routes = table(ctx, config)

  function makeHandler(path) {
    return async (req, res, peer) => {
      try {
        if (config.enabled === false || config.httpApi === false) {
          fail(res, 403, 'DISABLED', '元记忆已停用。')
          return
        }
        if (peer?.principal?.kind !== 'owner') {
          fail(res, 403, 'FORBIDDEN', '只允许当前用户访问。')
          return
        }
        if (path === '/project-settings') {
          if (req.method !== 'POST') {
            fail(res, 405, 'METHOD_NOT_ALLOWED', '这个接口只接受 POST。', { allow: 'POST' })
            return
          }
          const url = new URL(req.url ?? '/', 'http://dsh-meta-memory.invalid')
          const query = url.searchParams
          const root = resolveRequestWorkspace(ctx, { session: query.get('session'), workspace: query.get('workspace') })
          if (root === null) return fail(res, 409, 'WORKSPACE_UNKNOWN', '该项目不在当前会话列表里，请从会话或设置里重新打开面板。')
          if (root === '') return fail(res, 409, 'WORKSPACE_UNRESOLVED', '无法确定项目目录：还没有活跃会话，也没有默认工作目录。')
          rememberWorkspace(ctx, root)
          const body = await readJsonBody(req)
          if (body.error !== undefined) return fail(res, 400, 'BAD_REQUEST', body.error)
          const saved = await updateProjectSettings(root, body.value)
          if (!saved.ok) {
            const status = saved.code === 'INVALID_ARGUMENT' ? 400 : 409
            return fail(res, status, saved.code, saved.message)
          }
          return send(res, 200, { ok: true, projectSettings: saved.projectSettings })
        }
        if (path === '/initialize') {
          if (req.method !== 'POST') {
            fail(res, 405, 'METHOD_NOT_ALLOWED', '这个接口只接受 POST。', { allow: 'POST' })
            return
          }
          const url = new URL(req.url ?? '/', 'http://dsh-meta-memory.invalid')
          const query = url.searchParams
          const root = resolveRequestWorkspace(ctx, { session: query.get('session'), workspace: query.get('workspace') })
          if (root === null) return fail(res, 409, 'WORKSPACE_UNKNOWN', '该项目不在当前会话列表里，请从会话或设置里重新打开面板。')
          if (root === '') return fail(res, 409, 'WORKSPACE_UNRESOLVED', '无法确定项目目录：还没有活跃会话，也没有默认工作目录。')
          rememberWorkspace(ctx, root)
          const initialized = await initializeProjectMemory(root)
          if (!initialized.ok) {
            const status = initialized.code === 'INVALID_ARGUMENT' ? 400 : 409
            return fail(res, status, initialized.code, initialized.message)
          }
          const memory = readMemory(root)
          return send(res, 200, { ok: true, created: true, state: assessMemory(memory).status, workspace: root })
        }
        if (path === '/settings') {
          if (req.method !== 'POST') {
            fail(res, 405, 'METHOD_NOT_ALLOWED', '这个接口只接受 POST。', { allow: 'POST' })
            return
          }
          const body = await readJsonBody(req)
          if (body.error !== undefined) return fail(res, 400, 'BAD_REQUEST', body.error)
          const parsed = parseSettingsPatch(body.value)
          if (parsed.error !== undefined) return fail(res, 400, 'BAD_REQUEST', parsed.error)
          const saved = await updateSettings(ctx, parsed.patch)
          if (!saved.ok) {
            const status = saved.code === 'SETTINGS_UNAVAILABLE' ? 503 : 409
            return fail(res, status, saved.code, saved.message)
          }
          const nextConfig = { ...configSnapshot(config), ...parsed.patch }
          return send(res, 200, {
            ok: true,
            status: nextConfig,
            habits: habitsInfo(nextConfig),
            applied: parsed.patch,
          })
        }
        if (req.method !== 'GET') {
          fail(res, 405, 'METHOD_NOT_ALLOWED', '这个接口只接受 GET。', { allow: 'GET' })
          return
        }
        const url = new URL(req.url ?? '/', 'http://dsh-meta-memory.invalid')
        const query = url.searchParams
        if (path === '/overview' && query.get('scope') === 'hub') {
          return send(res, 200, hubPayload(ctx, config))
        }
        const root = resolveRequestWorkspace(ctx, { session: query.get('session'), workspace: query.get('workspace') })
        if (root === null) return fail(res, 409, 'WORKSPACE_UNKNOWN', '该项目不在当前会话列表里，请从会话或设置里重新打开面板。')
        if (root === '') return fail(res, 409, 'WORKSPACE_UNRESOLVED', '无法确定项目目录：还没有活跃会话，也没有默认工作目录。')
        rememberWorkspace(ctx, root)

        const handler = routes[path]
        if (handler === undefined) return fail(res, 404, 'NOT_FOUND', '没有这个接口。')
        const [status, payload] = handler({ root, query })
        return send(res, status, payload)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.warn(`面板接口 ${path} 出错：${message}`)
        try { fail(res, 500, 'INTERNAL', `这个操作没能完成：${redactLocalPaths(message)}`) } catch { /* 响应已发出 */ }
      }
    }
  }

  for (const path of ROUTES) {
    disposers.push(bindEffect(ctx, () => server.register({
      kind: 'exact',
      path: `${API_PREFIX}${path}`,
      auth: 'required',
      handler: makeHandler(path),
    }), `dsh-meta-memory: route ${path}`))
  }
  return disposers
}