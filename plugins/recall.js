import { declinesContext } from '../engine/user-intent.js'
import { learningFor } from './learning.js'
import { randomUUID } from 'node:crypto'
import { isDshProfileDir, isSubagentSession, workspaceOfSession } from '../engine/host.js'
import { readProjectSettings } from '../engine/project-settings.js'
import { getSessionOverride } from '../engine/session-overrides.js'
import { recallForTurn } from '../engine/recall.js'
import { noteRecallTrace, noteTurnStart } from '../engine/recall-trace.js'
import { emitMemoryEvent } from '../engine/events.js'
import { isWorkspaceTrusted } from '../engine/workspace-trust.js'

// DSH 0.3 UserMessage. Keep source separate from the human message and freeze every level.
function contextMessage(text) {
  return Object.freeze({
    id: randomUUID(), role: 'user',
    source: Object.freeze({ kind: 'plugin:meta-memory', form: 'recall' }),
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
  })
}

function userText(messages) {
  if (messages.some(m => m?.source?.kind === 'plugin:meta-memory')) return ''
  const user = messages.filter(m => m?.source?.kind === 'user' && !m.source.channel && (!m.role || m.role === 'user'))
  if (user.length !== 1 || !Array.isArray(user[0].content)) return ''
  return user[0].content.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n')
}

// Static sections, recall and scoped tools share this gate, including when
// tools are disabled. Keep a turn number only. A later step cannot restore
// context within the same opted-out turn.
export function turnPrivacy() {
  const muted = new WeakMap()
  return {
    observe(agent, turn, messages) {
      if (!agent || !Array.isArray(messages)) return false
      const known = Number.isSafeInteger(turn)
      if (known && muted.has(agent) && muted.get(agent) === turn) return true
      const human = messages.filter(m => m?.source?.kind === 'user' && !m.source.channel && (!m.role || m.role === 'user'))
      if (known || human.length) muted.delete(agent)
      if (human.length) {
        const text = human.flatMap(m => Array.isArray(m.content) ? m.content : [])
          .filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n')
        if (declinesContext(text)) muted.set(agent, turn)
      }
      return muted.has(agent)
    },
    has: agent => muted.has(agent),
  }
}

export function apply({ ctx, config, log, privacy }) {
  if (typeof ctx?.on !== 'function') return []
  return [ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter' || payload?.signal?.aborted) return decision
    try {
      const turnSession = payload?.agent?.session
      if (turnSession && !isSubagentSession(turnSession)) {
        let turnRoot = ''
        try { turnRoot = workspaceOfSession(ctx, turnSession) ?? '' } catch { turnRoot = '' }
        noteTurnStart(turnSession.id, turnRoot, payload?.turn)
      }
    } catch { /* 轮次写入回执失败不影响召回 */ }
    if (!config.enabled || !config.inject) return decision
    try {
      if (privacy?.observe(payload?.agent, payload?.turn, decision.messages ?? payload?.messages)) return decision
      const session = payload?.agent?.session
      if (!session || isSubagentSession(session)) return decision
      const query = userText(decision.messages)
      if (!query) return decision
      const root = workspaceOfSession(ctx, session)
      if (!root || isDshProfileDir(root)) return decision
      const publishTrace = (recallResult) => {
        const trace = noteRecallTrace(session.id, root, recallResult)
        if (trace !== null) emitMemoryEvent({ type: 'recall', workspace: root, sessionId: session.id, trace })
      }
      if (!isWorkspaceTrusted(root)) {
        publishTrace({ reason: 'untrusted', used: 0, items: [] })
        return decision
      }
      const settings = readProjectSettings(root)
      const sessionOverride = getSessionOverride(root, session.id)
      if (!settings.enabled || !settings.autoRecall || sessionOverride?.autoRecall === false) {
        publishTrace({ reason: settings.enabled ? (sessionOverride?.autoRecall === false ? 'session_off' : 'disabled') : 'off', used: 0, items: [] })
        return decision
      }
      const result = recallForTurn(root, query, config.maxInjectChars, settings.recallAliases, {
        mutedTitles: settings.autoRecallMutedTitles,
      })
      if (payload.signal?.aborted) return decision
      publishTrace(result)
      learningFor(ctx)?.noteRecall(session, result.reason, result.used)
      if (!result.text) return decision
      return { ...decision, messages: [contextMessage(result.text), ...decision.messages] }
    } catch {
      log.warn('本轮记忆召回失败，已跳过。')
      return decision
    }
  }, { prepend: true })]
}
