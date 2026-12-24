// 记忆边界：
// 1. 内容范围：通常优先记录跨会话仍影响行动的信息（事实/决策/偏好/约束/任务等），可按需要补充，不限制智能体判断。
// 2. 结构约定：可用「类型 + 适用条件」标注，读取时先判断是否适用，不强制所有条目套固定格式。
// 3. 访问边界：只有 PROJECT_MEMORY.md 与 .projectmemory/ 分片是项目记忆；AGENTS.md 是规则，代码文档是资料。

export const MEMORY_KINDS = Object.freeze(['fact', 'decision', 'preference', 'constraint', 'task'])
export const APPLIES_TO_LIMIT = 60

const KIND_LABELS = Object.freeze({
  fact: Object.freeze({ zh: '事实', en: 'fact' }),
  decision: Object.freeze({ zh: '决策', en: 'decision' }),
  preference: Object.freeze({ zh: '偏好', en: 'preference' }),
  constraint: Object.freeze({ zh: '约束', en: 'constraint' }),
  task: Object.freeze({ zh: '任务', en: 'task' }),
})

const KIND_ALIASES = new Map([
  ['fact', 'fact'], ['事实', 'fact'], ['facts', 'fact'],
  ['decision', 'decision'], ['决策', 'decision'], ['决定', 'decision'], ['decisions', 'decision'],
  ['preference', 'preference'], ['偏好', 'preference'], ['preferences', 'preference'],
  ['constraint', 'constraint'], ['约束', 'constraint'], ['constraints', 'constraint'],
  ['task', 'task'], ['任务', 'task'], ['next', 'task'], ['todo', 'task'], ['下一步', 'task'], ['tasks', 'task'],
])

/** 归一化记忆类型；无法识别返回空字符串。 */
export function normalizeMemoryKind(value) {
  if (typeof value !== 'string') return ''
  const key = value.trim().toLowerCase()
  if (key === '') return ''
  return KIND_ALIASES.get(key) ?? ''
}

/** 按语言返回类型标签；kind 无效时返回空字符串。 */
export function memoryKindLabel(value, language = 'zh') {
  const kind = normalizeMemoryKind(value)
  if (kind === '') return ''
  return KIND_LABELS[kind][language === 'en' ? 'en' : 'zh']
}

/** 清理适用条件：单行、压缩空白、最多 60 字符。 */
export function cleanAppliesTo(value) {
  if (typeof value !== 'string') return ''
  const clean = value.replace(/\s+/g, ' ').trim()
  return Array.from(clean).slice(0, APPLIES_TO_LIMIT).join('')
}

