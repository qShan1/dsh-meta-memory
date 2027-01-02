// 客户端契约与交互测试：模块/槽位注册、双语词条、快捷键、总控台命令栏、设置和会话菜单；使用模拟宿主与轻量 Hook 运行时。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createClientHooks } from './helpers/client-hooks.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')
const zh = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'))
const en = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function fakeReact() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: 0 }),
  }
}

// 组件状态通过 test/helpers/client-hooks.mjs 的语义槽位注入，按组件实例隔离，不再维护整棵树的位置数组。

const insertedStyles = []

function loadClient(extra = {}) {
  let mod = null
  insertedStyles.length = 0
  const sandbox = {
    window: {
      __ModuleLoader__: { load(definition) { mod = definition } },
      addEventListener() {},
      removeEventListener() {},
    },
    console,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    fetch: () => { throw new Error('not called in this test') },
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
      head: { appendChild: (tag) => insertedStyles.push(tag) },
      addEventListener() {},
      removeEventListener() {},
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

const defaultT = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key)

function mountClientView({ slot = 'main', props = {}, overrides = {}, clientOptions = {}, ctxBundle = makeCtx(), t = defaultT } = {}) {
  const mod = loadClient(clientOptions)
  const hooks = createClientHooks(overrides)
  const plugin = mod.factory(() => hooks.react)
  plugin.apply(ctxBundle.ctx)
  const component = ctxBundle.registrations.find((entry) => entry.options.name === slot).component
  const render = (nextProps = {}) => hooks.mount(component, { t, ...props, ...nextProps })
  return { tree: render(), hooks, render, ctxBundle, registrations: ctxBundle.registrations }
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
  assert.ok(source.includes(`const PLUGIN_VERSION = '${pkg.version}'`), '客户端内置版本号与 package.json 保持一致，公告接口不可用时也能显示当前版本')
})

test('客户端：项目目录与总控台提供 Ctrl/Cmd+K 搜索快捷键并避开可编辑元素', () => {
  const panel = readFileSync(join(root, 'src', 'client', '60-panel.js'), 'utf8')
  const hub = readFileSync(join(root, 'src', 'client', '65-hub.js'), 'utf8')
  for (const [name, text, id] of [['目录', panel, 'fm-dir-search'], ['总控台', hub, 'fm-hub-search']]) {
    assert.match(text, /key === 'k'/, `${name}快捷键应识别 K`)
    assert.match(text, /ctrlKey \|\| event\?\.metaKey/, `${name}快捷键应支持 Ctrl 与 Cmd`)
    assert.match(text, new RegExp(`getElementById\\('${id}'\\)`), `${name}快捷键应聚焦对应搜索框`)
    assert.match(text, /isContentEditable === true/, `${name}快捷键不应抢占可编辑元素输入`)
  }
})

test('总控台精简：不再渲染工作区脉搏命令栏与待整理清单，项目列表承担状态入口', () => {
  const catalog = {
    ok: true,
    scope: 'hub',
    projects: [{ workspace: 'E:/demo/missing', state: 'missing', exists: false, entries: 0, chars: 0, issues: [] }],
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
  }
  const renderHub = (hub) => mountClientView({
    t: (key, params) => params ? `${key}:${params.count}` : key,
    overrides: { HubPanel: { catalog, loading: false, ...hub } },
  }).tree
  const walk = (node, out = []) => {
    if (Array.isArray(node)) { node.forEach((item) => walk(item, out)); return out }
    if (!node || typeof node !== 'object') return out
    out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((item) => walk(item, out))
    return out
  }
  const nodes = walk(renderHub({}))
  assert.equal(nodes.some((node) => node.props?.className === 'fm-command-bar fm-anim'), false, '总控台不再渲染与刷新/搜索重复的工作区脉搏命令栏')
  assert.equal(nodes.some((node) => typeof node.props?.className === 'string' && node.props.className.startsWith('fm-card fm-queue')), false, '待整理清单不再占用项目列表上方空间')
  assert.ok(nodes.some((node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-project')), '项目列表仍提供项目入口与状态徽标')
  assert.equal(source.includes('hubCommandBar(') && source.includes('hubAttentionQueue('), true, '旧函数保留但不再从总控台调用')

  const loadingNodes = walk(mountClientView({
    t: (key) => key,
    overrides: { HubPanel: { catalog: null, loading: true, hubView: 'projects' } },
  }).tree)
  assert.equal(loadingNodes.some((node) => node.props?.className === 'fm-command-bar fm-anim'), false, '加载态同样不显示命令栏')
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
  assert.ok(zh['empty.promptTextChat'].includes('用户明确说出的稳定偏好') && zh['empty.promptTextChat'].includes('变化时更新旧条目'), '聊天初始化模板记录用户明确说出的稳定偏好并在变化时更新')
  assert.ok(en['empty.promptTextChat'].includes('user-stated stable preferences') && en['empty.promptTextChat'].includes('update the old entry'), '英文聊天初始化模板同步偏好规则')
  for (const [dict, limit] of [[zh, 105], [en, 260]]) {
    const prompts = Object.keys(dict).filter(k => /^tidy.(genericPrompt|prompt[A-Z])|^empty.(promptText|seedPrompt)|^menu.(sediment|remember|create)Prompt/.test(k))
    assert.ok(prompts.length >= 14)
    for (const key of prompts) {
      assert.ok(dict[key].length <= limit, key)
      assert.doesNotMatch(dict[key], /meta_memory_|read all|every entry|全部条目|逐条读取|必须调用/i)
    }
    assert.ok(dict['tidy.promptIssues'].includes('{issues}') && dict['tidy.styleNote'].includes('{style}'))
  }
  assert.match(zh['tidy.genericPrompt'], /最新明确说法.+跳过/)
  assert.match(zh['tidy.promptConflict'], /无法判断时保留原文/)
  assert.match(zh['tidy.promptSlim'], /不能仅因长期未用就删/)
  assert.match(zh['tidy.promptDistill'], /适用条件/)
  assert.match(en['tidy.genericPrompt'], /preserve scope/i)
  assert.equal(zh['health.promptText'], undefined, '旧版固定整理提示已由带已知项的智能维护提示替代')
  assert.ok(zh['settings.memoryStyle'] === '记忆写法' && zh['settings.memoryStyleHint'].includes('不自动改写已有记忆'), '记忆写法词条说明影响范围')
  assert.ok(zh['settings.memoryStyleMinimal'] === '极简' && zh['settings.memoryStyleBrief'] === '简' && zh['settings.memoryStyleCaveman'] === '穴居人' && zh['settings.memoryStyleStandard'] === '标准' && zh['settings.memoryStyleDetailed'] === '详细', '记忆写法包含五种完整预设')
  assert.equal(zh['settings.memoryStyleStructured'], undefined, '旧结构化写法不再作为全局预设')
  assert.ok(zh['settings.memoryStyleExampleCaveman'].includes('=') && zh['settings.memoryStyleExampleDetailed'].includes('周会'), '记忆写法提供可感知的中性示例')
  assert.ok(zh['settings.memoryStyleExampleStandard'].includes('周会') && zh['settings.memoryStyleExampleStandard'].includes('会议室'), '记忆写法示例使用中性日常格式，不混入具体技术或文件名')
  assert.equal(/SQLite|repo\.ts|engine\/config\.js|npm test/.test(JSON.stringify(zh)), false, '词条示例不出现具体技术或文件名')
  assert.ok(en['settings.memoryStyle'] === 'Memory writing style' && en['settings.memoryStyleMinimal'] === 'Minimal' && en['settings.memoryStyleCaveman'] === 'Caveman' && en['settings.memoryStyleDetailed'] === 'Detailed', '英文记忆写法与新预设同步')
  assert.ok(zh['tidy.styleNote'].includes('{style}') && zh['settings.autoEvolve'].includes('整理提示'), '会话提示不暗示已完成自动更新')
  assert.equal(en['settings.autoEvolve'].includes('Self-evolving'), false)
  assert.equal(zh['settings.projectAutoEvolve'].includes('自进化'), false)
  assert.ok(zh['health.code.conflicting_values'] === '数值可能冲突' && en['health.code.conflicting_values'] === 'Possible conflicting values' && source.includes("'conflicting_values'"), '数值可能冲突项在中英文界面都有映射')
  assert.ok(zh['settings.sceneDescChat'].includes('喜欢/不喜欢') && zh['settings.sceneDescDev'].includes('协作偏好') && zh['settings.sceneDescStandard'].includes('用户稳定偏好') && zh['settings.sceneDescDesign'].includes('设计决策'), '各场景说明同步记录重点')
  assert.ok(zh['settings.sceneHint'].includes('不限制思考或回答方式') && zh['settings.sceneHint'].includes('可与记忆写法自由组合'), '场景说明明确不限制智能体且与写法独立')
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  assert.equal(readme.includes('零依赖'), false, 'README 不再承诺零依赖等定位')
  assert.ok(readme.includes('长期记忆系统') && readme.includes('PROJECT_MEMORY.md') && readme.includes('为什么需要长期记忆') && readme.includes('它和常见做法有什么不同'), 'README 以真实用途与差异定位开场，并说明记忆载体')
  assert.ok(readme.includes('快速开始') && readme.includes('隐私与许可'), 'README 保留必要的使用与许可说明')
  const iconSvg = readFileSync(join(root, 'icon.svg'), 'utf8')
  assert.ok(iconSvg.includes('linearGradient') && iconSvg.includes('rx="4.5"') && !iconSvg.includes('M18 16h20'), '插件图标使用无嘴圆角小脸，替换旧文档线稿')
})

test('槽位：插件页 / 侧栏 / 主页面 / 会话标签 / 会话头部按钮各注册一次，参数与入口正确', () => {
  const mod = loadClient()
  const plugin = mod.factory(() => fakeReact())
  const { ctx, registrations, counts } = makeCtx()
  plugin.apply(ctx)
  assert.deepEqual(registrations.map((r) => r.options.name), [
    'plugins.bundle.config', 'sidebar.panellist', 'main', 'conversation.view', 'conversation.session.header.utilities', 'conversation.input.left',
  ])
  const [pluginConfig, sidebar, main, view, header, composerBridgeEntry] = registrations.map((r) => r.options)
  assert.equal(composerBridgeEntry.id, 'meta-memory-composer-bridge')
  assert.equal(composerBridgeEntry.locale, 'metaMemory')
  assert.equal(registrations[5].component({
    sessionId: 'sess-9',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft() {} },
  }), null, '输入框桥接槽位不渲染可见 DOM')

  assert.equal(pluginConfig.key, 'dsh-meta-memory')
  assert.equal(pluginConfig.locale, 'metaMemory')

  assert.equal(sidebar.id, 'meta-memory')
  assert.equal(typeof sidebar.order, 'number')
  assert.equal(typeof sidebar.label, 'function')
  assert.equal(sidebar.label(), 'T:metaMemory:tab.memory')
  const sidebarIcon = registrations[1].component({ size: 16 })
  assert.equal(sidebarIcon.type, 'svg')
  assert.equal(sidebarIcon.children.filter((node) => node.type === 'rect').length, 3, '侧栏图标为圆角身体轮廓加两只眼睛')
  assert.ok(sidebarIcon.children.every((node) => node.type === 'rect'), '侧栏图标不再使用旧书签文档线条')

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
  assert.equal(button.props['aria-haspopup'], 'menu', '右上角按钮点击展开菜单')
  assert.equal(button.props.className, 'fm-hbtn')
  assert.ok(source.includes("tr('menu.open')"), '菜单里提供打开元记忆面板入口')
  assert.ok(source.includes('closeThenOpen'), '菜单项先收起菜单再打开面板')
  button.props.onClick()
  assert.deepEqual(counts.panels, ['meta-memory'], '按钮点击只展开菜单，不直接打开面板')
})

test('缺记忆引导与未启用状态：空白或已有会话的缺记忆项目都会提示创建；菜单显示未启用圆点与创建入口；暂不后不再重复请求', async () => {
  const rows = { 'sess-1': { blank: true, cwd: 'E:/Demo/Project/' } }
  const makeStore = () => ({
    values: new Map(),
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null },
    setItem(key, value) { this.values.set(key, String(value)) },
    removeItem(key) { this.values.delete(key) },
  })
  const makeHeader = ({ store, overview }) => {
    const calls = []
    const copied = []
    const fetchImpl = async (url) => {
      calls.push(url)
      return { ok: true, status: 200, json: async () => overview }
    }
    const states = []
    let stateCursor = 0
    let effectCursor = 0
    let callbackCursor = 0
    let refCursor = 0
    let queued = []
    const depsSlots = []
    const callbackSlots = []
    const refSlots = []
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
      useCallback: (fn, deps) => {
        const i = callbackCursor
        callbackCursor += 1
        const prev = callbackSlots[i]
        const changed = prev === undefined || deps === undefined || prev.deps.length !== deps.length || prev.deps.some((value, index) => !Object.is(value, deps[index]))
        if (changed) callbackSlots[i] = { fn, deps: deps ?? [] }
        return callbackSlots[i].fn
      },
      useRef: (initial) => {
        const i = refCursor
        refCursor += 1
        if (!(i in refSlots)) refSlots[i] = { current: typeof initial === 'function' ? initial() : initial }
        return refSlots[i]
      },
    }
    const mod = loadClient({ localStorage: store, fetch: fetchImpl, AbortController, setTimeout, clearTimeout, navigator: { clipboard: { writeText: async (text) => { copied.push(String(text)) } } } })
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const component = registrations.find((entry) => entry.options.name === 'conversation.session.header.utilities').component
    const render = () => {
      stateCursor = 0
      effectCursor = 0
      callbackCursor = 0
      refCursor = 0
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
    return { calls, copied, render, openCount: () => openCount }
  }

  const renderSettled = async (header) => {
    let tree = header.render()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // 状态请求返回后，引导 effect 再触发一次渲染
    tree = header.render()
    tree = header.render()
    return tree
  }
  const findByClass = (node, className, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (node.props?.className === className) out.push(node)
    for (const child of node.children ?? []) findByClass(child, className, out)
    return out
  }
  const findByClassToken = (node, token, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (String(node.props?.className ?? '').split(/\s+/).includes(token)) out.push(node)
    for (const child of node.children ?? []) findByClassToken(child, token, out)
    return out
  }

  const store = makeStore()
  const header = makeHeader({ store, overview: { ok: true, tree: { exists: false } } })
  const overviewCalls = (instance) => instance.calls.filter((url) => String(url).includes('/overview'))
  const updateCalls = (instance) => instance.calls.filter((url) => String(url).endsWith('/update'))
  let tree = await renderSettled(header)
  assert.deepEqual(overviewCalls(header), [`/dsh-meta-memory/api/overview?session=sess-1&workspace=${encodeURIComponent('E:/Demo/Project/')}`])
  assert.equal(updateCalls(header).length, 1, '每次启动 DSH 加载插件时自动检查更新一次')
  assert.ok(JSON.parse(store.getItem('dsh-meta-memory:update-check')).lastCheckedAt > 0, '自动检查时间写入本地偏好')
  assert.equal(findByClass(tree, 'fm-hbtn-dot')[0].props['data-state'], 'missing', '没有 PROJECT_MEMORY.md 时状态圆点为未启用（虚线空心）')
  const popup = tree.children.find((child) => child && child.props?.className === 'fm-onboard')
  assert.ok(popup, '缺记忆的会话应弹出项目引导')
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
  assert.equal(overviewCalls(header).length, 1)
  assert.equal(updateCalls(header).length, 1, '首次自动检查只触发一次，不重复请求')

  // 点击右上角状态按钮：菜单显示未启用状态、创建提示和复制创建提示词入口
  const missingButton = findByClass(tree, 'fm-hbtn')[0]
  missingButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 10))
  tree = header.render()
  tree = header.render()
  const missingMenu = findByClass(tree, 'fm-hmenu')[0]
  assert.ok(missingMenu, '点击状态按钮展开菜单')
  const missingMenuJson = JSON.stringify(missingMenu)
  assert.ok(missingMenuJson.includes('menu.statusMissing'), '菜单状态行显示未启用')
  assert.ok(missingMenuJson.includes('menu.createHint'), '菜单提供创建提示')
  assert.ok(missingMenuJson.includes('menu.createOpen') && missingMenuJson.includes('menu.createCopy'), '菜单提供去创建与复制创建提示词入口')
  assert.equal(findByClass(missingMenu, 'fm-hmenu-status-dot')[0].props['data-state'], 'missing', '菜单状态圆点显示未启用')
  const createCopyButton = findByClassToken(missingMenu, 'fm-hmenu-create-btn').find((node) => JSON.stringify(node.children).includes('menu.createCopy'))
  assert.ok(createCopyButton, '存在复制创建提示词按钮')
  await createCopyButton.props.onClick()
  assert.deepEqual(header.copied, ['menu.createPrompt'], '复制创建提示词到剪贴板')

  const again = makeHeader({ store, overview: { ok: true, tree: { exists: false } } })
  const againTree = await renderSettled(again)
  assert.equal(overviewCalls(again).length, 1, '已看过的项目只为状态圆点刷新一次概览，不再重复弹引导')
  assert.equal(updateCalls(again).length, 1, '每次启动 DSH 都会自动检查更新一次')
  assert.equal(againTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false)

  const existing = makeHeader({ store: makeStore(), overview: { ok: true, tree: { exists: true } } })
  const existingTree = await renderSettled(existing)
  assert.equal(overviewCalls(existing).length, 1)
  assert.equal(existingTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false, '已有记忆的项目不弹引导')

  // 非空白会话同样会提示创建，避免已有对话里看不到创建入口
  rows['sess-1'] = { blank: false, cwd: 'E:/Demo/Project/' }
  const active = makeHeader({ store: makeStore(), overview: { ok: true, tree: { exists: false } } })
  const activeTree = await renderSettled(active)
  assert.ok(activeTree.children.some((child) => child && child.props?.className === 'fm-onboard'), '已有对话的缺记忆项目也应弹出创建提示')

  const disabledStore = makeStore()
  const disabled = makeHeader({ store: disabledStore, overview: { ok: true, tree: { exists: false }, projectSettings: { enabled: false } } })
  const disabledTree = await renderSettled(disabled)
  assert.equal(disabledTree.children.some((child) => child && child.props?.className === 'fm-onboard'), false, '项目已关闭元记忆时不弹引导')
  assert.equal(disabledStore.getItem('dsh-meta-memory:onboarding:e:/demo/project'), null, '关闭的项目不写入“已看过”标记')
  assert.equal(disabledTree.children[0].children[0].props['data-state'], 'disabled', '项目关闭时状态圆点显示已关闭')

  const goStore = makeStore()
  const goHeader = makeHeader({ store: goStore, overview: { ok: true, tree: { exists: false } } })
  const goTree = await renderSettled(goHeader)
  const goPopup = goTree.children.find((child) => child && child.props?.className === 'fm-onboard')
  goPopup.children[2].children[0].props.onClick()
  assert.equal(goHeader.openCount(), 1, '去项目设置应切到主面板')
  assert.equal(goStore.getItem('dsh-meta-memory:onboarding:e:/demo/project'), '1')
  assert.ok(source.includes('OPEN_SETTINGS_EVENT'))
  assert.ok(source.includes('pendingProjectIntent'))
  assert.ok(source.includes('navigationNonce'), '总控打开项目时把设置页作为导航意图并支持重复触发')
})

test('接口：只调用 /dsh-meta-memory/api 概览、分段与本地全文检索；使用命名空间绝对路径', () => {
  assert.ok(source.includes("const API = '/dsh-meta-memory/api'"))
  assert.equal(source.includes("const API = 'api/dsh-meta-memory'"), false)
  assert.equal(source.includes("const API = '/api/dsh-meta-memory'"), false)
  assert.ok(source.includes('${API}/search${withParams()}'), '目录使用项目内检索接口')
  assert.equal(source.includes('/health'), false, '健康度只给 AI 工具，面板不请求')
  assert.ok(source.includes('AbortController'))
  assert.ok(source.includes("cache: 'no-store'"))
  assert.ok(source.includes("credentials: 'same-origin'"))
})

test('防死循环：t 稳定且不依赖每次渲染都变的 props.t；插件语言不调用 DSH 全局 setLocale；不轮询', () => {
  assert.ok(source.includes('function usePluginT(hostT)'))
  assert.ok(source.includes('hostRef.current = hostT'))
  assert.ok(source.includes('prefRef.current = pref'))
  assert.ok(source.includes('prefRef.current(key') === false)
  assert.ok(source.includes('const t = useCallback((key, params) => {'))
  assert.equal(source.includes('ctx.locale.setLocale'), false, '插件语言不再调用 DSH 全局语言服务')
  assert.equal(source.includes('setLocale('), false, '插件语言不再修改整个软件的界面语言')
  assert.ok(source.includes("const UI_LOCALE_KEY = 'dsh-meta-memory:ui-locale'"))
  assert.equal(source.includes('[translate])'), false)
  assert.equal(source.includes('setInterval'), false, '不挂轮询定时器')
  assert.ok(source.includes('visibilitychange'), '回到页面时静默刷新一次')
  assert.ok(source.includes('new EventSource('), '写入状态用本地 SSE 推送而不是轮询')
  assert.equal(source.includes('new EventSource(') && source.includes('setInterval'), false)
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
    '.fm-set-row.fm-set-row-col{flex-direction:column;align-items:stretch;gap:8px}',
    '.fm-set-row.fm-set-row-col>.fm-seg{align-self:flex-start;max-width:100%}',
  ]) {
    assert.ok(css.includes(marker), `样式应包含 ${marker}`)
  }
  for (const forbidden of ['@keyframes fm-orbit', 'animation:fm-orbit', '@keyframes fm-breathe', 'animation:fm-breathe']) {
    assert.equal(css.includes(forbidden), false, `不应保留持续循环装饰动画 ${forbidden}`)
  }
  for (const marker of ['@keyframes fm-stream-dash', '.fm-flow-band', '.fm-overview-stream', '.fm-flow-band.is-static .fm-flow-pulse']) {
    assert.ok(css.includes(marker), `概览流式轨迹应包含受控流线样式 ${marker}`)
  }
  for (const forbidden of ['__removed__']) {
    assert.equal(css.includes(forbidden), false, `不应保留持续循环装饰动画 ${forbidden}`)
  }
  for (const marker of ['@keyframes fm-ambient-halo', '@keyframes fm-ambient-glow', '.fm-face-host .bwface', '.fm-tree-watermark']) {
    assert.ok(css.includes(marker), `应包含动态小脸与受控的轻呼吸样式 ${marker}`)
  }
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^}]*fm-hero-icon::after/, '减少动效偏好下应关闭呼吸感')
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
  assert.ok(source.includes('const hasDetail = detail !== null || detailLoading !== null'), '目录页无详情时单栏全宽，有详情时双栏')
  assert.ok(source.includes('empty.copyPrompt'), '空态提供复制写入提示')
})

test('界面偏好：项目存储键保持隔离，外观与动效统一从全局偏好读取', () => {
  const store = new Map()
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
  }
  store.set('dsh-meta-memory:ui-prefs:e:/demo/project', JSON.stringify({ accent: 'violet' }))
  store.set('dsh-meta-memory:ui-prefs', JSON.stringify({ accent: 'amber' }))
  store.set('dsh-meta-memory:ui-global', JSON.stringify({ accent: 'teal', density: 'compact', motion: 'full' }))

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

  assert.equal(mount('E:/demo/project').props['data-accent'], 'teal', '强调色读取全局偏好，不再用项目旧偏好覆盖')
  assert.equal(mount('F:/other').props['data-accent'], 'teal', '不同项目共享全局外观与动效')
  assert.equal(mount('E:/demo/project').props['data-density'], 'compact', '界面密度从全局偏好读取')
  assert.equal(mount('E:/demo/project').props['data-motion'], 'full', '动效总开关从全局偏好读取')
  assert.ok(source.includes("const PREFS_KEY_PREFIX = 'dsh-meta-memory:ui-prefs:'"))
  assert.ok(source.includes('function prefsStorageKey(workspace)'))
  assert.ok(source.includes('function withGlobalAppearancePrefs(prefs, globalUi)'))
})

test('设置页与概览：规则卡片移到概览并支持编辑，标明偏好与场景按项目保存，自定义说明可保存', () => {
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
  const settings = mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-1', workspace: 'E:/demo/project' },
    overrides: { Panel: { tab: 'settings', overview, loading: false } },
  })
  const tree = settings.tree
  const json = JSON.stringify(tree)
  assert.equal(json.includes('settings.rules'), false, '规则文件不再放在项目设置里')
  assert.equal(json.includes('C:/Users/demo/.dsh/AGENTS.md'), false, '设置页不再重复展示 AGENTS.md 路径')
  const overviewTree = mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-1', workspace: 'E:/demo/project' },
    overrides: { Panel: { tab: 'overview', overview, loading: false } },
  }).tree
  const overviewJson = JSON.stringify(overviewTree)
  assert.ok(overviewJson.includes('settings.rules') && overviewJson.includes('fm-rules-card'), '概览展示规则文件卡片')
  assert.ok(overviewJson.includes('settings.rulesProject'), '项目概览规则卡片直接绑定项目级规则，不再切换全局/项目')
  assert.equal(overviewJson.includes('settings.rulesGlobal'), false, '项目概览不再出现全局规则切换按钮')
  assert.equal(overviewJson.includes('fm-rule-preview'), false, '规则预览默认收起，点击查看或编辑后展开')
  assert.ok(overviewJson.includes('settings.rulesEdit') && source.includes('`${API}/rules${buildParams()}`'), '规则卡片提供编辑入口并接入 /rules 接口')
  assert.ok(json.includes('settings.prefsScope'))
  assert.ok(json.includes('settings.language'), '设置页提供插件界面语言设置项')
  assert.ok(json.includes('settings.languageZh'))
  assert.ok(json.includes('settings.languageEn'))
  assert.ok(json.includes('settings.languageAuto'), '设置页提供跟随 DSH 选项')
  assert.ok(json.includes('settings.subagent'), '设置页提供子智能体记忆策略')
  assert.ok(json.includes('settings.tidyPrompt'), '设置页提供记忆维护入口')
  assert.ok(json.includes('settings.tidySmartTitle') && json.includes('settings.tidySmartCopy'), '设置页提供智能维护主入口')
  assert.ok(json.includes('settings.tidyFlowJudge') && json.includes('settings.tidyFlowReport') && json.includes('fm-tidy-flow'), '设置页展示判断→维护→复查→汇报链路')
  assert.ok(json.includes('settings.tidyPresetStandard') && json.includes('settings.tidyPresetDistill') && json.includes('settings.tidyPresetSlim') && json.includes('settings.tidyPresetConflict') && json.includes('settings.tidyPresetHandoff'), '手动指定动作保留多种专项模板并新增蒸馏')
  assert.ok(json.includes('fm-tidy-manual') && json.includes('settings.tidyManualTitle'), '专项模板收进默认折叠的手动指定动作')
  assert.equal((json.match(/"className":"fm-tidy-row"/g) ?? []).length, 5, '手动指定动作列出 5 种模板')
  assert.equal(json.includes('action.settings'), false, '项目面板顶部不再重复设置按钮，设置入口保留在标签页')
  assert.ok(json.includes('settings.memoryPersonalization'), '设置页提供记忆个性化设置')
  assert.ok(json.includes('settings.memoryLanguage'), '设置页提供记忆语言')
  assert.ok(json.includes('settings.memoryStyle') && json.includes('fm-style-chips') && json.includes('role":"radiogroup'), '设置页用可选小按钮展示记忆写法')
  assert.ok(json.includes('settings.memoryStyleMinimal') && json.includes('settings.memoryStyleBrief') && json.includes('settings.memoryStyleCaveman') && json.includes('settings.memoryStyleDetailed'), '设置页提供五种记忆写法')
  assert.equal(json.includes('settings.memoryStyleStructured'), false, '设置页不再提供旧结构化写法')
  assert.ok(json.includes('settings.memoryStyleExampleLabel') && json.includes('fm-style-example-text') && json.includes('settings.memoryStyleExampleStandard'), '设置页实时显示当前记忆写法的写入示例')
  assert.ok(source.includes('saveProjectSettings({ memoryStyle: value })'), '记忆写法通过项目设置保存')
  assert.ok(json.includes('settings.extraGuidance'), '设置页提供补充规则')
  assert.ok(json.includes('settings.captureMode'), '设置页提供写入时机')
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
  assert.deepEqual(settings.ctxBundle.localeCalls, [], '切换插件语言不调用 DSH 全局语言服务，不会把整个软件改成英文')
  assert.ok(source.includes('UI_LOCALE_KEY') && source.includes('writeUiLocalePref'), '插件语言保存在本地偏好里')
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
  const offTree = mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-1', workspace: 'E:/demo/project' },
    overrides: { Panel: { tab: 'settings', overview: emptyOverview, loading: false } },
  }).tree
  const offJson = JSON.stringify(offTree)
  assert.ok(offJson.includes('settings.projectDisabledHint'), '项目关闭时显示警告提示')
  assert.ok(offJson.includes('settings.initialize'), '空项目显示初始化项目记忆按钮')
  assert.ok(offJson.includes('"aria-checked":"false"'), '项目级开关反映关闭状态')
  assert.ok(source.includes("t('empty.promptTextDev')") && source.includes("t('empty.promptTextChat')") && source.includes("t('empty.promptTextCustom'"))
  assert.ok(source.includes('function panelEmptyPromptText(overview, t)'), '空项目复制提示应读取项目场景')

  const catalog = { ok: true, scope: 'hub', projects: [], status: overview.status, habits: overview.habits }
  const hubTree = mountClientView({
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings' },
      UpdatesCard: { annState: { current: pkg.version, items: [] } },
    },
  }).tree
  const hubJson = JSON.stringify(hubTree)
  assert.ok(hubJson.includes('settings.prefsNoProject'), '总控设置页说明项目级与全局级偏好分工')
  assert.equal(hubJson.includes('settings.projectSettingsNoProject'), false, '全局设置不再重复渲染项目记忆清单，项目入口统一收在总览')
  assert.ok(hubJson.includes('fm-swatches'), '全局设置提供全局强调色控件')
  assert.equal(json.includes('fm-swatches'), false, '项目设置不再重复按项目的强调色控件')
  assert.equal(json.includes('"aria-label":"settings.motion"'), false, '项目设置不再放动效设置')
  assert.equal(json.includes('"aria-label":"settings.density"'), false, '项目设置不再放界面密度设置')
  assert.ok(hubJson.includes('settings.motion') && hubJson.includes('settings.motionCards'), '动效总开关与细项归全局设置')
  assert.equal(json.includes('settings.updates'), false, '公告栏只在全局设置显示，不混入项目设置')
  assert.ok(hubJson.includes('settings.updates'), '全局设置提供公告栏')
  assert.ok(hubJson.includes('settings.checkUpdate'), '全局设置提供检测更新按钮')
  assert.ok(hubJson.includes('settings.announcementsEmpty'), '没有公告时显示空态')
  assert.ok(hubJson.includes('fm-star-card'), '全局设置提供求 Star 卡片')
  assert.ok(hubJson.includes('https://github.com/qShan1/dsh-meta-memory'), '求 Star 按钮指向 GitHub 仓库')
})

