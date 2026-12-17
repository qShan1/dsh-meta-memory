// 轻量词面检索：标题命中优先，正文按词频计分，返回命中片段。
// 快照内维护派生倒排索引（中文单字/二元组）与查询结果缓存；索引可丢弃重建，不落盘、不是事实源。

import { clearMemoryCache, readMemory } from './store.js'

const indexCache = new WeakMap()
const indexPlanned = new WeakSet()
const resultCache = new WeakMap()
const MAX_RESULTS = 32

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

function excerpt(doc, needles) {
  if (doc.flat === undefined) {
    doc.flat = doc.section.body.replace(/\s+/g, ' ').trim()
    doc.flatLower = doc.flat.toLowerCase()
  }
  const flat = doc.flat
  if (flat === '') return ''
  if (flat.length <= 140) return flat
  const lower = doc.flatLower
  let at = -1
  for (const needle of needles) {
    if (needle === '') continue
    const found = lower.indexOf(needle)
    if (found !== -1 && (at === -1 || found < at)) at = found
  }
  if (at === -1) return `${flat.slice(0, 139)}…`
  const start = Math.max(0, at - 50)
  const end = Math.min(flat.length, at + 90)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}

const pairKey = (term) => term.charCodeAt(0) * 65536 + term.charCodeAt(1)

/** 构建派生索引：预计算小写文本，中文二元组（整数键）倒排到条目下标；摘要压平延迟到真正命中时。 */
function buildIndex(memory) {
  const docs = []
  const chinese = new Map()
  for (let id = 0; id < memory.sections.length; id += 1) {
    const section = memory.sections[id]
    const tl = section.title.toLowerCase()
    const bl = section.body.toLowerCase()
    docs.push({ section, tl, bl, flat: undefined, flatLower: undefined })
    const blob = `${tl}\n${bl}`
    let prev = -1
    for (let i = 0; i < blob.length; i += 1) {
      const code = blob.charCodeAt(i)
      if (code >= 0x4e00 && code <= 0x9fff) {
        if (prev !== -1) {
          const key = prev * 65536 + code
          const list = chinese.get(key)
          if (list === undefined) chinese.set(key, [id])
          else if (list[list.length - 1] !== id) list.push(id)
        }
        prev = code
      } else {
        prev = -1
      }
    }
  }
  const index = { docs, chinese }
  indexCache.set(memory, index)
  return index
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
  const limit = Number.isInteger(top) && top > 0 ? Math.min(top, 20) : 5
  let cache = resultCache.get(memory)
  if (cache === undefined) { cache = new Map(); resultCache.set(memory, cache) }
  const cacheKey = `${limit}\u0000${raw}`
  const cached = cache.get(cacheKey)
  if (cached !== undefined) return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: cached.slice() }

  const terms = termsOf(raw)
  const needles = [raw, ...terms]
  const matches = []
  let docs
  let index = indexCache.get(memory)
  // 冷快照的第一次查询直接线性扫描，避免为一次性查询构建整份中文倒排；第二次不同查询再建索引。
  if (index === undefined && indexPlanned.has(memory)) index = buildIndex(memory)
  if (index !== undefined) {
    docs = index.docs
  } else {
    indexPlanned.add(memory)
    docs = memory.sections.map((section) => ({ section, tl: section.title.toLowerCase(), bl: section.body.toLowerCase(), flat: undefined, flatLower: undefined }))
  }
  const evaluate = (doc) => {
    let score = 0
    if (doc.tl.includes(raw)) score += 10
    if (doc.bl.includes(raw)) score += 4
    for (const term of terms) {
      const weight = term.length >= 2 ? 1.5 : 0.6
      if (doc.tl.includes(term)) score += 3 * weight
      score += occurrences(doc.bl, term) * weight
    }
    if (score > 0) matches.push({ doc, score })
  }
  const usePostings = index !== undefined && terms.length > 0 && terms.every((term) => term.length === 2 && /^[\u4e00-\u9fff]{2}$/.test(term))
  if (usePostings) {
    const seen = new Set()
    for (const term of terms) {
      const list = index.chinese.get(pairKey(term))
      if (list === undefined) continue
      for (const id of list) {
        if (!seen.has(id)) { seen.add(id); evaluate(docs[id]) }
      }
    }
  } else {
    for (const doc of docs) evaluate(doc)
  }
  matches.sort((a, b) => b.score - a.score || a.doc.section.title.localeCompare(b.doc.section.title))
  const items = matches.slice(0, limit).map((match) => ({
    title: match.doc.section.title,
    score: Number(match.score.toFixed(2)),
    excerpt: excerpt(match.doc, needles),
    lines: match.doc.section.lines,
  }))
  if (cache.size >= MAX_RESULTS) cache.delete(cache.keys().next().value)
  cache.set(cacheKey, items)
  return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: items.slice() }
}

/** 显式丢弃快照并重建派生索引（来源仍是 Markdown，可随时重建）。 */
export function rebuildIndex(root) {
  clearMemoryCache()
  const memory = readMemory(root)
  resultCache.delete(memory)
  const index = buildIndex(memory)
  return { revision: memory.revision, sections: memory.sections.length, terms: index.chinese.size }
}