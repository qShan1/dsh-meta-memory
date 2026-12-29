import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { apply } from '../index.js'
import { learningFor } from '../plugins/learning.js'
import { modelPicks } from '../plugins/learning-model.js'
import { API_PREFIX } from '../plugins/http.js'
import { readLearning, learningPath } from '../engine/learning-state.js'
import { learningAction } from '../engine/learning.js'
import { readMemory } from '../engine/store.js'
import { updateProjectSettings } from '../engine/project-settings.js'
import { subscribeMemoryEvents } from '../engine/events.js'
import { fakeHost, callRoute } from './harness.mjs'

const sample = '记住：[生产环境] 支付超时：5 秒'
function harness(t) {
  const base = mkdtempSync(join(tmpdir(), 'mm-learning-worker-'))
  const root = mkdtempSync(join(base, 'work-'))
  const other = mkdtempSync(join(base, 'work-'))
  const prior = process.env.DSH_META_MEMORY_HOME
  process.env.DSH_META_MEMORY_HOME = join(base, 'prefs')
  const host = fakeHost({ cwd: root, defaultDirectory: root, workspaces: [other] })
  const dispose = apply(host.ctx, {})
  const controller = learningFor(host.ctx)
  const session = host.services.agents.get('s1').session
  const events = []
  const off = subscribeMemoryEvents(event => events.push(event))
  t.after(async () => {
    await controller.flush()
    dispose()
    off()
    if (prior === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = prior
    rmSync(base, { recursive: true, force: true })
  })
  const route = host.routes.get(API_PREFIX + '/learning')
  const post = (action, input = {}, extra = {}) => callRoute(route, { method: 'POST',
    body: { action, token: readLearning(root).token, revision: readMemory(root).revision, ...input }, ...extra })
  const config = async (option, value, extra = {}) => {
    const response = await post('configure', { option, value, ...extra })
    assert.equal(response.status, 200, JSON.stringify(response.json))
    return response.json
  }
  const observe = host.listeners.get('session/event')[0]
  const emit = (type, data, extra = {}, current = session) => observe(current, { type, data, ...extra })
  let seq = 0
  const user = (text, id = 'user-' + (++seq)) => ({ id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
  const turn = (text, overrides = {}) => {
    const { current = session, reason = 'completed', fields = {}, attrs = {}, type = 'user/message', turn = ++seq } = overrides
    emit('turn/start', { turn }, {}, current)
    emit(type, { ...user(text), ...fields }, attrs, current)
    emit('turn/end', { turn, reason: { kind: reason } }, {}, current)
  }
  return { base, root, other, session, host, route, post, config, turn, emit, user, dispose, events, flush: () => controller.flush() }
}

test('学习接口只接受已认证的项目所有人，默认对话不落盘，不开模型、不创建队列', async t => {
  const { host, route, root, post, turn, flush } = harness(t)
  assert.equal((await callRoute(route)).status, 405)
  assert.equal((await post('get', {}, { peer: { principal: { kind: 'guest' } } })).status, 403)
  assert.equal((await post('get', {}, { url: '/?workspace=nonexistent' })).status, 409)
  assert.equal((await post('configure', { option: 'mode', value: 'yes' })).status, 400)
  assert.equal((await post('get')).json.mode, 'off')
  assert.equal((await post('configure', { option: 'model', value: true })).json.code, 'MODEL_UNAVAILABLE')
  turn(sample)
  await flush()
  assert.equal(existsSync(learningPath(root)), false)
  assert.equal(readMemory(root).exists, false)
  assert.ok(host.listeners.get('session/event').length > 0)
})

test('真实工作线程只接收主会话完整用户回合，剔除重放、改写、失败、子会话与工作区切换', async t => {
  const { root, other, config, turn, emit, user, events, flush, post } = harness(t)
  await config('mode', 'review')
  for (const reason of ['aborted', 'error', 'blocked']) turn(sample, { reason })
  for (const origin of ['subagent', 'side', 'rewind', 'channel']) turn(sample, { current: { id: 'other', header: { cwd: root, origin } } })
  turn(sample, { fields: { source: { kind: 'plugin:meta-memory' } } })
  turn(sample, { fields: { source: { kind: 'channel' } } })
  turn(sample, { type: 'assistant/message' })
  turn(sample, { type: 'tool/result' })
  turn(sample, { attrs: { surfaceOp: { op: 'replace' } } })
  turn(sample, { fields: { content: [{ type: 'text', text: sample }, { type: 'image' }] } })
  turn(sample, { current: { id: 'x', header: { cwd: other } } })
  emit('user/message', user(sample))
  emit('turn/start', { turn: 100 })
  emit('user/message', user(sample))
  emit('turn/end', { turn: 101, reason: { kind: 'completed' } })
  emit('turn/start', { turn: 102 })
  emit('user/message', user(sample))
  emit('turn/end', { turn: 102, reason: { kind: 'completed' } }, {}, { id: 's1', header: { cwd: other } })
  await flush()
  assert.equal(readLearning(root).stats.turns, 0)
  turn(sample, { fields: { id: 'same' } })
  turn(sample, { fields: { id: 'same' } })
  assert.equal(readLearning(root).stats.turns, 0, '不会在事件回调中阻塞处理')
  await flush()
  assert.equal(readLearning(root).stats.turns, 1)
  const view = (await post('get')).json
  assert.equal(view.pending.length, 1)
  assert.equal(events.filter(e => e.type === 'learning-end').length, 1)
  const accepted = (await post('approve', { id: view.pending[0].id })).json
  assert.equal(accepted.changed, true)
  assert.equal(readMemory(root).sections.length, 1)
  assert.equal(events.at(-1).changed, true)
  assert.equal(readLearning(other).stats.turns, 0)
})

test('只打开蒸馏或长期评估时不读取用户正文，场景修改使排队中的回合失效', async t => {
  const { root, config, emit, turn, flush } = harness(t)
  let touches = 0
  for (const option of ['background', 'evaluation']) {
    await config(option, true)
    emit('turn/start', { turn: 1 })
    emit('user/message', { source: { kind: 'user' }, id: option, get content() { touches++; throw Error('unexpected') } })
    emit('turn/end', { turn: 1, reason: { kind: 'completed' } })
    await flush()
    assert.equal(touches, 0)
    await config(option, false)
  }
  assert.equal(readLearning(root).stats.turns, 2)
  assert.equal(readLearning(root).runs.length, 1)
  await config('mode', 'auto')
  turn(sample)
  await updateProjectSettings(root, { scene: 'dev' })
  await flush()
  assert.equal(readMemory(root).exists, false)
})

test('关闭、清空或卸载立即取消尚未执行的工作，删除项目不会被旧回合复活', async t => {
  const { root, host, config, turn, flush, post, dispose } = harness(t)
  await config('mode', 'auto')
  turn(sample)
  await config('mode', 'off')
  await config('mode', 'auto')
  await flush()
  assert.equal(readMemory(root).exists, false)
  turn(sample)
  assert.equal((await post('reset')).json.mode, 'off')
  await flush()
  assert.equal(existsSync(learningPath(root)), false)
  await config('mode', 'auto')
  turn(sample)
  const deletion = await callRoute(host.routes.get(API_PREFIX + '/memory-delete'), { method: 'POST' })
  assert.equal(deletion.status, 200)
  await flush()
  assert.equal(existsSync(learningPath(root)), false)
  await config('mode', 'auto')
  turn(sample)
  dispose()
  await flush()
  assert.equal(host.listeners.get('session/event').length, 0)
  assert.equal(readMemory(root).exists, false)
})

test('模型需独立授权，只接收经过过滤的候选句，拒绝新造正文、失效路由与过时授权', async t => {
  const { host, root, config, post, flush, turn } = harness(t)
  const first = { provider: 'offline', model: 'selector' }
  let route = first
  const calls = []
  let raw = '[{"index":0,"kind":"fact","topic":"制品目录"}]'
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall(options) {
    return { config: {}, async *stream(input) {
      calls.push({ options, input })
      yield { type: 'text-delta', text: raw }
      yield { type: 'finish', reason: { kind: 'stop' } }
    } }
  } }
  const text = '制品目录位于 dist'
  await config('mode', 'auto')
  turn(text)
  await flush()
  assert.equal(calls.length, 0)
  assert.equal((await post('configure', { option: 'model', value: true, ...first, provider: 'other' })).status, 409)
  await config('model', true, first)
  turn('有空吗？' + text + '。临时切换到分支 sample')
  turn('记住：密码：test-only。' + text)
  await flush()
  const state = readLearning(root)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.provider, first.provider)
  const sent = JSON.parse(calls[0].input.messages[0].content[0].text)
  assert.deepEqual(sent.statements, [{ index: 0, text }])
  assert.equal(state.pending[0].candidate.content, text)
  assert.equal(state.pending[0].candidate.origin, 'model')
  assert.equal(readMemory(root).exists, false)
  raw = '[{"index":0,"kind":"fact","topic":"新目录","content":"新造正文"}]'
  turn('新目录位于 build')
  await flush()
  assert.equal(readLearning(root).stats.modelFallbacks, 1)
  route = { ...first, model: 'changed' }
  turn('另一个目录位于 logs')
  await flush()
  assert.equal(calls.length, 2)
  assert.doesNotMatch(readFileSync(learningPath(root), 'utf8'), /新造正文|test-only|临时切换|有空吗|另一个目录/)
  await config('mode', 'off')
  assert.equal(readLearning(root).model, null)
})

test('模型不响应时限时退回本地，卸载取消正在等待的模型，不吞掉后续用户操作', async t => {
  const { root, host, config, turn, flush, dispose } = harness(t)
  const route = { provider: 'stub', model: 'offline' }
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { prepareCall: () => new Promise(() => {}) }
  const result = await modelPicks(host.ctx, { text: '制品目录位于 dist' }, {}, route, new AbortController(), 15)
  assert.equal(result.modelStatus, 'fallback')
  await config('mode', 'review')
  await config('model', true, route)
  turn('制品目录位于 build')
  const running = flush()
  dispose()
  await running
  assert.equal(readLearning(root).pending.length, 0)
  assert.equal((await learningAction(root, { action: 'get' })).ok, true)
})

test('按问题召回与评估共同开启时只累计首步投递次数和预算，不保留提问或摘录', async t => {
  const { root, host, session, config, user, emit, flush, post } = harness(t)
  const { saveMemory } = await import('../engine/store.js')
  await saveMemory(root, { title: '隐藏的网关标题', body: '> 类型：事实｜适用：生产环境\n支付超时：5 秒' })
  await updateProjectSettings(root, { autoRecall: true })
  await config('evaluation', true)
  const hook = host.listeners.get('agent/pre-step')[0]
  const enter = async (turn, text) => {
    const msg = user(text)
    emit('turn/start', { turn })
    const ask = () => hook({ agent: { session } }, async () => ({ kind: 'enter', messages: [msg] }))
    const out = await ask()
    await ask()
    emit('user/message', msg)
    emit('turn/end', { turn, reason: { kind: 'completed' } })
    return out
  }
  const sent = await enter(1, '生产环境的支付超时是多少？')
  assert.equal(sent.messages.length, 2)
  assert.equal((await enter(2, '支付超时是多少？')).messages.length, 1)
  await enter(3, 'password=private12345')
  await flush()
  const data = (await post('get')).json
  const chars = sent.messages[0].content[0].text.length
  assert.deepEqual(data.quality.delivery, { attempts: 2, delivered: 1, guarded: 1, budget: 0, chars })
  assert.doesNotMatch(readFileSync(learningPath(root), 'utf8'), /支付超时|网关标题|5 秒|private12345/)
  await config('evaluation', false)
  await config('background', true)
  await enter(4, '支付超时是多少？')
  await flush()
  assert.equal(readLearning(root).delivery[0].attempts, 2)
})

test('模型在一批内最多调用一次，索引对应原句，显式记录、重复和越界文本不传，费用以回报为准', async t => {
  const { host, root, config, turn, flush, post } = harness(t)
  const route = { provider: 'local', model: 'check' }
  const calls = []
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall(options) {
    assert.equal(options.maxTokens, 192)
    return { config: {}, async *stream(input) {
      const { statements } = JSON.parse(input.messages[0].content[0].text)
      calls.push(statements)
      yield { type: 'usage', usage: { inputTokens: 101, cacheReadTokens: 43, cacheWriteTokens: 16, outputTokens: 20, reasoningTokens: 10 } }
      yield { type: 'text-delta', text: JSON.stringify(statements.map(({ index, text }) => index === 1
        ? { index, decision: 'skip' }
        : { index, decision: index === 2 ? 'wait' : 'keep', topic: text.slice(0, 4), kind: 'fact' })) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    } }
  } }
  await config('mode', 'smart')
  await config('model', true, route)
  for (const s of ['你好', '谢谢你帮我', '帮我修复版本问题', '我今天使用 pip', '请不要记住，默认国际化', sample]) turn(s)
  await flush()
  assert.equal(calls.length, 0, '闲聊、临时事务、明确要求均不调用辅助模型')
  const rows = ['制品目录位于 dist', '备份目录位于 private', '资源目录位于 media', '报表目录位于 csv', '接口目录位于 api']
  turn('你好朋友。' + rows[0])
  for (const s of rows) turn(s)
  await flush()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], rows.slice(0, 4).map((text, index) => ({ index, text })))
  const state = readLearning(root)
  assert.equal(state.stats.modelCalls, 1)
  assert.equal(state.stats.modelTokens, 180)
  assert.equal(state.stats.modelReported, 1)
  assert.equal(state.stats.modelSkipped, 1)
  assert.equal(state.pending.length, 1)
  assert.equal(state.pending[0].candidate.content, rows[2])
  assert.equal(state.pending[0].verdict, 'wait')
  const body = readMemory(root).sections.map(s => s.body).join('\n')
  assert.match(body, /dist/)
  assert.match(body, /报表目录/)
  assert.doesNotMatch(body, /private|media|接口目录/)
  turn(rows[0])
  await flush()
  assert.equal(calls.length, 1)
  const view = (await post('get')).json
  assert.equal(view.modelBudget.used, 1)
  assert.equal(view.modelBudget.limit, 12)
})

