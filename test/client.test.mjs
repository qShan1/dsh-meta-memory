// 浏览器侧测试：官方模块格式加载、词条与 locale/*.json 逐键一致、座位参数、状态动效、长记忆目录与对话页入口。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')
const zh = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'))
const en = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'))

function fakeReact() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: () => [null, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: 0 }),
  }
}

const insertedStyles = []

function loadClient(extra = {}) {
  let mod = null
  insertedStyles.length = 0
  const sandbox = {
    window: { __ModuleLoader__: { load(definition) { mod = definition } } },
    console,
    URLSearchParams,
    fetch: () => { throw new Error('not called in this test') },
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
      head: { appendChild: (tag) => insertedStyles.push(tag) },
    },
    ...extra,
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(mod !== null, '应当调用 window.__ModuleLoader__.load')
  return mod
}

function makeCtx() {
  const registrations = []
  const localeRegisters = []
  const localeCalls = []
  const localeState = { active: 'zh' }
  const counts = { effects: 0, panels: [] }
  return {
    registrations,
    localeRegisters,
    localeCalls,
    localeState,
    counts,
    ctx: {
      effect: (fn) => { counts.effects += 1; const result = fn(); return typeof result === 'function' ? result : () => {} },
      layout: { selectPanel: (id) => { counts.panels.push(id) } },
      locale: {
        register: (ns, dicts) => { localeRegisters.push({ ns, dicts }); return () => {} },
        bind: (ns) => (key) => `T:${ns}:${key}`,
        getSnapshot: () => ({ active: localeState.active, revision: 0, locales: [{ id: 'zh', label: '中文' }, { id: 'en', label: 'English' }] }),
        setLocale: (id) => { localeState.active = id; localeCalls.push(id) },
      },
      slots: {
        inject: (_name, fn) => { const result = fn(); return typeof result === 'function' ? result : () => {} },
        register: (options, component) => { registrations.push({ options, component }); return () => {} },
      },
    },
  }
}

test('客户端：id 与包名一致，inject 声明 slots/locale/layout，factory 返回插件形状', () => {
  const mod = loadClient()
  assert.equal(mod.id, 'dsh-meta-memory')
  const plugin = mod.factory((name) => {
    assert.equal(name, 'react')
    return fakeReact()
  })
  assert.deepEqual([...plugin.inject], ['slots', 'locale', 'layout'])
  assert.equal(typeof plugin.apply, 'function')
})

test('词条：内嵌 DICT 与 locale/zh.json、locale/en.json 逐键逐值一致，展示元信息符合 DSH 约定', () => {
  const mod = loadClient()
  const plugin = mod.factory(() => fakeReact())
  const { ctx, localeRegisters, counts } = makeCtx()
  plugin.apply(ctx)
  assert.equal(counts.effects, 2, 'locale.register 与样式注入都应包在 ctx.effect 里随插件卸载')
  assert.equal(localeRegisters.length, 1)
  assert.equal(localeRegisters[0].ns, 'metaMemory')
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const withoutMeta = (dictionary) => Object.fromEntries(Object.entries(dictionary).filter(([key]) => key !== 'meta'))
  assert.deepEqual(plain(localeRegisters[0].dicts.zh), withoutMeta(zh))
  assert.deepEqual(plain(localeRegisters[0].dicts.en), withoutMeta(en))
  assert.deepEqual(Object.keys(withoutMeta(zh)).sort(), Object.keys(withoutMeta(en)).sort(), '中英词条键集合必须一致')
  assert.equal(zh.meta.title, '元记忆')
  assert.equal(en.meta.title, 'Meta Memory')
  assert.ok(zh.meta.description.includes('PROJECT_MEMORY.md'))
  assert.ok(en.meta.description.includes('PROJECT_MEMORY.md'))
  assert.equal(Object.keys(zh.meta).sort().join(','), Object.keys(en.meta).sort().join(','), '中英展示元信息字段一致')
  assert.equal(zh['panel.title'], '元记忆')
  assert.equal(zh['tab.memory'], '元记忆')
  assert.equal(zh['tab.search'], undefined, '检索是 AI 工具，不再做人看的搜索页')
})

test('座位：插件页 / 侧栏 / 主页面 / 会话标签 / 会话头部按钮各注册一次，参数与入口正确', () => {
  const mod = loadClient()
  const plugin = mod.factory(() => fakeReact())
  const { ctx, registrations, counts } = makeCtx()
  plugin.apply(ctx)
  assert.deepEqual(registrations.map((r) => r.options.name), [
    'plugins.bundle.config', 'sidebar.panellist', 'main', 'conversation.view', 'conversation.session.header.utilities',
  ])
  const [pluginConfig, sidebar, main, view, header] = registrations.map((r) => r.options)

  assert.equal(pluginConfig.key, 'dsh-meta-memory')
  assert.equal(pluginConfig.locale, 'metaMemory')

  assert.equal(sidebar.id, 'meta-memory')
  assert.equal(typeof sidebar.order, 'number')
  assert.equal(typeof sidebar.label, 'function')
  assert.equal(sidebar.label(), 'T:metaMemory:tab.memory')

  assert.equal(main.key, 'meta-memory')
  assert.equal(main.locale, 'metaMemory')

  assert.equal(view.id, 'meta-memory')
  assert.equal(view.locale, 'metaMemory')
  assert.equal(view.label(), 'T:metaMemory:tab.memory')
  assert.equal(view.inject('sess-9').sessionId, 'sess-9')

  assert.equal(header.id, 'meta-memory')
  assert.equal(header.locale, 'metaMemory')
  const injected = header.inject('sess-9')
  assert.equal(typeof injected.open, 'function')
  injected.open()
  assert.deepEqual(counts.panels, ['meta-memory'], '对话页头部按钮应切到主面板')

  const rendered = registrations[4].component({ t: (key) => key, open: injected.open, sessionId: 'sess-9' })
  assert.equal(rendered.type, 'span')
  assert.equal(rendered.props.className, 'fm-hbtn-wrap')
  const button = rendered.children[0]
  assert.equal(button.type, 'button')
  assert.equal(button.props.className, 'fm-hbtn')
  button.props.onClick()
  assert.deepEqual(counts.panels, ['meta-memory', 'meta-memory'])
})

