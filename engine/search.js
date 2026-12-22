// 轻量词面检索：BM25 排序（标题加权、稀有词优先、长度归一），返回命中片段。
// 快照内维护派生索引与查询结果缓存；索引可丢弃重建，不落盘、不是事实源。
// 评分内核复用 @chenhw7/dsh-memory 的零依赖 BM25（MIT）；标识符边界与锚点预览思路参考 @jipika/dsh-memory（MIT），见 THIRD_PARTY_NOTICES.md。

import { clearMemoryCache, readMemory } from './store.js'
import { Bm25Index, idfOf, tokenizeForSearch } from './bm25.js'
import { parseBoundaryMeta } from './boundaries.js'

const indexCache = new WeakMap()
const resultCache = new WeakMap()
const MAX_RESULTS = 32
const CJK_RUN = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]+$/
const HYPHEN_MODIFIERS = new Set([
  'read-only', 'write-only', 'real-time', 'built-in', 'end-to-end', 'cross-platform',
  'long-term', 'short-term', 'full-text', 'well-known', 'on-demand', 'open-source', 'non-blocking',
])
const patternCache = new Map()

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

function normalizeSearch(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
}

// 标识符（带下划线、扩展名、驼峰、字母数字混排等）按边界匹配；
// 避免 foo_bar 命中 foo_bar_v2，也避免缺失实体时被泛词带回无关条目。
function identifierParts(value) {
  return normalizeSearch(String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2'))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

function queryIdentifiers(raw) {
  const words = String(raw).normalize('NFKC').match(/[A-Za-z][A-Za-z0-9_.-]*/g) ?? []
  return [...new Set(words.filter((word) => !HYPHEN_MODIFIERS.has(word.toLowerCase())
    && /[_-][A-Za-z0-9]|\.[A-Za-z]{1,8}$|[a-z][A-Z]|[A-Za-z]\d|\d[A-Za-z]/.test(word)))]
}

function identifierHay(text) {
  return normalizeSearch(String(text)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2'))
    .replace(/(^|[^a-z0-9_.-])--(?=[a-z])/g, '$1')
}

function identifierPattern(identifier) {
  if (patternCache.has(identifier)) return patternCache.get(identifier)
  const parts = identifierParts(identifier)
  if (parts.length === 0) return null
  const escaped = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(`(?<![a-z0-9_.-])${escaped.join('[\\s_.:/\\\\-]*')}(?![a-z0-9_.-])`, 'u')
  if (patternCache.size >= 256) patternCache.delete(patternCache.keys().next().value)
  patternCache.set(identifier, pattern)
  return pattern
}

function queryTokensOf(normalized) {
  const tokens = tokenizeForSearch(normalized)
  const hasCjkBigram = tokens.some((token) => token.length >= 2 && CJK_RUN.test(token))
  const unique = new Set()
  for (const token of tokens) {
    if (hasCjkBigram && token.length === 1 && CJK_RUN.test(token)) continue
    unique.add(token)
  }
  return [...unique]
}

function excerpt(doc, anchors) {
  if (doc.flat === undefined) {
    doc.flat = (doc.cleanBody ?? doc.section.body).replace(/\s+/g, ' ').trim()
    doc.flatLower = normalizeSearch(doc.flat)
  }
  const flat = doc.flat
  if (flat === '') return ''
  if (flat.length <= 140) return flat
  const lower = doc.flatLower
  let at = -1
  for (const needle of anchors) {
    if (needle === '') continue
    const found = lower.indexOf(needle)
    if (found !== -1) {
      at = found
      break
    }
  }
  if (at === -1) return `${flat.slice(0, 139)}…`
  const start = Math.max(0, at - 50)
  const end = Math.min(flat.length, at + 90)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}

/** 构建派生索引：BM25 语料统计与词频；标题重复两次以保留标题优先，不落盘。 */
function buildIndex(memory) {
  const docs = memory.sections.map((section) => {
    const boundary = parseBoundaryMeta(section.body)
    return {
      section,
      kind: boundary.kind,
      appliesTo: boundary.appliesTo,
      cleanBody: boundary.content,
      normTitle: normalizeSearch(section.title),
      normBody: normalizeSearch(boundary.content),
      flat: undefined,
      flatLower: undefined,
      idHay: undefined,
    }
  })
  const docsTokens = docs.map((doc) => {
    const titleTokens = tokenizeForSearch(doc.normTitle)
    const bodyTokens = tokenizeForSearch(doc.normBody)
    return [...bodyTokens, ...titleTokens, ...titleTokens]
  })
  const index = { docs, bm25: new Bm25Index(docsTokens) }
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
  const queryText = String(query ?? '').trim()
  const raw = queryText.toLowerCase()
  const normalized = normalizeSearch(queryText)
  const terms = queryTokensOf(normalized)
  const identifiers = queryIdentifiers(queryText).slice(0, 32)
  const memory = readMemory(root)
  if (raw === '' || memory.sections.length === 0) {
    return {
      exists: memory.exists,
      revision: memory.revision,
      total: memory.sections.length,
      items: [],
      explanation: {
        queryTerms: terms,
        identifiers,
        reason: raw === '' ? 'empty_query' : 'no_memory',
        scanned: memory.sections.length,
        candidates: 0,
        matched: 0,
      },
    }
  }
  const limit = Number.isInteger(top) && top > 0 ? Math.min(top, 20) : 5
  let cache = resultCache.get(memory)
  if (cache === undefined) { cache = new Map(); resultCache.set(memory, cache) }
  const cacheKey = `${limit}\u0000${raw}`
  const cached = cache.get(cacheKey)
  if (cached !== undefined) {
    return {
      exists: memory.exists,
      revision: memory.revision,
      total: memory.sections.length,
      items: cached.items.slice(),
      explanation: cached.explanation,
    }
  }

  const index = indexCache.get(memory) ?? buildIndex(memory)
  const docs = index.docs
  const baseScores = index.bm25.scores(terms)
  const candidates = []
  for (let i = 0; i < docs.length; i += 1) candidates.push({ doc: docs[i], base: baseScores[i] })

  let pool = candidates
  if (identifiers.length > 0) {
    pool = candidates.filter(({ doc }) => {
      if (doc.idHay === undefined) doc.idHay = identifierHay(`${doc.section.title}\n${doc.cleanBody ?? doc.section.body}`)
      return identifiers.every((identifier) => identifierPattern(identifier)?.test(doc.idHay) ?? false)
    })
    if (pool.length === 0) {
      const explanation = {
        queryTerms: terms,
        identifiers,
        reason: 'identifiers_not_found',
        scanned: docs.length,
        candidates: 0,
        matched: 0,
      }
      if (cache.size >= MAX_RESULTS) cache.delete(cache.keys().next().value)
      cache.set(cacheKey, { items: [], explanation })
      return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: [], explanation }
    }
  }

  const phraseWeight = Math.log(1 + docs.length)
  const matches = []
  for (const { doc, base } of pool) {
    let score = base
    let phrase = ''
    if (normalized !== '') {
      if (doc.normTitle.includes(normalized)) { score += phraseWeight * 2; phrase = 'title' }
      else if (doc.normBody.includes(normalized)) { score += phraseWeight; phrase = 'body' }
    }
    if (score > 0) matches.push({ doc, score, phrase })
  }
  matches.sort((a, b) => b.score - a.score || a.doc.section.title.localeCompare(b.doc.section.title))

  const idf = new Map(terms.map((term) => [term, idfOf(index.bm25.stats, term)]))
  const anchors = [...new Set([normalized, ...terms.slice().sort((a, b) => (idf.get(b) ?? 0) - (idf.get(a) ?? 0))])]
  const items = matches.slice(0, limit).map((match) => {
    const titleMatched = terms.filter((term) => match.doc.normTitle.includes(term))
    const bodyMatched = terms.filter((term) => match.doc.normBody.includes(term))
    const bodyOnly = bodyMatched.filter((term) => !titleMatched.includes(term))
    const matchedTerms = [...new Set([...titleMatched, ...bodyMatched])]
    const reasons = []
    if (match.phrase === 'title') reasons.push(`标题命中「${queryText}」`)
    else if (match.phrase === 'body') reasons.push(`正文命中「${queryText}」`)
    if (titleMatched.length > 0) reasons.push(`标题词：${titleMatched.slice(0, 4).join('、')}`)
    if (bodyOnly.length > 0) reasons.push(`正文词：${bodyOnly.slice(0, 4).join('、')}`)
    if (identifiers.length > 0) reasons.push(`标识符：${identifiers.slice(0, 4).join('、')}`)
    return {
      title: match.doc.section.title,
      score: Number(match.score.toFixed(2)),
      excerpt: excerpt(match.doc, anchors),
      lines: match.doc.section.lines,
      kind: match.doc.kind,
      appliesTo: match.doc.appliesTo,
      reason: reasons.join('；'),
      matchedTerms,
      titleMatched,
      bodyMatched,
      phraseMatch: match.phrase,
      identifierMatched: identifiers.length > 0,
    }
  })
  const explanation = {
    queryTerms: terms,
    identifiers,
    reason: matches.length === 0 ? 'no_term_match' : 'matched',
    scanned: docs.length,
    candidates: pool.length,
    matched: matches.length,
    returned: items.length,
  }
  if (cache.size >= MAX_RESULTS) cache.delete(cache.keys().next().value)
  cache.set(cacheKey, { items, explanation })
  return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: items.slice(), explanation }
}

/** 显式丢弃快照并重建派生索引（来源仍是 Markdown，可随时重建）。 */
export function rebuildIndex(root) {
  clearMemoryCache()
  const memory = readMemory(root)
  resultCache.delete(memory)
  const index = buildIndex(memory)
  return { revision: memory.revision, sections: memory.sections.length, terms: index.bm25.stats.df.size }
}