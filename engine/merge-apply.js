// 合并预览确认后的单次写回：按用户勾选的分组，把合并草案落到建议保留条目，并删除其余成员条目。
// 全部改动先在内存中算成一份完整新条目清单，再走 replaceAllMemory 带 expectedRevision 一次落盘；
// 写前由现有写入路径自动记录整库历史快照，可在历史标签页整体回滚。任何校验失败都不落盘、不半写。

import { readMemory, replaceAllMemory } from './store.js'
import { buildMergePreview } from './merge-preview.js'
import { autoMaintainBoundaryMeta, parseBoundaryMeta } from './boundaries.js'
import { validateEntry, nl } from './format.js'
import { recordRecycle } from './recycle.js'

// 允许自动合并的分组类型；冲突组必须人工确认取舍，不在这里自动写回。
const APPLYABLE_TYPES = new Set(['duplicate', 'similar'])

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra }
}

/**
 * 保留目标条目原有首行元信息行（类型/状态/适用条件/复查日期等），只把正文替换为合并草案。
 * 原条目没有元信息行时，直接使用草案正文。
 */
function composeBody(keepBody, draft) {
  const parsed = parseBoundaryMeta(keepBody)
  const content = nl(draft).trim()
  if (!parsed.hasMeta) return content
  const next = `${parsed.metaLine}\n${content}`
  const auto = autoMaintainBoundaryMeta(next, { existingUpdatedAt: Date.now() })
  return auto.ok ? auto.body : next
}

/**
 * 应用一次合并预览的勾选结果。
 * @param {string} root 项目记忆目录
 * @param {{ runId?: string, groupIds?: string[], expectedRevision?: string }} input
 *   runId：当前预览的运行标识；groupIds：要应用的分组 id 列表；expectedRevision：读取预览时的版本。
 * @returns {Promise<{ ok: true, revision: string, appliedGroupIds: string[], keptTitles: string[], removedTitles: string[] }
 *   | { ok: false, code: string, message: string, currentRevision?: string }>}
 *   错误码：STALE_PREVIEW（预览过期/runId 缺失）、INVALID_GROUP（入参非法/分组不存在/重复/跨组共享成员）、
 *   CONFLICT_REQUIRES_REVIEW（选中了冲突组）、REVISION_CONFLICT（版本不匹配，未落盘），其余为写入失败。
 */
