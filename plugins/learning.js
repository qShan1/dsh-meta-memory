import { Worker } from 'node:worker_threads'
import { isAbsolute, resolve } from 'node:path'
import { digest } from '../engine/extract.js'
import { activeSettings, capturePolicy, learningAction } from '../engine/learning.js'
import { noteLearningFailure, readLearning } from '../engine/learning-state.js'
import { isDshProfileDir, isSubagentSession, workspaceOfSession } from '../engine/host.js'
import { emitMemoryEvent } from '../engine/events.js'
import { isWorkspaceTrusted } from '../engine/workspace-trust.js'
import { previewTools } from './tool-preview.js'
import { learningModel, judgeBatch } from './learning-model.js'

const controllers = new WeakMap()
export const learningFor = ctx => controllers.get(ctx)
const workspaceKey = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path)
const matches = (current, turn) => current && turn.generation === current.generation && turn.policy === current.policy
const localError = () => ({ ok: false, code: 'LOCAL_ERROR' })

function inWorker(root, job, options, flag = new Int32Array(new SharedArrayBuffer(4))) {
  return new Promise(resolveJob => {
    try {
      const worker = new Worker(new URL('../engine/learning-worker.js', import.meta.url), {
        execArgv: [], workerData: { type: 'meta-memory', root, ...job, options, flag },
      })
      let result
      worker.once('message', value => { result = value })
      worker.once('error', () => { result = localError() })
      worker.once('exit', code => resolveJob(code === 0 && result || localError()))
    } catch { resolveJob(localError()) }
  })
}

function humanMessage(event) {
  const msg = event?.data
  return msg?.source?.kind === 'user' && (!msg.role || msg.role === 'user') && !msg.source.channel
    && typeof msg.id === 'string' && !!msg.id && !event.sourceEventSeqs?.length && (!event.surfaceOp || event.surfaceOp === 'append')
}

function mainWorkspace(ctx, session) {
  if (!session?.id || isSubagentSession(session) || session.header?.origin || session.header?.parentSession
    || session.header?.delegationDepth || session.header?.channel || session.channel || session.origin === 'channel') return ''
  const root = workspaceOfSession(ctx, session)
  if (!root || !isAbsolute(root) || isDshProfileDir(root) || !isWorkspaceTrusted(root)) return ''
  return resolve(root)
}

