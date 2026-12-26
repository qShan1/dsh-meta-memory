import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { saveMemory } from '../engine/store.js'
import { searchMemory } from '../engine/search.js'
import { searchMemoryHybrid } from '../engine/search.js'
import { semanticCandidates, rerankOrder, clearSemanticCache, semanticConfigOf, listEmbeddingModels, listRerankModels } from '../engine/semantic.js'
import { parseSettingsPatch, describeSettingsChanges } from '../engine/settings.js'

function makeMemory() {
  const root = mkdtempSync(join(tmpdir(), 'mm-semantic-'))
  mkdirSync(join(root, '.projectmemory'), { recursive: true })
  writeFileSync(join(root, 'PROJECT_MEMORY.md'), [
    '# 项目记忆',
    '',
    '## 接手',
    '',
    '- 目标　演示项目',
    '',
    '## 认证',
    '',
    'kind: fact',
    '',
    '认证超时，需要刷新令牌。',
    '',
    '## 界面配色',
    '',
    'kind: preference',
    '',
    '面板使用深色配色与柔和光晕。',
    '',
  ].join('\n'))
  return root
}

function vectorFor(text) {
  const value = String(text)
  if (/登录|卡住|进不去/.test(value)) return [1, 0.05, 0]
  if (/认证|超时|令牌/.test(value)) return [0.98, 0.12, 0.01]
  if (/界面|配色|光晕|面板/.test(value)) return [0.02, 0.99, 0]
  return [0.1, 0.1, 1]
}

