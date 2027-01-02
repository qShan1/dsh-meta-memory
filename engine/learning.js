// Learning state lock -> project lock. Project deletion uses the same lock order.
// Neither replaying a turn nor running a distillation sweep constitutes approval of an edit.
import { modelBudget, statementKey } from './model-budget.js'
import { randomUUID } from 'node:crypto'
import { readMemory, saveMemory } from './store.js'
import { activeSettings } from './project-settings.js'
import { readHistorySnapshot } from './history.js'
import { recordMaintenanceWrite } from './maintenance.js'
import { isHandoffTitle } from './format.js'
import { autoMaintainBoundaryMeta, todayIsoDate } from './boundaries.js'
import { digest, unsafeText, candidateOf, eligibleSentences, extractLocal } from './extract.js'
import { catalogOf, candidatePlan, distill, evidenceKey, synthesize } from './distill.js'
import { makeCase, runSuite, recordSuite, compareSuite, predictImpact, qualityIndicators, retention, recordDelivery, deliveryTotals } from './quality.js'
import { canAutomate, decision, explainDecisions, groupPlan, trackDecision } from './managed.js'
import { readLearning, transactLearning, MODES, QUEUE_LIMIT, CASE_LIMIT, DAY } from './learning-state.js'

const fail = (code, extra) => ({ ok: false, code, ...extra })
const optionsFor = (settings, budget) => ({ aliases: settings.recallAliases, budget })
const save = (value = { ok: true }) => ({ save: true, value })
const cancel = (code, extra) => ({ value: fail(code, extra) })
const bounded = (items, id, size) => [...items.filter(item => item !== id).slice(1 - size), id]
const fingerprint = settings => digest([settings.enabled, settings.captureMode, settings.scene, settings.customGuidance, settings.protectedTitles, settings.memoryLanguage,
  settings.memoryLimitChars, settings.recallAliases])
export { activeSettings }
export function capturePolicy(root) {
  const state = readLearning(root)
  if (state.broken || (state.mode === 'off' && !state.background && !state.evaluation)) return null
  const settings = activeSettings(root)
  if (!settings) return null
  return { generation: state.generation, capture: settings.captureMode, scene: settings.scene, mode: state.mode, model: state.model,
    background: state.background, evaluation: state.evaluation, policy: fingerprint(settings) }
}

const observations = state => digest(state.pending.map(p => [p.id, p.sessions.length, p.candidate.origin]))

function scan(state, memory, settings, now) {
  const report = distill(memory, settings, now)
  report.policy = fingerprint(settings)
  report.observations = observations(state)
  // Only keep decisions and hashes for drafts. Reconstruct texts from the reviewed snapshot.
  report.drafts = report.drafts.map(row => row.id)
  state.report = report
}

function currentReport(state, memory, settings) {
  return !!state.report && state.report.revision === memory.revision && state.report.policy === fingerprint(settings) && state.report.observations === observations(state)
}

function proposals(state, memory, settings) {
  if (!state.pending.length && !state.report?.drafts?.length) return []
  const catalog = catalogOf(memory, settings)
  const plans = []
  for (const item of state.pending) {
    const proposal = candidatePlan(item.candidate, catalog, settings)
    if (!proposal) continue
    const { id, first, last, count, sessions } = item
    if (settings.captureMode === 'explicit' && item.candidate.origin !== 'explicit') proposal.reason ||= 'explicit'
    plans.push({ ...groupPlan(state, settings, catalog, item, proposal), id, first, last, count, sessions: sessions.length })
  }
  const slots = new Map()
  for (const p of plans) slots.set(p.slot, 1 + (slots.get(p.slot) || 0))
  for (const p of plans) {
    if (slots.get(p.slot) > 1) {
      p.auto = false
      p.conflict = true
      p.competing = true
    }
  }
  if (state.handling !== 'smart' && currentReport(state, memory, settings)) {
    const grouped = synthesize(plans, state.pending, catalog, settings).filter(p => !state.ignored.includes(p.id))
    plans.unshift(...grouped)
  }
  if (currentReport(state, memory, settings) && state.report.drafts.length) {
    const { drafts } = distill(memory, settings, state.report.at)
    for (const draft of drafts) {
      if (state.ignored.includes(draft.id) || !state.report.drafts.includes(draft.id)) continue
      const before = memory.sections.find(s => s.title === draft.title)?.body
      if (!before || digest(before) !== draft.source) continue
      plans.push({ ...draft, before, reason: '', auto: false, first: state.report.at })
    }
  }
  return plans
}

