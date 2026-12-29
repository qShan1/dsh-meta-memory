// DSH and the optional MCP bridge share the same compact, paged text. Keep
// diagnostics and complete objects available to the management panel.
import { MAX_TITLE_CHARS } from './format.js'
import { contextLines, riskyContext } from './context-safety.js'
import { memoryKindLabel } from './boundaries.js'

export const READ_PAGE = 1600
const LIST_PAGE = 10
const safeCut = (s, n) => n > 0 && /[\ud800-\udbff]/u.test(s[n - 1]) ? n - 1 : n
const clip = (s, n) => s.length <= n ? s : s.slice(0, safeCut(s, n - 1)) + '…'
const withRevision = (text, value) => value.revision ? text + '\n\n[revision ' + value.revision + ']' : text
const pageHint = (page, total) => total === 1 ? '' : '\n[' + page + '/' + total
  + (page < total ? '，续读 page=' + (page + 1) : '') + ']'

function compactItem(item, search) {
  const title = String(item.title ?? '')
  const scope = String(item.appliesTo ?? '')
  if (riskyContext(title) || riskyContext(scope)) return '（敏感条目已略）'
  const head = [item.pinned === true ? '置顶' : '', memoryKindLabel(item.kind), scope].filter(Boolean).join('·')
  const excerpt = contextLines(item.excerpt).replace(/\s+/gu, ' ')
  const source = search && item.file && !riskyContext(item.file) ? '（来源 ' + clip(item.file, 100) + '）' : ''
  const label = (head ? '【' + head + '】' : '') + clip(title, MAX_TITLE_CHARS) + source
  return excerpt && excerpt !== title ? label + '　' + clip(excerpt, search ? 160 : 48) : label
}

export function modelOutput(kind, args, value, bridge = false) {
  const page = args?.page ?? 1
  if (!Number.isSafeInteger(page) || page < 1) return 'page 从 1 开始。'
  const message = () => clip(contextLines(value?.message), 240) || '没有可显示的内容。'
  if (!value?.ok) return message()
  if (kind === 'read') {
    const raw = value.content ?? ''
    const clean = contextLines(raw)
    const filtered = clean !== raw.trim().replace(/\r\n?/gu, '\n')
    const body = filtered ? clean : raw
    const total = Math.max(1, Math.ceil(body.length / READ_PAGE))
    if (page > total) return '超出范围，共 ' + total + ' 页。'
    const part = body.slice(safeCut(body, (page - 1) * READ_PAGE), safeCut(body, Math.min(page * READ_PAGE, body.length)))
    const text = part + pageHint(page, total)
    if (filtered) return text + '\n[部分内容已隐藏，勿据此覆盖原文]'
    return page === total ? withRevision(text, value) : text
  }
  const all = value.items ?? []
  const list = kind === 'list'
  const total = list ? Math.max(1, Math.ceil(all.length / LIST_PAGE)) : 1
  if (page > total) return '超出范围，共 ' + total + ' 页。'
  const items = list ? all.slice((page - 1) * LIST_PAGE, page * LIST_PAGE) : all
  const header = list ? '目录（共 ' + value.total + ' 条）' : '命中 ' + items.length + ' 条'
  const lines = items.map(item => compactItem(item, !list))
  const suffix = value.explanation?.retrieval?.semantic?.status === 'fallback' ? '\n[已回退到本地检索]' : ''
  const text = lines.length ? [header, ...lines].join('\n') + pageHint(page, total) + suffix : message()
  return bridge ? withRevision(text, value) : text
}