test('新会话引导：空白会话且项目缺记忆时在按钮旁弹提示；暂不去设置会写入项目级标记且不再重复请求', async () => {
  const rows = { 'sess-1': { blank: true, cwd: 'E:/Demo/Project/' } }
  const makeStore = () => ({
    values: new Map(),
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null },
    setItem(key, value) { this.values.set(key, String(value)) },
    removeItem(key) { this.values.delete(key) },
  })
  const makeHeader = ({ store, overview }) => {
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(url)
      return { ok: true, status: 200, json: async () => overview }
    }
    let states = []
    let stateCursor = 0
    let effectCursor = 0
    let queued = []
    const depsSlots = []
    let openCount = 0
    const createElement = (type, props, ...children) => (typeof type === 'function'
      ? type({ ...(props ?? {}), children })
      : { type, props: props ?? {}, children })
    const react = {
      createElement,
      useState: (initial) => {
        const i = stateCursor
        stateCursor += 1
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
        return [states[i], (next) => { states[i] = typeof next === 'function' ? next(states[i]) : next }]
      },
      useEffect: (fn, deps) => {
        const i = effectCursor
        effectCursor += 1
        const prev = depsSlots[i]
        const changed = prev === undefined || deps === undefined || prev.length !== deps.length || prev.some((value, index) => !Object.is(value, deps[index]))
        if (changed) {
          depsSlots[i] = deps
          queued.push(fn)
        }
      },
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: typeof initial === 'function' ? initial() : initial }),
    }
    const mod = loadClient({ localStorage: store, fetch: fetchImpl, AbortController, setTimeout, clearTimeout })
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const component = registrations.find((entry) => entry.options.name === 'conversation.session.header.utilities').component
    const render = () => {
      stateCursor = 0
      effectCursor = 0
      const tree = component({
        t: (key) => key,
        open: () => { openCount += 1 },
        sessionId: 'sess-1',
        useSessions: (selector) => selector({ byId: rows }),
      })
      const effects = queued
      queued = []
      for (const fn of effects) fn()
      return tree
    }
    return { calls, render, openCount: () => openCount }
  }

  const store = makeStore()
  const header = makeHeader({ store, overview: { ok: true, tree: { exists: false } } })
  let tree = header.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  tree = header.render()
  assert.deepEqual(header.calls, [`/dsh-meta-memory/api/overview?session=sess-1&workspace=${encodeURIComponent('E:/Demo/Project/')}`])
  const popup = tree.children.find((child) => child && child.props?.className === 'fm-onboard')
  assert.ok(popup, '缺记忆的新会话应弹出项目引导')
  assert.equal(popup.type, 'div')
  assert.equal(popup.props.role, 'dialog')
  const actions = popup.children[2]
  assert.equal(actions.props.className, 'fm-onboard-actions')
  const [goButton, dismissButton] = actions.children
  assert.equal(goButton.children[0], 'onboard.goSettings')
  assert.equal(dismissButton.children[0], 'onboard.dismiss')
  dismissButton.props.onClick()
  tree = header.render()
  assert.equal(tree.children.some((child) => child && child.props?.className === 'fm-onboard'), false)
  assert.equal(store.getItem('dsh-meta-memory:onboarding:e:/demo/project'), '1', '关闭引导按项目路径记录在本地浏览器')
  assert.equal(header.calls.length, 1)

  const again = makeHeader({ store, overview: { ok: true, tree: { exists: false } } })
  const againTree = again.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(again.calls.length, 0, '已看过的项目不再请求概览')
  assert.equal(againTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false)

  const existing = makeHeader({ store: makeStore(), overview: { ok: true, tree: { exists: true } } })
  existing.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const existingTree = existing.render()
  assert.equal(existing.calls.length, 1)
  assert.equal(existingTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false, '已有记忆的项目不弹引导')

  const disabledStore = makeStore()
  const disabled = makeHeader({ store: disabledStore, overview: { ok: true, tree: { exists: false }, projectSettings: { enabled: false } } })
  disabled.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const disabledTree = disabled.render()
  assert.equal(disabledTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false, '项目已关闭元记忆时不弹引导')
  assert.equal(disabledStore.getItem('dsh-meta-memory:onboarding:e:/demo/project'), null, '关闭的项目不写入“已看过”标记')

  const goStore = makeStore()
  const goHeader = makeHeader({ store: goStore, overview: { ok: true, tree: { exists: false } } })
  goHeader.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const goTree = goHeader.render()
  const goPopup = goTree.children.find((child) => child && child.props?.className === 'fm-onboard')
  goPopup.children[2].children[0].props.onClick()
  assert.equal(goHeader.openCount(), 1, '去项目设置应切到主面板')
  assert.equal(goStore.getItem('dsh-meta-memory:onboarding:e:/demo/project'), '1')
  assert.ok(source.includes('OPEN_SETTINGS_EVENT'))
  assert.ok(source.includes('pendingProjectIntent'))
  assert.ok(source.includes('navigationNonce'), '总控打开项目时把设置页作为导航意图并支持重复触发')
})

