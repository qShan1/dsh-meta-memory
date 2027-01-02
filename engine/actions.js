// 元记忆动作的共享实现：宿主工具与 MCP bridge 复用同一套文案与返回形状。

import { readMemory, saveMemory, MEMORY_FILE, HANDOFF_TITLE, isHandoffTitle, redactLocalPaths } from './store.js'
import { searchMemory, searchMemoryHybrid, searchFilters } from './search.js'
import { READ_PAGE } from './model-output.js'
import { contextLines, riskyContext } from './context-safety.js'
import { reviewMemory, reviewWriteWarnings } from './review.js'
import { existsSync } from 'node:fs'
import { projectSettingsPath, readProjectSettings } from './project-settings.js'
import {
  APPLIES_TO_LIMIT, MEMORY_KINDS, MEMORY_STATUSES, applyBoundaryMeta, autoMaintainBoundaryMeta, effectiveMemoryStatus, memoryKindLabel,
  normalizeMemoryKind, normalizeMemoryStatus, parseBoundaryMeta,
} from './boundaries.js'
import { readMaintenanceState, recordMaintenanceWrite, settleMaintenanceDebt } from './maintenance.js'
import { isForgotten } from './forget.js'
import { badEntryReason } from './quarantine.js'
import { readRecycle, removeRecycleItem } from './recycle.js'
import { recheckEntryWrite } from './entry-guard.js'
import { forgetProvenance } from './provenance.js'

// 与默认注入预算（1000 字符）对齐：超过这个长度接手区必定被截断，工具写入直接拒绝。
const HANDOFF_HARD_LIMIT_CHARS = 1000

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

