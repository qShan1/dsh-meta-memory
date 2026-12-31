// 浏览器真实环境冒烟验证：真实 React 18 UMD + 真实仓库根 client.js，无头 Chrome 驱动
// 右上角「元记忆」状态菜单：展开 → 本轮参考条目 → 采用 / 未采用反馈，断言 POST 请求、按钮态与回执。
//
// 用法：node scripts/browser-status-menu.mjs
// 退出码 0 仅当全部断言通过；失败时打印页面结果与 DOM 摘要便于排查。
//
// 说明：
// - React UMD 缺省时自动 `npm pack react@18 react-dom@18` 到临时目录取出，缓存在 fixture/vendor/；
//   不执行 npm install，不改 package.json，不写入仓库依赖。
// - fixture 页面通过 window.__ModuleLoader__.load({ id, factory }) 加载真实 client.js，
//   factory 收到的 require 垫片把 'react' 映射到页面内真实 React 18。

import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  copyFileSync,
  mkdtempSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const fixtureDir = join(root, 'test', 'fixtures', 'browser-status-menu')
const vendorDir = join(fixtureDir, 'vendor')
const indexHtml = join(fixtureDir, 'index.html')
const clientJsPath = join(root, 'client.js')

const VENDOR_FILES = ['react.development.js', 'react-dom.development.js']

