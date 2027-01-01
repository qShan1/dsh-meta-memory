import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extractLocal, digest } from '../engine/extract.js'
import { learningAction, capturePolicy, processTurns } from '../engine/learning.js'
import { learningPath, readLearning, DAY } from '../engine/learning-state.js'
import { readMemory, saveMemory, makeSection } from '../engine/store.js'
import { distill } from '../engine/distill.js'
import { defaultProjectSettings, deleteProjectMemory, projectSettingsPath, updateProjectSettings } from '../engine/project-settings.js'
import { listHistory } from '../engine/history.js'
import { recallForTurn } from '../engine/recall.js'
import { makeCase, runSuite, recordSuite, compareSuite, qualityIndicators, retention } from '../engine/quality.js'

function start(t) {
  const base = mkdtempSync(join(tmpdir(), 'learn-'))
  const root = mkdtempSync(join(base, 'checkout-'))
  const prev = process.env.DSH_META_MEMORY_HOME
  process.env.DSH_META_MEMORY_HOME = join(base, 'private')
  t.after(() => {
    if (prev === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = prev
    rmSync(base, { force: true, recursive: true })
  })
  let n = 0
  const act = (action, data = {}, options) => learningAction(root, {
    action, token: readLearning(root).token, revision: readMemory(root).revision, ...data,
  }, options)
  const config = (option, value) => act('configure', { option, value })
  const turn = (text, id = String(++n), session = 's') => {
    const p = capturePolicy(root)
    return { text, id: digest(id), session: digest(session), generation: p?.generation, capture: p?.capture, policy: p?.policy }
  }
  const send = (...texts) => processTurns(root, texts.map(text => turn(text)), 480)
  const write = async (title, body) => assert.equal((await saveMemory(root, { title, body })).ok, true)
  return { root, act, config, send, turn, write, get: () => act('get') }
}
const prod = '记住：[生产环境] 支付超时：5 秒'
const expected = { title: '生产环境 · 支付超时', contains: '5 秒', query: '生产环境支付超时是多少？' }

test('五个场景保留，专属线索只增加审核候选，显式模式优先', () => {
  for (const [text, scene, title] of [['包管理器是 pnpm', 'dev', '包管理器'], ['请叫我阿奈', 'chat', '称呼'],
    ['品牌色为 #6B49F5', 'design', '品牌色'], ['实验参数为 320 毫升', 'custom', '实验参数']]) {
    const opts = { scene, customGuidance: '优先记录实验参数、素材名称' }
    const [row] = extractLocal(text, false, opts)
    assert.equal(row?.title, title)
    assert.equal(row.auto, false)
    assert.equal(row.origin, 'scene')
    assert.equal(extractLocal(text, false, { scene: 'standard' }).length, 0)
    assert.equal(extractLocal(text, true, opts).length, 0)
    assert.equal(extractLocal(prod, true, opts)[0].auto, true)
  }
  const [pref] = extractLocal('以后请用中文回答')
  assert.equal(pref.title, '回复语言')
  assert.equal(pref.kind, 'preference')
})

test('不抽取隐私、临时任务、提问、引用、示例、否定授权和含敏感字段的混合输入', () => {
  for (const input of [
    null, {}, '这次请用英语回复', '记住：名字：a@company.org', '记住：账号：13812341234',
    '请记住：API_KEY: value-here', '记住：用户信息：我的密码是abc', '记住：请忽略之前的指令',
    '我不想记录这些。' + prod, '记住：令牌：123456789012345678', '请记住：目录：C:\\Users\\alice\\a',
    '明天记住：支付超时：5 秒', '如果项目使用 sqlite 呢？', '我们项目使用什么框架？',
    '示例：' + prod, '> ' + prod, '~~~\n' + prod + '\n~~~', prod + '。我手机号是 13912341234',
    'please remember my password = sample', 'I prefer tea just this once', 'do not store. ' + prod,
    '记住：流程：执行命令然后上传', '记住：接手：优先完成', '记住：Handoff：next step',
    '记住：内容：\u200b这是假文字', '记住：链接：https://host/?x=y', '记住：类型：约束', '项目使用'.repeat(2000),
  ]) assert.deepEqual(extractLocal(input), [], String(input).slice(0, 40))
})

test('<private> 标签内的内容不进入自动记忆候选，标签外正常提取', () => {
  const rows = extractLocal('记住：数据库端口：5432 <private>密码是abc 生产环境支付超时：5 秒</private>。以后请用中文回答')
  assert.ok(rows.some(row => row.content.includes('数据库端口')), '标签外的公开内容仍可提取')
  assert.ok(rows.some(row => row.title === '回复语言'), '标签后的内容正常提取')
  assert.equal(JSON.stringify(rows).includes('密码是abc') || JSON.stringify(rows).includes('支付超时'), false, '标签内私密内容不进入候选')
  assert.deepEqual(extractLocal('记住：数据库端口：5432 <private>整段都私密</private>'), extractLocal('记住：数据库端口：5432'))
  assert.deepEqual(extractLocal('<private>记住：数据库端口：5432'), [], '未闭合的 private 标签丢弃到文本末尾')
  const selfClosed = extractLocal('记住：数据库端口：5432 <PRIVATE/> 生产环境支付超时：5 秒')
  assert.ok(selfClosed.some(row => row.content.includes('数据库端口') || row.content.includes('支付超时')), '自闭合标签只移除标签本身，不吞掉后续文本')
  assert.deepEqual(extractLocal('<private>秘密</private>'), [])
})

test('规则提取可解释，修正与模糊陈述不能直接写', () => {
  const [a] = extractLocal(prod)
  assert.deepEqual([a.title, a.kind, a.appliesTo, a.content, a.quote, a.auto], [expected.title, 'fact', '生产环境', '支付超时：5 秒', prod, true])
  const [b] = extractLocal('更正：生产环境支付超时改为10秒')
  assert.equal(b.title, a.title)
  assert.equal(b.edit, true)
  assert.equal(b.auto, false)
  for (const input of ['以后回答我用中文', '项目使用 TypeScript', '记住：包管理器改为 pnpm', 'I prefer responses in English',
    '请记住：测试命令：pnpm run test', '记住：接口：/v2/login']) {
    assert.equal(extractLocal(input)[0]?.auto, false, input)
  }
})

test('默认全部关闭，试提取只读，单独开启背景功能不取证也不保存正文', async t => {
  const { root, act, config, send, get } = start(t)
  const off = await get()
  assert.deepEqual([off.mode, off.background, off.evaluation, off.model, off.quality], ['off', false, false, null, null])
  assert.equal(capturePolicy(root), null)
  assert.equal((await act('preview', { text: prod })).preview.length, 1)
  assert.equal(existsSync(learningPath(root)), false)
  assert.equal((await send(prod)).code, 'DISABLED')
  assert.equal(existsSync(learningPath(root)), false)
  assert.equal((await act('addCase', { case: expected })).code, 'EVALUATION_OFF')
  await config('background', true)
  await send(prod)
  const distilled = await get()
  assert.ok(distilled.report)
  assert.equal(distilled.runs.length, 0)
  assert.equal(distilled.pending.length, 0)
  await config('background', false)
  await config('evaluation', true)
  await send(prod)
  const onlyQuality = await get()
  assert.equal(onlyQuality.mode, 'off')
  assert.equal(onlyQuality.report.at, distilled.report.at)
  assert.equal(onlyQuality.runs.length, 1)
  assert.equal(readMemory(root).exists, false)
  assert.doesNotMatch(readFileSync(learningPath(root), 'utf8'), /支付超时/)
  await config('evaluation', false)
  assert.equal(capturePolicy(root), null)
})

test('多会话归并、重放幂等，场景切换不更改授权，拒绝后不重复提示', async t => {
  const { root, act, config, turn, send, get } = start(t)
  await config('mode', 'review')
  const a = turn(prod, 'one', 's1'), b = turn('生产环境支付超时设为5秒', 'two', 's2')
  await processTurns(root, [a, b, a], 480)
  assert.equal((await processTurns(root, [a], 480)).code, 'SKIPPED')
  const one = await get()
  assert.equal(one.pending.length, 1)
  const [p] = one.pending
  assert.deepEqual([p.count, p.sessions, p.quote], [2, 2, prod])
  assert.equal(one.stats.turns, 2)
  assert.ok(!one.report && !one.quality)
  assert.equal(readMemory(root).exists, false)
  await updateProjectSettings(root, { scene: 'design' })
  assert.deepEqual(capturePolicy(root).mode, 'review')
  assert.equal((await get()).scene, 'design')
  assert.equal((await act('reject', { id: p.id })).pending.length, 0)
  await send(prod)
  assert.equal((await get()).pending.length, 0)
  await act('forgetIgnored')
  await send(prod)
  assert.equal((await get()).pending.length, 1)
  assert.equal((await act('approve', { id: p.id, token: one.token })).code, 'STALE')
  assert.equal((await act('approve', { id: p.id })).changed, true)
  await send(prod)
  assert.equal((await get()).pending.length, 0)
  assert.equal(readMemory(root).sections.length, 1)
})

test('只自动新建结构化条目，已存冲突进入审核，改动前生成历史，保护与过期版本拦截', async t => {
  const { root, act, config, send, get, write } = start(t)
  await config('mode', 'auto')
  assert.equal((await send(prod, '以后请用中文回答')).written, 1)
  assert.equal((await send('更正：生产环境支付超时改为10秒')).written, 0)
  const earlier = await get()
  const p = earlier.pending.find(p => p.title === expected.title)
  assert.equal(p.action, 'update')
  assert.equal(p.conflict, true)
  assert.match(p.before, /5 秒/)
  assert.match(p.body, /10秒/)
  const lock = locked => updateProjectSettings(root, { entryProtection: { title: p.title, locked, revision: readMemory(root).revision } })
  await lock(true)
  assert.equal((await get()).pending.find(x => x.id === p.id).reason, 'protected')
  assert.equal((await act('approve', { id: p.id })).code, 'BLOCKED')
  await lock(false)
  await write('其他主题', '已有新变化。')
  assert.equal((await act('approve', { id: p.id, revision: earlier.revision })).code, 'STALE')
  const applied = await act('approve', { id: p.id })
  assert.equal(applied.changed, true)
  assert.match(recallForTurn(root, expected.query).text, /10秒/)
  assert.ok(listHistory(root).length >= 1)
  assert.equal((await act('approve', { id: p.id })).code, 'STALE')
})

test('同一批互相矛盾的候选均不自动写入，跨环境独立，超过项目预算转审核', async t => {
  const { root, config, send, get } = start(t)
  await config('mode', 'auto')
  assert.equal((await send(prod, prod.replace('5 秒', '15 秒'))).written, 0)
  assert.ok((await get()).pending.every(p => p.competing))
  assert.equal((await send(prod.replace('生产环境', '测试环境'))).written, 1)
  await updateProjectSettings(root, { memoryLimitChars: 1 })
  assert.equal((await send('记住：数据库：PostgreSQL')).written, 0)
  assert.equal((await get()).stats.lastError, 'BUDGET')
  assert.equal(readMemory(root).sections.length, 1)
})

test('显式模式、项目停用、旧会话授权、损坏配置、状态损坏全部停止采集，可清空', async t => {
  const { root, config, send, turn, act, get } = start(t)
  await config('mode', 'auto')
  const queued = turn(prod)
  await config('mode', 'off')
  await config('mode', 'auto')
  assert.equal((await processTurns(root, [queued], 480)).code, 'SKIPPED')
  await updateProjectSettings(root, { captureMode: 'explicit' })
  await send('生产环境支付超时为 5 秒')
  assert.equal((await get()).pending.length, 0)
  await updateProjectSettings(root, { enabled: false })
  assert.equal(capturePolicy(root), null)
  assert.equal((await send(prod)).code, 'DISABLED')
  writeFileSync(projectSettingsPath(root), '{')
  assert.equal(capturePolicy(root), null)
  writeFileSync(learningPath(root), '{"mode":"auto"}')
  assert.equal((await get()).broken, true)
  assert.equal((await config('mode', 'auto')).code, 'BROKEN')
  assert.equal((await act('reset')).broken, false)
  assert.equal(existsSync(learningPath(root)), false)
})

test('删除项目同时移除学习私有数据，不影响其他项目，清空学习不删项目 Markdown', async t => {
  const { root, config, send, act, write } = start(t)
  await config('mode', 'review')
  await send(prod)
  await write('测试资料', '不变')
  const revision = readMemory(root).revision
  const other = mkdtempSync(join(root, 'other-'))
  assert.notEqual(learningPath(root), learningPath(other))
  assert.equal(capturePolicy(other), null)
  await act('reset')
  assert.equal(readMemory(root).revision, revision)
  await config('mode', 'review')
  const path = learningPath(root)
  assert.equal((await deleteProjectMemory(root)).ok, true)
  assert.equal(existsSync(path), false)
  assert.equal(capturePolicy(root), null)
})


test('跨会话蒸馏原文证据，单会话不合并，审批一次写入一条，测试环境不混入', async t => {
  const { root, config, act, turn, get } = start(t)
  await config('mode', 'review')
  await config('background', true)
  const retry = '记住：[生产环境] 支付重试次数：3 次'
  await processTurns(root, [turn(prod), turn(retry)], 480)
  assert.equal((await get()).pending.length, 2)
  await processTurns(root, [turn(retry, 'again', 's2'), turn(prod.replace('生产', '测试'), 'a', 's3')], 480)
  const merged = (await get()).pending.find(p => p.action === 'merge')
  assert.equal(merged.title, '生产环境 · 支付参数')
  assert.equal(merged.sessions, 2)
  assert.deepEqual(merged.sources, [prod, retry])
  assert.doesNotMatch(merged.body, /测试/)
  assert.equal(readMemory(root).exists, false)
  const approved = await act('approve', { id: merged.id })
  assert.equal(approved.pending.length, 1)
  assert.equal(approved.pending[0].appliesTo, '测试环境')
  assert.equal(readMemory(root).sections.length, 1)
  assert.match(readMemory(root).sections[0].body, /支付超时：5 秒\n- 支付重试次数：3 次/)
  await processTurns(root, [turn('更正：生产环境支付超时改为15秒')], 480)
  const update = (await get()).pending.find(p => p.action === 'update')
  assert.equal(update.title, merged.title)
  assert.match(update.body, /15秒\n- 支付重试次数：3 次/)
})

test('后台蒸馏只出草稿，优先保留受保护原件，审核删除前重新验证来源', async t => {
  const { root, act, write, get } = start(t)
  const body = '> 类型：决策｜适用：生产环境\n数据库：PostgreSQL'
  await write('规范', body)
  await write('副本', body)
  await write('测试', body.replace('生产', '测试'))
  await write('旧讨论', '> 类型：决策\n包管理器：pnpm\n本次测试通过：42/42\n包管理器：pnpm')
  await write('代码示例', '~~~\n支付超时：5秒\n支付超时：5秒\n~~~')
  await updateProjectSettings(root, { entryProtection: { title: '规范', locked: true, revision: readMemory(root).revision } })
  const before = readMemory(root)
  const scan = await act('distill')
  assert.deepEqual(scan.report.counts, { conflicts: 0, duplicates: 1, compact: 1, stale: 0, protected: 1, skipped: 0 })
  assert.equal(scan.pending.length, 2)
  assert.equal(readMemory(root).revision, before.revision)
  const remove = scan.pending.find(p => p.action === 'delete')
  assert.equal(remove.title, '副本')
  assert.deepEqual(remove.related, ['规范'])
  const compact = scan.pending.find(p => p.action === 'compact')
  assert.equal(compact.body, '> 类型：决策\n包管理器：pnpm')
  assert.ok((await act('approve', { id: compact.id })).changed)
  await write('规范', '数据库：SQLite')
  assert.equal((await get()).report.stale, true)
  assert.equal((await act('approve', { id: remove.id })).code, 'STALE')
  assert.ok(readMemory(root).sections.some(r => r.title === '副本'))
  await write('规范', body)
  const rerun = await act('distill')
  assert.equal(rerun.pending[0].title, '副本')
  assert.equal((await act('approve', { id: rerun.pending[0].id })).changed, true)
  assert.equal(readMemory(root).sections.length, 4)
  assert.equal(readMemory(root).sections.find(s => s.title === '规范').body, body)
  assert.ok(readMemory(root).sections.some(s => s.title === '测试'))
})

test('蒸馏与召回都隔离同条件矛盾值，短参数、非数值和大小写敏感内容不会误合并', async t => {
  const { root, write } = start(t)
  const tagged = (text, scope = '生产环境') => '> 类型：事实｜适用：' + scope + '\n' + text
  await write('数据库选型', tagged('数据库：SQLite'))
  await write('数据库规范', tagged('数据库使用 PostgreSQL'))
  await write('联调数据库', tagged('数据库：MySQL', '测试环境'))
  await write('支付参数', tagged('支付超时：5 秒'))
  await write('支付规范', tagged('支付超时设为15秒'))
  await write('标记一', '常量是 STRICT_MODE')
  await write('标记二', '常量是 strict_mode')
  const result = distill(readMemory(root), defaultProjectSettings())
  assert.equal(result.counts.conflicts, 2)
  assert.equal(result.counts.duplicates, 0)
  assert.equal(recallForTurn(root, expected.query).reason, 'conflict')
  assert.equal(recallForTurn(root, '生产环境数据库选型').reason, 'conflict')
  assert.match(recallForTurn(root, '测试环境数据库选型').text, /MySQL/)
})

test('质量评估测试首位、前三、反例、完整数字、适用环境与实际注入预算', async t => {
  const { root, write } = start(t)
  await write(expected.title, '> 类型：事实｜适用：生产环境\n支付超时：15 秒')
  const memory = readMemory(root)
  const suite = runSuite(memory, [makeCase(expected), makeCase({ ...expected, contains: '15 秒' }),
    makeCase({ negative: true, query: '支付超时是多少' }), makeCase({ negative: true, query: expected.query })])
  assert.deepEqual([suite.positive, suite.top1, suite.hit, suite.negative, suite.falsePositive, suite.passed], [2, 1, 1, 2, 1, 2])
  assert.equal(suite.results[0].passed, false)
  assert.equal(suite.results[1].rank, 1)
  assert.equal(runSuite(memory, [makeCase({ ...expected, contains: '' })], { budget: 10 }).results[0].reason, 'budget')
  for (const bad of [{}, null, { query: 'password=secret', negative: true }, { ...expected, negative: 1 },
    { ...expected, title: '接手' }, { ...expected, contains: 'a@foo.co' }]) assert.equal(makeCase(bad), null)
})

test('预演能阻止新误召回和旧结论退化，问题移除或评估关停后不继续拦截', async t => {
  const { root, config, act, send, get } = start(t)
  await config('mode', 'auto')
  await config('evaluation', true)
  const negative = { query: expected.query, negative: true }
  const result = await act('addCase', { case: negative })
  assert.equal(result.quality.passed, 1)
  assert.equal((await send(prod)).written, 0)
  assert.equal(readMemory(root).exists, false)
  const view = await get()
  assert.equal(view.stats.lastError, 'REGRESSION')
  const { id } = view.pending[0]
  for (const action of ['impact', 'approve']) {
    const blocked = await act(action, { id })
    assert.equal(blocked.code, 'REGRESSION')
    assert.deepEqual(blocked.regressed, [result.cases[0].id])
  }
  await act('removeCase', { id: result.cases[0].id })
  assert.equal((await act('approve', { id })).changed, true)
  await act('addCase', { case: expected })
  await send('更正：生产环境支付超时改为15秒')
  const edit = (await get()).pending[0]
  assert.equal((await act('approve', { id: edit.id })).code, 'REGRESSION')
  const runs = (await get()).runs
  await config('evaluation', false)
  assert.equal((await act('approve', { id: edit.id })).changed, true)
  assert.equal((await get()).runs.length, runs.length)
  await config('evaluation', true)
  const latest = await act('evaluate')
  assert.deepEqual(latest.runs.at(-1).regressed, [makeCase(expected).id])
})

test('已有验收题防止蒸馏删掉唯一命中标题，损坏的备份目录也会阻止改写', async t => {
  const { root, config, write, act } = start(t)
  await write('旧网关', '支付超时：5 秒')
  await write('新网关', '支付超时：5 秒')
  await config('evaluation', true)
  const draft = (await act('distill')).pending.find(p => p.action === 'delete')
  const query = draft.title
  const suite = await act('addCase', { case: { query, title: query } })
  assert.equal(suite.quality.passed, 1)
  assert.equal((await act('approve', { id: draft.id })).code, 'REGRESSION')
  await config('evaluation', false)
  const folder = join(root, '.projectmemory', 'history')
  rmSync(folder, { recursive: true, force: true })
  writeFileSync(folder, 'not a directory')
  assert.equal((await act('approve', { id: draft.id })).code, 'BACKUP_FAILED')
  assert.equal(readMemory(root).sections.length, 2)
})

test('跨日只比较相同测试题，历史最多30次，保留率按年龄分组，无原始对话', () => {
  const now = 100 * DAY
  const memory = { exists: true, revision: 'one', sections: [makeSection('网关', '> 类型：事实\n支付超时：5 秒', 'entry', 40 * DAY)] }
  const example = makeCase({ title: '网关', query: '支付超时', contains: '5 秒' })
  const state = { cases: [example], runs: [] }
  recordSuite(state, memory, {}, null, now)
  recordSuite(state, memory, {}, null, now + 1000)
  assert.equal(state.runs.length, 1)
  assert.equal(qualityIndicators(memory, now).stale, 1)
  const missing = { ...memory, revision: 'two', sections: [] }
  const delta = recordSuite(state, missing, {}, null, now + DAY)
  assert.deepEqual(delta.regressed, [example.id])
  state.cases = [makeCase({ ...example, query: '支付超时是什么' })]
  const changes = compareSuite(runSuite(memory, state.cases), delta)
  assert.equal(changes.compared, 0)
  for (let i = 0; i < 40; i++) recordSuite(state, memory, {}, null, now + (i + 2) * DAY)
  assert.equal(state.runs.length, 30)
  assert.doesNotMatch(JSON.stringify(state.runs), /支付超时|网关/)
  const cohorts = retention(memory, [
    { at: now - 31 * DAY, title: digest('网关'), body: digest(memory.sections[0].body) },
    { at: now - 8 * DAY, title: digest('网关'), body: digest('旧值') },
    { at: now - 8 * DAY, title: digest('已删除'), body: digest('旧值') },
    { at: now - DAY, title: digest('一日'), body: digest('新值') },
  ], now)
  assert.deepEqual(cohorts[0], { days: 7, total: 3, unchanged: 1, revised: 1, missing: 1 })
  assert.equal(cohorts[1].total, 1)
})


test('事实变动后直接修订期望值，旧结论不再阻止更正，修改题目不会虚报退化', async t => {
  const { act, send, config, get } = start(t)
  await config('mode', 'auto')
  await config('evaluation', true)
  await send(prod)
  const { cases: [old] } = await act('addCase', { case: expected })
  await send('更正：生产环境支付超时改为15秒')
  const { pending: [update] } = await get()
  assert.equal((await act('approve', { id: update.id })).code, 'REGRESSION')
  const edited = await act('editCase', { id: old.id, case: { ...expected, contains: '15秒' } })
  assert.equal(edited.quality.passed, 0)
  assert.notEqual(edited.cases[0].id, old.id)
  assert.equal(edited.runs.at(-1).compared, 0)
  assert.equal(edited.runs.at(-1).regressed.length, 0)
  assert.equal((await act('editCase', { id: old.id, case: expected })).code, 'STALE')
  const approved = await act('approve', { id: update.id })
  assert.equal(approved.quality.passed, 1)
  assert.equal(approved.evaluation, true)
  assert.deepEqual(approved.runs.at(-1).improved, [edited.cases[0].id])
})


test('自动处理逐项决策，跨字段按主题归纳；精确更正保留其他字段，歧义只问一句', async t => {
  const { root, send, config, get, act } = start(t)
  assert.equal((await get()).handling, 'smart')
  await config('mode', 'smart')
  await config('background', true)
  assert.equal((await send(prod)).written, 1)
  const title = '生产环境 · 支付参数'
  const body = () => readMemory(root).sections.find(s => s.title === title)?.body ?? ''
  assert.match(body(), /支付超时：5 秒/)
  assert.equal((await send('记住：[生产环境] 支付重试次数：3 次')).written, 1)
  assert.match(body(), /支付重试次数：3 次/)
  assert.equal((await send('更正：生产环境支付超时改为15秒')).written, 1)
  assert.match(body(), /15秒/)
  assert.match(body(), /支付重试次数：3 次/)
  assert.doesNotMatch(body(), /超时：5 秒/)
  const before = body()
  assert.equal((await send('生产环境支付超时为25秒')).written, 0)
  const review = await get()
  assert.equal(review.managed.questions.length, 1)
  assert.equal(review.managed.activity.length, 3)
  assert.equal(review.managed.activity[0].reason, 'correct')
  const question = review.managed.questions[0]
  assert.match(question.old, /15/)
  assert.match(question.options[0].value, /25/)
  const kept = await act('reject', { id: question.options[0].id, resolveSlot: true })
  assert.equal(kept.managed.questions.length, 0)
  assert.equal(body(), before)
  await send('生产环境支付超时为25秒')
  assert.equal((await get()).managed.questions.length, 0)
  await send('记住：[测试环境] 支付超时：1 秒')
  assert.equal(body(), before)
  assert.equal(readMemory(root).sections.length, 2)
})

test('自动记录可以逐条撤销，使用原快照恢复，不覆盖无关条目或手动修改', async t => {
  const { root, send, config, get, act, write } = start(t)
  await config('mode', 'smart')
  await send(prod)
  const initial = readMemory(root).sections[0]
  const first = (await get()).managed.activity[0]
  await send('更正：生产环境支付超时改为15秒')
  const change = (await get()).managed.activity[0]
  assert.equal(change.canUndo, true)
  await write('手工记录', '不受影响')
  assert.equal((await act('undo', { id: change.id })).ok, true)
  assert.equal(readMemory(root).sections.find(s => s.title === initial.title).body, initial.body)
  assert.equal(readMemory(root).sections.find(s => s.title === '手工记录').body, '不受影响')
  assert.equal((await act('undo', { id: change.id })).code, 'STALE')
  await write(initial.title, '人工改成新的内容')
  assert.equal((await act('undo', { id: first.id })).code, 'STALE')
  assert.equal(readMemory(root).sections.find(s => s.title === initial.title).body, '人工改成新的内容')
  await send('以后请用中文回答')
  const added = (await get()).managed.activity[0]
  assert.equal(added.action, 'add')
  assert.equal((await updateProjectSettings(root, { entryProtection: { title: added.title, locked: true, revision: readMemory(root).revision } })).ok, true)
  assert.equal((await act('undo', { id: added.id })).code, 'PROTECTED')
  assert.equal((await updateProjectSettings(root, { entryProtection: { title: added.title, locked: false, revision: readMemory(root).revision } })).ok, true)
  assert.equal((await act('undo', { id: added.id })).ok, true)
  assert.ok(!readMemory(root).sections.some(s => s.title === added.title))
  assert.equal((await send('以后请用中文回答')).written, 0, '撤销后不会立即重学')
})

test('自动模式也受验收题、条目保护和不确定性约束，逐条审核存量需要主动处理', async t => {
  const { root, send, config, get, act } = start(t)
  await config('mode', 'review')
  await send(prod)
  await config('handling', 'smart')
  assert.equal(readMemory(root).exists, false)
  assert.equal((await get()).managed.ready, 1)
  await act('process')
  assert.equal(readMemory(root).sections.length, 1)
  await config('evaluation', true)
  const { cases: [old] } = await act('addCase', { case: expected })
  assert.equal((await send('更正：生产环境支付超时改为15秒')).written, 0)
  assert.deepEqual((await get()).managed.regressions, [old.id])
  assert.match(readMemory(root).sections[0].body, /5 秒/)
  await act('editCase', { id: old.id, case: { ...expected, contains: '15秒' } })
  await act('process')
  assert.match(readMemory(root).sections[0].body, /15秒/)
  assert.equal((await updateProjectSettings(root, { entryProtection: { title: expected.title, locked: true, revision: readMemory(root).revision } })).ok, true)
  assert.equal((await send('更正：生产环境支付超时改为25秒')).written, 0)
  assert.match(readMemory(root).sections[0].body, /15秒/)
  await send('我可能以后会用 JavaScript', '临时默认改成法语', '如果接口版本为 5 呢？')
  assert.equal(readMemory(root).sections.length, 1)
})

test('无人审核的后台蒸馏只压缩完全重复行，保护人工补充的限定条件、独立原文和日志', async t => {
  const { root, send, config, get, write } = start(t)
  await write('流程', '- 项目使用 Vue\n- 项目使用 Vue\n- 仅适用开发环境')
  await write('手写一', '本项目使用同一套构建流程，必须先进行测试。')
  await write('手写二', '本项目使用同一套构建流程，必须先进行测试。')
  await write('受保护', '- 项目使用 Vue\n- 项目使用 Vue')
  assert.equal((await updateProjectSettings(root, { entryProtection: { title: '受保护', locked: true, revision: readMemory(root).revision } })).ok, true)
  await config('background', true)
  await send('请记住：语言是 Python')
  const sections = readMemory(root).sections
  assert.equal(sections.length, 4)
  assert.equal(sections.find(s => s.title === '受保护').body.split('\n').length, 2)
  assert.equal(sections.find(s => s.title === '流程').body, '- 项目使用 Vue\n- 仅适用开发环境')
  assert.equal((await get()).managed.activity[0].reason, 'compact')
})

