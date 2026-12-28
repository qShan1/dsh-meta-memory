// 记忆关系图：只输出“有依据”的关系（显式替代 + 词面相关的少量边），不落盘。
// 节点来自当前 PROJECT_MEMORY / 分片章节；边在服务端一次算好，前端只负责画。

import { isHandoffTitle } from './store.js'
import { parseBoundaryMeta, isReviewDue } from './boundaries.js'
import { termsOf } from './search.js'

const STOP_TERMS = new Set([
  '项目', '记忆', '条目', '说明', '内容', '以下', '需要', '可以', '以及', '或者', '如果', '没有',
  '一个', '这个', '那个', '当前', '文件', '使用', '记录', '相关', '进行', '通过', '不能', '不要',
  '已经', '还是', '因为', '所以', '然后', '同时', '我们', '你们', '他们', '自己', '这里', '里面',
  '时候', '问题', '方式', '方法', '情况', '结果', '部分', '全部', '主要', '直接', '具体', '比如',
  '例如', '包括', '关于', '对于', '还有', '只是', '不是', '就是', '可能', '应该', '必须', '正在',
  '所有', '什么', '怎么', '如何', '这些', '那些', '它们', '它', '的', '了', '和', '与', '或', '在',
  '是', '为', '把', '被', '让', '给', '对', '从', '到', '中', '上', '下', '里', '后', '前', '时',
])

function sectionTerms(section, boundary) {
  const titleTerms = new Set(termsOf(section.title))
  const terms = new Set()
  const text = `${section.title}\n${boundary.content}`
  for (const term of termsOf(text)) {
    if (term.length < 2 || /^\d+$/.test(term) || STOP_TERMS.has(term)) continue
    terms.add(term)
  }
  // 标题词更有辨识度：单独记一份，打分时加权。
  const weighted = new Map()
  for (const term of terms) weighted.set(term, titleTerms.has(term) ? 2.2 : 1)
  return weighted
}

/**
 * 构建记忆关系图。
 * @param {object} memory readMemory() 的返回值
 * @param {{ maxNodes?: number, perNode?: number, minSimilarity?: number, maxEdges?: number }} [options]
 */
