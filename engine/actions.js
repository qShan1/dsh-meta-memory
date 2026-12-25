// 元记忆动作的共享实现：宿主工具与 MCP bridge 复用同一套文案与返回形状。

import { readMemory, saveMemory, MEMORY_FILE, HANDOFF_TITLE, isHandoffTitle, redactLocalPaths } from './store.js'
import { searchMemory, searchMemoryHybrid } from './search.js'
import { reviewWriteWarnings } from './review.js'
import { readProjectSettings } from './project-settings.js'
import {
  APPLIES_TO_LIMIT, MEMORY_KINDS, applyBoundaryMeta, memoryKindLabel, normalizeMemoryKind, parseBoundaryMeta,
} from './boundaries.js'
import { recordMaintenanceWrite } from './maintenance.js'

function previewOf(body) {
  const flat = parseBoundaryMeta(body).content.replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat
}

function kindPrefix(kind, appliesTo = '') {
  const label = memoryKindLabel(kind)
  if (label === '') return ''
  return appliesTo === '' ? `【${label}】` : `【${label}·${appliesTo}】`
}

function boundaryLanguage(root, title, body) {
  try {
    const language = readProjectSettings(root).memoryLanguage
    if (language === 'en') return 'en'
    if (language === 'zh') return 'zh'
  } catch { /* 设置不可读时按正文语言判断 */ }
  return /[\u3400-\u9fff]/.test(`${String(title ?? '')}\n${String(body ?? '')}`) ? 'zh' : 'en'
}

function queryArgs(args) {
  const query = typeof args?.query === 'string' ? args.query.trim() : ''
  if (query === '') return { error: { ok: false, message: 'query 不能为空：给出要查的关键词。', items: [] } }
  if (args?.top !== undefined && args?.top !== null && !Number.isInteger(args.top)) {
    return { error: { ok: false, message: 'top 必须是 1 到 20 的整数。', items: [] } }
  }
  const top = Number.isInteger(args?.top) ? Math.min(Math.max(args.top, 1), 20) : 5
  return { query, top }
}

function searchMessage(result, query) {
  if (!result.exists) return `这个项目还没有 ${MEMORY_FILE}。`
  const semantic = result.explanation?.retrieval?.semantic
  const rerank = result.explanation?.retrieval?.rerank
  const semanticNote = semantic?.status === 'fallback'
    ? `\n语义检索不可用，已退回词面检索${semantic.error ? `：${semantic.error}` : '。'}`
    : (rerank?.status === 'fallback' && rerank.error ? `\n重排不可用，已保留 RRF 排序：${rerank.error}` : '')
  if (result.items.length === 0) {
    const info = result.explanation ?? {}
    const searched = Array.isArray(info.queryTerms) && info.queryTerms.length > 0 ? `；检索词：${info.queryTerms.slice(0, 8).join('、')}` : ''
    if (info.reason === 'identifiers_not_found') {
      const ids = Array.isArray(info.identifiers) ? info.identifiers.join('、') : ''
      return `没有命中「${query}」：标识符「${ids}」没有匹配到条目（共 ${result.total} 条${searched}）。${semanticNote}`
    }
    return `没有命中「${query}」（共 ${result.total} 条${searched}）。${semanticNote}`
  }
  const listing = result.items.map((item, index) => {
    const reason = typeof item.reason === 'string' && item.reason !== '' ? `；命中原因：${item.reason}` : ''
    return `${index + 1}. ${kindPrefix(item.kind, item.appliesTo)}${item.title}（${item.score} 分，${item.lines} 行${reason}）\n   ${item.excerpt}`
  })
  const modeNote = semantic?.status === 'used' ? '；语义召回已生效' : ''
  return `命中 ${result.items.length} 条（共 ${result.total} 条${modeNote}）\n${listing.join('\n')}\n用 meta_memory_read 传 title 读全文。${semanticNote}`
}

export function toolSearch(root, args) {
  const parsed = queryArgs(args)
  if (parsed.error) return parsed.error
  const result = searchMemory(root, parsed.query, parsed.top)
  return { ok: true, message: searchMessage(result, parsed.query), items: result.items, explanation: result.explanation }
}

/** 混合检索版工具入口：无 config 时退回普通词面检索。 */
export async function toolSearchHybrid(root, args, config) {
  const parsed = queryArgs(args)
  if (parsed.error) return parsed.error
  const result = config && typeof config === 'object'
    ? await searchMemoryHybrid(root, parsed.query, parsed.top, config)
    : searchMemory(root, parsed.query, parsed.top)
  return { ok: true, message: searchMessage(result, parsed.query), items: result.items, explanation: result.explanation }
}