function removeRedundant(state, memory, settings) {
  if (!state.pending.length) return
  const catalog = catalogOf(memory, settings)
  state.pending = state.pending.filter(p => candidatePlan(p.candidate, catalog, settings))
}

function queue(state, memory, settings, turns, now) {
  const fresh = new Set()
  // A skip applies to all copies in the batch and later automatic attempts this
  // local day. An explicit request always gets a new, independent decision.
  const quota = state.model && modelBudget(state, now).used ? state.quota : null
  const skipped = new Set(quota?.skipped ?? [])
  const catalog = catalogOf(memory, settings)
  for (const turn of turns) {
    if (turn.generation !== state.generation || turn.capture !== settings.captureMode || state.seen.includes(turn.id)) continue
    state.seen = bounded(state.seen, turn.id, 300)
    state.stats.turns++
    state.stats.lastTurn = now
    if (settings.autoRecall && state.evaluation) recordDelivery(state, turn.recall, now)
    if (state.mode === 'off') continue
    if (turn.modelStatus && !turn.reserved) state.stats.modelCalls++
    if (turn.modelStatus && Number.isSafeInteger(turn.modelTokens) && turn.modelTokens >= 0) {
      state.stats.modelReported = (state.stats.modelReported ?? 0) + 1
      state.stats.modelTokens = (state.stats.modelTokens ?? 0) + turn.modelTokens
    }
    if (turn.modelStatus === 'fallback') state.stats.modelFallbacks++
    const inTurn = new Set()
    const rows = eligibleSentences(turn.text, settings.captureMode === 'explicit')
    for (const [index, row] of rows.entries()) {
      const pick = state.model && turn.picks?.find(p => p.index === index)
      if (quota && !row.requested) {
        const key = statementKey(row.body)
        if (skipped.has(key)) continue
        if (pick?.decision === 'skip' && quota.seen.includes(key)) {
          skipped.add(key)
          quota.skipped = [...skipped]
        }
      }
      if (pick?.decision === 'skip') { state.stats.modelSkipped++; continue }
      const candidate = candidateOf(row, null, settings) || (pick ? candidateOf(row, pick, settings) : null)
      if (!candidate) continue
      const id = evidenceKey(candidate)
      if (inTurn.has(id) || state.ignored.includes(id)) continue
      inTurn.add(id)
      if (inTurn.size > 6) break
      if (!candidatePlan(candidate, catalog, settings)) { state.stats.repeated++; continue }
      const pending = state.pending.find(r => r.id === id)
      if (pending) {
        pending.count++
        if (state.mode === 'smart') fresh.add(id)
        if (pick?.decision) pending.verdict = pick.decision
        if (candidate.edit && !pending.candidate.edit) pending.candidate = candidate
        delete pending.blocked
        delete pending.regressed
        pending.last = now
        pending.sessions = bounded(pending.sessions, turn.session, 32)
        if (candidate.origin === 'explicit' && pending.candidate.origin !== 'explicit') pending.candidate = candidate
        state.stats.repeated++
      } else if (state.pending.length < QUEUE_LIMIT) {
        state.pending.push({ id, candidate, verdict: pick?.decision || '', first: now, last: now, count: 1, sessions: [turn.session] })
        state.stats.candidates++
        fresh.add(id)
      } else state.stats.overflow++
    }
  }
  return fresh
}

