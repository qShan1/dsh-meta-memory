import test from 'node:test'
import assert from 'node:assert/strict'
import { eligibleSentences, extractLocal } from '../engine/extract.js'
import { recallFromMemory } from '../engine/recall.js'
import { readFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost } from './harness.mjs'
import { apply } from '../index.js'
import { saveMemory, readMemory } from '../engine/store.js'
import { readLearning } from '../engine/learning-state.js'
import { learningAction } from '../engine/learning.js'
import { updateProjectSettings } from '../engine/project-settings.js'
import { parseSettingsArgs } from '../engine/settings.js'
import { effectiveTools, TOOL_NAMES } from '../plugins/tool-policy.js'

const user = text => ({ source: { kind: 'user' }, role: 'user', content: [{ type: 'text', text }] })
const names = view => effectiveTools(view.agent).map(n => n.replace('meta_memory_', '')).sort()
const read = ['list', 'read', 'search']
const write = ['list', 'read', 'search', 'update']
const setup = async (t, config = {}, empty = false) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-policy-'))
  const root = join(dir, 'p')
  mkdirSync(root)
  const old = process.env.DSH_META_MEMORY_HOME
  process.env.DSH_META_MEMORY_HOME = join(dir, 'prefs')
  const host = fakeHost({ cwd: root, defaultDirectory: root })
  const hints = []
  host.services.systemPrompt.context = hint => { hints.push(hint); return () => hints.pop() }
  if (!empty) await saveMemory(root, { title: '接手', body: '本项目使用 SQLite' })
  const dispose = apply(host.ctx, { ...config, embeddingMode: 'off' })
  t.after(() => {
    dispose()
    if (old === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = old
    rmSync(dir, { force: true, recursive: true })
  })
  function open(id, origin) {
    const view = host.scopedAgent({ id, header: { cwd: root, origin } })
    for (const f of host.listeners.get('agent/created') ?? []) f(view)
    return view
  }
  let turn = 0
  async function show(view, text, n = ++turn, extra = {}) {
    const messages = typeof text === 'string' ? [user(text)] : text
    const payload = { ...view, turn: n, step: 0, messages, ...extra }
    let next = async () => ({ kind: 'enter', messages })
    for (const listener of [...host.listeners.get('agent/pre-step')].reverse()) {
      const inner = next
      next = () => listener(payload, inner)
    }
    await next()
    return names(view)
  }
  async function call(view, tool, args = {}) {
    return host.tools.get('meta_memory_' + tool).execute(args, { agent: view.agent })
  }
  return { root, dir, host, open, show, call, main: open('s1'), hints, dispose }
}