export function toolList(root) {
  const memory = readMemory(root)
  if (!memory.exists) return { ok: true, message: `这个项目还没有 ${MEMORY_FILE}。`, items: [], total: 0, revision: memory.revision }
  const items = memory.sections.map((section) => {
    const boundary = parseBoundaryMeta(section.body)
    return {
      title: section.title,
      file: section.source ?? MEMORY_FILE,
      lines: section.lines,
      chars: section.chars,
      excerpt: previewOf(section.body),
      kind: boundary.kind,
      appliesTo: boundary.appliesTo,
    }
  })
  if (items.length === 0) return { ok: true, message: `记忆文件已建立，但还没有条目（共 0 条）。`, items: [], total: 0, revision: memory.revision }
  const listing = items.map((item, index) => {
    const meta = `${item.file}，${item.lines} 行，${item.chars} 字符`
    return item.excerpt === ''
      ? `${index + 1}. ${kindPrefix(item.kind, item.appliesTo)}${item.title}（${meta}）`
      : `${index + 1}. ${kindPrefix(item.kind, item.appliesTo)}${item.title}（${meta}）\n   ${item.excerpt}`
  })
  return {
    ok: true,
    message: `目录（共 ${items.length} 条）\n${listing.join('\n')}\n用 meta_memory_read 传 title 读全文。`,
    items,
    total: items.length,
    revision: memory.revision,
  }
}

export function toolRead(root, args) {
  const requested = typeof args?.title === 'string' && args.title.trim() !== '' ? args.title.trim() : ''
  const wantsHandoff = requested === '' || isHandoffTitle(requested)
  const memory = readMemory(root)
  const fallbackTitle = requested || HANDOFF_TITLE
  if (!memory.exists) return { ok: false, message: `这个项目还没有 ${MEMORY_FILE}。`, title: fallbackTitle, content: '', lines: 0, revision: memory.revision }
  const found = wantsHandoff
    ? (memory.sections.find((section) => isHandoffTitle(section.title)) ?? null)
    : (memory.sections.find((section) => section.title === requested) ?? null)
  if (found === null) {
    const shown = requested || HANDOFF_TITLE
    const titles = memory.sections.map((section) => `「${section.title}」`).join('、')
    return { ok: false, message: `没有找到「${shown}」。现有条目：${titles || '（空）'}`, title: shown, content: '', lines: 0, revision: memory.revision }
  }
  const title = found.title
  const boundary = parseBoundaryMeta(found.body)
  return {
    ok: true,
    message: `${title}（${found.lines} 行，revision ${memory.revision}）`,
    title,
    content: found.body,
    lines: found.lines,
    revision: memory.revision,
    kind: boundary.kind,
    appliesTo: boundary.appliesTo,
  }
}

function findExistingSection(root, title) {
  const memory = readMemory(root)
  if (memory.exists !== true) return null
  const cleanTitle = String(title ?? '').trim()
  if (cleanTitle === '') return null
  if (isHandoffTitle(cleanTitle)) return memory.sections.find((section) => isHandoffTitle(section.title)) ?? null
  return memory.sections.find((section) => section.title === cleanTitle) ?? null
}