test('模型配额加锁、跨实例和授权切换保持有效，预算耗尽后只走本地，次日恢复', async t => {
  const { reserveModel, modelBudget, reportedUsage } = await import('../engine/model-budget.js')
  const { root, host, config, turn, flush } = harness(t)
  const route = { provider: 'local', model: 'daily' }
  let calls = 0
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall() { calls++; throw Error('not expected') } }
  await config('mode', 'smart')
  await config('model', true, route)
  const { generation, token } = readLearning(root)
  const keys = Array.from({ length: 16 }, (_, i) => String(i))
  const locks = await Promise.all(keys.map(key => reserveModel(root, generation, [key])))
  assert.equal(locks.filter(Boolean).length, 12)
  assert.equal(readLearning(root).token, token)
  assert.equal(modelBudget(readLearning(root)).used, 12)
  await config('model', false)
  await config('model', true, route)
  turn('本项目使用 TypeScript')
  await flush()
  assert.equal(calls, 0)
  assert.ok(readMemory(root).sections[0].body.includes('TypeScript'))
  const nextDay = Date.now() + 26 * 3600000
  assert.equal(modelBudget(readLearning(root), nextDay).used, 0)
  assert.equal(await reserveModel(root, generation, ['a'], nextDay), undefined, '不能使用过时的授权')
  const next = readLearning(root).generation
  assert.ok(await reserveModel(root, next, ['a'], nextDay))
  assert.equal(await reserveModel(root, next, ['a'], nextDay), undefined)
  assert.equal(reportedUsage({ totalTokens: 30, inputTokens: 1, outputTokens: 2 }), 30)
  assert.equal(reportedUsage({ inputTokens: 1 }), null)
  assert.equal(reportedUsage({ outputTokens: 2, inputTokens: 0, cacheReadTokens: -1 }), null)
})