test('全局设置公告栏：渲染本地公告与当前版本，检测更新按钮请求 /update 并显示检测中状态', async () => {
  const catalog = { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }, habits: { enabled: false, exists: false, chars: 0 } }
  const annState = {
    ok: true,
    current: '1.2.0',
    items: [{ id: '1.2.0', version: '1.2.0', date: '2026-12-19', title: { zh: '元记忆 1.2.0 已发布', en: 'Meta Memory 1.2.0 released' }, body: { zh: '新增公告栏与检测更新', en: 'Added announcements and update check' } }],
  }
  const fetchCalls = []
  const prefMap = new Map()
  const prefStore = {
    getItem: (key) => (prefMap.has(key) ? prefMap.get(key) : null),
    setItem: (key, value) => { prefMap.set(key, String(value)) },
    removeItem: (key) => { prefMap.delete(key) },
  }
  const fakeFetch = async (url, init) => {
    fetchCalls.push({ url: String(url), init })
    if (String(url).includes('/dsh-market/api/v1/capabilities')) {
      return { ok: false, status: 404, async json() { return { error: 'market not installed' } } }
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true, current: '1.2.0', latest: '9.9.9', hasUpdate: true,
          url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', announcements: [],
        }
      },
    }
  }
  const renderHub = ({ hub = {}, updates = {}, menus = null } = {}) => mountClientView({
    clientOptions: { fetch: fakeFetch, localStorage: prefStore, AbortController },
    t: (key) => key,
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings', ...hub },
      UpdatesCard: { annState, updating: false, result: null, ...updates },
      ...(menus === null ? {} : { 'SelectMenu#0': menus }),
    },
  }).tree
  const tree = renderHub()
  const json = JSON.stringify(tree)
  assert.ok(json.includes('元记忆 1.2.0 已发布'), '公告栏显示中文公告标题')
  assert.ok(json.includes('新增公告栏与检测更新'), '公告栏显示公告正文')
  assert.ok(json.includes('v1.2.0'), '公告栏显示当前版本')
  assert.ok(json.includes('2026-12-19'), '公告栏显示日期')
  assert.ok(source.includes('`${API}/announcements`'), '公告栏挂载时读取本地公告接口')
  assert.ok(source.includes('`${API}/update`'), '检测更新调用 /update 接口')
  let updateButton = null
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (!node || typeof node !== 'object') return
    if (node.type === 'button' && JSON.stringify(node.children).includes('settings.checkUpdate')) updateButton = node
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(tree)
  assert.ok(updateButton, '找到检测更新按钮')
  assert.equal(updateButton.props.disabled, false)
  await updateButton.props.onClick()
  assert.equal(fetchCalls.length, 1)
  assert.equal(fetchCalls[0].url, '/dsh-meta-memory/api/update')
  assert.equal(fetchCalls[0].init.method, undefined, '检测更新使用 GET')
  const checking = renderHub({ updates: { updating: true } })
  assert.ok(JSON.stringify(checking).includes('settings.checkingUpdate'), '检测中按钮显示检测中状态')
  const available = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9' } } })
  const availableJson = JSON.stringify(available)
  assert.ok(availableJson.includes('settings.updateAvailable'), '已有结果时显示发现新版本')
  assert.ok(availableJson.includes('fm-update-link'), '发现新版本时提供版本页链接')
  let releaseLink = null
  let installButton = null
  const scan = (node) => {
    if (Array.isArray(node)) { node.forEach(scan); return }
    if (!node || typeof node !== 'object') return
    if (node.type === 'a' && JSON.stringify(node.children).includes('settings.updateView')) releaseLink = node
    if (node.type === 'button' && JSON.stringify(node.children).includes('settings.updateInstall')) installButton = node
    if (Array.isArray(node.children)) node.children.forEach(scan)
  }
  scan(available)
  assert.ok(releaseLink, '找到版本发布页链接')
  assert.equal(releaseLink.props.href, 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', '发布页链接指向 GitHub Release 而不是 npm')
  assert.ok(installButton, '发现新版本时提供安装更新按钮')
  await installButton.props.onClick()
  assert.equal(fetchCalls.length, 1, '首次点击只进入二次确认，不立即安装')
  await installButton.props.onClick()
  assert.equal(fetchCalls.length, 2)
  assert.equal(fetchCalls[1].url, '/dsh-meta-memory/api/update-install', '安装按钮优先调用宿主原地更新接口')
  assert.equal(fetchCalls[1].init.method, 'POST')
  assert.equal(JSON.parse(String(fetchCalls[1].init.body)).version, '9.9.9', '把待安装版本交给后端宿主更新')
  assert.ok(source.includes('`${API}/update-install`'), '安装按钮调用 /update-install')
  assert.ok(source.includes('`${MARKET_UPDATE_API}/capabilities`'), '宿主更新不可用时仍会探测插件市场更新 API')
  const forceButtonAvailable = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'failed', code: 'RELEASE_TOO_FRESH', canForce: true, version: '9.9.9' } } } })
  const forceJson = JSON.stringify(forceButtonAvailable)
  assert.ok(forceJson.includes('settings.updateErrReleaseTooFresh'), '新版本冷却期拦截时给出明确说明')
  assert.ok(forceJson.includes('settings.updateInstallForce'), '冷却期拦截后提供强制更新按钮')
  const refreshedInstalled = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'installed', refreshRequired: true, restartRequired: false, version: '9.9.9' } } } })
  assert.ok(JSON.stringify(refreshedInstalled).includes('settings.updateInstalledRefresh'), '市场内热更新完成后提示刷新页面而不是完全退出 DSH')
  const installed = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'installed', message: '', version: '9.9.9' } } } })
  assert.ok(JSON.stringify(installed).includes('settings.updateInstalled'), '安装完成后显示已安装并提示重启')
  const pnpmWarn = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'installed', warningCode: 'PNPM_LOCKFILE_STALE', version: '9.9.9' } } } })
  assert.ok(JSON.stringify(pnpmWarn).includes('settings.updatePnpmWarn'), 'pnpm 锁文件未同步时显示非阻断警告')
  const linkedFailed = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'failed', code: 'LINKED_INSTALL', message: '后端中文细节', version: '9.9.9' } } } })
  const linkedJson = JSON.stringify(linkedFailed)
  assert.ok(linkedJson.includes('settings.updateErrLinked'), '已知安装错误使用前端本地化文案')
  assert.ok(!linkedJson.includes('后端中文细节'), '已知错误不直接拼接后端中文 message')
  const pnpmRestart = renderHub({ updates: { result: { ok: true, latest: '9.9.9', current: '1.2.0', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9', install: { phase: 'failed', code: 'PNPM_RESTART_REQUIRED', command: "pnpm add dsh-meta-memory@9.9.9 --save-exact --ignore-scripts", version: '9.9.9' } } } })
  const pnpmRestartJson = JSON.stringify(pnpmRestart)
  assert.ok(pnpmRestartJson.includes('settings.updateErrPnpmRestart'), 'Windows pnpm 桌面 profile 显示退出后更新说明')
  assert.ok(pnpmRestartJson.includes('pnpm add dsh-meta-memory@9.9.9 --save-exact --ignore-scripts'), '展示可复制的 pnpm 更新命令')
  const failed = renderHub({ updates: { result: { ok: false, code: 'UPDATE_TIMEOUT' } } })
  assert.ok(JSON.stringify(failed).includes('settings.updateTimeout'), '超时显示可读错误')
  const routeMissing = renderHub({ updates: { result: { ok: false, code: 'NOT_FOUND', status: 404 } } })
  assert.ok(JSON.stringify(routeMissing).includes('settings.updateRouteMissing'), '后端未加载新接口时提示重启 DSH，不误报网络失败')
  const annLoading = renderHub({ updates: { annState: null } })
  assert.ok(JSON.stringify(annLoading).includes('settings.announcementsLoading'), '公告未返回时显示加载中')
  const annFailed = renderHub({ updates: { annState: { current: pkg.version, items: [], failed: true } } })
  const annFailedJson = JSON.stringify(annFailed)
  assert.ok(annFailedJson.includes('settings.announcementsFailed'), '公告接口失败时显示读取失败而不是暂无公告')
  assert.ok(annFailedJson.includes(`currentVersion v${pkg.version}`), '公告接口失败时仍显示内置当前版本')
  const english = renderHub({ hub: { locale: 'en' }, updates: { annState: { ...annState }, result: { ok: true, latest: '1.2.0', current: '1.2.0', hasUpdate: false, url: 'https://www.npmjs.com/package/dsh-meta-memory' } } })
  const englishJson = JSON.stringify(english)
  assert.ok(englishJson.includes('Meta Memory 1.2.0 released'), 'English 界面显示英文公告')
  assert.ok(englishJson.includes('You are up to date'), '已是最新版本时显示对应文案')

  prefStore.setItem('dsh-meta-memory:update-check', JSON.stringify({
    mode: 'startup', lastCheckedAt: Date.parse('2026-12-20T08:00:00'), lastResult: null, lastAnnouncements: [],
  }))
  const autoOpen = renderHub({
    updates: { autoCheck: { mode: 'startup', lastCheckedAt: Date.parse('2026-12-20T08:00:00'), lastResult: null, lastAnnouncements: [] } },
    menus: { open: true, activeIndex: -1 },
  })
  const autoJson = JSON.stringify(autoOpen)
  assert.ok(autoJson.includes('settings.autoCheckLabel'), '全局设置提供自动检查更新设置')
  for (const key of ['settings.autoCheckStartup', 'settings.autoCheckEvery1', 'settings.autoCheckEvery3', 'settings.autoCheckEvery7', 'settings.autoCheckEvery14', 'settings.autoCheckEvery30', 'settings.autoCheckOff']) {
    assert.ok(autoJson.includes(key), `自动检查周期下拉框提供 ${key}`)
  }
  assert.ok(autoJson.includes('settings.autoCheckLast'), '有检查记录时显示上次检查时间')
  let autoOption = null
  const findOption = (node) => {
    if (Array.isArray(node)) { node.forEach(findOption); return }
    if (!node || typeof node !== 'object') return
    if (node.type === 'button' && node.props?.role === 'option' && JSON.stringify(node.children).includes('settings.autoCheckEvery7')) autoOption = node
    if (Array.isArray(node.children)) node.children.forEach(findOption)
  }
  findOption(autoOpen)
  assert.ok(autoOption, '下拉框渲染可选周期')
  autoOption.props.onClick()
  const savedPrefs = JSON.parse(prefStore.getItem('dsh-meta-memory:update-check'))
  assert.equal(savedPrefs.mode, '7', '选择周期后保存到本地偏好')
  assert.equal(savedPrefs.lastCheckedAt, Date.parse('2026-12-20T08:00:00'), '切换周期保留上次检查时间')
})

test('更新优先走 DSH 插件市场公共 API：探测能力、提交更新并轮询操作，不在当前会话强制退出 DSH', async () => {
  const catalog = { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }, habits: { enabled: false, exists: false, chars: 0 } }
  const calls = []
  let postBody = null
  let pollCount = 0
  const reply = (status, data) => ({ ok: status >= 200 && status < 300, status, async json() { return data } })
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url) === '/dsh-meta-memory/api/update-install') {
      return reply(503, { ok: false, code: 'HOST_MANAGER_UNAVAILABLE', message: 'no host manager' })
    }
    if (String(url) === '/dsh-market/api/v1/capabilities') {
      return reply(200, { schema: 'dsh-market/update-api/v1', features: { update: true }, endpoints: { updates: '/dsh-market/api/v1/updates', operations: '/dsh-market/api/v1/operations' }, restart: { supported: false } })
    }
    if (String(url) === '/dsh-market/api/v1/updates') {
      postBody = JSON.parse(String(init.body))
      return reply(202, { schema: 'dsh-market/update-api/v1', operation: { operationId: 'boot-update-1', state: 'running', packageName: 'dsh-meta-memory', installedVersion: '1.2.12' } })
    }
    if (String(url).startsWith('/dsh-market/api/v1/operations?operationId=boot-update-1')) {
      pollCount += 1
      return reply(200, { schema: 'dsh-market/update-api/v1', operation: { operationId: 'boot-update-1', state: 'succeeded', installedVersion: '1.2.13', outcome: { refreshRequired: true, restartRequired: false } } })
    }
    throw new Error(`unexpected url ${url}`)
  }
  const result = { ok: true, latest: '1.2.13', current: '1.2.12', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v1.2.13' }
  const build = (install) => mountClientView({
    clientOptions: { fetch: fakeFetch, AbortController },
    t: (key) => key,
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings' },
      UpdatesCard: { annState: { current: '1.2.12', items: [] }, updating: false, result: { ...result, ...(install ? { install } : {}) } },
    },
  }).tree
  const findButton = (tree, needle) => {
    let found = null
    const walk = (node) => {
      if (Array.isArray(node)) { node.forEach(walk); return }
      if (!node || typeof node !== 'object') return
      if (node.type === 'button' && JSON.stringify(node.children).includes(needle)) found = node
      if (Array.isArray(node.children)) node.children.forEach(walk)
    }
    walk(tree)
    return found
  }
  const installButton = findButton(build(null), 'settings.updateInstall')
  assert.ok(installButton, '找到安装更新按钮')
  await installButton.props.onClick()
  await installButton.props.onClick()
  assert.deepEqual(postBody, { packageName: 'dsh-meta-memory' }, '首次更新不带 force，避免跳过市场发布冷却检查')
  assert.equal(pollCount, 1, '提交后轮询操作结果')
  assert.deepEqual(calls.map((entry) => entry.url), ['/dsh-meta-memory/api/update-install', '/dsh-market/api/v1/capabilities', '/dsh-market/api/v1/updates', '/dsh-market/api/v1/operations?operationId=boot-update-1'])
  assert.equal(calls.at(-1).url.startsWith('/dsh-market/api/v1/operations'), true, '宿主更新不可用时才退回市场公共更新 API，并在成功后轮询')

  const forceButton = findButton(build({ phase: 'failed', code: 'RELEASE_TOO_FRESH', canForce: true, version: '1.2.13' }), 'settings.updateInstallForce')
  assert.ok(forceButton, '冷却期拦截后显示强制更新按钮')
  await forceButton.props.onClick()
  await forceButton.props.onClick()
  assert.deepEqual(postBody, { packageName: 'dsh-meta-memory', force: true }, '用户明确点击强制更新后才放行本次发布冷却期')
  const marketFailed = build({ phase: 'failed', code: 'AGENTS_RUNNING', message: 'agent running', version: '1.2.13' })
  assert.ok(JSON.stringify(marketFailed).includes('settings.updateErrAgentsRunning'), '智能体运行中拦截时显示可读提示')
})

test('更新与公告前端交互升级：进度条、立即刷新、命令复制与结构化公告', () => {
  const catalog = { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }, habits: { enabled: false, exists: false, chars: 0 } }
  const result = { ok: true, latest: '1.2.13', current: '1.2.12', hasUpdate: true, url: 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v1.2.13' }
  const announcements = [
    {
      id: '1.2.13', version: '1.2.13', date: '2026-12-22',
      title: { zh: '元记忆 1.2.13 已发布' },
      body: { zh: '更新体验升级：\n- 更新方式：优先在插件市场内完成\n- 旧版备份：只保留最近一份\n1. 数值冲突检测更完整' },
    },
    { id: '1.2.12', version: '1.2.12', date: '2026-12-22', title: { zh: '元记忆 1.2.12 已发布' }, body: { zh: '旧版正文' } },
  ]
  const mountSettings = (updates = {}) => mountClientView({
    t: (key) => key,
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings' },
      UpdatesCard: { annState: { current: '1.2.12', items: announcements }, updating: false, result, ...updates },
    },
  }).tree
  const walk = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => walk(child, predicate, out)); return out }
    if (!node || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => walk(child, predicate, out))
    return out
  }
  const textOf = (node) => {
    if (node === null || node === undefined) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node === 'object') return textOf(node.children)
    return ''
  }

  const installing = mountSettings({ result: { ...result, install: { phase: 'installing', version: '1.2.13', progress: { state: 'running', percent: 42, detail: 'dsh-meta-memory 1.2.13' } } } })
  const progress = walk(installing, (node) => node.props?.role === 'progressbar')
  assert.equal(progress.length, 1, '插件市场安装中显示进度条')
  assert.equal(progress[0].props['aria-valuenow'], 42, '进度条同步插件市场返回的百分比')
  assert.ok(JSON.stringify(installing).includes('dsh-meta-memory 1.2.13'), '进度条下方显示当前进度明细')

  const installed = mountSettings({ result: { ...result, install: { phase: 'installed', version: '1.2.13', refreshRequired: true, restartRequired: false } } })
  assert.equal(walk(installed, (node) => node.props?.className === 'fm-btn primary fm-update-refresh-now').length, 1, '市场内更新完成后提供立即刷新按钮')
  assert.ok(JSON.stringify(installed).includes('settings.updateRefreshNow'), '立即刷新按钮带本地化文案')

  const failed = mountSettings({ result: { ...result, install: { phase: 'failed', code: 'PNPM_RESTART_REQUIRED', version: '1.2.13', command: 'pnpm add dsh-meta-memory@1.2.13 --save-exact' } } })
  assert.equal(walk(failed, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-update-command-copy')).length, 1, '回退更新命令提供一键复制按钮')
  assert.ok(JSON.stringify(failed).includes('settings.updateCopyCommand'), '复制命令按钮带本地化文案')

  const settingsTree = mountSettings({ annOpen: true, annVisibleCount: 2 })
  const currentItems = walk(settingsTree, (node) => node.props?.className === 'fm-announce-item' && node.props?.['data-current'] === 'true')
  assert.equal(currentItems.length, 1, '设置页公告列表也高亮当前版本')
  assert.ok(JSON.stringify(currentItems[0]).includes('announce.latestTag'), '设置页当前版本公告带最新标记')
  const points = walk(settingsTree, (node) => node.props?.className === 'fm-announce-points')
  assert.equal(points.length, 1, '公告正文支持要点列表')
  assert.equal(points[0].children.length, 3, '公告要点按行拆分为列表项')
  assert.ok(JSON.stringify(points[0]).includes('fm-announce-lead') && JSON.stringify(points[0]).includes('更新方式'), '要点小标题加粗显示')
  assert.ok(walk(settingsTree, (node) => node.props?.className === 'fm-announce-count').length >= 1, '公告折叠按钮展示公告条数')

  const popupTree = mountClientView({
    t: (key) => key,
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'projects' },
      AnnouncementPopup: { locale: 'zh', popup: { current: '1.2.13', items: announcements } },
      UpdatesCard: { annState: { current: '1.2.13', items: announcements } },
    },
  }).tree
  assert.equal(walk(popupTree, (node) => node.props?.className === 'fm-announce-points').length, 1, '公告弹窗复用结构化要点渲染')
  assert.equal(walk(popupTree, (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('fm-announce-rail-btn') && node.props?.['aria-current'] === 'true').length, 1, '公告时间轴标记当前滚动位置')
  assert.ok(source.includes("addEventListener('scroll'") && source.includes('setActiveRail'), '公告弹窗滚动时同步时间轴高亮')
})

test('自动检查更新：按天周期调度，未到期不联网，到期自动检测，关闭后不调度', async () => {
  const DAY = 24 * 60 * 60 * 1000
  const overview = { ok: true, tree: { exists: true }, projectSettings: { enabled: true } }
  const makeStore = (prefs) => {
    const values = new Map()
    if (prefs) values.set('dsh-meta-memory:update-check', JSON.stringify(prefs))
    return {
      getItem: (key) => (values.has(key) ? values.get(key) : null),
      setItem: (key, value) => { values.set(key, String(value)) },
      removeItem: (key) => { values.delete(key) },
    }
  }
  const mountHeader = (store) => {
    const calls = []
    const timers = []
    let timerId = 0
    const states = []
    let stateCursor = 0
    let effectCursor = 0
    let callbackCursor = 0
    let refCursor = 0
    let queued = []
    const depsSlots = []
    const callbackSlots = []
    const refSlots = []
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
      useCallback: (fn, deps) => {
        const i = callbackCursor
        callbackCursor += 1
        const prev = callbackSlots[i]
        const changed = prev === undefined || !prev || deps === undefined || prev.deps.length !== deps.length || prev.deps.some((value, index) => !Object.is(value, deps[index]))
        if (changed) callbackSlots[i] = { fn, deps: deps ?? [] }
        return callbackSlots[i].fn
      },
      useRef: (initial) => {
        const i = refCursor
        refCursor += 1
        if (!(i in refSlots)) refSlots[i] = { current: typeof initial === 'function' ? initial() : initial }
        return refSlots[i]
      },
    }
    const fetchImpl = async (url) => {
      calls.push(String(url))
      if (String(url).endsWith('/update')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              ok: true, current: pkg.version, latest: '9.9.9', hasUpdate: true,
              url: 'https://www.npmjs.com/package/dsh-meta-memory', announcements: [],
            }
          },
        }
      }
      return { ok: true, status: 200, async json() { return overview } }
    }
    const mod = loadClient({
      localStorage: store,
      fetch: fetchImpl,
      AbortController,
      setTimeout: (fn, delay) => {
        timerId += 1
        timers.push({ id: timerId, fn, delay: Number(delay) || 0, cleared: false })
        return timerId
      },
      clearTimeout: (id) => {
        const found = timers.find((timer) => timer.id === id)
        if (found) found.cleared = true
      },
      navigator: { clipboard: { writeText: async () => {} } },
    })
    const plugin = mod.factory(() => react)
    const { ctx, registrations } = makeCtx()
    plugin.apply(ctx)
    const component = registrations.find((entry) => entry.options.name === 'conversation.session.header.utilities').component
    const render = () => {
      stateCursor = 0
      effectCursor = 0
      callbackCursor = 0
      refCursor = 0
      const tree = component({
        t: (key) => key,
        open: () => {},
        sessionId: 'sess-1',
        useSessions: (selector) => selector({ byId: { 'sess-1': { blank: false, cwd: 'E:/demo/project' } } }),
      })
      const effects = queued
      queued = []
      for (const fn of effects) fn()
      return tree
    }
    return {
      calls,
      timers,
      renderSettled: async () => {
        render()
        await new Promise((resolve) => setTimeout(resolve, 5))
        render()
        render()
      },
    }
  }

  const recentStore = makeStore({ mode: '7', lastCheckedAt: Date.now() - DAY, lastResult: null, lastAnnouncements: [] })
  const recent = mountHeader(recentStore)
  await recent.renderSettled()
  assert.equal(recent.calls.some((url) => url.endsWith('/update')), false, '周期未到期时不自动联网检查')
  const nextTimer = recent.timers.find((timer) => !timer.cleared && timer.delay > 5 * DAY)
  assert.ok(nextTimer, '按剩余时间安排下一次自动检查')
  assert.ok(nextTimer.delay >= 6 * DAY - 60000 && nextTimer.delay <= 6 * DAY, '剩余周期按上次检查时间计算')

  const dueStore = makeStore({ mode: '7', lastCheckedAt: Date.now() - 8 * DAY, lastResult: null, lastAnnouncements: [] })
  const due = mountHeader(dueStore)
  await due.renderSettled()
  assert.equal(due.calls.filter((url) => url.endsWith('/update')).length, 1, '周期到期后自动检测更新一次')
  const refreshed = JSON.parse(dueStore.getItem('dsh-meta-memory:update-check'))
  assert.ok(refreshed.lastCheckedAt > Date.now() - DAY, '自动检测后刷新上次检查时间')
  assert.equal(refreshed.lastResult?.hasUpdate, true, '自动检测结果保存到本地供设置页展示')
  const followingTimer = due.timers.find((timer) => !timer.cleared && timer.delay > 6 * DAY)
  assert.ok(followingTimer, '自动检测完成后安排下一周期')
  assert.ok(followingTimer.delay >= 7 * DAY - 60000 && followingTimer.delay <= 7 * DAY)

  const offStore = makeStore({ mode: 'off', lastCheckedAt: Date.now() - 30 * DAY, lastResult: null, lastAnnouncements: [] })
  const off = mountHeader(offStore)
  await off.renderSettled()
  assert.equal(off.calls.some((url) => url.endsWith('/update')), false, '关闭自动检查后不联网检测')
  assert.equal(off.timers.some((timer) => !timer.cleared && timer.delay > DAY), false, '关闭自动检查后不安排周期定时器')

  const startupStore = makeStore({ mode: 'startup', lastCheckedAt: Date.now() - 1000, lastResult: null, lastAnnouncements: [] })
  const firstLaunch = mountHeader(startupStore)
  await firstLaunch.renderSettled()
  assert.equal(firstLaunch.calls.filter((url) => url.endsWith('/update')).length, 1, '每次启动即使上次刚检查也会再检查一次')
  const secondLaunch = mountHeader(startupStore)
  await secondLaunch.renderSettled()
  assert.equal(secondLaunch.calls.filter((url) => url.endsWith('/update')).length, 1, '重新启动 DSH 后再次检查一次')
})