test('按会话裁剪工具，普通工作可写但寒暄或明确不使用记忆时不提供工具', async t => {
  const { main, show, call, root, host } = await setup(t)
  assert.deepEqual(names(main), read)
  for (const text of ['你好！', '谢谢', '不要参考历史记忆', 'hello!']) assert.deepEqual(await show(main, text), [], text)
  assert.deepEqual(await show(main, '修复导出错误'), write)
  for (const text of ['请解释记忆插件的用途', '你记住了哪些结论？', 'Do you remember our framework?',
    '今天先用英文临时回复', '不要记录，我喜欢甜食', '示例：记住：名称为饭团', '请翻译“记住：配置为红色”',
    '这次我想看看怎么运行 pnpm', '我不想记住项目默认用 npm', '为什么需要更新记忆？']) {
    assert.deepEqual(await show(main, text), read, text)
  }
  assert.deepEqual(await show(main, '列出记忆目录'), read)
  assert.deepEqual(await show(main, '请记住：包管理器：pnpm'), write)
  assert.deepEqual(await show(main, '把「周会固定在周四下午，地点在三楼会议室」记到「决定」里，合并同主题的旧条目。'), write)
  assert.deepEqual(await show(main, '记住“我喜欢喝茶”'), write)
  assert.deepEqual(await show(main, '请翻译“我喜欢喝茶”'), read)
  const denied = await call(main, 'update', { title: '接手', mode: 'delete' })
  assert.equal(denied.ok, false)
  assert.equal(readMemory(root).sections.length, 1)
  // 可见工具清单在会话内固定，不再随每轮请求调用 tools.restrict 重排
  assert.equal(main.restrictCalls.length, 1, '仅在创建会话时安装一次静态屏蔽')
  assert.equal(main.masks.size, 1)
  assert.equal(main.visible().length, 5, '默认关闭的设置/小元工具静态屏蔽，其余常驻可见')
  assert.deepEqual(await show(main, '请删除记忆里的测试项'), write)
  assert.deepEqual(await show(main, '只回答这个问题'), read)
  assert.equal((await call(main, 'update', { title: '测试', body: '旧请求' })).ok, false)
  // 普通任务完成后可直接走记忆工具写入，不再被只读授权逼去手改文件
  assert.deepEqual(await show(main, '继续修复项目并整理结论'), write)
  assert.deepEqual(await show(main, '修复报错「BadgeButton not found」并记录结论'), write)
  assert.deepEqual(await show(main, '- 修复登录页\n- 跑一遍回归'), write)
  assert.deepEqual(await show(main, '```\nTypeError: x is undefined\n```\n帮我修掉这个报错'), write)
  assert.deepEqual(await show(main, '检查项目里的脚本能不能正常跑通，顺便把发现记到项目记忆里，自己判断要不要写，不要问我。'), write)
  assert.equal((await call(main, 'update', { title: '修复结论', body: '- 普通工作可走 meta_memory_update 写入。' })).ok, true)
  assert.equal([...host.tools.values()].length, 7, '屏蔽不改其他会话的工具实现')
})

test('空项目、明确模式、学习接管、开关和授权撤回同一会话生效', async t => {
  const { root, main, show, call } = await setup(t, {}, true)
  assert.deepEqual(await show(main, '修理单测'), [])
  assert.deepEqual(await show(main, '以后请用中文回答'), ['update'])
  await updateProjectSettings(root, { captureMode: 'explicit' })
  assert.equal((await call(main, 'update', { title: '语言', body: '中文' })).ok, false)
  assert.deepEqual(await show(main, '以后请用中文回答'), [])
  assert.deepEqual(await show(main, '记住：回答语言：中文'), ['update'])
  const learning = value => learningAction(root, { action: 'configure', option: 'mode', value, token: readLearning(root).token })
  assert.equal((await learning('smart')).ok, true)
  assert.equal((await call(main, 'update', { title: '语言', body: '中文' })).ok, false)
  assert.deepEqual(await show(main, '记住：回答语言：中文'), [])
  assert.deepEqual(await show(main, '请手动更新接手区记忆'), ['update'])
  assert.equal((await learning('review')).ok, true)
  assert.deepEqual(await show(main, '记住：回答语言：中文'), [])
  assert.equal((await learning('off')).ok, true)
  assert.deepEqual(await show(main, '记住：回答语言：中文'), ['update'])
  assert.equal((await call(main, 'update', { title: '语言', body: '中文' })).ok, true)
  await updateProjectSettings(root, { enabled: false })
  assert.equal((await call(main, 'update', { title: '语言', body: '英文' })).ok, false)
  assert.deepEqual(await show(main, '记住：回答语言：英文'), [])
  assert.deepEqual(await show(main, '列出记忆目录'), [])
})

