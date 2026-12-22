// 宿主输入框适配层行为测试：用有状态 DOM 替身渲染组件并触发真实按钮点击，覆盖会话选择、降级与诊断。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

const HUB_BASE_STATES = [
  'auto', null, false, false, '', '', null, '', null, null, 'projects', null, false, null,
]

function createEditor({ containerSession = '', visible = true, connected = true, display = 'block' } = {}) {
  const focusCalls = []
  const scrollCalls = []
  const node = {
    isConnected: connected,
    ownerDocument: {
      defaultView: {
        getComputedStyle: () => ({ display, visibility: 'visible' }),
      },
    },
    getClientRects() { return visible ? [{ width: 200, height: 36 }] : [] },
    getBoundingClientRect() { return visible ? { width: 200, height: 36, top: 0, left: 0 } : { width: 0, height: 0, top: 0, left: 0 } },
    focus(options) { focusCalls.push(options ?? null) },
    scrollIntoView(options) { scrollCalls.push(options ?? null) },
  }
  return { node, containerSession, focusCalls, scrollCalls }
}

function createDocument(editors, { withComposerQuery = true, throwOnQuery = false } = {}) {
  const matchScoped = (selector) => {
    const match = /^\[data-conversation-session="([^"]+)"\] \[data-composer-input\]$/.exec(selector)
    if (!match) return null
    return editors.filter((editor) => editor.containerSession === match[1]).map((editor) => editor.node)
  }
  const doc = {
    createElement: () => ({ dataset: {}, textContent: '', remove() {}, setAttribute() {}, select() {}, style: {} }),
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    addEventListener() {},
    removeEventListener() {},
  }
  if (withComposerQuery) {
    doc.querySelectorAll = (selector) => {
      if (throwOnQuery) throw new Error('host dom query failed')
      if (selector === '[data-composer-input]') return editors.map((editor) => editor.node)
      const scoped = matchScoped(selector)
      return scoped ?? []
    }
    doc.querySelector = (selector) => {
      if (throwOnQuery) throw new Error('host dom query failed')
      const scoped = matchScoped(selector)
      return scoped && scoped.length > 0 ? scoped[0] : null
    }
  }
  return doc
}

