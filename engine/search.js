// 轻量词面检索：BM25 排序（标题加权、稀有词优先、长度归一），返回命中片段。
// 快照内维护派生索引与查询结果缓存；索引可丢弃重建，不落盘、不是事实源。
// 评分内核复用 @chenhw7/dsh-memory 的零依赖 BM25（MIT）；标识符边界与锚点预览思路参考 @jipika/dsh-memory（MIT），见 THIRD_PARTY_NOTICES.md。

import { clearMemoryCache, isHandoffTitle, readMemory } from './store.js'
import { Bm25Index, idfOf, tokenizeForSearch } from './bm25.js'
import { parseBoundaryMeta, normalizeMemoryKind, APPLIES_TO_LIMIT, isReviewDue } from './boundaries.js'
import { clearSemanticCache, rerankOrder, semanticCandidates } from './semantic.js'

const indexCache = new WeakMap()
const resultCache = new WeakMap()
const MAX_RESULTS = 32
const CJK_RUN = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]+$/
const HYPHEN_MODIFIERS = new Set([
  'read-only', 'write-only', 'real-time', 'built-in', 'end-to-end', 'cross-platform',
  'long-term', 'short-term', 'full-text', 'well-known', 'on-demand', 'open-source', 'non-blocking',
])
const patternCache = new Map()

/** 粗略估算一段记忆展开后约占多少 token（中日韩约 0.75 token/字，英文与符号约 4 字符/token）。 */
export function estimateSearchTokens(text) {
  const value = String(text ?? '')
  if (value === '') return 0
  const cjk = (value.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g) ?? []).length
  const rest = value.length - cjk
  return Math.max(1, Math.ceil(cjk * 0.75 + rest / 4))
}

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
      reviewAt: boundary.reviewAt,
      supersededBy: boundary.supersededBy,
      status: boundary.status,
      writtenAt: boundary.writtenAt || '',
      occurredAt: boundary.occurredAt || '',
      cleanBody: boundary.content,
      chars: boundary.content.length,
      tokens: estimateSearchTokens(boundary.content),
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

export function searchFilters(input = {}) {
  const kind = normalizeMemoryKind(input.kind)
  if (input.kind != null && input.kind !== '' && !kind) throw new TypeError('未知的记忆类型 kind')
  if (input.appliesTo != null && (typeof input.appliesTo !== 'string' || Array.from(input.appliesTo.trim()).length > APPLIES_TO_LIMIT || /[\r\n]/.test(input.appliesTo))) {
    throw new TypeError('appliesTo 必须是最多 60 字符的单行文本')
  }
  return { kind, appliesTo: (input.appliesTo ?? '').trim().toLowerCase() }
}

function eligible(doc, filters) {
  return (!filters.kind || doc.kind === filters.kind)
    && (!filters.appliesTo || doc.appliesTo.trim().toLowerCase() === filters.appliesTo)
}

/**
 * 在工作区记忆里检索。
 * @param {string} root
 * @param {string} query
 * @param {number} [top]
 */
export function searchMemory(root, query, top = 5, options = {}) {
  return searchSnapshot(readMemory(root), query, top, searchFilters(options))
}

// Transient turn text must not enter the interactive search result cache.
export function searchTurn(memory, query, filters) {
  return searchSnapshot(memory, query, 20, searchFilters(filters), false)
}