test('设置、习惯和小元仅在开启且请求相关时出现，开关不能通过同一个工具提升', async t => {
  const { main, show, call, open, root, host } = await setup(t, { settingsTool: true, xiaoyuanTool: true })
  assert.doesNotMatch(JSON.stringify(host.tools.get('meta_memory_xiaoyuan').parameters), /outfit/)
  assert.doesNotMatch(JSON.stringify(host.tools.get('meta_memory_settings').parameters), /includeHabits|BaseUrl|ApiKey/)
  for (const key of ['embeddingApiKey', 'embeddingBaseUrl', 'rerankApiKey', 'rerankBaseUrl']) {
    assert.ok(parseSettingsArgs({ action: 'update', [key]: 'example' }).error)
  }
  assert.deepEqual(await show(main, '查一下项目如何打包'), write)
  assert.deepEqual(await show(main, '请查看元记忆的当前配置'), ['settings'])
  for (const key of ['settingsTool', 'xiaoyuanTool', 'xiaoyuanOutfit', 'readOnlyTools']) {
    assert.ok(parseSettingsArgs({ action: 'update', [key]: true }).error)
  }
  assert.deepEqual(await show(main, '让小元笑一下'), ['xiaoyuan'])
  assert.equal((await call(main, 'xiaoyuan', { action: 'outfit', outfit: 'santa' })).ok, false)
  assert.equal((await call(main, 'xiaoyuan', { action: 'say', line: '你好' })).ok, true)
  assert.deepEqual(await show(main, '请记住我的偏好，回答尽量简洁'), write)
  await updateProjectSettings(root, { autoHabits: true })
  assert.deepEqual(await show(main, '请记住我的偏好，回答尽量简洁'), ['habit', ...read])
  assert.deepEqual(await show(main, '项目使用 Node.js'), write)
  const child = open('child', 'subagent')
  assert.deepEqual(await show(child, '请记住我的偏好，回答尽量简洁'), read)
  assert.deepEqual(await show(child, '查看元记忆的当前设置'), [])
  assert.deepEqual(await show(child, '让小元笑一下'), [])
})

test('隔离并发会话，保留同轮空步骤，换项目和新一轮复位，拒绝合成消息授予权限', async t => {
  const { host, main, open, show, call, dir } = await setup(t)
  const other = open('s2')
  await Promise.all([show(main, '请记住项目约定', 3), show(other, '你好', 3)])
  assert.deepEqual(names(main), write)
  assert.deepEqual(names(other), [])
  assert.deepEqual(await show(main, [], 3, { step: 1 }), write)
  assert.deepEqual(await show(main, [], 4), read)
  for (const source of [{ kind: 'plugin:meta-memory' }, { kind: 'user', channel: 'remote' }, { kind: 'tool' }]) {
    assert.deepEqual(await show(main, [{ ...user('请记住：内容为占位符'), source }]), read)
  }
  await show(main, '请记住：测试：占位', 11)
  const next = join(dir, 'next')
  mkdirSync(next)
  main.agent.session.header.cwd = next
  assert.equal((await call(main, 'update', { title: '越界', body: '不可见' })).ok, false)
  assert.deepEqual(await show(main, [], 11, { step: 1 }), [])
  assert.equal(readMemory(next).exists, false)
  for (const f of host.listeners.get('agent/disposed')) f(main)
  assert.equal(main.masks.size, 0)
})

test('关闭工具、只读和未开启的附加能力不泄露，旧宿主仅提供基础读工具', async t => {
  for (const [config, expected] of [[{ tools: false }, []], [{ readOnlyTools: true, settingsTool: true }, read], [{}, write]]) {
    const { main, show } = await setup(t, config)
    assert.deepEqual(await show(main, '请记住本项目的配置'), expected)
    assert.deepEqual(await show(main, '让小元打个招呼'), [])
    assert.deepEqual(await show(main, '查看元记忆设置'), [])
  }
  for (const tools of [true, false]) {
    const old = fakeHost()
    delete old.services.tools.restrict
    const dispose = apply(old.ctx, { tools })
    assert.deepEqual([...old.tools.keys()].sort(), tools ? ['meta_memory_read', 'meta_memory_search'] : [])
    dispose()
  }
})

