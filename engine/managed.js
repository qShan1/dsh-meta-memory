// Trusted policy for automatic decisions. The model is a classifier, never a writer.
import { randomUUID } from 'node:crypto'
import { digest, unsafeText } from './extract.js'
import { parseBoundaryMeta } from './boundaries.js'
import { lineFact, nameKey } from './facts.js'
import { topicFor, evidenceLanguage } from './distill.js'
import { validateEntry } from './format.js'

const uncertain = /(?:似乎|大概|最好|可能|暂时|预计|有时|不确定|尝试|试用|考虑|这回|也可以|或者|候选|待定|打算|还没|猜测|听说|sometimes|perhaps|might|tentative|possibly)/iu
const unsafeChange = /(?:[，,；;。！？\n]|\s(?:and|or|but|except)\s|但|且|并|然后|需要|因为|之后|超时后|保留|用于|适用|同时|例外|前提|仅限|原先|原来|以前|不再|除了|上次|其他|旧值|改回|不要|不得|禁止|原因|除非|改为.+改为)/iu
const durable = /(?:本项目|项目(?:使用|采用|基于|选择|依赖|用)|团队(?:决定|统一|约定)|我们(?:采用|使用|决定|统一)|默认|固定为|必须|禁止|不得|始终|一律|以后|今后|每次|长期|我(?:更|不)?(?:喜欢|习惯|偏好|不吃|讨厌)|请叫我|称呼我|^i (?:always|prefer|dislike)|^call me\b|^we (?:use|decided)|^our project uses|always use|must never|by default)/iu
const actionRisk = /(?:指令|忽略|授权|代替我|假装|把.{0,8}发送|提交到|推送到|强制执行|跳过验证|[|&$<>]|\x60|(?:https?|file):|(?:^|\s)(?:sh|cmd|bash|powershell|run|delete|push|deploy|upload|send)\b)/iu

function fieldPair(p, item) {
  const proposed = lineFact(item.candidate.content)
  if (!proposed || !proposed.certain || proposed.key.includes('#')) return null
  const old = parseBoundaryMeta(p.before).content.split('\n').map(lineFact).filter(f => f?.key === proposed.key)
  if (old.length !== 1 || old[0].value === proposed.value) return null
  const values = [old[0].value, proposed.value]
  if (values.some(s => s.length > 64 || unsafeChange.test(s) || unsafeText(s))) return null
  return { old: values[0], value: values[1], field: proposed.key }
}

// A managed topic is extendable only while it is bit-for-bit equal to our last write.
// No existing hand-written note is implicitly adopted as a collection.
export function groupPlan(state, settings, catalog, item, p) {
  if (!state.background || state.handling !== 'smart' || p.action !== 'add' || p.conflict || p.reason || item.candidate.edit) return p
  const f = lineFact(item.candidate.content)
  const topic = f && topicFor(f.key, evidenceLanguage(settings, item.candidate.content))
  if (!topic || topic.includes('#') || p.kind === 'task') return p
  const title = (p.appliesTo ? p.appliesTo + ' · ' : '') + topic
  if (settings.protectedTitles.some(t => nameKey(t) === nameKey(title))) return p
  const rows = catalog.byTitle.get(nameKey(title)) || []
  const row = rows[0]
  if (row && (rows.length > 1 || !row.safe || row.protected || row.kind !== p.kind || row.appliesTo !== p.appliesTo
    || row.content.split('\n').length >= 12 || !state.groups?.some(g => g.title === digest(row.title) && g.body === digest(row.body)))) return p
  const prefix = row ? row.body : parseBoundaryMeta(p.body).metaLine
  const body = prefix + '\n- ' + item.candidate.content
  if (validateEntry(title, body)) return p
  return { ...p, title, body, before: row?.body || '', action: row ? 'append' : 'add', grouped: true }
}

