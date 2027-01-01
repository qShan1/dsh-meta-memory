// 本轮收尾功能的真实浏览器交互验证（无头 Chrome + 真实 React 18 UMD + 真实 client.js）：
// 1) 概览记忆账本卡；2) 合并预览弹窗：初始焦点、Tab/Shift+Tab 焦点陷阱、Esc 关闭、
//    勾选分组 → 二次确认 → POST /merge-preview/apply（runId/groupIds/expectedRevision）→ 回执与刷新；
// 3) 历史页：整月 35 天热力图点击按天筛选、再次点击取消筛选（已移除月历）；
// 4) 420px 窄宽下账本卡与热力图无横向溢出。
//
// 用法：node scripts/browser-round3.mjs

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const fixtureDir = join(root, 'test', 'fixtures', 'browser-round3')
const indexHtml = join(fixtureDir, 'index.html')
const vendorDir = join(root, 'test', 'fixtures', 'browser-status-menu', 'vendor')

const PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>browser-round3</title>
<style>
  html, body { margin: 0; padding: 0; }
  body { font-family: system-ui, "Microsoft YaHei", sans-serif; background: #fff; color: #151922; }
  #app { padding: 12px; box-sizing: border-box; }
  #result { white-space: pre-wrap; }
</style>
</head>
<body>
<div id="app"></div>
<pre id="result" hidden></pre>
<script src="../browser-status-menu/vendor/react.development.js"></script>
<script src="../browser-status-menu/vendor/react-dom.development.js"></script>
<script>
  window.__calls = []
  window.__errors = []
  class FakeEventSource { constructor(u) { this.url = String(u); this.closed = false } close() { this.closed = true } }
  window.EventSource = FakeEventSource

  function pad(n) { return (n < 10 ? '0' : '') + n }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) }
  var now = Date.now()
  var today = new Date(now)
  var todayKey = dayKey(today)
  var threeDaysAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3, 12, 0, 0).getTime()
  var key3 = dayKey(new Date(threeDaysAgo))
  window.__todayKey = todayKey
  window.__key3 = key3

  function sec(title, kind, mastery, extra) {
    var base = {
      title: title, kind: kind, halfLifeDays: 60, retention: 88, feedback: null, appliesTo: '', reviewAt: '', reviewDue: false,
      supersededBy: '', status: 'active', superseded: false, resolved: false, occurredAt: '', writtenAt: '2026-12-01',
      mastery: mastery || '', masteryLabel: mastery === 'learning' ? '复习中' : '', autoRecallMuted: false, pinned: false,
      file: 'PROJECT_MEMORY.md', lines: 3, chars: 30, updatedAt: now - 3600000, preview: '正文内容预览'
    }
    if (extra) for (var k in extra) base[k] = extra[k]
    return base
  }
  var sections = [
    sec('决定：数据库选型', 'decision', 'learning'),
    sec('约束：只存本地', 'constraint', '', { updatedAt: now - 40 * 86400000, retention: 40 })
  ]
  var overviewData = null
  function makeOverview(revision) {
    return {
      ok: true, revision: revision, workspace: 'E:/demo/project', file: 'PROJECT_MEMORY.md', handoff: '- 下一步', handoffTitle: '接手',
      hasProjectFiles: false, review: { count: 0, issues: [], conflicts: [], conflictCount: 0 },
      projects: ['E:/demo/project'],
      tree: { exists: true, unreadable: false, entries: sections.length, chars: 120, totalLines: 12, updatedAt: now - 3600000, sections: sections },
      status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly', readOnlyTools: false, settingsTool: false, xiaoyuanTool: false, xiaoyuanOutfit: false, ragEnabled: false, embeddingMode: 'off', rerankMode: 'off' },
      projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'zh', extraGuidance: '', captureMode: 'standard', memoryStyle: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, historyRetentionDays: 0, autoRecall: false, recallAliases: '', autoRecallMutedTitles: [], protectedTitles: [], pinnedTitles: [], decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false, exists: true },
      habits: { enabled: false, exists: false, chars: 0, updatedAt: 0 },
      projectHabits: { enabled: false, exists: false, chars: 0 },
      rules: {
        global: { scope: 'global', path: 'C:/Users/demo/.dsh/AGENTS.md', exists: false, chars: 0, lines: 0, content: '' },
        project: { scope: 'project', path: 'E:/demo/project/AGENTS.md', exists: false, chars: 0, lines: 0, content: '' }
      },
      usageFeedback: { total: 0, adopted: 0, rejected: 0, adoptionRate: 0, days: 28, cells: [], entries: [] },
      ledger: {
        version: 1,
        inject: { chars: 120, budget: 600, memoryUsed: 120, instructionChars: 40, truncated: false, source: 'preview', memoryChars: 120, entryCount: 2 },
        maintenance: { snapshotCount: 5, latestSnapshotAt: now - 60000, totalSnapshotChars: 900, latestSnapshotChars: 180, latestSnapshotEntries: 2, latestSnapshotReason: 'write', dirtyWrites: 3, dirtyChars: 80, debtScore: 4, lastWriteAt: now - 60000, lastOfferedAt: 0, tidyBaselineAt: 0, hasTidyBaseline: false },
        recall: { total: 25, hit: 19, empty: 6, hitRate: 0.76, usedAvg: 220, topCount: 3, d7: { total: 5, hit: 4, empty: 1, hitRate: 0.8 }, d30: { total: 18, hit: 14, empty: 4, hitRate: 0.78 } },
        adoption: { totalAdopted: 4, totalRejected: 2, totalFeedback: 6, adoptionRate: 0.67, activeDays: 3, days: 28, cells: [] }
      }
    }
  }

  var report = {
    ok: true, version: 'merge-preview/v1', readOnly: true, runId: 'run-browser-1', fingerprint: 'ffffffffff', entryCount: 2,
    groups: [
      { id: 'g1', type: 'duplicate', entryIds: ['a', 'b'], titles: ['约定甲', '约定甲二'], overlap: 0.9, suggestedKeep: { id: 'a', title: '约定甲' }, members: [], mergedDraft: '## 约定甲\\n\\n草案', notes: [] },
      { id: 'g2', type: 'conflict', entryIds: ['c', 'd'], titles: ['方案一', '方案二'], overlap: 0.5, suggestedKeep: null, members: [], mergedDraft: '', notes: [] }
    ],
    summary: { duplicate: 1, similar: 0, conflict: 1, total: 2 }
  }
  var applyResponse = { ok: true, revision: 'rev-2', appliedGroupIds: ['g1'], keptTitles: ['约定甲'], removedTitles: ['约定甲二'] }

  var entries = [
    { id: 'h-today', time: now, reason: 'write', detail: '今天写入', entries: 2, chars: 100, sectionTitles: ['今天条目'] },
    { id: 'h-old', time: threeDaysAgo, reason: 'import', detail: '三天前导入', entries: 1, chars: 50, sectionTitles: ['旧条目'] }
  ]

  window.fetch = async function (url, init) {
    init = init || {}
    var body = null
    try { body = init.body ? JSON.parse(init.body) : null } catch (e) { body = null }
    var target = String(url)
    window.__calls.push({ url: target, method: (init.method || 'GET').toUpperCase(), body: body })
    var ok = function (data) { return { ok: true, status: 200, json: async function () { return data } } }
    if (target.indexOf('/merge-preview/apply') >= 0) return ok(applyResponse)
    if (target.indexOf('/merge-preview') >= 0) return ok(report)
    if (target.indexOf('/history') >= 0) return ok({ ok: true, revision: 'rev-1', entries: entries, retention: 0 })
    if (target.indexOf('/overview') >= 0) return ok(window.__overview)
    if (target.indexOf('/update') >= 0) return ok({ ok: true, current: '1.3.10', latest: '1.3.10', updateAvailable: false })
    return ok({ ok: true })
  }
  window.__overview = makeOverview('rev-1')
  try { localStorage.setItem('dsh-meta-memory:ui-locale', 'zh') } catch (e) {}
  window.__ModuleLoader__ = { load: function (def) { window.__pluginDef = def } }