function createHarness({ editors = [], withComposerQuery = true, throwOnQuery = false } = {}) {
  let mod = null
  const clipboard = []
  const frames = []
  const windowObject = {
    __ModuleLoader__: { load(definition) { mod = definition } },
    addEventListener() {},
    removeEventListener() {},
  }
  const sandbox = {
    window: windowObject,
    console,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length },
    navigator: { clipboard: { writeText: async (text) => { clipboard.push(text) } } },
    fetch: () => { throw new Error('测试中不应请求网络') },
    document: createDocument(editors, { withComposerQuery, throwOnQuery }),
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(mod !== null)

  const dom = (type, props, ...children) => (typeof type === 'function'
    ? type({ ...(props ?? {}), children })
    : { type, props: props ?? {}, children })
  let currentStates = []
  let stateIndex = 0
  const react = {
    createElement: dom,
    useState: () => {
      const value = currentStates[stateIndex]
      stateIndex += 1
      return [value, () => {}]
    },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: (initial) => ({ current: initial }),
  }
  const plugin = mod.factory(() => react)
  const registrations = []
  const ctx = {
    effect: (fn) => { const result = fn(); return typeof result === 'function' ? result : () => {} },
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
  const bridgeComponent = registrations.find((entry) => entry.options.name === 'conversation.input.left').component
  const mainComponent = registrations.find((entry) => entry.options.name === 'main').component

  const renderSettings = () => {
    currentStates = [...HUB_BASE_STATES]
    currentStates.length = 40
    currentStates[1] = {
      ok: true,
      projects: [],
      status: { inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
      habits: { enabled: false, exists: false, chars: 0 },
    }
    currentStates[10] = 'settings'
    stateIndex = 0
    return mainComponent({ t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key) })
  }
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const clickTidy = async () => {
    const buttons = find(renderSettings(), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-tidy-btn'))
    assert.equal(buttons.length, 6, '设置页保留智能维护主按钮与五个手动专项按钮')
    await buttons[0].props.onClick()
  }
  return {
    bridgeComponent,
    clickTidy,
    clipboard,
    frames,
    windowObject,
    composerDebug: () => windowObject.__dshMetaMemoryDebug.composer(),
  }
}

test('宿主适配：优先写入当前会话的可见输入框，并记录可读诊断', async () => {
  const other = createEditor({ containerSession: 'sess-other', visible: true })
  const current = createEditor({ containerSession: 'sess-1', visible: true })
  const harness = createHarness({ editors: [other, current] })
  const writes = []
  harness.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => writes.push(text) },
  })
  await harness.clickTidy()
  assert.equal(writes.length, 1, '提示词通过宿主 setDraft 写入一次')
  assert.ok(writes[0].includes('tidy.genericPrompt'))
  assert.equal(harness.clipboard.length, 1, '填入选中的同时仍保留剪贴板副本')
  assert.equal(current.focusCalls.length, 1, '聚焦当前会话输入框')
  assert.equal(current.scrollCalls.length, 1, '将当前会话输入框滚入视口')
  assert.equal(other.focusCalls.length, 0, '不聚焦其他会话的输入框')
  assert.equal(other.scrollCalls.length, 0)

  const debug = harness.composerDebug()
  assert.equal(debug.domSupported, true)
  assert.equal(debug.sessionScopedSupported, true)
  assert.equal(debug.inputCount, 2)
  assert.equal(debug.visibleCount, 2)
  assert.equal(debug.selected, true)
  assert.equal(debug.selectedVisible, true)
  assert.equal(debug.source, 'session-scoped')
  assert.equal(debug.bridgeReady, true)
  assert.equal(debug.lastResult, 'filled')
  assert.equal(debug.lastIssue, '')
  assert.ok(debug.updatedAt > 0)
  const debugText = JSON.stringify(debug)
  assert.equal(debugText.includes('sess-1'), false, '诊断不暴露会话 ID')
  assert.equal(debugText.includes('tidy.genericPrompt'), false, '诊断不暴露提示词内容')
})

test('宿主适配：当前会话输入框隐藏或脱离文档时拒绝写入，回退剪贴板', async () => {
  const hidden = createEditor({ containerSession: 'sess-1', visible: false })
  const otherVisible = createEditor({ containerSession: 'sess-other', visible: true })
  const harness = createHarness({ editors: [otherVisible, hidden] })
  const writes = []
  harness.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => writes.push(text) },
  })
  await harness.clickTidy()
  assert.equal(writes.length, 0, '隐藏的当前会话编辑器不能被写入')
  assert.equal(harness.clipboard.length, 1, '回退为复制到剪贴板')
  assert.equal(hidden.focusCalls.length, 0)
  assert.equal(otherVisible.focusCalls.length, 0, '不能误聚焦其他会话的输入框')
  const debug = harness.composerDebug()
  assert.equal(debug.selectedVisible, false)
  assert.equal(debug.source, 'session-scoped-hidden')
  assert.equal(debug.lastResult, 'copied')
  assert.equal(debug.lastIssue, 'editor-hidden')

  // 编辑器仍可见但已脱离文档（例如宿主切页时未卸载完成）同样拒绝写入
  const detached = createEditor({ containerSession: 'sess-1', visible: true, connected: false })
  const second = createHarness({ editors: [detached] })
  const secondWrites = []
  second.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => secondWrites.push(text) },
  })
  await second.clickTidy()
  assert.equal(secondWrites.length, 0)
  assert.equal(second.clipboard.length, 1)
  assert.equal(second.composerDebug().lastIssue, 'editor-hidden')
})

