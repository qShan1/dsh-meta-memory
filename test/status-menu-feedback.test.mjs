// 右上角状态菜单「采用 / 未采用」按钮的组件级渲染检查：
// 用与 client.test.mjs 相同的轻量 Hook 运行时挂载宿主头部工具槽位的真实组件，
// 验证点击后确实发出 POST /usage-feedback 并更新按钮状态与回执文案。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

test('状态菜单采用/未采用：点击按钮发出 POST /usage-feedback，并回显按钮态与回执', async () => {
  let mod = null
  const storage = new Map()
  storage.set('dsh-meta-memory:ui-global', JSON.stringify({ statusDisplay: 'status' }))
  const winListeners = {}
  const documentListeners = {}
  const sandboxWindow = {
    __ModuleLoader__: { load(definition) { mod = definition } },
    innerWidth: 1280,
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null },
      setItem(key, value) { storage.set(key, String(value)) },
      removeItem(key) { storage.delete(key) },
    },
    addEventListener(name, fn) { (winListeners[name] ??= []).push(fn) },
    removeEventListener(name, fn) { winListeners[name] = (winListeners[name] ?? []).filter((item) => item !== fn) },
  }
  const sandboxDocument = {
    createElement: () => ({ dataset: {}, textContent: '', remove() {}, setAttribute() {}, select() {}, style: {} }),
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    addEventListener(name, fn) { (documentListeners[name] ??= []).push(fn) },
    removeEventListener(name, fn) { documentListeners[name] = (documentListeners[name] ?? []).filter((item) => item !== fn) },
  }
  let sse = null
  class FakeEventSource {
    constructor(url) { this.url = url; this.closed = false; sse = this }
    close() { this.closed = true }
  }
  const overview = {
    ok: true,
    workspace: 'E:/demo',
    file: 'PROJECT_MEMORY.md',
    handoff: '- 目标 测试',
    handoffTitle: '接手',
    hasProjectFiles: false,
    review: { count: 0, issues: [] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
    tree: { exists: true, unreadable: false, entries: 1, chars: 30, totalLines: 2, updatedAt: Date.now(), sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
  }
  const trace = {
    items: [{ title: '约定甲', excerpt: '正文摘录', matched: ['约定'], reason: '' }],
    skips: {},
    at: Date.now(),
  }
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const text = String(url)
    calls.push({ url: text, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (text.includes('/usage-feedback')) return { ok: true, status: 200, json: async () => ({ ok: true, feedback: { title: '约定甲', outcome: 'adopted' } }) }
    if (text.includes('/recall-latest')) return { ok: true, status: 200, json: async () => ({ ok: true, trace, writes: [] }) }
    return { ok: true, status: 200, json: async () => overview }
  }
  vm.runInNewContext(source, {
    window: sandboxWindow,
    console,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    EventSource: FakeEventSource,
    AbortController,
    fetch: fetchImpl,
    document: sandboxDocument,
  }, { filename: 'client.js' })
  assert.ok(mod !== null)

  const stateSlots = []
  const refSlots = []
  const callbackSlots = []
  const effectSlots = []
  let stateCursor = 0
  let refCursor = 0
  let callbackCursor = 0
  let effectCursor = 0
  let queuedEffects = []
  const react = {
    createElement: (type, props, ...children) => (typeof type === 'function' ? type({ ...(props ?? {}), children }) : { type, props: props ?? {}, children }),
    useState: (initial) => {
      const i = stateCursor
      stateCursor += 1
      if (!(i in stateSlots)) stateSlots[i] = typeof initial === 'function' ? initial() : initial
      return [stateSlots[i], (next) => { stateSlots[i] = typeof next === 'function' ? next(stateSlots[i]) : next }]
    },
    useRef: (initial) => {
      const i = refCursor
      refCursor += 1
      if (!(i in refSlots)) refSlots[i] = { current: typeof initial === 'function' ? initial() : initial }
      return refSlots[i]
    },
    useCallback: (fn, deps) => {
      const i = callbackCursor
      callbackCursor += 1
      const prev = callbackSlots[i]
      const changed = prev === undefined || deps === undefined || prev.deps.length !== deps.length || prev.deps.some((value, index) => !Object.is(value, deps[index]))
      if (changed) callbackSlots[i] = { fn, deps: deps ?? [] }
      return callbackSlots[i].fn
    },
    useEffect: (fn, deps) => {
      const i = effectCursor
      effectCursor += 1
      const prev = effectSlots[i]
      const changed = prev === undefined || deps === undefined || prev.deps.length !== deps.length || prev.deps.some((value, index) => !Object.is(value, deps[index]))
      if (changed) {
        effectSlots[i] = { deps: deps ?? [] }
        queuedEffects.push(fn)
      }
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
  const component = registrations.find((entry) => entry.options.name === 'conversation.session.header.utilities').component
  assert.ok(component, '注册了右上角头部工具槽位组件')
  const props = {
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    open: () => {},
    sessionId: 'sess-1',
    useSessions: (selector) => selector({ byId: { 'sess-1': { blank: false, header: { cwd: 'E:/demo' } } } }),
  }
  let lastTree = null
  const render = () => {
    stateCursor = 0
    refCursor = 0
    callbackCursor = 0
    effectCursor = 0
    const tree = component(props)
    lastTree = tree
    const effects = queuedEffects
    queuedEffects = []
    for (const fn of effects) fn()
    return tree
  }
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    render()
    render()
  }
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    for (const child of node.children ?? []) find(child, predicate, out)
    return out
  }

  render()
  await settle()
  // 展开菜单
  const button = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.ok(button, '渲染状态按钮')
  button.props.onClick()
  for (let frame = 0; frame < 3; frame += 1) await new Promise((resolve) => setTimeout(resolve, 10))
  render()
  render()
  const menu = find(lastTree, (node) => node.props?.className === 'fm-hmenu')[0]
  assert.ok(menu, '点击状态按钮展开状态菜单')
  assert.ok(JSON.stringify(menu).includes('约定甲'), '状态菜单展示本轮参考条目')

  const fbButtons = () => find(menu, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-hmenu-recall-fb'))
  const buttons = fbButtons()
  assert.equal(buttons.length, 2, '每条参考条目提供采用与未采用两个按钮')
  const adoptButton = buttons.find((node) => JSON.stringify(node.children).includes('menu.feedbackAdopt'))
  const rejectButton = buttons.find((node) => JSON.stringify(node.children).includes('menu.feedbackReject'))
  assert.ok(adoptButton && rejectButton, '两个按钮分别标注采用与未采用')
  assert.equal(adoptButton.props['aria-pressed'], 'false', '初始未采用态')
  assert.equal(rejectButton.props['aria-pressed'], 'false')

  // 点击「采用」
  adoptButton.props.onClick({ stopPropagation() {} })
  await settle()
  let fbCalls = calls.filter((call) => call.url.includes('/usage-feedback'))
  assert.equal(fbCalls.length, 1, '点击采用发出一次 usage-feedback 请求')
  assert.ok(fbCalls[0].url.includes('/usage-feedback?session=sess-1'), '请求携带 session 参数')
  assert.ok(fbCalls[0].url.includes('workspace=E%3A%2Fdemo') || fbCalls[0].url.includes('workspace=E%3A%2Fdemo'), '请求携带工作区参数')
  assert.equal(fbCalls[0].method, 'POST', '使用 POST 写入反馈')
  assert.deepEqual(fbCalls[0].body, { title: '约定甲', outcome: 'adopted' }, '请求体带条目名与 adopted')
  const menuAfterAdopt = find(lastTree, (node) => node.props?.className === 'fm-hmenu')[0]
  const afterAdopt = find(menuAfterAdopt, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-hmenu-recall-fb'))
  const adoptAfter = afterAdopt.find((node) => JSON.stringify(node.children).includes('menu.feedbackAdopt'))
  assert.equal(adoptAfter.props['aria-pressed'], 'true', '采用后按钮进入选中态（is-on）')
  assert.ok(afterAdopt.some((node) => node.props.className.includes('is-on')), '选中按钮带 is-on 类')
  assert.ok(JSON.stringify(menuAfterAdopt).includes('menu.feedbackAdopted'), '显示“已记录采用”回执')

  // 点击「未采用」
  const rejectNow = afterAdopt.find((node) => JSON.stringify(node.children).includes('menu.feedbackReject'))
  rejectNow.props.onClick({ stopPropagation() {} })
  await settle()
  fbCalls = calls.filter((call) => call.url.includes('/usage-feedback'))
  assert.equal(fbCalls.length, 2, '再点未采用发出第二次请求')
  assert.deepEqual(fbCalls[1].body, { title: '约定甲', outcome: 'rejected' }, '请求体带 rejected')
  const menuAfterReject = find(lastTree, (node) => node.props?.className === 'fm-hmenu')[0]
  const afterReject = find(menuAfterReject, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-hmenu-recall-fb'))
  const rejectAfter = afterReject.find((node) => JSON.stringify(node.children).includes('menu.feedbackReject'))
  const adoptFinal = afterReject.find((node) => JSON.stringify(node.children).includes('menu.feedbackAdopt'))
  assert.equal(rejectAfter.props['aria-pressed'], 'true', '未采用后未采用按钮选中')
  assert.equal(adoptFinal.props['aria-pressed'], 'false', '采用按钮回到未选中')
  assert.ok(JSON.stringify(menuAfterReject).includes('menu.feedbackRejected'), '显示“已记录未采用”回执')
})