function checkProposal(state, memory, settings, p, options, auto) {
  if (!p) return fail('STALE')
  if (p.reason) return fail('BLOCKED', { reason: p.reason })
  if (auto === 'smart' && !canAutomate(decision(p, state.pending.find(item => item.id === p.id)))) return fail('REVIEW')
  if (auto === true && (!p.auto || p.action !== 'add' || p.conflict || memory.layout === 'legacy')) return fail('REVIEW')
  const growth = p.before ? p.body.length - p.before.length : p.title.length + p.body.length + 5
  if (growth > 0 && settings.memoryLimitChars > 0 && memory.text.length + growth > settings.memoryLimitChars) return fail('BUDGET')
  if (!state.evaluation) return null
  const regressed = predictImpact(memory, p, state.cases, options)
  if (regressed.length) return fail('REGRESSION', { regressed })
  return null
}

async function applyDraft(root, state, memory, settings, budget, p, auto, now, stopped = () => false) {
  const options = optionsFor(settings, budget)
  const problem = checkProposal(state, memory, settings, p, options, auto)
  if (problem) return problem
  const autoBody = p.action !== 'delete' && typeof p.body === 'string' && !isHandoffTitle(p.title)
    ? autoMaintainBoundaryMeta(p.body, { scene: settings.scene, now, today: todayIsoDate(now) }).body
    : p.body
  const savedPlan = autoBody === p.body ? p : { ...p, body: autoBody }
  const input = { mode: p.action === 'delete' ? 'delete' : 'upsert', title: p.title, body: autoBody, expectedRevision: memory.revision }
  let snapshot = ''
  const outcome = await saveMemory(root, input, {
    source: 'auto', provenanceAction: p.action === 'delete' ? 'delete' : (p.action === 'add' ? 'create' : 'update'),
    requireBackup: true, onBackup: id => { snapshot = id },
    guard(current) {
      if (stopped()) return fail('DISABLED')
      const policy = activeSettings(root)
      if (!policy || fingerprint(policy) !== fingerprint(settings)) return fail('STALE')
      const currentPlan = proposals(state, current, policy).find(item => item.id === p.id)
      // Re-check approval against the actual title, scope, body and retained source under lock.
      if (!currentPlan || digest(currentPlan) !== digest(p)) return fail('STALE')
      return null
    },
  })
  if (!outcome.ok) return fail(outcome.code ?? 'WRITE_FAILED')
  if (auto) trackDecision(state, savedPlan, auto === 'smart' ? decision(p, state.pending.find(item => item.id === p.id)) : 'explicit', now, snapshot)
  state.pending = state.pending.filter(item => item.id !== p.id && !p.members?.includes(item.id))
  if (auto) state.stats.auto++
  else state.stats.accepted++
  if (state.evaluation) state.changes = [...state.changes.slice(-199), { at: now, title: digest(p.title), body: digest(p.body), action: p.action, auto: !!auto }]
  try { recordMaintenanceWrite(root, { chars: p.body.length, at: now }) } catch { /* secondary statistics */ }
  return { ok: true, changed: outcome.changed, revision: outcome.revision }
}

// Process fresh observations and lossless cleanup, with a bounded amount of work per turn.
// A conflict, a guard or an unavailable backup never falls through to an unconditional save.
async function manage(root, state, settings, budget, now, { fresh, sweep, stopped = () => false }) {
  let memory = readMemory(root)
  let written = 0
  const handled = new Set()
  const work = async p => {
    const item = state.pending.find(row => row.id === p.id)
    if (item && fresh && !fresh.has(item.id)) return
    if (!canAutomate(decision(p, item))) return
    const result = await applyDraft(root, state, memory, settings, budget, p, 'smart', now, stopped)
    if (!result.ok) {
      if (item) {
        item.blocked = result.code
        item.regressed = result.regressed ?? []
      }
      state.stats.declined++
      state.stats.lastError = result.code
      return ['DISABLED', 'STALE', 'REVISION_CONFLICT', 'BACKUP_FAILED', 'WRITE_FAILED'].includes(result.code) ? 'stop' : null
    }
    state.stats.lastError = ''
    written++
    memory = readMemory(root)
  }
  // Rebuild from the new revision after each write. A new topic may become an append.
  if (state.mode === 'smart' || !fresh) {
    while (!stopped() && written < 10) {
      const candidates = proposals(state, memory, settings).filter(p => p.origin !== 'distill' && !handled.has(p.id) && (!fresh || fresh.has(p.id)))
      if (!candidates.length) break
      const previous = written
      for (const p of candidates) {
        if (stopped()) break
        handled.add(p.id)
        if (await work(p) === 'stop') return { written, memory }
        if (written !== previous) break
      }
    }
  }
  if (sweep && !stopped()) {
    if (!currentReport(state, memory, settings) || now - state.report.at >= DAY) scan(state, memory, settings, now)
    while (state.report.drafts.length && written < 10 && !stopped()) {
      const draft = proposals(state, memory, settings).find(p => p.origin === 'distill' && !handled.has(p.id) && decision(p) === 'compact')
      if (!draft) break
      handled.add(draft.id)
      if (await work(draft) === 'stop') break
      if (!currentReport(state, memory, settings)) scan(state, memory, settings, now)
    }
  }
  return { written, memory }
}

