// 面板 HTTP 接口处理器：路由方法、请求校验、错误映射与响应数据。
// 服务器注册、鉴权、method 兜底与 JSON 封包在 plugins/http.js。

import { existsSync } from 'node:fs'
import { readMemory, restoreHistory, MEMORY_FILE, HANDOFF_TITLE, SHARD_DIR, isHandoffTitle } from '../engine/store.js'
import { reviewMemory } from '../engine/review.js'
import { subscribeMemoryEvents } from '../engine/events.js'
import { configSnapshot } from '../engine/config.js'
import { habitsRoot, readHabits, saveHabits, readProjectHabits, saveProjectHabits, USER_HABITS_LIMIT } from '../engine/habits.js'
import { listHistory, readHistorySnapshot, diffMemorySections, HISTORY_LIMIT, pruneHistory, clearHistory } from '../engine/history.js'
import { parseSettingsPatch, updateSettings } from '../engine/settings.js'
import { deleteProjectMemory, hasProjectFiles, initializeProjectMemory, readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'
import { readAgentRules, saveAgentRules } from '../engine/rules.js'
import { readHiddenWorkspaces, restoreHiddenWorkspaces, setWorkspaceHidden, isHiddenWorkspace } from '../engine/hidden-workspaces.js'
import { previewProjectInjection } from './inject.js'
import { currentVersion, readBundledAnnouncements, checkForUpdate, fetchRemoteAnnouncements } from '../engine/updates.js'
import {
  listWorkspaces, knownWorkspaces, rememberWorkspace,
  resolveRequestWorkspace, defaultWorkspace, workspaceKey,
} from '../engine/host.js'

export const ROUTES = Object.freeze(['/overview', '/section', '/settings', '/project-settings', '/initialize', '/events', '/announcements', '/update', '/habits', '/history', '/history-restore', '/history-clear', '/rules', '/memory-delete', '/workspace-hide', '/injection-preview'])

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

function projectHabitsInfo(root, projectSettings) {
  const enabled = projectSettings?.autoHabits === true
  try {
    const habits = readProjectHabits(root)
    return { enabled, exists: habits.exists, chars: habits.chars }
  } catch {
    return { enabled, exists: false, chars: 0 }
  }
}

async function readJsonBody(req) {
  let raw = ''
  if (req !== null && typeof req === 'object' && typeof req[Symbol.asyncIterator] === 'function') {
    for await (const chunk of req) {
      raw += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      if (raw.length > 100000) return { error: '请求内容过大。' }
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
  // 工作目录被删或移动后，DSH 的持久工作区登记表可能仍残留旧路径；总控不再展示已不存在的目录。
  // 用户主动从列表移除的项目保存在本机隐藏名单，只影响总控展示，不删除文件或 DSH 登记。
  const hidden = readHiddenWorkspaces()
  const roots = knownWorkspaces(ctx).filter((root) => existsSync(root) && !isHiddenWorkspace(root, hidden))
  const fallback = defaultWorkspace(ctx)
  if (fallback !== '' && !roots.some((root) => sameWorkspace(root, fallback)) && readMemory(fallback).exists && !isHiddenWorkspace(fallback, hidden)) {
    roots.push(fallback)
  }
  const projects = roots.map((root) => {
    rememberWorkspace(ctx, root)
    const memory = readMemory(root)
    const review = reviewMemory(memory)
    const projectSettings = readProjectSettings(root)
    const state = memory.unreadable
      ? 'error'
      : !memory.exists
        ? 'missing'
        : memory.sections.length === 0
          ? 'empty'
          : 'ready'
    return {
      workspace: root,
      state,
      exists: memory.exists,
      layout: memory.layout,
      entries: memory.sections.length,
      chars: memory.chars,
      totalLines: memory.totalLines,
      updatedAt: memory.updatedAt,
      sections: memory.sections.map((section) => ({
        title: section.title,
        lines: section.lines,
        chars: section.chars,
        updatedAt: section.updatedAt ?? 0,
      })),
      issues: review.issues.map((issue) => issue.code),
      review: {
        count: review.issues.length,
        issues: review.issues.map((issue) => ({ code: issue.code, label: issue.label })),
      },
      projectSettings,
      projectHabits: projectHabitsInfo(root, projectSettings),
    }
  })
  return {
    ok: true,
    scope: 'hub',
    status: statusOf(config),
    habits: habitsInfo(config),
    rules: { global: readAgentRules('').global },
    hiddenCount: hidden.length,
    projects,
  }
}

/** 只读 GET 查询处理表：path → ({ ctx, config, query, root }) => [status, payload] */
function table(ctx, config) {
  return {
    '/overview': ({ root }) => {
      const memory = readMemory(root)
      const review = reviewMemory(memory)
      const handoffSection = memory.sections.find((section) => isHandoffTitle(section.title))
      const handoff = handoffSection?.body ?? ''
      const projectSettings = readProjectSettings(root)
      return [200, {
        ok: true,
        revision: memory.revision,
        workspace: root,
        projects: listWorkspaces(ctx).filter((item) => existsSync(item)),
        file: MEMORY_FILE,
        layout: memory.layout,
        shardDir: SHARD_DIR,
        handoff,
        handoffTitle: handoffSection?.title ?? null,
        hasProjectFiles: hasProjectFiles(root),
        review: {
          count: review.issues.length,
          issues: review.issues.map((issue) => ({ code: issue.code, label: issue.label })),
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
            updatedAt: section.updatedAt ?? 0,
            preview: previewOf(section.body),
          })),
        },
        status: statusOf(config),
        habits: habitsInfo(config),
        projectSettings,
        projectHabits: projectHabitsInfo(root, projectSettings),
        rules: readAgentRules(root),
      }]
    },

    '/section': ({ root, query }) => {
      const requested = query.get('title') || ''
      const memory = readMemory(root)
      const wantsHandoff = requested === '' || isHandoffTitle(requested)
      const found = wantsHandoff
        ? (memory.sections.find((section) => isHandoffTitle(section.title)) ?? null)
        : (memory.sections.find((section) => section.title === requested) ?? null)
      if (found === null) {
        const shown = requested || HANDOFF_TITLE
        return [404, { ok: false, code: 'NOT_FOUND', message: `没有找到「${shown}」`, revision: memory.revision }]
      }
      return [200, {
        ok: true,
        revision: memory.revision,
        updatedAt: memory.updatedAt,
        file: found.source ?? MEMORY_FILE,
        title: found.title,
        content: found.body,
        lines: found.lines,
        chars: found.chars,
      }]
    },

    '/history': ({ root, query }) => {
      const id = query.get('id') || ''
      const memory = readMemory(root)
      if (id === '') {
        const settings = readProjectSettings(root)
        const retentionDays = settings.historyRetentionDays ?? 0
        const pruned = pruneHistory(root, retentionDays)
        return [200, {
          ok: true,
          revision: memory.revision,
          limit: HISTORY_LIMIT,
          retentionDays,
          pruned,
          entries: listHistory(root),
        }]
      }
      const snapshot = readHistorySnapshot(root, id)
      if (snapshot === null) {
        return [404, { ok: false, code: 'HISTORY_NOT_FOUND', message: '没有找到这条历史快照，可能已被清理。' }]
      }
      const { sections, ...meta } = snapshot
      return [200, {
        ok: true,
        currentRevision: memory.revision,
        snapshot: meta,
        diff: diffMemorySections(memory.sections, sections),
      }]
    },

    '/injection-preview': ({ root }) => {
      return [200, { ok: true, ...previewProjectInjection(root, config) }]
    },
  }
}

