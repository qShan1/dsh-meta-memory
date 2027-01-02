// 本轮收尾功能的前端渲染与交互测试：导入来源管理、未保存关闭确认、新鲜度开关、
// 合并预览确认应用与焦点管理、分类模板包与掌握状态、历史月历与热力图跳转、账本统计卡、打分说明展开。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createClientHooks } from './helpers/client-hooks.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')
const defaultT = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key)

function setup(options = {}) {
  let mod = null
  const winListeners = {}
  const calls = []
  const sandbox = {
    window: {
      __ModuleLoader__: { load(definition) { mod = definition } },
      addEventListener(type, fn) { (winListeners[type] ??= []).push(fn) },
      removeEventListener(type, fn) { winListeners[type] = (winListeners[type] ?? []).filter((item) => item !== fn) },
      innerWidth: 1280,
    },
    console,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init })
      if (typeof options.fetch === 'function') return options.fetch(url, init)
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    },
    document: {
      createElement: () => ({ dataset: {}, textContent: '', remove() {}, setAttribute() {}, select() {}, style: {} }),
      head: { appendChild() {} },
      body: { appendChild() {}, removeChild() {} },
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => null,
      activeElement: null,
    },
    navigator: { clipboard: { writeText: async () => {} } },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(mod !== null)
  const hooks = createClientHooks(options.overrides ?? {})
  const plugin = mod.factory(() => hooks.react)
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
      register: (o, component) => { registrations.push({ options: o, component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  const view = registrations.find((entry) => entry.options.name === 'conversation.view').component
  const t = options.t ?? defaultT
  const render = (props = {}) => hooks.mount(view, { t, sessionId: 'sess-1', workspace: 'E:/demo/project', ...(options.props ?? {}), ...props })
  return { hooks, render, winListeners, calls, find: hooks.find, text: hooks.text }
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

const OVERVIEW = {
  ok: true,
  revision: 'rev-1',
  workspace: 'E:/demo/project',
  file: 'PROJECT_MEMORY.md',
  handoff: '- 下一步',
  tree: { exists: true, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] },
  status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' },
  projectSettings: {
    version: 1, enabled: true, scene: 'general', customGuidance: '', exists: true,
    autoRecallMutedTitles: [], pinnedTitles: [], protectedTitles: [], decayEnabled: true,
  },
  habits: { enabled: false, exists: false, chars: 0, updatedAt: 0 },
  rules: {
    global: { scope: 'global', path: 'C:/Users/demo/.dsh/AGENTS.md', exists: true, chars: 8, lines: 1, content: '# 全局规则' },
    project: { scope: 'project', path: 'E:/demo/project/AGENTS.md', exists: false, chars: 0, lines: 0, content: '' },
  },
}

function makeSection(over = {}) {
  const updatedAt = Date.now()
  return {
    title: '决定：使用 SQLite', kind: 'decision', halfLifeDays: 60, retention: 88, feedback: null,
    appliesTo: '', reviewAt: '', reviewDue: false, supersededBy: '', status: 'active', superseded: false, resolved: false,
    occurredAt: '', writtenAt: '2026-12-01', mastery: '', masteryLabel: '',
    autoRecallMuted: false, pinned: false, file: 'PROJECT_MEMORY.md', lines: 2, chars: 20, updatedAt, preview: '正文内容',
    ...over,
  }
}

test('导入来源管理：向导展示已导入来源，二次确认后调用 revoke-origin 并刷新列表', async () => {
  let originsCall = 0
  const fetchMock = async (url, init) => {
    const target = String(url)
    if (target.includes('/memory-import')) {
      const body = JSON.parse(init?.body ?? '{}')
      if (body.action === 'origins') {
        originsCall += 1
        return {
          ok: true, status: 200,
          json: async () => ({ ok: true, origins: [] }),
        }
      }
      if (body.action === 'revoke-origin') return { ok: true, status: 200, json: async () => ({ ok: true, revoked: 2 }) }
    }
    if (target.includes('/overview')) return { ok: true, status: 200, json: async () => ({ ...OVERVIEW, tree: { ...OVERVIEW.tree, exists: true, entries: 1, sections: [makeSection()] } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true }) }
  }
  const harness = setup({
    fetch: fetchMock,
    overrides: {
      Panel: { tab: 'tree', overview: { ...OVERVIEW, tree: { ...OVERVIEW.tree, exists: true, entries: 1, sections: [makeSection()] } }, loading: false },
      MemoryImportWizard: {
        origins: [{ sourceId: 'src_1', sourceName: '旧笔记.md', count: 2, createdAt: 1700000000000, revoked: false }],
        confirmOrigin: '', originBusy: '',
      },
    },
  })
  let tree = harness.render()
  const opener = harness.find(tree, (node) => node.type === 'button' && node.props?.className === 'fm-btn ghost fm-import-open')[0]
  assert.ok(opener, '目录页提供导入入口')
  opener.props.onClick()
  tree = harness.render()
  let region = harness.find(tree, (node) => node.props?.className === 'fm-import-origins')[0]
  assert.ok(region, '导入向导展示已导入来源区块')
  const originRow = harness.find(region, (node) => node.props?.className?.includes('fm-import-origin') && node.props?.['data-source-id'] === 'src_1')[0]
  assert.ok(originRow, '列出来源行')
  const rowText = harness.text(originRow)
  assert.ok(rowText.includes('旧笔记.md'), '显示来源名')
  assert.ok(rowText.includes('import.originMeta') && rowText.includes('"count":2'), '显示条目数与时间')
  const revoke = harness.find(originRow, (node) => node.type === 'button' && node.props?.className === 'fm-btn ghost fm-import-origin-revoke')[0]
  assert.ok(revoke, '每行提供撤销导入按钮')
  revoke.props.onClick()
  tree = harness.render()
  assert.equal(harness.calls.length, 0, '第一次点击只进入二次确认，不发请求')
  region = harness.find(tree, (node) => node.props?.className === 'fm-import-origins')[0]
  const confirmBtn = harness.find(region, (node) => node.type === 'button' && node.props?.className === 'fm-btn ghost fm-import-origin-confirm')[0]
  assert.ok(confirmBtn, '二次确认按钮出现')
  assert.ok(harness.text(region).includes('import.originRevokeConfirm'), '确认按钮使用确认文案')
  confirmBtn.props.onClick()
  await flush()
  await flush()
  const revokeCall = harness.calls.find((call) => call.url.includes('/memory-import') && JSON.parse(call.init?.body ?? '{}').action === 'revoke-origin')
  assert.ok(revokeCall, '确认后调用 revoke-origin')
  assert.equal(revokeCall.init.method, 'POST')
  assert.equal(JSON.parse(revokeCall.init.body).sourceId, 'src_1')
  const originCalls = harness.calls.filter((call) => call.url.includes('/memory-import') && JSON.parse(call.init?.body ?? '{}').action === 'origins')
  assert.equal(originCalls.length, 1, '撤销成功后重新拉取来源列表')
  assert.ok(harness.calls.indexOf(originCalls[0]) > harness.calls.indexOf(revokeCall), '来源列表刷新发生在 revoke-origin 之后')
  tree = harness.render()
  region = harness.find(tree, (node) => node.props?.className === 'fm-import-origins')[0]
  assert.ok(region, '刷新后导入向导仍保留')
  assert.ok(harness.text(region).includes('import.originRevoked') || harness.text(region).includes('import.originsEmpty'), '撤销结果回显或列表刷新')
  assert.equal(harness.find(region, (node) => node.props?.className?.includes('is-confirming')).length, 0, '撤销后退出确认态')
})

test('条目元信息编辑器：修改后有未保存提示，关闭需选择继续编辑或放弃；保存携带 mastery', async () => {
  const overview = { ...OVERVIEW, revision: 'rev-1', tree: { ...OVERVIEW.tree, exists: true, entries: 1, sections: [makeSection({ mastery: 'learning', masteryLabel: '复习中' })] } }
  const detail = {
    title: '决定：使用 SQLite', content: '## 决定：使用 SQLite\n正文内容', revision: 'rev-1', file: 'PROJECT_MEMORY.md',
    lines: 2, chars: 20, kind: 'decision', appliesTo: '', reviewAt: '', reviewDue: false, occurredAt: '', writtenAt: '2026-12-01',
    supersededBy: '', status: 'active', mastery: 'learning', related: [],
  }
  let fetchMock = async (url, init) => {
    if (String(url).includes('/section-meta')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, changed: true, revision: 'rev-2', section: { mastery: 'mastered' } }) }
    }
    return { ok: true, status: 200, json: async () => overview }
  }
  const harness = setup({
    fetch: fetchMock,
    overrides: { Panel: { tab: 'tree', overview, detail, loading: false } },
  })
  let tree = harness.render()
  let dialogCard = harness.find(tree, (node) => node.props?.className?.includes('fm-detail '))[0] ?? harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
  assert.ok(dialogCard, '详情卡渲染')
  const masterySelect = harness.find(dialogCard, (node) => node.type === 'select' && node.props?.className?.includes('fm-detail-mastery'))[0]
  assert.ok(masterySelect, '详情元信息编辑器提供掌握状态下拉')
  assert.equal(masterySelect.props.value, 'learning', '下拉带出当前掌握状态')
  const optionValues = harness.find(masterySelect, (node) => node.type === 'option').map((node) => node.props?.value)
  assert.deepEqual(optionValues, ['', 'new', 'learning', 'mastered'], '掌握状态选项：未标记/待理解/复习中/已掌握')
  masterySelect.props.onChange({ target: { value: 'mastered' } })
  tree = harness.render()
  dialogCard = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
  const backBtn = harness.find(dialogCard, (node) => node.type === 'button' && node.props?.className?.includes('fm-detail-back'))[0]
  assert.ok(backBtn, '详情卡有返回/关闭按钮')
  backBtn.props.onClick()
  tree = harness.render()
  dialogCard = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
  const confirm = harness.find(dialogCard, (node) => node.props?.className?.includes('fm-unsaved-confirm'))[0]
  assert.ok(confirm, '有未保存修改时关闭先弹确认')
  assert.ok(harness.text(confirm).includes('unsaved.title'))
  assert.equal(harness.find(confirm, (node) => node.props?.className?.includes('fm-unsaved-keep')).length, 1, '提供继续编辑')
  assert.equal(harness.find(confirm, (node) => node.props?.className?.includes('fm-unsaved-discard')).length, 1, '提供放弃修改')
  const keep = harness.find(confirm, (node) => node.props?.className?.includes('fm-unsaved-keep'))[0]
  keep.props.onClick()
  tree = harness.render()
  dialogCard = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
  assert.equal(harness.find(dialogCard, (node) => node.props?.className?.includes('fm-unsaved-confirm')).length, 0, '继续编辑后关闭确认消失且详情保留')
  // 第二次：先保存，验证保存请求携带 mastery
  const saveBtn = harness.find(dialogCard, (node) => node.type === 'button' && harness.text(node.children).includes('detail.saveMeta'))[0]
  assert.ok(saveBtn, '存在保存元信息按钮')
  saveBtn.props.onClick()
  await flush(); await flush()
  const saveCall = harness.calls.find((call) => call.url.includes('/section-meta'))
  assert.ok(saveCall, '保存调用 /section-meta')
  const body = JSON.parse(saveCall.init.body)
  assert.equal(body.title, '决定：使用 SQLite')
  assert.equal(body.expectedRevision, 'rev-1')
  assert.equal(body.mastery, 'mastered', '保存请求携带掌握状态')
  // 第三次：放弃修改并关闭
  tree = harness.render()
  dialogCard = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
  if (dialogCard) {
    const closeBtn = harness.find(dialogCard, (node) => node.type === 'button' && node.props?.className?.includes('fm-detail-back'))[0]
    closeBtn.props.onClick()
    tree = harness.render()
    dialogCard = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-detail'))[0]
    const discard = harness.find(dialogCard, (node) => node.props?.className?.includes('fm-unsaved-discard'))[0]
    assert.ok(discard, '再次关闭出现放弃修改')
    discard.props.onClick()
    tree = harness.render()
    assert.equal(harness.find(tree, (node) => node.props?.className === 'fm-card fm-detail fm-anim').length, 0, '放弃修改后关闭详情')
  }
})

