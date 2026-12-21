// 客户端行为测试：真实渲染组件并触发交互，验证重构后的拆分函数与关键交互契约。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

function createHarness() {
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
    setTimeout: () => 0,
    clearTimeout: () => {},
    navigator: { clipboard: { writeText: async (text) => { clipboard.push(text) } } },
    fetch: () => { throw new Error('测试中不应请求网络') },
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

  const dom = (type, props, ...children) => (typeof type === 'function'
    ? type({ ...(props ?? {}), children })
    : { type, props: props ?? {}, children })
  const slots = []
  const overrides = new Map()
  let cursor = 0
  const react = {
    createElement: dom,
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) {
        slots[index] = { kind: 'state', value: overrides.has(index) ? overrides.get(index) : (typeof initial === 'function' ? initial() : initial) }
      }
      const set = (next) => {
        const slot = slots[index]
        slot.value = typeof next === 'function' ? next(slot.value) : next
      }
      return [slots[index].value, set]
    },
    useEffect() {},
    useCallback: (fn) => fn,
    useRef(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { kind: 'ref', value: { current: initial } }
      return slots[index].value
    },
  }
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
  const render = (props = {}) => {
    cursor = 0
    return view({ t, sessionId: 'sess-1', workspace: 'E:/demo/project', ...props })
  }
  return {
    clipboard,
    overrides,
    render,
    reset() { slots.length = 0; overrides.clear(); cursor = 0 },
    find(node, predicate, out = []) {
      if (Array.isArray(node)) { node.forEach((child) => this.find(child, predicate, out)); return out }
      if (node === null || typeof node !== 'object') return out
      if (predicate(node)) out.push(node)
      if (Array.isArray(node.children)) node.children.forEach((child) => this.find(child, predicate, out))
      return out
    },
    text(node) { return JSON.stringify(node) },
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
  const harness = createHarness()
  // hook 槽位：3=tab，5=overview，7=loading；其余使用组件自然初始值。
  harness.overrides.set(3, 'overview')
  harness.overrides.set(5, overview)
  harness.overrides.set(7, false)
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
  const harness = createHarness()
  harness.overrides.set(3, 'overview')
  harness.overrides.set(5, overview)
  harness.overrides.set(7, false)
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