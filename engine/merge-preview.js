// 合并 dry-run 预览：只读计算重复 / 相近 / 冲突条目分组，给出建议保留目标与合并草案。
// 本模块全部为纯函数：不读写文件、不写记忆库、不修改任何输入条目；结果仅供人工确认后再走正式合并流程。
// 分组口径复用 review.js 的内容行 / 数值骨架识别，冲突签名复用 conflicts.js，正文规范化复用 format.js。

import { createHash } from 'node:crypto'
import { nl, sha1, isHandoffTitle } from './format.js'
import { isBoundaryMetaLine, parseBoundaryMeta } from './boundaries.js'
import { reviewMemory } from './review.js'
import { conflictSignature } from './conflicts.js'

export const PREVIEW_VERSION = 'merge-preview/v1'
// 内容行重合度（Jaccard）阈值：≥ 重复阈值视为重复；落在相近阈值与重复阈值之间视为相近。
export const DUPLICATE_OVERLAP = 0.8
export const SIMILAR_OVERLAP = 0.35

/** 提取正文里可用于比对的内容行；口径与 review.js 的 contentLines 保持一致。 */
function contentLines(body) {
  const lines = []
  for (const raw of nl(body ?? '').split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (line.length < 12 || line.startsWith('#') || isBoundaryMetaLine(raw)) continue
    lines.push(line)
  }
  return [...new Set(lines)]
}

function normalizeTitle(title) {
  return String(title ?? '').trim().replace(/\s+/g, ' ')
}

/**
 * 归一化输入条目。
 * 接受三种形态：裸数组 `[{ title, body }]`、`{ entries: [...] }`、或 readMemory 返回的 `{ sections: [...] }`。
 * 没有标题的条目会被丢弃；接手区（接手 / Handoff）不参与合并分组。
 */
export function normalizeEntries(input) {
  const raw = Array.isArray(input) ? input
    : Array.isArray(input?.entries) ? input.entries
    : Array.isArray(input?.sections) ? input.sections
    : []
  return raw.map((entry, index) => {
    const title = normalizeTitle(entry?.title)
    const body = nl(entry?.body ?? '').trim()
    return { id: typeof entry?.id === 'string' && entry.id !== '' ? entry.id : `entry-${index}`, title, body }
  }).filter((entry) => entry.title !== '')
}

/** 为条目补充比对用的行集合与行数。 */
function prepare(entry) {
  const lineList = contentLines(entry.body)
  return { ...entry, lineList, lineSet: new Set(lineList), lineCount: lineList.length }
}

/** 两条内容行集合的 Jaccard 重合度；任一条没有可比对行时返回 0。 */
function overlap(a, b) {
  if (a.lineCount === 0 || b.lineCount === 0) return 0
  let shared = 0
  for (const line of a.lineSet) {
    if (b.lineSet.has(line)) shared += 1
  }
  const union = a.lineCount + b.lineCount - shared
  return union === 0 ? 0 : shared / union
}

function sameTitle(a, b) {
  return a.title === b.title
}

/** 并查集：把满足配对条件的条目聚成一组。 */
function cluster(entries, pairOk) {
  const parent = entries.map((_, index) => index)
  const find = (index) => {
    let cur = index
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]]
      cur = parent[cur]
    }
    return cur
  }
  const union = (a, b) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      if (pairOk(entries[i], entries[j])) union(i, j)
    }
  }
  const groups = new Map()
  entries.forEach((entry, index) => {
    const root = find(index)
    const list = groups.get(root) ?? []
    list.push(entry)
    groups.set(root, list)
  })
  return [...groups.values()].filter((list) => list.length > 1)
}

/** 建议保留目标：内容行多者优先，其次正文更长，再按标题字典序兜底，保证结果确定可复现。 */
function pickKeep(members) {
  return [...members].sort((a, b) => {
    if (b.lineCount !== a.lineCount) return b.lineCount - a.lineCount
    if (b.body.length !== a.body.length) return b.body.length - a.body.length
    return a.title.localeCompare(b.title, 'zh-Hans-CN')
  })[0]
}

/** 重复 / 相近条目合并草案：先保留目标条目原有行，再补入其余成员独有的行，保持原有顺序、去重。 */
function draftFromMembers(members, keep) {
  const seen = new Set()
  const out = []
  const push = (line) => {
    if (!seen.has(line)) {
      seen.add(line)
      out.push(line)
    }
  }
  keep.lineList.forEach(push)
  for (const member of members) {
    if (member.id !== keep.id) member.lineList.forEach(push)
  }
  return out.join('\n')
}