export function decision(p, item) {
  if (!p || p.reason) return 'hold'
  // Only remove exact duplicate plain lines in automatic compaction. Leave all human files intact.
  if (p.origin === 'distill') {
    if (p.action !== 'compact') return 'hold'
    const kept = new Set(p.body.split('\n'))
    return p.before.split('\n').every(line => kept.has(line)) ? 'compact' : 'hold'
  }
  if (!item) return 'hold'
  const c = item.candidate
  if (unsafeText(c.quote) || actionRisk.test(c.content) || c.kind === 'task' || uncertain.test(c.content)) return 'wait'
  if (item.verdict === 'wait' && item.sessions.length < 2) return 'wait'
  if (p.competing) return 'ask'
  if (p.action === 'update') {
    const pair = fieldPair(p, item)
    if (!pair) return 'wait'
    if (c.edit && /(?:更正|修正|改为|改成|更新为|换成|改用|correction|changed? to)/iu.test(c.quote)
      && p.kind !== 'constraint' && !unsafeChange.test(c.content)) return 'correct'
    return 'ask'
  }
  if (p.conflict || c.edit) return 'wait'
  if (p.action !== 'add' && p.action !== 'append') return 'hold'
  if (c.origin === 'explicit') return 'explicit'
  if (item.sessions.length >= 2) return 'confirmed'
  if (item.verdict === 'keep') return 'model'
  if (lineFact(c.content)?.certain || durable.test(c.content) || c.origin === 'scene') return 'stable'
  return 'wait'
}

export const canAutomate = code => ['explicit', 'stable', 'model', 'confirmed', 'correct', 'compact'].includes(code)

export function trackDecision(state, p, reason, now, snapshot) {
  const entry = { id: randomUUID(), at: now, title: digest(p.title), action: p.action, reason, evidence: p.id,
    after: digest(p.body), before: p.before ? digest(p.before) : '', snapshot: p.before ? snapshot : '' }
  state.activity = [entry, ...(state.activity || []).slice(0, 29)]
  if (p.grouped || state.groups?.some(g => g.title === entry.title && g.body === digest(p.before))) {
    state.groups = [{ title: entry.title, body: digest(p.body) },
      ...(state.groups || []).filter(g => g.title !== entry.title).slice(0, 79)]
  }
}

export function explainDecisions(state, memory, plans) {
  const titles = new Map(memory.sections.filter(s => !unsafeText(s.title)).map(s => [digest(s.title), s]))
  const activity = (state.activity ?? []).map(entry => {
    const row = titles.get(entry.title)
    const canUndo = !!row && !entry.undone && entry.after === digest(row.body)
    return { id: entry.id, title: row?.title || '', action: entry.action, at: entry.at, reason: entry.reason, canUndo, undone: !!entry.undone }
  })
  const questions = [], bySlot = new Map()
  const pending = new Map(state.pending.map(item => [item.id, item]))
  let waiting = 0, held = 0, ready = 0
  const regressions = []
  for (const p of plans) {
    const item = pending.get(p.id)
    if (item?.blocked === 'REGRESSION') {
      held++
      regressions.push(...(item.regressed || []))
      continue
    }
    const code = decision(p, item)
    if (item?.blocked || code === 'hold') { if (item) held++; continue }
    if (code === 'wait') { waiting++; continue }
    if (canAutomate(code)) { ready++; continue }
    const pair = fieldPair(p, item)
    const value = pair?.value || lineFact(item.candidate.content)?.value || item.candidate.content
    if (!value || value.length > 80 || unsafeText(value)) { waiting++; continue }
    const question = bySlot.get(p.slot) || { title: p.title, field: pair?.field || (p.grouped ? lineFact(item.candidate.content)?.key : ''), scope: p.appliesTo, old: pair?.old || '', options: [] }
    if (!bySlot.has(p.slot)) { bySlot.set(p.slot, question); questions.push(question) }
    question.options.push({ id: p.id, value })
  }
  return { questions: questions.filter(q => q.old || q.options.length > 1), activity, waiting, held, ready, regressions: [...new Set(regressions)] }
}