test('渲染冒烟：接手 / 目录详情 / 空态 / 加载 / 错误 / 不可读 / 待整理 / 已关闭都不抛错', () => {
  const OVERVIEW = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    handoff: '- 目标　跑通导出',
    handoffTitle: '接手',
    hasProjectFiles: false,
    review: { count: 0, issues: [] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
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
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, subagentMode: 'readonly' },
  }

  const scenarios = [
    ['handoff', 'ready', { tab: 'handoff', overview: OVERVIEW }],
    ['tree', 'ready', { tab: 'tree', overview: OVERVIEW, detail: { title: '决定', content: '- 用 SQLite', lines: 1, chars: 12 } }],
    ['tree', 'ready', { tab: 'tree', overview: OVERVIEW, detailLoading: '决定' }],
    ['review', 'ready', { tab: 'overview', overview: { ...OVERVIEW, review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] } } }],
    ['disabled', 'disabled', { tab: 'handoff', overview: { ...OVERVIEW, projectSettings: { ...OVERVIEW.projectSettings, enabled: false } } }],
    ['empty', 'empty', { tab: 'handoff', overview: { ...OVERVIEW, tree: { ...OVERVIEW.tree, entries: 0, sections: [] } } }],
    ['missing', 'missing', { tab: 'handoff', overview: { ...OVERVIEW, handoff: '', tree: { ...OVERVIEW.tree, exists: false, entries: 0, sections: [] } } }],
    ['error', 'error', { tab: 'handoff', overview: { ...OVERVIEW, handoff: '', tree: { ...OVERVIEW.tree, unreadable: true, sections: [] } } }],
    ['loading', 'missing', { tab: 'handoff', overview: null, loading: true }],
    ['error', 'missing', { tab: 'handoff', overview: null, error: '加载失败：HTTP 404' }],
    ['toast', 'ready', { tab: 'tree', overview: OVERVIEW, refreshing: true, toast: { text: '已复制到剪贴板', bad: false } }],
  ]

  for (const [tab, expectedState, panel] of scenarios) {
    const { tree } = mountClientView({
      slot: 'main',
      props: { sessionId: 'sess-1' },
      t: (key) => key,
      overrides: { Panel: { loading: false, ...panel } },
    })
    assert.ok(tree && tree.type === 'div', `场景 ${tab} 应渲染出根节点`)
    assert.equal(tree.props['data-state'], expectedState, `场景 ${tab} 的派生状态`)
  }
})

test('状态检查：总控与详情都显示可读的待整理原因', () => {
  const OVERVIEW = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    handoff: '- 目标　跑通导出',
    handoffTitle: '接手',
    hasProjectFiles: true,
    review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
    tree: { exists: true, unreadable: false, entries: 2, chars: 120, totalLines: 7, updatedAt: Date.now(), sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
  }
  const CATALOG = {
    ok: true,
    scope: 'hub',
    projects: [{
      workspace: 'E:/demo/project', state: 'ready', exists: true, entries: 2, chars: 120,
      totalLines: 7, updatedAt: Date.now(), issues: ['handoff_too_long'],
      review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] },
      projectSettings: { enabled: true, scene: 'general' },
    }],
    status: OVERVIEW.status,
  }
  const hubTree = mountClientView({
    overrides: { HubPanel: { catalog: CATALOG, loading: false } },
  }).tree
  assert.ok(JSON.stringify(hubTree).includes('hub.issuePrefix'), '总控行应说明待整理原因')
  assert.ok(JSON.stringify(hubTree).includes('health.code.handoff_too_long'))

  const detailTree = mountClientView({
    props: { sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'overview', overview: OVERVIEW, loading: false } },
  }).tree
  const detailJson = JSON.stringify(detailTree)
  assert.ok(detailJson.includes('health.attention'), '详情应显示待整理卡片标题')
  assert.ok(detailJson.includes('health.code.handoff_too_long'))
  assert.ok(detailJson.includes('health.attentionHint'))
  assert.equal(detailJson.includes('health.readyHint'), false, '没有“记忆状态良好”卡片')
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
  function renderHub(prefs, menus = null) {
    return mountClientView({
      overrides: {
        HubPanel: { catalog, loading: false, viewPrefs: prefs },
        ...(menus === null ? {} : { 'SelectMenu#0': menus }),
      },
    }).tree
  }

  const defaultJson = JSON.stringify(renderHub(null))
  const cardOrder = (json) => [...json.matchAll(/fm-project-path","title":"([^"]+)"/g)].map((match) => match[1])
  assert.ok(defaultJson.includes('hub.filterLabel'), '多个项目时显示筛选工具栏')
  assert.ok(defaultJson.includes('hub.sortLabel'))
  const selectWraps = typeof defaultJson === 'string' ? (defaultJson.match(/fm-select-wrap/g) ?? []).length : 0
  assert.ok(selectWraps >= 2, '筛选与排序下拉框使用统一的自定义外壳与箭头')
  assert.ok(source.includes('.fm-select{-webkit-appearance:none;appearance:none;-moz-appearance:none;') && source.includes('.fm-select-wrap>.fm-icon'), '下拉框去掉原生外观并增加自定义箭头与过渡')
  assert.ok(source.includes('.fm-select-wrap:focus-within>.fm-icon'), '下拉框聚焦时箭头旋转提示')
  assert.equal(defaultJson.includes('"type":"select"'), false, '筛选与排序不再使用原生 select 的方形系统弹层')
  assert.ok(source.includes('function SelectMenu') && source.includes('fm-select-menu') && source.includes('fm-select-option'), '筛选与排序使用自定义圆角下拉菜单')
  assert.ok(source.includes('.fm-select-menu{') && source.includes('border-radius:13px') && source.includes('.fm-select-option{') && source.includes('border-radius:9px'), '自定义下拉浮层与选项采用圆角样式')
  // 展开第一个筛选下拉（SelectMenu#0）；第二个排序下拉是另一个实例。
  const openFilterTree = renderHub(null, { open: true, activeIndex: 1 })
  const openFilterJson = JSON.stringify(openFilterTree)
  assert.ok(openFilterJson.includes('fm-select-menu'), '展开后渲染自定义下拉浮层')
  assert.ok(openFilterJson.includes('"role":"listbox"'), '下拉浮层具备 listbox 语义')
  assert.ok(openFilterJson.includes('"aria-haspopup":"listbox"') && openFilterJson.includes('"aria-expanded":"true"'), '触发按钮暴露 combobox 展开状态')
  const optionCount = (openFilterJson.match(/"role":"option"/g) ?? []).length
  assert.equal(optionCount, 6, '展开后显示全部六个状态选项')
  assert.ok(openFilterJson.includes('fm-select-option is-selected') && openFilterJson.includes('"aria-selected":"true"'), '当前筛选值在下拉菜单中高亮')
  assert.ok(source.includes("if (key === 'ArrowDown' || key === 'ArrowUp')") && source.includes("if (key === 'Escape' && open)"), '自定义下拉支持方向键与 Esc 键盘操作')
  assert.deepEqual(cardOrder(defaultJson), ['E:/work/zeta', 'E:/work/alpha', 'E:/work/beta'], '默认顺序保持后端顺序')

  const byQuery = JSON.stringify(renderHub({ query: 'alpha', filter: 'all', sort: 'default' }))
  assert.ok(byQuery.includes('E:/work/alpha'))
  assert.equal(byQuery.includes('E:/work/zeta'), false)
  assert.equal(byQuery.includes('E:/work/beta'), false)
  assert.ok(byQuery.includes('hub.showingCount'))

  const byState = JSON.stringify(renderHub({ query: '', filter: 'attention', sort: 'default' }))
  assert.deepEqual(cardOrder(byState), ['E:/work/alpha'])

  const disabledJson = JSON.stringify(renderHub({ query: '', filter: 'disabled', sort: 'default' }))
  assert.deepEqual(cardOrder(disabledJson), ['E:/work/beta'], '可按关闭元记忆筛选项目')
  assert.ok(disabledJson.includes('hub.disabledBadge'))
  assert.ok(disabledJson.includes('hub.projectScene'))
  const defaultSceneJson = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'default' }))
  assert.ok(defaultSceneJson.includes('settings.sceneDev'), '非通用场景在项目元信息中展示')
  assert.equal(defaultSceneJson.includes('hub.projectScene:{"scene":"settings.sceneGeneral"}'), false, '通用场景不额外显示场景标签')

  const byRecent = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'recent' }))
  assert.deepEqual(cardOrder(byRecent), ['E:/work/alpha', 'E:/work/beta', 'E:/work/zeta'])

  const byAttention = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'attention' }))
  assert.deepEqual(cardOrder(byAttention), ['E:/work/alpha', 'E:/work/zeta', 'E:/work/beta'], '待整理 > 可正常使用 > 已关闭')

  const byName = JSON.stringify(renderHub({ query: '', filter: 'all', sort: 'name' }))
  assert.deepEqual(cardOrder(byName), ['E:/work/alpha', 'E:/work/beta', 'E:/work/zeta'])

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

  const cases = [
    ['加载中', { HubPanel: { catalog: null, loading: false } }, (tree) => tree.props['data-view'] === 'hub' && tree.props['data-state'] === 'missing'],
    ['空目录', { HubPanel: { catalog: { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 } }, loading: false } }, (tree) => JSON.stringify(tree).includes('hub.empty')],
    ['项目列表', { HubPanel: { catalog: CATALOG, loading: false } }, (tree) => tree.props['data-state'] === 'attention' && JSON.stringify(tree).includes('E:/demo/project')],
    ['进入项目详情', {
      HubPanel: { catalog: CATALOG, loading: false, selected: 'E:/demo/project' },
      Panel: { tab: 'overview', overview: OVERVIEW, loading: false },
    }, (tree) => tree.props['data-state'] === 'ready' && JSON.stringify(tree).includes('hub.back')],
  ]
  for (const [label, overrides, verify] of cases) {
    const { tree } = mountClientView({ t: (key) => key, overrides })
    assert.ok(tree && tree.type === 'div', `${label} 应渲染出根节点`)
    assert.equal(verify(tree), true, `${label} 渲染结果不符合预期`)
  }

  // 对话内视图带 sessionId，仍然直接渲染当前项目的单项目视图。
  const { tree } = mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-1' },
    t: (key) => key,
    overrides: { Panel: { tab: 'handoff', overview: OVERVIEW, loading: false } },
  })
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
  assert.ok(source.includes("const attentionProjects = projects.filter((project) => stateOf(project) === 'attention')"))
  assert.ok(source.includes("if (codes.length > 0 && project?.exists === true) return 'attention'"), '总控按待整理 issues 派生状态')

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
  function mount(overrides, props) {
    return mountClientView({ t: (key) => key, props, overrides }).tree
  }
  function walk(node, visit) {
    if (node === null || typeof node !== 'object') return
    visit(node)
    for (const child of node.children ?? []) walk(child, visit)
  }

  const unreadable = JSON.stringify(mount({ Panel: { tab: 'handoff', overview: base, loading: false } }, { sessionId: 's1' }))
  assert.ok(unreadable.includes('error.unreadable'))
  assert.equal(unreadable.includes('error.route'), false, '记忆不可读不应提示接口 404')

  const errorProject = { workspace: 'E:/work/bad', state: 'error', exists: true, entries: 0, chars: 0, totalLines: 0, updatedAt: 1, issues: [] }
  const attentionProject = { workspace: 'E:/work/todo', state: 'ready', exists: true, entries: 2, chars: 30, totalLines: 2, updatedAt: 2, issues: ['handoff_too_long'], review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] } }
  const catalog = { ok: true, scope: 'hub', status, projects: [attentionProject, errorProject] }
  const hub = mount({ HubPanel: { catalog, loading: false, viewPrefs: { query: '', filter: 'attention', sort: 'default' } } })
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

  const errorOnly = mount({ HubPanel: { catalog: { ...catalog, projects: [errorProject] }, loading: false } })
  assert.equal(errorOnly.props['data-state'], 'error')
  const errorFiltered = JSON.stringify(mount({ HubPanel: { catalog, loading: false, viewPrefs: { query: '', filter: 'other', sort: 'default' } } }))
  assert.ok(errorFiltered.includes('E:/work/bad'))
  assert.equal(errorFiltered.includes('E:/work/todo'), false)
})

test('外观与动效：全局设置提供状态按钮三档显示、预览和状态圆点图例，并保存到全局本地键', () => {
  const store = new Map()
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) },
  }
  const { tree } = mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: {
      HubPanel: {
        catalog: null,
        loading: false,
        hubView: 'settings',
        viewPrefs: { query: '', filter: 'all', sort: 'default', statusDisplay: 'text' },
      },
    },
  })
  const json = JSON.stringify(tree)
  const defaultBot = { shape: 'classic', eyes: 'capsule', color: 'auto', tempo: 'standard', follow: true, inHero: true, inWatermark: true, inEmpty: true, animate: true, nap: true, poke: true, drag: true, fxEnabled: true, fxVolume: 30, fxTimbre: 'glass', soundRev: 1, liquid: false, react: true, finish: 'soft', detail: false, detailMode: 'none', detailRev: 2, ink: 'white', pupil: 'dot', pupilColor: 'follow', morph: 'soft', faceAct: 'standard', bubble: true, bubbleAuto: true, bubbleDodge: true, bubbleMood: 'lively', bubbleModel: 'preset', bubbleStyle: 'classic', bubblePos: 'auto', bubbleSize: 'normal', bubbleTempo: 'normal', outfit: 'none', aiCall: false, aiOutfit: false }
  assert.ok(json.includes('fm-status-card'), '全局设置包含外观与动效卡片')
  assert.ok(json.includes('fm-status-preview-pill'), '提供状态按钮预览')
  assert.ok(json.includes('settings.statusDisplayText'))
  assert.ok(json.includes('settings.statusDisplayKaomoji'))
  assert.ok(json.includes('settings.statusDisplayStatus'))
  assert.ok(json.includes('settings.statusLegendWriting'))
  assert.ok(json.includes('settings.statusLegendMissing'), '状态圆点图例包含未启用（无文件）状态')
  assert.ok(json.includes('settings.statusLegendEmpty') && json.includes('settings.statusLegendDisabled'))
  assert.ok(source.includes('const BOT_FACE_STATE_MAP = {') && source.includes('function BotFace(') && source.includes('BbotFaceLib.createFace') && !source.includes('◕') && !source.includes('‿'), '内置动态小脸统一由内置小脸模块渲染，不依赖特殊符号')
  assert.ok(zh['settings.statusDisplayDescKaomoji'].includes('没有嘴') && !zh['settings.statusDisplayDescKaomoji'].includes('QvQ'), '外观说明使用动态小脸描述')
  assert.ok(json.includes('fm-bot-face'), '状态按钮预览渲染内联 SVG 动态小脸')
  assert.ok(source.includes('.fm-hbtn[data-display="kaomoji"]{padding:0 8px;gap:6px}') && source.includes('.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{width:68px;min-width:68px;max-width:68px;flex:none;'), '颜文字状态按钮使用固定标签宽度，既收紧左右留空又保持切换时尺寸不变')
  assert.ok(source.includes('.fm-status-preview-pill{min-width:106px}') && source.includes('.fm-status-preview-label{width:60px;min-width:60px'), '外观预览按钮同步收紧')
  assert.ok(json.includes('settings.prefsNoProject'))
  assert.ok(json.includes('fm-swatches'), '全局设置统一提供全局强调色控件')
  assert.ok(json.includes('settings.motion') && json.includes('settings.motionCards'), '全局设置提供动效总开关与细项')
  const defaultGlobal = { statusDisplay: 'text', statusButtonWidth: 100, neuralFlow: true, theme: 'auto', glow: true, bgLayer: true, fonts: { ui: 'default', body: 'default', code: 'default' }, density: 'comfortable', accent: 'theme', accentCustom: '', motion: 'full', motionCards: true, motionTabs: true, motionButtons: true, motionLoading: true, motionToast: true, sound: false, soundRev: 2, bot: defaultBot }
  assert.ok(json.includes('tab.memory'), '默认状态按钮显示元记忆')
  const statusGroups = []
  const walkStatus = (node) => {
    if (Array.isArray(node)) { node.forEach(walkStatus); return }
    if (!node || typeof node !== 'object') return
    if (node.props?.role === 'radiogroup' && node.props?.['aria-label'] === 'settings.statusDisplay') statusGroups.push(node)
    if (Array.isArray(node.children)) node.children.forEach(walkStatus)
  }
  walkStatus(tree)
  assert.equal(statusGroups.length, 1, '状态显示改为带标题的分段选择器')
  const statusRadios = statusGroups[0].children.filter((child) => child && child.props?.role === 'radio')
  assert.equal(statusRadios.length, 5, '状态显示提供文字/小元/同时/状态/极简五个选项')
  assert.equal(statusRadios.find((node) => JSON.stringify(node.children).includes('settings.statusDisplayText'))?.props['aria-checked'], 'true', '默认选中元记忆文字')
  statusRadios.find((node) => JSON.stringify(node.children).includes('settings.statusDisplayBoth')).props.onClick()
  assert.deepEqual(JSON.parse(store.get('dsh-meta-memory:ui-global')), { ...defaultGlobal, statusDisplay: 'both' }, '文字与小元可同时开启，保存为 both')
  assert.ok(source.includes("'both'") && source.includes('function statusFromToggles') === false && source.includes('const statusFromToggles'), '状态开关按 both/text/kaomoji/none 映射')
  const radios = []
  const walkRadios = (node) => {
    if (Array.isArray(node)) { node.forEach(walkRadios); return }
    if (!node || typeof node !== 'object') return
    if (node.props?.role === 'radio') radios.push(node)
    if (Array.isArray(node.children)) node.children.forEach(walkRadios)
  }
  walkRadios(tree)
  const darkRadio = radios.find((node) => JSON.stringify(node.children).includes('settings.themeDark'))
  assert.ok(darkRadio, '全局设置提供深色外观模式')
  darkRadio.props.onClick()
  assert.deepEqual(JSON.parse(store.get('dsh-meta-memory:ui-global')), { ...defaultGlobal, statusDisplay: 'both', theme: 'dark' }, '外观模式保存到全局偏好')
  const motionReduced = radios.find((node) => JSON.stringify(node.children).includes('settings.motionReduced'))
  assert.ok(motionReduced, '全局设置提供减弱动效选项')
  motionReduced.props.onClick()
  assert.equal(JSON.parse(store.get('dsh-meta-memory:ui-global')).motion, 'reduced', '动效总开关保存到全局偏好')
  assert.ok(source.includes('grid-template-rows:minmax(0,0fr)') && !source.includes('.fm-root[data-motion-cards="off"] .fm-fold-collapse{opacity:1;visibility:visible}'), '折叠区用 minmax(0,0fr) 与 overflow 彻底收起，关闭动效也不会露出内容')
  const switches = []
  const collectSwitches = (node) => {
    if (Array.isArray(node)) { node.forEach(collectSwitches); return }
    if (!node || typeof node !== 'object') return
    if (node.props?.className === 'fm-switch' && node.props?.['aria-label'] === 'settings.glow') switches.push(node)
    if (Array.isArray(node.children)) node.children.forEach(collectSwitches)
  }
  collectSwitches(tree)
  const glowSwitch = switches[0]
  assert.ok(glowSwitch, '全局设置提供背景光晕开关')
  glowSwitch.props.onClick()
  assert.deepEqual(JSON.parse(store.get('dsh-meta-memory:ui-global')), { ...defaultGlobal, statusDisplay: 'both', theme: 'dark', glow: false, motion: 'reduced' }, '背景光晕保存到全局偏好')
  assert.ok(source.includes("const GLOBAL_UI_KEY = 'dsh-meta-memory:ui-global'"))
  assert.ok(source.includes('function normalizeStatusDisplay'))
  assert.ok(source.includes('const BOT_FACE_STATE_MAP = {') && source.includes('function BotFace(') && source.includes('BbotFaceLib.createFace'))
  assert.ok(source.includes("statusDisplay === 'kaomoji'") && source.includes("statusDisplay === 'status'"))
})

