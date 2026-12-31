// 可选语义检索层：本机 Ollama / OpenAI 兼容 embedding，以及可选云端或本地重排接口。
// 全部按需调用，不后台轮询；不配置或调用失败时由调用方退回 BM25 词面检索。
// 嵌入结果只存在进程内按文本、项目、条件与模型隔离的缓存里，不落盘、不是事实源。

import { createHash } from 'node:crypto'
import { readMemory } from './store.js'
import { riskyContext } from './context-safety.js'
import { parseBoundaryMeta } from './boundaries.js'
import { isOfficialDashScopeUrl, normalizeEmbeddingMode } from './config.js'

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
const requestCache = new Map()
const digest = value => createHash('sha256').update(value).digest('hex')

// Only digests and the resulting numeric vectors / ranks survive the request.
// Concurrent cold reads share work. Failed requests are never cached.
async function sharedRequest(parts, load, ttl = 120000) {
  const key = digest(JSON.stringify(parts))
  const previous = requestCache.get(key)
  const now = Date.now()
  if (previous && (previous.pending || now >= previous.at && now - previous.at < ttl)) {
    return { value: await previous.promise, reused: true, key }
  }
  const entry = { pending: true, promise: Promise.resolve().then(load) }
  requestCache.set(key, entry)
  boundCache(requestCache, 64)
  try {
    const value = await entry.promise
    entry.pending = false
    entry.at = Date.now()
    if (!ttl && requestCache.get(key) === entry) requestCache.delete(key)
    return { value, reused: false, key }
  } catch (error) {
    if (requestCache.get(key) === entry) requestCache.delete(key)
    throw error
  }
}


