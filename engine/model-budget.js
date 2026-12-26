// Shared across DSH processes using the same profile. Only digests, counts
// and the local calendar day are kept. Never hold the lock across a model call.
import { digest } from './extract.js'
import { transactLearning } from './learning-state.js'
export const MODEL_LIMIT = 12
export const statementKey = text => digest(text.normalize('NFKC').trim().replace(/\s+/gu, ' '))
function localDay(now) {
  const date = new Date(now)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
}

export function modelBudget(state, now = Date.now()) {
  const day = localDay(now)
  const used = state.quota?.day === day ? state.quota.used : 0
  return { day, used, limit: MODEL_LIMIT }
}

export function reserveModel(root, generation, keys, now = Date.now()) {
  return transactLearning(root, state => {
    if (state.broken || state.generation !== generation || !state.model || state.mode === 'off' || !keys.length) return {}
    const { day, used, limit } = modelBudget(state, now)
    const seen = used ? state.quota.seen : []
    if (used >= limit || keys.some(k => seen.includes(k))) return {}
    state.quota = { day, used: used + 1, seen: [...seen, ...keys], skipped: used ? state.quota.skipped ?? [] : [] }
    state.stats.modelCalls++
    // Spending a slot must not invalidate an open approval or disable switch.
    return { save: true, preserveToken: true, value: true }
  })
}

// DSH reports disjoint inputs. Reasoning tokens are part of outputTokens.
export function reportedUsage(usage) {
  const valid = n => Number.isSafeInteger(n) && n >= 0
  if (valid(usage?.totalTokens)) return usage.totalTokens
  if (!usage) return null
  const parts = [usage.inputTokens, usage.outputTokens, usage.cacheReadTokens ?? 0, usage.cacheWriteTokens ?? 0]
  const total = parts.reduce((a, b) => a + b, 0)
  return parts.every(valid) && valid(total) ? total : null
}