test('小脸定制：配色、位置与行为可保存，内置小脸统一渲染', () => {
  const makeStorage = (seed = {}) => {
    const store = new Map(Object.entries(seed))
    const localStorage = {
      getItem(key) { return store.has(key) ? store.get(key) : null },
      setItem(key, value) { store.set(key, String(value)) },
      removeItem(key) { store.delete(key) },
    }
    return { store, localStorage }
  }
  const collect = (node, out = []) => {
    if (Array.isArray(node)) { node.forEach((item) => collect(item, out)); return out }
    if (!node || typeof node !== 'object') return out
    out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((item) => collect(item, out))
    return out
  }
  const mountGlobal = (localStorage, overrides = {}) => mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: {
      HubPanel: {
        catalog: null,
        loading: false,
        hubView: 'settings',
        viewPrefs: { query: '', filter: 'all', sort: 'default', statusDisplay: 'text' },
        ...overrides,
      },
    },
  })
  const defaultBot = { shape: 'classic', eyes: 'capsule', color: 'auto', tempo: 'standard', follow: true, inHero: true, inWatermark: true, inEmpty: true, animate: true, nap: true, poke: true, drag: true, fxEnabled: true, fxVolume: 30, fxTimbre: 'glass', soundRev: 1, liquid: false, react: true, finish: 'soft', detail: false, detailMode: 'none', detailRev: 2, ink: 'white', pupil: 'dot', pupilColor: 'follow', morph: 'soft', faceAct: 'standard', bubble: true, bubbleAuto: true, bubbleDodge: true, bubbleMood: 'lively', bubbleModel: 'preset', bubbleStyle: 'classic', bubblePos: 'auto', bubbleSize: 'normal', bubbleTempo: 'normal', outfit: 'none', aiCall: false, aiOutfit: false }

  const oldSoundStore = makeStorage({ 'dsh-meta-memory:ui-global': JSON.stringify({ statusDisplay: 'text', neuralFlow: true, theme: 'auto', glow: true, sound: true }) })
  const oldSoundNodes = collect(mountGlobal(oldSoundStore.localStorage).tree)
  const oldSoundSwitch = oldSoundNodes.find((n) => n.props?.className === 'fm-switch' && n.props?.['aria-label'] === 'settings.sound')
  assert.equal(oldSoundSwitch.props['aria-checked'], 'false', '1.2.27 默认开启的按钮音效在升级后默认关闭一次，用户手动打开后才保留')
  oldSoundSwitch.props.onClick()
  assert.equal(JSON.parse(oldSoundStore.store.get('dsh-meta-memory:ui-global')).sound, true, '用户手动打开按钮音效后按新偏好保存')

  // 1) 定制控件、实时预览与保存
  const { store, localStorage } = makeStorage()
  const { tree } = mountGlobal(localStorage)
  const nodes = collect(tree)
  assert.ok(nodes.some((n) => n.props?.id === 'fm-set-bot' && n.props?.className?.includes('fm-bot-studio-card')), '全局设置包含独立的小脸定制卡片')
  assert.ok(nodes.some((n) => String(n.props?.className ?? '').split(' ').includes('fm-bot-studio')), '包含小脸定制工作台')
  const stageFace = nodes.find((n) => n.props?.className?.includes('fm-bot-face') && n.props?.['data-variant'] === 'preview')
  assert.ok(stageFace, '定制工作台提供实时预览小脸')
  assert.equal(stageFace.props['data-bot-face'], '1')
  assert.equal(stageFace.props['data-botcolor'], 'auto')
  assert.equal(stageFace.props['data-state'], 'idle')
  assert.equal(stageFace.props['data-bot-detail'], 'none', '细节表情默认关闭，小脸默认只保留极简双眼')
  assert.equal(source.includes('BOT_FACE_DETAIL_REV') && source.includes('detail: false,') && source.includes("detailMode: 'none'"), true, '细节表情默认值与偏好版本号存在')
  assert.equal(stageFace.props['data-bot-ink'], 'white', '五官颜色默认纯白')
  assert.equal(stageFace.props['data-bot-pupil'], 'dot', '眼睛纹理默认是普通圆点')
  assert.equal(stageFace.props['data-bot-pupil-color'], 'follow', '瞳孔配色默认跟随小脸')
  assert.ok(source.includes("'settings.botPupilColor': '瞳孔配色'") && source.includes("'settings.botPupilColorFollow': '跟随小元'") && source.includes("'settings.botPupilColorCandy': '金粉糖果'"), '设置页提供瞳孔配色（跟随小脸 / 金粉糖果）')
  for (const id of ['bot-pupil-color']) {
    assert.ok(nodes.some((n) => n.props?.['aria-controls'] === `fm-select-${id}`), `小脸定制提供 ${id} 下拉选择`)
  }
  assert.equal(stageFace.props['data-bot-morph'], 'soft', '表情形变默认柔和')
  assert.ok(source.includes('aiCall: false') && source.includes('aiOutfit: false'), 'AI 调用小元与 AI 换装默认关闭')
  assert.ok(nodes.some((n) => n.props?.className?.includes('fm-bot-toggle-ai')), '小元行为页提供「允许 AI 调用小元」开关')
  assert.ok(source.includes("payload.type === 'xiaoyuan'") && source.includes('aiAction: aiFace || undefined'), '右上角小元接收 AI 调用事件并传给小脸')
  assert.equal(nodes.filter((n) => n.props?.className === 'fm-bot-mood').length, 10, '气泡性格提供 10 种互不重复的预设')
  for (const id of ['bot-more-colors', 'bot-ink', 'bot-pupil', 'bot-pupil-color', 'bot-bubble-pos', 'bot-bubble-size']) {
    assert.ok(nodes.some((n) => n.props?.['aria-controls'] === `fm-select-${id}`), `小脸定制提供 ${id} 下拉选择`)
  }
  const litTempoButtons = nodes.filter((n) => n.props?.className?.includes('fm-lit-btn'))
  assert.equal(litTempoButtons.length, 3, '冒泡频率改为三个自发光按钮而不是下拉框')
  assert.ok(nodes.some((n) => String(n.props?.className ?? '').includes('fm-lit-toggle')), '自动冒泡改为小胶囊点亮按钮')
  assert.ok(!source.includes("id: 'bot-bubble-tempo'"), '冒泡频率不再使用下拉框')
  assert.equal(nodes.some((n) => n.props?.['aria-controls'] === 'fm-select-bot-ink' && n.props?.disabled === true), false, '五官颜色下拉不因默认关闭细节表情而被禁用')
  assert.ok(!source.includes("id: 'bot-detail-mode'") && !source.includes("id: 'bot-morph'") && !source.includes("id: 'bot-face-act'") && !source.includes("id: 'bot-bubble-style'"), '细节预览、表情形变、活跃度与风格联动不再使用下拉框')
  const outfitOptions = nodes.filter((n) => n.props?.className?.includes('fm-bot-outfit-option'))
  assert.equal(outfitOptions.length, 8, '装扮区提供不装扮、圣诞帽、星光闪闪、小天使、猫耳朵、小皇冠、小恶魔与蝴蝶结八项')
  assert.ok(collect(outfitOptions[1]).some((n) => n.props?.['data-bot-outfit'] === 'santa'), '装扮预览按选项渲染对应挂件而不是普通小脸')
  assert.ok(source.includes('function botFaceApplyOutfit') && source.includes("layer.setAttribute('class', 'fm-bot-outfit-g')") && !source.includes('outfitNode'), '装扮挂进小脸内部动态分组，跟随小脸一起旋转和呼吸')
  assert.ok(source.includes('.fm-bot-detail-option{display:flex;flex-direction:column'), '细分控件样式位于桌面媒体查询之外，默认宽度下生效')
  const detailOptions = nodes.filter((n) => n.props?.className?.includes('fm-bot-detail-option'))
  assert.equal(detailOptions.length, 4, '表情与细节提供四个可视化预览按钮')
  assert.ok(detailOptions.every((n) => n.props?.role === 'radio' && typeof n.props?.onClick === 'function'), '四个细节预览可直接点击切换')
  assert.equal(detailOptions.filter((n) => n.props['aria-checked'] === 'true').length, 1, '细节预览只有一个选中项')
  assert.ok(collect(detailOptions[2]).some((n) => n.props?.className?.includes('fm-bot-face')), '细节预览按钮内渲染小脸预览')
  assert.ok(source.includes('h(SettingSegmented') && source.includes('botMorphOptions.map') && source.includes('botMorphOptions.map') && source.includes('botFaceActOptions.map') && source.includes('botBubbleStyleOptions.map'), '表情形变、活跃度与风格联动改为分段按钮')
  assert.equal(nodes.filter((n) => String(n.props?.className ?? '').split(' ').includes('fm-bot-section')).length, 3, '小脸定制分为外观与表情、行为与位置、聊天气泡三段')
  assert.equal(nodes.filter((n) => n.props?.className === 'fm-bot-tab').length, 3, '小脸定制三段提供内部分页标签')
  const botPanels = nodes.filter((n) => String(n.props?.className ?? '').split(' ').includes('fm-bot-section'))
  assert.equal(botPanels[0].props.hidden, false, '默认显示外观与表情分页')
  assert.equal(botPanels[1].props.hidden, true, '行为与位置分页默认隐藏')
  assert.equal(botPanels[2].props.hidden, true, '聊天气泡分页默认隐藏')
  assert.ok(nodes.some((n) => n.props?.className?.includes('fm-bot-fold-group')), '小脸定制内部按可折叠子分组收束字段')
  assert.ok(nodes.some((n) => n.props?.className?.includes('fm-lit-toggle') && n.props?.['aria-label'] === 'settings.botBubbleAuto'), '气泡区提供自动冒泡小按钮')
  assert.ok(nodes.some((n) => n.props?.className === 'fm-switch' && n.props?.['aria-label'] === 'settings.botBubbleDodge'), '气泡区提供躲避鼠标开关')
  assert.ok(source.includes('BOT_FACE_BUBBLE_STYLES') && source.includes('BOT_FACE_BUBBLE_POSITIONS') && source.includes('BOT_FACE_BUBBLE_SIZES') && source.includes('BOT_FACE_BUBBLE_TEMPOS'), '气泡样式/位置/大小/频率可配置')
  assert.ok(source.includes('BOT_FACE_ACTS') && source.includes('BOT_FACE_ACT_SCALE'), '小脸表情活跃度可配置')
  assert.ok(source.includes('BOT_FACE_FUN_COLORS') && source.includes('fm-bot-colors') && source.includes('botMoreColorOptions') && source.includes('settings.botColorMore'), '主配色一行展示常用色 + 自定义 + 更多配色下拉（含奇葩配色）')
  assert.ok(source.includes('BOT_FACE_PUPILS') && source.includes('BOT_FACE_PUPIL_SHAPES') && source.includes('botFaceNormalizePupil') && source.includes('botFaceApplyPupils') && source.includes('fm-pupil-deco') && source.includes('MutationObserver') && source.includes("'data-bot-pupil': appearance.pupil"), '眼睛纹理会把瞳孔小圆点换成星星眼/爱心眼/闪光/十字/猫瞳并跟随目光移动')
  assert.ok(source.includes('BOT_FACE_PUPIL_COLORS') && source.includes('botFaceNormalizePupilColor') && source.includes('botFaceApplyPupils(faceRef.current, appearance.pupil, appearance.pupilColor)') && source.includes("'data-bot-pupil-color': appearance.pupilColor") && source.includes('getComputedStyle(head).fill') && source.includes('botFaceMixHex'), '星星眼/爱心眼配色可跟随小脸当前实际颜色或使用金粉糖果，并写入宿主属性')
  assert.ok(source.includes("'#ffe9a6'") && source.includes("'#e8a91e'") && source.includes("'#ffc2d1'") && source.includes("'#e25273'") && source.includes('fm-pupil-glint') && source.includes('paint-order:stroke fill') && source.includes('radialGradient') && source.includes('travelScale: 0.78'), '星星眼与爱心眼使用带渐变、描边与高光的可爱造型，不是单色硬折线')
  assert.ok(source.includes('botFaceSkinHex(value') && source.includes('fm-bubble-style-grid') && source.includes('fm-bubble-style-card') && source.includes('fm-update-auto-inline'), '更多配色色块使用真实色值、气泡样式提供可视化预览、自动检查已并入检测按钮左侧')
  assert.ok(source.includes('data-bot-draggable') && source.includes('onFacePointerMove') && source.includes('--fm-bot-pull-sx') && source.includes('finishFaceDrag'), '小元支持鼠标拖拽拉扯变形与松手回弹')
  assert.ok(source.includes('.fm-hbtn[data-display="both"] .fm-hbtn-label-text{position:absolute') && source.includes('.fm-status-showcase[data-mode="both"] .fm-status-preview-both-text{position:absolute'), '文字与小元同时开启时文字叠在小元背后，而不是并排挤在按钮里')
  assert.ok(source.includes("width: `${headerButtonWidth}px`") && source.includes("width: `${statusButtonWidthValue}px`") && !source.includes('background:var(--fm-face-color,var(--dsw-alias-state-business-primary'), '状态按钮宽度用行内尺寸实时生效，状态圆点不随小元肤色变黑')
  assert.ok(!source.includes("reaction: 'wink'") && !source.includes("'blink', 'wink'"), '双击与待机反应不再触发单眼 wink')
  assert.ok(source.includes("const helpTip = fmHelpTip") && source.includes('function fmHelpTip(text)') && source.includes("className: 'fm-help-tip'") && source.includes("className: 'fm-help-bubble'") && source.includes('.fm-help-tip:hover .fm-help-bubble'), '设置项说明改为名字后的圆圈问号与悬停气泡')
  assert.ok(!source.includes("h('div', { className: 'fm-bot-field-hint' }") && !source.includes("h('div', { className: 'fm-bot-toggle-hint' }") && !source.includes("h('p', { className: 'fm-bot-tab-hint' }") && !source.includes("h('div', { className: 'fm-status-copy-stack' }"), '小元定制与状态预览不再直接铺开描述段落')
  assert.ok(source.includes("t('overview.healthTitle'), fmHelpTip(t('overview.healthSub'))") && source.includes("l('quality'), fmHelpTip(l('qualityHint'))") && source.includes("l('title'), fmHelpTip(l('hint'))") && source.includes("t('protection.title'), fmHelpTip(t('protection.hint'))") && source.includes("fm-foot-note") && !source.includes("fmHelpTip(t('hint.readonly'))"), '其他界面的静态说明统一改为名字后的圆圈问号与悬停气泡，页脚只读提示不再占问号')
  assert.ok(source.includes("id === 'bow'") && source.includes('BOT_FACE_OUTFITS = [\'none\', \'santa\', \'starlight\', \'angel\', \'cat\', \'crown\', \'devil\', \'bow\']'), '装扮扩展到猫耳朵、小皇冠、小恶魔与蝴蝶结')
  assert.ok(source.includes('.bwface .fm-pupil-deco .fm-pupil-glint{fill:#fff}') && source.includes('.fm-bot-face[data-bubble-style="terminal"] .bwface .fm-pupil-deco .fm-pupil-main{fill:#0e1a14!important;stroke:none!important}'), '瞳孔高光与终端样式覆盖规则存在')
  assert.ok(!source.includes('botFaceTextureDataUri') && !source.includes('botFaceApplyTexture(') && !source.includes('botTextureUpload') && !source.includes('botFaceNormalizeTextureImage'), '不再提供整脸纹理图片上传，自定义入口改为瞳孔形状')
  assert.ok(source.includes('BOT_FACE_DETAIL_MODES') && source.includes('botFaceNormalizeDetailMode') && source.includes('pupilsOn') && source.includes('mouthOn'), '细节内容可按瞳孔/嘴型自由组合')
  assert.ok(source.includes('BOT_FACE_MORPH_MAP') && source.includes('botFaceApplyMorph') && source.includes('data-bot-react') && source.includes('fm-bot-react-squish'), '表情切换与反应会驱动小脸形变')
  assert.ok(source.includes("'tsundere'") && source.includes("'shy'") && source.includes("'sassy'") && source.includes("'chuuni'") && source.includes("'zen'"), '气泡性格扩充傲娇、害羞、毒舌、中二与佛系')
  assert.ok(source.includes('今天是什么颜色的心情？') && source.includes('封印解除，小元登场！') && source.includes('Good morning. Where to start?'), '本地语料扩充中英双语气泡台词')
  assert.ok(stageFace.props.className.includes('fm-face-host'), '小脸宿主交由内置小脸模块挂载 SVG')
  assert.ok(nodes.filter((n) => n.props?.className === 'fm-bot-option').length === 0, '不再保留造型与眼型选项')
  assert.ok(nodes.filter((n) => n.props?.className === 'fm-bot-color').length === 5, '主配色一行提供 5 个常用色按钮，其余收进更多配色下拉')
  assert.ok(nodes.some((n) => typeof n.props?.className === 'string' && n.props.className.includes('fm-bot-color-picker')), '配色提供自定义取色器')
  assert.ok(source.includes('.fm-bot-color-row{display:flex;align-items:center;gap:8px;width:100%;min-width:0;flex-wrap:nowrap}'), '主配色默认保持单行')
  assert.ok(nodes.filter((n) => n.props?.className === 'fm-bot-placement').length === 3, '出现位置提供总览/项目页、目录水印与空状态三处开关，不再提供背景飘浮')
  assert.ok(nodes.some((n) => n.props?.className === 'fm-bot-stage-liquid') === false, '不再显示已移除的液态融化开关')
  const stageStates = nodes.filter((n) => typeof n.props?.className === 'string' && n.props.className.split(' ').includes('fm-bot-stage-state'))
  assert.equal(stageStates.length, 3, '预览台提供空闲/写入/成功三个可点击的状态缩略预览')
  assert.ok(stageStates.every((n) => n.props?.type === 'button' && typeof n.props?.onClick === 'function'), '三个状态小脸是可点击按钮，支持临时切换表情')
  assert.equal(nodes.filter((n) => n.props?.className === 'fm-bot-behavior-item').length, 6, '行为区提供跟随、状态反应、待机动画、点击互动、拖拽拉伸与闲时打盹六项开关')
  for (const label of ['settings.botFollow', 'settings.botReact', 'settings.botAnimate', 'settings.botPoke', 'settings.botDrag', 'settings.botNap']) {
    assert.ok(nodes.some((n) => n.props?.className === 'fm-switch' && n.props?.['aria-label'] === label), `行为开关 ${label} 存在`)
  }
  assert.equal(nodes.some((n) => n.props?.className === 'fm-switch' && n.props?.['aria-label'] === 'settings.botDetail'), false, '细节表情不再和行为开关重复出现，统一由外观分页的细节表情下拉控制')
  assert.equal(stageFace.props['data-bot-anim'], 'on', '默认开启待机动画')
  const stageButton = nodes.find((n) => n.props?.className === 'fm-bot-stage-face')
  assert.equal(stageButton.props.type, 'button', '预览台小脸是可聚焦按钮，支持回车/空格戳一戳')
  assert.equal(stageButton.props['aria-label'], 'settings.botStagePoke')
  assert.ok(source.includes('stageTimerRef') && source.includes("setStageState('idle')"), '三个状态小脸支持临时预览并自动回到常态')
  const findAttr = (className, attr, value) => nodes.find((n) => n.props?.className === className && n.props?.[attr] === value)
  const clickAttr = (className, attr, value) => {
    const node = findAttr(className, attr, value)
    assert.ok(node, `${className}[${attr}=${value}] 存在`)
    node.props.onClick()
  }
  clickAttr('fm-bot-color', 'aria-label', 'settings.botColorViolet')
  clickAttr('fm-switch', 'aria-label', 'settings.botFollow')
  clickAttr('fm-switch', 'aria-label', 'settings.botNap')
  clickAttr('fm-bot-placement', 'aria-label', 'settings.botInHero')
  assert.deepEqual(JSON.parse(store.get('dsh-meta-memory:ui-global')), {
    statusDisplay: 'text', statusButtonWidth: 100, neuralFlow: true, theme: 'auto', glow: true, bgLayer: true, fonts: { ui: 'default', body: 'default', code: 'default' }, density: 'comfortable', accent: 'theme', accentCustom: '', motion: 'full', motionCards: true, motionTabs: true, motionButtons: true, motionLoading: true, motionToast: true, sound: false, soundRev: 2,
    bot: { shape: 'classic', eyes: 'capsule', color: 'violet', tempo: 'standard', follow: false, inHero: false, inWatermark: true, inEmpty: true, animate: true, nap: false, poke: true, drag: true, fxEnabled: true, fxVolume: 30, fxTimbre: 'glass', soundRev: 1, liquid: false, react: true, finish: 'soft', detail: false, detailMode: 'none', detailRev: 2, ink: 'white', pupil: 'dot', pupilColor: 'follow', morph: 'soft', faceAct: 'standard', bubble: true, bubbleAuto: true, bubbleDodge: true, bubbleMood: 'lively', bubbleModel: 'preset', bubbleStyle: 'classic', bubblePos: 'auto', bubbleSize: 'normal', bubbleTempo: 'normal', outfit: 'none', aiCall: false, aiOutfit: false },
  }, '小脸定制保存到全局偏好，并在修改后保持其他外观项不变')
  const resetButton = nodes.find((n) => typeof n.props?.className === 'string' && n.props.className.split(' ').includes('fm-bot-reset'))
  assert.ok(resetButton, '小脸定制提供恢复默认按钮')
  resetButton.props.onClick()
  assert.deepEqual(JSON.parse(store.get('dsh-meta-memory:ui-global')).bot, defaultBot, '恢复默认只重置小脸偏好')
  assert.equal(JSON.parse(store.get('dsh-meta-memory:ui-global')).theme, 'auto', '恢复默认不影响主题等其他全局外观')

  // 1b) 旧版已保存偏好（没有 detailRev、detail:true）升级后默认关闭细节表情，手动打开后才生效
  const legacyBot = { ...defaultBot, detail: true, detailMode: 'full' }
  delete legacyBot.detailRev
  const legacyStore = makeStorage({
    'dsh-meta-memory:ui-global': JSON.stringify({ statusDisplay: 'text', neuralFlow: true, theme: 'auto', glow: true, bot: legacyBot }),
  })
  const legacyView = mountGlobal(legacyStore.localStorage)
  let legacyNodes = collect(legacyView.tree)
  const legacyFace = legacyNodes.find((n) => n.props?.className?.includes('fm-bot-face') && n.props?.['data-variant'] === 'preview')
  assert.equal(legacyFace.props['data-bot-detail'], 'none', '旧版偏好升级后细节表情默认关闭')
  const legacyFullOption = legacyNodes.find((n) => n.props?.className?.includes('fm-bot-detail-option') && n.props?.['aria-label'] === 'settings.botDetailModeFull')
  assert.ok(legacyFullOption, '细节表情预览提供瞳孔 + 嘴型选项')
  legacyFullOption.props.onClick()
  const legacySaved = JSON.parse(legacyStore.store.get('dsh-meta-memory:ui-global')).bot
  assert.equal(legacySaved.detail, true, '手动打开细节表情后保存为开启')
  assert.equal(legacySaved.detailMode, 'full', '手动打开细节表情后恢复瞳孔与嘴型')
  assert.equal(legacySaved.detailRev, 2, '保存时迁移到新的偏好版本')
  const legacyRemount = collect(mountGlobal(legacyStore.localStorage).tree)
  const legacyRemountFace = legacyRemount.find((n) => n.props?.className?.includes('fm-bot-face') && n.props?.['data-variant'] === 'preview')
  assert.equal(legacyRemountFace.props['data-bot-detail'], 'full', '重新加载后按用户手动开启的细节表情显示')

  // 2) 关闭待机动画后：依赖动画的行为开关与小脸预览按钮休眠
  const stillStore = makeStorage({
    'dsh-meta-memory:ui-global': JSON.stringify({
      statusDisplay: 'text', neuralFlow: true, theme: 'auto', glow: true,
      bot: { ...defaultBot, animate: false },
    }),
  })
  const stillTree = mountGlobal(stillStore.localStorage).tree
  const stillNodes = collect(stillTree)
  const switchOf = (label) => stillNodes.find((n) => n.props?.className === 'fm-switch' && n.props?.['aria-label'] === label)
  assert.equal(switchOf('settings.botAnimate').props.disabled, undefined, '待机动画开关始终可操作')
  assert.equal(switchOf('settings.botFollow').props.disabled, true, '关闭待机动画后跟随开关休眠')
  assert.equal(switchOf('settings.botPoke').props.disabled, undefined, '减弱动画仍可使用点击短句和音效')
  assert.equal(switchOf('settings.botNap').props.disabled, true, '关闭待机动画后闲时打盹开关休眠')
  const stillFace = stillNodes.find((n) => n.props?.className?.includes('fm-bot-face') && n.props?.['data-variant'] === 'preview')
  assert.equal(stillFace.props['data-bot-anim'], 'off', '关闭后所有小脸渲染为静态并标记 data-bot-anim=off')
  const stillStageButton = stillNodes.find((n) => n.props?.className === 'fm-bot-stage-face')
  assert.equal(stillStageButton.props.disabled, false, '减少动效后仍保留键盘与轻触反馈')
  assert.ok(source.includes('botFaceBindActivity') && source.includes('BOT_FACE_NAP_AFTER_MS') && source.includes("applyExpression('sleep')") && source.includes('BbotFaceLib.createFace'), '小脸实现闲时打盹、活动唤醒与统一渲染')

  // 3) 空状态小脸与回退图标
  const emptyStore = makeStorage()
  const emptyTree = mountGlobal(emptyStore.localStorage, {
    hubView: 'projects',
    catalog: { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 } },
  }).tree
  const emptyNodes = collect(emptyTree)
  const emptyBot = emptyNodes.find((n) => n.props?.className === 'fm-empty-bot')
  assert.ok(emptyBot, '空状态改用动态小脸')
  assert.ok(emptyNodes.find((n) => n.props?.className === 'fm-empty-bot').children[0].props.className.includes('fm-bot-wrap'), '空状态小脸保留稳定外层容器')
  assert.ok(emptyNodes.some((n) => n.props?.['data-bot-face'] === '1' && n.props?.['data-state'] === 'empty'), '空目录使用空状态小脸')
  assert.ok(emptyNodes.some((n) => n.props?.className === 'fm-empty-icon fm-empty-icon-fallback'), '关闭空状态小脸时保留线性图标回退')
  assert.equal(emptyTree.props['data-bot-empty'], 'on')
  const hiddenStore = makeStorage({
    'dsh-meta-memory:ui-global': JSON.stringify({
      statusDisplay: 'text', neuralFlow: true, theme: 'auto', glow: true,
      bot: { ...defaultBot, inEmpty: false, inHero: false },
    }),
  })
  const hiddenTree = mountGlobal(hiddenStore.localStorage, {
    hubView: 'projects',
    catalog: { ok: true, scope: 'hub', projects: [], status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 } },
  }).tree
  assert.equal(hiddenTree.props['data-bot-empty'], 'off', '关闭空状态小脸通过根节点属性通知样式')
  assert.equal(hiddenTree.props['data-bot-watermark'], 'on', '未关闭的其他位置保持开启')
  assert.equal(JSON.stringify(hiddenTree).includes('fm-hero-bot'), false, '关闭总览与项目页小脸后不渲染 hero 小脸')
  assert.equal(source.includes('BotDriftLayer') || source.includes('fm-drift-'), false, '背景飘浮小机器人已彻底移除')
  assert.ok(source.includes('.fm-root[data-bot-empty="off"] .fm-empty-bot{display:none}') && source.includes('.fm-root[data-bot-empty="off"] .fm-empty-icon-fallback{display:grid}'), '关闭后隐藏小脸并显示回退图标')
  assert.ok(source.includes('.fm-bot-color:hover') && source.includes('.fm-bot-color[aria-checked="true"]'), '配色选项具备悬停与选中反馈')
  assert.equal(source.includes("variant: 'hero', follow: true"), false, 'hero 小脸跟随开关读取全局偏好而不是硬编码')
  assert.equal(source.includes("variant: 'header', follow: true"), false, 'header 小脸跟随开关读取全局偏好而不是硬编码')
  assert.equal(source.includes("variant: 'preview', follow: true"), false, '设置页预览台小脸跟随开关读取全局偏好而不是硬编码')
})

test('小脸拟人：新增忙碌/检索/阅读状态绑定，并带待机、打字注视与连续点击晕眩', () => {
  const now = Date.now()
  const status = { enabled: true, inject: true, tools: true, maxInjectChars: 600 }
  const overview = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    handoff: '- 目标　跑通导出',
    handoffTitle: '接手',
    hasProjectFiles: false,
    review: { count: 0, issues: [] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
    tree: {
      exists: true,
      unreadable: false,
      entries: 2,
      chars: 120,
      totalLines: 7,
      updatedAt: now,
      sections: [
        { title: '接手', lines: 2, chars: 40, preview: '目标 跑通导出' },
        { title: '决定', lines: 1, chars: 20, preview: '用 SQLite' },
      ],
    },
    status,
  }
  const collect = (node, out = []) => {
    if (Array.isArray(node)) { node.forEach((item) => collect(item, out)); return out }
    if (!node || typeof node !== 'object') return out
    out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((item) => collect(item, out))
    return out
  }
  const heroFaceOf = (tree) => collect(tree).find((node) => typeof node.props?.className === 'string'
    && node.props.className.split(' ').includes('fm-bot-face')
    && node.props['data-variant'] === 'hero')
  const mountPanel = (panel) => mountClientView({
    slot: 'main',
    props: { sessionId: 'sess-1' },
    t: (key) => key,
    overrides: { Panel: { tab: 'overview', overview, loading: false, ...panel } },
  }).tree
  assert.equal(heroFaceOf(mountPanel({})).props['data-state'], 'idle', '普通打开时小脸空闲')
  assert.equal(heroFaceOf(mountPanel({ refreshing: true })).props['data-state'], 'refreshing', '手动刷新时小脸进入刷新思考态')
  assert.equal(heroFaceOf(mountPanel({ settingsBusy: true })).props['data-state'], 'saving', '保存设置时小脸进入专注保存态')
  assert.equal(heroFaceOf(mountPanel({ initializeBusy: true })).props['data-state'], 'saving')
  assert.equal(heroFaceOf(mountPanel({ detailLoading: '决定' })).props['data-state'], 'loading', '读取详情时小脸进入思考态')
  assert.equal(heroFaceOf(mountPanel({ detail: { title: '决定', content: '- 用 SQLite', lines: 1, chars: 12 } })).props['data-state'], 'reading', '打开详情阅读时小脸进入安心阅读态')
  assert.equal(heroFaceOf(mountPanel({ tab: 'tree', dirQuery: '目标', catFilter: 'all' })).props['data-state'], 'searching', '目录检索有结果时小脸进入搜索思考态')
  assert.equal(heroFaceOf(mountPanel({ tab: 'tree', dirQuery: '不存在的词', catFilter: 'all' })).props['data-state'], 'noResults', '目录检索无结果时小脸困惑')
  assert.equal(heroFaceOf(mountPanel({ tab: 'tree', catFilter: 'progress', dirQuery: '' })).props['data-state'], 'searching', '目录分类筛选也触发搜索态')
  assert.equal(heroFaceOf(mountPanel({ botFlash: 'success' })).props['data-state'], 'success', '复制或保存成功时小脸短暂开心')
  assert.equal(heroFaceOf(mountPanel({ botFlash: 'failed' })).props['data-state'], 'failed', '操作失败时小脸短暂失落')
  assert.equal(heroFaceOf(mountPanel({})).props['data-bot-smart'], 'on', '主视觉小脸默认开启拟人小动作')

  const attentionProject = { workspace: 'E:/work/todo', state: 'ready', exists: true, entries: 2, chars: 30, totalLines: 2, updatedAt: 2, issues: ['handoff_too_long'], review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] } }
  const readyProject = { workspace: 'E:/work/demo', state: 'ready', exists: true, entries: 1, chars: 20, totalLines: 1, updatedAt: 3, issues: [] }
  const catalog = { ok: true, scope: 'hub', status, projects: [attentionProject, readyProject] }
  const mountHub = (hub) => mountClientView({
    t: (key) => key,
    overrides: { HubPanel: { catalog, loading: false, ...hub } },
  }).tree
  assert.equal(heroFaceOf(mountHub({})).props['data-state'], 'attention', '有项目待整理时总控小脸进入思考提醒态')
  assert.equal(heroFaceOf(mountHub({ viewPrefs: { query: 'demo', filter: 'all', sort: 'default' } })).props['data-state'], 'searching', '项目筛选命中时小脸进入搜索态')
  assert.equal(heroFaceOf(mountHub({ viewPrefs: { query: 'zzz-no-match', filter: 'all', sort: 'default' } })).props['data-state'], 'noResults', '项目筛选无结果时小脸困惑')
  assert.equal(heroFaceOf(mountHub({ settingsBusy: true })).props['data-state'], 'saving', '总控保存设置时小脸专注')
  assert.equal(heroFaceOf(mountHub({ refreshing: true })).props['data-state'], 'refreshing', '总控刷新时小脸思考')
  assert.equal(heroFaceOf(mountHub({ botFlash: 'success' })).props['data-state'], 'success')
  assert.equal(heroFaceOf(mountClientView({ t: (key) => key, overrides: { HubPanel: { catalog: { ...catalog, projects: [readyProject] }, loading: false } } }).tree).props['data-state'], 'idle', '全部健康且无筛选时回到空闲')

  for (const snippet of [
    "refreshing: { expression: 'thinking', reaction: 'nod' }",
    "searching: { expression: 'thinking' }",
    "noResults: { expression: 'confused' }",
    "saving: { expression: 'focus' }",
    "reading: { expression: 'content' }",
    "attention: { expression: 'thinking' }",
    'BOT_FACE_BUSY_STATES',
    'BOT_FACE_IDLE_STATES',
    'BOT_FACE_GAZES',
    'BOT_FACE_BUSY_THOUGHTS',
    'BOT_FACE_IDLE_THOUGHTS',
    'BOT_FACE_MOOD_THOUGHTS',
    'BOT_FACE_MICRO_REACTIONS_BY_ACT',
    'botFaceTypingWatchers',
    'botFaceCanAnimate',
    "face.talk(",
    "setExpression('dizzy')",
    "triggerReaction('boing')",
    'botFacePointer',
    "'data-bot-smart'",
    'ambientTick',
  ]) {
    assert.ok(source.includes(snippet), `小脸拟人层包含 ${snippet}`)
  }
  assert.ok(source.includes("if (!smart || state === 'success')") === false && source.includes('BOT_FACE_SMART_VARIANTS.has(variant)'), '拟人层只对主视觉/状态联动/预览台/空状态启用，水印保持静态')
  assert.ok(source.includes("prefers-reduced-motion: reduce") && source.includes("getAttribute('data-motion') === 'reduced'"), '拟人小动作尊重系统减少动态效果与界面动效关开关')
})

