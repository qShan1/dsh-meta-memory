// 可选语义检索层：本机 Ollama / OpenAI 兼容 embedding，以及可选云端或本地重排接口。
// 全部按需调用，不后台轮询；不配置或调用失败时由调用方退回 BM25 词面检索。
// 嵌入结果只存在进程内按记忆版本 + 模型版本失效的缓存里，不落盘、不是事实源。

import { readMemory } from './store.js'
import { parseBoundaryMeta } from './boundaries.js'

const PROBE_TTL_MS = 60_000
const EMBED_CACHE_LIMIT = 4
const PROBE_CACHE_LIMIT = 16
const MAX_TEXT_CHARS = 1800
const MAX_EMBED_SECTIONS = 400
const MAX_BATCH = 16
const REQUEST_TIMEOUT_MS = 3000
const PROBE_TIMEOUT_MS = 600
const EMBED_MODEL_HINT = /(embed|embedding|bge|m3|gte|nomic|e5|qwen.*embed)/i

const embedCache = new Map()
const probeCache = new Map()

function textOf(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function baseUrlOf(value, fallback = '') {
  const raw = textOf(value) || fallback
  return raw.replace(/\/+$/, '')
}

function intOf(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback
}

function envKey(...names) {
  for (const name of names) {
    const value = typeof process !== 'undefined' ? process.env?.[name] : undefined
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

/** 从全局配置读出语义检索参数；只读，不修改配置。 */
export function semanticConfigOf(config = {}) {
  const provider = ['auto', 'ollama', 'openai', 'off'].includes(config?.embeddingMode) ? config.embeddingMode : 'auto'
  const rerankMode = ['off', 'openai', 'dashscope'].includes(config?.rerankMode) ? config.rerankMode : 'off'
  const ollamaUrl = baseUrlOf(config?.ollamaUrl, 'http://127.0.0.1:11434')
  const embeddingBaseUrl = baseUrlOf(config?.embeddingBaseUrl)
  const rerankBaseUrl = baseUrlOf(config?.rerankBaseUrl)
  const embeddingApiKey = textOf(config?.embeddingApiKey, 500)
    || envKey('META_MEMORY_EMBED_KEY')
    || (/aliyuncs\.com/i.test(embeddingBaseUrl) ? envKey('DASHSCOPE_API_KEY') : '')
  const rerankApiKey = textOf(config?.rerankApiKey, 500)
    || envKey('META_MEMORY_RERANK_KEY')
    || (rerankMode === 'dashscope' || /aliyuncs\.com/i.test(rerankBaseUrl) ? envKey('DASHSCOPE_API_KEY') : '')
  return {
    provider,
    ollamaUrl,
    embeddingBaseUrl,
    embeddingModel: textOf(config?.embeddingModel, 160),
    embeddingApiKey,
    rerankMode,
    rerankBaseUrl,
    rerankModel: textOf(config?.rerankModel, 160),
    rerankApiKey,
    rerankTopN: intOf(config?.rerankTopN, 10, 3, 20),
  }
}

function endpointOf(base, suffix) {
  const clean = base.replace(/\/+$/, '')
  if (clean.endsWith('/v1')) return `${clean}${suffix}`
  if (suffix.startsWith('/rerank') || suffix.startsWith('/embeddings')) {
    return `${clean}/v1${suffix}`
  }
  return `${clean}${suffix}`
}

async function requestJson(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
  if (typeof fetch !== 'function') throw new Error('当前运行环境不支持 fetch')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
  try {
    const response = await fetch(url, { ...options, signal: controller.signal })
    if (!response.ok) {
      let detail = ''
      try { detail = (await response.text()).slice(0, 160) } catch { /* 忽略响应体读取失败 */ }
      throw new Error(`HTTP ${response.status}${detail !== '' ? `：${detail.replace(/\s+/g, ' ').trim()}` : ''}`)
    }
    return await response.json()
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('请求超时')
    throw error instanceof Error ? error : new Error(String(error))
  } finally {
    clearTimeout(timer)
  }
}

function boundCache(cache, limit) {
  while (cache.size > limit) cache.delete(cache.keys().next().value)
}

function probeOllama(cfg) {
  const key = cfg.ollamaUrl
  const now = Date.now()
  const cached = probeCache.get(key)
  if (cached !== undefined && now - cached.at < PROBE_TTL_MS) {
    if (cached.error !== '') throw new Error(cached.error)
    return cached.model
  }
  return (async () => {
    try {
      const data = await requestJson(`${cfg.ollamaUrl}/api/tags`, { method: 'GET' }, PROBE_TIMEOUT_MS)
      const names = (Array.isArray(data?.models) ? data.models : [])
        .map((item) => (typeof item?.name === 'string' ? item.name : (typeof item?.model === 'string' ? item.model : '')))
        .filter(Boolean)
      if (names.length === 0) throw new Error('本机 Ollama 没有已安装的模型')
      const picked = cfg.embeddingModel !== ''
        ? (names.includes(cfg.embeddingModel) ? cfg.embeddingModel : '')
        : (names.find((name) => EMBED_MODEL_HINT.test(name)) ?? '')
      if (picked === '') throw new Error(cfg.embeddingModel !== '' ? `本机 Ollama 未安装模型 ${cfg.embeddingModel}` : '本机 Ollama 没有可用的嵌入模型')
      probeCache.delete(key)
      probeCache.set(key, { at: now, model: picked, error: '' })
      boundCache(probeCache, PROBE_CACHE_LIMIT)
      return picked
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      probeCache.delete(key)
      probeCache.set(key, { at: now, model: '', error: message })
      boundCache(probeCache, PROBE_CACHE_LIMIT)
      throw new Error(message)
    }
  })()
}

async function embedOllama(cfg, model, texts) {
  const data = await requestJson(`${cfg.ollamaUrl}/api/embed`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, input: texts }),
  })
  if (!Array.isArray(data?.embeddings) || data.embeddings.length !== texts.length) throw new Error('Ollama 返回的向量数量不匹配')
  return data.embeddings
}