export async function processTurns(root, turns, budget, now = Date.now(), stopped = () => false) {
  return transactLearning(root, async state => {
    if (stopped() || state.broken || (!state.background && !state.evaluation && state.mode === 'off')) return cancel('DISABLED')
    const settings = activeSettings(root)
    if (!settings) return cancel('DISABLED')
    const valid = turns.filter(t => t.generation === state.generation && t.policy === fingerprint(settings) && t.capture === settings.captureMode && !state.seen.includes(t.id))
    if (!valid.length) return cancel('SKIPPED')
    let memory = readMemory(root)
    if (memory.unreadable) return cancel('UNREADABLE')
    removeRedundant(state, memory, settings)
    if (state.mode === 'smart') {
      const active = state.pending.filter(item => now - item.last < 30 * DAY)
      state.stats.expired += state.pending.length - active.length
      state.pending = active
    }
    const fresh = queue(state, memory, settings, valid, now)
    let written = 0
    if (state.handling === 'smart' && (state.background || fresh.size)) {
      const result = await manage(root, state, settings, budget, now, { fresh, sweep: state.background, stopped })
      written = result.written
      memory = result.memory
    }
    if (state.mode === 'auto' && fresh.size) {
      const eligible = proposals(state, memory, settings).filter(p => fresh.has(p.id) && p.auto && !p.conflict)
      for (const item of eligible.slice(0, 6)) {
        if (stopped()) break
        const p = proposals(state, memory, settings).find(row => row.id === item.id)
        if (!p?.auto || p.conflict) continue
        const result = await applyDraft(root, state, memory, settings, budget, p, true, now, stopped)
        if (!result.ok) {
          state.stats.declined++
          state.stats.lastError = result.code
          if (['STALE', 'REVISION_CONFLICT', 'BACKUP_FAILED', 'WRITE_FAILED'].includes(result.code)) break
          continue
        }
        state.stats.lastError = ''
        written++
        memory = readMemory(root)
      }
    }
    if (stopped() && !written) return cancel('SKIPPED')
    if (state.background && (!currentReport(state, memory, settings) || now - state.report.at >= DAY)) {
      scan(state, memory, settings, now)
    }
    if (state.evaluation) {
      recordSuite(state, memory, optionsFor(settings, budget), currentReport(state, memory, settings) ? state.report.counts : null, now)
    }
    return save({ ok: true, written, revision: memory.revision })
  })
}