function controllerFor(ctx, config, log) {
  const open = new Map(), queues = new Map()
  let closed = false
  function cancel(root) {
    const key = workspaceKey(root)
    for (const [id, item] of open) if (item.key === key) open.delete(id)
    const q = queues.get(key)
    if (!q) return
    clearTimeout(q.timer)
    q.abort?.abort()
    Atomics.store(q.flag, 0, 1)
    q.turns.length = 0
    queues.delete(key)
  }

  async function execute(q, turns) {
    if (closed || !config.enabled || !isWorkspaceTrusted(q.root)) return
    const current = capturePolicy(q.root)
    if (!current) return
    const state = readLearning(q.root)
    turns = turns.filter(t => matches(current, t) && !state.seen.includes(t.id))
    if (!turns.length) return
    const settings = activeSettings(q.root)
    if (!settings) return
    if (current.model && current.mode !== 'off') {
      const route = learningModel(ctx)
      if (route?.provider === current.model.provider && route.model === current.model.model) {
        q.abort = new AbortController()
        const allowed = () => !closed && config.enabled && isWorkspaceTrusted(q.root) && !Atomics.load(q.flag, 0)
          && matches(capturePolicy(q.root), turns[0]) && !q.abort.signal.aborted
        try {
          await judgeBatch(ctx, q.root, turns, state, settings, route, q.abort, allowed)
        } catch { /* No quota lock or model access. Continue locally. */ }
        finally { q.abort = null }
      }
    }
    if (closed || !config.enabled || Atomics.load(q.flag, 0)) return
    const outcome = await inWorker(q.root, { turns }, { budget: config.maxInjectChars }, q.flag)
    if (!outcome.ok && !['DISABLED', 'SKIPPED'].includes(outcome.code)) {
      const code = typeof outcome.code === 'string' && outcome.code !== '' ? outcome.code : 'LOCAL_ERROR'
      log.warn(`本轮记忆学习未完成（${code}），请在学习面板检查。`)
      if (typeof q.root === 'string' && q.root !== '') await noteLearningFailure(q.root, code)
    }
    if (outcome.ok && !closed) {
      emitMemoryEvent({ type: 'learning-end', workspace: q.root, revision: outcome.revision, changed: outcome.written > 0 })
    }
  }
  function flushQueue(q) {
    clearTimeout(q.timer)
    if (q.running) return q.running
    q.running = (async () => {
      while (!closed && q.turns.length) {
        try { await execute(q, q.turns.splice(0, 12)) } catch (err) {
          const code = typeof err?.code === 'string' && err.code !== '' ? err.code : 'LOCAL_ERROR'
          log.warn(`本轮记忆学习已跳过（${code}）。`)
          if (typeof q.root === 'string' && q.root !== '') { try { await noteLearningFailure(q.root, code) } catch { /* 状态损坏时不阻断队列 */ } }
        }
      }
    })().finally(() => {
      q.running = null
      if (queues.get(q.key) === q && !q.turns.length) queues.delete(q.key)
    })
    return q.running
  }
  function enqueue(item) {
    let q = queues.get(item.key)
    if (!q) {
      if (queues.size >= 16) return
      q = { root: item.root, key: item.key, flag: new Int32Array(new SharedArrayBuffer(4)), turns: [] }
      queues.set(item.key, q)
    }
    const id = digest([item.session, item.ids])
    if (q.turns.length >= 48 || q.turns.some(t => t.id === id)) return
    q.turns.push({ id, session: item.session, recall: item.recall, text: item.text, generation: item.policy.generation, capture: item.policy.capture,
      policy: item.policy.policy })
    if (!q.running && !q.timer) {
      q.timer = setTimeout(() => { void flushQueue(q) }, 550)
      q.timer.unref?.()
    }
  }

  function observe(session, event) {
    if (closed || !config.enabled || !session?.id || !['turn/start', 'user/message', 'turn/end'].includes(event?.type)) return
    const sid = session.id
    try {
      const { data } = event
      if (event.type === 'turn/start') {
        open.delete(sid)
        if (!Number.isSafeInteger(data?.turn) || data.turn < 0) return
        const root = mainWorkspace(ctx, session)
        if (!root) return
        const policy = capturePolicy(root)
        if (!policy) return
        if (open.size >= 64) open.delete(open.keys().next().value)
        open.set(sid, { key: workspaceKey(root), root, policy, session: digest(sid), turn: data.turn, ids: [], text: '', at: Date.now() })
        return
      }
      const item = open.get(sid)
      if (!item) return
      if (event.type === 'user/message') {
        if (!humanMessage(event) || item.ids.includes(data.id)) return
        if (item.ids.length >= 6) { open.delete(sid); return }
        item.ids.push(data.id)
        if (item.policy.mode === 'off') return // Background-only jobs do not read message content.
        if (!Array.isArray(data.content) || data.content.length > 16
          || data.content.some(b => b?.type !== 'text' || typeof b.text !== 'string' || b.text.length > 5000)) {
          open.delete(sid)
          return
        }
        item.text += (item.text ? '\n' : '') + data.content.map(b => b.text).join('\n')
        if (item.text.length > 5000) open.delete(sid)
        return
      }
      open.delete(sid)
      if (data?.turn !== item.turn || data.reason?.kind !== 'completed' || !item.ids.length || Date.now() - item.at > 3_600_000) return
      const root = mainWorkspace(ctx, session)
      if (!root || workspaceKey(root) !== item.key) return
      enqueue(item)
    } catch { open.delete(sid) }
  }

  return {
    observe, cancel,
    noteRecall(session, reason, used) {
      const item = open.get(session?.id)
      if (item?.policy.evaluation && !item.recall) item.recall = { reason, used }
    },
    busy: root => queues.has(workspaceKey(root)),
    flush: () => Promise.all([...queues.values()].map(flushQueue)),
    dispose() {
      closed = true
      open.clear()
      for (const q of queues.values()) cancel(q.root)
    },
  }
}

export async function handleLearning(ctx, config, root, input) {
  if (isDshProfileDir(root)) return { ok: false, code: 'DISABLED' }
  if (!isWorkspaceTrusted(root)) return { ok: false, code: 'WORKSPACE_UNTRUSTED', message: '请先在项目面板确认信任此工作区。' }
  const route = learningModel(ctx)
  const controller = learningFor(ctx)
  try {
    const options = { budget: config.maxInjectChars, route }
    // Route heavy scans and history evaluation off the session event loop.
    const result = input.action === 'configure' || input.action === 'reset'
      ? await learningAction(root, input, options)
      : await inWorker(root, { input }, options)
    if (!result.ok && !['configure', 'preview', 'get'].includes(input.action) && !['DISABLED', 'BROKEN', 'CANCELLED', 'CANCELED'].includes(result.code)) {
      await noteLearningFailure(root, result.code)
    }
    if (result.ok && input.action === 'preview') result.tools = previewTools(root, config, input.text)
    if (result.ok && (input.action === 'configure' || input.action === 'reset')) controller?.cancel(root)
    if (result.changed) emitMemoryEvent({ type: 'learning-end', workspace: root, revision: result.revision, changed: true })
    if (result.ok && result.token) return { ...result, route, busy: !!controller?.busy(root) }
    return result
  } catch { return localError() }
}

export function apply({ ctx, config, log }) {
  if (typeof ctx?.on !== 'function') return []
  const controller = controllerFor(ctx, config, log)
  const off = ctx.on('session/event', controller.observe)
  controllers.set(ctx, controller)
  return [() => { controller.dispose(); controllers.delete(ctx); if (typeof off === 'function') off() }]
}