test('右上角菜单与状态圆点：状态派生、SSE 写入中/成功、主动沉淀与待整理提示词入口', async () => {
  let mod = null
  const storage = new Map()
  storage.set('dsh-meta-memory:ui-global', JSON.stringify({ statusDisplay: 'status' }))
  const documentListeners = {}
  const winListeners = {}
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
    createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
    head: { appendChild() {} },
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
    review: { count: 1, issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
    tree: { exists: true, unreadable: false, entries: 2, chars: 50, totalLines: 4, updatedAt: Date.now(), sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
  }
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => overview })
  const vm2 = await import('node:vm')
  vm2.runInNewContext(source, {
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
  const { ctx, registrations } = makeCtx()
  plugin.apply(ctx)
  const component = registrations.find((entry) => entry.options.name === 'conversation.session.header.utilities').component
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
  const dotOf = (tree) => find(tree, (node) => node.props?.className === 'fm-hbtn-dot')[0]
  const textOf = (tree) => JSON.stringify(tree)

  render()
  await settle()
  assert.ok(sse, '建立 SSE 连接')
  assert.ok(sse.url.includes('/dsh-meta-memory/api/events?session=sess-1'))
  assert.equal(dotOf(lastTree).props['data-state'], 'ready', '已有记忆的圆点显示蓝色可正常使用')

  const button = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(button.props['data-display'], 'status', '读取全局状态按钮显示偏好')
  assert.equal(button.props['data-phase'], 'text')
  assert.equal(button.props['data-label'], 'tab.memory', '状态联动模式空闲时显示元记忆')
  button.props.onClick()
  // Two nested frames can land in separate timer phases on a busy machine.
  for (let frame = 0; frame < 2; frame++) await new Promise(resolve => setTimeout(resolve, 10))
  render()
  const menu = find(lastTree, (node) => node.props?.className === 'fm-hmenu')[0]
  assert.ok(menu, '点击按钮展开菜单')
  assert.equal(menu.props['data-open'], 'true')
  const menuJson = JSON.stringify(menu)
  assert.ok(menuJson.includes('menu.open'), '菜单包含打开元记忆面板')
  assert.ok(menuJson.includes('menu.openProject'), '菜单包含打开当前项目记忆面板的入口')
  assert.ok(menuJson.includes('menu.sediment'), '菜单包含主动沉淀入口')
  assert.ok(menuJson.includes('menu.remember'), '菜单包含记住这条入口')
  assert.ok(menuJson.includes('menu.statusTidy'), '有待整理项时显示提示')
  assert.ok(menuJson.includes('menu.tidy'), '提供复制整理提示词按钮')
  assert.ok(menuJson.includes('menu.statusReady'), '状态行显示已启用条目数')
  assert.equal(find(menu, (node) => node.props?.className === 'fm-hmenu-status-dot')[0].props['data-state'], 'ready')
  assert.ok(source.includes('tidyPrompt(tr, activeWorkspace, reviewLabels, status.memoryStyle)'), '复制整理提示词时使用当前语言、可读原因与记忆风格')

  // 动态小脸：由内置小脸模块渲染，随状态切换表情与反应
  storage.set('dsh-meta-memory:ui-global', JSON.stringify({ statusDisplay: 'kaomoji' }))
  for (const fn of winListeners['dsh-meta-memory:ui-global-change'] ?? []) fn()
  render()
  const kaomojiButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(kaomojiButton.props['data-display'], 'kaomoji')
  assert.equal(kaomojiButton.props['data-phase'], 'open', '菜单打开时状态小脸回应一次')
  assert.equal(kaomojiButton.props['data-label'], 'open', '菜单打开时小脸进入回应状态')
  const openFace = find(kaomojiButton, (node) => node.props?.className?.includes('fm-bot-face'))[0]
  assert.ok(openFace, '头部按钮渲染内置小脸宿主')
  assert.ok(openFace.props.className.includes('fm-face-host'), '头部小脸同样使用内置小脸宿主')
  assert.equal(openFace.props['data-state'], 'open')
  kaomojiButton.props.onClick({ target: { closest: (selector) => selector === '.fm-hbtn-face' ? {} : null } })
  await new Promise((resolve) => setTimeout(resolve, 160))
  render()
  const idleKaomojiButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(idleKaomojiButton.props['data-phase'], 'idle', '关闭菜单后恢复空闲小脸')
  assert.equal(idleKaomojiButton.props['data-label'], 'idle')
  const idleFace = find(idleKaomojiButton, (node) => node.props?.className?.includes('fm-bot-face'))[0]
  assert.ok(idleFace, '空闲状态继续渲染动态小脸')
  assert.equal(idleFace.props['data-state'], 'idle')
  assert.equal(find(idleKaomojiButton, (node) => node.props?.className === 'fm-hbtn-label-in').length, 0, '小脸模式不再整块上滑')
  assert.ok(source.includes('const BOT_FACE_STATE_MAP = {') && source.includes('BbotFaceLib.createFace') && source.includes('expression: infoRef.current.expression'), '小脸统一复用内置小脸模块的表情、反应与眼动')
  assert.ok(source.includes("writing: { expression: 'focus' }") && source.includes("success: { expression: 'joy', reaction: 'bounce' }") && source.includes("open: { expression: 'curious', reaction: 'pop' }"), '记忆状态映射到内置小脸的表情与一次性反应')
  assert.ok(source.includes('pupils: pupilsOn') && source.includes('mouth: mouthOn') && source.includes('blink: animate') && source.includes('idle: animate') && source.includes('track: follow'), '小脸表情细节与开关由内置小脸模块参数驱动')
  assert.ok(source.includes('onPointerEnter: holdBubble') && source.includes('onPointerLeave: releaseBubble') && source.includes('bubbleHoverRef'), '悬停聊天气泡时暂停自动消失，移出后按剩余时间重新计时')
  assert.ok(source.includes('function botFaceBubblePlacement') && source.includes("left: `${portalPos.left}px`") && source.includes("'data-bubble-pos': bubblePosAttr") && source.includes('fm-bot-bubble-portal'), '右上角 Portal 气泡按四向位置计算并带朝向小脸的小尖角')
  assert.ok(source.includes(".fm-bot-bubble[data-bubble-pos=\"top\"]::after") && source.includes(".fm-bot-bubble[data-bubble-pos=\"left\"]::after") && source.includes(".fm-bot-bubble[data-bubble-pos=\"right\"]::after"), '气泡四种位置的尾巴朝向随位置切换')
  assert.ok(source.includes('.fm-bot-bubble[data-bubble-style="minimal"]') && source.includes('.fm-bot-bubble[data-bubble-style="glass"]') && source.includes('.fm-bot-bubble[data-bubble-style="terminal"]') && source.includes('.fm-bot-bubble[data-bubble-style="pixel"]'), '整体样式保留经典/极简胶囊/毛玻璃/终端代码/像素五种')
  assert.ok(!source.includes('[data-bubble-style="comic"]') && !source.includes('[data-bubble-style="note"]') && !source.includes('botBubbleStyleComic') && !source.includes('botBubbleStyleNote'), '移除漫画粗框与便利贴样式')
  assert.ok(!source.includes('.fm-bot-bubble:hover{border-color:var(--fm-accent);box-shadow') && !source.includes('--fm-bubble-style') && !source.includes('box-shadow:0 10px 24px -14px rgba(0,0,0,.42),0 2px 6px -4px rgba(0,0,0,.14)'), '气泡样式不再使用阴影')
  assert.ok(source.includes('BOT_FACE_BUBBLE_STYLE_COPY') && source.includes('botFaceStyleLine') && source.includes('botFaceStyleTextureDataUri') && source.includes("'data-bubble-style': bubbleStyle"), '整体样式同时驱动风格语料、气泡与小脸质感')
  assert.ok(source.includes("style: typeof style === 'string' && style !== '' ? style : 'classic'") && source.includes('botFaceBubbleFetchAi(config.model, config.mood, \'poke\', config.lang, config.style)'), '模型生成气泡短句时透传当前整体样式')
  assert.ok(source.indexOf("titleKey: 'settings.botGroupStyleLink'") > source.indexOf("titleKey: 'settings.botGroupBehavior'") && source.indexOf("titleKey: 'settings.botGroupStyleLink'") < source.indexOf("titleKey: 'settings.botGroupBubbleDisplay'") && source.indexOf("titleKey: 'settings.botGroupStyleLink'") > source.indexOf("settings.botGroupFeatures") && source.includes('botBubbleStyleOptions.map'), '整体样式按钮位于聊天气泡分页且位于气泡显示组之前，不随聊天气泡关闭而禁用')
  assert.ok(source.includes('--fm-bubble-dodge-x') && source.includes('--fm-bubble-dodge-y') && source.includes('bubbleDodgeEnabled') && source.includes("'data-bubble-dodge'"), '气泡躲避鼠标可关闭并叠加在原有四向定位上')
  assert.ok(source.includes('BOT_FACE_PUPILS') && source.includes('BOT_FACE_PUPIL_SHAPES') && source.includes('botFaceApplyPupils') && source.includes('.bwface .fm-pupil-deco .fm-pupil-main{fill:var(--face-pupil') && source.includes('MutationObserver'), '瞳孔形状沿用脸部对比色（星星眼/爱心眼另有渐变高光），并通过监听内置瞳孔平移实现跟随目光')
  assert.ok(source.includes("'settings.botPupil': '瞳孔形状'") && source.includes("'settings.botPupilStar': '星星眼'") && source.includes("'settings.botPupilHeart': '爱心眼'"), '设置页提供瞳孔形状（含星星眼、爱心眼）')
  assert.ok(!source.includes('fm-hbtn-cloud') && !source.includes('BOT_FACE_CLOUD_PROFILE') && !source.includes('botFaceCloudPuff') && !source.includes('botFaceHeaderCloudPath') && !source.includes('headerCloudOpen') && !source.includes('.fm-cloud-skin'), '移除自创云朵与右上角云朵覆盖层，展开菜单保持原版圆形小脸')
  assert.ok(source.includes('.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{width:68px;min-width:68px;max-width:68px;flex:none;'), '右上角按钮恢复固定宽度标签样式，不再为云朵隐藏圆脸')
  assert.ok(!source.includes('点击小脸或展开右上角菜单时会自然鼓成蓬松云朵') && !source.includes('puff into a fluffy cloud'), '表情形变说明不再提到云朵或右上角菜单变形')
  assert.ok(source.includes('BOT_FACE_MOOD_THOUGHTS') && source.includes('BOT_FACE_MICRO_REACTIONS_BY_ACT') && source.includes('BOT_FACE_BUSY_THOUGHTS'), '小脸待机、忙碌表情池和微反应按性格/活跃度分组')
  assert.ok(source.includes("className: 'fm-onboard-close'") && source.includes('onPointerDown: (event) => { event?.stopPropagation?.(); dismiss() }'), '引导气泡提供可点击的关闭按钮并阻止外部 pointerdown 拦截')
  assert.ok(source.includes("'data-face-on': hasBotFace ? 'true' : 'false'") && source.includes('className: \'fm-hbtn-face-slot\''), '状态联动按钮常态显示文字，小脸出现时才展开槽位')
  assert.ok(source.includes('.fm-set-row.fm-set-row-col.fm-set-field-row>.fm-input{display:block;width:100%'), '检索增强等长输入项纵向排布，输入框独占整行')
  assert.ok(source.includes('fm-face-host') && source.includes('BbotFaceLib.createFace') && source.includes("'data-variant': variant"), '小脸宿主由统一模块挂载')
  assert.ok(source.includes('.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{width:68px;min-width:68px;max-width:68px;flex:none;'), '小脸标签使用固定宽度，切换状态不改变按钮大小')
  assert.ok(source.includes('.fm-hbtn-dot[data-state="writing"]{width:7px;height:7px;border-width:1.5px}'), '写入中的圆点也保持 7px，不把按钮撑宽')
  assert.ok(source.includes('.fm-bot-face[data-state="failed"],.fm-bot-face[data-state="error"]'), '失败与错误状态使用错误色小脸')
  // 重新打开菜单，继续验证下面的写入状态与菜单状态行
  idleKaomojiButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 30))
  render()
  // 切回状态联动后模拟本轮写入：写入中 → 成功
  storage.set('dsh-meta-memory:ui-global', JSON.stringify({ statusDisplay: 'status' }))
  for (const fn of winListeners['dsh-meta-memory:ui-global-change'] ?? []) fn()
  render()
  sse.onmessage({ data: JSON.stringify({ type: 'write-start', workspace: 'E:/demo', title: '决定', mode: 'replace' }) })
  render()
  assert.equal(dotOf(lastTree).props['data-state'], 'writing', '写入时圆点进入写入中')
  const writingButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(writingButton.props['data-phase'], 'writing', '状态联动写入中切换对应小脸')
  assert.equal(writingButton.props['data-label'], 'writing')
  const writingFace = find(writingButton, (node) => node.props?.className?.includes('fm-bot-face'))[0]
  assert.equal(writingFace.props['data-state'], 'writing')
  assert.ok(textOf(lastTree).includes('menu.statusWriting'), '菜单状态行显示正在写入')
  assert.ok(textOf(lastTree).includes('决定'))

  sse.onmessage({ data: JSON.stringify({ type: 'write-end', workspace: 'E:/demo', title: '决定', ok: true, revision: 'r2' }) })
  render()
  assert.equal(dotOf(lastTree).props['data-state'], 'success', '写入成功后短暂显示成功态')
  const successButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(successButton.props['data-phase'], 'success', '状态联动成功后切换对应小脸')
  assert.equal(successButton.props['data-label'], 'success')
  assert.equal(find(successButton, (node) => node.props?.className?.includes('fm-bot-face'))[0].props['data-state'], 'success')
  assert.ok(textOf(lastTree).includes('menu.statusSuccess'))
  // 再次写入开始会清掉成功态定时器，避免测试等待 1.6s
  sse.onmessage({ data: JSON.stringify({ type: 'write-start', workspace: 'E:/demo', title: '下一步' }) })
  render()
  assert.equal(dotOf(lastTree).props['data-state'], 'writing')

  // 动态小脸模式下写入中也会切换对应状态，结束后恢复空闲
  storage.set('dsh-meta-memory:ui-global', JSON.stringify({ statusDisplay: 'kaomoji' }))
  for (const fn of winListeners['dsh-meta-memory:ui-global-change'] ?? []) fn()
  render()
  const kaomojiWritingButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(kaomojiWritingButton.props['data-display'], 'kaomoji')
  assert.equal(kaomojiWritingButton.props['data-phase'], 'writing', '动态小脸在写入中切换专注状态')
  assert.equal(kaomojiWritingButton.props['data-label'], 'writing')
  assert.equal(find(kaomojiWritingButton, (node) => node.props?.className?.includes('fm-bot-face'))[0].props['data-state'], 'writing')
  // 切回默认：删除全局偏好后恢复元记忆文字
  storage.delete('dsh-meta-memory:ui-global')
  for (const fn of winListeners['dsh-meta-memory:ui-global-change'] ?? []) fn()
  render()
  const defaultButton = find(lastTree, (node) => node.props?.className === 'fm-hbtn')[0]
  assert.equal(defaultButton.props['data-display'], 'text')
  assert.equal(defaultButton.props['data-label'], 'tab.memory')
  assert.ok(source.includes('BbotFaceLib.createFace') && source.includes('faceRef.current = face') && source.includes('face.destroy()'), '动态小脸由内置小脸模块统一驱动，并在卸载时销毁')

  sse.onerror()
  assert.equal(sse.closed, true, 'SSE 出错后关闭且不重连')
  assert.ok(source.includes('new EventSource('), '客户端使用 SSE 而非轮询')
  assert.ok(source.includes("tr('menu.tidy')") && source.includes("menu.copiedSediment"), '菜单复制反馈使用本地化文案')
})

test('更新公告与总控台设置：首次弹窗、公告折叠、待整理清单折叠与设置命名区分', () => {
  assert.equal(zh['tab.settings'], '项目设置', '项目内标签改名为项目设置')
  assert.equal(zh['action.settings'], '全局设置', '总控按钮改名为全局设置')
  assert.equal(zh['settings.projectSettings'], '项目记忆', '设置卡片改名为项目记忆')
  assert.equal(en['tab.settings'], 'Project settings')
  assert.equal(en['action.settings'], 'Global settings')
  assert.equal(en['settings.projectSettings'], 'Project memory')
  assert.ok(source.includes('ANNOUNCEMENT_SEEN_KEY') && source.includes('readAnnouncementSeen') && source.includes('markAnnouncementSeen'), '按版本记住更新公告已读')
  assert.ok(source.includes('readAnnouncementSeen() === PLUGIN_VERSION') && source.includes('announcementPopupClaimed'), '更新后首次打开触发一次公告弹窗')
  assert.ok(source.includes('popupAnnouncements(items, current)') && source.includes("className: 'fm-announce-root'"), '更新公告弹窗按需加载公告')
  assert.ok(source.includes('ANNOUNCEMENT_POPUP_BATCH = 4') && source.includes('items.slice(0, Math.max(ANNOUNCEMENT_POPUP_BATCH, visibleCount))'), '弹窗默认只渲染最近 4 条，其余由用户点击加载')
  assert.ok(!source.includes('return list.reverse()'), '弹窗改为从新到旧排列，当前版本置顶')
  assert.ok(source.includes('body.scrollTop = 0'), '弹窗打开时从顶部显示最新公告')
  assert.equal(source.includes('.fm-btn:hover:not(:disabled) .fm-icon-btn{transform:rotate(45deg)}'), false, '按钮悬停不再旋转图标，避免按钮看起来歪斜')
  assert.ok(source.includes('cubic-bezier(.34,1.56,.64,1)'), '按钮使用弹性果冻过渡')

  const dom = (type, props, ...children) => (typeof type === 'function' ? type({ ...(props ?? {}), children }) : { type, props: props ?? {}, children })
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const textOf = (node) => {
    if (node === null || node === undefined) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node === 'object') return textOf(node.children)
    return ''
  }
  const catalog = {
    ok: true, scope: 'hub', projects: [],
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { enabled: false, exists: false, chars: 0 },
  }
  const attentionCatalog = {
    ...catalog,
    projects: [{ workspace: 'E:/work/alpha', state: 'attention', exists: true, entries: 2, chars: 20, totalLines: 2, updatedAt: 300, issues: ['handoff_too_long'], projectSettings: { enabled: true, scene: 'general' } }],
  }
  const renderMain = ({ hub = {}, popup = null, updates = {} } = {}) => mountClientView({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'projects', ...hub },
      ...(popup === null ? {} : { AnnouncementPopup: { locale: 'zh', popup } }),
      UpdatesCard: updates,
    },
  }).tree

  // 更新后首次打开：公告弹窗从新到旧展示，最新版置顶，支持滚动与关闭
  const popupTree = renderMain({
    popup: {
      current: '1.2.3',
      items: [
        { id: '1.2.3', version: '1.2.3', date: '2026-12-20', title: { zh: '元记忆 1.2.3 已发布' }, body: { zh: '公告弹窗测试正文' } },
        { id: '1.2.2', version: '1.2.2', date: '2026-12-20', title: { zh: '元记忆 1.2.2 已发布' }, body: { zh: '上一版公告正文' } },
        { id: '1.2.1', version: '1.2.1', date: '2026-12-20', title: { zh: '元记忆 1.2.1 已发布' }, body: { zh: '旧版公告正文' } },
      ],
    },
  })
  const modal = find(popupTree, (node) => node.props?.className === 'fm-announce-modal')
  assert.equal(modal.length, 1, '首次打开时弹出公告弹窗')
  const popupText = textOf(modal[0])
  assert.ok(popupText.includes('元记忆已更新到 v1.2.3'), '弹窗标题带当前版本')
  assert.ok(popupText.includes('公告弹窗测试正文') && popupText.includes('上一版公告正文') && popupText.includes('旧版公告正文'), '首批内展示当前版本与历史公告')
  assert.ok(popupText.indexOf('公告弹窗测试正文') < popupText.indexOf('上一版公告正文') && popupText.indexOf('上一版公告正文') < popupText.indexOf('旧版公告正文'), '公告从新到旧排列，当前版本在顶部')
  assert.ok(popupText.includes('知道了'), '弹窗提供关闭按钮')
  const modalBody = find(modal[0], (node) => node.props?.className === 'fm-announce-modal-body')
  assert.equal(modalBody.length, 1)
  assert.equal(modalBody[0].props.tabIndex, 0, '公告滚动区可聚焦滚动')
  assert.ok(modalBody[0].props.ref && typeof modalBody[0].props.ref === 'object', '公告滚动区挂载 ref 用于打开时定位到顶部')
  const currentItem = find(modal[0], (node) => node.props?.className === 'fm-announce-item' && node.props['data-current'] === 'true')
  assert.equal(currentItem.length, 1, '当前版本公告高亮标记')
  assert.ok(textOf(currentItem[0]).includes('公告弹窗测试正文'))
  assert.ok(textOf(modal[0]).includes('最新'), '当前版本公告显示「最新」标记')
  const rail = find(modal[0], (node) => node.props?.className === 'fm-announce-rail')
  assert.equal(rail.length, 1, '公告弹窗右侧提供版本时间轴')
  assert.equal(rail[0].props['aria-label'], '公告版本时间轴')
  const railButtons = find(rail[0], (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('fm-announce-rail-btn'))
  assert.equal(railButtons.length, 3, '时间轴为已加载版本提供跳转按钮')
  assert.equal(railButtons.filter((button) => button.props.className.includes('is-current')).length, 1, '时间轴高亮当前版本')
  assert.ok(source.includes('scrollIntoView') && source.includes('querySelectorAll(\'.fm-announce-item\')'), '时间轴按钮可滚动定位到对应公告')
  const popupRoot = find(popupTree, (node) => node.props?.className === 'fm-announce-root')
  assert.equal(popupRoot.length, 1)
  assert.equal(popupRoot[0].type, 'dialog', '公告弹窗用顶层 dialog 渲染，不受面板滚动容器影响')
  assert.equal(popupRoot[0].props['aria-modal'], 'true')
  assert.ok(source.includes("typeof dialog.showModal === 'function'"), '首次打开时调用 showModal 进入顶层')

  // 大量公告：弹窗默认只渲染 4 条，点击后每次再渲染 4 条；设置页每次多渲染 3 条
  const manyItems = Array.from({ length: 10 }, (_, index) => {
    const version = `1.2.${10 - index}`
    return { id: version, version, date: '2026-12-20', title: { zh: `元记忆 ${version}` }, body: { zh: `公告正文 ${version}` } }
  })
  const lazyPopup = mountClientView({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'projects' },
      AnnouncementPopup: { locale: 'zh', popup: { current: '1.2.10', items: manyItems } },
    },
  })
  let lazyTree = lazyPopup.tree
  const articleCount = (tree) => find(tree, (node) => node.props?.className === 'fm-announce-item').length
  const popupMore = (tree) => find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-announce-popup-more'))[0]
  assert.equal(articleCount(lazyTree), 4, '弹窗首次只渲染最近 4 条公告')
  assert.equal(find(lazyTree, (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('fm-announce-rail-btn')).length, 4, '时间轴同样只渲染已加载条目')
  assert.ok(textOf(lazyTree).includes('元记忆 1.2.10') && !textOf(lazyTree).includes('元记忆 1.2.6'), '未点击前不加载较早公告')
  popupMore(lazyTree).props.onClick()
  lazyTree = lazyPopup.render()
  assert.equal(articleCount(lazyTree), 8, '点击后追加加载 4 条')
  popupMore(lazyTree).props.onClick()
  lazyTree = lazyPopup.render()
  assert.equal(articleCount(lazyTree), 10, '加载完所有公告')
  assert.equal(popupMore(lazyTree), undefined, '全部加载后不再显示继续加载按钮')

  const settingsLazy = mountClientView({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings' },
      UpdatesCard: { annState: { ok: true, current: '1.2.10', items: manyItems }, annOpen: true },
    },
  })
  let settingsLazyTree = settingsLazy.tree
  const settingsAnnCount = (tree) => find(tree, (node) => node.props?.className === 'fm-announce-item').length
  const settingsMore = (tree) => find(tree, (node) => node.props?.className === 'fm-announce-more')[0]
  assert.equal(settingsAnnCount(settingsLazyTree), 1, '设置页公告默认只展开最新 1 条')
  assert.ok(textOf(settingsMore(settingsLazyTree)).includes('settings.announcementsMore'))
  settingsMore(settingsLazyTree).props.onClick()
  settingsLazyTree = settingsLazy.render()
  assert.equal(settingsAnnCount(settingsLazyTree), 2, '设置页点击后每次追加 1 条')
  for (let expected = 3; expected <= 10; expected += 1) {
    settingsMore(settingsLazyTree).props.onClick()
    settingsLazyTree = settingsLazy.render()
    if (expected < 10) assert.equal(settingsAnnCount(settingsLazyTree), expected, '逐条追加公告')
  }
  assert.equal(settingsAnnCount(settingsLazyTree), 10, '设置页分页加载到全部公告')
  assert.ok(textOf(settingsMore(settingsLazyTree)).includes('settings.announcementsLess'), '全部加载后按钮变为收起公告')
  settingsMore(settingsLazyTree).props.onClick()
  settingsLazyTree = settingsLazy.render()
  assert.equal(settingsAnnCount(settingsLazyTree), 1, '收起后回到最新 1 条')

  // 待整理清单已移除；项目列表可折叠并保留收起状态
  const collapsedProjectsTree = renderMain({ hub: { catalog: attentionCatalog, viewPrefs: { query: '', filter: 'all', sort: 'default', projectsOpen: false } } })
  assert.equal(find(collapsedProjectsTree, (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('fm-card fm-queue')).length, 0, '不再渲染待整理清单卡片')
  const projectCard = find(collapsedProjectsTree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-projects-card'))
  assert.equal(projectCard.length, 1, '项目列表卡片存在')
  assert.equal(projectCard[0].props['data-collapsed'], 'true', '项目列表可折叠')
  const projectCollapse = find(projectCard[0], (node) => node.props?.className === 'fm-queue-collapse fm-projects-collapse')
  assert.equal(projectCollapse.length, 1, '项目列表复用待整理清单的高度过渡容器')
  assert.equal(projectCollapse[0].props['data-open'], 'false')
  assert.equal(projectCollapse[0].props['aria-hidden'], 'true')
  assert.equal(find(projectCard[0], (node) => node.props?.className === 'fm-projects-body').length, 0)
  assert.ok(source.includes('.fm-queue-collapse{display:grid;grid-template-rows:minmax(0,1fr)') && source.includes('grid-template-rows .34s'), '项目列表收起与展开复用高度过渡动画')
  const expandedProjectsTree = renderMain({ hub: { catalog: attentionCatalog, viewPrefs: { query: '', filter: 'all', sort: 'default', projectsOpen: true } } })
  const expandedCollapse = find(expandedProjectsTree, (node) => node.props?.className === 'fm-queue-collapse fm-projects-collapse')
  assert.equal(expandedCollapse[0].props['data-open'], 'true', '显式展开项目列表')
  const defaultProjectsCollapse = find(renderMain({ hub: { catalog: attentionCatalog } }), (node) => node.props?.className === 'fm-queue-collapse fm-projects-collapse')
  assert.equal(defaultProjectsCollapse[0].props['data-open'], 'true', '项目列表默认展开')
  assert.ok(source.includes('HUB_VIEW_KEY') && source.includes('writeHubViewPrefs'), '总控折叠与提醒偏好持久化到 localStorage')
  assert.ok(source.includes('is-flashing') && source.includes('hub.last-project'), '点击已打开项目时闪烁项目块并记录上次打开项目')
  assert.ok(source.includes("'data-fm-scroll': scrollMode") && source.includes('shouldHandPanelScrollToHost') && source.includes("useState('self')"), '项目记忆按宿主结构自适应选择宿主滚动或根节点自己滚动')
  assert.ok(/\.fm-root\[data-fm-scroll="host"\]\{[^}]*overflow:visible/.test(source), '有宿主滚动容器时根节点不再建立嵌套滚动容器，滚轮交由宿主滚动区域处理')
  assert.ok(!/\.fm-root\[data-fm-scroll="host"\]\{[^}]*overscroll-behavior:contain/.test(source), '根节点不设置 overscroll-behavior:contain，避免吞掉滚轮事件')
  assert.ok(/\.fm-root\[data-fm-scroll="self"\]\{[^}]*overflow-y:auto/.test(source), '从总览或全局设置进入项目且宿主不可滚动时，根节点自己负责纵向滚动')
  assert.ok(source.includes('prefetchWorkspaceOverview') && source.includes('peekWorkspaceOverview') && source.includes('rememberWorkspaceOverview'), '总控悬停预取概览并缓存，点击项目可直接显示')
  assert.ok(JSON.stringify(expandedProjectsTree).includes('onMouseEnter') || source.includes('prefetchWorkspaceOverview(path)'), '项目入口悬停/聚焦时预取概览')

  // 公告栏默认收起，只折叠公告内容，版本更新区与检测更新按钮始终保留
  const annState = { ok: true, current: '1.2.3', items: [{ id: '1.2.3', version: '1.2.3', date: '2026-12-20', title: { zh: '标题' }, body: { zh: '正文' } }] }
  const settingsDefaultTree = renderMain({ hub: { catalog, hubView: 'settings' }, updates: { annState } })
  const defaultAnnList = find(settingsDefaultTree, (node) => node.props?.id === 'fm-announce-list')
  assert.equal(defaultAnnList.length, 1, '公告默认收起时仍保留折叠容器以播放展开动画')
  assert.equal(defaultAnnList[0].props['data-open'], 'false', '公告默认收起')
  assert.equal(defaultAnnList[0].props['aria-hidden'], 'true')
  assert.equal(find(settingsDefaultTree, (node) => node.props?.className === 'fm-announce-toggle')[0].props['aria-expanded'], 'false')
  const defaultSettingsJson = JSON.stringify(settingsDefaultTree)
  assert.ok(defaultSettingsJson.includes('settings.announcementsShow'), '默认显示展开公告按钮')
  assert.ok(defaultSettingsJson.includes('settings.versionUpdate') && defaultSettingsJson.includes('settings.checkUpdate'), '收起公告不隐藏版本更新与检测更新按钮')
  assert.ok(source.includes('.fm-announce-collapse{display:grid;grid-template-rows:minmax(0,1fr)') && source.includes('grid-template-rows .34s'), '收起与展开都有公告高度过渡动画')

  const settingsExpandedTree = renderMain({ hub: { catalog, hubView: 'settings' }, updates: { annState, annOpen: true } })
  const expandedAnnList = find(settingsExpandedTree, (node) => node.props?.id === 'fm-announce-list')
  assert.equal(expandedAnnList[0].props['data-open'], 'true', '点击展开后显示全部公告')
  assert.ok(JSON.stringify(settingsExpandedTree).includes('settings.announcementsHide'))
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className === 'fm-announce-list').length, 1, '展开时公告列表可滚动')

  // 全局设置使用单页分区与锚点导航，仅小元定制内部保留标签栏
  const settingsMain = find(settingsExpandedTree, (node) => node.props?.className === 'fm-settings-col fm-settings-col-main')
  const settingsSide = find(settingsExpandedTree, (node) => node.props?.className === 'fm-settings-col fm-settings-col-side')
  assert.equal(settingsMain.length, 0, '全局设置不用左右双栏承载外观与语言')
  assert.equal(settingsSide.length, 0, '全局设置不用左右双栏承载外观与语言')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className === 'fm-set-tab').length, 0, '全局设置不再使用顶级标签页')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className === 'fm-set-panel').length, 0, '全局设置不再使用顶层面板')
  const globalNav = find(settingsExpandedTree, (node) => node.props?.className === 'fm-set-nav')
  assert.equal(globalNav.length, 1, '全局设置保留单页锚点导航')
  assert.deepEqual(globalNav[0].children.map((link) => link.props['data-target']), ['fm-set-appearance', 'fm-set-bot', 'fm-set-language', 'fm-set-plugin', 'fm-set-config', 'fm-set-retrieval', 'fm-set-habits', 'fm-set-tidy'])
  assert.equal(globalNav[0].children[0].props['data-active'], 'true', '默认高亮外观与动效分区，主题入口位于最前')
  assert.ok(globalNav[0].children.every((link) => typeof link.props.onClick === 'function'), '分区导航可点击滚动定位')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-appearance').length, 1, '外观与动效独立成卡片')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-language').length, 1, '界面语言与外观同页')
  const pluginCard = find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-plugin')
  const retrievalCard = find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-retrieval')
  assert.equal(pluginCard.length, 1, '插件基础设置占整块')
  assert.equal(retrievalCard.length, 1, 'RAG 检索增强独立成整块卡片')
  assert.ok(textOf(pluginCard[0]).includes('settings.plugin'), '基础设置保留标题')
  assert.equal(textOf(pluginCard[0]).includes('settings.retrieval'), false, '基础设置不混入检索增强')
  assert.ok(textOf(retrievalCard[0]).includes('settings.embeddingTitle') && textOf(retrievalCard[0]).includes('settings.rerankTitle'), '检索增强通过分段切换语义召回与重排')
  assert.equal(find(retrievalCard[0], (node) => node.props?.className === 'fm-retrieval-tabs').length, 1, '检索增强提供语义召回/重排分段切换，避免两列高度差留白')
  assert.equal(find(retrievalCard[0], (node) => node.props?.className === 'fm-retrieval-group').length, 1, '检索增强默认只渲染当前分段，整行铺满不留下空缺')
  assert.ok(source.includes("className: 'fm-retrieval-groups', 'data-tab': retrievalTab") && source.includes('setRetrievalTab'), 'RAG 分段切换按标签渲染单组配置')
  const embeddedHabits = find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-habits')
  assert.equal(embeddedHabits.length, 1, '全局用户习惯独立成整块卡片，不再挤在插件设置内部')
  assert.ok(textOf(embeddedHabits[0]).includes('settings.habits'), '整块卡片保留全局用户习惯标题')
  assert.ok(textOf(embeddedHabits[0]).includes('settings.autoHabits'), '全局用户习惯保留跨项目开关')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-project').length, 0, '全局设置不再重复放项目记忆卡片，项目入口统一在元记忆总览')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className?.includes('fm-global-projects')).length, 0, '不再渲染重复的全局项目记忆清单')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-tidy').length, 1, '记忆维护卡片位于全局单页中')
  assert.ok(find(settingsExpandedTree, (node) => node.props?.id === 'fm-set-bot')[0].props.className.includes('fm-bot-studio-card'), '小元定制独占整栏')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className === 'fm-announce-list').length, 1, '公告与版本更新位于全局单页顶部')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className?.includes('fm-star-card')).length, 1, 'Star 卡片保留在全局设置底部')
  assert.equal(find(settingsExpandedTree, (node) => node.props?.className === 'fm-support').length, 1, '赞赏入口保留在全局设置底部')
  const settingsChildren = find(settingsExpandedTree, (node) => node.props?.className === 'fm-settings')[0].children.filter((child) => child && typeof child === 'object')
  assert.ok(settingsChildren[settingsChildren.length - 2].props?.className?.includes('fm-star-card') && settingsChildren[settingsChildren.length - 1].props?.className === 'fm-support', 'Star 与赞赏支持固定在设置页最底部')

  // 分区导航切换：点击后高亮更新，单页内容始终全部保留
  const settingsView = mountClientView({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    overrides: {
      HubPanel: { catalog, loading: false, hubView: 'settings' },
      UpdatesCard: { annState, annOpen: true },
    },
  })
  const firstNavLinks = find(settingsView.tree, (node) => node.props?.className === 'fm-set-nav-link')
  firstNavLinks.find((link) => link.props['data-target'] === 'fm-set-appearance').props.onClick()
  const switchedTree = settingsView.render()
  assert.equal(find(switchedTree, (node) => node.props?.className === 'fm-set-nav-link' && node.props['data-target'] === 'fm-set-appearance')[0].props['data-active'], 'true', '点击分区导航后高亮目标分区')
  assert.equal(find(switchedTree, (node) => node.props?.id === 'fm-set-bot').length, 1, '切换分区不会隐藏小元定制卡片')
  assert.equal(find(switchedTree, (node) => node.props?.id === 'fm-set-retrieval').length, 1, '切换分区不会隐藏检索增强卡片')
  assert.ok(source.includes('const scrollToSettingsSection') && source.includes('scrollIntoView') && source.includes('fm-set-flash'), '保留分区平滑滚动与高亮闪烁')
  assert.equal(source.includes('const globalTabs = ['), false, '不再使用顶级设置分页配置')
  assert.equal(find(settingsView.tree, (node) => node.props?.className === 'fm-set-tabs').length, 0, '设置页不渲染顶级分页标签栏')
  assert.ok(source.includes('.fm-bot-tabs{') && !source.includes('.fm-set-tabs{'), '仅小元定制内部保留分页标签样式')

  // 项目卡片与标签页指示条果冻反馈
  assert.ok(source.includes('.fm-projects-grid>.fm-project:active{transform:translateY(1px) scaleX(1.022) scaleY(.965)'), '项目卡片按下带果冻压扁反馈')
  assert.ok(source.includes('.fm-tab-ind{') && source.includes('transition:transform .32s cubic-bezier(.22,.86,.28,1.04),width .22s ease'), '标签页指示条恢复明显的弹性滑动过渡')

  // 布局、状态联动与设置交互不能回归
  assert.ok(source.includes('function BalancedSettingsMasonry'), '项目设置按实测卡片高度贪心平衡双栏，不再留大块空白')
  assert.ok(source.includes("window.addEventListener('scroll', onScroll, true)"), '全局设置滚动时按实际滚动容器联动高亮分区导航')
  assert.ok(source.includes("const ragEnabled = typeof status.ragEnabled === 'boolean'") && source.includes('saveSettings({ ragEnabled: false })'), '检索增强总开关独立持久化，关闭语义来源不连带总开关')
  assert.ok(source.includes("(statusDisplay === 'status' || statusDisplay === 'both') ? headerBotColor : undefined") && source.includes("'--fm-face-color': globalBotColor"), '状态联动/并排预览与头部按钮共用所选小元颜色')
  assert.ok(source.includes('min-width:106px;gap:7px;padding:0 10px 0 11px') && source.includes('width:60px;min-width:60px;height:24px'), '状态联动预览胶囊与文字/动态小元模式保持等宽')
  assert.ok(source.includes("selectConversationView(PANEL)"), '右上角打开项目记忆面板直接切到当前会话的元记忆视图')
})

