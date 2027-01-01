// 冲突处理：把待整理里发现的结构相同但数值不同的行，按用户选择保留 A / 保留 B / 改写合并 / 都保留。
// 不自动猜测哪条更新；写入走 replaceAllMemory 原子替换并记录历史，可在历史标签页回滚。
// 「都保留」只写一条外部注记（.projectmemory/.conflict-notes.json），不改记忆正文；撤销只清除注记。

import { mkdirSync, readFileSync } from 'node:fs'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { isBoundaryMetaLine, parseBoundaryMeta } from './boundaries.js'
import { isHandoffTitle, readMemory, replaceAllMemory, SHARD_DIR } from './store.js'

const NOTES_FILE = '.conflict-notes.json'
const NOTES_LIMIT = 200
const NOTES_TTL_MS = 180 * 24 * 60 * 60 * 1000

function normalizeLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

/** 冲突项签名：标题 + 两行内容。 */
export function conflictSignature(item) {
  const titles = Array.isArray(item?.titles) ? item.titles : []
  const aTitle = typeof item?.aTitle === 'string' ? item.aTitle : String(titles[0] ?? '')
  const bTitle = typeof item?.bTitle === 'string' ? item.bTitle : String(titles[1] ?? aTitle)
  const raw = [aTitle, bTitle, normalizeLine(item?.aLine), normalizeLine(item?.bLine)].join('\n')
  return createHash('sha1').update(raw).digest('hex').slice(0, 16)
}

function notesPathOf(root) {
  return join(root, SHARD_DIR, NOTES_FILE)
}

/** 读取「都保留」注记；读取失败按空处理，不影响记忆主体。 */
export function readConflictNotes(root) {
  try {
    if (hasSymlinkPath(root, notesPathOf(root))) return []
    const data = JSON.parse(readFileSync(notesPathOf(root), 'utf8'))
    const list = Array.isArray(data?.notes) ? data.notes : []
    const now = Date.now()
    return list.filter((note) => note && typeof note === 'object'
      && typeof note.sig === 'string' && note.sig !== ''
      && typeof note.aTitle === 'string' && typeof note.bTitle === 'string'
      && typeof note.aLine === 'string' && typeof note.bLine === 'string'
      && Number.isFinite(note.at) && now - note.at <= NOTES_TTL_MS)
  } catch {
    return []
  }
}

/** 锁内读改写「都保留」注记，避免两个窗口同时确认冲突时互相覆盖。 */
function updateConflictNotes(root, mutate) {
  try {
    return withLockSync(root, () => {
      const next = mutate(readConflictNotes(root))
      if (next === null) return false
      return writeConflictNotes(root, next)
    })
  } catch {
    return false
  }
}

function writeConflictNotes(root, notes) {
  try {
    if (hasSymlinkPath(root, notesPathOf(root))) return false
    mkdirSync(join(root, SHARD_DIR), { recursive: true })
    const trimmed = notes.slice(-NOTES_LIMIT)
    atomicWrite(notesPathOf(root), JSON.stringify({ version: 1, notes: trimmed }, null, 2) + '\n')
    return true
  } catch {
    return false
  }
}

/** 从冲突列表里拆出「未处理」与「已标为都保留」两组；已标共存的项不再算作待处理冲突。 */
export function splitAnnotatedConflicts(root, conflicts) {
  const notes = readConflictNotes(root)
  const bySig = new Map(notes.map((note) => [note.sig, note]))
  const pending = []
  const annotated = []
  for (const item of Array.isArray(conflicts) ? conflicts : []) {
    const sig = conflictSignature(item)
    const note = bySig.get(sig)
    if (note) annotated.push({ ...note, sig })
    else pending.push(item)
  }
  return { pending, annotated }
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
  if (!['keepA', 'keepB', 'replace', 'keepBoth', 'unmark'].includes(action)) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'action 只能是 keepA / keepB / replace / keepBoth / unmark。' }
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
  const noteSig = conflictSignature({ aTitle, bTitle, aLine, bLine })
  if (action === 'unmark') {
    updateConflictNotes(root, (notes) => notes.filter((note) => note.sig !== noteSig))
    return { ok: true, changed: false, revision: memory.revision, message: '已撤销这条共存注记；记忆正文没有改动。' }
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
  if (action === 'keepBoth') {
    const saved = updateConflictNotes(root, (notes) => {
      if (notes.some((note) => note.sig === noteSig)) return notes
      return [...notes, { sig: noteSig, aTitle, bTitle, aLine, bLine, at: Date.now() }]
    })
    if (!saved) {
      return { ok: false, code: 'WRITE_FAILED', message: '共存注记保存失败，请检查目录是否可写。' }
    }
    return { ok: true, changed: false, revision: memory.revision, message: '已保留两条并记录为已确认共存；撤销只清除这条注记，记忆正文不会改动。' }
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
    source: 'merge',
    provenanceAction: 'update',
  })
  if (!outcome.ok) return outcome
  updateConflictNotes(root, (notes) => notes.filter((note) => note.sig !== noteSig))
  return { ...outcome, message: '已处理这组冲突；如需撤销，可在历史里回滚。' }
}