function searchSnapshot(memory, query, top, filters, remember = true) {
  const queryText = String(query ?? '').trim()
  const normalized = normalizeSearch(queryText)
  const terms = queryTokensOf(normalized)
  const identifiers = queryIdentifiers(queryText).slice(0, 32)
  if (queryText === '' || memory.sections.length === 0) {
    return {
      exists: memory.exists,
      revision: memory.revision,
      total: memory.sections.length,
      items: [],
      explanation: {
        queryTerms: terms,
        identifiers,
        reason: queryText === '' ? 'empty_query' : 'no_memory',
        scanned: memory.sections.length,
        candidates: 0,
        matched: 0,
      },
    }
  }
  const limit = Number.isInteger(top) && top > 0 ? Math.min(top, 20) : 5
  let cache = remember ? resultCache.get(memory) : new Map()
  if (cache === undefined) { cache = new Map(); resultCache.set(memory, cache) }
  const cacheKey = JSON.stringify([limit, queryText, filters])
  const cached = cache.get(cacheKey)
  if (cached !== undefined) {
    return {
      exists: memory.exists,
      revision: memory.revision,
      total: memory.sections.length,
      items: structuredClone(cached.items),
      explanation: structuredClone(cached.explanation),
    }
  }

  const index = indexCache.get(memory) ?? buildIndex(memory)
  const docs = index.docs
  const baseScores = index.bm25.scores(terms)
  const candidates = []
  for (let i = 0; i < docs.length; i += 1) if (eligible(docs[i], filters)) candidates.push({ doc: docs[i], base: baseScores[i] })

  const scope = { filters, eligible: candidates.length, excluded: docs.length - candidates.length }
  if (!candidates.length) {
    return { exists: memory.exists, revision: memory.revision, total: docs.length, items: [],
      explanation: { ...scope, queryTerms: terms, identifiers, reason: 'scope_empty', scanned: docs.length, candidates: 0, matched: 0, returned: 0 } }
  }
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
        ...scope, reason: 'identifiers_not_found',
        scanned: docs.length,
        candidates: 0,
        matched: 0,
      }
      if (cache.size >= MAX_RESULTS) cache.delete(cache.keys().next().value)
      if (remember) cache.set(cacheKey, { items: [], explanation: structuredClone(explanation) })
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
  // 同分时新内容优先：优先用写入日期，其次用文件更新时间，再按标题稳定排序。
  const recencyOf = (doc) => {
    if (typeof doc.writtenAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.writtenAt)) {
      const [y, m, d] = doc.writtenAt.split('-').map(Number)
      const time = new Date(y, m - 1, d).getTime()
      if (Number.isFinite(time)) return time
    }
    return Number(doc.section?.updatedAt) || 0
  }
  matches.sort((a, b) => b.score - a.score || recencyOf(b.doc) - recencyOf(a.doc) || a.doc.section.title.localeCompare(b.doc.section.title))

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
      file: match.doc.section.source,
      score: Number(match.score.toFixed(2)),
      excerpt: excerpt(match.doc, anchors),
      lines: match.doc.section.lines,
      chars: match.doc.chars,
      tokens: match.doc.tokens,
      kind: match.doc.kind,
      appliesTo: match.doc.appliesTo,
      reviewAt: match.doc.reviewAt,
      reviewDue: isReviewDue(match.doc.reviewAt),
      supersededBy: match.doc.supersededBy,
      status: match.doc.status,
      inactive: match.doc.status !== 'active',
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
    ...scope,
    reason: matches.length === 0 ? 'no_term_match' : 'matched',
    scanned: docs.length,
    candidates: pool.length,
    matched: matches.length,
    returned: items.length,
  }
  if (cache.size >= MAX_RESULTS) cache.delete(cache.keys().next().value)
  if (remember) cache.set(cacheKey, structuredClone({ items, explanation }))
  return { exists: memory.exists, revision: memory.revision, total: memory.sections.length, items: items.slice(), explanation }
}

function semanticOnlyItem(doc, queryText, normalized, anchors, similarity) {
  const section = doc.section
  return {
    title: section.title,
    file: section.source,
    score: Number((similarity * 100).toFixed(2)),
    excerpt: excerpt(doc, anchors),
    lines: section.lines,
    chars: doc.chars,
    tokens: doc.tokens,
    kind: doc.kind,
    appliesTo: doc.appliesTo,
    reviewAt: doc.reviewAt,
    reviewDue: isReviewDue(doc.reviewAt),
    supersededBy: doc.supersededBy,
    status: doc.status,
    inactive: doc.status !== 'active',
    reason: `语义命中（相似度 ${similarity.toFixed(2)}）`,
    matchedTerms: [],
    titleMatched: [],
    bodyMatched: [],
    phraseMatch: '',
    identifierMatched: false,
    retrieval: 'semantic',
    semanticScore: Number(similarity.toFixed(4)),
  }
}

/**
 * 混合检索：BM25 词面召回 + 可选 embedding 语义召回 + 可选重排。
 * 语义召回与重排相互独立：语义关闭或调用失败时，仍可对词面候选执行重排。
 */