export function buildMemoryGraph(memory, options = {}) {
  const maxNodes = Number.isInteger(options.maxNodes) && options.maxNodes > 0 ? Math.min(options.maxNodes, 200) : 80
  const perNode = Number.isInteger(options.perNode) && options.perNode > 0 ? Math.min(options.perNode, 4) : 2
  const minSimilarity = Number.isFinite(options.minSimilarity) ? Math.max(0.05, Math.min(0.9, options.minSimilarity)) : 0.16
  const maxEdges = Number.isInteger(options.maxEdges) && options.maxEdges > 0 ? Math.min(options.maxEdges, 320) : 160
  const sections = Array.isArray(memory?.sections) ? memory.sections : []
  const candidates = sections.filter((section) => section && typeof section.title === 'string' && !isHandoffTitle(section.title))
  const truncated = candidates.length > maxNodes
  const picked = candidates.slice(0, maxNodes)
  const byTitle = new Map(picked.map((section) => [section.title, section]))

  const docs = picked.map((section) => {
    const boundary = parseBoundaryMeta(section.body)
    const weights = sectionTerms(section, boundary)
    let sumSquares = 0
    for (const weight of weights.values()) sumSquares += weight * weight
    return {
      section,
      boundary,
      weights,
      norm: Math.sqrt(sumSquares) || 1,
    }
  })

  const df = new Map()
  for (const doc of docs) {
    for (const term of doc.weights.keys()) df.set(term, (df.get(term) ?? 0) + 1)
  }
  const idf = new Map()
  const docCount = Math.max(1, docs.length)
  for (const [term, count] of df) idf.set(term, Math.log(1 + docCount / (count + 0.5)))

  const nodes = docs.map((doc) => {
    const section = doc.section
    const boundary = doc.boundary
    return {
      id: section.title,
      title: section.title,
      kind: boundary.kind,
      status: boundary.status,
      supersededBy: boundary.supersededBy,
      reviewAt: boundary.reviewAt,
      reviewDue: isReviewDue(boundary.reviewAt),
      file: section.source ?? '',
      lines: section.lines ?? 0,
      chars: section.chars ?? 0,
      updatedAt: section.updatedAt ?? 0,
      degree: 0,
    }
  })

  const edges = []
  const seenPairs = new Map()
  const pairKey = (a, b) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`)
  const addEdge = (source, target, type, weight) => {
    if (source === target || !byTitle.has(source) || !byTitle.has(target)) return false
    const key = pairKey(source, target)
    const types = seenPairs.get(key) ?? new Set()
    if (types.has(type) || ((type === 'related' || type === 'reference') && (types.has('superseded') || types.has('reference')))) return false
    types.add(type)
    seenPairs.set(key, types)
    edges.push({
      id: `${type}:${key}`,
      source,
      target,
      type,
      label: type === 'superseded' ? '已替代' : (type === 'reference' ? '引用' : '相关'),
      weight: Number(weight.toFixed(3)),
    })
    return true
  }

  // 1) 显式替代关系优先，方向从旧条目指向新条目。
  for (const node of nodes) {
    let target = node.supersededBy
    if (!target || target === node.title) continue
    if (!byTitle.has(target)) {
      const exact = picked.find((section) => section.title.trim() === target.trim())
      const prefix = exact ?? picked.find((section) => section.title.startsWith(target) || target.startsWith(section.title))
      if (!prefix) continue
      target = prefix.title
    }
    addEdge(node.title, target, 'superseded', 1)
  }

  // 2) 双向引用：正文里的 [[标题]] 直接建立引用边；只连当前存在的条目。
  for (const doc of docs) {
    const content = doc.boundary.content
    const seenTargets = new Set()
    for (const match of content.matchAll(/\[\[([^[\]\r\n]+)\]\]/g)) {
      const raw = match[1].split('|')[0].trim()
      if (raw === '' || raw === doc.section.title || seenTargets.has(raw)) continue
      let target = raw
      if (!byTitle.has(target)) {
        const exact = picked.find((section) => section.title.trim() === target.trim())
        const prefix = exact ?? picked.find((section) => section.title.startsWith(target) || target.startsWith(section.title))
        if (!prefix) continue
        target = prefix.title
      }
      seenTargets.add(raw)
      if (edges.length >= maxEdges) break
      addEdge(doc.section.title, target, 'reference', 1)
    }
  }

  // 3) 语义相关边：词面加权余弦，超过阈值才连；每个节点最多 perNode 条。
  if (docs.length > 1) {
    const perNodeCount = new Map()
    const related = []
    for (let i = 0; i < docs.length; i += 1) {
      const a = docs[i]
      for (let j = i + 1; j < docs.length; j += 1) {
        const b = docs[j]
        let dot = 0
        const [small, large] = a.weights.size <= b.weights.size ? [a.weights, b.weights] : [b.weights, a.weights]
        for (const [term, weight] of small) {
          const other = large.get(term)
          if (other === undefined) continue
          const idfWeight = idf.get(term) ?? 1
          dot += weight * other * idfWeight * idfWeight
        }
        if (dot <= 0) continue
        const similarity = dot / (a.norm * b.norm)
        if (similarity < minSimilarity) continue
        related.push({ a: a.section.title, b: b.section.title, similarity, key: pairKey(a.section.title, b.section.title) })
      }
    }
    related.sort((x, y) => y.similarity - x.similarity)
    for (const item of related) {
      if (edges.length >= maxEdges) break
      const existing = seenPairs.get(item.key)
      // 同一对已有替代关系时不再重复画“相关”边。
      if (existing && (existing.has('related') || existing.has('superseded') || existing.has('reference'))) continue
      const countA = perNodeCount.get(item.a) ?? 0
      const countB = perNodeCount.get(item.b) ?? 0
      if (countA >= perNode || countB >= perNode) continue
      if (addEdge(item.a, item.b, 'related', item.similarity)) {
        perNodeCount.set(item.a, countA + 1)
        perNodeCount.set(item.b, countB + 1)
      }
    }
  }

  const degree = new Map()
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
  }
  for (const node of nodes) node.degree = degree.get(node.id) ?? 0

  return {
    ok: true,
    revision: memory?.revision ?? '',
    nodes,
    edges,
    stats: {
      total: candidates.length,
      nodes: nodes.length,
      edges: edges.length,
      superseded: edges.filter((edge) => edge.type === 'superseded').length,
      reference: edges.filter((edge) => edge.type === 'reference').length,
      related: edges.filter((edge) => edge.type === 'related').length,
      truncated,
    },
  }
}