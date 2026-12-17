// 轻量词面检索：标题命中优先，正文按词频计分，返回命中片段。
// 不建索引、不落缓存、不联网；每次直接读当前文件，文件小所以足够快。

import { readMemory } from './store.js'

/** 拆检索词：英文按词，中文按相邻二元组；单字词保留单字。 */
export function termsOf(query) {
  const raw = String(query ?? '').toLowerCase().trim()
  const terms = new Set()
  for (const word of raw.match(/[a-z0-9_]+/g) ?? []) {
    if (word.length >= 2) terms.add(word)
  }
  for (const run of raw.match(/[\u4e00-\u9fff]+/g) ?? []) {
    if (run.length === 1) {
      terms.add(run)
      continue
    }
    for (let i = 0; i + 1 < run.length; i += 1) terms.add(run.slice(i, i + 2))
  }
  return [...terms]
}

function occurrences(haystack, needle) {
  if (needle === '') return 0
  let count = 0
  let index = 0
  for (;;) {
    index = haystack.indexOf(needle, index)
    if (index === -1) break
    count += 1
    index += needle.length
    if (count >= 6) break
  }
  return count
}

function excerpt(body, needles) {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim()
  if (flat === '') return ''
  const lower = flat.toLowerCase()
  let at = -1
  for (const needle of needles) {
    if (needle === '') continue
    const found = lower.indexOf(needle)
    if (found !== -1 && (at === -1 || found < at)) at = found
  }
  if (flat.length <= 140) return flat
  if (at === -1) return `${flat.slice(0, 139)}…`
  const start = Math.max(0, at - 50)
  const end = Math.min(flat.length, at + 90)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}

/**
 * 在工作区记忆里检索。
 * @param {string} root
 * @param {string} query
 * @param {number} [top]
 */
export function searchMemory(root, query, top = 5) {
  const raw = String(query ?? '').trim().toLowerCase()
  const memory = readMemory(root)
  if (raw === '' || memory.sections.length === 0) {
    return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: [] }
  }
  const terms = termsOf(raw)
  const needles = [raw, ...terms]
  const scored = []
  for (const section of memory.sections) {
    const title = section.title.toLowerCase()
    const body = section.body.toLowerCase()
    let score = 0
    if (title.includes(raw)) score += 10
    if (body.includes(raw)) score += 4
    for (const term of terms) {
      const weight = term.length >= 2 ? 1.5 : 0.6
      if (title.includes(term)) score += 3 * weight
      score += occurrences(body, term) * weight
    }
    if (score > 0) {
      scored.push({ title: section.title, score: Number(score.toFixed(2)), excerpt: excerpt(section.body, needles), lines: section.lines })
    }
  }
  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  const limit = Number.isInteger(top) && top > 0 ? Math.min(top, 20) : 5
  return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: scored.slice(0, limit) }
}