test('记忆历史与用户习惯：历史标签页、差异回滚入口、习惯管理与稳定预览动效', () => {
  const overview = {
    ok: true, revision: 'rev-current', workspace: 'E:/demo/project', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { enabled: false, exists: false, chars: 0 },
  }
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const renderPage = (overrides, props = {}) => mountClientView({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    props,
    overrides,
  }).tree

  // 历史标签页：固定五个标签，历史面板展示快照列表、差异与二次确认回滚入口
  const snapshotId = '20261220-100000-aaaa'
  const historyTree = renderPage({
    Panel: { tab: 'history', overview, loading: false },
    HistoryPanel: {
      entries: [{ id: snapshotId, time: 1766196000000, reason: 'write', detail: '自动整理', revision: 'rev-old', entries: 3, chars: 120 }],
      loading: false,
      error: '',
      selectedId: snapshotId,
      detail: {
        snapshot: { time: 1766196000000, reason: 'write', detail: '自动整理' },
        diff: {
          summary: { added: 0, changed: 1, removed: 1, unchanged: 2 },
          entries: [{ title: '接手区', status: 'changed', lines: [{ type: 'del', text: '旧行' }, { type: 'add', text: '新行' }, { type: 'same', text: '相同行' }] }],
        },
      },
      detailLoading: false,
      detailError: '',
      confirmId: snapshotId,
      busy: false,
      note: '',
      refreshTick: 0,
      retention: null,
      retentionBusy: false,
      clearConfirm: false,
      clearing: false,
    },
  }, { sessionId: 'sess-1' })
  const historyJson = JSON.stringify(historyTree)
  assert.ok(historyJson.includes('history.hideDiff'), '已展开的历史行显示收起差异入口')
  assert.ok(historyJson.includes('history.retention') && historyJson.includes('history.clear'), '历史面板提供自动清理与清空历史入口')
  assert.ok(historyJson.includes('"aria-expanded":"true"'), '展开的历史行标记 aria-expanded')
  assert.ok(source.includes('if (selectedRef.current === safeId) closeDetail()'), '再次点击查看差异会收起而不是重新请求')
  assert.ok(historyJson.includes('history.restore'), '历史面板提供回滚入口')
  assert.ok(historyJson.includes('history.confirmRestore') && historyJson.includes('history.restoreWarning'), '回滚需要二次确认')
  assert.ok(historyJson.includes('fm-hist-line-del') && historyJson.includes('fm-hist-line-add'), '差异逐行渲染删除与新增')
  assert.equal(find(historyTree, (node) => node.props?.className?.includes('fm-tab')).length >= 5, true, '五个标签包含历史标签')
  assert.ok(source.includes("const TAB_IDS = ['overview', 'tree', 'history', 'learning', 'settings']") && source.includes('dir.viewGraph') && source.includes('fm-subtabs'), '关系图并入目录二级标签，顶层保留五个标签')
  assert.ok(source.includes('--fm-tab-width') && source.includes('--fm-seg-index') && source.includes('--fm-seg-count'), '标签指示条与分段滑块使用可复用内联变量')
  assert.ok(source.includes('.fm-status-copy-stack') && source.includes('.fm-status-preview-sub.is-on'), '外观预览说明交叉淡入避免高度跳动')
  assert.ok(source.includes('.fm-face-host .bwface') && !source.includes('.fm-bot-body-shape') && !source.includes('.fm-bot-liquid-wrap'), '旧自研小脸样式已清理，只保留内置小脸宿主样式')
  assert.ok(source.includes('const changed = bodyText !== savedText'), '习惯编辑器基于安全文本判断修改状态')

  // 概览：分类之间加入流式轨迹，底部留白有轻量流线，标签与目录分工明确
  const flowOverview = {
    ...overview,
    tree: {
      exists: true, unreadable: false, entries: 4, chars: 200, totalLines: 8, updatedAt: 1766196000000,
      sections: [
        { title: '决定：使用 SQLite', body: '选型原因', time: 1766196000000 },
        { title: '接手：继续导出模块', body: '下一步', time: 1766196000000 },
        { title: '目标：支持筛选', body: '验收标准', time: 1766196000000 },
        { title: '偏好：先给结论', body: '表达方式', time: 1766196000000 },
      ],
    },
  }
  const flowTree = renderPage({ Panel: { tab: 'overview', overview: flowOverview, loading: false } }, { sessionId: 'sess-1' })
  const flowJson = JSON.stringify(flowTree)
  assert.ok(flowJson.includes('fm-flow-card') && flowJson.includes('fm-cat-flow'), '概览在分类卡片内融合记忆流区域')
  assert.ok(flowJson.includes('fm-cat-node') && !flowJson.includes('fm-cat-lines'), '记忆流节点直接携带连接线，不再叠加独立 SVG 覆盖层')
  assert.ok(source.includes('.fm-cat-node::after') && source.includes('.fm-neural-node::after'), '分类与神经流连接线跟随节点自身布局绘制')
  assert.equal(flowJson.includes('fm-overview-stream'), false, '概览不再保留重复的独立记忆流层')
  assert.ok(source.includes('@keyframes fm-stream-dash') && source.includes('fm-cat-burst'), '流线与写入脉冲由样式表驱动动画')

  // 概览：新鲜度可点击查看具体条目，并与本地注入预览 / 接手区原文做出区分
  const day = 86400000
  const now = Date.now()
  const decayOverview = {
    ...overview, review: { issues: [] }, issues: [],
    projectSettings: { enabled: true, decayEnabled: true, tidyReminderDays: 10 },
    tree: {
      exists: true, unreadable: false, entries: 3, chars: 120, totalLines: 6, updatedAt: now,
      sections: [
        { title: '新鲜条目', lines: 2, chars: 40, updatedAt: now },
        { title: '变淡条目', lines: 2, chars: 40, updatedAt: now - 20 * day },
        { title: '沉睡条目', lines: 2, chars: 40, updatedAt: now - 60 * day },
      ],
    },
  }
  const decayTree = renderPage({
    Panel: { tab: 'overview', overview: decayOverview, loading: false },
    DecayBar: { open: 'fresh' },
  }, { sessionId: 'sess-1' })
  const decayChips = find(decayTree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-decay-chip'))
  assert.equal(decayChips.length, 3, '新鲜度三档都渲染为可点击按钮')
  assert.ok(decayChips.every((chip) => chip.type === 'button' && typeof chip.props.onClick === 'function'), '新鲜度分段可点击查看明细')
  assert.equal(decayChips[0].props['aria-expanded'], 'true', '展开的新鲜分段标记展开态')
  assert.equal(decayChips[1].props['aria-expanded'], 'false')
  const decayDetail = find(decayTree, (node) => node.props?.className === 'fm-decay-detail')
  assert.equal(decayDetail.length, 1, '展开后显示对应分段的具体条目')
  const decayDetailText = JSON.stringify(decayDetail[0])
  assert.ok(decayDetailText.includes('新鲜条目') && decayDetailText.includes('overview.itemToday'), '新鲜明细列出条目名与今天更新')
  assert.equal(decayDetailText.includes('变淡条目') && decayDetailText.includes('沉睡条目'), false, '只展开所选分段，不混入其他分段')
  assert.ok(zh['overview.injectPreviewHint'].includes('实际注入') && zh['overview.injectPreviewHint'].includes('完整接手区原文'), '本地注入预览说明与接手区原文区分')
  assert.ok(zh['overview.injectMaintenanceDue'].includes('{score}') && zh['overview.injectMaintenanceDue'].includes('{reasons}'), '注入预览展示维护债务原因')
  assert.ok(en['overview.injectMaintenanceWaiting'].includes('{writes}') && en['overview.injectMaintenanceLimitOnly'].includes('{limit}'), '英文维护诊断词条同步')
  assert.ok(zh['overview.decayHint'].includes('不会改动记忆或影响本地注入') && zh['overview.decayHint'].includes('点击分段'), '新鲜度说明明确只读提醒并提示可点击')
  assert.ok(zh['handoff.injectNote'].includes('原始接手区全文') && zh['handoff.injectNote'].includes('本地注入预览'), '接手区标签页注明原文全文与注入预览的区别')

  // 全局设置：习惯与进化区展示跨项目用户习惯管理入口与受控编辑框
  const hubTree = renderPage({
    HubPanel: {
      catalog: { ok: true, projects: [], status: overview.status, habits: { enabled: true, exists: true, chars: 8 } },
      loading: false,
      hubView: 'settings',
    },
    HabitsManager: {
      open: true,
      loading: false,
      loaded: true,
      body: '- 偏好中文',
      savedBody: '- 偏好中文',
      revision: 'hab-rev-1',
      busy: false,
      error: '',
      note: '',
      confirmClear: false,
    },
  })
  const manager = find(hubTree, (node) => node.props?.className?.includes('fm-habits-manager'))
  assert.equal(manager.length >= 1, true, '全局设置包含用户习惯管理面板')
  assert.equal(manager[0].props['data-scope'], 'global', '全局设置只挂载 scope=global 的习惯管理面板')
  assert.equal(JSON.stringify(hubTree).includes('settings.autoEvolve'), false, '全局设置不再重复提供自进化与瘦身开关，改由项目设置管理')
  const textarea = find(hubTree, (node) => node.props?.className === 'fm-input fm-textarea fm-habits-textarea')
  assert.equal(textarea.length, 1, '展开习惯管理时渲染受控编辑框')
  assert.equal(textarea[0].props.value, '- 偏好中文')
  assert.ok(JSON.stringify(hubTree).includes('habits.counter'), '编辑框底部展示字符计数')
  assert.ok(source.includes('HabitsManager') && source.includes('/habits') && source.includes('/history-restore'), '前端接入历史与习惯接口')
})

test('项目级习惯与自进化面板：项目设置页读写项目开关，项目习惯管理器与全局管理器分开', () => {
  const overview = {
    ok: true, revision: 'rev-project-habits', workspace: 'E:/demo/project', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', tree: { exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 1, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { enabled: false, exists: false, chars: 0 },
    projectSettings: {
      version: 1, enabled: true, scene: 'design', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '',
      captureMode: 'standard', memoryStyle: 'caveman', autoHabits: true, autoEvolve: true, memoryLimitChars: 8000, exists: true,
    },
    projectHabits: { enabled: true, exists: true, chars: 12 },
  }
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const { tree } = mountClientView({
    props: { sessionId: 'sess-1' },
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    overrides: {
      Panel: { tab: 'settings', overview, loading: false },
      SettingsView: { customDraft: '', extraDraft: '', tidyCopied: '' },
      HabitsManager: {
        open: true,
        loading: false,
        loaded: true,
        body: '- 本项目偏好',
        savedBody: '- 本项目偏好',
        revision: 'hab-rev-project',
        busy: false,
        error: '',
        note: '',
        confirmClear: false,
      },
    },
  })

  const projectCard = find(tree, (node) => node.props?.className?.includes('fm-project-habits'))
  assert.equal(projectCard.length, 1, '项目设置页新增独立的习惯与记忆更新卡片')
  const projectText = JSON.stringify(projectCard[0])
  assert.ok(projectText.includes('settings.projectHabits'))
  assert.ok(projectText.includes('settings.projectAutoHabits'), '项目习惯开关保留在习惯卡片')
  assert.ok(projectText.includes('settings.projectEvolveMovedHint'), '项目自进化开关已迁到记忆维护卡片并保留提示')
  const projectTidyText = JSON.stringify(find(tree, (node) => node.props?.id === 'fm-set-tidy'))
  assert.ok(projectTidyText.includes('settings.tidySwitchProject') && projectTidyText.includes('settings.tidySwitchHintProject'), '项目设置里的记忆维护卡片提供本项目开关')
  assert.ok(projectText.includes('settings.projectMemoryLimit') && projectText.includes('settings.projectMemoryLimitHint'))
  assert.ok(projectText.includes('settings.habitsStoreOn'), '项目习惯徽标读取项目习惯字数')
  const settingsText = JSON.stringify(tree)
  assert.ok(settingsText.includes('settings.workspaceTrust') && settingsText.includes('settings.workspaceTrustHint'), '项目设置提供工作区信任开关与说明')
  assert.ok(settingsText.includes('settings.memoryStyle') && settingsText.includes('settings.memoryStyleMinimal') && settingsText.includes('settings.memoryStyleBrief') && settingsText.includes('settings.memoryStyleCaveman') && settingsText.includes('settings.memoryStyleDetailed'), '项目设置页展示五种记忆写法选项')
  assert.equal(settingsText.includes('settings.memoryStyleStructured'), false, '项目设置页不再展示旧结构化写法')
  assert.ok(settingsText.includes('fm-style-example-text') && settingsText.includes('settings.memoryStyleExampleCaveman'), '项目设置页显示当前记忆写法的写入示例')
  const managers = find(tree, (node) => node.props?.className?.includes('fm-habits-manager'))
  const projectManager = managers.find((node) => node.props?.['data-scope'] === 'project')
  assert.ok(projectManager, '项目设置页挂载 scope=project 的习惯管理面板')
  assert.equal(managers.some((node) => node.props?.['data-scope'] === 'global'), false, '项目设置页不混入全局习惯管理器')
  assert.ok(JSON.stringify(projectManager).includes('habits.projectManager'))
  assert.ok(JSON.stringify(projectManager).includes('habits.projectPlaceholder'))
  assert.ok(source.includes("scope: 'project'") && source.includes("scope: 'global'"), '前端按 scope 区分项目与全局习惯管理器')
  const projectNav = find(tree, (node) => node.props?.className === 'fm-set-nav')
  assert.equal(projectNav.length, 1, '项目设置保留单页锚点导航')
  assert.deepEqual(projectNav[0].children.map((link) => link.props['data-target']), ['fm-set-project', 'fm-set-project-habits', 'fm-set-language', 'fm-set-project-appearance', 'fm-set-tidy', 'fm-set-plugin', 'fm-set-retrieval'])
  assert.equal(find(tree, (node) => node.props?.className === 'fm-set-tab').length, 0, '项目设置不再使用顶级标签页')
  assert.equal(find(tree, (node) => node.props?.id === 'fm-set-project').length, 1, '项目记忆卡片位于单页主栏')
  assert.equal(find(tree, (node) => node.props?.id === 'fm-set-project-habits').length, 1, '项目级用户习惯卡片位于单页主栏')
  assert.equal(find(tree, (node) => node.props?.id === 'fm-set-tidy').length, 1, '记忆维护卡片位于项目单页')
  assert.equal(find(tree, (node) => node.props?.id === 'fm-set-retrieval').length, 1, '检索增强卡片位于项目单页')
  assert.equal(find(tree, (node) => node.props?.id === 'fm-set-plugin').length, 1, '插件基础设置位于项目单页')
  assert.equal(find(tree, (node) => node.props?.className === 'fm-settings-masonry').length, 1, '项目设置主区按卡片高度平衡双栏，底部不预留空面板')
  assert.equal(find(tree, (node) => node.props?.className?.includes('fm-star-card')).length, 1, '项目设置底部也提供求 Star 卡片')
  assert.equal(find(tree, (node) => node.props?.className === 'fm-support').length, 1, '项目设置底部保留赞赏支持')
  assert.ok(source.includes('scrollToSettingsSection') && source.includes('function BalancedSettingsMasonry'), '项目设置使用锚点滚动定位与双栏布局')
  assert.equal(source.includes('const projectTabs = ['), false, '项目设置不再使用顶部分页配置数组')
})

test('DeepSeek 输入框桥接：提示词优先填入并聚焦当前输入框，已有草稿追加，缺失时回退剪贴板', async () => {
  const makeHarness = () => {
    const writes = []
    const clipboard = []
    const focusCalls = []
    const scrollCalls = []
    const editor = {
      focus(options) { focusCalls.push(options ?? null) },
      scrollIntoView(options) { scrollCalls.push(options ?? null) },
    }
    const documentStub = {
      createElement: () => ({ dataset: {}, textContent: '', remove() {}, setAttribute() {}, select() {}, style: {} }),
      head: { appendChild() {} },
      body: { appendChild() {}, removeChild() {} },
      addEventListener() {},
      removeEventListener() {},
      querySelector: (selector) => selector.includes('data-composer-input') ? editor : null,
      querySelectorAll: (selector) => selector === '[data-composer-input]' ? [editor] : [],
    }
    let pendingFrame = null
    const mod = loadClient({
      document: documentStub,
      navigator: { clipboard: { writeText: async (text) => { clipboard.push(text) } } },
      requestAnimationFrame: (fn) => { pendingFrame = fn; return 1 },
    })
    let hooks = createClientHooks()
    const react = {
      createElement: (type, props, ...children) => hooks.react.createElement(type, props, ...children),
      useState: (initial) => hooks.react.useState(initial),
      useEffect: () => {},
      useCallback: (fn) => fn,
      useRef: (initial) => hooks.react.useRef(initial),
    }
    const applyPlugin = () => {
      const plugin = mod.factory(() => react)
      const harness = makeCtx()
      const ctx = {
        ...harness.ctx,
        effect: (fn) => { const result = fn(); return typeof result === 'function' ? result : () => {} },
        slots: {
          inject: (_name, fn) => { const result = fn(); return typeof result === 'function' ? result : () => {} },
          register: (options, component) => { harness.registrations.push({ options, component }); return () => {} },
        },
      }
      plugin.apply(ctx)
      return harness.registrations
    }
    const find = (node, predicate, out = []) => {
      if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
      if (node === null || typeof node !== 'object') return out
      if (predicate(node)) out.push(node)
      if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
      return out
    }
    const renderVia = (registrations, overrides, props = {}) => {
      hooks = createClientHooks(overrides)
      const main = registrations.find((entry) => entry.options.name === 'main').component
      return main({ t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key), ...props })
    }
    const renderSettings = (registrations) => renderVia(registrations, {
      HubPanel: {
        catalog: { ok: true, projects: [], status: { inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }, habits: { enabled: false, exists: false, chars: 0 } },
        loading: false,
        hubView: 'settings',
      },
    })
    const renderPanel = (registrations, overrides) => renderVia(registrations, overrides, { sessionId: 'sess-1' })
    return { writes, clipboard, focusCalls, scrollCalls, editor, applyPlugin, find, renderSettings, renderPanel, flushFrame: () => { if (pendingFrame) { const fn = pendingFrame; pendingFrame = null; fn() } } }
  }

  // 场景一：空草稿直接填入并聚焦
  const first = makeHarness()
  const regs1 = first.applyPlugin()
  const bridge1 = regs1.find((entry) => entry.options.name === 'conversation.input.left').component
  bridge1({
    sessionId: 'sess-9',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => first.writes.push(text) },
  })
  const tidyButtons1 = first.find(first.renderSettings(regs1), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-tidy-btn'))
  assert.equal(tidyButtons1.length, 6, '记忆维护卡片包含 1 个智能维护主按钮和 5 个手动专项按钮')
  await tidyButtons1[0].props.onClick()
  assert.equal(first.writes.length, 1, '提示词应通过官方 inputActions.setDraft 写入输入框')
  assert.ok(first.writes[0].includes('tidy.genericPrompt'), '智能维护入口填入完整维护提示词')
  assert.equal(first.clipboard.length, 1, '填入同时保留剪贴板副本作为兜底')
  assert.equal(first.focusCalls.length >= 1, true, '写入后聚焦输入框')
  assert.equal(first.scrollCalls.length >= 1, true, '写入后把输入框滚动到视口内')
  first.flushFrame()
  assert.equal(first.focusCalls.length >= 2, true, '下一帧再次聚焦，等待编辑器完成重渲染')
  await tidyButtons1[2].props.onClick()
  assert.ok(first.writes[1].includes('tidy.promptDistill'), '手动指定动作里的蒸馏模板可独立填入')

  // 场景二：已有草稿追加，不覆盖用户正在写的内容
  const second = makeHarness()
  const regs2 = second.applyPlugin()
  const bridge2 = regs2.find((entry) => entry.options.name === 'conversation.input.left').component
  bridge2({
    sessionId: 'sess-9',
    useInput: (selector) => selector({ draft: '先帮我看看这个报错' }),
    inputActions: { setDraft: (text) => second.writes.push(text) },
  })
  const tidyButtons2 = second.find(second.renderSettings(regs2), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-tidy-btn'))
  await tidyButtons2[0].props.onClick()
  assert.equal(second.writes.length, 1)
  assert.ok(second.writes[0].startsWith('先帮我看看这个报错\n\n'), '已有草稿应保留在前，新提示词追加在后')
  assert.ok(second.writes[0].includes('tidy.genericPrompt'))

  // 场景三：没有挂载输入框桥接时回退为复制到剪贴板
  const third = makeHarness()
  const regs3 = third.applyPlugin()
  const tidyButtons3 = third.find(third.renderSettings(regs3), (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-tidy-btn'))
  await tidyButtons3[0].props.onClick()
  assert.equal(third.writes.length, 0)
  assert.equal(third.clipboard.length, 1, '输入框不可用时仍复制到剪贴板')
  assert.ok(source.includes("conversation.input.left"), '通过官方 conversation.input.left 槽位捕获输入机')
  assert.ok(source.includes("deliverPrompt") && source.includes("promptResultKey"), '统一提示词投放与反馈文案')

  // 场景四：概览的「复制整理提示词」只复制，不再写入输入框，避免宿主输入框已销毁/切换时白屏
  const fourth = makeHarness()
  const regs4 = fourth.applyPlugin()
  const bridge4 = regs4.find((entry) => entry.options.name === 'conversation.input.left').component
  bridge4({
    sessionId: 'sess-1',
    useInput: (selector) => selector({ draft: '' }),
    inputActions: { setDraft: (text) => fourth.writes.push(text) },
  })
  const healthOverview = {
    ok: true, revision: 'rev-1', workspace: 'E:/demo', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '- 下一步',
    review: { issues: [{ code: 'handoff_too_long', label: '接手区偏长' }] },
    projectSettings: { enabled: true, decayEnabled: true, tidyReminderDays: 10 },
    tree: { exists: true, unreadable: false, entries: 2, chars: 60, totalLines: 4, updatedAt: Date.now(), sections: [{ title: '接手区', lines: 2, chars: 20, updatedAt: Date.now() }] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
  }
  const healthTree = fourth.renderPanel(regs4, { Panel: { tab: 'overview', overview: healthOverview, loading: false } })
  const healthBox = fourth.find(healthTree, (node) => node.props?.className === 'fm-health-actions')
  assert.equal(healthBox.length, 1, '存在待整理项时概览展示复制整理提示词按钮')
  const healthButton = fourth.find(healthBox[0], (node) => node.type === 'button')
  assert.equal(healthButton.length, 1)
  await healthButton[0].props.onClick()
  assert.equal(fourth.clipboard.length, 1, '复制整理提示词仍写入剪贴板')
  assert.equal(fourth.writes.length, 0, '复制整理提示词不再调用宿主 inputActions.setDraft，避免触发空白页')
  assert.ok(source.includes('hostComposerLookup(bridge.sessionId)') && source.includes('!isNodeVisible(editor)'), '输入框不可见时不写入宿主编辑器')
})

test('界面反馈修复：刷新至少展示一次转圈反馈，文字切换与开关对齐稳定', () => {
  assert.ok(source.includes('const MIN_REFRESH_FEEDBACK_MS = 480'), '手动刷新设置最小反馈时长')
  const minWaits = source.match(/MIN_REFRESH_FEEDBACK_MS - \(Date\.now\(\) - startedAt\)/g) ?? []
  assert.ok(minWaits.length >= 2, '项目面板与总控手动刷新都保证最短转圈可见时间')
  assert.ok(source.includes('.fm-spinning .fm-icon-btn{animation:fm-spin .72s linear infinite'), '刷新时按钮图标持续旋转')
  assert.ok(source.includes('.fm-btn.fm-refresh:disabled,.fm-btn.fm-refresh:disabled:hover,.fm-btn.fm-refresh:disabled:active{transform:none!important'), '刷新忙碌时禁用按钮回弹，避免文字抽动')
  assert.ok(source.includes('.fm-btn-stack>span{opacity:0;transform:translateY(5px)') && source.includes('.fm-btn-stack>span.on{opacity:1;transform:none}'), '刷新按钮文字以交叉淡入切换')
  assert.ok(source.includes('.fm-main.fm-anim{animation:fm-tab-panel-in .3s cubic-bezier(.2,.78,.25,1) both}') && source.includes('@keyframes fm-tab-panel-in{from{opacity:0;transform:translateY(10px) scale(.995)}'), '页面切换使用可见的淡入与轻微上移，不回到整页大幅缩放')
  assert.ok(source.includes('.fm-tab,.fm-tab.on{font-weight:600}') && source.includes('.fm-seg button,.fm-seg button.on{font-weight:600}'), '选中态保持字重一致，避免文字宽度跳动')
  assert.ok(source.includes('.fm-switch::after{box-sizing:border-box;border-radius:999px;top:50%;left:2px;margin-top:-8.5px}'), '开关白点按边框盒垂直居中')
  assert.ok(source.includes('.fm-seg{box-sizing:border-box;align-items:stretch}') && source.includes('.fm-seg-ind{box-sizing:border-box;top:3px;bottom:3px}'), '分段控件白色滑块与按钮等高对齐')
})

test('反馈修复：规则卡片单作用域默认收起、下拉左对齐、项目卡按钮避让与会话缓存', () => {
  assert.ok(source.includes('const [previewOpen, setPreviewOpen] = useState(false)'), '规则预览默认收起')
  assert.ok(source.includes('const [editing, setEditing] = useState(false)'), '规则编辑默认关闭')
  assert.ok(source.includes("scope: 'project', rules: overview.rules"), '项目概览规则卡片直接绑定项目级规则')
  assert.ok(source.includes('rules: catalog?.rules ?? {}') && /rules: catalog\?\.rules \?\? \{\},\s+scope: 'global'/.test(source), '全局总控规则卡片只绑定全局规则')
  assert.ok(source.includes('.fm-rule-reveal{display:grid;grid-template-rows:minmax(0,0fr);opacity:0'), '规则预览与编辑区使用高度过渡展开')
  assert.ok(source.includes('height:180px;min-height:180px;max-height:180px'), '规则预览与编辑区等高，切换不抖动')
  assert.ok(source.includes('.fm-select-menu{position:absolute;top:calc(100% + 6px);left:0;right:auto'), '下拉菜单从触发按钮左下方弹出')
  assert.ok(source.includes('transform-origin:top left'), '下拉菜单缩放原点与左侧对齐')
  assert.ok(source.includes('padding:12px 38px 11px 13px'), '项目卡为右上角移除按钮预留空间')
  assert.ok(source.includes('.fm-projects-grid>.fm-project-shell:hover>.fm-project'), '悬停移除按钮时卡片仍保持浮起效果')
  assert.ok(source.includes('const SESSION_OVERVIEW_CACHE = new Map()') && source.includes('peekSessionOverview(sessionId)'), '会话视图缓存最近概览')
  assert.ok(source.includes('load(hasCached, false, hasCached)'), '命中缓存时直接展示并静默后台刷新')
  assert.equal(source.includes("title: t('hub.neuralFlow')"), false, '总控不再保留神经流按钮')
  assert.equal(source.includes("toggleRow('neuralFlow'"), false, '全局设置不再保留神经流开关')
  assert.equal(zh['overview.decayTitle'], '记忆新鲜度')
  assert.equal(en['overview.decayTitle'], 'Memory freshness')
  assert.equal(zh['settings.tidyPrompt'], '记忆维护')
  assert.equal(en['settings.tidyPrompt'], 'Memory maintenance')
  assert.equal(zh['settings.rulesHide'], '收起内容')
})

test('全插件前端交互升级：注入预览、搜索高亮、项目设置导航与菜单键盘操作', () => {
  assert.ok(zh['overview.injectPercent'].includes('{percent}') && zh['overview.injectCopy'] && zh['overview.injectRefresh'], '注入预览补充预算占比、复制与刷新词条')
  assert.ok(en['overview.injectPercent'] && en['overview.injectCopy'] && en['overview.injectRefresh'], '英文注入预览词条齐全')
  assert.ok(zh['dir.expandAll'] && zh['dir.collapseAll'] && en['dir.expandAll'] && en['dir.collapseAll'], '目录提供展开全部与收起全部词条')
  assert.ok(source.includes("id: 'fm-dir-search'") && source.includes("id: 'fm-hub-search'"), '目录与总控搜索框提供可定位 id')
  assert.ok(source.includes("event?.key !== '/'") && source.includes("event?.key !== 'Escape'"), '目录与总控搜索支持 / 聚焦和 Esc 清除')
  assert.ok(source.includes('.fm-mark{') && source.includes('function highlightText'), '目录搜索命中词高亮')
  assert.ok(source.includes('.fm-inject-meter{') && source.includes('role: \'progressbar\''), '注入预览展示预算占用进度条')
  assert.ok(source.includes('.fm-dir-toggle-all{') && source.includes('toggleAllGroups'), '目录支持全部展开与收起')
  assert.ok(source.includes('.fm-hub-clear{') && source.includes("updateViewPrefs({ query: '', filter: 'all' })"), '总控筛选后可直接清除全部条件')
  assert.ok(source.includes("['ArrowDown', 'ArrowUp', 'Home', 'End']") && source.includes('items[nextIndex]?.focus'), '右上角菜单支持方向键移动焦点')
  assert.ok(source.includes("['fm-set-project', 'book', 'settings.projectSettings']") && source.includes("['fm-set-project-habits', 'flow', 'settings.projectHabits']") && source.includes("['fm-set-tidy', 'wrench', 'settings.tidyPrompt']"), '项目设置页用单页锚点导航组织项目记忆、项目习惯与维护等分区')

  const overview = {
    ok: true, revision: 'rev-1', workspace: 'E:/demo', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '- 下一步',
    review: { issues: [] }, issues: [],
    projectSettings: { enabled: true, decayEnabled: true, tidyReminderDays: 10, memoryStyle: 'standard' },
    tree: {
      exists: true, unreadable: false, entries: 2, chars: 80, totalLines: 4, updatedAt: Date.now(),
      sections: [
        { title: '登录流程', preview: '使用 OAuth 登录并保存令牌', lines: 2, chars: 30, updatedAt: Date.now() },
        { title: '部署脚本', preview: '构建后上传静态文件', lines: 2, chars: 30, updatedAt: Date.now() },
      ],
    },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    rules: {},
  }

  const outlineTree = mountClientView({
    slot: 'main',
    props: { sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'tree', overview, loading: false, dirQuery: '登录', collapsed: {}, catFilter: 'all' } },
  }).tree
  const outlineJson = JSON.stringify(outlineTree)
  assert.ok(outlineJson.includes('"className":"fm-mark"'), '目录搜索命中词渲染 mark 高亮')
  assert.ok(outlineJson.includes('fm-dir-toggle-all'), '目录卡片头展示全部展开/收起按钮')
  const filteredOverview = structuredClone(overview)
  filteredOverview.tree.sections[0].appliesTo = '生产环境'
  const filtered = mountClientView({
    slot: 'main', props: { sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'tree', overview: filteredOverview, loading: false, scopeFilter: '生产环境' } },
  }).tree
  const scopedOutline = JSON.stringify(filtered)
  assert.ok(scopedOutline.includes('登录流程'))
  assert.ok(scopedOutline.includes('生产环境'))
  assert.ok(!scopedOutline.includes('部署脚本'))

  const injectTree = mountClientView({
    slot: 'main',
    props: { sessionId: 'sess-1' },
    overrides: {
      Panel: { tab: 'overview', overview, loading: false },
      InjectionPreviewCard: { open: true, data: { text: '- 目标：登录', chars: 7, budget: 100, entries: 1, truncated: false } },
    },
  }).tree
  const injectJson = JSON.stringify(injectTree)
  assert.ok(injectJson.includes('fm-inject-meter-seg') && injectJson.includes('"role":"progressbar"'), '注入预览展示预算分段进度条')
  assert.ok(injectJson.includes('fm-inject-copy') && injectJson.includes('fm-inject-refresh'), '注入预览提供复制与刷新按钮')

  const settingsTree = mountClientView({
    slot: 'main',
    props: { workspace: 'E:/demo', sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'settings', overview, loading: false, prefs: null } },
  }).tree
  const settingsJson = JSON.stringify(settingsTree)
  assert.equal((settingsJson.match(/fm-set-nav-link/g) ?? []).length >= 7, true, '项目设置页渲染单页分区导航按钮')
  assert.equal((settingsJson.match(/fm-set-tab/g) ?? []).length, 0, '项目设置页不再渲染顶级分页标签')

  const hubTree = mountClientView({
    slot: 'main',
    props: {},
    overrides: {
      HubPanel: {
        catalog: {
          projects: [{ workspace: 'E:/demo/app', exists: true, state: 'ready', entries: 2, chars: 20, updatedAt: 1, projectSettings: { enabled: true, scene: 'general' } }],
          status: {}, hiddenCount: 0,
        },
        loading: false,
        viewPrefs: { query: 'demo', filter: 'all', sort: 'default' },
      },
    },
  }).tree
  assert.ok(JSON.stringify(hubTree).includes('fm-hub-clear'), '总控搜索激活时提供清除筛选按钮')
})

test('历史快照搜索与差异折叠、习惯编辑器快捷保存', () => {
  assert.ok(zh['history.searchPlaceholder'] && zh['history.noMatch'] && zh['history.onlyChanges'] && zh['history.showAllLines'], '历史搜索与差异折叠中文词条齐全')
  assert.ok(en['history.searchPlaceholder'] && en['history.noMatch'] && en['history.onlyChanges'] && en['history.showAllLines'], '历史搜索与差异折叠英文词条齐全')
  assert.ok(zh['habits.unsaved'] && zh['habits.discard'] && zh['habits.saveShortcut'], '习惯编辑器快捷保存中文词条齐全')
  assert.ok(en['habits.unsaved'] && en['habits.discard'] && en['habits.saveShortcut'], '习惯编辑器快捷保存英文词条齐全')
  assert.ok(source.includes("id: 'fm-hist-search'") && source.includes("event?.key !== '/'"), '历史快照搜索支持 / 聚焦与 Esc 清除')
  assert.ok(source.includes('sectionTitles') && source.includes('fm-hist-title-hit'), '历史快照搜索覆盖条目标题并展示命中标题')
  assert.ok(source.includes('onlyChanges') && source.includes('fm-hist-fold-bar') && source.includes('.fm-hist-fold-bar{'), '历史差异默认折叠未变化行并可切换显示全部行')
  assert.ok(source.includes('onEditorKeyDown') && source.includes("(key !== 'enter' && key !== 's')") && source.includes('habits.saveShortcut'), '习惯编辑器支持 Ctrl / Cmd + Enter 或 S 保存并显示提示')
  assert.ok(source.includes('habits.discard') && source.includes('const discard = () =>') && source.includes('setBody(savedText)'), '习惯编辑器提供撤销未保存修改')

  const overview = {
    ok: true, revision: 'rev-current', workspace: 'E:/demo/project', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { enabled: false, exists: false, chars: 0 },
  }
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const historyProps = {
    entries: [
      { id: 'snap-1', time: 1766196000000, reason: 'write', detail: '自动整理', revision: 'rev-1', entries: 3, chars: 120, sectionTitles: ['登录流程', '部署脚本'] },
      { id: 'snap-2', time: 1766110000000, reason: 'import', detail: '导入覆盖', revision: 'rev-2', entries: 2, chars: 80, sectionTitles: ['偏好设置'] },
    ],
    loading: false,
    error: '',
    selectedId: 'snap-1',
    detail: {
      snapshot: { time: 1766196000000, reason: 'write', detail: '自动整理' },
      diff: {
        summary: { added: 0, changed: 1, removed: 0, unchanged: 0 },
        entries: [{ title: '登录流程', status: 'changed', lines: [{ type: 'del', text: '旧登录方式' }, { type: 'same', text: '相同上下文' }, { type: 'add', text: '新登录方式' }] }],
      },
    },
    detailLoading: false, detailError: '', confirmId: '', busy: false, note: '', refreshTick: 0,
    retention: null, retentionBusy: false, clearConfirm: false, clearing: false,
    query: '登录', onlyChanges: true,
  }
  const historyTree = mountClientView({
    slot: 'main',
    props: { sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'history', overview, loading: false }, HistoryPanel: historyProps },
  }).tree
  const historyJson = JSON.stringify(historyTree)
  assert.equal(find(historyTree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-hist-row')).length, 1, '历史快照按关键词过滤')
  assert.ok(historyJson.includes('fm-hist-title-hit') && historyJson.includes('"className":"fm-mark"'), '历史搜索命中条目标题并高亮')
  assert.ok(historyJson.includes('fm-hist-fold-bar') && historyJson.includes('history.foldedLines'), '历史差异展示折叠提示')
  assert.equal(historyJson.includes('相同上下文'), false, '仅看变化行时隐藏未变化行')
  const expandedHistoryTree = mountClientView({
    slot: 'main',
    props: { sessionId: 'sess-1' },
    overrides: { Panel: { tab: 'history', overview, loading: false }, HistoryPanel: { ...historyProps, query: '', onlyChanges: false } },
  }).tree
  assert.ok(JSON.stringify(expandedHistoryTree).includes('相同上下文'), '切回显示全部行后恢复未变化行')

  const habitsTree = mountClientView({
    slot: 'main',
    props: { workspace: 'E:/demo/project', sessionId: 'sess-1' },
    overrides: {
      Panel: { tab: 'settings', overview, loading: false },
      HabitsManager: { open: true, loading: false, loaded: true, body: '- 新偏好', savedBody: '- 旧偏好', revision: 'rev-h', busy: false, error: '', note: '', confirmClear: false },
    },
  }).tree
  const habitsJson = JSON.stringify(habitsTree)
  const editor = find(habitsTree, (node) => node.props?.className?.includes('fm-habits-textarea'))
  assert.equal(editor.length, 1)
  assert.equal(typeof editor[0].props.onKeyDown, 'function', '习惯编辑器绑定快捷键处理')
  assert.ok(habitsJson.includes('habits.saveShortcut') && habitsJson.includes('habits.discard') && habitsJson.includes('habits.unsaved'), '习惯编辑器展示快捷保存、撤销与未保存状态')
})

test('冲突面板、健康风险与注入预算去向', async () => {
  assert.ok(zh['conflict.title'] && zh['conflict.keepA'] && zh['conflict.keepB'] && zh['conflict.edit'], '冲突处理中文词条齐全')
  assert.ok(en['conflict.title'] && en['conflict.keepA'] && en['conflict.keepB'] && en['conflict.edit'], '冲突处理英文词条齐全')
  assert.ok(zh['health.riskTitle'] && zh['health.risk.injectOff'] && zh['health.risk.toolsOff'], '健康风险提示词条齐全')
  assert.ok(zh['overview.injectBreakdown'] && zh['overview.injectPart.handoff'] && zh['overview.injectPart.titles'], '注入预算去向词条齐全')
  assert.ok(source.includes('/conflict-resolve') && source.includes('function ConflictPanel'), '客户端提供冲突处理面板与接口调用')

  const overview = {
    ok: true, revision: 'rev-c', workspace: 'E:/demo', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', projectSettings: { enabled: true, decayEnabled: true, tidyReminderDays: 10, memoryStyle: 'standard' },
    review: {
      count: 1,
      issues: [{ code: 'conflicting_values', label: '数值可能冲突' }],
      conflicts: [{ titles: ['配置', '部署'], aLine: '- 请求超时 30 秒，最多重试 3 次。', bLine: '- 请求超时 60 秒，最多重试 3 次。', sameEntry: false }],
      conflictCount: 1,
    },
    tree: {
      exists: true, unreadable: false, entries: 2, chars: 90, totalLines: 4, updatedAt: Date.now(),
      sections: [{ title: '配置', preview: '超时 30 秒', lines: 1, chars: 20, updatedAt: Date.now() }, { title: '部署', preview: '超时 60 秒', lines: 1, chars: 20, updatedAt: Date.now() }],
    },
    status: { enabled: true, inject: true, tools: false, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    rules: {},
  }
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init })
    return { ok: true, status: 200, json: async () => ({ ok: true, revision: 'rev-next' }) }
  }
  const mounted = mountClientView({
    slot: 'main',
    props: { workspace: 'E:/demo', sessionId: 'sess-1' },
    clientOptions: { fetch: fetchImpl, AbortController },
    overrides: {
      Panel: { tab: 'overview', overview, loading: false },
      InjectionPreviewCard: {
        open: true,
        data: {
          text: '- 目标：登录', chars: 90, budget: 120, entries: 1, truncated: true,
          parts: [ { id: 'rules', chars: 100, visibleChars: 60, truncated: true }, { id: 'handoff', chars: 40, visibleChars: 30, truncated: true } ],
        },
      },
    },
  })
  const treeJson = JSON.stringify(mounted.tree)
  assert.ok(treeJson.includes('fm-health-risks') && treeJson.includes('health.riskTitle') && treeJson.includes('health.risk.toolsOff'), '健康面板展示未接线开关风险')
  assert.ok(treeJson.includes('fm-conflicts') && treeJson.includes('fm-conflict-item'), '概览渲染冲突处理列表')
  const keepA = mounted.hooks.find(mounted.tree, (node) => node.type === 'button' && mounted.hooks.text(node).includes('conflict.keepA'))
  assert.equal(keepA.length, 1, '冲突项提供保留 A 按钮')
  await keepA[0].props.onClick()
  assert.equal(calls.some((call) => call.url.includes('/conflict-resolve')), false, '首次点击保留 A 只进入确认态')
  const confirmKeep = mounted.hooks.find(mounted.render(), (node) => node.type === 'button' && mounted.hooks.text(node).includes('conflict.confirmDrop'))
  assert.equal(confirmKeep.length, 1, '首次点击后按钮切换为确认丢弃提示')
  await confirmKeep[0].props.onClick()
  assert.ok(calls.some((call) => call.url.includes('/conflict-resolve')), '再次点击保留 A 调用冲突处理接口')
  assert.ok(calls.some((call) => call.url.includes('/overview')), '冲突处理后刷新概览')
  assert.ok(treeJson.includes('fm-inject-legend-item is-cut') && treeJson.includes('fm-inject-legend-dot') && treeJson.includes('overview.injectPart.rules'), '注入预览展示预算分段图例与截断标记')
})

