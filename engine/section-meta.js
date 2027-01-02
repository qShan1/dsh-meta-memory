// 条目边界元信息（复查日期、被哪条替代）是面板的轻量用户操作。
// 只改 Markdown 首行元信息并走 saveMemory，保留历史与 revision 冲突保护；不改正文事实。

import { isHandoffTitle, readMemory, saveMemory } from './store.js'
import { applyBoundaryMeta, addDaysIso, cleanSupersededBy, effectiveMemoryStatus, isReviewDue, normalizeMemoryMastery, normalizeMemoryStatus, memoryMasteryLabel, parseBoundaryMeta, todayIsoDate } from './boundaries.js'
import { readProjectSettings } from './project-settings.js'
import { provenanceView } from './provenance.js'

function languageFor(root, text) {
  const configured = readProjectSettings(root).memoryLanguage
  if (configured === 'en') return 'en'
  if (configured === 'zh') return 'zh'
  return /[\u3400-\u9fff]/.test(text) ? 'zh' : 'en'
}

function dateOfTimestamp(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function sectionView(title, body, updatedAt = 0, root = '') {
  const boundary = parseBoundaryMeta(body)
  const status = effectiveMemoryStatus(boundary)
  const mastery = boundary.mastery || ''
  const language = root !== '' ? languageFor(root, body) : 'zh'
  return {
    title,
    kind: boundary.kind,
    appliesTo: boundary.appliesTo,
    reviewAt: boundary.reviewAt,
    reviewDue: isReviewDue(boundary.reviewAt),
    supersededBy: boundary.supersededBy,
    superseded: status === 'superseded',
    status,
    occurredAt: boundary.occurredAt || '',
    writtenAt: boundary.writtenAt || dateOfTimestamp(updatedAt),
    mastery,
    masteryLabel: memoryMasteryLabel(mastery, language),
    provenance: root !== '' ? provenanceView(root, title) : null,
  }
}

/**
 * 用户把某条记忆标为「采用」时自动维护学习/复查元信息：
 * 待理解 → 复习中（7 天后复查），复习中 → 已掌握（免复查），已掌握清除复查日期；
 * 没有掌握状态但复查已到期的条目，推进到 7 天后再复查。只写元信息行，不改正文事实。
 */
export async function maintainMetaOnFeedback(root, title, outcome, now = Date.now()) {
  if (outcome !== 'adopted' || typeof root !== 'string' || root.trim() === '') return { ok: true, changed: false }
  const memory = readMemory(root)
  if (!memory.exists || memory.unreadable) return { ok: true, changed: false }
  const section = memory.sections.find((item) => item.title === title)
  if (!section || isHandoffTitle(section.title)) return { ok: true, changed: false }
  const parsed = parseBoundaryMeta(section.body)
  if (!parsed.hasMeta || effectiveMemoryStatus(parsed) !== 'active') return { ok: true, changed: false }
  const today = todayIsoDate(now)
  let nextMastery = parsed.mastery
  let nextReview = parsed.reviewAt
  if (parsed.mastery === 'new') {
    nextMastery = 'learning'
    nextReview = addDaysIso(today, 7)
  } else if (parsed.mastery === 'learning') {
    nextMastery = 'mastered'
    nextReview = ''
  } else if (parsed.mastery === 'mastered') {
    nextReview = ''
  } else if (parsed.reviewAt !== '' && isReviewDue(parsed.reviewAt, now)) {
    nextReview = addDaysIso(today, 7)
  } else {
    return { ok: true, changed: false, revision: memory.revision }
  }
  const applied = applyBoundaryMeta(section.body, {
    kind: parsed.kind,
    appliesTo: parsed.appliesTo,
    reviewAt: nextReview,
    supersededBy: parsed.supersededBy,
    status: parsed.status,
    occurredAt: parsed.occurredAt,
    writtenAt: parsed.writtenAt,
    mastery: nextMastery,
    language: languageFor(root, section.body),
  })
  if (!applied.ok || applied.body === section.body) {
    return { ok: applied.ok, changed: false, revision: memory.revision }
  }
  const saved = await saveMemory(root, {
    title: section.title,
    body: applied.body,
    mode: 'upsert',
    expectedRevision: memory.revision,
  }, { requireBackup: true, source: 'meta', provenanceAction: 'meta' })
  return {
    ok: saved.ok,
    changed: saved.ok && saved.changed === true,
    revision: saved.revision ?? memory.revision,
    message: saved.message,
  }
}

/** 更新单条记忆的复查日期/替代条目/状态；字段传空字符串表示清除，完全不传则保留。 */
export async function updateSectionMeta(root, input) {
  if (typeof root !== 'string' || root.trim() === '') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少项目目录。' }
  }
  const data = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const title = typeof data.title === 'string' ? data.title.trim() : ''
  if (title === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少条目标题。' }
  if (isHandoffTitle(title)) return { ok: false, code: 'INVALID_ARGUMENT', message: '接手区不支持设置复查或替代关系。' }
  if (data.reviewAt !== undefined && typeof data.reviewAt !== 'string') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'reviewAt 必须是 YYYY-MM-DD 字符串或空字符串。' }
  }
  if (data.occurredAt !== undefined && typeof data.occurredAt !== 'string') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'occurredAt（发生时间）必须是 YYYY-MM-DD 字符串或空字符串。' }
  }
  if (data.writtenAt !== undefined && typeof data.writtenAt !== 'string') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'writtenAt（写入时间）必须是 YYYY-MM-DD 字符串或空字符串。' }
  }
  if (data.supersededBy !== undefined && typeof data.supersededBy !== 'string') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'supersededBy 必须是条目标题字符串或空字符串。' }
  }
  if (data.status !== undefined) {
    if (typeof data.status !== 'string') {
      return { ok: false, code: 'INVALID_ARGUMENT', message: 'status 只能是 active / resolved / superseded。' }
    }
    if (data.status.trim() !== '' && normalizeMemoryStatus(data.status) === '') {
      return { ok: false, code: 'INVALID_ARGUMENT', message: 'status 只能是 active / resolved / superseded。' }
    }
  }
  if (data.mastery !== undefined) {
    if (typeof data.mastery !== 'string') {
      return { ok: false, code: 'INVALID_ARGUMENT', message: 'mastery 只能是 new / learning / mastered，或空字符串清除。' }
    }
    if (data.mastery.trim() !== '' && normalizeMemoryMastery(data.mastery) === '') {
      return { ok: false, code: 'INVALID_ARGUMENT', message: 'mastery 只能是 new / learning / mastered，或空字符串清除。' }
    }
  }
  if (data.reviewAt === undefined && data.supersededBy === undefined && data.status === undefined && data.occurredAt === undefined && data.writtenAt === undefined && data.mastery === undefined) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '没有要保存的条目信息。' }
  }

  const memory = readMemory(root)
  const section = memory.sections.find((item) => item.title === title)
  if (!memory.exists || !section) return { ok: false, code: 'NOT_FOUND', message: `没有找到「${title}」。` }
  const existing = parseBoundaryMeta(section.body)

  if (data.supersededBy !== undefined) {
    const raw = data.supersededBy.trim()
    const clean = cleanSupersededBy(raw)
    if (raw !== '' && clean === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '替代条目标题无效。' }
    if (clean === title) return { ok: false, code: 'INVALID_ARGUMENT', message: '不能把条目标记为被自己替代。' }
    if (clean !== '' && !memory.sections.some((item) => item.title === clean && !isHandoffTitle(item.title))) {
      return { ok: false, code: 'INVALID_ARGUMENT', message: `替代条目「${clean}」不存在，请先创建它或选择其他条目。` }
    }
  }

  // 未分类条目第一次写入元信息时补记为「事实」，避免静默丢失保存。
  const applied = applyBoundaryMeta(section.body, {
    kind: existing.kind || 'fact',
    appliesTo: existing.hasMeta ? existing.appliesTo : '',
    reviewAt: data.reviewAt,
    supersededBy: data.supersededBy,
    status: data.status,
    occurredAt: data.occurredAt,
    writtenAt: data.writtenAt,
    mastery: data.mastery,
    language: languageFor(root, section.body),
  })
  if (!applied.ok) return { ok: false, code: 'INVALID_ARGUMENT', message: applied.message }
  if (applied.body === section.body) {
    return { ok: true, changed: false, revision: memory.revision, section: sectionView(title, section.body, section.updatedAt, root) }
  }

  const expectedRevision = typeof data.expectedRevision === 'string' ? data.expectedRevision.trim() : ''
  const saved = await saveMemory(root, {
    title,
    body: applied.body,
    mode: 'upsert',
    ...(expectedRevision !== '' ? { expectedRevision } : {}),
  }, { requireBackup: true, source: 'meta', provenanceAction: 'meta' })
  if (!saved.ok) {
    return {
      ok: false,
      code: typeof saved.code === 'string' && saved.code !== '' ? saved.code : 'WRITE_FAILED',
      message: saved.message ?? '条目信息保存失败。',
      ...(typeof saved.currentRevision === 'string' ? { currentRevision: saved.currentRevision } : {}),
    }
  }
  const fresh = readMemory(root)
  const latest = fresh.sections.find((item) => item.title === title)
  return {
    ok: true,
    changed: saved.changed === true,
    revision: saved.revision ?? fresh.revision,
    section: sectionView(title, latest?.body ?? applied.body, latest?.updatedAt ?? section.updatedAt, root),
  }
}