export async function applyMergePreview(root, input) {
  const data = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const runId = typeof data.runId === 'string' ? data.runId.trim() : ''
  const expectedRevision = typeof data.expectedRevision === 'string' ? data.expectedRevision.trim() : ''

  if (runId === '') return fail('STALE_PREVIEW', '缺少合并预览 runId；请先重新生成合并预览。')

  if (!Array.isArray(data.groupIds)) return fail('INVALID_GROUP', 'groupIds 需要是分组 id 数组。')
  const cleanIds = []
  const idSeen = new Set()
  for (const raw of data.groupIds) {
    const id = typeof raw === 'string' ? raw.trim() : ''
    if (id === '') return fail('INVALID_GROUP', 'groupIds 包含空的分组标识。')
    if (idSeen.has(id)) return fail('INVALID_GROUP', 'groupIds 存在重复分组，请勿重复勾选。')
    idSeen.add(id)
    cleanIds.push(id)
  }
  if (cleanIds.length === 0) return fail('INVALID_GROUP', 'groupIds 不能为空；请至少勾选一个要合并的分组。')

  const memory = readMemory(root)
  if (!memory.exists) return fail('NOT_FOUND', '这个项目还没有记忆文件。')
  if (memory.unreadable) return fail('UNREADABLE', '记忆未能完整读取，已取消写入。')

  // 重新基于当前记忆计算预览：runId 对不上说明记忆在预览之后被改过，拒绝写回。
  const preview = buildMergePreview(memory)
  if (runId !== preview.runId) {
    return fail('STALE_PREVIEW', '预览已过期（runId 与当前记忆不一致）；请刷新合并预览后再应用。')
  }

  const groupById = new Map(preview.groups.map((group) => [group.id, group]))
  const selected = []
  for (const id of cleanIds) {
    const group = groupById.get(id)
    if (group === undefined) return fail('INVALID_GROUP', `分组「${id}」不在当前预览里，请刷新预览。`)
    selected.push(group)
  }

  // 冲突组涉及数值取舍，必须人工确认，不能自动合并。
  for (const group of selected) {
    if (!APPLYABLE_TYPES.has(group.type)) {
      return fail('CONFLICT_REQUIRES_REVIEW', `分组「${group.id}」是冲突组，需要人工确认取舍后再处理，不能自动合并。`)
    }
  }

  // 所选各组之间不能共享成员标题：同一条目被两组同时改写/删除会产生不确定结果。
  const titleOwner = new Map()
  for (const group of selected) {
    for (const member of group.members) {
      const title = member.title
      if (titleOwner.has(title)) {
        return fail('INVALID_GROUP', `分组「${titleOwner.get(title)}」与「${group.id}」共享条目「${title}」，请分别确认后再合并。`)
      }
      titleOwner.set(title, group.id)
    }
  }

  const sectionByTitle = new Map(memory.sections.map((section) => [section.title, section]))
  const removedTitles = []
  const keptTitles = []
  const removals = new Set()
  const rewrites = new Map()

  for (const group of selected) {
    const keepTitle = group.suggestedKeep.title
    const keepSection = sectionByTitle.get(keepTitle)
    if (keepSection === undefined) {
      return fail('INVALID_GROUP', `建议保留条目「${keepTitle}」已不在当前记忆里，请刷新预览。`)
    }
    const nextBody = composeBody(keepSection.body, group.mergedDraft)
    const invalid = validateEntry(keepTitle, nextBody)
    if (invalid !== null) return fail('INVALID_GROUP', `合并后的「${keepTitle}」校验未通过：${invalid}`)
    rewrites.set(keepTitle, nextBody)
    keptTitles.push(keepTitle)

    for (const member of group.members) {
      if (member.title === keepTitle) continue
      if (!sectionByTitle.has(member.title)) {
        return fail('INVALID_GROUP', `待删除条目「${member.title}」已不在当前记忆里，请刷新预览。`)
      }
      removals.add(member.title)
      removedTitles.push(member.title)
    }
  }

  // 在内存中算好完整新条目清单：被删成员移除，保留目标换成草案，其余条目（含接手区）原样保留。
  const nextSections = []
  for (const section of memory.sections) {
    if (removals.has(section.title)) continue
    if (rewrites.has(section.title)) nextSections.push({ title: section.title, body: rewrites.get(section.title) })
    else nextSections.push({ title: section.title, body: section.body })
  }

  const outcome = await replaceAllMemory(root, nextSections, {
    expectedRevision: expectedRevision === '' ? memory.revision : expectedRevision,
    reason: 'merge-apply',
    detail: `合并 ${selected.length} 组：${keptTitles.join('、')}`,
    source: 'merge',
    provenanceAction: 'update',
  })
  if (!outcome.ok) {
    const code = outcome.code === 'REVISION_CONFLICT' ? 'REVISION_CONFLICT' : (typeof outcome.code === 'string' && outcome.code !== '' ? outcome.code : 'WRITE_FAILED')
    return fail(code, outcome.message ?? '合并写回失败。',
      typeof outcome.currentRevision === 'string' ? { currentRevision: outcome.currentRevision } : {})
  }

  // 被删条目进回收站（与单条删除一致）；回收站写入失败不影响合并结果。
  try {
    const recycled = [...removals].map((title) => sectionByTitle.get(title)).filter(Boolean)
    if (recycled.length > 0) recordRecycle(root, recycled, 'merge-apply')
  } catch { /* 回收站失败不阻断主流程 */ }

  return {
    ok: true,
    revision: outcome.revision,
    appliedGroupIds: selected.map((group) => group.id),
    keptTitles,
    removedTitles,
  }
}
