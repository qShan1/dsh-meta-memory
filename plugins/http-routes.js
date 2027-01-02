// 面板 HTTP 接口处理器：路由方法、请求校验、错误映射与响应数据。
// 服务器注册、鉴权、method 兜底与 JSON 封包在 plugins/http.js；共享工具在 http-shared.js；只读查询在 http-query-routes.js。

import { handleLearning, learningFor } from './learning.js'
import { recallForTurn } from '../engine/recall.js'
import { getRecallTrace, getSessionWrites, removeSessionWrite } from '../engine/recall-trace.js'
import { maintainMetaOnFeedback, updateSectionMeta } from '../engine/section-meta.js'
import { toolSearch, restoreRecycleEntry, purgeRecycleEntry } from '../engine/actions.js'
import { restoreHistory, restoreHistoryEntry, readMemory } from '../engine/store.js'
import { readRecycle, recycleItemView, RECYCLE_LIMIT } from '../engine/recycle.js'
import { scanLegacyMemory } from '../engine/import-scan.js'
import { flagSkippable, listOrigins, registerOrigins, revokeOrigin } from '../engine/import-origin.js'
import { importMemory } from '../engine/portable.js'
import { recheckEntryWrite } from '../engine/entry-guard.js'
import { forgetMemory, readForgotten } from '../engine/forget.js'
import { getSessionOverride, setSessionOverride } from '../engine/session-overrides.js'
import { detectBadEntries, quarantineEntry, readQuarantine, restoreQuarantined } from '../engine/quarantine.js'
import { resolveConflict } from '../engine/conflicts.js'
import { applyMergePreview } from '../engine/merge-apply.js'
import { subscribeMemoryEvents } from '../engine/events.js'
import { configSnapshot } from '../engine/config.js'
import { habitsRoot, readHabits, saveHabits, readProjectHabits, saveProjectHabits, USER_HABITS_LIMIT } from '../engine/habits.js'
import { pruneHistory, clearHistory } from '../engine/history.js'
import { markTidyBaseline, clearTidyBaseline, tidyReport } from '../engine/maintenance.js'
import { dismissPostWriteCheck } from '../engine/post-write-check.js'
import { recordFeedback } from '../engine/usage-feedback.js'
import { parseSettingsPatch, updateSettings } from '../engine/settings.js'
import { deleteProjectMemory, initializeProjectMemory, readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'
import { saveAgentRules } from '../engine/rules.js'
import { restoreHiddenWorkspaces, setWorkspaceHidden } from '../engine/hidden-workspaces.js'
import { isWorkspaceTrusted, setWorkspaceTrusted } from '../engine/workspace-trust.js'
import { currentVersion, readBundledAnnouncements, checkForUpdate, fetchRemoteAnnouncements } from '../engine/updates.js'
import { installLatestUpdate } from '../engine/update-install.js'
import { installUpdateInHost } from '../engine/host-update.js'
import { knownWorkspaces } from '../engine/host.js'
import { bubbleModelCatalog, generateBubbleLine } from './bubble.js'
import { listEmbeddingModels, listRerankModels, ensureOllamaModel } from '../engine/semantic.js'
import { queryRoutes } from './http-query-routes.js'
import {
  hubPayload, failure, objectPayload, workspaceOrFailure, jsonBodyOrFailure,
  failedSave, sameWorkspace, habitsInfo,
} from './http-shared.js'

export const ROUTES = Object.freeze(['/overview', '/search', '/section', '/section-meta', '/graph', '/recall-latest', '/settings', '/project-settings', '/initialize', '/events', '/announcements', '/update', '/update-install', '/habits', '/history', '/history-restore', '/history-clear', '/maintenance-report', '/post-write-check', '/rules', '/memory-delete', '/memory-forget', '/memory-quarantine', '/session-override', '/memory-recycle', '/memory-import', '/workspace-hide', '/workspace-trust', '/injection-preview', '/learning', '/conflict-resolve', '/bubble-models', '/bubble-line', '/retrieval-models', '/usage-feedback', '/merge-preview', '/merge-preview/apply'])

/** 每个路由的 method 约束与处理函数；handler 返回 [status, payload]，SSE 返回 null。 */
const MAX_EVENT_STREAMS = 32
let activeEventStreams = 0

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
    '/search': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        // Keep interactive panel searches local, even with a remote embedding provider.
        const input = objectPayload(body.value)
        if (input.previewRecall === true) {
          if (!isWorkspaceTrusted(workspace.root)) {
            return [200, { ok: true, active: false, reason: 'untrusted', used: 0, items: [], text: '', chars: 0 }]
          }
          const settings = readProjectSettings(workspace.root)
          const active = !!(config.enabled && config.inject && settings.enabled && settings.autoRecall)
          return [200, { ok: true, active, ...recallForTurn(workspace.root, input.query, config.maxInjectChars, settings.recallAliases, { mutedTitles: settings.autoRecallMutedTitles }) }]
        }
        const result = toolSearch(workspace.root, input)
        return [result.ok ? 200 : 400, result]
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
    '/section-meta': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const outcome = await updateSectionMeta(workspace.root, objectPayload(body.value))
        if (!outcome.ok) {
          const status = outcome.code === 'REVISION_CONFLICT' ? 409 : outcome.code === 'NOT_FOUND' ? 404 : 400
          return [status, outcome]
        }
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/recall-latest': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const sessionId = typeof query.get('session') === 'string' ? query.get('session').trim() : ''
        if (sessionId === '') return [200, { ok: true, trace: null, writes: [] }]
        if (sessionId.length > 200) return failure(400, 'INVALID_ARGUMENT', 'session 参数过长。')
        const trace = getRecallTrace(sessionId)
        const writes = getSessionWrites(sessionId, workspace.root)
        if (trace && trace.workspace !== '' && trace.workspace !== workspace.root) return [200, { ok: true, trace: null, writes: [] }]
        return [200, { ok: true, trace, writes }]
      },
    },
    '/usage-feedback': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const title = typeof payload.title === 'string' ? payload.title.trim() : ''
        const outcome = payload.outcome
        if (title === '') return failure(400, 'INVALID_ARGUMENT', '缺少条目标题。')
        if (outcome !== 'adopted' && outcome !== 'rejected') return failure(400, 'INVALID_ARGUMENT', 'outcome 只能是 adopted 或 rejected。')
        const record = recordFeedback(workspace.root, title, outcome)
        if (record === null) return failure(400, 'INVALID_ARGUMENT', '条目标题过长或无效。')
        if (outcome === 'adopted') {
          try { await maintainMetaOnFeedback(workspace.root, title, outcome) } catch { /* 元信息自动维护失败不影响反馈记录 */ }
        }
        return [200, { ok: true, workspace: workspace.root, feedback: record }]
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
    '/merge-preview': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/merge-preview']({ root: workspace.root, query })
      },
    },
    '/merge-preview/apply': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const outcome = await applyMergePreview(workspace.root, objectPayload(body.value))
        if (!outcome.ok) {
          const status = outcome.code === 'STALE_PREVIEW' || outcome.code === 'REVISION_CONFLICT' ? 409
            : outcome.code === 'NOT_FOUND' ? 404 : 400
          return [status, outcome]
        }
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/conflict-resolve': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const outcome = await resolveConflict(workspace.root, objectPayload(body.value))
        if (!outcome.ok) {
          const status = outcome.code === 'REVISION_CONFLICT' ? 409 : (outcome.code === 'NOT_FOUND' ? 404 : 400)
          return [status, outcome]
        }
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/events': {
      methods: ['GET'],
      run: ({ req, res }) => {
        if (typeof res.write !== 'function') {
          return failure(500, 'STREAM_UNSUPPORTED', '当前环境不支持事件流。')
        }
        if (activeEventStreams >= MAX_EVENT_STREAMS) {
          return failure(503, 'TOO_MANY_STREAMS', '事件流连接数已达上限，请关闭多余的面板窗口后重试。')
        }
        activeEventStreams += 1
        let cleaningUp = false
        const cleanup = () => {
          if (cleaningUp) return
          cleaningUp = true
          activeEventStreams = Math.max(0, activeEventStreams - 1)
          clearInterval(ping)
          unsubscribe()
        }
        let unsubscribe = () => {}
        let ping = null
        try {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          })
          try { res.write(': connected\n\n') } catch { /* 客户端已断开 */ }
          unsubscribe = subscribeMemoryEvents((event) => {
            try { res.write(`data: ${JSON.stringify(event)}\n\n`) } catch { /* 客户端已断开 */ }
          })
          ping = setInterval(() => {
            try { res.write(': ping\n\n') } catch { /* 客户端已断开 */ }
          }, 25000)
          if (typeof ping.unref === 'function') ping.unref()
          if (typeof req.on === 'function') {
            req.on('close', cleanup)
            req.on('error', cleanup)
          }
          if (typeof res.on === 'function') {
            res.on('close', cleanup)
            res.on('error', cleanup)
          }
          return null
        } catch (error) {
          cleanup()
          throw error
        }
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
    '/bubble-models': {
      methods: ['GET'],
      run: async () => [200, await bubbleModelCatalog(ctx)],
    },
    '/bubble-line': {
      methods: ['POST'],
      run: async ({ req }) => {
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const result = await generateBubbleLine(ctx, objectPayload(body.value))
        return [result.ok ? 200 : result.code === 'LIMIT' ? 429 : result.code === 'INVALID' ? 400 : 502, result]
      },
    },
    '/retrieval-models': {
      methods: ['POST'],
      run: async ({ req }) => {
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const target = payload.target === 'rerank' ? 'rerank' : 'embedding'
        const text = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
        const apiKeyInput = text(payload.apiKey)
        const baseInput = text(payload.baseUrl)
        if (baseInput !== '' && !/^https?:\/\//i.test(baseInput)) {
          return [400, { ok: false, code: 'BAD_REQUEST', message: '接口地址必须以 http:// 或 https:// 开头。' }]
        }
        if (target === 'embedding' && payload.action === 'localSetup') {
          const result = await ensureOllamaModel({ ollamaUrl: baseInput || config.ollamaUrl || 'http://127.0.0.1:11434' }, text(payload.model, 120) || 'qwen3-embedding:0.6b')
          return [200, result]
        }
        const raw = {
          embeddingMode: config.embeddingMode,
          ollamaUrl: config.ollamaUrl,
          embeddingBaseUrl: config.embeddingBaseUrl,
          embeddingModel: config.embeddingModel,
          embeddingApiKey: apiKeyInput !== '' ? apiKeyInput : config.embeddingApiKey,
          rerankMode: config.rerankMode,
          rerankBaseUrl: config.rerankBaseUrl,
          rerankModel: config.rerankModel,
          rerankApiKey: apiKeyInput !== '' ? apiKeyInput : config.rerankApiKey,
        }
        if (target === 'embedding') {
          if (['local', 'openai', 'off', 'auto', 'ollama'].includes(payload.source)) raw.embeddingMode = payload.source
          if (baseInput !== '') {
            if (payload.source === 'openai') raw.embeddingBaseUrl = baseInput
            else if (payload.source === 'local' || payload.source === 'auto' || payload.source === 'ollama') raw.ollamaUrl = baseInput
          }
          return [200, await listEmbeddingModels(raw)]
        }
        if (['off', 'openai', 'dashscope'].includes(payload.source)) raw.rerankMode = payload.source
        if (baseInput !== '') raw.rerankBaseUrl = baseInput
        return [200, await listRerankModels(raw)]
      },
    },
    '/update': {
      methods: ['GET'],
      run: async () => {
        const [update, announcements] = await Promise.all([checkForUpdate(), fetchRemoteAnnouncements()])
        if (!update.ok) return [502, update]
        return [200, { ...update, announcements }]
      },
    },
    '/update-install': {
      methods: ['POST'],
      run: async ({ req }) => {
        let version = ''
        try {
          const body = await jsonBodyOrFailure(req)
          if (body.reply) {
            const code = Array.isArray(body.reply) ? body.reply[1]?.code : ''
            const message = Array.isArray(body.reply) ? body.reply[1]?.message : ''
            if (!(code === 'BAD_REQUEST' && typeof message === 'string' && message.includes('请求体为空'))) return body.reply
          } else if (body.value !== null && typeof body.value === 'object' && typeof body.value.version === 'string') {
            version = body.value.version.trim()
          }
        } catch { /* 没有可读取的请求体时按最新版本安装 */ }
        let result = await installUpdateInHost(ctx, { version })
        if (result?.fallback === true) result = await installLatestUpdate()
        if (result.ok) return [200, result]
        const code = typeof result.code === 'string' ? result.code : ''
        if (code === 'UPDATE_INSTALL_BUSY' || code === 'UPDATE_CANCELLED' || code === 'LINKED_INSTALL' || code === 'INSTALL_PATH_MISMATCH' || code === 'INSTALL_NOT_FOUND' || code === 'PROFILE_NOT_FOUND' || code === 'PROFILE_UNEXPECTED' || code === 'PNPM_RESTART_REQUIRED') {
          return [409, result]
        }
        if (code === 'HOST_MANAGER_UNAVAILABLE') return [503, result]
        if (code === 'UPDATE_FETCH_FAILED' || code === 'UPDATE_TIMEOUT' || code === 'UPDATE_BAD_RESPONSE' || code === 'UPDATE_INTEGRITY_FAILED') {
          return [502, result]
        }
        return [500, result]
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
    '/workspace-trust': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        if (typeof payload.trusted !== 'boolean') return failure(400, 'INVALID_ARGUMENT', 'trusted 必须是布尔值。')
        const saved = setWorkspaceTrusted(workspace.root, payload.trusted)
        if (!saved.ok) return failedSave(saved, { INVALID_ARGUMENT: 400, SYMLINK_REFUSED: 409 }, 409)
        if (!payload.trusted) learningFor(ctx)?.cancel(workspace.root)
        return [200, { ok: true, workspace: workspace.root, trusted: isWorkspaceTrusted(workspace.root) }]
      },
    },
    '/learning': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const result = await handleLearning(ctx, config, workspace.root, objectPayload(body.value))
        if (result.ok) return [200, result]
        const status = ['INVALID', 'DUPLICATE', 'CASE_LIMIT'].includes(result.code) ? 400 : result.code === 'LOCAL_ERROR' ? 503 : 409
        return [status, { ...result, message: '记忆学习操作未完成，请检查项目与学习设置。' }]
      },
    },
    '/graph': {
      methods: ['GET'],
      run: ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        return queries['/graph']({ root: workspace.root, query })
      },
    },
    '/memory-delete': {
      methods: ['POST'],
      run: async ({ query }) => {
        const workspace = workspaceOrFailure(ctx, query, { remember: false })
        if (workspace.reply) return workspace.reply
        learningFor(ctx)?.cancel(workspace.root)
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
    '/memory-forget': {
      methods: ['GET', 'POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        if (req.method === 'GET') {
          const list = readForgotten(workspace.root)
          return [200, { ok: true, count: list.items.length, broken: list.broken === true, workspace: workspace.root }]
        }
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const result = await forgetMemory(workspace.root, payload.title, payload.expectedRevision)
        if (!result.ok) return failedSave(result, { INVALID_ARGUMENT: 400, NOT_FOUND: 404 }, 409)
        return [200, { ...result, workspace: workspace.root }]
      },
    },
    '/session-override': {
      methods: ['GET', 'POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const sessionId = typeof query?.session === 'string' ? query.session.trim() : ''
        if (sessionId === '') return failure(400, 'INVALID_ARGUMENT', '缺少会话 ID。')
        if (req.method === 'GET') {
          return [200, { ok: true, sessionId, override: getSessionOverride(workspace.root, sessionId), workspace: workspace.root }]
        }
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const result = setSessionOverride(workspace.root, sessionId, {
          ...(typeof payload.autoRecall === 'boolean' ? { autoRecall: payload.autoRecall } : {}),
        })
        if (!result.ok) return failure(400, result.code ?? 'INVALID_ARGUMENT', result.message)
        return [200, { ...result, workspace: workspace.root }]
      },
    },
    '/memory-quarantine': {
      methods: ['GET', 'POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        if (req.method === 'GET') {
          const memory = readMemory(workspace.root)
          return [200, { ok: true, workspace: workspace.root, detected: detectBadEntries(memory), items: readQuarantine(workspace.root) }]
        }
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        if (payload.action === 'restore') {
          const result = await restoreQuarantined(workspace.root, payload.id)
          if (!result.ok) return failure(result.code === 'NOT_FOUND' ? 404 : 400, result.code, result.message)
          return [200, { ...result, workspace: workspace.root }]
        }
        const title = typeof payload.title === 'string' ? payload.title.trim() : ''
        if (title === '') return failure(400, 'INVALID_ARGUMENT', '缺少条目标题。')
        const result = await quarantineEntry(workspace.root, title, typeof payload.reason === 'string' ? payload.reason : 'manual')
        if (!result.ok) return failure(result.code === 'NOT_FOUND' ? 404 : 400, result.code ?? 'QUARANTINE_FAILED', result.message)
        return [200, { ...result, workspace: workspace.root }]
      },
    },
    '/memory-recycle': {
      methods: ['GET', 'POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        if (req.method === 'GET') {
          const recycle = readRecycle(workspace.root)
          const memory = readMemory(workspace.root)
          return [200, {
            ok: true,
            items: recycle.items.map(recycleItemView),
            limit: RECYCLE_LIMIT,
            revision: memory.revision,
            recovered: recycle.recovered === true,
            warning: recycle.ok ? undefined : '回收站文件损坏，当前按空列表显示。',
            workspace: workspace.root,
          }]
        }
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const action = payload.action === 'restore' ? 'restore' : (payload.action === 'purge' ? 'purge' : '')
        if (action === '') return failure(400, 'INVALID_ARGUMENT', 'action 只能是 restore 或 purge。')
        const outcome = action === 'restore'
          ? await restoreRecycleEntry(workspace.root, payload)
          : purgeRecycleEntry(workspace.root, payload.id)
        if (!outcome.ok) {
          const status = outcome.code === 'NOT_FOUND' ? 404 : (outcome.code === 'TITLE_EXISTS' || outcome.code === 'REVISION_CONFLICT' ? 409 : 400)
          return [status, outcome]
        }
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/memory-import': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        if (payload.action === 'origins') {
          return [200, { ok: true, origins: listOrigins(workspace.root, { includeRevoked: payload.includeRevoked === true }) }]
        }
        if (payload.action === 'revoke-origin') {
          const sourceId = typeof payload.sourceId === 'string' ? payload.sourceId.trim() : ''
          if (sourceId === '') return failure(400, 'INVALID_ARGUMENT', '缺少要撤销的来源。')
          const revoked = revokeOrigin(workspace.root, sourceId)
          if (!revoked.ok) return failure(404, 'NOT_FOUND', '没有找到这个导入来源。')
          return [200, { ok: true, origin: { sourceId, revoked: true } }]
        }
        const sourceName = typeof payload.sourceName === 'string' ? payload.sourceName.trim().slice(0, 120) : ''
        if (payload.action === 'scan') {
          const scanned = scanLegacyMemory(typeof payload.text === 'string' ? payload.text : '', sourceName === '' ? {} : { sourceName })
          if (!scanned.ok) return failure(400, 'INVALID_ARGUMENT', scanned.message)
          const memory = readMemory(workspace.root)
          const existing = new Set(memory.sections.map((section) => section.title))
          const flagged = flagSkippable(scanned.sections, [...existing])
          return [200, {
            ok: true,
            sourceName,
            candidates: flagged.map((section, index) => ({
              index,
              title: section.title,
              body: section.body,
              chars: section.body.length,
              lines: section.body === '' ? 0 : section.body.split('\n').length,
              excerpt: section.body.replace(/\s+/g, ' ').trim().slice(0, 120),
              exists: existing.has(section.title),
              skip: section.skip === true,
              duplicate: section.duplicate === true,
            })),
            count: scanned.count,
            revision: memory.revision,
          }]
        }
        if (payload.action !== 'import') return failure(400, 'INVALID_ARGUMENT', 'action 只能是 scan、import、origins 或 revoke-origin。')
        const sections = Array.isArray(payload.sections) ? payload.sections : null
        if (sections === null || sections.length === 0 || sections.length > 200) {
          return failure(400, 'INVALID_ARGUMENT', 'sections 需要是 1–200 条要导入的条目。')
        }
        const clean = []
        for (const item of sections) {
          if (item === null || typeof item !== 'object') return failure(400, 'INVALID_ARGUMENT', '每个导入条目都需要 title 和 body。')
          const title = typeof item.title === 'string' ? item.title.trim() : ''
          const bodyText = typeof item.body === 'string' ? item.body : ''
          if (title === '' || bodyText.trim() === '') return failure(400, 'INVALID_ARGUMENT', '导入条目的 title 或 body 为空。')
          const blockedImport = recheckEntryWrite(workspace.root, title, bodyText)
          if (blockedImport) return failure(400, blockedImport.code ?? 'ENTRY_BLOCKED', blockedImport.message)
          clean.push({ title, body: bodyText })
        }
        const outcome = await importMemory(workspace.root, { format: 'meta-memory/v2', sections: clean }, { replace: false })
        if (!outcome.ok) return [400, outcome]
        let origin = null
        try {
          const originName = sourceName === '' ? '粘贴导入' : sourceName
          const registered = registerOrigins(workspace.root, [{ sourceName: originName, sections: clean }])
          origin = { sourceName: originName, registered: registered.registered }
        } catch { /* 来源登记失败不影响已完成的导入 */ }
        return [200, { ...outcome, workspace: workspace.root, origin }]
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
        const outcome = Object.hasOwn(payload, 'title')
          ? await restoreHistoryEntry(workspace.root, id, payload.title, expectedRevision)
          : await restoreHistory(workspace.root, id, expectedRevision)
        if (!outcome.ok) {
          const status = outcome.code === 'HISTORY_NOT_FOUND' ? 404 : (outcome.code === 'REVISION_CONFLICT' ? 409 : 400)
          return [status, outcome]
        }
        const sessionId = typeof query.get('session') === 'string' ? query.get('session').trim() : ''
        if (sessionId !== '') removeSessionWrite(sessionId, workspace.root, id)
        return [200, { ...outcome, workspace: workspace.root }]
      },
    },
    '/maintenance-report': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        const action = typeof payload.action === 'string' ? payload.action : 'mark'
        if (action === 'mark') {
          const baseline = markTidyBaseline(workspace.root)
          if (baseline === null) return failure(400, 'NO_MEMORY', '当前项目还没有可整理的记忆。')
          return [200, { ok: true, baseline, report: tidyReport(workspace.root) }]
        }
        if (action === 'clear') {
          clearTidyBaseline(workspace.root)
          return [200, { ok: true, report: null }]
        }
        return failure(400, 'INVALID_ARGUMENT', 'action 只能是 mark 或 clear。')
      },
    },
    '/post-write-check': {
      methods: ['POST'],
      run: async ({ req, query }) => {
        const workspace = workspaceOrFailure(ctx, query)
        if (workspace.reply) return workspace.reply
        const body = await jsonBodyOrFailure(req)
        if (body.reply) return body.reply
        const payload = objectPayload(body.value)
        if (payload.action !== 'dismiss') return failure(400, 'INVALID_ARGUMENT', 'action 只能是 dismiss。')
        const dismissed = dismissPostWriteCheck(workspace.root)
        return [200, { ok: true, dismissed }]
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
        const { embeddingApiKey, rerankApiKey, ...publicPatch } = parsed.patch
        const nextConfig = { ...configSnapshot(config), ...publicPatch }
        if (embeddingApiKey !== undefined) nextConfig.embeddingApiKeySet = embeddingApiKey !== ''
        if (rerankApiKey !== undefined) nextConfig.rerankApiKeySet = rerankApiKey !== ''
        return [200, {
          ok: true,
          status: nextConfig,
          habits: habitsInfo(nextConfig),
          applied: publicPatch,
        }]
      },
    },
  }
}

export function createRoutes(ctx, config) {
  return endpoints(ctx, config, queryRoutes(ctx, config))
}