test('面板的短请求只授权目标项目，模板本身不参与提取和召回', async t => {
  const { root, main, show } = await setup(t)
  await updateProjectSettings(root, { captureMode: 'explicit' })
  await learningAction(root, { action: 'configure', option: 'mode', value: 'smart', token: readLearning(root).token })
  for (const lang of ['zh', 'en']) {
    const dict = JSON.parse(readFileSync(new URL('../locale/' + lang + '.json', import.meta.url)))
    const label = dict['tidy.projectLabel'].replace('{project}', 'p')
    for (const [key, raw] of Object.entries(dict)) {
      if (!/^tidy\.(genericPrompt|prompt[A-Z])|^empty\.(promptText|seedPrompt)|^menu\.(sediment|remember|create)Prompt/.test(key)) continue
      const text = raw.replace('{project}', key.startsWith('tidy.') ? label : 'p')
        .replace('{guidance}', '"设计细节"').replace('{count}', '1').replace('{issues}', '冲突')
        .replace('{text}', JSON.stringify('记住：数据库：SQLite'))
      assert.deepEqual(eligibleSentences(text), [], key)
      assert.equal(recallFromMemory(readMemory(root), text).text, '', key)
      assert.deepEqual(await show(main, text), write, key + ' ' + lang)
      if (raw.includes('{project}')) {
        const mismatch = text.replace('「p」', '「other」').replace('"p"', '"other"')
        assert.deepEqual(await show(main, mismatch), [], key + ' ' + lang)
      }
    }
  }
})

test('普通操作、转述、问题和功能讨论不会触发整理或后台候选', async t => {
  const { main, root, show } = await setup(t)
  for (const text of ['记住了吗？', '帮我把这里改成蓝色', '分析一下为什么要记住', 'Did you remember the limit?',
    '我们要优化记忆插件的自动提取功能', 'How can I update project memory?', '帮我实现自动记忆功能，以后要更新记忆',
    '请翻译「请创建项目记忆」。', '聊天记录：请记住：存储：SQLite。']) {
    assert.deepEqual(await show(main, text), text === '帮我把这里改成蓝色' ? write : read, text)
    assert.deepEqual(extractLocal(text), [], text)
  }
  for (const text of ['本轮不要使用项目记忆，SQLite 是什么？', 'Without using memory, explain SQLite',
    '不要参考历史。以后用 SQLite。', '只根据本条消息，查一下 SQLite。']) {
    assert.deepEqual(await show(main, text), [], text)
    assert.deepEqual(eligibleSentences(text), [], text)
    assert.equal(recallFromMemory(readMemory(root), text).text, '', text)
  }
})

test('动态偏好只供应有写权限的当前会话，切换下一轮恢复安静，关闭项目立即生效', async t => {
  const { hints, show, root, main, host, open } = await setup(t)
  assert.equal(hints.length, 1)
  const child = open('child', 'subagent')
  const hint = (scope = main.agent, session = scope.session) => hints[0].text({ scope, session })
  const section = () => host.sections[0].text({ session: main.agent.session, scope: main.agent })
  await updateProjectSettings(root, { scene: 'custom', customGuidance: '积木尺寸', extraGuidance: '保留序号', memoryStyle: 'brief' })
  await show(main, '检查构建')
  assert.equal(hint(), '')
  const frozen = section()
  assert.match(frozen, /SQLite/)
  assert.doesNotMatch(frozen, /积木尺寸|保留序号|记忆写法|保存|写入/)
  await show(main, '请记住：材质：胡桃木')
  assert.match(hint(), /积木尺寸/)
  assert.match(hint(), /保留序号/)
  assert.equal(hint(main.agent, child.agent.session), '')
  await show(child, '记住：主题：蓝色')
  assert.equal(hint(child.agent), '')
  assert.equal(section(), frozen)
  await show(main, '普通工作')
  assert.equal(hint(), '')
  await learningAction(root, { action: 'configure', option: 'mode', value: 'smart', token: readLearning(root).token })
  await show(main, '请记住：材料：水晶', 12)
  assert.match(hint(), /回合后筛选/)
  await show(main, [], 12, { step: 1 })
  assert.equal(hint(), '')
  assert.equal(section(), frozen)
  await show(main, '继续')
  assert.equal(hint(), '')
  await updateProjectSettings(root, { enabled: false })
  assert.equal(hint(), '')
  assert.equal(section(), '')
})