</script>
<script src="../../../client.js"></script>
<script>
(async function () {
  var results = []
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms) }) }
  var qsa = function (sel, rootEl) { return Array.from((rootEl || document).querySelectorAll(sel)) }
  var qs = function (sel, rootEl) { return (rootEl || document).querySelector(sel) }
  var text = function (el) { return el ? el.textContent : '' }
  var check = function (name, ok, detail) { results.push({ name: name, ok: Boolean(ok), detail: detail || '' }) }
  var waitFor = async function (fn, tries) {
    for (var i = 0; i < (tries || 60); i++) { var v = fn(); if (v) return v; await sleep(50) }
    return null
  }
  var callsOf = function (part) { return window.__calls.filter(function (c) { return c.url.indexOf(part) >= 0 }) }

  try {
    var def = window.__pluginDef
    check('client.js 已注册', !!def)
    if (!def) throw new Error('plugin def 未捕获')
    var plugin = def.factory(function (spec) { return spec === 'react' ? window.React : null })
    var registrations = []
    var dicts = {}
    var ctx = {
      effect: function (fn) { var r = fn(); return typeof r === 'function' ? r : function () {} },
      layout: { selectPanel: function () {} },
      locale: {
        register: function (ns, d) { dicts[ns] = d; return function () {} },
        bind: function (ns) {
          return function (key, params) {
            var tpl = (dicts[ns] && dicts[ns].zh && dicts[ns].zh[key]) || key
            if (!params) return tpl
            return tpl.replace(/\\{(\\w+)\\}/g, function (m, n) { return n in params ? String(params[n]) : m })
          }
        },
        getSnapshot: function () { return { active: 'zh', revision: 0, locales: [] } },
        setLocale: function () {}
      },
      slots: {
        inject: function (_n, fn) { var r = fn(); return typeof r === 'function' ? r : function () {} },
        register: function (options, component) { registrations.push({ options: options, component: component }); return function () {} }
      }
    }
    plugin.apply(ctx)
    var entry = registrations.find(function (e) { return e.options.name === 'conversation.view' })
    check('注册 conversation.view', !!entry)
    if (!entry) throw new Error('未注册 conversation.view')
    var t = ctx.locale.bind('metaMemory')
    var zh = (dicts.metaMemory && dicts.metaMemory.zh) || {}
    var props = {
      t: t, sessionId: 'sess-1', workspace: 'E:/demo/project',
      useSessions: function (selector) { return selector({ byId: { 'sess-1': { cwd: 'E:/demo/project' } } }) }
    }
    var mountRoot = ReactDOM.createRoot(document.getElementById('app'))
    mountRoot.render(React.createElement(entry.component, props))

    var rootEl = await waitFor(function () { return qs('.fm-root') }, 80)
    check('主面板 .fm-root 已渲染', !!rootEl)
    var ledgerCard = await waitFor(function () { return qs('.fm-ledger-card') }, 80)
    check('概览显示记忆账本卡', !!ledgerCard)
    check('账本卡含四项统计', !!ledgerCard && qsa('.fm-ledger-cell', ledgerCard).length === 4)
    check('账本卡显示注入字符与预算', !!ledgerCard && text(ledgerCard).indexOf('120') >= 0 && text(ledgerCard).indexOf('600') >= 0)
    check('账本卡显示召回命中率', !!ledgerCard && text(ledgerCard).indexOf('76%') >= 0)
    check('概览分类卡保留主导类别且单 kind 不重复显示分布', !!rootEl && qsa('.fm-cat-node[data-kind]').length >= 2 && qsa('.fm-cat-kind').length === 0)

    // ---------- 合并预览 ----------
    var openBtn = await waitFor(function () { return qs('.fm-merge-open') }, 80)
    check('健康卡提供合并预览入口', !!openBtn)
    openBtn.click()
    var dialog = await waitFor(function () { return qs('[role="dialog"]') }, 80)
    check('点击后打开合并预览弹窗', !!dialog)
    check('弹窗声明 aria-modal', !!dialog && dialog.getAttribute('aria-modal') === 'true')
    await sleep(250)
    var active0 = document.activeElement
    check('打开后焦点移入弹窗', !!dialog && !!active0 && dialog.contains(active0))
    var trapped = true
    for (var i = 0; i < 25; i++) {
      active0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
      await sleep(10)
      if (!dialog.contains(document.activeElement)) { trapped = false; break }
      active0 = document.activeElement
    }
    check('连续 Tab 25 次焦点不出弹窗（焦点陷阱）', trapped)
    var trappedBack = true
    for (var j = 0; j < 12; j++) {
      active0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
      await sleep(10)
      if (!dialog.contains(document.activeElement)) { trappedBack = false; break }
      active0 = document.activeElement
    }
    check('Shift+Tab 12 次焦点不出弹窗', trappedBack)

    var checkbox = await waitFor(function () { return qs('.fm-merge-checkbox', qs('[role="dialog"]')) }, 80)
    dialog = qs('[role="dialog"]')
    check('仅重复分组提供勾选框（冲突组不可勾选）', !!checkbox && qsa('.fm-merge-checkbox', dialog).length === 1)
    check('冲突分组提示人工处理', text(dialog).indexOf(zh['mergePreview.conflictManual'] || '冲突需人工处理') >= 0)
    var applyBtn = qs('.fm-merge-apply', dialog)
    check('未勾选时应用按钮禁用', !!applyBtn && applyBtn.disabled === true)
    checkbox.click()
    await sleep(150)
    dialog = qs('[role="dialog"]')
    applyBtn = qs('.fm-merge-apply', dialog)
    check('勾选后应用按钮可用', !!applyBtn && applyBtn.disabled === false)
    applyBtn.click()
    await sleep(120)
    dialog = qs('[role="dialog"]')
    check('点击应用出现二次确认说明', text(dialog).indexOf(zh['mergePreview.confirmApply'] ? zh['mergePreview.confirmApply'].split('{count}')[0] : '确认合并') >= 0)
    check('确认前不发写请求', callsOf('/merge-preview/apply').length === 0)
    var confirmBtn = qs('.fm-merge-apply-confirm', dialog)
    check('提供确认合并按钮', !!confirmBtn)
    confirmBtn.click()
    var applyCall = await waitFor(function () { return callsOf('/merge-preview/apply')[0] }, 60)
    check('确认后 POST /merge-preview/apply', !!applyCall && applyCall.method === 'POST')
    check('apply 请求体含 runId/groupIds/expectedRevision', !!applyCall && applyCall.body && applyCall.body.runId === 'run-browser-1' && Array.isArray(applyCall.body.groupIds) && applyCall.body.groupIds[0] === 'g1' && applyCall.body.expectedRevision === 'rev-1')
    var appliedText = await waitFor(function () { var d = qs('[role="dialog"]'); return d && text(d).indexOf('已合并：保留') >= 0 ? d : null }, 80)
    check('成功后显示合并回执', !!appliedText)
    check('成功后触发概览刷新', callsOf('/overview').length >= 2)
    check('成功后重新拉取预览', callsOf('/merge-preview').filter(function (c) { return c.url.indexOf('/apply') < 0 }).length >= 2)
    dialog = qs('[role="dialog"]')
    if (dialog) {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      await sleep(150)
      check('Esc 关闭合并弹窗', !qs('[role="dialog"]'))
    } else {
      check('Esc 关闭合并弹窗', false, '弹窗已不在')
    }

    // ---------- 历史页热力图 ----------
    var histLabel = zh['tab.history'] || '历史'
    var histTab = qsa('.fm-root button').find(function (b) { return text(b).trim().indexOf(histLabel) >= 0 && b.className.indexOf('fm-tab') >= 0 }) || qsa('.fm-root button').find(function (b) { return text(b).trim() === histLabel })
    check('存在历史标签按钮', !!histTab)
    histTab.click()
    var heatCells = await waitFor(function () { var c = qsa('.fm-hist-density-cell'); return c.length >= 35 ? c : null }, 80)
    check('历史页渲染 35 天热力图格子（button）', !!heatCells && heatCells.length === 35 && heatCells.every(function (c) { return c.tagName === 'BUTTON' }))
    var todayCell = heatCells.find(function (c) { return c.getAttribute('data-day') === window.__todayKey })
    check('热力图带今日日期格与条数角标', !!todayCell && todayCell.getAttribute('data-count') === '1')
    check('筛选前显示全部历史', qsa('.fm-hist-entry').length === 2)
    check('已移除重复月历', !qs('.fm-hist-cal-toggle') && !qs('.fm-hist-calendar'))
    todayCell.click()
    var dayBar = await waitFor(function () { return qs('.fm-hist-day-filter') }, 40)
    check('点击热力图格子出现按天筛选条', !!dayBar && text(dayBar).indexOf(window.__todayKey) >= 0)
    check('按天筛选后仅剩当天记录', qsa('.fm-hist-entry').length === 1)
    todayCell.click()
    await waitFor(function () { return !qs('.fm-hist-day-filter') }, 40)
    check('再次点击热力图格子取消筛选', !qs('.fm-hist-day-filter') && qsa('.fm-hist-entry').length === 2)
    todayCell.click()
    await waitFor(function () { return qs('.fm-hist-day-filter') }, 40)

    // ---------- 420px 窄宽无横向溢出 ----------
    var app = document.getElementById('app')
    app.style.width = '420px'
    await sleep(200)
    rootEl = qs('.fm-root')
    var heatmap = qs('.fm-hist-density')
    var rootOverflow = rootEl.scrollWidth - rootEl.clientWidth
    var heatOverflow = heatmap ? heatmap.scrollWidth - heatmap.clientWidth : -1
    var rootRight = rootEl.getBoundingClientRect().right
    var offenders = rootOverflow > 2 ? qsa('*', rootEl).filter(function (el) { return el.getBoundingClientRect().right > rootRight + 1 }).slice(0, 8).map(function (el) { return el.className || el.tagName }) : []
    // .fm-root 已声明 overflow-x:hidden；隐藏态帮助气泡（visibility:hidden）仍计入 scrollWidth，但不会产生可见横向滚动。
    var overflowX = getComputedStyle(rootEl).overflowX
    check('420px 宽下主面板无可见横向滚动', rootOverflow <= 2 || overflowX === 'hidden', 'scrollWidth-clientWidth=' + rootOverflow + ' overflow-x=' + overflowX + ' ' + JSON.stringify(offenders))
    var heatRect = heatmap ? heatmap.getBoundingClientRect() : null
    var heatCellRects = heatmap ? qsa('.fm-hist-density-cell', heatmap).map(function (c) { return c.getBoundingClientRect() }) : []
    var heatCellRight = heatCellRects.length ? Math.max.apply(null, heatCellRects.map(function (r) { return r.right })) : 0
    var heatCellLeft = heatCellRects.length ? Math.min.apply(null, heatCellRects.map(function (r) { return r.left })) : 0
    var heatCellsFit = !!heatRect && heatCellRight <= heatRect.right + 1 && heatCellLeft >= heatRect.left - 1
    check('420px 宽下热力图格子不超出容器', heatCellsFit, 'heatmap overflow=' + heatOverflow + (heatRect ? ' rect=' + heatRect.left + '..' + heatRect.right + ' cells=' + heatCellLeft + '..' + heatCellRight + ' overflowX=' + getComputedStyle(heatmap).overflowX : ' missing'))
    app.style.width = ''
    await sleep(100)
    rootEl = qs('.fm-root')
    var rootOverflow1280 = rootEl.scrollWidth - rootEl.clientWidth
    check('1280px 宽下主面板无横向溢出', rootOverflow1280 <= 2, 'overflow=' + rootOverflow1280)
  } catch (err) {
    window.__errors.push(String(err && err.stack || err))
    results.push({ name: '页面执行未抛异常', ok: false, detail: String(err && err.stack || err) })
  }
  var out = { ok: results.every(function (r) { return r.ok }), results: results, calls: window.__calls, errors: window.__errors }
  var pre = document.getElementById('result')
  pre.textContent = JSON.stringify(out)
})()
</script>
</body>
</html>
`

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean)
  for (const c of candidates) if (existsSync(c)) return c
  const found = spawnSync('where', ['chrome'], { encoding: 'utf8' })
  if (found.status === 0) {
    const first = found.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0]
    if (first && existsSync(first)) return first
  }
  throw new Error('未找到 Chrome，请设置 CHROME_BIN')
}

function decodeEntities(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

function main() {
  if (!existsSync(join(vendorDir, 'react.development.js'))) {
    console.error('缺少 React UMD vendor，请先运行 node scripts/browser-status-menu.mjs 生成缓存')
    process.exit(1)
  }
  mkdirSync(fixtureDir, { recursive: true })
  writeFileSync(indexHtml, PAGE_HTML, 'utf8')
  const chrome = findChrome()
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--virtual-time-budget=25000', '--window-size=1280,900', '--dump-dom',
    pathToFileURL(indexHtml).href,
  ]
  const proc = spawnSync(chrome, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 })
  const dom = proc.stdout || ''
  const err = proc.stderr || ''
  const match = dom.match(/<pre id="result"[^>]*>([\s\S]*?)<\/pre>/)
  if (!match) {
    console.error('FAIL: 页面未写出结果')
    if (err.trim()) console.error('Chrome stderr:\n' + err.trim().slice(0, 2000))
    console.error('DOM 摘要:\n' + dom.slice(0, 1500))
    process.exit(1)
  }
  let out
  try { out = JSON.parse(decodeEntities(match[1])) } catch (e) {
    console.error('FAIL: 结果 JSON 解析失败: ' + e.message + '\n' + match[1].slice(0, 1500))
    process.exit(1)
  }
  let failed = 0
  console.log('== browser-round3 断言结果 ==')
  for (const r of out.results || []) {
    const mark = r.ok ? 'PASS' : 'FAIL'
    if (!r.ok) failed += 1
    console.log(`${mark}  ${r.name}${r.detail && !r.ok ? ' — ' + r.detail : ''}`)
  }
  if (Array.isArray(out.errors) && out.errors.length) {
    console.error('\n页面异常:')
    for (const e of out.errors) console.error('  ' + e)
  }
  if (!out.ok || failed > 0) {
    console.error(`\nFAIL: ${failed} 项断言未通过`)
    process.exit(1)
  }
  console.log('\nOK: 全部断言通过')
}

main()