test('接口：只调用 /dsh-meta-memory/api 概览与分段，不提供人类搜索；使用命名空间绝对路径', () => {
  assert.ok(source.includes("const API = '/dsh-meta-memory/api'"))
  assert.equal(source.includes("const API = 'api/dsh-meta-memory'"), false)
  assert.equal(source.includes("const API = '/api/dsh-meta-memory'"), false)
  assert.equal(source.includes('/search'), false, '客户端不再请求检索接口')
  assert.equal(source.includes('/health'), false, '健康度只给 AI 工具，面板不请求')
  assert.ok(source.includes('AbortController'))
  assert.ok(source.includes("cache: 'no-store'"))
  assert.ok(source.includes("credentials: 'same-origin'"))
})

test('防死循环：t 固定为稳定引用，不用每次渲染都变的 props.t 做 effect 依赖；不轮询', () => {
  assert.ok(source.includes('tRef.current(key, params)'))
  assert.ok(source.includes('const t = useCallback((key, params) => tRef.current(key, params), [])'))
  assert.equal(source.includes('[translate])'), false)
  assert.equal(source.includes('setInterval'), false, '不挂轮询定时器')
  assert.ok(source.includes('visibilitychange'), '回到页面时静默刷新一次')
})

test('样式：官方主题令牌；状态用静态符号表示，不保留持续循环装饰动画', () => {
  assert.equal(source.includes('--dsw-alias-border-primary'), false)
  assert.equal(source.includes('--dsw-alias-label-danger'), false)
  assert.equal(source.includes('--dsw-alias-state-success-primary'), false, '状态不再用成功色块')
  for (const token of [
    '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-border-l1', '--dsw-alias-bg-layer-1',
    '--dsw-alias-bg-base', '--dsw-alias-state-error-primary', '--dsh-frame-top-clearance',
    '--dsw-alias-state-business-primary', '--dsw-alias-label-primary-foreground',
    '--dsw-alias-interactive-bg-hover', '--dsw-alias-border-l2', '--dsw-alias-bg-layer-2',
  ]) {
    assert.ok(source.includes(`var(${token}`), `应使用主题令牌 ${token}`)
  }
  const mod = loadClient()
  const plugin = mod.factory(() => fakeReact())
  const { ctx } = makeCtx()
  plugin.apply(ctx)
  assert.equal(insertedStyles.length, 1, '应注入一份样式表')
  const css = insertedStyles[0].textContent
  for (const marker of [
    '.fm-root', '.fm-stats', '.fm-tabs', '.fm-layout.split', '.fm-skeleton', '.fm-toast', '.fm-outline-list', '.fm-hbtn', '@media',
    '@container fm', '.fm-settings', '.fm-cat-grid', '.fm-switch', '[data-accent="violet"]', '[data-density="compact"]',
    '[data-state="missing"] .fm-orb', '[data-state="attention"] .fm-orb', '.fm-spinning .fm-icon-btn',
  ]) {
    assert.ok(css.includes(marker), `样式应包含 ${marker}`)
  }
  for (const forbidden of ['@keyframes fm-flow', '@keyframes fm-breathe', '@keyframes fm-orbit', 'animation:fm-flow', 'animation:fm-breathe']) {
    assert.equal(css.includes(forbidden), false, `不应保留持续循环装饰动画 ${forbidden}`)
  }
  assert.equal(insertedStyles[0].dataset.plugin, 'dsh-meta-memory')
})

test('交互动画：入场、滑轨 tab、骨架屏、悬停、按下、刷新旋转、设置动效偏好与减少动效偏好', () => {
  const mod = loadClient()
  const plugin = mod.factory(() => fakeReact())
  const { ctx } = makeCtx()
  plugin.apply(ctx)
  const css = insertedStyles[0].textContent
  for (const marker of [
    '@keyframes fm-rise', '@keyframes fm-pop', '@keyframes fm-spin', '@keyframes fm-shimmer',
    'cubic-bezier', ':hover', ':active', ':focus-visible', 'transition:', 'transform:', 'prefers-reduced-motion',
    '.fm-tab-ind', '.fm-spinning .fm-icon-btn', '.fm-anim', '[data-motion="reduced"]', '.fm-switch::after',
  ]) {
    assert.ok(css.includes(marker), `样式应包含 ${marker}`)
  }
  assert.ok(source.includes("className: 'fm-main fm-anim'"), '入场动画类要挂到实际节点')
  assert.ok(source.includes('fm-icon-btn'), '刷新按钮图标旋转过渡')
  assert.ok(source.includes('disabled: busy'), '请求进行中禁用刷新按钮，防止重复请求')
  assert.ok(source.includes("className: 'fm-hbtn'"), '对话页头部按钮有独立样式')
})