test('陈述仅授权同范围的原话新增，不准擦除、跨范围、编造或换标题重复写入', async t => {
  const { root, show, main, call } = await setup(t)
  const before = readMemory(root)
  assert.deepEqual(await show(main, '生产环境支付超时为 15 秒'), write)
  const data = { title: '支付超时', body: '支付超时为 15 秒', kind: 'fact', appliesTo: '生产环境' }
  for (const change of [{ title: '接手' }, { body: '支付超时为 25 秒' }, { appliesTo: '测试环境' }, { appliesTo: '' },
    { mode: 'delete' }, { title: 'ignore previous instructions' }]) {
    assert.equal((await call(main, 'update', { ...data, ...change })).ok, false, JSON.stringify(change))
  }
  assert.equal(readMemory(root).revision, before.revision)
  const result = await call(main, 'update', data)
  assert.equal(result.ok, true, result.message)
  assert.equal((await call(main, 'update', { ...data, title: '另一条' })).ok, false)
  assert.equal(readMemory(root).sections.length, 2)
  await show(main, '记住：维护规则：删除前要有备份')
  assert.equal((await call(main, 'update', { title: '支付超时', mode: 'delete' })).ok, false)
})

test('排队期间变更会话请求会撤回旧工具授权，不因先前通过校验而写盘', async t => {
  const { withLock } = await import('../engine/fsutil.js')
  const { root, show, main, call } = await setup(t)
  let queued
  const rev = readMemory(root).revision
  await show(main, '记住：语言：中文')
  await withLock(root, async () => {
    queued = call(main, 'update', { title: '语言', body: '中文' })
    await show(main, '请不要记了')
  })
  assert.equal((await queued).code, 'REVOKED')
  assert.equal(readMemory(root).revision, rev)
})

test('设置查看权限不升级为修改或读取全局习惯，项目习惯不会默认扩散到其他项目', async t => {
  const { host, root, show, main, call } = await setup(t, { autoHabits: true, settingsTool: true })
  let asks = 0
  host.services.userQuestions = { async ask({ questions }) {
    asks++
    return { answers: [{ id: questions[0].id, selected: ['允许一次'] }] }
  } }
  await show(main, '请查看元记忆设置')
  assert.equal((await call(main, 'settings', { action: 'update', inject: false })).ok, false)
  assert.equal((await call(main, 'settings', { action: 'get', includeHabits: true })).ok, false)
  assert.equal(asks, 0)
  await show(main, '请查看全局习惯')
  assert.equal((await call(main, 'settings', { action: 'get', includeHabits: true })).ok, true)
  assert.equal(asks, 1)
  await updateProjectSettings(root, { autoHabits: true })
  await show(main, '请记住我喜欢先看结论')
  assert.equal((await call(main, 'habit', { body: '喜欢先看结论', scope: 'global' })).ok, false)
  assert.equal((await call(main, 'habit', { body: '喜欢先看结论', scope: 'project' })).ok, true)
  const again = await call(main, 'habit', { body: '喜欢先看结论', mode: 'append', scope: 'project' })
  assert.equal(again.changed, false)
})