function textOf(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function baseUrlOf(value, fallback = '') {
  const raw = (textOf(value) || fallback).replace(/\/+$/, '')
  if (raw === '') return ''
  try {
    const parsed = new URL(raw)
    // 只允许 http/https，且不接受 URL 里内嵌的用户名密码；不合法时退回默认地址。
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username !== '' || parsed.password !== '') {
      return fallback.replace(/\/+$/, '')
    }
    return raw
  } catch {
    return fallback.replace(/\/+$/, '')
  }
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
  const provider = normalizeEmbeddingMode(config?.embeddingMode)
  const rerankMode = ['off', 'openai', 'dashscope'].includes(config?.rerankMode) ? config.rerankMode : 'off'
  const ollamaUrl = baseUrlOf(config?.ollamaUrl, 'http://127.0.0.1:11434')
  const embeddingBaseUrl = baseUrlOf(config?.embeddingBaseUrl)
  const rerankBaseUrl = baseUrlOf(config?.rerankBaseUrl)
  const embeddingApiKey = textOf(config?.embeddingApiKey, 500)
    || envKey('META_MEMORY_EMBED_KEY')
    || (isOfficialDashScopeUrl(embeddingBaseUrl) ? envKey('DASHSCOPE_API_KEY') : '')
  const rerankOfficialBase = rerankMode === 'dashscope' ? (rerankBaseUrl === '' || isOfficialDashScopeUrl(rerankBaseUrl)) : false
  const rerankApiKey = textOf(config?.rerankApiKey, 500)
    || envKey('META_MEMORY_RERANK_KEY')
    || ((rerankOfficialBase || isOfficialDashScopeUrl(rerankBaseUrl)) ? envKey('DASHSCOPE_API_KEY') : '')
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
      detail = detail.replace(/\s+/g, ' ').replace(/(\b(?:token|api[_-]?key|secret|password|authorization)\b\s*[:=]\s*)[^\s,;]+/gi, '$1…').replace(/(?:[A-Za-z]:\\|\/)[^\s"'`]+/g, '…').trim()
      throw new Error(`HTTP ${response.status}${detail !== '' ? `：${detail}` : ''}`)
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

function modelsUrlOf(base) {
  const clean = String(base ?? '').replace(/\/+$/, '')
  if (clean.endsWith('/v1')) return `${clean}/models`
  if (/\/v1\/[^/]+(?:\/[^/]+)?$/.test(clean)) return clean.replace(/\/v1\/.*$/, '/v1/models')
  return `${clean}/v1/models`
}

function modelNamesOf(data) {
  const rows = Array.isArray(data?.models) ? data.models : (Array.isArray(data?.data) ? data.data : [])
  return [...new Set(rows.map((item) => {
    if (typeof item === 'string') return item.trim()
    if (typeof item?.id === 'string') return item.id.trim()
    if (typeof item?.name === 'string') return item.name.trim()
    if (typeof item?.model === 'string') return item.model.trim()
    return ''
  }).filter(Boolean))]
}

function authHeaders(apiKey) {
  return apiKey === '' ? {} : { authorization: `Bearer ${apiKey}` }
}

/** 探测本机部署服务：兼容 Ollama /api/tags，也兼容 OpenAI 风格 /v1/models（LM Studio、vLLM、llama.cpp、Xinference 等）。 */
async function fetchLocalModelInfo(base, timeoutMs = PROBE_TIMEOUT_MS) {
  const clean = baseUrlOf(base)
  if (clean === '') throw new Error('未配置本机服务地址')
  const looksOpenAi = /\/v1(?:\/|$)/.test(clean)
  const tryOllama = async () => {
    if (looksOpenAi) throw new Error('地址指向 OpenAI 兼容接口')
    const data = await requestJson(`${clean}/api/tags`, { method: 'GET' }, timeoutMs)
    const models = modelNamesOf(data)
    if (models.length === 0) throw new Error('Ollama 没有已安装的模型')
    return models
  }
  const tryOpenAi = async () => {
    const data = await requestJson(modelsUrlOf(clean), { method: 'GET' }, timeoutMs)
    const models = modelNamesOf(data)
    if (models.length === 0) throw new Error('兼容接口没有返回模型列表')
    return models
  }
  if (looksOpenAi) {
    try {
      return { api: 'openai', models: await tryOpenAi() }
    } catch (error) {
      throw new Error(`OpenAI 兼容本机服务不可用：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  let ollamaError = ''
  try {
    return { api: 'ollama', models: await tryOllama() }
  } catch (error) {
    ollamaError = error instanceof Error ? error.message : String(error)
  }
  try {
    return { api: 'openai', models: await tryOpenAi() }
  } catch (error) {
    const openaiError = error instanceof Error ? error.message : String(error)
    throw new Error(`本机服务未响应（Ollama: ${ollamaError}；OpenAI 兼容: ${openaiError}）`)
  }
}

function probeLocal(cfg) {
  const key = cfg.ollamaUrl
  const now = Date.now()
  const cached = probeCache.get(key)
  if (cached !== undefined && now - cached.at < PROBE_TTL_MS) {
    if (cached.error !== '') throw new Error(cached.error)
    return cached.info
  }
  return (async () => {
    try {
      const info = await fetchLocalModelInfo(cfg.ollamaUrl, PROBE_TIMEOUT_MS)
      probeCache.delete(key)
      probeCache.set(key, { at: now, info, error: '' })
      boundCache(probeCache, PROBE_CACHE_LIMIT)
      return info
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      probeCache.delete(key)
      probeCache.set(key, { at: now, info: null, error: message })
      boundCache(probeCache, PROBE_CACHE_LIMIT)
      throw new Error(message)
    }
  })()
}

function pickLocalModel(cfg, info) {
  const models = info.models
  if (cfg.embeddingModel !== '') {
    if (info.api === 'ollama' && !models.includes(cfg.embeddingModel)) throw new Error(`本机 Ollama 未安装模型 ${cfg.embeddingModel}`)
    return cfg.embeddingModel
  }
  const picked = models.find((name) => EMBED_MODEL_HINT.test(name)) ?? (info.api === 'openai' ? models[0] : '')
  if (picked === undefined || picked === '') throw new Error(info.api === 'ollama' ? '本机 Ollama 没有可用的嵌入模型' : '本机服务没有可用模型')
  return picked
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
  // 明确填了模型且地址不像 /v1：直接按 Ollama 调用，省一次 /api/tags 探测；若服务实际是 OpenAI 兼容则自动回退。
  if (cfg.embeddingModel !== '' && !/\/v1(?:\/|$)/.test(cfg.ollamaUrl)) {
    const model = cfg.embeddingModel
    return {
      provider: 'ollama',
      model,
      embed: async (texts) => {
        try {
          return await embedOllama(cfg, model, texts)
        } catch {
          return embedOpenAI({ ...cfg, embeddingBaseUrl: cfg.ollamaUrl, embeddingModel: model }, texts)
        }
      },
    }
  }
  // 地址直接给了 /v1：按 OpenAI 兼容本机服务处理（LM Studio、vLLM、llama.cpp、Xinference 等）。
  if (/\/v1(?:\/|$)/.test(cfg.ollamaUrl) && cfg.embeddingModel !== '') {
    const model = cfg.embeddingModel
    return { provider: 'openai', model, embed: (texts) => embedOpenAI({ ...cfg, embeddingBaseUrl: cfg.ollamaUrl, embeddingModel: model }, texts) }
  }
  const info = await probeLocal(cfg)
  const model = pickLocalModel(cfg, info)
  if (info.api === 'ollama') {
    return { provider: 'ollama', model, embed: (texts) => embedOllama(cfg, model, texts) }
  }
  const localOpenAi = { ...cfg, embeddingBaseUrl: cfg.ollamaUrl, embeddingModel: model }
  return { provider: 'openai', model, embed: (texts) => embedOpenAI(localOpenAi, texts) }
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
  return memory.sections.filter(section => !riskyContext(section.title) && !riskyContext(section.body)).map((section) => {
    const clean = parseBoundaryMeta(section.body).content.replace(/\s+/g, ' ').trim()
    return { title: section.title, text: `${section.title}\n${clean}`.slice(0, MAX_TEXT_CHARS) }
  })
}

/**
 * 计算语义候选：返回 { status, provider, model, candidates, cached, error? }。
 * 任何错误都返回 status:'fallback'，不会抛出到检索层。
 */
export async function semanticCandidates(root, query, rawConfig = {}, snapshot, scopeKey = '') {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.provider === 'off') return { status: 'disabled', provider: 'off', model: '', candidates: [] }
  const memory = snapshot ?? readMemory(root)
  if (!memory.exists || memory.sections.length === 0) {
    return { status: cfg.provider === 'local' ? 'unavailable' : 'fallback', provider: cfg.provider, model: '', candidates: [], error: memory.exists ? '没有可检索的条目' : '还没有记忆文件' }
  }
  if (riskyContext(String(query))) return { status: 'skipped_sensitive', provider: cfg.provider, model: '', candidates: [] }
  const docs = docTexts(memory)
  if (docs === null) return { status: 'fallback', provider: cfg.provider, model: '', candidates: [], error: `记忆超过 ${MAX_EMBED_SECTIONS} 条，跳过向量计算以控制内存占用` }
  if (!docs.length) return { status: 'skipped_sensitive', provider: cfg.provider, model: '', candidates: [] }
  let embedder
  try {
    embedder = await resolveEmbedder(cfg)
  } catch (error) {
    return { status: 'fallback', provider: cfg.provider, model: '', candidates: [], error: error instanceof Error ? error.message : String(error) }
  }
  const cacheKey = JSON.stringify([root, scopeKey, cfg.provider, embedder.provider, cfg.ollamaUrl, cfg.embeddingBaseUrl,
    embedder.model, digest(cfg.embeddingApiKey ?? '')])
  const previous = embedCache.get(cacheKey)
  try {
    // Retain vectors only for the current snapshot. Reuse unchanged input across revisions.
    const keys = docs.map((doc) => digest(doc.text))
    const missing = docs.filter((_, i) => !previous?.has(keys[i]))
    const batch = missing.length ? await sharedRequest(['docs', cacheKey, missing.map(doc => digest(doc.text))],
      () => embedAll(embedder.embed, missing.map(doc => doc.text)), 0) : { value: [], reused: false }
    const fresh = batch.value
    const input = String(query).slice(0, MAX_TEXT_CHARS)
    const cachedQuery = await sharedRequest(['query', cacheKey, input], () => embedAll(embedder.embed, [input]))
    const [queryVector] = cachedQuery.value
    let next = 0
    const vectors = new Map()
    const candidates = docs.map(({ title }, index) => {
      const key = keys[index]
      const vector = previous?.get(key) ?? Float32Array.from(fresh[next++])
      if (!vector.length || vector.length !== queryVector.length) {
        embedCache.delete(cacheKey)
        requestCache.delete(cachedQuery.key)
        throw new Error('向量维度不一致，已清除本组缓存')
      }
      vectors.set(key, vector)
      return { title, score: cosine(queryVector, vector) }
    })
      .filter((item) => item.score > 0.05)
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, 20)
    embedCache.delete(cacheKey)
    embedCache.set(cacheKey, vectors)
    boundCache(embedCache, EMBED_CACHE_LIMIT)
    return { status: 'used', provider: embedder.provider, model: embedder.model, candidates,
      cached: missing.length === 0 || batch.reused, queryCached: cachedQuery.reused,
      reused: docs.length - (batch.reused ? 0 : missing.length), embedded: batch.reused ? 0 : missing.length }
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
export async function rerankOrder(query, documents, rawConfig = {}, scope = '') {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.rerankMode === 'off') return { status: 'disabled', mode: 'off', results: [] }
  try {
    const safe = documents.map((doc, index) => ({ ...doc, index }))
      .filter(doc => !riskyContext(String(doc.title)) && !riskyContext(String(doc.text)))
    if (!safe.length || riskyContext(String(query))) return { status: 'skipped_sensitive', mode: cfg.rerankMode, results: [] }
    const request = await sharedRequest(['rank', scope, cfg.rerankMode, cfg.rerankBaseUrl, cfg.rerankModel,
      cfg.rerankApiKey, query, safe.map(doc => [doc.title, doc.text])], () => rerankRemote(cfg, String(query), safe))
    const results = request.value.results.map(row => ({ ...row, index: safe[row.index].index }))
    return { status: 'used', results, cached: request.reused, mode: cfg.rerankMode, model: cfg.rerankModel }
  } catch (error) {
    return { status: 'fallback', mode: cfg.rerankMode, model: cfg.rerankModel, error: error instanceof Error ? error.message : String(error), results: [] }
  }
}

function knownEmbeddingModels(base) {
  return isOfficialDashScopeUrl(base) ? ['text-embedding-v4', 'text-embedding-v3', 'text-embedding-v2'] : []
}

function rankEmbeddingModels(models) {
  return [...models].sort((a, b) => Number(EMBED_MODEL_HINT.test(b)) - Number(EMBED_MODEL_HINT.test(a)) || a.localeCompare(b))
}

/** 一键准备本机小模型：先查 Ollama 是否已有目标模型，没有则通过 /api/pull 让本机 Ollama 拉取。 */
export async function ensureOllamaModel(rawConfig = {}, modelInput = 'qwen3-embedding:0.6b') {
  const cfg = semanticConfigOf({ ...rawConfig, embeddingMode: 'local' })
  const model = textOf(modelInput, 120) || 'qwen3-embedding:0.6b'
  const base = baseUrlOf(cfg.ollamaUrl, 'http://127.0.0.1:11434')
  if (!/^https?:\/\//i.test(base)) {
    return { ok: false, target: 'embedding', code: 'BAD_REQUEST', message: '本机地址必须以 http:// 或 https:// 开头。' }
  }
  try {
    let models = []
    try {
      const tags = await requestJson(`${base}/api/tags`, { method: 'GET' }, 5000)
      models = modelNamesOf(tags).map((name) => name.replace(/:latest$/, ''))
    } catch (error) {
      return {
        ok: false, target: 'embedding', code: 'LOCAL_UNAVAILABLE',
        message: `连不上本机 Ollama（${error instanceof Error ? error.message : String(error)}）。请确认已安装并启动 Ollama，或改填其他本机服务地址。`,
      }
    }
    const present = models.some((name) => name === model || name === model.replace(/:latest$/, ''))
    if (present) {
      return { ok: true, target: 'embedding', deployed: true, already: true, model, message: `本机已有 ${model}，可以直接使用。` }
    }
    await requestJson(`${base}/api/pull`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: model, model, stream: false }),
    }, 480000)
    const after = await requestJson(`${base}/api/tags`, { method: 'GET' }, 5000).catch(() => null)
    const nextModels = after === null ? [] : modelNamesOf(after).map((name) => name.replace(/:latest$/, ''))
    return {
      ok: true, target: 'embedding', deployed: true, already: false, model,
      models: nextModels.length > 0 ? nextModels : [model],
      message: `已在本机拉取 ${model}，并切到本机部署。`,
    }
  } catch (error) {
    return {
      ok: false, target: 'embedding', code: 'INSTALL_FAILED',
      message: `拉取本机模型失败：${error instanceof Error ? error.message : String(error)}。可手动运行 ollama pull ${model}。`,
    }
  }
}

/** 获取语义召回可用模型：本机自动识别 Ollama / OpenAI 兼容服务；云端按 /models 列表查询，百炼接口失败时给出官方常用模型。 */
export async function listEmbeddingModels(rawConfig = {}) {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.provider === 'off') {
    return { ok: false, target: 'embedding', code: 'EMBEDDING_OFF', message: '语义召回已关闭，先选择本机部署或兼容 API。' }
  }
  if (cfg.provider === 'openai') {
    if (cfg.embeddingBaseUrl === '') {
      return { ok: false, target: 'embedding', code: 'BAD_REQUEST', message: '先填写 Embedding 接口地址，再获取可用模型。' }
    }
    const fallback = knownEmbeddingModels(cfg.embeddingBaseUrl)
    try {
      const data = await requestJson(modelsUrlOf(cfg.embeddingBaseUrl), {
        method: 'GET',
        headers: authHeaders(cfg.embeddingApiKey),
      }, 5000)
      const models = rankEmbeddingModels(modelNamesOf(data)).slice(0, 200)
      if (models.length === 0) throw new Error('接口返回了空模型列表')
      return { ok: true, target: 'embedding', api: 'openai', source: 'remote', models, message: `已获取 ${models.length} 个模型，可在下方下拉框选择。` }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (fallback.length > 0) {
        return { ok: true, target: 'embedding', api: 'openai', source: 'preset', models: fallback, message: `接口未返回模型列表（${message}），已列出百炼官方常用模型。` }
      }
      return { ok: false, target: 'embedding', code: 'FETCH_FAILED', message: `获取模型失败：${message}。可检查地址与 Key，或手动填写模型名。` }
    }
  }
  try {
    const info = await fetchLocalModelInfo(cfg.ollamaUrl, 4500)
    const models = rankEmbeddingModels(info.models).slice(0, 200)
    const label = info.api === 'ollama' ? 'Ollama' : 'OpenAI 兼容本机服务'
    return { ok: true, target: 'embedding', api: info.api, source: 'remote', models, message: `已连接${label}，发现 ${models.length} 个模型。` }
  } catch (error) {
    return {
      ok: false,
      target: 'embedding',
      code: 'FETCH_FAILED',
      message: `获取本机模型失败：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

/** 获取重排可用模型：千问云端优先查模型列表并回退常用模型；兼容 /rerank 服务尝试其 /models 接口。 */
export async function listRerankModels(rawConfig = {}) {
  const cfg = semanticConfigOf(rawConfig)
  if (cfg.rerankMode === 'off') {
    return { ok: false, target: 'rerank', code: 'RERANK_OFF', message: '重排已关闭，先选择兼容 /rerank 或云端千问。' }
  }
  if (cfg.rerankMode === 'dashscope') {
    const known = ['qwen3-rerank']
    let origin = 'https://dashscope.aliyuncs.com'
    try {
      const parsed = new URL(cfg.rerankBaseUrl || origin)
      origin = `${parsed.protocol}//${parsed.host}`
    } catch { /* 地址不合法时仍尝试官方域名 */ }
    try {
      const data = await requestJson(`${origin}/api/v1/models?page_size=100`, {
        method: 'GET',
        headers: authHeaders(cfg.rerankApiKey),
      }, 5000)
      const rows = Array.isArray(data?.output?.models) ? data.output.models : (Array.isArray(data?.data) ? data.data : [])
      const models = [...new Set(rows.map((item) => (typeof item === 'string' ? item : (item?.model || item?.id || ''))).filter(Boolean))]
        .filter((name) => /rerank/i.test(name))
      if (models.length > 0) {
        return { ok: true, target: 'rerank', api: 'dashscope', source: 'remote', models: models.slice(0, 50), message: `已获取 ${models.length} 个重排模型。` }
      }
    } catch { /* 模型列表接口失败时给官方常用模型 */ }
    return { ok: true, target: 'rerank', api: 'dashscope', source: 'preset', models: known, message: '远端列表未返回重排模型，已列出官方常用模型 qwen3-rerank。' }
  }
  if (cfg.rerankBaseUrl === '') {
    return { ok: false, target: 'rerank', code: 'BAD_REQUEST', message: '先填写重排接口地址，再获取可用模型。' }
  }
  try {
    const data = await requestJson(modelsUrlOf(cfg.rerankBaseUrl), {
      method: 'GET',
      headers: authHeaders(cfg.rerankApiKey),
    }, 5000)
    const models = modelNamesOf(data).slice(0, 200)
    if (models.length === 0) throw new Error('服务返回了空模型列表')
    return { ok: true, target: 'rerank', api: 'openai', source: 'remote', models, message: `发现 ${models.length} 个模型，可在下方下拉框选择。` }
  } catch (error) {
    return {
      ok: false,
      target: 'rerank',
      code: 'FETCH_FAILED',
      message: `该服务没有可用的模型列表（${error instanceof Error ? error.message : String(error)}），请手动填写重排模型名，例如 Qwen3-Reranker-0.6B。`,
    }
  }
}

/** 清空进程内语义缓存（测试或手动重建索引用）。 */
export function clearSemanticCache() {
  embedCache.clear()
  probeCache.clear()
  requestCache.clear()
}