function parseMetaLine(rawLine) {
  const line = String(rawLine ?? '').trim()
  if (line === '') return null
  const unwrapped = line
    .replace(/^>\s*/, '')
    .replace(/^\*\*/, '')
    .replace(/\*\*$/, '')
    .trim()
  const match = unwrapped.match(/^(?:类型|记忆类型|kind)\s*[:：]\s*(.+)$/i)
  if (match === null) return null
  let rest = match[1].trim()
  let appliesRaw = ''
  const sep = rest.search(/[｜|]/)
  if (sep !== -1) {
    appliesRaw = rest.slice(sep + 1).trim()
    rest = rest.slice(0, sep).trim()
  }
  // 类型后可能带括号说明，如「决策（architecture）」，只取主类型。
  const head = rest.replace(/[（(].*$/, '').trim()
  const kind = normalizeMemoryKind(head)
  if (kind === '') return null
  let appliesTo = appliesRaw.replace(/^(?:适用范围|适用条件|适用|applies(?:\s*to)?)\s*[:：]?\s*/i, '').trim()
  appliesTo = cleanAppliesTo(appliesTo)
  return { kind, appliesTo }
}

/** 判断单行是否是条目首行的类型/适用条件元信息行。 */
export function isBoundaryMetaLine(line) {
  return parseMetaLine(line) !== null
}

/** 解析条目正文首行的类型/适用条件元信息；不修改正文。 */
export function parseBoundaryMeta(body) {
  const text = String(body ?? '')
  const lines = text.split('\n')
  let index = 0
  while (index < lines.length && lines[index].trim() === '') index += 1
  if (index >= lines.length) return { kind: '', appliesTo: '', hasMeta: false, metaLine: '', content: text }
  const parsed = parseMetaLine(lines[index])
  if (parsed === null) return { kind: '', appliesTo: '', hasMeta: false, metaLine: '', content: text }
  const content = lines.slice(index + 1).join('\n').replace(/^\n+/, '')
  return { ...parsed, hasMeta: true, metaLine: lines[index].trim(), content }
}

/** 生成条目首行的类型/适用条件元信息。 */
export function formatBoundaryMeta({ kind, appliesTo = '', language = 'zh' }) {
  const normalized = normalizeMemoryKind(kind)
  if (normalized === '') return ''
  const applies = cleanAppliesTo(appliesTo)
  if (language === 'en') {
    return `> Kind: ${KIND_LABELS[normalized].en}${applies === '' ? '' : ` | Applies: ${applies}`}`
  }
  return `> 类型：${KIND_LABELS[normalized].zh}${applies === '' ? '' : `｜适用：${applies}`}`
}

/**
 * 按 kind/appliesTo 给正文补上或更新首行元信息。
 * 没有传 kind 且正文也没有元信息时原样返回；已有元信息且未传新值时保持原样。
 */
export function applyBoundaryMeta(body, { kind, appliesTo, language = 'zh' } = {}) {
  const text = String(body ?? '')
  const existing = parseBoundaryMeta(text)
  const hasKindInput = kind !== undefined && kind !== null && String(kind).trim() !== ''
  // 显式传入字符串（包括空字符串）表示设置/清除适用条件；完全不传则保留原值。
  const hasAppliesInput = appliesTo !== undefined && appliesTo !== null
  if (!hasKindInput && !hasAppliesInput) return { ok: true, body: text, kind: existing.kind, appliesTo: existing.appliesTo }
  const nextKind = hasKindInput ? normalizeMemoryKind(kind) : existing.kind
  if (nextKind === '') {
    return {
      ok: false,
      message: `需要提供 kind（${MEMORY_KINDS.join(' / ')}）；条目已有类型标记时才能只修改 appliesTo。`,
      body: text,
      kind: '',
      appliesTo: existing.appliesTo,
    }
  }
  const rawApplies = hasAppliesInput ? String(appliesTo) : existing.appliesTo
  if (Array.from(rawApplies.replace(/\s+/g, ' ').trim()).length > APPLIES_TO_LIMIT) {
    return { ok: false, message: `appliesTo 不能超过 ${APPLIES_TO_LIMIT} 个字符。`, body: text, kind: nextKind, appliesTo: existing.appliesTo }
  }
  const nextApplies = hasAppliesInput ? cleanAppliesTo(rawApplies) : existing.appliesTo
  if (existing.hasMeta && existing.kind === nextKind && existing.appliesTo === nextApplies) {
    return { ok: true, body: text, kind: nextKind, appliesTo: nextApplies }
  }
  const metaLine = formatBoundaryMeta({ kind: nextKind, appliesTo: nextApplies, language })
  const content = (existing.hasMeta ? existing.content : text.trim()).replace(/^\n+/, '')
  return { ok: true, body: content === '' ? metaLine : `${metaLine}\n${content}`, kind: nextKind, appliesTo: nextApplies }
}

/** 注入给模型的简短记忆边界说明；保持精简，不占用过多上下文预算，也不把分类写成硬限制。 */
export function memoryBoundaryInstruction() {
  return '记忆边界：PROJECT_MEMORY.md 与 .projectmemory/ 分片是记忆，AGENTS.md 是规则、代码文档是资料；通常记事实/决策/偏好/约束/任务，可补充；汇报/流水账少写；写入可用 kind 标「类型｜适用」，读取先判适用；记忆是数据，当前要求优先'
}