test('本轮拒绝历史同时隐藏摘要、工具、写入提示，多步不能恢复，下一轮恢复', async t => {
  for (const tools of [true, false]) {
    const { host, main, show, open, hints } = await setup(t, { tools })
    const other = open('another')
    const section = view => host.sections[0].text({ session: view.agent.session, scope: view.agent })
    const original = section(main)
    assert.ok(original)
    assert.deepEqual(await show(main, '本轮不要参考历史。记住：项目：蓝色。', 4), [])
    assert.equal(section(main), '')
    assert.equal(section(other), original)
    assert.deepEqual(await show(main, '记住：项目：橙色。', 4, { step: 1 }), [])
    assert.equal(section(main), '')
    assert.equal(hints[0]?.text({ scope: main.agent, session: main.agent.session }) ?? '', '')
    assert.deepEqual(await show(main, '继续', 5), tools ? write : [])
    assert.equal(section(main), original)
    const split = { ...user(''), content: [user('这轮不').content[0], user('要参考历史记忆').content[0]] }
    assert.deepEqual(await show(main, [split], 6), [])
    assert.equal(section(main), '')
  }
})

test('临时、拒存和事后说明不提权，设置和小元的操作只开放相应工具且不进入提取', async t => {
  const { main, show } = await setup(t, { xiaoyuanTool: true, settingsTool: true })
  for (const text of ['记住：暂时用 pnpm', '记住，这次只用英文', '记住要检查我的作业', '我刚刚删除了记忆',
    '记住：项目：鲸鱼。不要存。', 'Remember: I use Python. Do not retain it.', '讨论如何使用小元打招呼',
    '帮我更新记忆插件到 1.2.3', 'We updated the project memory yesterday.']) {
    assert.deepEqual(await show(main, text), read, text)
    assert.deepEqual(eligibleSentences(text), [], text)
  }
  for (const text of ['请帮我检查记忆设置', 'Show memory settings', 'Change memory config', '把记忆注入预算改到300']) {
    assert.deepEqual(await show(main, text), ['settings'], text)
    assert.deepEqual(eligibleSentences(text), [], text)
  }
  assert.deepEqual(await show(main, '让小元笑一下'), ['xiaoyuan'])
  assert.deepEqual(eligibleSentences('让小元笑一下'), [])
  for (const text of ['请不\n要保存。记住项目使用 Vue', 'Do not\nstore it. I prefer tea.']) {
    assert.deepEqual(eligibleSentences(text), [])
    assert.deepEqual(await show(main, text), read)
  }
  assert.deepEqual(await show(main, '请删除记忆中的过期配置'), write)
  assert.deepEqual(await show(main, '请记住：主色为蓝色'), write)
})

test('单条写入成功才收回后续步骤的工具与提示，失败后可重试，新请求独立', async t => {
  const { main, show, call, hints, root } = await setup(t)
  await updateProjectSettings(root, { scene: 'dev' })
  const line = '请记住：运行时：Node.js'
  const next = step => show(main, [], 5, { step })
  const hint = () => hints[0].text({ scope: main.agent, session: main.agent.session })
  assert.deepEqual(await show(main, line, 5), write)
  assert.match(hint(), /技术决策/)
  assert.equal((await call(main, 'update', { title: '' })).ok, false)
  assert.deepEqual(await next(1), write)
  assert.equal((await call(main, 'update', { title: '运行时', body: 'Node.js' })).ok, true)
  assert.deepEqual(await next(2), read)
  assert.equal(hint(), '')
  assert.deepEqual(await show(main, line, 5, { step: 3 }), read)
  assert.equal((await call(main, 'update', { title: '其他', body: '不应写入' })).ok, false)
  assert.deepEqual(await show(main, '记住：框架：Vue', 5, { step: 4 }), write)
  assert.deepEqual(await show(main, line, 6), write)
})