async function embedOpenAI(cfg, texts) {
  if (cfg.embeddingBaseUrl === '') throw new Error('未配置 embeddingBaseUrl')
  if (cfg.embeddingModel === '') throw new Error('未配置 embeddingModel')
  const headers = { 'content-type': 'application/json' }
  if (cfg.embeddingApiKey !== '') headers.authorization = `Bearer ${cfg.embeddingApiKey}`
  const data = await requestJson(endpointOf(cfg.embeddingBaseUrl, '/embeddings'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: cfg.embeddingModel, input: texts }),
  })
  const rows = Array.isArray(data?.data) ? data.data.slice().sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0)) : []
  if (rows.length !== texts.length || rows.some((row) => !Array.isArray(row?.embedding))) throw new Error('embedding 接口返回格式不正确')
  return rows.map((row) => row.embedding)
}

/** 解析当前可用的嵌入来源；失败抛出可读错误，由检索层退回词面。 */
async function resolveEmbedder(cfg) {
  if (cfg.provider === 'off') return { provider: 'off', model: '', embed: async () => [] }
  if (cfg.provider === 'openai') {
    if (cfg.embeddingBaseUrl === '' || cfg.embeddingModel === '') throw new Error('未配置 embeddingBaseUrl 或 embeddingModel')
    return { provider: 'openai', model: cfg.embeddingModel, embed: (texts) => embedOpenAI(cfg, texts) }
  }
  if (cfg.provider === 'ollama') {
    const model = cfg.embeddingModel !== '' ? cfg.embeddingModel : await probeOllama({ ...cfg, embeddingModel: '' })
    return { provider: 'ollama', model, embed: (texts) => embedOllama(cfg, model, texts) }
  }
  const model = await probeOllama(cfg)
  return { provider: 'ollama', model, embed: (texts) => embedOllama(cfg, model, texts) }
}

async function embedAll(embed, texts) {
  const vectors = []
  for (let i = 0; i < texts.length; i += MAX_BATCH) {
    const batch = texts.slice(i, i + MAX_BATCH)
    const rows = await embed(batch)
    vectors.push(...rows)
  }
  return vectors
}

function cosine(a, b) {
  const okA = Array.isArray(a) || ArrayBuffer.isView(a)
  const okB = Array.isArray(b) || ArrayBuffer.isView(b)
  if (!okA || !okB || a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i]) || 0
    const y = Number(b[i]) || 0
    dot += x * y
    na += x * x
    nb += y * y
  }
  if (na === 0 || nb === 0) return 0
  return dot / Math.sqrt(na * nb)
}

function docTexts(memory) {
  if (memory.sections.length > MAX_EMBED_SECTIONS) return null
  return memory.sections.map((section) => {
    const clean = parseBoundaryMeta(section.body).content.replace(/\s+/g, ' ').trim()
    return { title: section.title, text: `${section.title}\n${clean}`.slice(0, MAX_TEXT_CHARS) }
  })
}

/**
 * 计算语义候选：返回 { status, provider, model, candidates, cached, error? }。
 * 任何错误都返回 status:'fallback'，不会抛出到检索层。
 */
