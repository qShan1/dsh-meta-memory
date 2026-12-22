// 冲突处理：把待整理里发现的结构相同但数值不同的行，按用户选择保留 A / 保留 B / 改写合并。
// 不自动猜测哪条更新；写入走 replaceAllMemory 原子替换并记录历史，可在历史标签页回滚。

import { isBoundaryMetaLine, parseBoundaryMeta } from './boundaries.js'
import { isHandoffTitle, readMemory, replaceAllMemory } from './store.js'

function normalizeLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function hasContentLine(body, line) {
  const needle = normalizeLine(line)
  if (needle === '') return false
  for (const raw of String(body ?? '').split('\n')) {
    if (isBoundaryMetaLine(raw)) continue
    if (normalizeLine(raw) === needle) return true
  }
  return false
}

function transformBody(body, { remove = new Set(), replaceLine = '', replacement = [] } = {}) {
  const out = []
  let replaced = false
  for (const raw of String(body ?? '').split('\n')) {
    if (isBoundaryMetaLine(raw)) {
      out.push(raw)
      continue
    }
    const normalized = normalizeLine(raw)
    if (replaceLine !== '' && !replaced && normalized === normalizeLine(replaceLine)) {
      out.push(...replacement)
      replaced = true
      continue
    }
    if (remove.has(normalized)) continue
    out.push(raw)
  }
  if (replaceLine !== '' && !replaced) return null
  return out.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * 处理一组冲突。
 * @param {string} root
 * @param {{ action?: string, aTitle?: string, bTitle?: string, aLine?: string, bLine?: string, replacement?: string, expectedRevision?: string }} input
 */
export async function resolveConflict(root, input) {
  const action = typeof input?.action === 'string' ? input.action : ''
  const aTitle = typeof input?.aTitle === 'string' ? input.aTitle.trim() : ''
  const bTitle = typeof input?.bTitle === 'string' ? input.bTitle.trim() : ''
  const aLine = normalizeLine(input?.aLine)
  const bLine = normalizeLine(input?.bLine)
  const expectedRevision = typeof input?.expectedRevision === 'string' ? input.expectedRevision.trim() : ''
  if (!['keepA', 'keepB', 'replace'].includes(action)) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'action 只能是 keepA / keepB / replace。' }
  }
  if (aTitle === '' || bTitle === '' || aLine === '' || bLine === '' || aLine === bLine) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少冲突条目的标题或行内容。' }
  }
  if (aTitle !== bTitle && (isHandoffTitle(aTitle) || isHandoffTitle(bTitle))) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '接手区不参与数值冲突处理。' }
  }
  let replacement = []
  if (action === 'replace') {
    const raw = String(input?.replacement ?? '').replace(/\r\n/g, '\n').trim()
    replacement = raw.split('\n').map((line) => line.trim()).filter((line) => line !== '')
    if (replacement.length === 0) {
      return { ok: false, code: 'INVALID_ARGUMENT', message: '处理结果不能为空；要保留某一条请用「保留 A」或「保留 B」。' }
    }
  }

  const memory = readMemory(root)
  if (memory.exists !== true) return { ok: false, code: 'NOT_FOUND', message: '这个项目还没有记忆文件。' }
  if (expectedRevision !== '' && memory.revision !== expectedRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      currentRevision: memory.revision,
      message: `记忆已被其他操作修改（当前 revision ${memory.revision}）；请刷新后再处理。`,
    }
  }
  const counts = new Map()
  for (const section of memory.sections) counts.set(section.title, (counts.get(section.title) ?? 0) + 1)
  for (const title of new Set([aTitle, bTitle])) {
    if ((counts.get(title) ?? 0) > 1) {
      return { ok: false, code: 'DUPLICATE_TITLE', message: `记忆里有重复标题「${title}」；请先处理重复标题，再处理冲突。` }
    }
  }
  const byTitle = new Map(memory.sections.map((section) => [section.title, section]))
  const sectionA = byTitle.get(aTitle)
  const sectionB = byTitle.get(bTitle)
  if (sectionA === undefined || !hasContentLine(sectionA.body, aLine)) {
    return { ok: false, code: 'NOT_FOUND', message: `「${aTitle}」里没有找到要处理的冲突行，可能已被修改；请刷新后重试。` }
  }
  if (sectionB === undefined || !hasContentLine(sectionB.body, bLine)) {
    return { ok: false, code: 'NOT_FOUND', message: `「${bTitle}」里没有找到要处理的冲突行，可能已被修改；请刷新后重试。` }
  }

  const nextBodies = new Map()
  if (aTitle === bTitle) {
    const remove = action === 'keepA' ? new Set([bLine]) : (action === 'keepB' ? new Set([aLine]) : new Set([bLine]))
    const replaceLine = action === 'replace' ? aLine : ''
    const nextBody = transformBody(sectionA.body, { remove, replaceLine, replacement })
    if (nextBody === null) return { ok: false, code: 'NOT_FOUND', message: '冲突行已变化，请刷新后重试。' }
    nextBodies.set(aTitle, nextBody)
  } else if (action === 'keepA') {
    nextBodies.set(bTitle, transformBody(sectionB.body, { remove: new Set([bLine]) }))
  } else if (action === 'keepB') {
    nextBodies.set(aTitle, transformBody(sectionA.body, { remove: new Set([aLine]) }))
  } else {
    nextBodies.set(aTitle, transformBody(sectionA.body, { replaceLine: aLine, replacement, remove: new Set() }))
    nextBodies.set(bTitle, transformBody(sectionB.body, { remove: new Set([bLine]) }))
  }

  const nextSections = []
  for (const section of memory.sections) {
    if (!nextBodies.has(section.title)) {
      nextSections.push({ title: section.title, body: section.body })
      continue
    }
    const body = nextBodies.get(section.title)
    if (body === null) return { ok: false, code: 'NOT_FOUND', message: '冲突行已变化，请刷新后重试。' }
    if (parseBoundaryMeta(body).content.trim() !== '') nextSections.push({ title: section.title, body })
  }
  const outcome = await replaceAllMemory(root, nextSections, {
    expectedRevision: expectedRevision === '' ? memory.revision : expectedRevision,
    reason: 'conflict-resolve',
    detail: `${action}: ${aTitle} / ${bTitle}`,
  })
  if (!outcome.ok) return outcome
  return { ...outcome, message: '已处理这组冲突；如需撤销，可在历史里回滚。' }
}