test('交互打磨：项目页吸顶导航、路径一键复制与页脚回到顶部', async () => {
  const overview = {
    ok: true, revision: 'rev-ui', workspace: 'E:/demo/ui', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', projectSettings: { enabled: true, decayEnabled: true, tidyReminderDays: 10, memoryStyle: 'standard' },
    review: { count: 0, issues: [] },
    tree: {
      exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 1, updatedAt: Date.now(),
      sections: [{ title: '进展', preview: '完成界面打磨', lines: 1, chars: 20, updatedAt: Date.now() }],
    },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    rules: {},
  }
  const copied = []
  const mounted = mountClientView({
    slot: 'main',
    props: { workspace: 'E:/demo/ui', sessionId: 'sess-1' },
    clientOptions: { navigator: { clipboard: { writeText: async (text) => { copied.push(String(text)) } } }, AbortController },
    overrides: {
      Panel: { tab: 'overview', overview, loading: false },
      PluginFoot: { 0: true },
    },
  })
  const root = mounted.tree
  assert.equal(root.props['data-fm-tab'], 'overview', '根节点标记当前标签，便于按页调整吸顶行为')
  assert.equal(root.props['data-fm-tab'] === 'settings', false)
  const anchors = mounted.hooks.find(root, (node) => node.props?.className === 'fm-tabs-anchor')
  assert.equal(anchors.length, 1, '标签栏前保留非吸顶锚点，切换标签时按文档位置重置视图')
  const tabs = mounted.hooks.find(root, (node) => node.props?.className === 'fm-tabs')
  assert.equal(tabs.length, 1)
  assert.ok(tabs[0].children.some((child) => child?.props?.className === 'fm-tab-progress'), '标签栏带阅读进度线')
  assert.ok(source.includes('.fm-tabs{position:sticky;top:0') && source.includes('.fm-tabs[data-pinned="true"]'), '标签栏滚动时吸顶并在固定后增强阴影')
  assert.ok(source.includes('.fm-root[data-fm-tab="settings"] .fm-tabs{position:relative;top:auto}'), '项目设置页保留自己的分区导航，不叠加吸顶标签栏')
  const pathButtons = mounted.hooks.find(root, (node) => node.type === 'button' && node.props?.className === 'fm-path-chip')
  assert.equal(pathButtons.length, 1, '项目路径改为可点击复制的按钮')
  assert.ok(pathButtons[0].props['aria-label'].includes('panel.copyPath') && pathButtons[0].props['aria-label'].includes('E:/demo/ui'), '路径按钮标签同时说明操作与完整路径')
  assert.ok(String(pathButtons[0].props.title).includes('E:/demo/ui'), '长路径被截断时可通过悬停提示查看完整路径')
  await pathButtons[0].props.onClick()
  assert.deepEqual(copied, ['E:/demo/ui'], '点击路径复制的仍是完整项目路径')
  const afterCopy = mounted.render()
  const copiedPath = mounted.hooks.find(afterCopy, (node) => node.type === 'button' && node.props?.className === 'fm-path-chip')[0]
  assert.equal(copiedPath.props['data-copied'], 'true', '复制成功后路径按钮切换到已复制状态')
  assert.ok(JSON.stringify(copiedPath).includes('fm-icon-check'), '已复制状态用对勾图标反馈')
  const footButtons = mounted.hooks.find(root, (node) => node.type === 'button' && node.props?.className === 'fm-foot-top')
  assert.equal(footButtons.length, 1, '页脚在可滚动时提供回到顶部按钮')
  assert.equal(footButtons[0].props['aria-label'], 'action.backToTop')
  assert.ok(typeof footButtons[0].props.onClick === 'function', '回到顶部按钮绑定滚动处理')
  assert.ok(source.includes('function scrollToRootTop') && source.includes('function findScrollContainer'), '滚动容器按真实宿主结构动态识别')
})

test('交互打磨：总控台统计卡点击筛选并按当前状态高亮', () => {
  const status = { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }
  const catalog = {
    ok: true,
    scope: 'hub',
    status,
    rules: {},
    projects: [
      { workspace: 'E:/work/ready', state: 'ready', exists: true, entries: 1, chars: 10, totalLines: 1, updatedAt: 100, issues: [], projectSettings: { enabled: true, scene: 'dev' } },
      { workspace: 'E:/work/todo', state: 'ready', exists: true, entries: 2, chars: 20, totalLines: 2, updatedAt: 200, issues: ['handoff_too_long'], projectSettings: { enabled: true, scene: 'general' } },
    ],
  }
  const mounted = mountClientView({
    overrides: { HubPanel: { catalog, loading: false, viewPrefs: { query: '', filter: 'all', sort: 'default' } } },
  })
  const findStat = (tree, tone) => mounted.hooks.find(tree, (node) => node.type === 'button' && node.props?.className === 'fm-stat' && node.props?.['data-tone'] === tone)[0]
  const initialJson = JSON.stringify(mounted.tree)
  assert.ok(initialJson.includes('E:/work/ready') && initialJson.includes('E:/work/todo'))
  const allStat = findStat(mounted.tree, 'accent')
  assert.equal(allStat.props['data-active'], 'true', '未筛选时项目总数卡片高亮')
  assert.equal(allStat.props['aria-pressed'], 'true')
  const readyStat = findStat(mounted.tree, 'ready')
  const readyValue = mounted.hooks.find(readyStat, (node) => node.props?.className === 'n')[0]
  assert.equal(mounted.hooks.text(readyValue), '1', '正常统计只计入 state=ready 的项目，与筛选结果一致')
  assert.ok(readyStat.props.title.includes('hub.statFilter'))
  readyStat.props.onClick()
  const readyFiltered = mounted.render()
  const readyFilteredJson = JSON.stringify(readyFiltered)
  assert.ok(readyFilteredJson.includes('E:/work/ready'))
  assert.equal(readyFilteredJson.includes('E:/work/todo'), false, '点击正常统计卡只留下可正常使用的项目')
  assert.equal(findStat(readyFiltered, 'ready').props['data-active'], 'true')
  findStat(readyFiltered, 'ready').props.onClick()
  const readyRestored = mounted.render()
  assert.ok(JSON.stringify(readyRestored).includes('E:/work/todo'), '再次点击正常统计卡恢复全部项目')
  const attentionStat = findStat(readyRestored, 'attention')
  assert.equal(attentionStat.props['aria-pressed'], 'false')
  assert.ok(attentionStat.props.title.includes('hub.statFilter'), '待整理统计卡提示点击筛选')
  attentionStat.props.onClick()
  const filtered = mounted.render()
  const filteredJson = JSON.stringify(filtered)
  assert.ok(filteredJson.includes('E:/work/todo'))
  assert.equal(filteredJson.includes('E:/work/ready'), false, '点击待整理统计卡直接筛选出需要处理的项目')
  assert.equal(findStat(filtered, 'attention').props['data-active'], 'true', '当前筛选对应的统计卡高亮')
  assert.equal(findStat(filtered, 'accent').props['data-active'], 'false')
  findStat(filtered, 'attention').props.onClick()
  const restored = mounted.render()
  const restoredJson = JSON.stringify(restored)
  assert.ok(restoredJson.includes('E:/work/ready') && restoredJson.includes('E:/work/todo'), '再次点击同一统计卡取消筛选')
  assert.equal(findStat(restored, 'accent').props['data-active'], 'true')
  assert.ok(source.includes('.fm-stat[data-active="true"]') && source.includes('.fm-stat[data-interactive="true"]{cursor:pointer'), '可筛选统计卡具备指针与选中样式')
})

test('项目设置：关闭记忆新鲜度与衰退后隐藏维护提醒间隔选项', () => {
  const makeOverview = (decayEnabled) => ({
    ok: true, revision: 'rev-decay', workspace: 'E:/demo/decay', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { exists: false, chars: 0, updatedAt: 0 }, rules: {},
    projectSettings: {
      version: 1, enabled: true, scene: 'standard', customGuidance: '', memoryLanguage: 'auto', memoryStyle: 'standard',
      extraGuidance: '', captureMode: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0,
      historyRetentionDays: 0, decayEnabled, tidyReminderDays: 10, exists: true,
    },
  })
  const mount = (decayEnabled) => mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-decay', workspace: 'E:/demo/decay' },
    overrides: { Panel: { tab: 'settings', overview: makeOverview(decayEnabled), loading: false } },
  }).tree
  const onJson = JSON.stringify(mount(true))
  const offJson = JSON.stringify(mount(false))
  assert.ok(onJson.includes('settings.decayEnabled') && onJson.includes('settings.tidyReminderDays'), '开启时显示新鲜度开关与提醒间隔')
  assert.ok(offJson.includes('settings.decayEnabled'), '关闭后仍可看到新鲜度开关')
  assert.equal(offJson.includes('settings.tidyReminderDays'), false, '关闭后不显示无效的维护提醒间隔选项')
})