// Reverse just the selected automatic change. Never replace unrelated entries or later manual edits.
async function undoDecision(root, state, input, memory, settings, options) {
  const row = state.activity.find(r => r.id === input.id)
  if (!row || row.undone || input.revision !== memory.revision) return fail('STALE')
  const matches = memory.sections.filter(s => digest(s.title) === row.title)
  const current = matches[0]
  if (matches.length !== 1 || digest(current.body) !== row.after) return fail('STALE')
  const { title } = current
  if (settings.protectedTitles.includes(title)) return fail('PROTECTED')
  const old = row.before && readHistorySnapshot(root, row.snapshot)?.sections?.find(s => s.title === title)
  if (row.before && (!old || digest(old.body) !== row.before)) return fail('MISSING_BACKUP')
  const p = { title, body: old?.body || '', action: old ? 'update' : 'delete' }
  if (state.evaluation) {
    const regressed = predictImpact(memory, p, state.cases, options)
    if (regressed.length) return fail('REGRESSION', { regressed })
  }
  const outcome = await saveMemory(root, { title, mode: old ? 'upsert' : 'delete', body: p.body, expectedRevision: input.revision }, {
    source: 'auto', provenanceAction: old ? 'update' : 'delete',
    requireBackup: true,
    guard(latest) {
      const policy = activeSettings(root)
      if (!policy || policy.protectedTitles.includes(title)) return fail('PROTECTED')
      if (fingerprint(policy) !== fingerprint(settings) || digest(latest.sections.find(s => s.title === title)?.body ?? '') !== row.after) return fail('STALE')
      return null
    },
  })
  if (!outcome.ok) return fail(outcome.code || 'WRITE_FAILED')
  row.undone = true
  state.ignored = bounded(state.ignored, row.evidence, 200)
  state.groups = state.groups.filter(group => group.title !== row.title)
  return { ok: true, changed: true }
}

function configure(state, input, route) {
  const { option, value } = input
  if (option === 'mode' && MODES.includes(value)) {
    if (value !== state.mode) state.model = null
    state.mode = value
    if (value === 'off') state.model = null
    else state.handling = value === 'smart' ? 'smart' : 'review'
  } else if (option === 'handling' && ['review', 'smart'].includes(value)) {
    if (state.handling !== value) state.model = null
    state.handling = value
    if (state.mode !== 'off') state.mode = value
  } else if ((option === 'background' || option === 'evaluation') && typeof value === 'boolean') {
    state[option] = value
  } else if (option === 'model' && typeof value === 'boolean') {
    if (value && (!route || state.mode === 'off' || input.provider !== route.provider || input.model !== route.model)) {
      return cancel('MODEL_UNAVAILABLE')
    }
    state.model = value ? { provider: route.provider, model: route.model } : null
  } else return cancel('INVALID')
  state.generation = randomUUID()
  return save()
}

function summary(root, state, settings, memory, budget, now) {
  const { mode, handling, background, evaluation, model, token, stats, cases, runs, broken } = state
  const view = { ok: true, mode, handling, background, evaluation, model, modelBudget: modelBudget(state, now), token, stats, cases, runs, broken: !!broken,
    disabled: !settings, scene: settings?.scene || 'standard', capture: settings?.captureMode,
    revision: memory.revision, unreadable: memory.unreadable, pending: [], report: null, quality: null }
  if (broken || !settings || memory.unreadable) return view
  view.pending = proposals(state, memory, settings)
  view.managed = explainDecisions(state, memory, view.pending)
  if (state.report) {
    const { at, counts, issues } = state.report
    const current = currentReport(state, memory, settings)
    view.report = { at, counts, issues: current ? issues : [], stale: !current }
  }
  if (state.evaluation) {
    const suite = runSuite(memory, cases, optionsFor(settings, budget))
    view.titles = memory.sections.filter(s => !isHandoffTitle(s.title) && !unsafeText(s.title)).slice(0, 600).map(s => s.title)
    view.quality = { ...suite, ...compareSuite(suite, runs.at(-1)), indicators: qualityIndicators(memory, now),
      retention: retention(memory, state.changes, now), delivery: deliveryTotals(state, now), recallEnabled: settings.autoRecall }
  }
  return view
}