/** 调用 reviewMemory 识别数值冲突，并映射回条目分组。 */
function conflictGroups(entries) {
  const memory = {
    exists: true,
    unreadable: false,
    sections: entries.map((entry) => ({ title: entry.title, body: entry.body })),
    text: '',
    chars: entries.reduce((sum, entry) => sum + entry.title.length + entry.body.length, 0),
    totalLines: entries.reduce((sum, entry) => sum + entry.lineCount, 0),
    revision: '',
  }
  const review = reviewMemory(memory)
  const byTitle = new Map(entries.map((entry) => [entry.title, entry]))
  const groups = []
  for (const item of review.conflicts) {
    const [titleA, titleB] = item.titles
    const a = byTitle.get(titleA)
    const b = byTitle.get(titleB)
    if (a === undefined || b === undefined) continue
    const members = [...new Map([a, b].map((entry) => [entry.id, entry])).values()]
    const keep = pickKeep(members)
    groups.push({
      id: `conflict-${sha1([titleA, titleB].join('|'), 8)}`,
      type: 'conflict',
      entryIds: members.map((entry) => entry.id),
      titles: [...new Set([titleA, titleB])],
      overlap: 0,
      suggestedKeep: { id: keep.id, title: keep.title },
      members: members.map((entry) => ({ id: entry.id, title: entry.title, lineCount: entry.lineCount, body: entry.body })),
      mergedDraft: keep.body,
      notes: [`冲突行：「${item.aLine}」 ↔ 「${item.bLine}」；需人工确认取哪个结论，或按适用条件拆分保留，不能自动二选一。`],
      conflict: {
        aLine: item.aLine,
        bLine: item.bLine,
        sameEntry: item.sameEntry === true,
        signature: conflictSignature(item),
      },
    })
  }
  return groups
}

/** 由归一化后的条目内容生成确定性指纹：同输入必同指纹，内容任一变化指纹即变化。 */
export function fingerprintEntries(entries) {
  const canonical = entries
    .map((entry) => ({ title: entry.title, body: entry.body }))
    .sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN') || a.body.localeCompare(b.body, 'zh-Hans-CN'))
  return createHash('sha1').update(JSON.stringify({ v: PREVIEW_VERSION, entries: canonical })).digest('hex')
}

function assembleGroup(type, members, overlapRatio, notes = []) {
  const keep = pickKeep(members)
  const titles = members.map((entry) => entry.title)
  return {
    id: `${type}-${sha1(titles.join('|'), 8)}`,
    type,
    entryIds: members.map((entry) => entry.id),
    titles,
    overlap: Number(overlapRatio.toFixed(3)),
    suggestedKeep: { id: keep.id, title: keep.title },
    members: members.map((entry) => ({ id: entry.id, title: entry.title, lineCount: entry.lineCount, body: entry.body })),
    mergedDraft: draftFromMembers(members, keep),
    notes,
  }
}

/**
 * 生成合并 dry-run 预览报告（只读）。
 * @param {Array|object} input 条目数组，或 `{ entries }` / readMemory 的 `{ sections }` 形态。
 * @param {{ duplicateOverlap?: number, similarOverlap?: number }} [options] 重合度阈值覆盖。
 * @returns {{
 *   version: string, readOnly: true, runId: string, fingerprint: string, entryCount: number,
 *   groups: Array<object>, summary: { duplicate: number, similar: number, conflict: number, total: number }
 * }}
 */
export function buildMergePreview(input, options = {}) {
  const duplicateOverlap = typeof options.duplicateOverlap === 'number' ? options.duplicateOverlap : DUPLICATE_OVERLAP
  const similarOverlap = typeof options.similarOverlap === 'number' ? options.similarOverlap : SIMILAR_OVERLAP
  const prepared = normalizeEntries(input).map(prepare).filter((entry) => !isHandoffTitle(entry.title))
  const fingerprint = fingerprintEntries(prepared)

  const duplicates = cluster(prepared, (a, b) => sameTitle(a, b) || overlap(a, b) >= duplicateOverlap)
    .map((members) => assembleGroup('duplicate', members, overlap(members[0], members[1])))
  const similars = cluster(prepared, (a, b) => !sameTitle(a, b) && overlap(a, b) >= similarOverlap && overlap(a, b) < duplicateOverlap)
    .map((members) => assembleGroup('similar', members, overlap(members[0], members[1])))
  const conflicts = conflictGroups(prepared)

  const groups = [...duplicates, ...similars, ...conflicts]
  return {
    version: PREVIEW_VERSION,
    readOnly: true,
    runId: `mp-${fingerprint.slice(0, 12)}`,
    fingerprint,
    entryCount: prepared.length,
    groups,
    summary: {
      duplicate: duplicates.length,
      similar: similars.length,
      conflict: conflicts.length,
      total: groups.length,
    },
  }
}