test('交互与架构：深链复制、tab 键盘切换、长记忆目录双栏、空态引导，不轮询', () => {
  assert.ok(source.includes('navigator.clipboard'), '复制能力带剪贴板回退')
  assert.ok(source.includes("role: 'tablist'"), 'tab 列表有无障碍语义')
  assert.ok(source.includes("'aria-selected'"), 'tab 暴露选中状态')
  assert.ok(source.includes('onTabKeyDown'), '支持方向键切换 tab')
  assert.ok(source.includes('fm-tab-ind'), 'tab 有滑动指示条')
  assert.ok(source.includes('fm-skeleton'), '首次加载显示骨架屏')
  assert.ok(source.includes("const split = tab === 'tree'"), '目录页固定双栏：左大纲右正文')
  assert.ok(source.includes('empty.copyPrompt'), '空态提供复制写入提示')
})

test('界面偏好：按项目路径保存与读取，不读全局默认键', () => {
  const store = new Map()
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
  }
  store.set('dsh-meta-memory:ui-prefs:e:/demo/project', JSON.stringify({ accent: 'violet' }))
  store.set('dsh-meta-memory:ui-prefs', JSON.stringify({ accent: 'amber' }))

  function mount(workspace) {
    let index = 0
    const states = []
    const createElement = (type, props, ...children) => (typeof type === 'function'
      ? type({ ...(props ?? {}), children })
      : { type, props: props ?? {}, children })
    const react = {
      createElement,
      useState: (initial) => {
        const i = index
        index += 1
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
        return [states[i], () => {}]
      },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: typeof initial === 'function' ? initial() : initial }),
    }
    const mod = loadClient({ localStorage })
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const view = registrations.find((entry) => entry.options.name === 'conversation.view').component
    return view({ t: (key) => key, sessionId: 'sess-1', workspace })
  }

  assert.equal(mount('E:/demo/project').props['data-accent'], 'violet', '按项目路径读取对应偏好')
  assert.equal(mount('F:/other').props['data-accent'], 'theme', '其他项目不继承全局偏好')
  assert.ok(source.includes("const PREFS_KEY_PREFIX = 'dsh-meta-memory:ui-prefs:'"))
  assert.ok(source.includes('function prefsStorageKey(workspace)'))
})