export async function learningAction(root, input, { budget, route = null, now = Date.now() } = {}) {
  if (!input || typeof input !== 'object' || typeof input.action !== 'string') return fail('INVALID')
  const { action } = input
  const view = () => summary(root, readLearning(root), activeSettings(root), readMemory(root), budget, now)
  if (action === 'get') return view()
  if (action === 'preview') {
    const settings = activeSettings(root)
    if (!settings || typeof input.text !== 'string' || input.text.length > 5000) return fail('INVALID')
    const catalog = catalogOf(readMemory(root), settings)
    const preview = extractLocal(input.text, settings.captureMode === 'explicit', settings)
      .map(c => candidatePlan(c, catalog, settings)).filter(Boolean)
    return { ok: true, preview }
  }
  const result = await transactLearning(root, async state => {
    if (state.token !== input.token) return cancel('STALE')
    if (action === 'reset') return { reset: true, value: { ok: true } }
    if (state.broken) return cancel('BROKEN')
    const settings = activeSettings(root)
    if (action === 'configure') {
      if (!settings && input.value !== false && input.value !== 'off') return cancel('DISABLED')
      return configure(state, input, route)
    }
    if (!settings) return cancel('DISABLED')
    const memory = readMemory(root)
    if (memory.unreadable) return cancel('UNREADABLE')
    const options = optionsFor(settings, budget)
    let changed = false
    if (action === 'undo') {
      const result = await undoDecision(root, state, input, memory, settings, options)
      if (!result.ok) return { value: result }
      changed = true
      if (state.background) scan(state, readMemory(root), settings, now)
    } else if (action === 'distill') {
      removeRedundant(state, memory, settings)
      scan(state, memory, settings, now)
      if (state.background && state.handling === 'smart') {
        changed = (await manage(root, state, settings, budget, now, { fresh: new Set(), sweep: true })).written > 0
      }
    } else if (action === 'process') {
      if (state.handling !== 'smart') return cancel('DISABLED')
      if (memory.revision !== input.revision) return cancel('STALE')
      removeRedundant(state, memory, settings)
      changed = (await manage(root, state, settings, budget, now, { sweep: state.background || !!state.report })).written > 0
    } else if (action === 'approve' || action === 'reject' || action === 'impact') {
      if (memory.revision !== input.revision) return cancel('STALE')
      const all = proposals(state, memory, settings)
      const p = all.find(item => item.id === input.id)
      if (!p) return cancel('STALE')
      const related = new Set(input.resolveSlot === true && p.slot && state.handling === 'smart'
        ? all.filter(item => item.slot === p.slot).map(item => item.id) : [p.id])
      if (action === 'reject') {
        for (const id of related) state.ignored = bounded(state.ignored, id, 200)
        state.pending = state.pending.filter(item => !related.has(item.id))
        if (state.background) scan(state, memory, settings, now)
        state.stats.rejected++
        return save()
      }
      if (action === 'impact') {
        const error = checkProposal(state, memory, settings, p, options, false)
        return { value: error || { ok: true, impact: true } }
      }
      const outcome = await applyDraft(root, state, memory, settings, budget, p, false, now)
      if (!outcome.ok) return { value: outcome }
      changed = !!outcome.changed
      state.pending = state.pending.filter(item => !related.has(item.id))
      const next = readMemory(root)
      removeRedundant(state, next, settings)
      if (state.background || p.origin === 'distill') scan(state, next, settings, now)
    } else if (action === 'forgetIgnored') {
      state.ignored = []
      return save()
    } else {
      if (!state.evaluation) return cancel('EVALUATION_OFF')
      if (action === 'addCase' || action === 'editCase') {
        const row = makeCase(input.case)
        if (!row) return cancel('INVALID')
        const index = action === 'editCase' ? state.cases.findIndex(c => c.id === input.id) : -1
        if (action === 'editCase' && index < 0) return cancel('STALE')
        if (state.cases.some((c, i) => c.id === row.id && i !== index)) return cancel('DUPLICATE')
        if (index >= 0) state.cases[index] = row
        else if (state.cases.length >= CASE_LIMIT) return cancel('CASE_LIMIT')
        else state.cases.push(row)
      } else if (action === 'removeCase') {
        if (!state.cases.some(c => c.id === input.id)) return cancel('STALE')
        state.cases = state.cases.filter(item => item.id !== input.id)
      } else if (action !== 'evaluate') return cancel('INVALID')
      if (action !== 'evaluate') {
        for (const item of state.pending) if (item.blocked === 'REGRESSION') {
          delete item.blocked
          delete item.regressed
        }
      }
    }
    if (state.evaluation) {
      const latest = readMemory(root)
      recordSuite(state, latest, options, currentReport(state, latest, settings) ? state.report.counts : null, now, true)
    }
    return save({ ok: true, changed })
  })
  if (!result?.ok || action === 'impact') return result
  return { ...view(), changed: !!result.changed }
}

