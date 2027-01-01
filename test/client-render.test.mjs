// 客户端行为测试：真实渲染组件并触发交互，验证重构后的拆分函数与关键交互契约。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createClientHooks } from './helpers/client-hooks.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

function createHarness(overrides = {}, env = {}) {
  const clipboard = []
  let mod = null
  const sandbox = {
    window: {
      __ModuleLoader__: { load(definition) { mod = definition } },
      addEventListener() {},
      removeEventListener() {},
    },
    console,
    URLSearchParams,
    AbortController,
    setTimeout: () => 0,
    clearTimeout: () => {},
    navigator: { clipboard: { writeText: async (text) => { clipboard.push(text) } } },
    fetch: env.fetch ?? (() => { throw new Error('测试中不应请求网络') }),
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {}, setAttribute() {}, select() {}, style: {} }),
      head: { appendChild() {} },
      body: { appendChild() {}, removeChild() {} },
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => null,
    },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(mod !== null)

  const hooks = createClientHooks(overrides)
  const react = hooks.react
  const plugin = mod.factory(() => react)
  const registrations = []
  const ctx = {
    effect: () => () => {},
    layout: { selectPanel() {} },
    locale: {
      register: () => () => {},
      bind: () => (key) => key,
      getSnapshot: () => ({ active: 'zh', revision: 0, locales: [] }),
      setLocale() {},
    },
    slots: {
      inject: (_name, fn) => { const result = fn(); return typeof result === 'function' ? result : () => {} },
      register: (options, component) => { registrations.push({ options, component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  const view = registrations.find((entry) => entry.options.name === 'conversation.view').component
  const t = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const render = (props = {}) => hooks.mount(view, { t, sessionId: 'sess-1', workspace: 'E:/demo/project', ...props })
  return {
    clipboard,
    render,
    find: hooks.find,
    text: hooks.text,
  }
}

function emptyOverview(scene, customGuidance = '') {
  return {
    ok: true,
    revision: 'rev-empty',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'ready',
    handoff: '',
    tree: { exists: false, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0 },
    projectSettings: { version: 1, enabled: true, scene, customGuidance, exists: true },
    habits: { exists: false, chars: 0, updatedAt: 0 },
    rules: {
      global: { scope: 'global', path: 'C:/Users/demo/.dsh/AGENTS.md', exists: true, chars: 8, lines: 1, content: '# 全局规则' },
      project: { scope: 'project', path: 'E:/demo/project/AGENTS.md', exists: false, chars: 0, lines: 0, content: '' },
    },
  }
}

function mountPanel(overview) {
  const harness = createHarness({ Panel: { tab: 'overview', overview, loading: false } })
  const tree = harness.render()
  return { harness, tree }
}

test('空项目复制提示：按项目场景读取并写入对应提示词文案', async () => {
  const cases = [
    ['dev', '', 'empty.promptTextDev'],
    ['chat', '', 'empty.promptTextChat'],
    ['general', '', 'empty.promptText'],
    ['custom', '只记接口命令', 'empty.promptTextCustom'],
  ]
  for (const [scene, guidance, expectedKey] of cases) {
    const { harness, tree } = mountPanel(emptyOverview(scene, guidance))
    const buttons = harness.find(tree, (node) => node.type === 'button' && harness.text(node.children).includes('empty.copyPrompt'))
    assert.equal(buttons.length, 1, `${scene} 场景空项目提供复制提示词按钮`)
    await buttons[0].props.onClick()
    assert.equal(harness.clipboard.length, 1, `${scene} 场景复制成功写入剪贴板`)
    assert.ok(harness.clipboard[0].includes(expectedKey), `${scene} 场景使用 ${expectedKey}`)
    if (scene === 'custom') assert.ok(harness.clipboard[0].includes('只记接口命令'), '自定义场景携带补充重点')
  }
})

test('概览写后检查卡：显示标题、摘要与问题列表，提供知道了按钮', () => {
  const overview = {
    ...emptyOverview('general'),
    handoff: '- 下一步',
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: Date.now(),
      sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: Date.now() }],
    },
    postWriteCheck: {
      pending: 0,
      id: 'pwc-1',
      checkedAt: Date.now(),
      titles: ['条目一'],
      issues: [{ code: 'write_warning', label: '写入提醒', message: '「条目一」还没有类型标记' }],
      notifiedAt: 0,
    },
  }
  const harness = createHarness({ Panel: { tab: 'overview', overview, loading: false } })
  const tree = harness.render()
  const card = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-post-write-check'))[0]
  assert.ok(card, '有写后检查结果时显示写后检查卡')
  const text = harness.text(card)
  assert.ok(text.includes('pwc.title'), '卡片显示标题')
  assert.ok(text.includes('「条目一」还没有类型标记'), '卡片列出检查发现的问题')
  const dismiss = harness.find(card, (node) => node.type === 'button' && harness.text(node.children).includes('pwc.dismiss'))
  assert.equal(dismiss.length, 1, '提供「知道了」按钮')

  // 没有写后检查结果时不显示卡片
  const empty = createHarness({ Panel: { tab: 'overview', overview: { ...emptyOverview('general'), postWriteCheck: null }, loading: false } })
  const emptyTree = empty.render()
  assert.equal(empty.find(emptyTree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-post-write-check')).length, 0)
})

test('概览规则卡片：默认收起，点击查看/编辑后再展开，取消后回到收起状态', () => {
  const overview = {
    ...emptyOverview('general'),
    handoff: '- 下一步',
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: Date.now(),
      sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: Date.now() }],
    },
    rules: {
      global: { scope: 'global', path: 'C:/Users/demo/.dsh/AGENTS.md', exists: true, chars: 8, lines: 1, content: '# 全局规则' },
      project: { scope: 'project', path: 'E:/demo/project/AGENTS.md', exists: true, chars: 12, lines: 2, content: '# 项目规则\n只记接口命令' },
    },
  }
  const harness = createHarness({ Panel: { tab: 'overview', overview, loading: false } })
  let tree = harness.render()
  const selectCard = () => harness.find(tree, (node) => node.props?.className?.includes('fm-rules-card'))[0]
  const selectReveal = () => harness.find(selectCard(), (node) => node.props?.className === 'fm-rule-reveal')[0]
  assert.equal(selectReveal().props['data-open'], 'false', '规则详情默认收起')
  assert.equal(harness.find(selectCard(), (node) => node.type === 'textarea').length, 0, '默认不展示编辑框')

  const showButton = harness.find(selectCard(), (node) => node.type === 'button' && harness.text(node.children).includes('settings.rulesShow'))[0]
  assert.ok(showButton, '存在查看规则按钮')
  showButton.props.onClick()
  tree = harness.render()
  assert.equal(selectReveal().props['data-open'], 'true', '点击查看后展开')
  assert.ok(harness.text(selectCard()).includes('# 项目规则'), '展开后显示项目规则内容')
  assert.equal(harness.find(selectCard(), (node) => node.type === 'textarea').length, 0, '查看模式不进入编辑')

  const editButton = harness.find(selectCard(), (node) => node.type === 'button' && harness.text(node.children).includes('settings.rulesEdit'))[0]
  assert.ok(editButton, '存在编辑规则按钮')
  editButton.props.onClick()
  tree = harness.render()
  const textarea = harness.find(selectCard(), (node) => node.type === 'textarea')[0]
  assert.ok(textarea, '点击编辑后出现编辑框')
  assert.equal(textarea.props.value, '# 项目规则\n只记接口命令', '编辑框带出当前规则内容')
  assert.equal(selectReveal().props['data-open'], 'true', '编辑时保持展开')

  const cancelButton = harness.find(selectCard(), (node) => node.type === 'button' && harness.text(node.children).includes('action.cancel'))[0]
  assert.ok(cancelButton, '编辑态提供取消按钮')
  cancelButton.props.onClick()
  tree = harness.render()
  assert.equal(selectReveal().props['data-open'], 'false', '取消编辑后收起')
  assert.equal(harness.find(selectCard(), (node) => node.type === 'textarea').length, 0, '取消编辑后移除编辑框')
})
test('概览采用热力图：按天渲染格子与提示，无数据时显示空说明，不写库不请求网络', () => {
  const cells = [
    { date: '2026-01-01', adopted: 0, rejected: 0, total: 0 },
    { date: '2026-01-02', adopted: 2, rejected: 1, total: 3 },
    { date: '2026-01-03', adopted: 0, rejected: 1, total: 1 },
    { date: '2026-01-04', adopted: 1, rejected: 0, total: 1 },
  ]
  const overview = {
    ...emptyOverview('general'),
    handoff: '- 下一步',
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: 1700000000000,
      sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: 1700000000000 }],
    },
    usageFeedback: { weeks: 1, days: 4, start: '2026-01-01', end: '2026-01-04', cells, totalAdopted: 3, totalRejected: 2, activeDays: 3 },
  }
  const harness = createHarness({ Panel: { tab: 'overview', overview, loading: false } })
  const tree = harness.render()
  const card = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-feedback-heat'))[0]
  assert.ok(card, 'overview.usageFeedback 存在时渲染采用热力图卡')
  const heatCells = harness.find(card, (node) => node.props?.className === 'fm-heat-cell' && typeof node.props?.['aria-label'] === 'string')
  assert.equal(heatCells.length, 4, '按天渲染热力图格子')
  assert.equal(heatCells[0].props['data-level'], 'none')
  assert.equal(heatCells[1].props['data-level'], 'mixed')
  assert.equal(heatCells[2].props['data-level'], 'rejected')
  assert.equal(heatCells[3].props['data-level'], 'adopted')
  assert.ok(heatCells[1].props.title.includes('feedbackHeat.cell') && heatCells[1].props.title.includes('2026-01-02'), '格子悬停提示日期与次数')
  const text = harness.text(card)
  assert.ok(text.includes('feedbackHeat.title') && text.includes('feedbackHeat.summary'))
  assert.equal(text.includes('feedbackHeat.empty'), false, '有数据时不显示空说明')

  const zeroOverview = {
    ...emptyOverview('general'),
    handoff: '- 下一步',
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: 1700000000000,
      sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: 1700000000000 }],
    },
    usageFeedback: { weeks: 1, days: 4, start: '2026-01-01', end: '2026-01-04', cells: cells.map((cell) => ({ ...cell, adopted: 0, rejected: 0, total: 0 })), totalAdopted: 0, totalRejected: 0, activeDays: 0 },
  }
  const zero = createHarness({ Panel: { tab: 'overview', overview: zeroOverview, loading: false } })
  const zeroText = zero.text(zero.find(zero.render(), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-feedback-heat'))[0])
  assert.ok(zeroText.includes('feedbackHeat.empty'), '近 4 周无反馈时显示空说明')

  const plain = createHarness({ Panel: { tab: 'overview', overview: { ...emptyOverview('general'), handoff: '- 下一步', tree: { exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: 1700000000000, sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: 1700000000000 }] } }, loading: false } })
  assert.equal(plain.find(plain.render(), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-feedback-heat')).length, 0, '没有 usageFeedback 字段时不渲染热力图')
})