test('设置页：只读展示全局/项目级 AGENTS.md，标明偏好与场景按项目保存，自定义说明可保存', () => {
  const overview = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'ready',
    handoff: '',
    tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0 },
    projectSettings: { version: 1, enabled: true, scene: 'custom', customGuidance: '只记接口命令', exists: true },
    habits: { exists: false, chars: 0, updatedAt: 0 },
    rules: {
      global: { scope: 'global', path: 'C:/Users/demo/.dsh/AGENTS.md', exists: true, chars: 8, lines: 1, content: '# 全局规则' },
      project: { scope: 'project', path: 'E:/demo/project/AGENTS.md', exists: false, chars: 0, lines: 0, content: '' },
    },
  }
  const states = ['settings', overview, false, false, '', null, null, null, '', null, null, 'all', '', {}, false, false, false, '只记接口命令']
  let stateIndex = 0
  const createElement = (type, props, ...children) => (typeof type === 'function'
    ? type({ ...(props ?? {}), children })
    : { type, props: props ?? {}, children })
  const react = {
    createElement,
    useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const mod = loadClient()
  const plugin = mod.factory(() => react)
  const { ctx, registrations, localeCalls } = makeCtx()
  plugin.apply(ctx)
  const view = registrations.find((entry) => entry.options.name === 'conversation.view').component
  const tree = view({ t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key), sessionId: 'sess-1', workspace: 'E:/demo/project' })
  const json = JSON.stringify(tree)
  assert.ok(json.includes('settings.rules'))
  assert.ok(json.includes('C:/Users/demo/.dsh/AGENTS.md'), '应显示全局 AGENTS.md 路径')
  assert.ok(json.includes('E:/demo/project/AGENTS.md'), '应显示项目级 AGENTS.md 路径')
  assert.ok(json.includes('settings.rulesPresent'))
  assert.ok(json.includes('settings.rulesMissing'))
  assert.ok(json.includes('settings.prefsScope'))
  assert.ok(json.includes('settings.language'), '设置页提供界面语言设置项')
  assert.ok(json.includes('settings.languageZh'))
  assert.ok(json.includes('settings.languageEn'))
  assert.ok(json.includes('settings.support'), '设置页底部提供默认折叠的赞赏支持')
  assert.ok(json.includes('fm-support'))
  assert.ok(source.includes("h('details', { className: 'fm-support', key: 'support' }"), '赞赏支持默认不展开')
  assert.ok(source.includes('fm-support-qr'), '展开后显示赞赏二维码')
  assert.ok(json.includes('settings.supportWechat') && json.includes('settings.supportAlipay'), '展开后提供微信与支付宝两种赞赏码')
  for (const [constant, asset] of [['REWARD_QR_WECHAT_DATA_URL', 'reward-qr-wechat.jpg'], ['REWARD_QR_ALIPAY_DATA_URL', 'reward-qr-alipay.jpg']]) {
    const pattern = new RegExp(`const ${constant} = 'data:image/jpeg;base64,([A-Za-z0-9+/=]+)'`)
    const embedded = pattern.exec(source)?.[1] ?? ''
    assert.ok(embedded !== '' && Buffer.from(embedded, 'base64').equals(readFileSync(join(root, 'assets', asset))), `内联 ${constant} 与 assets/${asset} 一致`)
  }
  const radioButtons = []
  const collect = (node) => {
    if (Array.isArray(node)) { node.forEach(collect); return }
    if (!node || typeof node !== 'object') return
    if (node.type === 'button' && node.props?.role === 'radio') radioButtons.push(node)
    if (Array.isArray(node.children)) node.children.forEach(collect)
  }
  collect(tree)
  const enButton = radioButtons.find((button) => JSON.stringify(button.children).includes('settings.languageEn'))
  assert.ok(enButton, '语言设置提供 English 选项')
  enButton.props.onClick()
  assert.deepEqual(localeCalls, ['en'], '点击语言选项调用 DSH 全局语言服务')
  assert.ok(json.includes('settings.projectSettings'))
  assert.ok(json.includes('settings.projectEnabled'), '设置页提供项目级启用开关')
  assert.ok(json.includes('settings.sceneCustom'))
  assert.ok(json.includes('只记接口命令'), '渲染项目内的自定义记录重点')
  assert.ok(json.includes('fm-textarea'), '自定义场景提供文本输入框')
  assert.ok(source.includes('`${API}/project-settings${withParams()}`'), '保存项目设置应请求 /project-settings')
  assert.ok(source.includes('`${API}/initialize${withParams()}`'), '初始化项目记忆应请求 /initialize')

  const emptyOverview = {
    ...overview,
    tree: { exists: false, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    projectSettings: { version: 1, enabled: false, scene: 'general', customGuidance: '', exists: true },
  }
  const offStates = ['settings', emptyOverview, false, false, '', null, null, null, '', null, null, 'all', '', {}, false, false, false, '']
  let offIndex = 0
  const offReact = {
    createElement,
    useState: () => { const value = offStates[offIndex]; offIndex += 1; return [value, () => {}] },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const offPlugin = mod.factory(() => offReact)
  const offRegistrations = makeCtx()
  offPlugin.apply(offRegistrations.ctx)
  const offView = offRegistrations.registrations.find((entry) => entry.options.name === 'conversation.view').component
  const offTree = offView({ t: (key) => key, sessionId: 'sess-1', workspace: 'E:/demo/project' })
  const offJson = JSON.stringify(offTree)
  assert.ok(offJson.includes('settings.projectDisabledHint'), '项目关闭时显示警告提示')
  assert.ok(offJson.includes('settings.initialize'), '空项目显示初始化项目记忆按钮')
  assert.ok(offJson.includes('"aria-checked":"false"'), '项目级开关反映关闭状态')
  assert.ok(source.includes("t('empty.promptTextDev')") && source.includes("t('empty.promptTextChat')") && source.includes("t('empty.promptTextCustom'"))
  assert.ok(source.includes('function emptyPromptText()'), '空项目复制提示应读取项目场景')

  const catalog = { ok: true, scope: 'hub', projects: [], status: overview.status, habits: overview.habits }
  const hubStates = [catalog, false, false, '', '', null, '', null, null, 'settings', null, false, null, '']
  let hubIndex = 0
  const hubReact = {
    createElement,
    useState: () => { const value = hubStates[hubIndex]; hubIndex += 1; return [value, () => {}] },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const hubMod = loadClient()
  const hubPlugin = hubMod.factory(() => hubReact)
  const hubCtx = makeCtx()
  hubPlugin.apply(hubCtx.ctx)
  const hubMain = hubCtx.registrations.find((entry) => entry.options.name === 'main').component
  const hubTree = hubMain({ t: (key) => key })
  const hubJson = JSON.stringify(hubTree)
  assert.ok(hubJson.includes('settings.prefsNoProject'), '总控设置页没有项目路径时不读写全局偏好')
  assert.ok(hubJson.includes('settings.projectSettingsNoProject'), '总控设置页提示项目设置需进入具体项目修改')
  assert.equal(hubJson.includes('fm-swatches'), false, '总控设置页不显示按项目的界面偏好控件')
})

test('渲染冒烟：接手 / 目录详情 / 空态 / 加载 / 错误 / 不可读 / 需整理状态都不抛错', () => {
  const OVERVIEW = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'ready',
    handoff: '- 目标　跑通导出',
    tree: {
      exists: true,
      unreadable: false,
      entries: 2,
      chars: 120,
      totalLines: 7,
      updatedAt: Date.now(),
      sections: [
        { title: '接手', lines: 2, chars: 40, preview: '目标 跑通导出' },
        { title: '决定', lines: 1, chars: 20, preview: '用 SQLite' },
      ],
    },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
  }

  function makeRenderer(states) {
    let stateIndex = 0
    const createElement = (type, props, ...children) => {
      if (typeof type === 'function') return type({ ...(props ?? {}), children })
      return { type, props: props ?? {}, children }
    }
    const react = {
      createElement,
      useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    }
    return { react, reset: () => { stateIndex = 0 } }
  }

  const scenarios = [
    // [tab, overview, loading, refreshing, error, detail, detailLoading, toast]
    ['handoff', OVERVIEW, false, false, '', null, null, null],
    ['tree', OVERVIEW, false, false, '', { title: '决定', content: '- 用 SQLite', lines: 1, chars: 12 }, null, null],
    ['tree', OVERVIEW, false, false, '', null, '决定', null],
    ['handoff', { ...OVERVIEW, state: 'attention', handoff: '' }, false, false, '', null, null, null],
    ['handoff', { ...OVERVIEW, state: 'missing', handoff: '', tree: { ...OVERVIEW.tree, exists: false, sections: [], entries: 0 } }, false, false, '', null, null, null],
    ['handoff', { ...OVERVIEW, state: 'error', handoff: '', tree: { ...OVERVIEW.tree, unreadable: true, sections: [] } }, false, false, '', null, null, null],
    ['handoff', null, true, false, '', null, null, null],
    ['handoff', null, false, false, '加载失败：HTTP 404', null, null, null],
    ['tree', OVERVIEW, false, true, '', null, null, { text: '已复制到剪贴板', bad: false }],
  ]

  for (const states of scenarios) {
    const mod = loadClient()
    const renderer = makeRenderer(states)
    const plugin = mod.factory(() => renderer.react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const view = registrations.find((entry) => entry.options.name === 'main').component
    const tree = view({ t: (fallbackKey, params) => fallbackKey, sessionId: 'sess-1' })
    assert.ok(tree && tree.type === 'div', `场景 ${states[0]} 应渲染出根节点`)
    assert.equal(tree.props['data-state'], states[1]?.state ?? 'missing')
  }
})

test('状态检查：总控与详情都显示可读的待整理原因', () => {
  const OVERVIEW = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'attention',
    handoff: '- 目标　跑通导出',
    health: { status: 'attention', issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] },
    tree: { exists: true, unreadable: false, entries: 2, chars: 120, totalLines: 7, updatedAt: Date.now(), sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
  }
  const CATALOG = {
    ok: true,
    scope: 'hub',
    projects: [{
      workspace: 'E:/demo/project', state: 'attention', exists: true, entries: 2, chars: 120,
      totalLines: 7, updatedAt: Date.now(), issues: ['handoff_too_long'],
    }],
    status: OVERVIEW.status,
  }
  function renderWith(states, opts = {}) {
    let stateIndex = 0
    const createElement = (type, props, ...children) => (typeof type === 'function' ? type({ ...(props ?? {}), children }) : { type, props: props ?? {}, children })
    const react = {
      createElement,
      useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    }
    const mod = loadClient()
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const component = registrations.find((entry) => entry.options.name === 'main').component
    return component({ t: (key) => key, ...opts })
  }

  const hubTree = renderWith([CATALOG, false, false, '', '', null])
  assert.ok(JSON.stringify(hubTree).includes('hub.issuePrefix'), '总控行应说明待整理原因')
  assert.ok(JSON.stringify(hubTree).includes('health.code.handoff_too_long'))

  const detailTree = renderWith(['overview', OVERVIEW, false, false, '', null, null, null], { sessionId: 'sess-1' })
  const detailJson = JSON.stringify(detailTree)
  assert.ok(detailJson.includes('health.attention'), '详情应显示待整理卡片标题')
  assert.ok(detailJson.includes('health.code.handoff_too_long'))
  assert.ok(detailJson.includes('health.attentionHint'))
  assert.ok(detailJson.includes('health.copyPrompt'), '待整理卡片应提供一键复制整理提示')
  assert.ok(detailJson.includes('health.recipient'), '待整理卡片应说明整理指令发给谁')
  assert.ok(detailJson.includes('health.copyHint'), '待整理卡片应说明复制后粘贴到哪里')
  assert.ok(source.includes('tidyPrompt'), '整理提示应带项目名和待整理项')
  assert.ok(source.includes('toast.promptCopied'), '复制整理提示后应有明确反馈')
})