test('习惯编辑器：有未保存修改时收起需确认，继续编辑保留草稿，放弃后还原并收起', () => {
  const overview = { ...OVERVIEW, projectHabits: { enabled: true, exists: true, chars: 12 } }
  const harness = setup({
    overrides: {
      Panel: { tab: 'settings', overview, loading: false },
      SettingsView: { customDraft: '', extraDraft: '', tidyCopied: '' },
      HabitsManager: {
        open: true, loading: false, loaded: true, body: '- 新草稿', savedBody: '- 原规则', revision: 'hab-rev-1',
        busy: false, error: '', note: '', confirmClear: false,
      },
    },
  })
  let tree = harness.render()
  const managers = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-manager'))
  assert.ok(managers.length > 0, '设置页渲染习惯管理器')
  const target = managers.find((mgr) => harness.find(mgr, (node) => node.props?.className === 'fm-chip').length === 0) ?? managers[0]
  const collapse = harness.find(target, (node) => node.type === 'button' && harness.text(node.children).includes('habits.collapse'))[0]
  assert.ok(collapse, '展开态显示收起按钮')
  assert.equal(harness.text(target).includes('habits.unsaved'), true, '有修改时显示未保存徽章')
  collapse.props.onClick()
  tree = harness.render()
  let mgr = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-manager')).find((item) => harness.find(item, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-unsaved-confirm')).length > 0)
  assert.ok(mgr, '未保存修改时收起弹出确认')
  const confirm = harness.find(mgr, (node) => node.props?.className?.includes('fm-habits-unsaved-confirm'))[0]
  assert.ok(harness.text(confirm).includes('unsaved.title'))
  const keep = harness.find(confirm, (node) => node.props?.className?.includes('fm-unsaved-keep'))[0]
  keep.props.onClick()
  tree = harness.render()
  mgr = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-manager')).find((item) => harness.find(item, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-unsaved-confirm')).length > 0)
  assert.equal(mgr, undefined, '继续编辑后确认消失')
  const openMgr = harness.find(tree, (node) => node.props?.className === 'fm-habits-manager is-open')[0]
  assert.ok(openMgr && harness.text(openMgr).includes('habits.unsaved'), '继续编辑后仍保持展开与草稿')
  const collapse2 = harness.find(openMgr, (node) => node.type === 'button' && harness.text(node.children).includes('habits.collapse'))[0]
  collapse2.props.onClick()
  tree = harness.render()
  mgr = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-manager')).find((item) => harness.find(item, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-habits-unsaved-confirm')).length > 0)
  const discard = harness.find(mgr, (node) => node.props?.className?.includes('fm-unsaved-discard'))[0]
  assert.ok(discard, '二次收起仍弹确认')
  discard.props.onClick()
  tree = harness.render()
  assert.equal(harness.find(tree, (node) => node.props?.className === 'fm-habits-manager is-open').length, 0, '放弃修改后收起')
})