test('模型输入长度只计算筛选后原句，长句不切断，缺少逐条决定时回退本机', async t => {
  const { planBatch } = await import('../plugins/learning-model.js')
  const rows = ['制品目录', '资料目录', '图片目录', '提交目录'].map(name => ({ text: name + '位于' + '文'.repeat(185) }))
  const selected = planBatch(rows, {}, true)
  assert.equal(selected.length, 2)
  assert.equal(selected[0].text, rows[0].text)
  assert.ok(selected.map(s => s.text).join('').length <= 480)
  const { host } = harness(t)
  const route = { provider: 'local', model: 'review' }
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall() {
    return { config: {}, async *stream() { yield { type: 'text-delta', text: '[]' } } }
  } }
  const result = await modelPicks(host.ctx, { judge: true, text: '制品目录位于 dist' }, {}, route, new AbortController())
  assert.equal(result.modelStatus, 'fallback')
  assert.equal(result.modelTokens, null)
})

test('模型跳过的稳定陈述不会因同批或当天重复而回退到本地写入，用户明确要求仍有效', async t => {
  const { host, root, config, turn, flush } = harness(t)
  const route = { provider: 'local', model: 'skip' }
  let calls = 0
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall() {
    return { config: {}, async *stream() {
      calls++
      yield { type: 'text-delta', text: '[{"index":0,"decision":"skip"}]' }
    } }
  } }
  await config('mode', 'smart')
  await config('model', true, route)
  const text = '项目使用 SQLite'
  turn(text)
  turn(text)
  await flush()
  turn(text)
  await flush()
  const state = readLearning(root)
  assert.equal(calls, 1)
  assert.equal(state.stats.modelSkipped, 1)
  assert.equal(state.pending.length, 0)
  assert.equal(state.quota.skipped.length, 1)
  assert.doesNotMatch(JSON.stringify(state.quota), /SQLite/)
  assert.equal(readMemory(root).sections.length, 0)
  turn('记住：数据库：SQLite')
  await flush()
  assert.equal(calls, 1)
  assert.match(readMemory(root).sections[0].body, /SQLite/)
})