test('总控筛选与排序：按名称/路径和状态筛选，支持排序与清除筛选', () => {
  const status = { enabled: true, inject: true, tools: true, maxInjectChars: 600 }
  const catalog = {
    ok: true,
    scope: 'hub',
    status,
    projects: [
      { workspace: 'E:/work/zeta', state: 'ready', exists: true, entries: 1, chars: 10, totalLines: 1, updatedAt: 100, issues: [], projectSettings: { enabled: true, scene: 'dev' } },
      { workspace: 'E:/work/alpha', state: 'attention', exists: true, entries: 2, chars: 20, totalLines: 2, updatedAt: 300, issues: ['handoff_too_long'], projectSettings: { enabled: true, scene: 'general' } },
      { workspace: 'E:/work/beta', state: 'missing', exists: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 200, issues: [], projectSettings: { enabled: false, scene: 'chat' } },
    ],
  }
  function renderHub(prefs) {
    const states = [catalog, false, false, '', '', prefs]
    let stateIndex = 0
    const createElement = (type, props, ...children) => (typeof type === 'function' ? type({ ...(props ?? {}), children }) : { type, props: props ?? {}, children })
    const react = {
      createElement,
      useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    }
    const mod = loadClient()
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const main = registrations.find((entry) => entry.options.name === 'main').component
    return main({ t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key) })
  }

  const defaultJson = JSON.stringify(renderHub(null))
  assert.ok(defaultJson.includes('hub.filterLabel'), '多个项目时显示筛选工具栏')
  assert.ok(defaultJson.includes('hub.sortLabel'))
  assert.ok(defaultJson.indexOf('E:/work/zeta') < defaultJson.indexOf('E:/work/alpha'), '默认顺序保持后端顺序')

  const byQuery = JSON.stringify(renderHub({ query: 'alpha', filter: 'all', sort: 'default' }))
  assert.ok(byQuery.includes('E:/work/alpha'))
  assert.equal(byQuery.includes('E:/work/zeta'), false)
  assert.equal(byQuery.includes('E:/work/beta'), false)
  assert.ok(byQuery.includes('hub.showingCount'))

  const byState = JSON.stringify(renderHub({ query: '', filter: 'attention', sort: 'default' }))
  assert.ok(byState.includes('E:/work/alpha'))
  assert.equal(byState.includes('E:/work/beta'), false)

  const disabledJson = JSON.stringify(renderHub({ query: '', filter: 'disabled', sort: 'default' }))
  assert.ok(disabledJson.includes('E:/work/beta'), '可按关闭元记忆筛选项目')
  assert.ok(disabledJson.includes('hub.disabledBadge'))
  assert.ok(disabledJson.includes('hub.projectScene'))
  assert.equal(disabledJson.includes('E:/work/zeta'), false)
  assert.equal(disabledJson.includes('E:/work/alpha'), false)
  const defaultSceneJson = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'default' }))
  assert.ok(defaultSceneJson.includes('settings.sceneDev'), '非通用场景在项目元信息中展示')
  assert.equal(defaultSceneJson.includes('hub.projectScene:{"scene":"settings.sceneGeneral"}'), false, '通用场景不额外显示场景标签')

  const byRecent = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'recent' }))
  assert.ok(byRecent.indexOf('E:/work/alpha') < byRecent.indexOf('E:/work/beta'))
  assert.ok(byRecent.indexOf('E:/work/beta') < byRecent.indexOf('E:/work/zeta'))

  const byAttention = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'attention' }))
  assert.ok(byAttention.indexOf('E:/work/alpha') < byAttention.indexOf('E:/work/beta'))
  assert.ok(byAttention.indexOf('E:/work/beta') < byAttention.indexOf('E:/work/zeta'))

  const byName = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'name' }))
  assert.ok(byName.indexOf('E:/work/alpha') < byName.indexOf('E:/work/beta'))
  assert.ok(byName.indexOf('E:/work/beta') < byName.indexOf('E:/work/zeta'))

  const noMatch = JSON.stringify(renderHub({ query: 'zzz', filter: 'all', sort: 'default' }))
  assert.ok(noMatch.includes('hub.noMatch'))
  assert.ok(noMatch.includes('hub.clearFilters'))
  assert.equal(noMatch.includes('E:/work/alpha'), false)
})