export async function searchMemoryHybrid(root, query, top = 5, rawConfig = {}, options = {}) {
  const filters = searchFilters(options)
  const limit = Number.isInteger(top) && top > 0 ? Math.min(top, 20) : 5
  const snapshot = readMemory(root)
  const lexical = searchSnapshot(snapshot, query, 20, filters)
  const queryText = String(query ?? '').trim()
  const base = {
    exists: lexical.exists,
    revision: lexical.revision,
    total: lexical.total,
    items: lexical.items.slice(0, limit),
    explanation: {
      ...lexical.explanation,
      returned: Math.min(limit, lexical.items.length),
      retrieval: { mode: 'lexical', semantic: { status: 'disabled' }, rerank: { status: 'disabled' } },
    },
  }
  if (queryText === '' || lexical.total === 0 || !lexical.exists) return base
  if (lexical.explanation.reason === 'scope_empty' || rawConfig?.ragEnabled === false) return base

  const identifiers = Array.isArray(lexical.explanation?.identifiers) ? lexical.explanation.identifiers : []
  const index = indexCache.get(snapshot) ?? buildIndex(snapshot)
  const docs = index.docs.filter((doc) => eligible(doc, filters))
  const docByTitle = new Map(docs.map((doc) => [doc.section.title, doc]))
  const latest = () => searchMemory(root, query, limit, filters)
  const retrieval = base.explanation.retrieval
  let candidates = lexical.items.map((item) => ({ ...item }))
  let semanticUsed = false

  if (identifiers.length > 0) {
    retrieval.semantic = { status: 'skipped_identifier' }
  } else if (rawConfig?.embeddingMode === 'off') {
    retrieval.semantic = { status: 'disabled' }
  } else {
    const scoped = { exists: snapshot.exists, sections: docs.map((doc) => doc.section) }
    let semantic
    try {
      semantic = await semanticCandidates(root, queryText, rawConfig, scoped, JSON.stringify(filters))
    } catch (error) {
      semantic = { status: 'fallback', error: String(error?.message ?? error) }
    }
    if (readMemory(root).revision !== lexical.revision) return latest()
    if (semantic.status === 'used') {
      semanticUsed = true
      const K = 60
      const normalized = normalizeSearch(queryText)
      const lexTop = [...lexical.items].sort((a, b) => b.score - a.score)
      const terms = Array.isArray(lexical.explanation?.queryTerms) ? lexical.explanation.queryTerms : []
      const idf = new Map(terms.map((term) => [term, idfOf(index.bm25.stats, term)]))
      const anchors = [...new Set([normalized, ...terms.slice().sort((a, b) => (idf.get(b) ?? 0) - (idf.get(a) ?? 0))])]
      const fused = new Map()
      const add = (title, score, extra) => {
        const current = fused.get(title) ?? { title, rrf: 0 }
        current.rrf += score
        if (extra !== undefined) current.extra = { ...(current.extra ?? {}), ...extra }
        fused.set(title, current)
      }
      for (let i = 0; i < lexTop.length; i += 1) add(lexTop[i].title, 1 / (K + i + 1), { lexical: lexTop[i], lexicalRank: i + 1 })
      for (let i = 0; i < semantic.candidates.length; i += 1) {
        const candidate = semantic.candidates[i]
        add(candidate.title, 1 / (K + i + 1), { semanticRank: i + 1, semanticScore: candidate.score })
      }
      candidates = [...fused.values()].map((entry) => {
        const lexicalItem = entry.extra?.lexical
        const sim = entry.extra?.semanticScore
        if (lexicalItem !== undefined) {
          const semanticText = sim !== undefined ? `语义相似度 ${sim.toFixed(2)}` : ''
          return {
            ...lexicalItem,
            score: Number((entry.rrf * 1000).toFixed(2)),
            reason: [lexicalItem.reason, semanticText, 'RRF 融合'].filter((part) => typeof part === 'string' && part !== '').join('；'),
            retrieval: sim !== undefined ? 'both' : 'lexical',
            ...(sim !== undefined ? { semanticScore: Number(sim.toFixed(4)), lexicalScore: lexicalItem.score } : {}),
          }
        }
        const doc = docByTitle.get(entry.title)
        if (doc === undefined) return null
        const item = semanticOnlyItem(doc, queryText, normalized, anchors, sim ?? 0)
        return { ...item, score: Number((entry.rrf * 1000).toFixed(2)) }
      }).filter((item) => item !== null).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      retrieval.rrfK = K
      retrieval.semantic = {
        status: 'used',
        provider: semantic.provider,
        model: semantic.model,
        cached: semantic.cached === true,
        queryCached: semantic.queryCached === true,
        reused: semantic.reused,
        embedded: semantic.embedded,
        candidates: semantic.candidates.length,
        topSimilarity: semantic.candidates[0]?.score ?? 0,
      }
    } else {
      retrieval.semantic = {
        status: semantic.status,
        provider: semantic.provider,
        model: semantic.model ?? '',
        error: semantic.error ?? '',
      }
    }
  }

  // 重排仅依赖当前候选（词面或 RRF 融合），不受“语义召回关闭/失败”阻断。
  let ranked = candidates
  if (candidates.length > 0) {
    const requestedTopN = Number(rawConfig?.rerankTopN)
    const topN = Math.max(1, Math.min(20, Number.isFinite(requestedTopN) ? requestedTopN : 10))
    const rerank = await rerankOrder(queryText, ranked.slice(0, topN).map((item) => {
      const doc = docByTitle.get(item.title)
      return { title: item.title, text: doc?.cleanBody ?? doc?.section?.body ?? item.excerpt ?? '' }
    }), rawConfig, JSON.stringify([root, filters]))
    if (rerank.status !== 'disabled' && readMemory(root).revision !== lexical.revision) return latest()
    retrieval.rerank = {
      status: rerank.status,
      cached: rerank.cached === true,
      mode: rerank.mode ?? 'off',
      model: rerank.model ?? '',
      ...(rerank.error ? { error: rerank.error } : {}),
    }
    if (rerank.status === 'used' && rerank.results.length > 0) {
      const scoreByIndex = new Map(rerank.results.map((row) => [row.index, row.score]))
      ranked = ranked.map((item, index) => {
        const rerankScore = scoreByIndex.get(index)
        return rerankScore === undefined ? item : {
          ...item,
          score: Number((rerankScore * 100).toFixed(2)),
          reason: `${item.reason}；重排 ${rerankScore.toFixed(2)}`,
          rerankScore: Number(rerankScore.toFixed(4)),
        }
      }).sort((a, b) => {
        const ra = a.rerankScore
        const rb = b.rerankScore
        if (ra !== undefined && rb !== undefined) return rb - ra
        if (ra !== undefined) return -1
        if (rb !== undefined) return 1
        return b.score - a.score
      })
    }
  }

  const mode = semanticUsed ? 'hybrid' : (retrieval.rerank.status === 'used' ? 'lexical+rerank' : 'lexical')
  retrieval.mode = mode
  return {
    exists: lexical.exists,
    revision: lexical.revision,
    total: lexical.total,
    items: ranked.slice(0, limit),
    explanation: {
      ...lexical.explanation,
      returned: Math.min(limit, ranked.length),
      reason: lexical.explanation.reason === 'no_term_match' && ranked.length > 0
        ? (semanticUsed ? 'semantic_match' : 'matched')
        : lexical.explanation.reason,
      retrieval,
    },
  }
}

