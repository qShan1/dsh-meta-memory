import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { toolSearch, toolSearchHybrid, toolUpdate } from '../engine/actions.js'
import { listHistory } from '../engine/history.js'
import { readMemory, restoreHistory, restoreHistoryEntry, saveMemory } from '../engine/store.js'
import { fakeHost, callRoute } from './harness.mjs'
import { apply } from '../index.js'
import { API_PREFIX } from '../plugins/http.js'

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'mm-scope-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('严格条件过滤在 top 截断前生效，缓存隔离且命中带来源', async (t) => {
  const root = project(t)
  const rows = Array.from({ length: 25 }, (_, i) => '## 支付超时 ' + i + '\nkind: decision\n\n支付超时 30 秒。')
  writeFileSync(join(root, 'PROJECT_MEMORY.md'), ['# Memory', ...rows].join('\n\n'))
  const out = await toolUpdate(root, { title: '网关参数', kind: 'constraint', appliesTo: 'Prod', body: '支付超时 5 秒。' })
  assert.ok(out.ok, out.message)
  const args = { query: '支付超时', top: 1 }
  assert.notEqual(toolSearch(root, args).items[0].title, '网关参数')
  const scoped = { ...args, kind: 'constraint', appliesTo: ' PROD ' }
  const hit = await toolSearchHybrid(root, scoped, { embeddingMode: 'off' })
  assert.equal(hit.items[0].title, '网关参数')
  assert.match(hit.items[0].file, /网关参数.*md$/)
  assert.equal(hit.explanation.excluded, 25)
  assert.equal(hit.revision, readMemory(root).revision)
  hit.items[0].title = '污染'
  hit.explanation.filters.kind = 'task'
  const copy = toolSearch(root, scoped)
  assert.equal(copy.items[0].title, '网关参数')
  assert.equal(copy.explanation.filters.kind, 'constraint')
  for (const appliesTo of ['preprod', 'pro']) assert.equal(toolSearch(root, { ...args, appliesTo }).explanation.reason, 'scope_empty')
  for (const bad of [{ kind: 'no' }, { appliesTo: 1 }, { appliesTo: 'x'.repeat(61) }, { appliesTo: 'a\nb' }]) {
    assert.equal(toolSearch(root, { ...args, ...bad }).ok, false)
  }
})

test('面板本地检索：仅 owner POST 可读到摘要外的命中，未知工作区不可用', async (t) => {
  const root = project(t)
  const host = fakeHost({ cwd: root, defaultDirectory: root })
  apply(host.ctx, { embeddingMode: 'off' })
  await toolUpdate(root, { title: '网关', kind: 'fact', appliesTo: '生产', body: '填充'.repeat(90) + 'PAYMENT_TIMEOUT = 5' })
  const route = host.routes.get(API_PREFIX + '/search')
  const req = { method: 'POST', body: { query: 'PAYMENT_TIMEOUT', appliesTo: '生产' } }
  assert.equal((await callRoute(route)).status, 405)
  assert.equal((await callRoute(route, { ...req, peer: { principal: { kind: 'guest' } } })).status, 403)
  assert.notEqual((await callRoute(route, { ...req, url: '/?workspace=unregistered' })).status, 200)
  assert.equal((await callRoute(route, { ...req, body: {} })).status, 400)
  const res = await callRoute(route, req)
  assert.equal(res.status, 200)
  assert.match(res.json.items[0].excerpt, /PAYMENT_TIMEOUT/)
  assert.equal(res.json.explanation.retrieval, undefined)
})

test('单条恢复：拒绝失效差异、缺失条目及空标题，保留并发更新，支持找回删除', async (t) => {
  const root = project(t)
  const host = fakeHost({ cwd: root, defaultDirectory: root })
  apply(host.ctx, {})
  const write = async (title, body) => {
    const result = await saveMemory(root, { title, body, mode: body ? 'upsert' : 'delete' })
    assert.ok(result.ok, result.message)
    return result.revision
  }
  await write('参数', '5 秒')
  const stale = await write('参数', '50 秒')
  const id = listHistory(root)[0].id
  const expectedRevision = await write('清单', '退款完成')
  const route = host.routes.get(API_PREFIX + '/history-restore')
  const post = (title, rev) => callRoute(route, { method: 'POST', body: { id, title, expectedRevision: rev } })
  for (const title of ['', null, '清单']) assert.equal((await post(title, expectedRevision)).status, 400)
  assert.equal((await post('参数', '')).status, 400)
  assert.equal((await post('参数', stale)).status, 409)
  assert.equal((await post('参数', expectedRevision)).status, 200)
  const value = (title) => readMemory(root).sections.find(s => s.title === title)?.body
  assert.equal(value('参数'), '5 秒')
  assert.equal(value('清单'), '退款完成')
  const rev = await write('参数')
  assert.ok((await restoreHistoryEntry(root, id, '参数', rev)).ok)
  assert.equal(value('参数'), '5 秒')
})

test('相同写入不占历史名额，快照写盘失败时单条与整版恢复都停止', async (t) => {
  const root = project(t)
  const change = (body) => saveMemory(root, { title: '设置', body })
  await change('原值')
  assert.equal((await change('原值')).changed, false)
  assert.equal(listHistory(root).length, 0)
  const { revision } = await change('新值')
  const [{ id }] = listHistory(root)
  const rename = fs.renameSync
  const mock = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to.endsWith('.json')) throw new Error('模拟快照写盘失败')
    return rename(from, to)
  })
  syncBuiltinESMExports()
  try {
    assert.equal((await restoreHistoryEntry(root, id, '设置', revision)).code, 'BACKUP_FAILED')
    assert.equal((await restoreHistory(root, id, revision)).code, 'BACKUP_FAILED')
    assert.equal(readMemory(root).revision, revision)
    assert.equal(readMemory(root).sections[0].body, '新值')
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
  }
})

test('异步召回时记忆发生变化，不返回过期正文', async (t) => {
  const root = project(t)
  const title = '网关'
  await saveMemory(root, { title, body: '支付超时 50 秒' })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (!calls++) await saveMemory(root, { title, body: '支付超时 5 秒' })
    return Response.json({ data: [{ index: 0, embedding: [1, 0] }] })
  })
  const out = await toolSearchHybrid(root, { query: '支付超时' }, {
    embeddingMode: 'openai', embeddingBaseUrl: 'https://example.invalid/v1', embeddingModel: 'test', embeddingApiKey: 'test',
  })
  assert.ok(calls > 0)
  assert.equal(out.revision, readMemory(root).revision)
  assert.equal(out.items[0].excerpt, '支付超时 5 秒')
})