test('总控：侧栏 main（无 sessionId）渲染项目总控台并可进入项目详情，会话视图保持单项目', () => {
  const OVERVIEW = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'ready',
    handoff: '- 目标　跑通导出',
    tree: {
      exists: true,
      unreadable: false,
      entries: 2,
      chars: 120,
      totalLines: 7,
      updatedAt: Date.now(),
      sections: [
        { title: '接手', lines: 2, chars: 40, preview: '目标 跑通导出' },
        { title: '决定', lines: 1, chars: 20, preview: '用 SQLite' },
      ],
    },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
  }
  const CATALOG = {
    ok: true,
    scope: 'hub',
    projects: [
      { workspace: 'E:/demo/project', state: 'attention', exists: true, entries: 2, chars: 120, totalLines: 7, updatedAt: Date.now(), issues: ['no_handoff'] },
    ],
    status: OVERVIEW.status,
  }

  function makeRenderer(states) {
    let stateIndex = 0
    const createElement = (type, props, ...children) => {
      if (typeof type === 'function') return type({ ...(props ?? {}), children })
      return { type, props: props ?? {}, children }
    }
    const react = {
      createElement,
      useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    }
    return { react }
  }

  const cases = [
    ['加载中', [null, true, false, '', '', null], (tree) => tree.props['data-view'] === 'hub' && tree.props['data-state'] === 'missing'],
    ['空目录', [{ ok: true, scope: 'hub', projects: [], status: OVERVIEW.status }, false, false, '', '', null], (tree) => JSON.stringify(tree).includes('hub.empty')],
    ['项目列表', [CATALOG, false, false, '', '', null], (tree) => tree.props['data-state'] === 'attention' && JSON.stringify(tree).includes('E:/demo/project')],
    ['进入项目详情', [CATALOG, false, false, '', 'E:/demo/project', null, '', null, null, 'projects', null, 'overview', OVERVIEW, false, false, '', null, null, null], (tree) => tree.props['data-state'] === 'ready' && JSON.stringify(tree).includes('hub.back')],
  ]
  for (const [label, states, verify] of cases) {
    const mod = loadClient()
    const renderer = makeRenderer(states)
    const plugin = mod.factory(() => renderer.react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const main = registrations.find((entry) => entry.options.name === 'main').component
    const tree = main({ t: (key) => key })
    assert.ok(tree && tree.type === 'div', `${label} 应渲染出根节点`)
    assert.equal(verify(tree), true, `${label} 渲染结果不符合预期`)
  }

  // 对话内视图带 sessionId，仍然直接渲染当前项目的单项目视图。
  const mod = loadClient()
  const renderer = makeRenderer(['handoff', OVERVIEW, false, false, '', null, null, null])
  const plugin = mod.factory(() => renderer.react)
  const { ctx, registrations } = makeCtx()
  plugin.apply(ctx)
  const view = registrations.find((entry) => entry.options.name === 'conversation.view').component
  const tree = view({ t: (key) => key, sessionId: 'sess-1' })
  assert.equal(tree.props['data-view'], undefined)
  assert.equal(tree.props['data-state'], 'ready')
  assert.equal(JSON.stringify(tree).includes('hub.title'), false)

  assert.ok(source.includes('overview?scope=hub'))
  assert.ok(source.includes("params.set('workspace', workspace)"), '总控进入项目详情后请求要带 workspace 参数')
})