test('回收站：首次展开立即显示加载态，不会先抽搐成空白', () => {
  const overview = {
    ok: true, revision: 'rev-recycle', workspace: 'E:/demo/recycle', file: 'PROJECT_MEMORY.md', state: 'ready',
    handoff: '', tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
    habits: { exists: false, chars: 0, updatedAt: 0 }, rules: {}, projectSettings: {},
  }
  const mounted = mountClientView({
    props: { sessionId: 'sess-recycle', workspace: 'E:/demo/recycle' },
    overrides: { Panel: { tab: 'history', loading: false, overview } },
  })
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (!node || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const toggle = find(mounted.tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-recycle-toggle'))[0]
  assert.ok(toggle, '历史页底部挂载回收站折叠入口')
  toggle.props.onClick()
  const opened = mounted.render()
  const body = find(opened, (node) => node.props?.className === 'fm-recycle-body')
  assert.equal(body.length, 1, '点击后展开回收站正文')
  assert.ok(JSON.stringify(body[0]).includes('recycle.loading'), '打开第一帧直接显示加载态，不出现已展开但内容为空')
})

test('回收站、旧记忆导入与配置备份已接入界面并有中英文案', () => {
  for (const marker of [
    'function MemoryRecyclePanel',
    'function MemoryImportWizard',
    'function ConfigBackupCard',
    'CONFIG_BACKUP_KEYS',
    'action: \'scan\'',
    'action: \'import\'',
    'memory-recycle',
    'memory-import',
  ]) assert.ok(source.includes(marker), `缺少 ${marker}`)
  assert.ok(!source.includes("'embeddingApiKey'") || source.includes('!/ApiKey$/i.test(key)'), '配置备份排除 API Key')
  for (const key of ['recycle.title', 'import.title', 'config.title']) {
    assert.ok(typeof zh[key] === 'string' && zh[key].length > 0, `中文缺少 ${key}`)
    assert.ok(typeof en[key] === 'string' && en[key].length > 0, `英文缺少 ${key}`)
  }
  assert.ok(source.includes("setError(''); setNote('')"), '导入框被手动编辑后清除旧文件提示，避免文件名与当前文本脱节')
})

test('设置页外观方案板块已移除，小元定制卡片可折叠收起', () => {
  const store = new Map()
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) },
  }
  const mounted = mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: { HubPanel: { catalog: null, loading: false, hubView: 'settings' } },
  })
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (!node || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const presetCard = find(mounted.tree, (node) => node.props?.className === 'fm-card fm-anim fm-preset-card')[0]
  assert.equal(presetCard, undefined, '全局设置不再挂载外观方案卡片')
  const botCard = find(mounted.tree, (node) => node.props?.id === 'fm-set-bot')[0]
  assert.ok(botCard, '小元定制卡片存在')
  const collapse = find(botCard, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-bot-collapse'))[0]
  assert.ok(collapse, '小元定制卡片提供折叠按钮')
  assert.equal(collapse.props['aria-expanded'], 'true')
  assert.equal(collapse.children.some((child) => typeof child === 'string'), false, '折叠按钮只显示小角标，不重复显示展开/收起文字')
  collapse.props.onClick()
  const next = mounted.render()
  const collapsed = find(next, (node) => node.props?.id === 'fm-set-bot')[0]
  assert.equal(collapsed?.props?.['data-collapsed'], 'true', '点击后可收起小元定制内容')
  const appearanceCard = find(next, (node) => node.props?.id === 'fm-set-appearance')[0]
  assert.ok(appearanceCard, '全局设置包含外观与动效卡片')
  assert.equal(appearanceCard.props['data-collapsed'], 'false', '外观与动效默认展开')
  const appearanceToggle = find(appearanceCard, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-fold-toggle'))[0]
  assert.ok(appearanceToggle, '外观与动效提供折叠按钮')
  appearanceToggle.props.onClick()
  const foldedAppearance = find(mounted.render(), (node) => node.props?.id === 'fm-set-appearance')[0]
  assert.equal(foldedAppearance?.props?.['data-collapsed'], 'true', '外观与动效可收起')
})

test('可访问性：强调色显示当前主题对比度实测读数，深色主题保留高对比度令牌', () => {
  assert.ok(source.includes('function contrastRatio(foreground, background ='), '客户端包含可复用的 WCAG 对比度计算')
  assert.ok(source.includes('currentContrastTheme(globalUi.theme)') && source.includes('accentContrastColor'), '读数根据当前明暗主题与强调色计算')
  assert.ok(source.includes("settings.accentContrast") && source.includes('fm-contrast-readout'), '强调色设置旁展示对比度读数')
  assert.ok(source.includes('.fm-root[data-theme="dark"]{--fm-accent:#7c93ff') && source.includes('.fm-root[data-theme="dark"][data-accent="teal"]{--fm-accent:#3ec8b4'), '深色主题强调色不会被克制配色覆盖成低对比度颜色')
  assert.equal(typeof zh['settings.accentContrast'], 'string')
  assert.equal(typeof en['settings.accentContrast'], 'string')
})

test('同类修复：关系图点击节点进入详情、中心缩放、双击重置与窄栏适配', () => {
  assert.ok(source.includes("openEntry: (title) => { openSection(title) }") && source.includes('embedded: true'), '关系图节点点击后在右侧直接打开详情，不再跳回目录')
  assert.ok(source.includes("const openEntry = typeof c.openEntry === 'function' ? c.openEntry : openSection") && source.includes("if (!isProject && typeof openEntry === 'function') openEntry(node.title)"), '关系图点击记忆节点进入详情，PROJECT 根节点不跳转')
  assert.ok(source.includes('function withProjectGraph(graph)') && source.includes("type: 'project'"), '关系图补充居中的 PROJECT 根节点并连接记忆节点')
  assert.ok(source.includes('graphEdgePath(a, b, graphNodeRadius(sourceNode)') && source.includes('graphNodeRadius(targetNode)'), '关系图连线按节点半径裁剪到圆边，箭头落在节点外沿')
  assert.ok(source.includes('degree * 2'), '关系图节点半径应随连接度增长，避免高连接节点与普通节点一样大')
  assert.ok(source.includes("el.addEventListener('wheel', handler, { passive: false })") && source.includes('const factor = delta < 0 ? 1.12 : 0.89'), '关系图画布内滚轮可直接缩放，无需按 Ctrl')
  assert.ok(source.includes('onDoubleClick: (event) =>') && source.includes("className: 'fm-btn fm-graph-open-selected'"), '单击节点只选中，双击或工具栏按钮进入详情，避免点击时界面抖动')
  assert.ok(source.includes('fm-graph-node-core') && source.includes('fm-graph-pop'), '关系图入场动画作用在节点内层，避免先从左上角挤成一团再跳回布局')
  assert.ok(source.includes("target?.classList?.contains?.('fm-graph-backdrop')"), '双击画布背景可以重置视图')
  assert.ok(source.includes('const anchorX = Number.isFinite(clientX)') && source.includes('rect.left + rect.width / 2'), '按钮缩放以画布中心为锚点')
  assert.ok(source.includes('.fm-graph-card.is-standalone .fm-graph-canvas-wrap{min-height:0}'), '独立关系图画布不再强制 420px 留白')
  assert.ok(source.includes('@container fm (max-width:520px){.fm-tab .fm-icon{display:none}'), '主标签栏在窄面板下收紧，避免文字互相压住')
  assert.ok(!source.includes("closest?.('.fm-hbtn-face')\")") && !source.includes("event?.target?.closest?.('.fm-hbtn-face')"), '右上角小脸区域与按钮其他位置一样可点开菜单')
  assert.ok(source.includes('const showFailure = (text) =>') && source.includes("showFailure(t('config.invalid'))"), '配置导入错误改走浮层提示，不撑高卡片')
})

test('小元轮廓造型：复用参考站十二种现成剪影与眼位并持久化，装扮角色卡跟随当前造型，轮廓带轻微呼吸姿态', () => {
  assert.ok(source.includes("const BOT_FACE_SHAPES = ['round', 'cloud', 'drop', 'hex', 'heart', 'flower', 'square', 'clover', 'sparkle', 'tablet', 'wedge', 'house']"), '提供参考站十二种剪影')
  assert.ok(source.includes('const BOT_FACE_RIGS = {') && source.includes('ref: "blob-front"') && source.includes('ref: "teardrop"') && source.includes('ref: "clover"') && source.includes('ref: "sparkle"') && source.includes('ref: "tablet"') && source.includes('ref: "wedge"') && source.includes('ref: "house"'), '轮廓数据直接取自参考站 rig 的 body 路径与 body/eyes 盒')
  assert.ok(source.includes('function botFaceRigGeometry') && source.includes('BOT_FACE_RIG_DIAMETER') && source.includes('BOT_FACE_RIG_EYE_SCALE') && !source.includes('function botFacePolarPath') && !source.includes('function botFaceShapePath'), '轮廓改为按参考 rig 几何换算，不再自绘极坐标剪影')
  assert.ok(source.includes("if (value === 'classic' || value === 'egg' || value === 'blob' || value === 'blob-front') return 'round'") && source.includes("if (value === 'teardrop') return 'drop'"), '旧偏好 classic/egg/blob/teardrop 回退到对应新造型，未知值不破坏渲染')
  assert.ok(source.includes('function botFaceApplyShape') && source.includes("headHost.replaceChild(buildHead('bwf-head'), oldHead)") && source.includes("clipPath[id$=\"-head\"]") && source.includes('BOT_FACE_RIG_EYE_SCALE'), '运行时原位替换头部路径、裁剪，并按参考眼位缩放眼睛容器')
  assert.ok(source.includes('botFaceApplyShape(svgEl, shapeId)') && source.includes('fm-bot-pose') && source.includes("headEl.parentNode && String(headEl.parentNode.tagName || '').toLowerCase() === 'g'"), '轮廓重建后重新套用；装扮仍挂进 vendor 头部动态分组，姿态外层只负责轻微摆动')
  assert.ok(source.includes(".fm-bot-face[data-bot-anim=\"on\"][data-bot-shape]:not([data-bot-shape=\"round\"]) .fm-bot-pose") && source.includes('@keyframes fm-bot-shape-pose'), '非圆轮廓带轻微呼吸姿态，减少动态时不生效')
  assert.ok(source.includes('.fm-bot-shapes{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))'), '十二种造型按两行六列排布')
  for (const key of ['botGroupShapes', 'botShapeRound', 'botShapeCloud', 'botShapeDrop', 'botShapeHex', 'botShapeHeart', 'botShapeFlower', 'botShapeSquare', 'botShapeClover', 'botShapeSparkle', 'botShapeTablet', 'botShapeWedge', 'botShapeHouse']) {
    assert.ok(typeof zh[`settings.${key}`] === 'string' && typeof en[`settings.${key}`] === 'string', `中英文案成对提供 settings.${key}`)
    assert.ok(typeof zh[`settings.${key}Desc`] !== 'undefined' || typeof zh[`settings.${key}Hint`] !== 'undefined', `中英文案成对提供 settings.${key} 说明`)
  }
  for (const key of ['botShapeRound', 'botShapeCloud', 'botShapeDrop', 'botShapeHex', 'botShapeHeart', 'botShapeFlower', 'botShapeSquare', 'botShapeClover', 'botShapeSparkle', 'botShapeTablet', 'botShapeWedge', 'botShapeHouse']) {
    assert.ok(typeof zh[`settings.${key}Desc`] === 'string' && typeof en[`settings.${key}Desc`] === 'string', `中英文案成对提供 settings.${key}Desc`)
  }
  for (const key of ['botOutfitNoneDesc', 'botOutfitSantaDesc', 'botOutfitStarlightDesc', 'botOutfitAngelDesc', 'botOutfitCatDesc', 'botOutfitCrownDesc', 'botOutfitDevilDesc', 'botOutfitBowDesc']) {
    assert.ok(typeof zh[`settings.${key}`] === 'string' && typeof en[`settings.${key}`] === 'string', `装扮角色卡说明中英文成对提供 settings.${key}`)
  }

  const store = new Map()
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) },
  }
  const collect = (node, out = []) => {
    if (Array.isArray(node)) { node.forEach((item) => collect(item, out)); return out }
    if (!node || typeof node !== 'object') return out
    out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((item) => collect(item, out))
    return out
  }
  const { tree } = mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: {
      HubPanel: {
        catalog: null, loading: false, hubView: 'settings',
        viewPrefs: { query: '', filter: 'all', sort: 'default', statusDisplay: 'text' },
      },
    },
  })
  const nodes = collect(tree)
  const shapeOptions = nodes.filter((n) => typeof n.props?.className === 'string' && n.props.className.includes('fm-bot-shape-option'))
  assert.equal(shapeOptions.length, 12, '轮廓造型区提供十二个单选项')
  assert.ok(shapeOptions.every((n) => n.props.role === 'radio' && typeof n.props.onClick === 'function' && collect(n).some((child) => child.props?.['data-bot-face'] === '1')), '每个轮廓选项内都有对应小脸预览且可点击')
  assert.equal(shapeOptions.filter((n) => n.props['aria-checked'] === 'true').length, 1, '默认只有一个轮廓被选中')
  for (const id of ['round', 'cloud', 'drop', 'hex', 'heart', 'flower', 'square', 'clover', 'sparkle', 'tablet', 'wedge', 'house']) {
    assert.ok(shapeOptions.some((n) => collect(n).some((child) => child.props?.['data-bot-shape'] === id)), `造型选项包含 ${id} 的预览`)
  }
  const cloudOption = shapeOptions.find((n) => collect(n).some((child) => child.props?.['data-bot-shape'] === 'cloud'))
  assert.ok(cloudOption, '云朵选项预览按 cloud 渲染')
  cloudOption.props.onClick()
  assert.equal(JSON.parse(store.get('dsh-meta-memory:ui-global')).bot.shape, 'cloud', '选择云朵后立即写入全局偏好')

  const outfitOptions = nodes.filter((n) => typeof n.props?.className === 'string' && n.props.className.includes('fm-bot-outfit-option'))
  assert.equal(outfitOptions.length, 8, '装扮仍提供八项角色卡')
  assert.ok(outfitOptions.every((n) => collect(n).some((child) => child.props?.className === 'fm-bot-outfit-desc') && collect(n).some((child) => child.props?.className === 'fm-bot-outfit-copy')), '装扮卡包含头像、名字与一句说明')
  const santaCard = outfitOptions.find((n) => collect(n).some((child) => child.props?.['data-bot-outfit'] === 'santa'))
  assert.ok(santaCard && collect(santaCard).some((child) => child.props?.['data-bot-outfit'] === 'santa') && collect(santaCard).some((child) => child.props?.['data-bot-shape'] === 'round'), '装扮角色卡预览默认跟随圆团')
  const remounted = mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: {
      HubPanel: {
        catalog: null, loading: false, hubView: 'settings',
        viewPrefs: { query: '', filter: 'all', sort: 'default', statusDisplay: 'text' },
      },
    },
  })
  const remountNodes = collect(remounted.tree)
  const cloudSanta = remountNodes.find((n) => typeof n.props?.className === 'string' && n.props.className.includes('fm-bot-outfit-option') && collect(n).some((child) => child.props?.['data-bot-outfit'] === 'santa'))
  assert.ok(cloudSanta && collect(cloudSanta).some((child) => child.props?.['data-bot-outfit'] === 'santa') && collect(cloudSanta).some((child) => child.props?.['data-bot-shape'] === 'cloud'), '重新挂载后装扮角色卡预览跟随已保存的云朵轮廓')
})

test('外观设置：背景层开关与三角色字体保存到全局偏好，根节点输出对应属性与字体变量，宿主字体优先', () => {
  const store = new Map()
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) },
  }
  const mountSettings = () => mountClientView({
    clientOptions: { AbortController, localStorage },
    t: (key) => key,
    overrides: {
      HubPanel: {
        catalog: null,
        loading: false,
        hubView: 'settings',
        viewPrefs: { query: '', filter: 'all', sort: 'default', statusDisplay: 'text' },
      },
    },
  }).tree
  const flatten = (node, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => flatten(child, out)); return out }
    if (!node || typeof node !== 'object') return out
    out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => flatten(child, out))
    return out
  }
  const tree = mountSettings()
  const nodes = flatten(tree)
  const bgSwitch = nodes.find((node) => node.props?.className === 'fm-switch' && node.props?.['aria-label'] === 'settings.bgLayer')
  assert.ok(bgSwitch, '全局外观卡片提供背景层开关')
  assert.equal(bgSwitch.props['aria-checked'], 'true', '背景层默认开启，保持现有观感')
  assert.equal(tree.props['data-bg-layer'], 'on', '根节点默认输出背景层开启')

  bgSwitch.props.onClick()
  let saved = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.equal(saved.bgLayer, false, '关闭背景层写入全局偏好')
  assert.equal(saved.glow, true, '关闭背景层不影响光晕开关')
  assert.equal(saved.theme, 'auto', '关闭背景层不影响主题')

  const segOf = (label) => nodes.find((node) => node.props?.className === 'fm-seg' && node.props?.['aria-label'] === label)
  const uiGroup = segOf('settings.fontUi')
  assert.ok(uiGroup, '全局外观提供界面字体选择')
  const uiOptions = uiGroup.children.filter((child) => child?.props?.role === 'radio')
  assert.equal(uiOptions.length, 4, '界面字体提供跟随默认与黑体/宋体/楷体')
  assert.deepEqual(uiOptions.map((node) => node.props['aria-checked']), ['true', 'false', 'false', 'false'], '默认选中“默认”')
  uiOptions[2].props.onClick()
  saved = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.deepEqual(saved.fonts, { ui: 'serif', body: 'default', code: 'default' }, '界面字体选择写入全局偏好，其他角色保持默认')

  const bodyGroup = segOf('settings.fontBody')
  const codeGroup = segOf('settings.fontCode')
  assert.ok(bodyGroup, '全局外观提供正文字体选择')
  assert.ok(codeGroup, '全局外观提供代码字体选择')
  codeGroup.children.filter((child) => child?.props?.role === 'radio')[1].props.onClick()
  saved = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.deepEqual(saved.fonts, { ui: 'serif', body: 'default', code: 'mono' }, '代码字体单独保存，不影响其他角色')

  const next = mountSettings()
  assert.equal(next.props['data-bg-layer'], 'off', '重新挂载后根节点输出背景层关闭')
  assert.equal(next.props['data-glow'], 'on')
  assert.ok(next.props.style['--fm-font-ui-user'].includes('Songti SC') && next.props.style['--fm-font-ui-user'].includes('SimSun'), '界面字体带中文兜底')
  assert.equal(next.props.style['--fm-font-code-user'], 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Cascadia Mono","PingFang SC","Microsoft YaHei",monospace', '代码字体带中文兜底')
  assert.equal(next.props.style['--fm-font-body-user'], undefined, '未选择的正文字体不输出变量')

  // 样式表：宿主显式字体变量优先于用户字体，关闭背景层去掉渐变，中文兜底栈在各预设里
  assert.ok(source.includes('--fm-font-ui:var(--dsh-font-family-ui,var(--fm-font-ui-user,inherit))'), '宿主界面字体变量优先')
  assert.ok(source.includes('--fm-font-body:var(--dsh-font-family-body,var(--dsh-font-family-ui,var(--fm-font-body-user,inherit)))'), '宿主正文字体变量优先')
  assert.ok(source.includes('--fm-font-code:var(--dsh-font-family-code,var(--dsh-font-family-mono,var(--fm-font-code-user,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)))'), '宿主等宽字体变量优先')
  assert.ok(source.includes('.fm-root[data-bg-layer="off"]{background:var(--dsw-alias-bg-base,#fff)}'), '关闭背景层去掉页面渐变')
  assert.ok(source.includes('.fm-root .fm-pre{font-family:var(--fm-font-body)}'), '正文阅读区使用正文字体')
  assert.equal(source.includes('font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'), false, '代码区域已统一改用代码字体变量')
})

test('客户端：效率模式保存进入前快照并在退出时恢复', () => {
  const store = new Map()
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
  }
  store.set('dsh-meta-memory:ui-global', JSON.stringify({ theme: 'dark', glow: true, bgLayer: false, fonts: { ui: 'serif', body: 'default', code: 'default' } }))
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const view = mountClientView({    clientOptions: { localStorage },
    overrides: { HubPanel: { catalog: null, loading: false, hubView: 'settings' } },
  })
  const buttonOf = (tree) => find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-efficiency-btn'))[0]
  const before = buttonOf(view.tree)
  assert.ok(before, '全局外观提供效率模式按钮')
  assert.equal(before.props['aria-pressed'], 'false')
  before.props.onClick()
  const afterOn = buttonOf(view.render())
  assert.equal(afterOn.props['aria-pressed'], 'true', '点击后进入效率模式')
  const onGlobal = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.equal(onGlobal.glow, false)
  assert.equal(onGlobal.bgLayer, false)
  assert.equal(onGlobal.density, 'compact', '效率模式全局切换界面密度')
  assert.equal(onGlobal.motion, 'reduced', '效率模式全局减弱动效')
  assert.equal(onGlobal.motionCards, false)
  const snapshot = JSON.parse(store.get('dsh-meta-memory:efficiency-restore'))
  assert.equal(snapshot.global.glow, true, '快照记录进入前的光晕')
  assert.equal(snapshot.global.bgLayer, false, '快照记录进入前的背景层')
  assert.equal(snapshot.global.motion, 'full', '快照记录进入前的动效')
  afterOn.props.onClick()
  buttonOf(view.render())
  const restored = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.equal(restored.glow, true, '退出时恢复进入前的光晕')
  assert.equal(restored.bgLayer, false, '退出时恢复进入前的背景层')
  assert.equal(restored.motion, 'full', '退出时恢复进入前的动效')
  assert.equal(restored.motionCards, true)
  assert.equal(restored.theme, 'dark', '不相关外观保持不变')
  assert.equal(store.has('dsh-meta-memory:efficiency-restore'), false, '退出后清理快照')
})

test('客户端：主题预设导入校验白名单、合并字体并拒绝非法或超大文件', async () => {
  const store = new Map()
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: (key) => { store.delete(key) },
  }
  store.set('dsh-meta-memory:ui-global', JSON.stringify({ theme: 'dark', glow: true, bgLayer: false, fonts: { ui: 'kai', body: 'sans', code: 'default' } }))
  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }
  const view = mountClientView({
    clientOptions: { localStorage },
    overrides: { HubPanel: { catalog: null, loading: false, hubView: 'settings' } },
  })
  const inputOf = (tree) => find(tree, (node) => node.props?.className === 'fm-theme-import-input' && node.props?.type === 'file')[0]
  const noteOf = (tree) => {
    const note = find(tree, (node) => node.props?.className === 'fm-theme-preset-note')[0]
    return note ? note.children.join('') : ''
  }
  const preset = {
    format: 'dsh-meta-memory/theme-preset@1',
    appearance: { theme: 'light', glow: false, bgLayer: true, fonts: { ui: 'serif', body: 'ignored', code: 'mono' }, accent: 'teal', accentCustom: '#123456' },
    layout: { density: 'compact', motion: 'reduced', motionCards: false, motionTabs: 'yes' },
  }
  const target = { files: [{ size: 400, text: async () => JSON.stringify(preset) }], value: 'preset.json' }
  await inputOf(view.tree).props.onChange({ target })
  const afterImport = view.render()
  const globalUi = JSON.parse(store.get('dsh-meta-memory:ui-global'))
  assert.equal(globalUi.theme, 'light')
  assert.equal(globalUi.glow, false)
  assert.equal(globalUi.bgLayer, true)
  assert.deepEqual(globalUi.fonts, { ui: 'serif', body: 'sans', code: 'mono' }, '只覆盖预设中合法的字体角色并保留其余角色')
  assert.equal(globalUi.density, 'compact', '界面密度导入到全局外观')
  assert.equal(globalUi.motion, 'reduced', '动效导入到全局外观')
  assert.equal(globalUi.motionCards, false)
  assert.equal(globalUi.accent, 'teal')
  assert.equal(globalUi.accentCustom, '#123456')
  assert.equal(Object.hasOwn(globalUi, 'motionTabs'), true)
  assert.notEqual(globalUi.motionTabs, 'yes', '非法字段值不会写入全局偏好')
  assert.equal(afterImport ? noteOf(afterImport) : '', 'settings.themeImportDone')
  await inputOf(afterImport).props.onChange({ target: { files: [{ size: 20, text: async () => '{"format":"wrong"}' }], value: 'bad.json' } })
  const afterInvalid = view.render()
  assert.equal(noteOf(afterInvalid), 'settings.themeImportInvalid')
  assert.equal(JSON.parse(store.get('dsh-meta-memory:ui-global')).theme, 'light', '非法预设不修改当前外观')
  await inputOf(afterInvalid).props.onChange({ target: { files: [{ size: 70000, text: async () => '{}' }], value: 'big.json' } })
  assert.equal(noteOf(view.render()), 'settings.themeImportTooLarge')
})

test('交互回归：折叠动画不再被 display:none 截断，隐藏折叠区移出焦点，注入预览保留展开按钮', () => {
  assert.equal(source.includes('.fm-bot-studio-card[data-collapsed="true"] .fm-bot-studio{display:none}'), false, '小元定制卡片收起用 grid 行高过渡，不再瞬间 display:none')
  assert.equal(source.includes('.fm-bot-fold-group[data-collapsed="true"] .fm-bot-fold-body{display:none'), false, '小元分组收起不再用 display:none 截断动画')
  assert.ok(source.includes('.fm-fold-collapse{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden'), '统一折叠体收起时高度为 0 且不可见')
  assert.ok(source.includes('.fm-group-body[data-open="false"]{grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden'), '目录分组收起后隐藏，不留在 Tab 焦点顺序里')
  assert.ok(source.includes('.fm-rule-reveal{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden'), '规则预览收起后隐藏，不进入可访问性树')
  assert.ok(source.includes('.fm-inject-pre-wrap[data-open="false"] .fm-inject-pre{max-height:172px;overflow:hidden}'), '注入预览收起时仍显示 172px 片段与展开按钮')
  assert.equal(source.includes('.fm-inject-pre-wrap{display:grid;grid-template-rows:minmax(0,0fr)'), false, '注入预览不能再用整块 grid 0fr 把展开按钮裁掉')
  assert.equal(source.includes('.fm-rule-reveal{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;pointer-events:none'), true)
})

test('设置页与历史页：项目设置提示全局外观入口，历史记录缺省统计不渲染空占位', () => {
  const overview = {
    ok: true,
    revision: 'abc123',
    workspace: 'E:/demo/project',
    file: 'PROJECT_MEMORY.md',
    state: 'ready',
    handoff: '',
    tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600 },
    projectSettings: { version: 1, enabled: true, scene: 'standard', exists: true },
    habits: { exists: false, chars: 0, updatedAt: 0 },
  }
  const mountSettings = (extra = {}) => mountClientView({
    slot: 'conversation.view',
    props: { sessionId: 'sess-1', workspace: 'E:/demo/project', ...extra },
    overrides: { Panel: { tab: 'settings', overview, loading: false } },
  }).tree
  const detached = JSON.stringify(mountSettings())
  assert.ok(detached.includes('fm-theme-jump-row'), '对话内项目设置也显示全局外观说明')
  assert.ok(detached.includes('settings.themeGlobalJumpHint'), '说明全局主题、动效与强调色在哪里调整')
  assert.equal(detached.includes('fm-theme-jump-btn'), false, '没有跳转回调时不渲染无效按钮')
  const linked = JSON.stringify(mountSettings({ onOpenGlobalAppearance: () => {} }))
  assert.ok(linked.includes('fm-theme-jump-btn'), '从总控进入项目设置时保留前往全局外观按钮')
  assert.ok(source.includes('const rowMeta = rowEntries !== null || rowChars !== null'), '历史快照缺少条数/字数时不渲染空占位')
  assert.ok(source.includes("rowMeta !== '' ? h('span', { className: 'fm-hist-meta' }, rowMeta) : null"))
})
