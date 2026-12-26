import { digest, unsafeText } from './extract.js'
import { recallFromMemory } from './recall.js'
import { makeSection, isHandoffTitle, shardNameOf, SHARD_DIR } from './format.js'
import { parseBoundaryMeta } from './boundaries.js'

export function makeCase(input) {
  if (!input || typeof input !== 'object') return null
  const { query, title, contains } = input
  const negative = input.negative === true
  if (input.negative !== undefined && typeof input.negative !== 'boolean') return null
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 300 || unsafeText(query)) return null
  if (!negative && (typeof title !== 'string' || !title.trim() || title.length > 200 || unsafeText(title) || isHandoffTitle(title))) return null
  if (contains != null && (typeof contains !== 'string' || contains.length > 120 || unsafeText(contains))) return null
  const row = { query: query.trim(), negative, title: negative ? '' : title.trim(), contains: negative ? '' : (contains || '').trim() }
  return { ...row, id: digest(row) }
}

function expectedExcerpt(text, needle) {
  if (!needle) return true
  // A check for 5 seconds must not succeed on 15 seconds.
  const literal = needle.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
  const left = /^\d/.test(needle) ? '(?<![\\d.])' : ''
  const right = /\d$/.test(needle) ? '(?!\\d|\\.\\d)' : ''
  return new RegExp(left + literal + right, 'iu').test(text)
}

export function runSuite(memory, cases, options = {}) {
  const results = cases.map(c => {
    const recall = recallFromMemory(memory, c.query, options.budget, options.aliases)
    const rank = recall.items.findIndex(item => item.title === c.title && expectedExcerpt(item.excerpt, c.contains)) + 1
    const passed = c.negative ? !recall.items.length : rank === 1
    return { id: c.id, passed, rank, reason: recall.reason, used: recall.used,
      titles: recall.items.map(item => unsafeText(item.title) ? '…' : item.title) }
  })
  const positive = results.filter((_, i) => !cases[i].negative)
  const negative = results.filter((_, i) => cases[i].negative)
  const count = (rows, predicate) => rows.filter(predicate).length
  return {
    revision: memory.revision, results, total: results.length, passed: count(results, r => r.passed),
    positive: positive.length, top1: count(positive, r => r.passed), hit: count(positive, r => r.rank > 0),
    negative: negative.length, falsePositive: count(negative, r => !r.passed),
    meanChars: results.length ? Math.round(results.reduce((s, r) => s + r.used, 0) / results.length) : 0,
  }
}

export function compareSuite(suite, previous) {
  const prior = new Map((previous?.checks ?? []).map(r => [r.id, r.passed]))
  const regressed = [], improved = []
  let compared = 0
  for (const row of suite.results) {
    if (!prior.has(row.id)) continue
    compared++
    if (prior.get(row.id) && !row.passed) regressed.push(row.id)
    if (!prior.get(row.id) && row.passed) improved.push(row.id)
  }
  return { regressed, improved, compared }
}

export function recordSuite(state, memory, options, findings, now = Date.now(), manual = false) {
  const last = state.runs.at(-1)
  const profile = digest([options.budget, options.aliases, state.cases.map(c => c.id)])
  if (!manual && last?.revision === memory.revision && last.profile === profile && now - last.at < 86_400_000) return last
  const suite = runSuite(memory, state.cases, options)
  const delta = compareSuite(suite, state.runs.at(-1))
  const { results, ...summary } = suite
  const row = { ...summary, at: now, findings, profile, indicators: qualityIndicators(memory, now), ...delta,
    checks: results.map(({ id, passed }) => ({ id, passed })) }
  state.runs = [...state.runs.slice(-29), row]
  return row
}

export function predictImpact(memory, proposal, cases, options) {
  if (!cases.length) return []
  const sections = memory.sections.filter(r => r.title !== proposal.title)
  if (proposal.action !== 'delete') sections.push(makeSection(proposal.title, proposal.body, SHARD_DIR + '/' + shardNameOf(proposal.title)))
  const proposed = Object.freeze({ ...memory, exists: true, sections })
  const before = runSuite(memory, cases, options)
  const after = runSuite(proposed, cases, options)
  return compareSuite(after, { checks: before.results }).regressed
}

export function qualityIndicators(memory, now = Date.now()) {
  let typed = 0, stale = 0, total = 0
  for (const s of memory.sections) {
    if (isHandoffTitle(s.title)) continue
    total++
    if (parseBoundaryMeta(s.body).kind) typed++
    if (s.updatedAt > 0 && now - s.updatedAt >= 45 * 86_400_000) stale++
  }
  return { total, typed, stale }
}
// Cohorts are descriptive, not correctness scores. Store fingerprints, no copies of accepted facts.
export function retention(memory, changes, now = Date.now()) {
  const actual = new Map(memory.sections.map(s => [digest(s.title), digest(s.body)]))
  return [7, 30].map(days => {
    const eligible = changes.filter(c => now - c.at >= days * 86_400_000 && c.action !== 'delete')
    const unchanged = eligible.filter(c => actual.get(c.title) === c.body).length
    const missing = eligible.filter(c => !actual.has(c.title)).length
    return { days, total: eligible.length, unchanged, missing, revised: eligible.length - unchanged - missing }
  })
}


// Aggregate delivered context, never queries, titles, event IDs or excerpts. A delivery isn't a correctness label.
const DAY_MS = 86_400_000
const counts = () => ({ attempts: 0, delivered: 0, guarded: 0, budget: 0, chars: 0 })
export function recordDelivery(state, outcome, now) {
  if (!state.evaluation || !outcome || !['matched', 'weak', 'condition', 'ambiguous', 'conflict', 'empty', 'budget'].includes(outcome.reason)) return
  const day = Math.floor(now / DAY_MS)
  const rows = (state.delivery || []).filter(r => day - r.day < 30 && r.day <= day)
  const today = rows.find(r => r.day === day) ?? { ...counts(), day }
  today.attempts++
  if (outcome.reason === 'matched') {
    today.delivered++
    if (Number.isInteger(outcome.used) && outcome.used >= 0 && outcome.used <= 480) today.chars += outcome.used
  } else if (['condition', 'ambiguous', 'conflict'].includes(outcome.reason)) today.guarded++
  else if (outcome.reason === 'budget') today.budget++
  state.delivery = [...rows.filter(r => r.day !== day), today]
}

export function deliveryTotals(state, now) {
  const totals = counts()
  const day = Math.floor(now / DAY_MS)
  for (const r of state.delivery || []) {
    if (day - r.day >= 30 || r.day > day) continue
    for (const key of Object.keys(totals)) totals[key] += r[key]
  }
  return totals
}