test('失败路径与口径：错误码文案统一、不可读不误报 404、需整理与不可读分开统计', () => {
  assert.equal((source.match(/function errorTextFor/g) ?? []).length, 1, 'Panel 与总控共用一份错误文案转换')
  for (const code of ["'DISABLED'", "'FORBIDDEN'", "'TIMEOUT'", "'NETWORK'"]) {
    assert.ok(source.includes(code), `错误文案应区分 ${code}`)
  }
  assert.ok(source.includes("t('error.disabled')"))
  assert.ok(source.includes("t('error.forbidden')"))
  assert.ok(source.includes("t('error.unreadable')"))
  assert.ok(source.includes("const attentionCount = projects.filter((project) => project.state === 'attention').length"))

  const status = { enabled: true, inject: true, tools: true, maxInjectChars: 600 }
  const base = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'error',
    handoff: '',
    tree: { exists: true, unreadable: true, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status,
  }
  function mount(states, props) {
    let stateIndex = 0
    const createElement = (type, props2, ...children) => (typeof type === 'function'
      ? type({ ...(props2 ?? {}), children })
      : { type, props: props2 ?? {}, children })
    const react = {
      createElement,
      useState: () => { const value = states[stateIndex]; stateIndex += 1; return [value, () => {}] },
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    }
    const mod = loadClient()
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const main = registrations.find((entry) => entry.options.name === 'main').component
    return main({ t: (key) => key, ...(props ?? {}) })
  }
  function walk(node, visit) {
    if (node === null || typeof node !== 'object') return
    visit(node)
    for (const child of node.children ?? []) walk(child, visit)
  }

  const unreadable = JSON.stringify(mount(['handoff', base, false, false, '', null, null, null], { sessionId: 's1' }))
  assert.ok(unreadable.includes('error.unreadable'))
  assert.equal(unreadable.includes('error.route'), false, '记忆不可读不应提示接口 404')

  const errorProject = { workspace: 'E:/work/bad', state: 'error', exists: true, entries: 0, chars: 0, totalLines: 0, updatedAt: 1, issues: [] }
  const attentionProject = { workspace: 'E:/work/todo', state: 'attention', exists: true, entries: 2, chars: 30, totalLines: 2, updatedAt: 2, issues: ['handoff_too_long'] }
  const catalog = { ok: true, scope: 'hub', status, projects: [attentionProject, errorProject] }
  const hub = mount([catalog, false, false, '', '', { query: '', filter: 'attention', sort: 'default' }])
  assert.equal(hub.props['data-state'], 'attention')
  const hubJson = JSON.stringify(hub)
  assert.ok(hubJson.includes('E:/work/todo'))
  assert.equal(hubJson.includes('E:/work/bad'), false, '需整理筛选不应混入不可读项目')
  assert.ok(hubJson.includes('hub.projectChars'))

  let attentionValue = null
  walk(hub, (node) => {
    if (node.props?.className === 'fm-stat' && JSON.stringify(node).includes('hub.statAttention')) {
      walk(node, (inner) => {
        if (inner.props?.className === 'n') attentionValue = inner.children[0]
      })
    }
  })
  assert.equal(attentionValue, 1, '需整理统计只计算 attention，不把 error 算进去')

  const errorOnly = mount([{ ...catalog, projects: [errorProject] }, false, false, '', '', null])
  assert.equal(errorOnly.props['data-state'], 'error')
  const errorFiltered = JSON.stringify(mount([catalog, false, false, '', '', { query: '', filter: 'other', sort: 'default' }]))
  assert.ok(errorFiltered.includes('E:/work/bad'))
  assert.equal(errorFiltered.includes('E:/work/todo'), false)
})