export async function semanticCandidates(root, query, rawConfig = {}) {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.provider === 'off') return { status: 'disabled', provider: 'off', model: '', candidates: [] }
  const memory = readMemory(root)
  if (!memory.exists || memory.sections.length === 0) {
    return { status: cfg.provider === 'auto' ? 'unavailable' : 'fallback', provider: cfg.provider, model: '', candidates: [], error: memory.exists ? '没有可检索的条目' : '还没有记忆文件' }
  }
  let embedder
  try {
    embedder = await resolveEmbedder(cfg)
  } catch (error) {
    return { status: 'fallback', provider: cfg.provider, model: '', candidates: [], error: error instanceof Error ? error.message : String(error) }
  }
  const cacheKey = `${root}\u0000${memory.revision}\u0000${embedder.provider}\u0000${cfg.ollamaUrl}\u0000${cfg.embeddingBaseUrl}\u0000${embedder.model}`
  let cached = embedCache.get(cacheKey)
  let cacheHit = false
  try {
    const docs = docTexts(memory)
    if (docs === null) {
      return { status: 'fallback', provider: embedder.provider, model: embedder.model, candidates: [], error: `记忆超过 ${MAX_EMBED_SECTIONS} 条，跳过向量计算以控制内存占用` }
    }
    if (cached === undefined || cached.titles.length !== docs.length || cached.titles.some((title, index) => title !== docs[index].title)) {
      const vectors = await embedAll(embedder.embed, docs.map((doc) => doc.text))
      cached = { titles: docs.map((doc) => doc.title), vectors: vectors.map((row) => Float32Array.from(row)), at: Date.now() }
      embedCache.delete(cacheKey)
      embedCache.set(cacheKey, cached)
      boundCache(embedCache, EMBED_CACHE_LIMIT)
    } else {
      cacheHit = true
      embedCache.delete(cacheKey)
      embedCache.set(cacheKey, cached)
    }
    const [queryVector] = await embedAll(embedder.embed, [String(query).slice(0, MAX_TEXT_CHARS)])
    const candidates = cached.titles.map((title, index) => ({ title, score: cosine(queryVector, cached.vectors[index]) }))
      .filter((item) => item.score > 0.05)
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, 20)
    return { status: 'used', provider: embedder.provider, model: embedder.model, candidates, cached: cacheHit }
  } catch (error) {
    return { status: 'fallback', provider: embedder.provider, model: embedder.model, candidates: [], error: error instanceof Error ? error.message : String(error) }
  }
}

function rerankEndpoint(mode, base) {
  if (mode === 'dashscope') {
    if (base === '') return 'https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank'
    return base.includes('/services/rerank') ? base : `${base.replace(/\/+$/, '')}/api/v1/services/rerank/text-rerank/text-rerank`
  }
  return base.includes('/rerank') ? base : endpointOf(base, '/rerank')
}

async function rerankRemote(cfg, query, documents) {
  if (cfg.rerankMode === 'off') return { status: 'disabled', results: [] }
  if (cfg.rerankMode === 'openai' && (cfg.rerankBaseUrl === '' || cfg.rerankModel === '')) throw new Error('未配置 rerankBaseUrl 或 rerankModel')
  if (cfg.rerankMode === 'dashscope' && cfg.rerankModel === '') throw new Error('未配置 rerankModel')
  const model = cfg.rerankModel || (cfg.rerankMode === 'dashscope' ? 'qwen3-rerank' : '')
  const headers = { 'content-type': 'application/json' }
  if (cfg.rerankApiKey !== '') headers.authorization = `Bearer ${cfg.rerankApiKey}`
  const texts = documents.map((doc) => `${doc.title}\n${doc.text}`.slice(0, 1500))
  let data
  if (cfg.rerankMode === 'dashscope') {
    data = await requestJson(rerankEndpoint('dashscope', cfg.rerankBaseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, input: { query: { text: query }, documents: texts.map((text) => ({ text })) }, parameters: { top_n: texts.length, return_documents: false } }),
    }, 5000)
  } else {
    data = await requestJson(rerankEndpoint('openai', cfg.rerankBaseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, query, documents: texts, top_n: texts.length }),
    }, 5000)
  }
  const rows = Array.isArray(data?.results) ? data.results
    : (Array.isArray(data?.output?.results) ? data.output.results : [])
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('重排接口返回格式不正确')
  const results = rows.map((row) => ({ index: Number(row?.index), score: Number(row?.relevance_score ?? row?.score ?? 0) }))
    .filter((row) => Number.isInteger(row.index) && row.index >= 0 && row.index < documents.length && Number.isFinite(row.score))
  if (results.length === 0) throw new Error('重排接口没有有效结果')
  return { status: 'used', results }
}

/** 对候选做可选重排；失败或未配置时返回 status:'fallback'，由调用方保持 RRF 顺序。 */
export async function rerankOrder(query, documents, rawConfig = {}) {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.rerankMode === 'off') return { status: 'disabled', mode: 'off', results: [] }
  try {
    const result = await rerankRemote(cfg, String(query), documents)
    return { ...result, mode: cfg.rerankMode, model: cfg.rerankModel }
  } catch (error) {
    return { status: 'fallback', mode: cfg.rerankMode, model: cfg.rerankModel, error: error instanceof Error ? error.message : String(error), results: [] }
  }
}

/** 清空进程内语义缓存（测试或手动重建索引用）。 */
export function clearSemanticCache() {
  embedCache.clear()
  probeCache.clear()
}