test('模型准备期间撤回授权会阻止发送，避免旧批次继续执行', async t => {
  const { host, root, config, turn, flush } = harness(t)
  const route = { provider: 'local', model: 'race' }
  let prepared = 0, sent = 0
  host.services.agentDefaultModel = { currentSelection: () => route }
  host.services.llm = { async prepareCall() {
    prepared++
    await config('model', false)
    return { config: {}, async *stream() { sent++ } }
  } }
  await config('mode', 'smart')
  await config('model', true, route)
  turn('构建目录位于 dist')
  await flush()
  assert.equal(prepared, 1)
  assert.equal(sent, 0)
  assert.equal(readLearning(root).pending.length, 0)
})

test('工具试算使用实际权限与精确匹配的参考值，预览不会改写学习状态或发起模型请求', async t => {
  const { host, root, config, post } = harness(t)
  const { estimateInputs } = await import('../plugins/tool-preview.js')
  const { readFileSync } = await import('node:fs')
  const { saveMemory } = await import('../engine/store.js')
  let calls = 0
  host.services.llm = { prepareCall() { calls++; throw Error('preview must stay local') } }
  const simulate = async text => {
    const r = await post('preview', { text })
    assert.equal(r.status, 200)
    return r.json.tools
  }
  assert.deepEqual((await simulate('查看代码')).names, [])
  assert.equal((await simulate('你好')).tokens, 0)
  assert.equal((await simulate('请记住：规则：本地运行')).tokens, 198)
  assert.equal(existsSync(learningPath(root)), false)
  await saveMemory(root, { title: '接手', body: '验证工具调用' })
  const old = readMemory(root).revision
  const normal = await simulate('检查模块')
  assert.deepEqual(normal.names, ['search', 'list', 'read', 'update'])
  assert.equal(normal.tokens, 422)
  assert.equal(normal.capture, false)
  assert.equal((await simulate('请记住：规则：本地运行')).tokens, 422)
  const english = (await post('preview', { text: 'Remember: Primary color: teal' })).json
  assert.equal(english.tools.reason, 'requested')
  assert.match(english.preview[0].body, /^> Kind:/)
  assert.equal((await simulate('I remember our last meeting')).tokens, 226)
  assert.equal((await simulate('Do you remember the release date?')).tokens, 226)
  assert.equal((await simulate('让小元笑一下')).tokens, 0)
  assert.equal((await simulate('列出项目记忆')).tokens, 226)
  await config('mode', 'smart')
  const before = readFileSync(learningPath(root), 'utf8')
  const automatic = await simulate('请记住：规则：本地运行')
  assert.equal(automatic.tokens, 226)
  assert.equal(automatic.reason, 'managed')
  assert.equal(automatic.capture, true)
  assert.equal(readMemory(root).revision, old)
  assert.equal(readFileSync(learningPath(root), 'utf8'), before)
  assert.equal(calls, 0)
  const changed = { ...host.tools.get('meta_memory_read'), description: '新版说明' }
  assert.equal(estimateInputs([changed]).tokens, null)
})