// ---------- 1. vendor：React 18 UMD 离线缓存 ----------

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function ensureVendor() {
  if (VENDOR_FILES.every((name) => existsSync(join(vendorDir, name)))) return
  mkdirSync(vendorDir, { recursive: true })
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-browser-status-'))
  try {
    const packed = execFileSync(NPM, ['pack', 'react@18', 'react-dom@18', '--pack-destination', tmp], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: true,
    })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
    for (const tgz of packed) {
      execFileSync('tar', ['-xzf', join(tmp, tgz), '-C', tmp], { stdio: ['ignore', 'ignore', 'ignore'] })
    }
    const found = {}
    for (const entry of readdirSync(tmp)) {
      const pkgDir = join(tmp, entry)
      const r = join(pkgDir, 'umd', 'react.development.js')
      const d = join(pkgDir, 'umd', 'react-dom.development.js')
      if (existsSync(r)) found['react.development.js'] = r
      if (existsSync(d)) found['react-dom.development.js'] = d
    }
    for (const name of VENDOR_FILES) {
      if (!found[name]) throw new Error(`未从 npm 包取出 ${name}`)
      copyFileSync(found[name], join(vendorDir, name))
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------- 2. fixture 页面 ----------

const PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>browser-status-menu</title>
<style>
  body { margin: 0; font-family: system-ui, "Microsoft YaHei", sans-serif; background: #fff; color: #151922; }
  #app { padding: 24px; }
  #result { white-space: pre-wrap; }
</style>
</head>
<body>
<div id="app"></div>
<pre id="result" hidden></pre>
<script src="vendor/react.development.js"></script>
<script src="vendor/react-dom.development.js"></script>
<script>
  // ---- 在 client.js 执行前装好 mock 与模块加载契约 ----
  window.__calls = []
  window.__errors = []

  class FakeEventSource {
    constructor(url) { this.url = String(url); this.closed = false; this.onopen = null; this.onmessage = null; this.onerror = null }
    close() { this.closed = true }
  }
  window.EventSource = FakeEventSource

  var overview = {
    ok: true,
    workspace: 'E:/demo',
    file: 'PROJECT_MEMORY.md',
    handoff: '- 目标 测试',
    handoffTitle: '接手',
    hasProjectFiles: false,
    review: { count: 0, issues: [] },
    projectSettings: { version: 1, enabled: true, scene: 'general', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', exists: false },
    tree: { exists: true, unreadable: false, entries: 1, chars: 30, totalLines: 2, updatedAt: Date.now(), sections: [] },
    status: { enabled: true, inject: true, tools: true, maxInjectChars: 600, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly' }
  }
  var trace = {
    items: [{ title: '约定甲', excerpt: '正文摘录', matched: ['约定'], reason: '' }],
    skips: {},
    at: Date.now()
  }

  window.fetch = async function (url, init) {
    init = init || {}
    var body = null
    try { body = init.body ? JSON.parse(init.body) : null } catch (e) { body = null }
    window.__calls.push({ url: String(url), method: init.method || 'GET', body: body })
    var text = String(url)
    if (text.indexOf('/usage-feedback') >= 0) {
      return { ok: true, status: 200, json: async function () { return { ok: true, feedback: { title: body && body.title, outcome: body && body.outcome } } } }
    }
    if (text.indexOf('/recall-latest') >= 0) {
      return { ok: true, status: 200, json: async function () { return { ok: true, trace: trace, writes: [] } } }
    }
    return { ok: true, status: 200, json: async function () { return overview } }
  }

  try { localStorage.setItem('dsh-meta-memory:ui-locale', 'zh') } catch (e) {}
  window.__ModuleLoader__ = { load: function (def) { window.__pluginDef = def } }
</script>
<script src="../../../client.js"></script>
<script>
(async function () {
  var results = []
  var skips = []
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms) }) }
  var qsa = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)) }
  var text = function (el) { return el ? el.textContent : '' }
  var check = function (name, ok, detail) { results.push({ name: name, ok: Boolean(ok), detail: detail || '' }) }
  var getMenu = function () { return document.querySelector('.fm-hmenu') }

  try {
    var def = window.__pluginDef
    check('client.js 已通过 __ModuleLoader__.load 注册', !!def)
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
        inject: function (_name, fn) { var r = fn(); return typeof r === 'function' ? r : function () {} },
        register: function (options, component) { registrations.push({ options: options, component: component }); return function () {} }
      }
    }
    plugin.apply(ctx)

    var entry = registrations.find(function (e) { return e.options.name === 'conversation.session.header.utilities' })
    check('注册 conversation.session.header.utilities 头部组件', !!entry)
    if (!entry) throw new Error('未找到头部组件注册')

    var t = ctx.locale.bind('metaMemory')
    var props = {
      t: t,
      open: function () {},
      sessionId: 'sess-1',
      useSessions: function (selector) { return selector({ byId: { 'sess-1': { blank: false, cwd: 'E:/demo' } } }) }
    }

    var mountRoot = ReactDOM.createRoot(document.getElementById('app'))
    mountRoot.render(React.createElement(entry.component, props))
    await sleep(200)

    var btn = document.querySelector('.fm-hbtn')
    check('状态按钮已渲染', !!btn)
    if (!btn) throw new Error('状态按钮缺失')

    btn.click()
    var menu = null
    for (var i = 0; i < 20; i++) { await sleep(50); menu = getMenu(); if (menu) break }
    check('点击状态按钮展开菜单', !!menu)
    check('菜单展示本轮参考条目「约定甲」', !!menu && text(menu).indexOf('约定甲') >= 0)

    var fbButtons = function () { return qsa('.fm-hmenu-recall-fb', getMenu()) }
    var byLabel = function (label) { return fbButtons().find(function (b) { return b.textContent.trim() === label }) }
    var feedbackCalls = function () { return window.__calls.filter(function (c) { return c.url.indexOf('/usage-feedback') >= 0 }) }

    var adopt = byLabel('采用')
    var reject = byLabel('未采用')
    check('采用 / 未采用两个按钮存在', !!(adopt && reject))

    // ---- 点击「采用」 ----
    adopt.click()
    var n1 = 0
    for (var k = 0; k < 20; k++) { await sleep(50); n1 = feedbackCalls().length; if (n1 === 1) break }
    check('点击「采用」发出一次 POST /usage-feedback', n1 === 1)
    var call1 = feedbackCalls()[0]
    check('请求携带 session=sess-1', !!call1 && call1.url.indexOf('session=sess-1') >= 0)
    check('请求携带 workspace=E%3A%2Fdemo', !!call1 && call1.url.indexOf('workspace=E%3A%2Fdemo') >= 0)
    check('请求方法为 POST', !!call1 && call1.method === 'POST')
    check('请求体为 { title:"约定甲", outcome:"adopted" }', !!call1 && call1.body && call1.body.title === '约定甲' && call1.body.outcome === 'adopted')

    await sleep(100)
    adopt = byLabel('采用'); reject = byLabel('未采用')
    check('采用按钮 aria-pressed=true', adopt && adopt.getAttribute('aria-pressed') === 'true')
    check('采用按钮带 is-on 类', adopt && /\\bis-on\\b/.test(adopt.className))
    check('显示「已记为采用」回执', text(getMenu()).indexOf('已记为采用') >= 0)

    // ---- 点击「未采用」 ----
    reject.click()
    var n2 = 0
    for (var k2 = 0; k2 < 20; k2++) { await sleep(50); n2 = feedbackCalls().length; if (n2 === 2) break }
    check('再点「未采用」发出第二次 POST', n2 === 2)
    var call2 = feedbackCalls()[1]
    check('第二次请求体 outcome=rejected', !!call2 && call2.body && call2.body.title === '约定甲' && call2.body.outcome === 'rejected')
    await sleep(100)
    adopt = byLabel('采用'); reject = byLabel('未采用')
    check('未采用按钮 aria-pressed=true', reject && reject.getAttribute('aria-pressed') === 'true')
    check('采用按钮回到 aria-pressed=false', adopt && adopt.getAttribute('aria-pressed') === 'false')
    check('显示「已记为未采用」回执', text(getMenu()).indexOf('已记为未采用') >= 0)

    // ---- 打分说明 / 多臂得分展开按钮（若当前版本存在） ----
    var scoreBtn = qsa('.fm-hmenu button', getMenu()).find(function (b) {
      var hay = b.className + ' ' + (b.getAttribute('aria-label') || '') + ' ' + b.textContent
      return /score|scores|得分|打分|多臂/i.test(hay)
    })
    if (scoreBtn) {
      scoreBtn.click()
      await sleep(100)
      check('展开后出现打分内容', /score|得分|打分|说明/i.test(text(getMenu())))
    } else {
      skips.push('当前 client.js 头部菜单未发现「打分说明 / 多臂得分」展开按钮，该项跳过')
    }
  } catch (err) {
    window.__errors.push(String(err && err.stack || err))
    results.push({ name: '页面执行未抛异常', ok: false, detail: String(err && err.stack || err) })
  }

  var out = { ok: results.every(function (r) { return r.ok }), results: results, skips: skips, calls: window.__calls, errors: window.__errors }
  var pre = document.getElementById('result')
  pre.textContent = JSON.stringify(out)
  document.title = 'DONE'
})()
</script>
</body>
</html>
`

function writeFixture() {
  mkdirSync(fixtureDir, { recursive: true })
  writeFileSync(indexHtml, PAGE_HTML, 'utf8')
}

// ---------- 3. 定位 Chrome ----------

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  const found = spawnSync('where', ['chrome'], { encoding: 'utf8' })
  if (found.status === 0) {
    const first = found.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0]
    if (first && existsSync(first)) return first
  }
  throw new Error('未找到 Chrome，请设置 CHROME_BIN 环境变量')
}

// ---------- 4. 无头 Chrome 跑页面并解析结果 ----------

function decodeEntities(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function main() {
  ensureVendor()
  writeFixture()

  const chrome = findChrome()
  const fileUrl = pathToFileURL(indexHtml).href
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--virtual-time-budget=15000',
    '--window-size=1280,900',
    '--dump-dom',
    fileUrl,
  ]
  const proc = spawnSync(chrome, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 })
  const dom = proc.stdout || ''
  const err = proc.stderr || ''

  const match = dom.match(/<pre id="result"[^>]*>([\s\S]*?)<\/pre>/)
  if (!match) {
    console.error('FAIL: 页面未写出结果 <pre id="result">')
    if (err.trim()) console.error('Chrome stderr:\n' + err.trim())
    console.error('DOM 摘要:\n' + dom.slice(0, 2000))
    process.exit(1)
  }

  let out
  try {
    out = JSON.parse(decodeEntities(match[1]))
  } catch (e) {
    console.error('FAIL: 结果 JSON 解析失败: ' + e.message)
    console.error('原始结果:\n' + match[1].slice(0, 2000))
    process.exit(1)
  }

  let failed = 0
  console.log('== browser-status-menu 断言结果 ==')
  for (const r of out.results || []) {
    const mark = r.ok ? 'PASS' : 'FAIL'
    if (!r.ok) failed += 1
    console.log(`${mark}  ${r.name}${r.detail && !r.ok ? ' — ' + r.detail : ''}`)
  }
  for (const skip of out.skips || []) {
    console.log(`SKIP  ${skip}`)
  }
  if (Array.isArray(out.errors) && out.errors.length) {
    console.error('\n页面异常:')
    for (const e of out.errors) console.error('  ' + e)
  }
  console.log('\n已记录的请求:')
  for (const c of out.calls || []) {
    console.log(`  ${c.method} ${c.url}${c.body ? ' body=' + JSON.stringify(c.body) : ''}`)
  }

  if (!out.ok || failed > 0) {
    console.error(`\nFAIL: ${failed} 项断言未通过`)
    process.exit(1)
  }
  console.log('\nOK: 全部断言通过')
}

main()