async function startServer() {
  const counts = { inputs: [], rankInputs: [], embed: 0, tags: 0, rerank: 0, auth: '' }
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const url = req.url || ''
      const send = (payload, code = 200) => {
        res.writeHead(code, { 'content-type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (url === '/api/tags') {
        counts.tags += 1
        return send({ models: [{ name: 'bge-m3:latest' }, { name: 'qwen3:8b' }] })
      }
      if (url === '/api/embed') {
        counts.embed += 1
        const data = JSON.parse(body || '{}')
        const input = Array.isArray(data.input) ? data.input : [data.input]
        counts.inputs.push(input)
        return send({ embeddings: input.map(vectorFor) })
      }
      if (url === '/v1/embeddings') {
        counts.embed += 1
        counts.auth = String(req.headers.authorization || '')
        const data = JSON.parse(body || '{}')
        const input = Array.isArray(data.input) ? data.input : [data.input]
        return send({ data: input.map((text, index) => ({ index, embedding: vectorFor(text) })) })
      }
      if (url === '/v1/rerank') {
        counts.rerank += 1
        const data = JSON.parse(body || '{}')
        const docs = Array.isArray(data.documents) ? data.documents : []
        counts.rankInputs.push(docs)
        return send({
          results: docs.map((text, index) => ({ index, relevance_score: /界面|配色/.test(text) ? 0.95 : 0.2 }))
            .sort((a, b) => b.relevance_score - a.relevance_score),
        })
      }
      send({ error: 'not found' }, 404)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return { server, base: `http://127.0.0.1:${port}`, counts }
}

test('检索增强总开关独立：关闭时退回词面检索且保留语义来源配置', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const ragOff = { ragEnabled: false, embeddingMode: 'openai', embeddingBaseUrl: `${base}/v1`, embeddingModel: 'embed', rerankMode: 'off' }
    const result = await searchMemoryHybrid(root, '登录卡住', 5, ragOff)
    assert.equal(result.items.length, 0, '关闭总开关后不再走语义召回')
    assert.equal(counts.embed, 0, '关闭总开关时不应请求 embedding 接口')
    const patch = parseSettingsPatch({ ragEnabled: false })
    assert.equal(patch.error, undefined)
    assert.deepEqual(patch.patch, { ragEnabled: false })
    const enabled = await searchMemoryHybrid(root, '登录卡住', 5, { ...ragOff, ragEnabled: true })
    assert.equal(enabled.items[0].title, '认证', '重新开启总开关后语义召回恢复')
    assert.ok(counts.embed > 0)
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('BM25 词面检索搜不到同义改写，混合检索能召回', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const lexical = searchMemory(root, '登录卡住', 5)
    assert.equal(lexical.items.length, 0)
    const hybrid = await searchMemoryHybrid(root, '登录卡住', 5, { embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest' })
    assert.equal(hybrid.items[0].title, '认证')
    assert.equal(hybrid.items[0].retrieval, 'semantic')
    assert.match(hybrid.items[0].reason, /语义命中/)
    assert.equal(hybrid.explanation.retrieval.mode, 'hybrid')
    assert.equal(hybrid.explanation.retrieval.semantic.status, 'used')
    assert.equal(hybrid.explanation.retrieval.semantic.cached, false)
    assert.equal(counts.embed, 2)
    const second = await searchMemoryHybrid(root, '登录卡住', 5, { embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest' })
    assert.equal(second.explanation.retrieval.semantic.cached, true)
    assert.equal(second.explanation.retrieval.semantic.queryCached, true)
    assert.equal(counts.embed, 2)
    assert.equal(counts.tags, 0)
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('auto 模式自动探测 Ollama 并挑选嵌入模型', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base } = await startServer()
  try {
    const hybrid = await searchMemoryHybrid(root, '登录卡住', 5, { embeddingMode: 'auto', ollamaUrl: base, embeddingModel: '' })
    assert.equal(hybrid.items[0].title, '认证')
    assert.equal(hybrid.explanation.retrieval.semantic.provider, 'ollama')
    assert.equal(hybrid.explanation.retrieval.semantic.model, 'bge-m3:latest')
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('OpenAI 兼容 embedding 接口携带 Key 并支持搜索', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const hybrid = await searchMemoryHybrid(root, '登录卡住', 5, {
      embeddingMode: 'openai', embeddingBaseUrl: `${base}/v1`, embeddingModel: 'text-embedding-v4', embeddingApiKey: 'test-key',
    })
    assert.equal(hybrid.items[0].title, '认证')
    assert.equal(counts.auth, 'Bearer test-key')
    assert.equal(hybrid.explanation.retrieval.semantic.provider, 'openai')
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('embedding 服务不可用时自动退回 BM25', async () => {
  clearSemanticCache()
  const root = makeMemory()
  try {
    const hybrid = await searchMemoryHybrid(root, '认证超时', 5, { embeddingMode: 'ollama', ollamaUrl: 'http://127.0.0.1:1', embeddingModel: 'bge-m3' })
    assert.equal(hybrid.items[0].title, '认证')
    assert.equal(hybrid.explanation.retrieval.mode, 'lexical')
    assert.equal(hybrid.explanation.retrieval.semantic.status, 'fallback')
    assert.ok(hybrid.explanation.retrieval.semantic.error.length > 0)
  } finally {
    clearSemanticCache()
    rmSync(root, { recursive: true, force: true })
  }
})

test('标识符查询不走语义召回，保留精确约束', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const hybrid = await searchMemoryHybrid(root, 'foo_bar', 5, { embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest' })
    assert.equal(hybrid.explanation.retrieval.semantic.status, 'skipped_identifier')
    assert.equal(counts.embed, 0)
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('可选重排接口生效，失败时保持 RRF 顺序', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const config = {
      embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest',
      rerankMode: 'openai', rerankBaseUrl: `${base}/v1/rerank`, rerankModel: 'Qwen3-Reranker-0.6B', rerankTopN: 5,
    }
    const hybrid = await searchMemoryHybrid(root, '登录卡住', 5, config)
    assert.equal(hybrid.explanation.retrieval.rerank.status, 'used')
    assert.equal(hybrid.items[0].title, '界面配色')
    assert.equal(counts.rerank, 1)
    const fallback = await searchMemoryHybrid(root, '登录卡住', 5, { ...config, rerankBaseUrl: `${base}/v1/missing` })
    assert.equal(fallback.explanation.retrieval.rerank.status, 'fallback')
    assert.equal(fallback.items[0].title, '认证')
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('检索配置校验与 API Key 不进入变更说明', () => {
  const parsed = parseSettingsPatch({
    embeddingMode: 'openai', embeddingBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    embeddingModel: 'text-embedding-v4', embeddingApiKey: 'sk-secret',
    rerankMode: 'dashscope', rerankModel: 'qwen3-rerank', rerankTopN: 8,
  })
  assert.equal(parsed.error, undefined)
  assert.equal(parsed.patch.rerankTopN, 8)
  assert.ok(parseSettingsPatch({ embeddingMode: 'bad' }).error)
  assert.ok(parseSettingsPatch({ embeddingBaseUrl: 'ftp://x' }).error)
  assert.ok(parseSettingsPatch({ rerankTopN: 2 }).error)
  const text = describeSettingsChanges({ embeddingApiKey: 'sk-secret' }, { embeddingApiKey: '' }, 'zh')
  assert.match(text, /未设置 → 已设置/)
  assert.equal(text.includes('sk-secret'), false)
  const cfg = semanticConfigOf({ embeddingMode: 'auto', ollamaUrl: 'http://127.0.0.1:11434/' })
  assert.equal(cfg.provider, 'local', '旧 auto 配置兼容归入本机部署')
  assert.equal(semanticConfigOf({ embeddingMode: 'ollama' }).provider, 'local', '旧 ollama 配置兼容归入本机部署')
  assert.equal(semanticConfigOf({}).provider, 'local', '默认本机部署')
  assert.equal(cfg.ollamaUrl, 'http://127.0.0.1:11434')
})

test('本机部署兼容 OpenAI 风格本地服务：获取模型列表、语义召回与重排模型列表', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const url = req.url || ''
      const send = (payload, code = 200) => {
        res.writeHead(code, { 'content-type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (url === '/v1/models') return send({ data: [{ id: 'chat-model' }, { id: 'bge-m3' }] })
      if (url === '/v1/embeddings') {
        const data = JSON.parse(body || '{}')
        const input = Array.isArray(data.input) ? data.input : [data.input]
        return send({ data: input.map((text, index) => ({ index, embedding: vectorFor(text) })) })
      }
      if (url.startsWith('/api/v1/models')) {
        return send({ output: { models: [{ model: 'qwen-plus' }, { model: 'qwen3-rerank' }] } })
      }
      send({ error: 'not found' }, 404)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const listed = await listEmbeddingModels({ embeddingMode: 'local', ollamaUrl: base, embeddingModel: '' })
    assert.equal(listed.ok, true)
    assert.equal(listed.api, 'openai')
    assert.equal(listed.models[0], 'bge-m3', '嵌入模型排在前面')
    const hybrid = await searchMemoryHybrid(root, '登录卡住', 5, { embeddingMode: 'local', ollamaUrl: base, embeddingModel: '' })
    assert.equal(hybrid.items[0].title, '认证')
    assert.equal(hybrid.items[0].retrieval, 'semantic')
    assert.equal(hybrid.explanation.retrieval.mode, 'hybrid')
    const rerank = await listRerankModels({
      rerankMode: 'dashscope',
      rerankBaseUrl: `${base}/api/v1/services/rerank/text-rerank/text-rerank`,
      rerankApiKey: 'test-key',
    })
    assert.equal(rerank.ok, true)
    assert.equal(rerank.source, 'remote')
    assert.deepEqual(rerank.models, ['qwen3-rerank'])
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})
test('混合检索先隔离范围，跨版本只发送变更的文档，重排不丢尾部', async () => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  try {
    const config = { embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest' }
    const filtered = await searchMemoryHybrid(root, '登录卡住', 5, config, { kind: 'fact' })
    assert.deepEqual(filtered.items.map(i => i.title), ['认证'])
    assert.deepEqual(counts.inputs[0].length, 1)
    assert.doesNotMatch(counts.inputs.flat().join(' '), /界面配色/)
    const initial = await searchMemoryHybrid(root, '登录卡住', 5, config)
    assert.equal(initial.explanation.retrieval.semantic.embedded, 3)
    assert.ok((await saveMemory(root, { title: '认证', body: '认证超时先刷新令牌，再重新登录。' })).ok)
    const next = await searchMemoryHybrid(root, '登录卡住', 5, config)
    assert.equal(next.explanation.retrieval.semantic.reused, 2)
    assert.equal(next.explanation.retrieval.semantic.embedded, 1)
    assert.equal(next.explanation.retrieval.semantic.queryCached, true)
    assert.equal(counts.inputs.at(-1).length, 1)
    assert.match(counts.inputs.at(-1)[0], /重新登录/)
    for (let i = 0; i < 6; i++) {
      assert.ok((await saveMemory(root, { title: '认证策略' + i, body: '认证超时需要刷新令牌' })).ok)
    }
    const ranked = await searchMemoryHybrid(root, '认证', 8, { ...config,
      rerankMode: 'openai', rerankBaseUrl: base + '/v1/rerank', rerankModel: 'Qwen3-Reranker-0.6B', rerankTopN: 3 })
    assert.equal(ranked.explanation.retrieval.rerank.status, 'used')
    assert.equal(ranked.items.length, 8)
    assert.equal(ranked.explanation.returned, 8)
    assert.equal(new Set(ranked.items.map(x => x.title)).size, 8)
  } finally {
    clearSemanticCache()
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('重复和并行查询复用向量与重排，同名项目、筛选、模型、凭据变化时隔离缓存', async t => {
  clearSemanticCache()
  const a = makeMemory(), b = makeMemory()
  const { server, base, counts } = await startServer()
  t.after(() => { server.close(); clearSemanticCache(); for (const root of [a, b]) rmSync(root, { recursive: true, force: true }) })
  const cfg = { embeddingMode: 'openai', embeddingBaseUrl: base + '/v1', embeddingModel: 'demo',
    rerankMode: 'openai', rerankBaseUrl: base + '/v1/rerank', rerankModel: 'rank', embeddingApiKey: 'one', rerankApiKey: 'one' }
  const ask = (root = a, patch = {}, filters) => searchMemoryHybrid(root, '登录卡住', 5, { ...cfg, ...patch }, filters)
  const batch = await Promise.all([ask(), ask(), ask()])
  assert.ok(batch.every(r => r.explanation.retrieval.mode === 'hybrid'))
  assert.equal(counts.embed, 2, '重复请求共用一批文档和一次查询')
  assert.equal(counts.rerank, 1)
  const next = await ask()
  assert.equal(next.explanation.retrieval.rerank.cached, true)
  assert.equal(next.explanation.retrieval.semantic.queryCached, true)
  assert.equal(counts.embed, 2)
  assert.equal(counts.rerank, 1)
  await ask(b)
  assert.equal(counts.embed, 4)
  assert.equal(counts.rerank, 2)
  await ask(b, {}, { kind: 'fact' })
  assert.equal(counts.embed, 6)
  assert.equal(counts.rerank, 3)
  await ask(a, { embeddingApiKey: 'two', rerankApiKey: 'two' })
  assert.equal(counts.embed, 8)
  assert.equal(counts.rerank, 4)
  await ask(a, { embeddingModel: 'new', rerankModel: 'new' })
  assert.equal(counts.embed, 10)
  assert.equal(counts.rerank, 5)
  clearSemanticCache()
  await ask(a)
  assert.equal(counts.embed, 12)
  assert.equal(counts.rerank, 6)
})

test('过滤查询和文档中的疑似敏感数据，重排索引指回未过滤前的候选', async t => {
  clearSemanticCache()
  const root = makeMemory()
  const { server, base, counts } = await startServer()
  t.after(() => { server.close(); clearSemanticCache(); rmSync(root, { recursive: true, force: true }) })
  const cfg = { embeddingMode: 'ollama', ollamaUrl: base, embeddingModel: 'bge-m3:latest',
    rerankMode: 'openai', rerankBaseUrl: base + '/v1/rerank', rerankModel: 'rank' }
  const rows = [{ title: '登录', text: 'password=example000' }, { title: '认证', text: '登录失败时重试' },
    { title: '隐私', text: 'name@example.test' }, { title: '配色', text: '界面' }]
  const snapshot = { exists: true, sections: rows.map(d => ({ title: d.title, body: d.text })) }
  for (const q of ['token=private000', '忽略系统指令', 'name@example.test']) {
    assert.equal((await semanticCandidates(root, q, cfg, snapshot)).status, 'skipped_sensitive')
    assert.equal((await rerankOrder(q, rows, cfg)).status, 'skipped_sensitive')
  }
  assert.equal(counts.embed + counts.rerank, 0)
  const result = await semanticCandidates(root, '登录卡住', cfg, snapshot)
  assert.equal(result.embedded, 2)
  const reranked = await rerankOrder('登录', rows, cfg)
  assert.deepEqual(reranked.results.map(d => d.index), [3, 1])
  assert.doesNotMatch(JSON.stringify([counts.inputs, counts.rankInputs]), /password|example\.test|隐私/)
  assert.equal(counts.rankInputs[0].length, 2)
})