export async function toolUpdate(root, args) {
  if (args?.mode !== undefined && args.mode !== 'upsert' && args.mode !== 'append' && args.mode !== 'delete') {
    return { ok: false, message: 'mode 只能是 upsert、append 或 delete。', title: '', mode: 'upsert', lines: 0 }
  }
  const mode = args?.mode ?? 'upsert'
  const title = typeof args?.title === 'string' ? args.title : ''
  const rawKind = args?.kind
  const hasKindArg = rawKind !== undefined && rawKind !== null && rawKind !== ''
  if (hasKindArg && typeof rawKind !== 'string') {
    return { ok: false, message: `kind 只能是 ${MEMORY_KINDS.join(' / ')}。`, title, mode, lines: 0 }
  }
  const normalizedKind = hasKindArg ? normalizeMemoryKind(rawKind) : ''
  if (hasKindArg && normalizedKind === '') {
    return { ok: false, message: `kind 只能是 ${MEMORY_KINDS.join(' / ')}（事实/决策/偏好/约束/任务）。`, title, mode, lines: 0 }
  }
  let appliesInput
  if (args?.appliesTo !== undefined && args?.appliesTo !== null) {
    if (typeof args.appliesTo !== 'string') {
      return { ok: false, message: 'appliesTo 必须是字符串。', title, mode, lines: 0 }
    }
    const clean = args.appliesTo.replace(/\s+/g, ' ').trim()
    if (Array.from(clean).length > APPLIES_TO_LIMIT) {
      return { ok: false, message: `appliesTo 不能超过 ${APPLIES_TO_LIMIT} 个字符。`, title, mode, lines: 0 }
    }
    appliesInput = clean
  }
  if (mode === 'append' && (hasKindArg || appliesInput !== undefined)) {
    return { ok: false, message: 'append 只追加正文，不能同时修改 kind 或 appliesTo；需要修改类型或适用条件请用 upsert。', title, mode, lines: 0 }
  }
  let body = args?.body
  if (body !== undefined && body !== null && typeof body !== 'string') {
    return { ok: false, message: 'body 必须是字符串。', title, mode, lines: 0 }
  }
  const hasBodyArg = body !== undefined && body !== null
  if (mode === 'upsert') {
    const existing = findExistingSection(root, title)
    const bodyHasContent = hasBodyArg && parseBoundaryMeta(String(body)).content.trim() !== ''
    if (existing === null && !bodyHasContent) {
      return { ok: false, message: '新建条目需要提供正文 body（类型/适用条件元信息不算正文）。', title, mode, lines: 0 }
    }
    if (existing !== null && hasBodyArg && !bodyHasContent) {
      return { ok: false, message: '正文不能为空（类型/适用条件元信息不算正文）；要删除请传 mode: "delete"。', title, mode, lines: 0 }
    }
    if (existing !== null && !hasBodyArg && !hasKindArg && appliesInput === undefined) {
      return { ok: false, message: '没有提供要更新的正文、kind 或 appliesTo。', title, mode, lines: 0 }
    }
    const existingBoundary = existing === null ? null : parseBoundaryMeta(existing.body)
    const baseBody = hasBodyArg ? body : (existing !== null ? existing.body : body)
    const baseBoundary = parseBoundaryMeta(baseBody)
    const effectiveKind = hasKindArg
      ? normalizedKind
      : (baseBoundary.kind !== '' ? baseBoundary.kind : (existingBoundary?.kind ?? ''))
    const effectiveApplies = appliesInput !== undefined
      ? appliesInput
      : (baseBoundary.hasMeta ? baseBoundary.appliesTo : (existingBoundary?.appliesTo ?? ''))
    if (effectiveKind !== '' || effectiveApplies !== '' || appliesInput !== undefined) {
      const language = boundaryLanguage(root, title, baseBody)
      const applied = applyBoundaryMeta(baseBody, {
        kind: effectiveKind === '' ? undefined : effectiveKind,
        appliesTo: effectiveApplies,
        language,
      })
      if (!applied.ok) {
        return { ok: false, message: applied.message, title, mode, lines: 0 }
      }
      body = applied.body
    }
  } else if (mode === 'delete') {
    body = undefined
  }
  const result = await saveMemory(root, {
    title: args?.title,
    body,
    mode: args?.mode,
    expectedRevision: args?.expectedRevision,
  })
  if (!result.ok) {
    return {
      ok: false,
      message: redactLocalPaths(result.message),
      title: result.title ?? '',
      mode: result.mode ?? 'upsert',
      lines: 0,
      ...(result.code ? { code: result.code } : {}),
      ...(result.currentRevision ? { currentRevision: result.currentRevision } : {}),
    }
  }
  const writtenChars = typeof body === 'string' ? body.length : 0
  let warnings = []
  let updatedMemory = null
  if (mode !== 'delete') {
    if (result.changed !== false) recordMaintenanceWrite(root, { chars: writtenChars })
    try {
      updatedMemory = readMemory(root)
      warnings = reviewWriteWarnings(updatedMemory, result.title ?? title)
    } catch { /* 提醒失败不影响写入 */ }
  }
  const updatedTitle = result.title ?? title
  const updatedSection = updatedMemory?.sections.find((section) => section.title === updatedTitle)
  const boundary = mode === 'delete'
    ? { kind: '', appliesTo: '' }
    : (updatedSection !== undefined ? parseBoundaryMeta(updatedSection.body) : parseBoundaryMeta(body))
  const message = warnings.length > 0 ? `${result.message}\n${warnings.join('\n')}` : result.message
  return {
    ok: true,
    message,
    title: result.title,
    mode: result.mode,
    lines: result.lines ?? 0,
    revision: result.revision ?? '',
    kind: boundary.kind,
    appliesTo: boundary.appliesTo,
    ...(warnings.length > 0 ? { warnings } : {}),
  }
}