/**
 * 为当前条目找出少量相关条目（只做本地 BM25，不触发远程语义/重排调用）。
 * 返回结果排除自身与接手文档，供详情页“相关条目”使用。
 */
export function relatedEntries(memory, title, limit = 3) {
  const wantedTitle = String(title ?? '').trim()
  const size = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 8) : 3
  if (wantedTitle === '' || !memory || !Array.isArray(memory.sections)) return []
  const target = memory.sections.find((section) => section.title === wantedTitle)
  if (!target || isHandoffTitle(target.title)) return []
  const boundary = parseBoundaryMeta(target.body)
  const cleanContent = boundary.content.replace(/\s+/g, ' ').trim()
  // 长条目的关键信息常在末尾，例如部署命令、回滚条件和最终结论。
  // 只取开头会让相关条目退化成按标题猜测，头尾联合能保留两端的主题信号，
  // 同时限制查询长度，避免一篇长文把 BM25 查询词稀释掉。
  const contentSeed = cleanContent.length <= 520
    ? cleanContent
    : `${cleanContent.slice(0, 180)} … ${cleanContent.slice(-340)}`
  const seed = `${target.title}\n${contentSeed}`
  if (seed.trim() === '') return []
  const result = searchSnapshot(memory, seed, Math.max(size * 3, 6), { kind: '', appliesTo: '' }, false)
  return result.items
    .filter((item) => item.title !== wantedTitle && !isHandoffTitle(item.title))
    .slice(0, size)
    .map((item) => ({
      title: item.title,
      excerpt: item.excerpt,
      score: item.score,
      reason: item.reason,
      matchedTerms: (item.matchedTerms ?? []).slice(0, 6),
      kind: item.kind,
      appliesTo: item.appliesTo,
      file: item.file,
      lines: item.lines,
      reviewAt: item.reviewAt,
      reviewDue: item.reviewDue,
      supersededBy: item.supersededBy,
    }))
}

/** 显式丢弃快照并重建派生索引（来源仍是 Markdown，可随时重建）。 */
export function rebuildIndex(root) {
  clearMemoryCache()
  clearSemanticCache()
  const memory = readMemory(root)
  resultCache.delete(memory)
  const index = buildIndex(memory)
  return { revision: memory.revision, sections: memory.sections.length, terms: index.bm25.stats.df.size }
}