test('宿主适配：DOM API 缺失或输入框不存在时给出不同诊断并回退复制', async () => {
  const noApi = createHarness({ editors: [], withComposerQuery: false })
  const noApiWrites = []
  noApi.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => noApiWrites.push(text) },
  })
  await noApi.clickTidy()
  assert.equal(noApiWrites.length, 0)
  assert.equal(noApi.clipboard.length, 1)
  assert.equal(noApi.composerDebug().domSupported, false)
  assert.equal(noApi.composerDebug().lastIssue, 'dom-unavailable')
  assert.equal(noApi.composerDebug().lastResult, 'copied')

  const empty = createHarness({ editors: [] })
  const emptyWrites = []
  empty.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => emptyWrites.push(text) },
  })
  await empty.clickTidy()
  assert.equal(emptyWrites.length, 0)
  assert.equal(empty.clipboard.length, 1)
  assert.equal(empty.composerDebug().domSupported, true)
  assert.equal(empty.composerDebug().inputCount, 0)
  assert.equal(empty.composerDebug().lastIssue, 'editor-missing')

  const queryError = createHarness({ editors: [], throwOnQuery: true })
  const errorWrites = []
  queryError.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => errorWrites.push(text) },
  })
  await queryError.clickTidy()
  assert.equal(errorWrites.length, 0)
  assert.equal(queryError.clipboard.length, 1)
  assert.equal(queryError.composerDebug().source, 'query-error')
  assert.equal(queryError.composerDebug().lastIssue, 'dom-query-failed')
  assert.equal(queryError.composerDebug().lastResult, 'copied')
})

test('宿主适配：切换会话会清掉旧草稿，重复投放同一提示词不重复写入', async () => {
  const editor = createEditor({ containerSession: 'sess-new', visible: true })
  const harness = createHarness({ editors: [editor] })
  const writes = []
  const actions = { setDraft: (text) => writes.push(text) }
  harness.bridgeComponent({
    sessionId: 'sess-old',
    useInput: (selector) => selector({ draft: '旧会话草稿不能带入新会话' }),
    inputActions: actions,
  })
  // 新会话尚未返回草稿时，不能沿用上一个会话残留的 draft
  harness.bridgeComponent({
    sessionId: 'sess-new',
    useInput: () => undefined,
    inputActions: actions,
  })
  await harness.clickTidy()
  assert.equal(writes.length, 1)
  assert.ok(writes[0].startsWith('tidy.genericPrompt'))
  assert.equal(writes[0].includes('旧会话草稿不能带入新会话'), false, '不得把上个会话草稿拼入新提示词')
  assert.equal(editor.focusCalls.length, 1)
  assert.equal(harness.composerDebug().lastResult, 'filled')

  await harness.clickTidy()
  assert.equal(writes.length, 1, '相同提示词已存在时不重复 setDraft')
  assert.equal(editor.focusCalls.length, 2, '已存在时仍重新聚焦输入框')
  assert.equal(harness.clipboard.length, 2)
  assert.equal(harness.composerDebug().lastResult, 'exists')
})

test('宿主适配：setDraft 抛错时降级为剪贴板并记录失败原因', async () => {
  const editor = createEditor({ containerSession: 'sess-1', visible: true })
  const harness = createHarness({ editors: [editor] })
  let attempts = 0
  harness.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: () => { attempts += 1; throw new Error('host editor disposed') } },
  })
  await harness.clickTidy()
  assert.equal(attempts, 1)
  assert.equal(harness.clipboard.length, 1, '宿主写入抛错后仍保留剪贴板副本')
  assert.equal(editor.focusCalls.length, 0, '写入失败时不聚焦半失效的编辑器')
  const debug = harness.composerDebug()
  assert.equal(debug.lastResult, 'copied')
  assert.equal(debug.lastIssue, 'set-draft-failed')
})

test('宿主适配：无法按会话匹配时回退到当前可见输入框', async () => {
  const visible = createEditor({ containerSession: 'legacy-host-without-scope', visible: true })
  const harness = createHarness({ editors: [visible] })
  const writes = []
  harness.bridgeComponent({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '已有内容' }),
    inputActions: { setDraft: (text) => writes.push(text) },
  })
  await harness.clickTidy()
  assert.equal(writes.length, 1)
  assert.ok(writes[0].startsWith('已有内容\n\n'))
  assert.ok(writes[0].includes('tidy.genericPrompt'))
  assert.equal(visible.focusCalls.length, 1)
  const debug = harness.composerDebug()
  assert.equal(debug.source, 'visible-fallback')
  assert.equal(debug.lastResult, 'appended')
})