// ---- 公共请求处理 ----------------------------------------------------------

function failure(status, code, message) {
  return [status, { ok: false, code, message }]
}

function objectPayload(value) {
  return value !== null && typeof value === 'object' ? value : {}
}

function workspaceOrFailure(ctx, query, { remember = true } = {}) {
  const root = resolveRequestWorkspace(ctx, { session: query.get('session'), workspace: query.get('workspace') })
  if (root === null) return { reply: failure(409, 'WORKSPACE_UNKNOWN', '该项目不在当前会话列表里，请从会话或设置里重新打开面板。') }
  if (root === '') return { reply: failure(409, 'WORKSPACE_UNRESOLVED', '无法确定项目目录：还没有活跃会话，也没有默认工作目录。') }
  if (remember) rememberWorkspace(ctx, root)
  return { root }
}

async function jsonBodyOrFailure(req) {
  const body = await readJsonBody(req)
  if (body.error !== undefined) return { reply: failure(400, 'BAD_REQUEST', body.error) }
  return { value: body.value }
}

function failedSave(saved, statusByCode, fallbackStatus) {
  const status = statusByCode[saved.code] ?? fallbackStatus
  return failure(status, saved.code, saved.message)
}

/** 每个路由的 method 约束与处理函数；handler 返回 [status, payload]，SSE 返回 null。 */
function endpoints(ctx, config, queries) {
  return {
    '/overview': {
      methods: ['GET'],
      run: ({ query }) => {
        if (query.get('scope') === 'hub') return [200, hubPayload(ctx, config)]
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/overview']({ root: workspace.root, query })
      },
    },
    '/section': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/section']({ root: workspace.root, query })
      },
    },
    '/history': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/history']({ root: workspace.root, query })
      },
    },
    '/injection-preview': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/injection-preview']({ root: workspace.root, query })
      },
    },
    '/events': {
      methods: ['GET'],
      run: ({ req, res }) => {
        if (typeof res.write !== 'function') {
          return failure(500, 'STREAM_UNSUPPORTED', '当前环境不支持事件流。')
        }
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })
        try { res.write(': connected\n\n') } catch { /* 客户端已断开 */ }
        const unsubscribe = subscribeMemoryEvents((event) => {
          try { res.write(`data: ${JSON.stringify(event)}\n\n`) } catch { /* 客户端已断开 */ }
        })
        const ping = setInterval(() => {
          try { res.write(': ping\n\n') } catch { /* 客户端已断开 */ }
        }, 25000)
        if (typeof ping.unref === 'function') ping.unref()
        let cleaned = false
        const cleanup = () => {
          if (cleaned) return
          cleaned = true
          clearInterval(ping)
          unsubscribe()
        }
        if (typeof req.on === 'function') {
          req.on('close', cleanup)
          req.on('error', cleanup)
        }
        if (typeof res.on === 'function') {
          res.on('close', cleanup)
          res.on('error', cleanup)
        }
        return null
      },
    },
    '/announcements': {
      methods: ['GET'],
      run: () => [200, {
        ok: true,
        current: currentVersion(),
        items: readBundledAnnouncements(),
      }],
    },
    '/update': {
      methods: ['GET'],
      run: async () => {
        const [update, announcements] = await Promise.all([checkForUpdate(), fetchRemoteAnnouncements()])
        if (!update.ok) return [502, update]
        return [200, { ...update, announcements }]
      },
    },
    '/project-settings': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const saved = await updateProjectSettings(workspace.root, body.value)
        if (!saved.ok) return failedSave(saved, { INVALID_ARGUMENT: 400 }, 409)
        const pruned = body.value?.historyRetentionDays !== undefined
          ? pruneHistory(workspace.root, saved.projectSettings.historyRetentionDays)
          : 0
        return [200, { ok: true, projectSettings: saved.projectSettings, pruned }]
      },
    },
    '/initialize': {
      methods: ['POST'],
      run: async ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const initialized = await initializeProjectMemory(workspace.root)
        if (!initialized.ok) return failedSave(initialized, { INVALID_ARGUMENT: 400 }, 409)
        return [200, { ok: true, created: true, workspace: workspace.root }]
      },
    },
    '/habits': {
      methods: ['GET', 'POST'],
      run: async ({ req, query }) => {
        const scope = query.get('scope') === 'project' ? 'project' : 'global'
        let root = ''
        if (scope === 'project') {
          const workspace = workspaceOrFailure(ctx, query)
          if (workspace.reply) return workspace.reply
          root = workspace.root
        }
        const enabled = () => scope === 'project'
          ? readProjectSettings(root).autoHabits === true
          : config.autoHabits === true
        const readCurrent = () => scope === 'project' ? readProjectHabits(root) : readHabits(habitsRoot())
        if (req.method === 'GET') {
          const current = readCurrent()
          return [200, {
            ok: true,
            scope,
            enabled: enabled(),
            exists: current.exists,
            chars: current.chars,
            revision: current.revision,
            body: current.body,
            limit: USER_HABITS_LIMIT,
          }]
        }
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const input = {
          mode: payload.mode === 'delete' ? 'delete' : 'upsert',
          body: typeof payload.body === 'string' ? payload.body : '',
          expectedRevision: typeof payload.expectedRevision === 'string' ? payload.expectedRevision : '',
        }
        const saved = scope === 'project'
          ? await saveProjectHabits(root, input)
          : await saveHabits(habitsRoot(), input)
        if (!saved.ok) return failedSave(saved, { REVISION_CONFLICT: 409 }, 400)
        const current = readCurrent()
        return [200, {
          ok: true,
          scope,
          enabled: enabled(),
          exists: current.exists,
          chars: current.chars,
          revision: current.revision,
          body: current.body,
          limit: USER_HABITS_LIMIT,
          message: saved.message,
        }]
      },
    },
    '/rules': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const scope = payload.scope === 'project' ? 'project' : (payload.scope === 'global' ? 'global' : '')
        if (scope === '') return failure(400, 'INVALID_ARGUMENT', 'scope 只能是 global / project。')
        if (typeof payload.content !== 'string') return failure(400, 'INVALID_ARGUMENT', '规则内容必须是字符串。')
        let root = ''
        if (scope === 'project') {
          const workspace = workspaceOrFailure(ctx, query)
          if (workspace.reply) return workspace.reply
          root = workspace.root
        }
        const saved = saveAgentRules(root, scope, payload.content)
        if (!saved.ok) return failedSave(saved, { INVALID_ARGUMENT: 400 }, 409)
        return [200, { ok: true, scope, workspace: root, rules: saved.rules }]
      },
    },
    '/workspace-hide': {
      methods: ['POST'],
      run: async ({ req }) => {
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        if (payload.restoreAll === true) {
          const hidden = restoreHiddenWorkspaces()
          return [200, { ok: true, hidden, hiddenCount: hidden.length }]
        }
        const workspace = typeof payload.workspace === 'string' ? payload.workspace.trim() : ''
        if (workspace === '') return failure(400, 'INVALID_ARGUMENT', '缺少项目目录。')
        const known = knownWorkspaces(ctx)
        if (!known.some((item) => sameWorkspace(item, workspace))) {
          return failure(409, 'WORKSPACE_UNKNOWN', '这个项目不在当前项目列表里。')
        }
        const hidden = setWorkspaceHidden(workspace, payload.hidden !== false)
        return [200, { ok: true, workspace, hidden, hiddenCount: hidden.length }]
      },
    },
    '/memory-delete': {
      methods: ['POST'],
      run: async ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query, { remember: false })
        if (workspace.reply) return workspace.reply
        const removed = await deleteProjectMemory(workspace.root)
        if (!removed.ok) return failedSave(removed, { INVALID_ARGUMENT: 400 }, 409)
        return [200, { ok: true, workspace: workspace.root, removed: removed.removed }]
      },
    },
    '/history-clear': {
      methods: ['POST'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const removed = clearHistory(workspace.root)
        return [200, { ok: true, removed, workspace: workspace.root }]
      },
    },
    '/history-restore': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const id = typeof payload.id === 'string' ? payload.id : ''
        const expectedRevision = typeof payload.expectedRevision === 'string' ? payload.expectedRevision : ''
        if (id === '') return failure(400, 'INVALID_ARGUMENT', '缺少要回滚的历史版本。')
        const outcome = await restoreHistory(workspace.root, id, expectedRevision)
        if (!outcome.ok) {
          const status = outcome.code === 'HISTORY_NOT_FOUND' ? 404 : (outcome.code === 'REVISION_CONFLICT' ? 409 : 400)
          return [status, outcome]
        }
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/settings': {
      methods: ['POST'],
      run: async ({ req }) => {
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const parsed = parseSettingsPatch(body.value)
        if (parsed.error !== undefined) return failure(400, 'BAD_REQUEST', parsed.error)
        const saved = await updateSettings(ctx, parsed.patch)
        if (!saved.ok) return failedSave(saved, { SETTINGS_UNAVAILABLE: 503 }, 409)
        const nextConfig = { ...configSnapshot(config), ...parsed.patch }
        return [200, {
          ok: true,
          status: nextConfig,
          habits: habitsInfo(nextConfig),
          applied: parsed.patch,
        }]
      },
    },
  }
}

export function createRoutes(ctx, config) {
  return endpoints(ctx, config, table(ctx, config))
}
