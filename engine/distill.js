// Pure, extractive drafts. Distillation never changes a source or generates new factual text.
import { isHandoffTitle, validateEntry } from './format.js'
import { formatBoundaryMeta, parseBoundaryMeta } from './boundaries.js'
import { digest, unsafeText } from './extract.js'
import { conflictKey, lineFact, nameKey } from './facts.js'

export const DRAFT_LIMIT = 40
const factKey = (scope, key) => JSON.stringify([nameKey(scope), key])
const byName = (settings, title) => settings.protectedTitles.some(t => nameKey(t) === nameKey(title))
const simple = text => !/(?:^|\n)(?:\s{2,}|[#>|]|\d+[.)、]|\x60|~{3}|- \[[ xX]\])|(?:\x60\x60\x60|---|\n\s*\n)/u.test(text)
const logLine = /^(?:[-*]\s+)?(?:本轮(?:已)?完成|今日进度|本次测试(?:通过|结果)|本次耗时|测试已通过|本次构建成功|本轮耗时|进度汇报|Tests passed|Build succeeded|Elapsed time)\s*[:：]?\s*[\d\s.,/年月日分秒a-zA-Z%()（）-]*[。！!]?$/iu
const bare = line => line.trim().replace(/^[-*]\s+/u, '')

export function evidenceKey(candidate) {
  const f = lineFact(candidate.content)
  // Coalesce equivalent parameter observations across sessions, never across environments.
  if (f?.certain) return digest([nameKey(candidate.appliesTo), f.key, f.value])
  return digest([nameKey(candidate.appliesTo), candidate.kind, candidate.content.trim()])
}

export function catalogOf(memory, settings) {
  const rows = [], byTitle = new Map(), fields = new Map(), exact = new Map()
  for (const section of memory.sections) {
    if (isHandoffTitle(section.title)) continue
    const meta = parseBoundaryMeta(section.body)
    const key = nameKey(section.title)
    const row = { ...section, ...meta, key, scope: nameKey(meta.appliesTo),
      protected: byName(settings, section.title), safe: !unsafeText(section.title + '\n' + section.body) }
    rows.push(row)
    if (!byTitle.has(key)) byTitle.set(key, [])
    byTitle.get(key).push(row)
    const content = meta.content.trim()
    if (!content) continue
    const id = factKey(row.scope, content)
    if (!exact.has(id)) exact.set(id, [])
    exact.get(id).push(row)
    for (const raw of content.split('\n')) {
      const f = lineFact(raw)
      if (!f) continue
      const key = factKey(row.scope, f.key)
      if (!fields.has(key)) fields.set(key, [])
      fields.get(key).push({ ...f, raw, row })
    }
  }
  return { rows, byTitle, fields, exact }
}

function uniqueRows(items) {
  return [...new Set(items)]
}

export function evidenceLanguage(settings, text) {
  if (['en', 'zh'].includes(settings.memoryLanguage)) return settings.memoryLanguage
  return /[\u3400-\u9fff]/u.test(text) || !/[a-z]/iu.test(text) ? 'zh' : 'en'
}

export function candidatePlan(candidate, catalog, settings) {
  const { title, appliesTo, kind, content } = candidate
  const scope = nameKey(appliesTo)
  const f = lineFact(content)
  const byTitle = catalog.byTitle.get(nameKey(title)) ?? []
  const related = f ? catalog.fields.get(factKey(scope, f.key)) ?? [] : []
  const equivalent = catalog.exact.get(factKey(scope, content.trim())) ?? []
  if (equivalent.some(row => !row.kind || row.kind === kind)
      || related.some(item => item.certain && item.value === f.value)) return null
  const linked = uniqueRows([...byTitle, ...related.map(r => r.row), ...equivalent])
  const original = linked.length === 1 ? linked[0] : null
  const target = original?.title ?? title
  let reason = ''
  if (byName(settings, target) || linked.some(row => row.protected)) reason = 'protected'
  else if (linked.some(row => !row.safe)) reason = 'sensitive'
  else if (linked.some(row => row.scope !== scope) || linked.length > 1 || equivalent.length) reason = 'ambiguous'

  let contentAfter = content
  if (original && !reason && (original.content.includes('\n') || /^[-*]\s+/u.test(original.content))) {
    // Replace just one parameter and keep neighbouring details verbatim.
    if (related.length !== 1 || !related[0].certain || !simple(original.content)) reason = 'ambiguous'
    else {
      const line = related[0].raw
      const leading = line.match(/^(\s*[-*]\s+)/u)?.[1] ?? ''
      contentAfter = original.content.split('\n').map(s => s === line ? leading + content : s).join('\n')
    }
  }
  const meta = original?.metaLine || formatBoundaryMeta({ kind, appliesTo, language: evidenceLanguage(settings, content) })
  const body = meta + '\n' + contentAfter
  if (validateEntry(target, body)) reason ||= 'invalid'
  // Global and scoped statements may have different meanings. Do not silently introduce a default.
  const uncertain = f && (scope ? catalog.fields.has(factKey('', f.key)) :
    catalog.rows.some(row => row.scope && catalog.fields.has(factKey(row.scope, f.key))))
  const action = original ? 'update' : 'add'
  const auto = Boolean(candidate.auto && !candidate.edit && !reason && !uncertain && !linked.length && f)
  const relatedTitles = linked.filter(row => row.safe).map(row => row.title).slice(0, 6)
  return { title: target, body, before: original?.safe ? original.body : '', action, reason, auto,
    related: relatedTitles, slot: factKey(scope, f?.key || nameKey(title)), conflict: !!linked.length || !!uncertain,
    origin: candidate.origin, quote: candidate.quote, appliesTo, kind: original?.kind || kind }
}

function cleanLines(row) {
  const lines = row.content.split('\n')
  if (lines.length < 2 || !simple(row.content)) return null
  const seen = new Set()
  const keep = []
  let hasFact = false
  for (const line of lines) {
    const key = bare(line)
    if (lineFact(key)?.certain || /(?:必须|禁止|不得|决定|约定|采用|偏好|must |we use)/iu.test(key)) hasFact = true
    if (key.length >= 4 && seen.has(key)) continue
    seen.add(key)
    keep.push(line)
  }
  const reduced = hasFact ? keep.filter(line => !logLine.test(line.trim())) : keep
  if (reduced.length === lines.length || !reduced.length) return null
  return (row.metaLine ? row.metaLine + '\n' : '') + reduced.join('\n').trim()
}

export function distill(memory, settings, now = Date.now()) {
  const { rows, byTitle } = catalogOf(memory, settings)
  const drafts = [], issues = [], conflicts = new Map(), duplicates = new Map()
  const counts = { conflicts: 0, duplicates: 0, compact: 0, stale: 0, protected: 0, skipped: 0 }
  const issue = (type, entries) => {
    if (issues.length >= 40) return
    issues.push({ type, titles: uniqueRows(entries.map(row => row.title)).slice(0, 6), appliesTo: entries[0].appliesTo })
  }
  const draft = (row, action, body, retained = null) => {
    if (drafts.length >= DRAFT_LIMIT || row.protected || (body && validateEntry(row.title, body))) return
    const related = retained ? [retained.title] : []
    const id = digest(['distill', action, row.title, row.body, body, related, retained?.body])
    drafts.push({ id, title: row.title, action, body, related, origin: 'distill',
      kind: row.kind, appliesTo: row.appliesTo, source: digest(row.body), retained: retained ? digest(retained.body) : '',
      saved: row.body.length - body.length })
  }
  for (const row of rows) {
    if (!row.safe || !row.content.trim() || byTitle.get(row.key).length !== 1) { counts.skipped++; continue }
    if (row.protected) counts.protected++
    if (row.updatedAt > 0 && now - row.updatedAt >= 45 * 86_400_000) { counts.stale++; issue('stale', [row]) }
    const key = JSON.stringify([row.scope, row.kind, row.content.trim()])
    if (!duplicates.has(key)) duplicates.set(key, [])
    duplicates.get(key).push(row)
    for (const line of row.content.split('\n')) {
      const f = conflictKey(row.scope, line)
      if (!f) continue
      if (!conflicts.has(f.key)) conflicts.set(f.key, new Map())
      conflicts.get(f.key).set(f.value, row)
    }
  }
  for (const values of conflicts.values()) {
    if (values.size < 2) continue
    counts.conflicts++
    issue('conflict', [...values.values()])
  }
  for (const group of duplicates.values()) {
    // Keep protected then most recent. Duplicates must have the same exact body, type and scope.
    group.sort((a, b) => Number(b.protected) - Number(a.protected) || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title))
    const [first, ...copies] = group
    if (copies.length && first.content.trim().length >= 4) {
      counts.duplicates += copies.length
      issue('duplicate', group)
      for (const row of copies) draft(row, 'delete', '', first)
    }
    const cleaned = cleanLines(first)
    if (cleaned && first.body !== cleaned && !first.protected) {
      counts.compact++
      draft(first, 'compact', cleaned)
    }
  }
  return { at: now, revision: memory.revision, counts, issues, drafts }
}


// Synthesize compatible observations into a single inspectable section. Grouping is deliberately
// narrow: a shared theme, scope and type, at least two independent sessions, no competing values.
const themes = [
  { match: /^(?:构建命令|启动命令|测试命令|包管理器|依赖版本|运行时|发布分支|分支策略|代码规范|build command|test command|default branch|package manager)$/iu, zh: '开发约定', en: 'Development conventions' },
  { match: /^(?:主色调?|品牌色|辅助色|圆角|行高|栅格|字号|字重|字体|间距|留白|视觉风格|动效时长|primary colou?r|brand colou?r|border radius|font size|spacing)$/iu, zh: '设计规范', en: 'Design tokens' },
  { match: /^(?:称呼|回复语言|回复长度|沟通风格|回答格式)$/u, zh: '沟通偏好', en: 'Communication preferences' },
]
export function topicFor(key, language) {
  const theme = themes.find(t => t.match.test(key))
  if (theme) return language === 'en' ? theme.en : theme.zh
  const m = key.match(/^(.{2,18}?)(?:超时|端口|版本|重试次数|缓存时长|保留期|上限|阈值|间隔|\s+timeout|\s+port|\s+retry limit)$/iu)
  if (!m) return ''
  return m[1] + (language === 'en' ? ' settings' : '参数')
}

export function synthesize(plans, pending, catalog, settings) {
  const groups = new Map()
  const evidence = new Map(pending.map(p => [p.id, p]))
  for (const plan of plans) {
    const source = evidence.get(plan.id)
    if (!source || plan.reason || plan.conflict || plan.action !== 'add' || source.candidate.edit || plan.kind === 'task') continue
    const field = lineFact(source.candidate.content)
    const topic = field && topicFor(field.key, evidenceLanguage(settings, source.candidate.content))
    if (!topic) continue
    const title = (plan.appliesTo ? plan.appliesTo + ' · ' : '') + topic
    if (catalog.byTitle.has(nameKey(title)) || byName(settings, title)) continue
    const key = JSON.stringify([title, plan.kind])
    if (!groups.has(key)) groups.set(key, { title, kind: plan.kind, appliesTo: plan.appliesTo, inputs: [] })
    groups.get(key).inputs.push(source)
  }
  const drafts = []
  for (const { title, kind, appliesTo, inputs } of groups.values()) {
    if (drafts.length >= 8) break
    const selected = inputs.slice(0, 8)
    const sessions = new Set(selected.flatMap(item => item.sessions))
    if (sessions.size < 2 || selected.length < 2) continue
    const lines = selected.map(item => '- ' + item.candidate.content)
    const body = [formatBoundaryMeta({ kind, appliesTo, language: evidenceLanguage(settings, lines.join(' ')) }), ...lines].join('\n')
    if (validateEntry(title, body)) continue
    const members = selected.map(item => item.id)
    const id = digest(['synthesis', title, body, members])
    drafts.push({ id, title, kind, appliesTo, action: 'merge', origin: 'distill', before: '', body, auto: false,
      members, sources: selected.map(item => item.candidate.quote), count: selected.reduce((s, item) => s + item.count, 0),
      sessions: sessions.size, first: selected[0].first, reason: '' })
  }
  return drafts
}