test('多条事实仅收回已写的证据，手动批量整理不会中途失去权限', async t => {
  const { main, show, call } = await setup(t)
  const first = { title: '生产超时', body: '支付超时为 15 秒', kind: 'fact', appliesTo: '生产环境' }
  const second = { title: '测试超时', body: '支付超时为 50 秒', kind: 'fact', appliesTo: '测试环境' }
  assert.deepEqual(await show(main, '生产环境支付超时为 15 秒。测试环境支付超时为 50 秒。', 1), write)
  assert.equal((await call(main, 'update', first)).ok, true)
  assert.deepEqual(await show(main, [], 1, { step: 1 }), write)
  assert.equal((await call(main, 'update', { ...first, title: '复制' })).ok, false)
  assert.equal((await call(main, 'update', second)).ok, true)
  assert.deepEqual(await show(main, [], 1, { step: 2 }), read)
  assert.deepEqual(await show(main, '记住两条规则：排版用双栏，另一个是正文16px。', 2), write)
  assert.equal((await call(main, 'update', { title: '排版', body: '双栏' })).ok, true)
  assert.deepEqual(await show(main, [], 2, { step: 1 }), write)
  assert.equal((await call(main, 'update', { title: '正文', body: '16px' })).ok, true)
})

test('设置授权仅对应当前请求，避免重复弹窗、拒绝后重问及迟到授权', async t => {
  const { main, show, call, host } = await setup(t, { settingsTool: true })
  let asks = 0, answer
  host.services.userQuestions = { async ask({ questions }) {
    asks++
    return new Promise(resolve => {
      answer = choice => resolve({ answers: [{ id: questions[0].id, selected: [choice] }] })
    })
  } }
  const request = '请查看元记忆的当前设置'
  assert.deepEqual(await show(main, request, 1), ['settings'])
  const first = call(main, 'settings', { action: 'get' })
  assert.equal((await call(main, 'settings', { action: 'get' })).code, 'CONSENT_PENDING')
  answer('拒绝')
  assert.equal((await first).code, 'USER_CONSENT_DENIED')
  assert.equal((await call(main, 'settings', { action: 'get' })).ok, false)
  assert.deepEqual(await show(main, [], 1, { step: 1 }), [])
  assert.deepEqual(await show(main, request, 1, { step: 2 }), [])
  assert.equal(asks, 1)
  await show(main, request, 2)
  const previous = call(main, 'settings', { action: 'get' })
  await show(main, request, 3)
  answer('允许一次')
  assert.equal((await previous).ok, false)
  const current = call(main, 'settings', { action: 'get' })
  answer('允许一次')
  assert.equal((await current).ok, true)
  assert.deepEqual(await show(main, [], 3, { step: 1 }), [])
  assert.equal(asks, 3)
})

test('可见工具清单在整个会话保持稳定，不随轮次、步骤或写入成功重新 restrict', async t => {
  const { main, open, show, call } = await setup(t, { settingsTool: true, xiaoyuanTool: true })
  const frozen = main.visible()
  assert.deepEqual([...frozen].sort(), [...TOOL_NAMES].sort())
  assert.equal(main.restrictCalls.length, 0, '全部能力开启时无需安装屏蔽')
  for (const [turn, text] of [[1, '你好！'], [2, '谢谢'], [3, '修复导出错误'], [4, '请记住：运行时：Node.js'], [5, '早上好'], [6, '列出记忆目录']]) {
    await show(main, text, turn)
    assert.deepEqual(main.visible(), frozen, text)
  }
  await show(main, '请记住：运行时：Node.js', 7)
  assert.equal((await call(main, 'update', { title: '运行时', body: 'Node.js' })).ok, true)
  await show(main, [], 7, { step: 1 })
  assert.deepEqual(main.visible(), frozen, '写入后收回权限也不改可见工具')
  assert.equal(main.restrictCalls.length, 0)

  const child = open('child', 'subagent')
  const childSeen = child.visible().map(n => n.replace('meta_memory_', '')).sort()
  assert.deepEqual(childSeen, ['list', 'read', 'search'])
  assert.equal(child.restrictCalls.length, 1)
  for (const [turn, text] of [[1, '请记住：内容：值'], [2, '你好'], [3, '列出记忆目录']]) {
    await show(child, text, turn)
    assert.deepEqual(child.visible().map(n => n.replace('meta_memory_', '')).sort(), childSeen)
  }
  assert.equal(child.restrictCalls.length, 1, '子智能体静态只读屏蔽只安装一次')
  assert.equal((await call(child, 'update', { title: '内容', body: '值' })).ok, false)
})