function normalizeTitle(value) {
  return String(value ?? '').normalize('NFKC')
    .replace(/^[\s#>*_`~-]+/u, '')
    .replace(/^[「『《"'\[]+|[」』》"'\]]+$/gu, '')
    .replace(/[\s\u3000·•、，,。.!！?？:：;；]+/gu, '')
    .toLowerCase()
}

function titleBigrams(value) {
  const chars = Array.from(normalizeTitle(value))
  const grams = new Set()
  if (chars.length <= 1) { if (chars.length === 1) grams.add(chars[0]); return grams }
  for (let i = 0; i < chars.length - 1; i += 1) grams.add(chars[i] + chars[i + 1])
  return grams
}

function titleSimilarity(query, title) {
  const a = normalizeTitle(query)
  const b = normalizeTitle(title)
  if (a === '' || b === '') return 0
  if (a === b) return 1
  if (b.includes(a)) return 0.72 + Math.min(0.2, a.length / Math.max(1, b.length) * 0.2)
  if (a.includes(b)) return 0.62 + Math.min(0.2, b.length / Math.max(1, a.length) * 0.15)
  const ga = titleBigrams(a)
  const gb = titleBigrams(b)
  if (ga.size === 0 || gb.size === 0) return 0
  let shared = 0
  for (const gram of ga) if (gb.has(gram)) shared += 1
  return (2 * shared) / (ga.size + gb.size)
}

function rankedTitleMatches(memory, requested, limit = 5) {
  const rows = (memory?.sections ?? []).filter((section) => !riskyContext(section.title))
  return rows
    .map((section) => ({ section, score: titleSimilarity(requested, section.title) }))
    .filter((row) => row.score > 0.15)
    .sort((a, b) => b.score - a.score || a.section.title.length - b.section.title.length || a.section.title.localeCompare(b.section.title))
    .slice(0, limit)
}

function resolveTitleMatch(memory, requested) {
  const wanted = String(requested ?? '').trim()
  if (wanted === '') return null
  const sections = memory?.sections ?? []
  const exact = sections.find((section) => section.title === wanted)
  if (exact) return { section: exact, matchedBy: 'exact' }
  const key = normalizeTitle(wanted)
  if (key === '') return null
  const normalized = sections.filter((section) => normalizeTitle(section.title) === key)
  if (normalized.length === 1) return { section: normalized[0], matchedBy: 'normalized' }
  if (normalized.length > 1) return { section: null, ambiguous: normalized }
  const contains = sections.filter((section) => {
    if (riskyContext(section.title)) return false
    const other = normalizeTitle(section.title)
    return other !== '' && (other.includes(key) || key.includes(other)) && Math.min(other.length, key.length) >= 2
  })
  if (contains.length === 1) return { section: contains[0], matchedBy: 'similar' }
  if (contains.length > 1) {
    const shortest = [...contains].sort((a, b) => a.title.length - b.title.length)
    if (shortest[0].title.length < shortest[1].title.length) return { section: shortest[0], matchedBy: 'similar' }
  }
  return null
}

function relatedTitles(root, query, limit = 3) {
  try {
    const memory = readMemory(root)
    const rows = rankedTitleMatches(memory, query, Math.max(limit, 5))
    return rows.slice(0, limit).filter((row) => row.score >= 0.25).map((row) => row.section.title)
  } catch { return [] }
}

function queryArgs(args) {
  const query = typeof args?.query === 'string' ? args.query.trim() : ''
  if (query === '') return { error: { ok: false, message: 'query 不能为空：给出要查的关键词。', items: [] } }
  if (args?.top !== undefined && args?.top !== null && !Number.isInteger(args.top)) {
    return { error: { ok: false, message: 'top 必须是 1 到 20 的整数。', items: [] } }
  }
  const top = Number.isInteger(args?.top) ? Math.min(Math.max(args.top, 1), 20) : 5
  if (query.length > 2000) return { error: { ok: false, message: 'query 最多 2000 字符。', items: [] } }
  try { return { query, top, filters: searchFilters(args) } }
  catch (error) { return { error: { ok: false, message: error.message, items: [] } } }
}

function searchMessage(result, query, suggestions = []) {
  if (!result.exists) return `这个项目还没有 ${MEMORY_FILE}。`
  const semantic = result.explanation?.retrieval?.semantic
  const rerank = result.explanation?.retrieval?.rerank
  const semanticNote = semantic?.status === 'fallback'
    ? `\n语义检索不可用，已退回词面检索${semantic.error ? `：${semantic.error}` : '。'}`
    : (rerank?.status === 'fallback' && rerank.error ? `\n重排不可用，已保留 RRF 排序：${rerank.error}` : '')
  if (result.items.length === 0) {
    const info = result.explanation ?? {}
    const hint = suggestions.length > 0 ? `可能相关：${suggestions.map((title) => `「${title}」`).join('、')}；可改用 meta_memory_read 或 meta_memory_list。` : ''
    if (info.reason === 'scope_empty') return `没有符合类型或适用条件的记忆，请核对条件。${hint}`
    if (info.reason === 'identifiers_not_found') {
      const ids = Array.isArray(info.identifiers) ? info.identifiers.join('、') : ''
      return `没有命中「${query}」：标识符「${ids}」未匹配（共 ${result.total} 条）。${hint}${semanticNote}`.trim()
    }
    const searched = Array.isArray(info.queryTerms) && info.queryTerms.length > 0 && !hint
      ? `；检索词：${info.queryTerms.slice(0, 8).join('、')}` : ''
    return `没有命中「${query}」（共 ${result.total} 条${searched}）。${hint}${semanticNote}`.trim()
  }
  const listing = result.items.map((item, index) => {
    const reason = typeof item.reason === 'string' && item.reason !== '' ? `；命中原因：${item.reason}` : ''
    return `${index + 1}. ${kindPrefix(item.kind, item.appliesTo)}${item.title}（${item.score} 分，${item.lines} 行，来源 ${item.file ?? MEMORY_FILE}${reason}）\n   ${item.excerpt}`
  })
  const scopeNote = result.explanation?.excluded ? `；条件排除 ${result.explanation.excluded} 条` : ''
  const modeNote = semantic?.status === 'used' ? '；语义召回已生效' : ''
  return `命中 ${result.items.length} 条（共 ${result.total} 条${scopeNote}${modeNote}）\n${listing.join('\n')}\n用 meta_memory_read 传 title 读全文。${semanticNote}`
}

function stripBadResults(root, result) {
  const memory = readMemory(root)
  const bad = new Set(memory.sections.filter((section) => badEntryReason(section) !== null).map((section) => section.title))
  if (bad.size === 0) return result
  const items = result.items.filter((item) => !bad.has(item.title))
  return { ...result, items, total: Math.max(0, (result.total ?? result.items.length) - (result.items.length - items.length)) }
}
export function toolSearch(root, args) {
  const parsed = queryArgs(args)
  if (parsed.error) return parsed.error
  const result = stripBadResults(root, searchMemory(root, parsed.query, parsed.top, parsed.filters))
  const suggestions = result.exists && result.items.length === 0 ? relatedTitles(root, parsed.query, 3) : []
  return { ok: true, message: searchMessage(result, parsed.query, suggestions), revision: result.revision, items: result.items, ...(suggestions.length ? { suggestions } : {}), explanation: result.explanation }
}

/** 混合检索版工具入口：无 config 时退回普通词面检索。 */
export async function toolSearchHybrid(root, args, config) {
  const parsed = queryArgs(args)
  if (parsed.error) return parsed.error
  const result = stripBadResults(root, config && typeof config === 'object'
    ? await searchMemoryHybrid(root, parsed.query, parsed.top, config, parsed.filters)
    : searchMemory(root, parsed.query, parsed.top, parsed.filters))
  const suggestions = result.exists && result.items.length === 0 ? relatedTitles(root, parsed.query, 3) : []
  return { ok: true, message: searchMessage(result, parsed.query, suggestions), revision: result.revision, items: result.items, ...(suggestions.length ? { suggestions } : {}), explanation: result.explanation }
}

export function toolList(root) {
  const memory = readMemory(root)
  if (!memory.exists) return { ok: true, message: `这个项目还没有 ${MEMORY_FILE}。`, items: [], total: 0, revision: memory.revision }
  let pinnedSet = new Set()
  try { pinnedSet = new Set(readProjectSettings(root).pinnedTitles ?? []) } catch { /* 设置不可读时不标置顶 */ }
  const items = memory.sections.filter((section) => badEntryReason(section) === null).map((section) => {
    const boundary = parseBoundaryMeta(section.body)
    const pinned = pinnedSet.has(section.title) && !isHandoffTitle(section.title)
    return {
      title: section.title,
      file: section.source ?? MEMORY_FILE,
      lines: section.lines,
      chars: section.chars,
      excerpt: previewOf(section.body),
      kind: boundary.kind,
      appliesTo: boundary.appliesTo,
      status: boundary.status,
      ...(pinned ? { pinned: true } : {}),
      ...(boundary.reviewAt ? { reviewAt: boundary.reviewAt } : {}),
      ...(boundary.supersededBy ? { supersededBy: boundary.supersededBy } : {}),
    }
  })
  if (items.length === 0) return { ok: true, message: `记忆文件已建立，但还没有条目（共 0 条）。`, items: [], total: 0, revision: memory.revision }
  const listing = items.map((item, index) => {
    const meta = `${item.file}，${item.lines} 行，${item.chars} 字符`
    const mark = item.pinned === true ? '置顶 ' : ''
    return item.excerpt === ''
      ? `${index + 1}. ${mark}${kindPrefix(item.kind, item.appliesTo)}${item.title}（${meta}）`
      : `${index + 1}. ${mark}${kindPrefix(item.kind, item.appliesTo)}${item.title}（${meta}）\n   ${item.excerpt}`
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
  let found = null
  let resolvedFrom = ''
  if (wantsHandoff) {
    found = memory.sections.find((section) => isHandoffTitle(section.title)) ?? null
  } else {
    const exact = memory.sections.find((section) => section.title === requested) ?? null
    if (exact) found = exact
    else {
      const resolved = resolveTitleMatch(memory, requested)
      if (resolved?.section) {
        found = resolved.section
        if (resolved.matchedBy !== 'exact' && found.title !== requested) resolvedFrom = requested
      } else if (resolved?.ambiguous?.length) {
        found = null
      }
    }
  }
  if (found === null) {
    const shown = requested || HANDOFF_TITLE
    const ranked = rankedTitleMatches(memory, shown, 5)
    const titles = (ranked.length > 0 ? ranked.map((row) => row.section.title) : memory.sections.map((section) => section.title))
      .filter((title) => !riskyContext(title)).slice(0, 5).map((title) => `「${title}」`).join('、')
    return { ok: false, message: `没有找到「${shown}」。${ranked.length > 0 ? '相近' : '标题示例'}：${titles || '（空）'}`, title: shown, content: '', lines: 0, revision: memory.revision }
  }
  if (badEntryReason(found) !== null) {
    return { ok: false, message: `「${found.title}」存在格式或安全问题，已隔离，不向智能体提供内容；请在面板健康卡里查看处理。`, title: found.title, content: '', lines: 0, revision: memory.revision }
  }
  const title = found.title
  const boundary = parseBoundaryMeta(found.body)
  let pinned = false
  try { pinned = !isHandoffTitle(title) && (readProjectSettings(root).pinnedTitles ?? []).includes(title) } catch { /* 设置不可读时不标置顶 */ }
  return {
    ok: true,
    message: `${title}（${found.lines} 行，revision ${memory.revision}）`,
    title,
    content: found.body,
    lines: found.lines,
    revision: memory.revision,
    ...(resolvedFrom ? { resolvedFrom } : {}),
    ...(pinned ? { pinned: true } : {}),
    kind: boundary.kind,
    appliesTo: boundary.appliesTo,
    status: boundary.status,
    ...(boundary.reviewAt ? { reviewAt: boundary.reviewAt } : {}),
    ...(boundary.supersededBy ? { supersededBy: boundary.supersededBy } : {}),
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

function writePreviewCandidates(memory, title, body) {
  const plain = (text) => parseBoundaryMeta(String(text ?? '')).content.replace(/\s+/gu, '').toLowerCase()
  const nextPlain = plain(body)
  // 先按原文的行与句子切分，再去掉空白。先归一化会把换行抹掉，导致多条独立结论合成一段，查重预览容易漏掉部分重复内容。
  const nextParts = String(body ?? '').split(/[\n。；;，,]+/u).map((part) => plain(part)).filter((part) => part.length >= 8)
  const titleNorm = String(title ?? '').replace(/\s+/gu, '').toLowerCase()
  const out = []
  for (const row of memory.sections ?? []) {
    const rowPlain = plain(row.body)
    const rowTitle = String(row.title ?? '')
    const rowTitleNorm = rowTitle.replace(/\s+/gu, '').toLowerCase()
    let reason = ''
    if (nextPlain !== '' && rowPlain === nextPlain) reason = 'exact'
    else if (nextParts.some((part) => rowPlain.includes(part))) reason = 'content'
    else if (titleNorm.length >= 2 && rowTitleNorm.length >= 2 && (rowTitleNorm.includes(titleNorm) || titleNorm.includes(rowTitleNorm))) reason = 'title'
    if (reason !== '') out.push({ title: rowTitle, reason, excerpt: rowPlain.slice(0, 80) })
  }
  const rank = { exact: 0, content: 1, title: 2 }
  return out.sort((a, b) => rank[a.reason] - rank[b.reason]).slice(0, 5)
}

export async function toolUpdate(root, args, options = {}) {
  if (args?.mode !== undefined && !['upsert', 'append', 'delete', 'preview'].includes(args.mode)) {
    return { ok: false, message: 'mode 只能是 upsert、append、delete 或 preview。', title: '', mode: 'upsert', lines: 0 }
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
  if (mode === 'append' && (hasKindArg || appliesInput !== undefined || (args?.status !== undefined && args?.status !== null))) {
    return { ok: false, message: 'append 只追加正文，不能同时修改 kind、appliesTo 或 status；需要修改这些信息请用 upsert。', title, mode, lines: 0 }
  }
  let hasStatusArg = false
  let statusInput = ''
  if (args?.status !== undefined && args?.status !== null) {
    if (typeof args.status !== 'string') {
      return { ok: false, message: `status 只能是 ${MEMORY_STATUSES.join(' / ')}。`, title, mode, lines: 0 }
    }
    const rawStatus = args.status.trim()
    if (rawStatus !== '' && normalizeMemoryStatus(rawStatus) === '') {
      return { ok: false, message: `status 只能是 ${MEMORY_STATUSES.join(' / ')}。`, title, mode, lines: 0 }
    }
    hasStatusArg = true
    statusInput = rawStatus === '' ? 'active' : normalizeMemoryStatus(rawStatus)
  }
  let body = args?.body
  if (body !== undefined && body !== null && typeof body !== 'string') {
    return { ok: false, message: 'body 必须是字符串。', title, mode, lines: 0 }
  }
  const hasBodyArg = body !== undefined && body !== null
  if (mode === 'preview') {
    if (title.trim() === '') return { ok: false, message: 'preview 需要提供 title。', title, mode, lines: 0 }
    try {
      const memory = readMemory(root)
      const settings = readProjectSettings(root)
      const candidates = writePreviewCandidates(memory, title, typeof body === 'string' ? body : '')
      const nextLen = typeof body === 'string' ? parseBoundaryMeta(body).content.trim().length : 0
      const currentLen = memory.sections.reduce((sum, row) => sum + String(row.body ?? '').trim().length, 0)
      const existing = typeof body === 'string' ? findExistingSection(root, title) : null
      const existingLen = existing === null ? 0 : String(existing.body ?? '').trim().length
      const projected = typeof body === 'string' ? currentLen - existingLen + nextLen : currentLen
      const budget = settings.memoryLimitChars > 0
        ? { used: currentLen, projected, limit: settings.memoryLimitChars, remaining: Math.max(0, settings.memoryLimitChars - currentLen), wouldExceed: projected > settings.memoryLimitChars }
        : null
      const exact = candidates.some((item) => item.reason === 'exact')
      return {
        ok: true,
        title,
        mode,
        lines: 0,
        candidates,
        ...(budget ? { budget } : {}),
        message: candidates.length === 0
          ? `查重完成：没有发现「${title}」的近似条目；本次仅预览，未写入。`
          : `查重完成：发现 ${candidates.length} 个可能相近的条目（${candidates.map((item) => `「${item.title}」`).join('、')}）；${exact ? '其中已有完全相同内容，建议合并或修改后再写。' : '建议先核对，避免重复记忆。'}本次仅预览，未写入。`,
      }
    } catch (error) {
      return { ok: false, message: `查重预览失败：${error?.message ?? '无法读取当前记忆'}`, title, mode, lines: 0 }
    }
  }
  if (mode === 'upsert') {
    const existing = findExistingSection(root, title)
    const bodyHasContent = hasBodyArg && parseBoundaryMeta(String(body)).content.trim() !== ''
    if (existing === null && !bodyHasContent) {
      return { ok: false, message: '新建条目需要提供正文 body（类型/适用条件元信息不算正文）。', title, mode, lines: 0 }
    }
    if (existing !== null && hasBodyArg && !bodyHasContent) {
      return { ok: false, message: '正文不能为空（类型/适用条件元信息不算正文）；要删除请传 mode: "delete"。', title, mode, lines: 0 }
    }
    if (existing !== null && !hasBodyArg && !hasKindArg && appliesInput === undefined && !hasStatusArg) {
      return { ok: false, message: '没有提供要更新的正文、kind、appliesTo 或 status。', title, mode, lines: 0 }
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
    // 仅修改状态时，旧条目若还没有类型标记，补记为事实以免丢失保存。
    const kindForMeta = effectiveKind !== '' ? effectiveKind : (hasStatusArg && existing !== null ? 'fact' : '')
    if (kindForMeta !== '' || appliesInput !== undefined) {
      const language = boundaryLanguage(root, title, baseBody)
      const applied = applyBoundaryMeta(baseBody, {
        kind: kindForMeta === '' ? undefined : kindForMeta,
        appliesTo: effectiveApplies,
        ...(hasStatusArg ? { status: statusInput } : {}),
        language,
      })
      if (!applied.ok) {
        return { ok: false, message: applied.message, title, mode, lines: 0 }
      }
      body = applied.body
    }
    if (typeof body === 'string' && !isHandoffTitle(title.trim())) {
      let scene = ''
      try { scene = readProjectSettings(root).scene } catch { /* 设置不可读时只维护日期 */ }
      const auto = autoMaintainBoundaryMeta(body, {
        scene,
        existingUpdatedAt: existing?.updatedAt,
        language: boundaryLanguage(root, title, body),
      })
      if (auto.ok) body = auto.body
    }
  } else if (mode === 'delete') {
    body = undefined
  }
  const result = await saveMemory(root, {
    title: args?.title,
    body,
    mode: args?.mode,
    expectedRevision: args?.expectedRevision,
  }, {
    source: options.implicit ? 'auto' : 'manual',
    // Re-read under the project lock. The tool cannot provide or override this callback.
    guard: (memory) => {
      if (options.permitted && !options.permitted()) return { ok: false, code: 'REVOKED', message: '请求已失效，未写入。' }
      const settings = readProjectSettings(root)
      if (!settings.exists && existsSync(projectSettingsPath(root))) {
        return { ok: false, code: 'UNREADABLE', message: '无法确认条目保护状态，已停止工具写入。' }
      }
      if (!settings.enabled) return { ok: false, code: 'DISABLED', message: '项目记忆已关闭。' }
      const requested = title.trim()
      const old = memory.sections.find(row => isHandoffTitle(requested) ? isHandoffTitle(row.title) : row.title === requested)
      const name = old?.title ?? requested
      if (options.implicit) {
        if (old || isHandoffTitle(requested)) return { ok: false, code: 'NO_REPLACE', message: '没有明确改写要求，保留原条目。' }
        const plain = text => parseBoundaryMeta(text).content.trim().replace(/^[-*+]\s+/u, '').replace(/[。.]$/u, '').trim()
        const normalized = plain(body)
        if (memory.sections.some(row => plain(row.body) === normalized && parseBoundaryMeta(row.body).appliesTo === parseBoundaryMeta(body).appliesTo)) {
          return { ok: false, code: 'DUPLICATE', message: '已有相同内容，未新增。' }
        }
      }
      if (settings.protectedTitles.some((s) => s === name || (isHandoffTitle(s) && isHandoffTitle(name)))) {
        return { ok: false, code: 'ENTRY_PROTECTED', message: '此条目已保护。如需修改，请用户先在目录详情解除保护。' }
      }
      // 接手区超过默认注入预算（1000 字符）后必然被截断，工具写入时拒绝这种无意义超长正文；
      // 400 字仍是健康提醒阈值，不再作为一刀切硬上限。
      if (mode !== 'delete' && isHandoffTitle(name) && typeof body === 'string') {
        const finalBody = mode === 'append' && old !== undefined ? `${old.body.trim()}\n${body.trim()}`.trim() : body
        const handoffChars = parseBoundaryMeta(finalBody).content.trim().length
        const budget = Number(options?.maxInjectChars)
        const handoffLimit = Number.isFinite(budget) && budget > 0 ? Math.min(HANDOFF_HARD_LIMIT_CHARS, Math.max(200, Math.round(budget))) : HANDOFF_HARD_LIMIT_CHARS
        if (handoffChars > handoffLimit) {
          return {
            ok: false,
            code: 'HANDOFF_TOO_LONG',
            message: `接手区有 ${handoffChars} 字符，超过注入硬上限 ${handoffLimit} 字符，未写入。请只保留当前目标、有效约束、权威验收命令和下一步，压缩后重试。`,
          }
        }
      }
      if (mode !== 'delete' && typeof body === 'string' && isForgotten(root, name, body)) {
        return { ok: false, code: 'FORGOTTEN', message: '这条内容已被用户要求遗忘，不会自动重新记住；请不要原样写回，先向用户确认是否需要新的替代结论。' }
      }
      if (mode !== 'delete' && settings.memoryLimitChars > 0) {
        const oldRow = memory.sections.find(row => row.title === name)
        const nextLen = typeof body === 'string' ? body.trim().length : 0
        const currentLen = memory.sections.reduce((sum, row) => sum + String(row.body ?? '').trim().length, 0)
        const projected = mode === 'upsert' && oldRow
          ? currentLen - oldRow.body.trim().length + nextLen
          : currentLen + nextLen + (mode === 'upsert' && !oldRow ? name.length + 4 : 0)
        if (projected > settings.memoryLimitChars) {
          return {
            ok: false,
            code: 'BUDGET',
            budget: { used: projected, limit: settings.memoryLimitChars, current: currentLen },
            message: `记忆总量超出上限（当前 ${currentLen} / 上限 ${settings.memoryLimitChars}，写入后约 ${projected} 字符）；未写入。请先清理旧条目，或调大项目记忆上限。`,
          }
        }
      }
      if (mode === 'upsert' && old && hasBodyArg) {
        if (old.body.length > READ_PAGE && (typeof args?.expectedRevision !== 'string' || !args.expectedRevision.trim())) {
          return { ok: false, code: 'NEED_REVISION', message: '长条目需完整读取后携带末页 revision 才可覆盖。' }
        }
        if (riskyContext(name) || contextLines(old.body) !== old.body.trim().replace(/\r\n?/gu, '\n')) {
          return { ok: false, code: 'HIDDEN_CONTENT', message: '原文含未展示内容，已阻止覆盖。可在目录中核对。' }
        }
      }
      return null
    },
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
      ...(result.budget ? { budget: result.budget } : {}),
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
  } else {
    try { updatedMemory = readMemory(root) } catch { /* 删除后如读取失败只影响返回摘要 */ }
  }
  // 之前确实存在维护债务时，真实整理/删除后复查一次；债务归零再结算，单纯提示过不算已清理。
  try {
    const state = readMaintenanceState(root)
    if (Math.max(state.debtScore, state.lastDebtScore) > 0) {
      const memoryNow = updatedMemory ?? readMemory(root)
      const settings = readProjectSettings(root)
      settleMaintenanceDebt(root, {
        memory: memoryNow,
        issues: reviewMemory(memoryNow).issues,
        settings,
        language: settings.memoryLanguage === 'en' ? 'en' : 'zh',
      })
    }
  } catch { /* 债务结算失败不影响写入 */ }
  const updatedTitle = result.title ?? title
  const updatedSection = updatedMemory?.sections.find((section) => section.title === updatedTitle)
  const boundary = mode === 'delete'
    ? { kind: '', appliesTo: '', status: 'active' }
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
    status: boundary.status ?? effectiveMemoryStatus(boundary),
    ...(warnings.length > 0 ? { warnings } : {}),
    ...(result.changed !== undefined ? { changed: result.changed } : {}),
    ...(result.created !== undefined ? { created: result.created } : {}),
    ...(result.removed !== undefined ? { removed: result.removed } : {}),
    ...(result.backupId ? { backupId: result.backupId } : {}),
  }
}

/** 从回收站恢复一条已删记忆：同标题已存在时拒绝覆盖，恢复成功后再移出回收站。 */
export async function restoreRecycleEntry(root, input = {}) {
  const id = typeof input?.id === 'string' ? input.id.trim() : ''
  if (id === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少要恢复的回收站条目。' }
  const item = readRecycle(root).items.find((entry) => entry.id === id)
  if (!item) return { ok: false, code: 'NOT_FOUND', message: '回收站里没有这条记忆，可能已恢复或被清理。' }
  const memory = readMemory(root)
  if (memory.unreadable) return { ok: false, code: 'UNREADABLE', message: '记忆未能完整读取，已取消恢复。' }
  if (memory.sections.some((section) => section.title === item.title)) {
    return { ok: false, code: 'TITLE_EXISTS', message: `当前已有「${item.title}」，请先改名或删除现有条目再恢复。` }
  }
  const blockedRestore = recheckEntryWrite(root, item.title, item.body)
  if (blockedRestore) return blockedRestore
  const result = await saveMemory(root, {
    title: item.title,
    body: item.body,
    mode: 'upsert',
    expectedRevision: typeof input.expectedRevision === 'string' ? input.expectedRevision : '',
  }, { restoring: true, source: 'restore', provenanceAction: 'restore' })
  if (!result.ok) return result
  try { removeRecycleItem(root, id) } catch { /* 恢复成功但清理回收站失败时，下次仍会按同标题拒绝覆盖 */ }
  return { ...result, recycled: { id, title: item.title }, message: `已从回收站恢复「${item.title}」。` }
}

/** 彻底删除回收站条目；不可恢复。 */
export function purgeRecycleEntry(root, id) {
  const clean = typeof id === 'string' ? id.trim() : ''
  if (clean === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少要彻底删除的条目。' }
  let removed
  try { removed = removeRecycleItem(root, clean) } catch (error) {
    return { ok: false, code: error?.code === 'SYMLINK_REFUSED' ? 'SYMLINK_REFUSED' : 'WRITE_FAILED', message: error instanceof Error ? error.message : String(error) }
  }
  if (!removed) return { ok: false, code: 'NOT_FOUND', message: '回收站里没有这条记忆。' }
  try { forgetProvenance(root, removed.title) } catch { /* 来源链清理失败不影响彻底删除 */ }
  return { ok: true, purged: { id: removed.id, title: removed.title }, message: `已彻底删除回收站中的「${removed.title}」。` }
}