test('概览合并预览：只读拉取 GET /merge-preview，弹窗展示分组、重叠度、建议保留与正文草案', async () => {
  const calls = []
  const report = {
    ok: true,
    version: 'merge-preview/v1',
    readOnly: true,
    runId: 'mp-abc123',
    fingerprint: 'f'.repeat(40),
    entryCount: 2,
    groups: [{
      id: 'g1',
      type: 'duplicate',
      entryIds: ['a', 'b'],
      titles: ['约定甲', '约定甲二'],
      overlap: 0.92,
      suggestedKeep: { id: 'a', title: '约定甲' },
      members: [],
      mergedDraft: '## 约定甲\n\n正文草案',
      notes: [],
    }],
    summary: { duplicate: 1, similar: 0, conflict: 0, total: 1 },
  }
  const fetchMock = async (url, init) => {
    calls.push({ url: String(url), init })
    return { ok: true, status: 200, json: async () => report }
  }
  const overview = {
    ...emptyOverview('general'),
    handoff: '- 下一步',
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: 1700000000000,
      sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: 1700000000000 }],
    },
  }
  const harness = createHarness({ Panel: { tab: 'overview', overview, loading: false } }, { fetch: fetchMock })
  let tree = harness.render()
  const openButton = harness.find(tree, (node) => node.type === 'button' && harness.text(node.children).includes('mergePreview.open'))[0]
  assert.ok(openButton, '健康卡提供合并预览入口')
  openButton.props.onClick({ currentTarget: null })
  await new Promise((resolve) => setImmediate(resolve))
  tree = harness.render()
  const dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  assert.ok(dialog, '点击入口后打开只读弹窗')
  assert.equal(dialog.props['aria-modal'], 'true')
  const dialogText = harness.text(dialog)
  assert.ok(dialogText.includes('mergePreview.title'), '弹窗显示标题')
  assert.ok(dialogText.includes('mergePreview.hint'), '弹窗明确说明只读不写库')
  assert.ok(dialogText.includes('mergePreview.type.duplicate'), '展示分组类型')
  assert.ok(dialogText.includes('约定甲 ↔ 约定甲二'), '展示分组内条目标题')
  assert.ok(dialogText.includes('mergePreview.overlap') && dialogText.includes('"value":92'), '展示重叠度百分比')
  assert.ok(dialogText.includes('mergePreview.keep') && dialogText.includes('约定甲'), '展示建议保留目标')
  assert.ok(dialogText.includes('mergePreview.draft') && dialogText.includes('## 约定甲'), '展示合并后正文草案')
  assert.ok(dialogText.includes('mp-abc123'), '展示预览指纹')
  assert.equal(calls.length, 1, '只发一次请求')
  assert.ok(calls[0].url.includes('/merge-preview'), '请求合并预览只读路由')
  assert.equal(calls[0].init?.method, undefined, '只用 GET 请求，不调用写接口')
  const closeButton = harness.find(dialog, (node) => node.type === 'button' && harness.text(node.children).includes('mergePreview.close'))[0]
  assert.ok(closeButton, '弹窗提供关闭按钮')
  closeButton.props.onClick()
  tree = harness.render()
  assert.equal(harness.find(tree, (node) => node.props?.role === 'dialog').length, 0, '关闭后弹窗移除')
})