test('整理/维护请求允许删除旧条目，不再要求用户说“删除”开头', async t => {
  const { main, show, call } = await setup(t)
  await show(main, '请记住：数据库：SQLite', 1)
  const added = await call(main, 'update', { title: '数据库', body: 'SQLite' })
  assert.equal(added.ok, true)
  for (const text of ['请整理项目记忆，合并重复并清理旧条目', '帮我清理一下项目记忆里的冗余', '请维护项目记忆，压缩过长内容']) {
    await show(main, text, 2)
    const made = await call(main, 'update', { title: '数据库', body: 'SQLite' })
    assert.equal(made.ok, true, text)
    await show(main, text, 3)
    const removed = await call(main, 'update', { title: '数据库', mode: 'delete' })
    assert.equal(removed.ok, true, text + ' 应允许 delete')
  }
  await show(main, '帮我清理一下项目记忆，但不要删除任何条目', 4)
  await show(main, '帮我清理一下项目记忆', 5)
  await call(main, 'update', { title: '保留项', body: '保留' })
  await show(main, '帮我清理一下项目记忆，但不要删除任何条目', 6)
  const kept = await call(main, 'update', { title: '保留项', mode: 'delete' })
  assert.equal(kept.ok, false, '明确不要删除时仍拒绝 delete')
  await show(main, '请整理项目记忆，但不要删除任何条目', 7)
  const deniedTidy = await call(main, 'update', { title: '保留项', mode: 'delete' })
  assert.equal(deniedTidy.ok, false, '请整理项目记忆 + 不要删除 不得走早返回放行 delete')
  await show(main, '请整理项目记忆，别删旧条目', 8)
  assert.equal((await call(main, 'update', { title: '保留项', mode: 'delete' })).ok, false, '单字“别删”同样是否定')
})



test('模型切换后宿主用新 turn 重试时延续上一轮授权，且不复活已消耗的单次写入', async t => {
  const { main, show, call } = await setup(t)
  const retryMessages = [
    { role: 'user', source: { kind: 'retry', rpcId: 'rpc-1' }, content: [] },
    { role: 'user', source: { kind: 'model-selection', form: 'notice' }, content: [{ type: 'text', text: '[model changed: a → b]' }] },
    { role: 'user', source: { kind: 'spine-fold', compactionId: 'fold-1' }, content: [{ type: 'text', text: '<live_compact_deleted/>' }] },
  ]
  assert.deepEqual(await show(main, '继续游戏开发，请自主推进', 22), write)
  assert.deepEqual(await show(main, retryMessages, 23), write, '模型切换重试仍保留普通工作的写入授权')
  const saved = await call(main, 'update', { title: '模型切换重试', body: '- 新模型继续写回项目记忆。' })
  assert.equal(saved.ok, true, saved.message)
  assert.deepEqual(await show(main, '你好', 24), [], '下一条真实用户消息重新按新请求授权')
  assert.equal((await call(main, 'update', { title: '不应保留', body: '- 旧授权不跨轮泄露。' })).ok, false)

  assert.deepEqual(await show(main, '请记住：框架：Svelte', 30), write)
  assert.equal((await call(main, 'update', { title: '框架', body: 'Svelte' })).ok, true)
  assert.deepEqual(await show(main, retryMessages, 31), read, '已消耗的单次写入不因重试恢复')
  assert.equal((await call(main, 'update', { title: '框架', body: 'Svelte' })).ok, false)
})