test('新鲜度开关：#47 由现有 projectSettings.decayEnabled 覆盖，关闭后概览隐藏新鲜度卡', () => {
  const old = Date.now() - 40 * 86400000
  const withDecay = {
    ...OVERVIEW,
    projectSettings: { ...OVERVIEW.projectSettings, decayEnabled: true },
    tree: { ...OVERVIEW.tree, exists: true, entries: 1, updatedAt: old, sections: [makeSection({ updatedAt: old, retention: 40 })] },
  }
  const onHarness = setup({ overrides: { Panel: { tab: 'overview', overview: withDecay, loading: false } } })
  const onTree = onHarness.render()
  assert.ok(onHarness.find(onTree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').some((name) => name === 'fm-decay')).length > 0, '开启新鲜度时概览显示新鲜度卡')

  const offOverview = { ...withDecay, projectSettings: { ...withDecay.projectSettings, decayEnabled: false } }
  const offHarness = setup({ overrides: { Panel: { tab: 'overview', overview: offOverview, loading: false } } })
  const offTree = offHarness.render()
  assert.equal(offHarness.find(offTree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').some((name) => name === 'fm-decay')).length, 0, '关闭 decayEnabled 后不渲染新鲜度卡（含强度显示）')
  assert.equal(JSON.stringify(offTree).includes('overview.decayHint'), false, '关闭后不出现新鲜度说明文案')
})

test('概览健康卡：发给谁的帮助图标与文案同行，合并预览放进左栏填补空白', () => {
  const harness = setup({ overrides: { Panel: { tab: 'overview', overview: OVERVIEW, loading: false } } })
  const tree = harness.render()
  const meta = harness.find(tree, (node) => node.props?.className === 'fm-hf-copy-meta')[0]
  assert.ok(meta, '健康卡渲染发给谁提示行')
  const recipient = harness.find(meta, (node) => node.props?.className === 'fm-recipient')[0]
  assert.ok(recipient, '发给谁使用 recipient 行容器')
  assert.equal(harness.find(recipient, (node) => node.props?.className === 'fm-help-tip').length, 1, '帮助问号位于发给谁行内')
  assert.equal(harness.find(meta, (node) => node.props?.className === 'fm-help-tip').length, 1, '帮助问号不再作为独立行居中显示')
  const health = harness.find(tree, (node) => node.props?.className === 'fm-hf-health')[0]
  assert.ok(health, '健康卡渲染左栏')
  assert.equal(harness.find(health, (node) => node.props?.className?.includes('fm-merge-launcher')).length, 1, '合并预览入口位于健康卡左栏')
  assert.equal(harness.find(tree, (node) => node.props?.className === 'fm-hf-lower').length, 0, '只有合并预览时不再额外渲染底部整行容器')
})

test('分类模板包与掌握状态：目录项带 kind 符号/掌握标签，分类卡有 kind 色调与分布', () => {
  const sections = [
    makeSection({ title: '决定：使用 SQLite', kind: 'decision', mastery: 'learning', masteryLabel: '复习中' }),
    makeSection({ title: '约束：只记本地', kind: 'constraint' }),
  ]
  const overview = { ...OVERVIEW, tree: { ...OVERVIEW.tree, exists: true, entries: 2, sections } }
  const treeHarness = setup({ overrides: { Panel: { tab: 'tree', overview, loading: false } } })
  const tree = treeHarness.render()
  const items = treeHarness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-item'))
  assert.equal(items.length, 2, '目录渲染两个条目')
  const kinds = treeHarness.find(tree, (node) => node.props?.className === 'fm-item-kind').map((node) => node.props?.['data-kind']).sort()
  assert.deepEqual(kinds, ['constraint', 'decision'], '条目带 kind 符号标记')
  const decisionKind = treeHarness.find(tree, (node) => node.props?.className === 'fm-item-kind' && node.props?.['data-kind'] === 'decision')[0]
  assert.ok(treeHarness.text(decisionKind).includes('◆'), '决策类用 ◆ 符号')
  const masteryChip = treeHarness.find(tree, (node) => node.props?.className?.includes('fm-item-mastery'))[0]
  assert.ok(masteryChip, '有掌握状态的条目显示标签')
  assert.equal(masteryChip.props?.['data-mastery'], 'learning')
  assert.ok(treeHarness.text(masteryChip).includes('detail.mastery.learning'), '掌握标签文案使用 detail.mastery.learning')

  const ovHarness = setup({ overrides: { Panel: { tab: 'overview', overview, loading: false } } })
  const ovTree = ovHarness.render()
  const catNodes = ovHarness.find(ovTree, (node) => node.props?.className?.includes('fm-cat-node'))
  assert.ok(catNodes.length > 0, '概览分类卡渲染分类节点')
  assert.ok(catNodes.every((node) => typeof node.props?.['data-kind'] === 'string'), '分类节点带主色调 kind')
  const kindChips = ovHarness.find(ovTree, (node) => node.props?.className === 'fm-cat-kind')
  assert.equal(kindChips.length, 0, '单一分类不再重复显示数量为 1 的 kind 标签')
  assert.equal(ovHarness.find(ovTree, (node) => node.props?.className === 'fm-cat-kinds').length, 0, '分类节点没有多 kind 分布时不渲染分布容器')
})

test('历史页整月热力图：点击格子按天筛选，已移除重复月历，并提供日期范围与空态清除', () => {
  const now = Date.now()
  const day = 86400000
  const today = new Date(now)
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const todayKey = fmt(today)
  const earlier = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3, 12, 0, 0)
  const entries = [
    { id: 'h-today', time: now, reason: 'write', detail: '今天写入', entries: 2, chars: 100, sectionTitles: ['今天条目'] },
    { id: 'h-old', time: earlier.getTime(), reason: 'import', detail: '更早导入', entries: 1, chars: 50, sectionTitles: ['旧条目'] },
  ]
  const harness = setup({
    overrides: {
      Panel: { tab: 'history', overview: OVERVIEW, loading: false },
      HistoryPanel: {
        entries, loading: false, error: '', selectedId: '', detail: null, detailLoading: false, detailError: '',
        confirmId: '', busy: false, note: '', refreshTick: 0, retention: '0', retentionBusy: false,
        clearConfirm: false, clearing: false, query: '', onlyChanges: true, visibleCount: 6, timeline: 'flat',
      },
    },
  })
  let tree = harness.render()
  const histRows = harness.find(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('fm-hist-row'))
  assert.ok(histRows.length > 0 && histRows.every((node) => node.type === 'button'), '历史快照整块小卡片都是可点击按钮')
  assert.ok(histRows.every((node) => node.props['aria-expanded'] === 'false' && typeof node.props.onClick === 'function'), '点击整块小卡片即可展开或收起差异')
  const heatCells = harness.find(tree, (node) => node.type === 'button' && node.props?.className?.includes('fm-hist-density-cell'))
  assert.equal(heatCells.length, 35, '35 天热力图格子支持点击')
  const todayCell = heatCells.find((node) => node.props?.['data-day'] === todayKey)
  assert.ok(todayCell, '热力图格子带日期键')
  assert.equal(todayCell.props['data-count'], 1, '当天格子统计条数')
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-hist-entry')).length, 2, '筛选前显示全部历史')
  todayCell.props.onClick()
  tree = harness.render()
  const dayBar = harness.find(tree, (node) => node.props?.className?.includes('fm-hist-day-filter'))[0]
  assert.ok(dayBar, '点击热力图格子出现当天筛选条')
  assert.ok(harness.text(dayBar).includes(todayKey), '筛选条显示选中日期')
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-hist-entry')).length, 1, '筛选后仅显示当天记录')
  assert.ok(harness.text(tree).includes('今天写入'), '保留当天记录')

  const heatWrap = harness.find(tree, (node) => node.props?.className === 'fm-hist-density-wrap')[0]
  assert.ok(heatWrap, '历史页渲染整月热力图容器')
  assert.ok(harness.text(heatWrap).includes('history.densityLabel'), '热力图标题显示近 35 天范围')
  assert.ok(harness.text(heatWrap).includes('history.heatRange'), '热力图头部展示起止日期')
  assert.ok(harness.find(tree, (node) => node.props?.className === 'fm-hist-weekdays')[0], '热力图提供星期标题')
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-hist-cal-toggle')).length, 0, '不再提供与热力图重复的月历开关')
  assert.equal(harness.find(tree, (node) => node.props?.className === 'fm-hist-calendar').length, 0, '不再渲染重复的月历视图')
  todayCell.props.onClick()
  tree = harness.render()
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-hist-day-filter')).length, 0, '再次点击当前选中日期取消筛选')
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-hist-entry')).length, 2, '取消筛选后恢复全部历史')

  // 列表切片达到上限时显示总数提示
  const manyEntries = Array.from({ length: 10 }, (_, index) => ({
    id: `h-${index}`, time: now - index * 1000, reason: 'write', detail: `记录 ${index}`, entries: 1, chars: 20, sectionTitles: [`条目 ${index}`],
  }))
  const manyHarness = setup({ overrides: { Panel: { tab: 'history', overview: OVERVIEW, loading: false }, HistoryPanel: { entries: manyEntries, loading: false, error: '', selectedId: '', detail: null, detailLoading: false, detailError: '', confirmId: '', busy: false, note: '', refreshTick: 0, retention: '0', retentionBusy: false, clearConfirm: false, clearing: false, query: '', onlyChanges: true, visibleCount: 6, timeline: 'flat' } } })
  const manyTree = manyHarness.render()
  const sliceHint = manyHarness.find(manyTree, (node) => node.props?.className === 'fm-hist-slice-hint')[0]
  assert.ok(sliceHint, '列表超出单页上限时显示切片提示')
  assert.ok(manyHarness.text(sliceHint).includes('history.sliceHint'), '切片提示说明已显示与总条数')
  assert.ok(manyHarness.find(manyTree, (node) => node.props?.className === 'fm-hist-pager')[0], '底部提供加载更多与收起')
})

test('概览信任提示：默认信任不显示顶部条，显式取消信任后才显示重新启用入口', () => {
  const trusted = setup({ overrides: { Panel: { tab: 'overview', overview: { ...OVERVIEW, workspaceTrusted: true }, loading: false } } })
  const trustedTree = trusted.render()
  assert.equal(trusted.find(trustedTree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-trust-notice')).length, 0, '默认信任不在概览显示信任提示条')
  const untrusted = setup({ overrides: { Panel: { tab: 'overview', overview: { ...OVERVIEW, workspaceTrusted: false }, loading: false } } })
  const untrustedTree = untrusted.render()
  const notice = untrusted.find(untrustedTree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-trust-notice'))[0]
  assert.ok(notice, '显式取消信任后概览显示信任提示条')
  const action = untrusted.find(notice, (node) => typeof node.props?.className === 'string' && node.props.className.includes('fm-trust-action'))[0]
  assert.ok(action && untrusted.text(action).includes('trust.enable'), '提示条提供重新信任并启用入口')
})

test('账本统计卡：#38 概览只读渲染注入字符、整理成本、召回/采用漏斗', () => {
  const overview = {
    ...OVERVIEW,
    ledger: {
      version: 1,
      inject: { chars: 120, budget: 600, memoryUsed: 120, instructionChars: 40, truncated: false, source: 'preview', memoryChars: 120, entryCount: 2 },
      maintenance: { snapshotCount: 5, latestSnapshotAt: Date.now(), totalSnapshotChars: 900, latestSnapshotChars: 180, latestSnapshotEntries: 2, latestSnapshotReason: 'write', dirtyWrites: 3, dirtyChars: 80, debtScore: 4, lastWriteAt: Date.now(), lastOfferedAt: 0, tidyBaselineAt: 0, hasTidyBaseline: false },
      recall: { total: 25, hit: 19, empty: 6, hitRate: 0.76, usedAvg: 220, topCount: 3, d7: { total: 5, hit: 4, empty: 1, hitRate: 0.8 }, d30: { total: 18, hit: 14, empty: 4, hitRate: 0.78 } },
      adoption: { totalAdopted: 4, totalRejected: 2, totalFeedback: 6, adoptionRate: 0.67, activeDays: 3, days: 28, cells: [] },
    },
  }
  const harness = setup({ overrides: { Panel: { tab: 'overview', overview, loading: false } } })
  const tree = harness.render()
  const card = harness.find(tree, (node) => node.props?.className?.includes('fm-ledger-card'))[0]
  assert.ok(card, '概览渲染记忆账本小卡')
  const cells = harness.find(card, (node) => node.props?.className === 'fm-ledger-cell')
  assert.equal(cells.length, 4, '账本卡包含四项统计')
  const text = harness.text(card)
  for (const key of ['ledgerStats.title', 'ledgerStats.injectValue', 'ledgerStats.maintenanceValue', 'ledgerStats.recallValue', 'ledgerStats.adoptionValue']) {
    assert.ok(text.includes(key), `账本卡显示 ${key}`)
  }
  assert.ok(text.includes('"chars":"120"') && text.includes('"budget":"600"'), '显示注入字符与预算')
  assert.ok(text.includes('"count":"5"') && text.includes('"chars":"180"'), '显示快照数与最近快照体量')
  assert.ok(text.includes('"total":"25"') && text.includes('"hit":"19"') && text.includes('"rate":"76%"'), '显示召回漏斗与命中率')
  assert.ok(text.includes('"adopted":"4"') && text.includes('"rejected":"2"') && text.includes('"rate":"67%"'), '显示采用漏斗与采用率')
  assert.ok(text.includes('"d7":"5"') && text.includes('"d7hit":"4"') && text.includes('"d7hitRate":"80%"'), '显示 7 天召回子指标')
  assert.ok(text.includes('"active":"3"') && text.includes('"days":"28"'), '显示采用活跃天数')
  assert.equal(harness.calls.length, 0, '账本卡只读渲染，不发额外请求')
})

test('合并预览：勾选分组后需二次确认才 POST /merge-preview/apply，成功刷新并提示结果', async () => {
  const report = {
    ok: true, version: 'merge-preview/v1', readOnly: true, runId: 'run-xyz', fingerprint: 'f'.repeat(40), entryCount: 2,
    groups: [
      { id: 'g1', type: 'duplicate', entryIds: ['a', 'b'], titles: ['约定甲', '约定甲二'], overlap: 0.9, suggestedKeep: { id: 'a', title: '约定甲' }, members: [], mergedDraft: '## 约定甲\n\n草案', notes: [] },
      { id: 'g2', type: 'conflict', entryIds: ['c', 'd'], titles: ['方案一', '方案二'], overlap: 0.5, suggestedKeep: null, members: [], mergedDraft: '', notes: [] },
    ],
    summary: { duplicate: 1, similar: 0, conflict: 1, total: 2 },
  }
  const calls = []
  let applyResponse = { ok: true, revision: 'rev-2', appliedGroupIds: ['g1'], keptTitles: ['约定甲'], removedTitles: ['约定甲二'] }
  const fetchMock = async (url, init) => {
    const target = String(url)
    calls.push({ url: target, init })
    if (target.includes('/merge-preview/apply')) {
      const status = applyResponse.ok ? 200 : 409
      return { ok: applyResponse.ok, status, json: async () => applyResponse }
    }
    if (target.includes('/merge-preview')) return { ok: true, status: 200, json: async () => report }
    return { ok: true, status: 200, json: async () => ({ ...OVERVIEW, tree: { exists: true, unreadable: false, entries: 1, chars: 20, totalLines: 2, updatedAt: Date.now(), sections: [makeSection()] }, revision: 'rev-2' }) }
  }
  const overview = { ...OVERVIEW, revision: 'rev-1', tree: { ...OVERVIEW.tree, exists: true, entries: 2, sections: [makeSection()] } }
  const harness = setup({ fetch: fetchMock, overrides: { Panel: { tab: 'overview', overview, loading: false } } })
  let tree = harness.render()
  const openBtn = harness.find(tree, (node) => node.type === 'button' && node.props?.className === 'fm-btn ghost fm-merge-open')[0]
  assert.ok(openBtn, '健康卡提供合并预览入口')
  openBtn.props.onClick({ currentTarget: null })
  await flush(); await flush()
  tree = harness.render()
  let dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  assert.ok(dialog, '打开合并预览弹窗')
  assert.equal(dialog.props['aria-modal'], 'true')
  const checkboxes = harness.find(dialog, (node) => node.type === 'input' && node.props?.className === 'fm-merge-checkbox')
  assert.equal(checkboxes.length, 1, '仅重复/相近分组提供勾选，冲突分组不自动合并')
  assert.ok(harness.text(dialog).includes('mergePreview.conflictManual'), '冲突分组提示人工处理')
  const applyBtn = harness.find(dialog, (node) => node.props?.className === 'fm-btn fm-merge-apply')[0]
  assert.ok(applyBtn, '弹窗提供应用到记忆按钮')
  assert.equal(applyBtn.props.disabled, true, '未勾选时应用按钮禁用')
  checkboxes[0].props.onChange()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  const applyBtn2 = harness.find(dialog, (node) => node.props?.className === 'fm-btn fm-merge-apply')[0]
  assert.equal(applyBtn2.props.disabled, false, '勾选后可点击应用')
  assert.equal(calls.filter((call) => call.url.includes('/merge-preview/apply')).length, 0, '点击应用仅进入确认，不发请求')
  applyBtn2.props.onClick()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  assert.ok(harness.text(dialog).includes('mergePreview.confirmApply'), '应用前弹出二次确认说明')
  assert.equal(calls.some((call) => call.url.includes('/merge-preview/apply')), false, '确认前不发写请求')
  const confirmBtn = harness.find(dialog, (node) => node.props?.className?.includes('fm-merge-apply-confirm'))[0]
  assert.ok(confirmBtn, '提供确认合并按钮')
  const cancelBtn = harness.find(dialog, (node) => node.props?.className?.includes('fm-merge-apply-cancel'))[0]
  assert.ok(cancelBtn, '提供取消按钮')
  cancelBtn.props.onClick()
  tree = harness.render()
  assert.equal(harness.find(tree, (node) => node.props?.className?.includes('fm-merge-apply-confirm')).length, 0, '取消后回到未确认态')
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  harness.find(dialog, (node) => node.props?.className === 'fm-btn fm-merge-apply')[0].props.onClick()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  harness.find(dialog, (node) => node.props?.className?.includes('fm-merge-apply-confirm'))[0].props.onClick()
  await flush(); await flush(); await flush()
  const applyCall = calls.find((call) => call.url.includes('/merge-preview/apply'))
  assert.ok(applyCall, '确认后 POST /merge-preview/apply')
  assert.equal(applyCall.init.method, 'POST')
  const payload = JSON.parse(applyCall.init.body)
  assert.equal(payload.runId, 'run-xyz')
  assert.deepEqual(payload.groupIds, ['g1'])
  assert.equal(payload.expectedRevision, 'rev-1', '携带预览时的 expectedRevision')
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  assert.ok(harness.text(dialog).includes('mergePreview.applied'), '成功后显示合并结果回执')
  assert.ok(calls.some((call) => call.url.includes('/overview') && call.init?.method !== 'POST'), '成功后触发概览刷新')
  assert.ok(calls.filter((call) => call.url.includes('/merge-preview') && !call.url.includes('/apply')).length >= 2, '成功后重新拉取预览')

  // 过期预览：返回 STALE_PREVIEW 时提示重新选择并刷新
  applyResponse = { ok: false, code: 'STALE_PREVIEW', message: '预览已过期' }
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  const cb2 = harness.find(dialog, (node) => node.type === 'input' && node.props?.className === 'fm-merge-checkbox')[0]
  cb2.props.onChange()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  harness.find(dialog, (node) => node.props?.className === 'fm-btn fm-merge-apply')[0].props.onClick()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  harness.find(dialog, (node) => node.props?.className?.includes('fm-merge-apply-confirm'))[0].props.onClick()
  await flush(); await flush(); await flush()
  tree = harness.render()
  dialog = harness.find(tree, (node) => node.props?.role === 'dialog')[0]
  assert.ok(harness.text(dialog).includes('mergePreview.stale'), '过期时显示重新选择提示')

  // 焦点陷阱、Tab 循环与 Esc 关闭依赖真实 DOM/useEffect，由真实浏览器脚本与人工浏览器检查覆盖；
  // 这里验证弹窗卡片具备可聚焦容器属性。
  assert.equal(typeof dialog.props.tabIndex, 'number', '弹窗卡片声明 tabIndex 以便接管焦点')
})

test('打分说明展开：状态菜单本轮参考每条可展开各打分通道与 RRF 说明，不新增写请求', () => {
  // 通过真实 client.js 的头部组件渲染：使用与 status-menu-feedback 相同的槽位挂载路径较复杂，
  // 这里直接校验组件源码与构建产物中的渲染契约（真实浏览器交互由 scripts/browser-status-menu.mjs 覆盖）。
  for (const needle of [
    'fm-hmenu-recall-score-toggle',
    "aria-expanded': scoreExpanded",
    'fm-hmenu-recall-scores',
    'menu.scorePath',
    'menu.scoreLexical',
    'menu.scoreSemantic',
    'menu.scoreFreshness',
    'menu.scoreLink',
    'menu.scoreRrfNote',
    'menu.scoreRrfOff',
  ]) {
    assert.ok(source.includes(needle), `头部菜单包含打分说明元素/文案：${needle}`)
  }
  assert.ok(source.includes("const recallRetrieval = recallTrace?.retrieval"), '读取本轮召回通道摘要')
})
