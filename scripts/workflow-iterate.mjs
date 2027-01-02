#!/usr/bin/env node
// 开发流程自迭代闭环：检查构建产物、版本同步、项目 skill 契约与文档漂移，
// 可选自动刷新机械产物（client.js、视觉审阅 HTML/PNG），并在项目 memory 层记录迭代状态。
// 零依赖；只读检查默认不修改文件，--fix 只执行构建/视觉审阅等安全刷新。
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..')
const OWNED_SKILLS = [
  'dsh-meta-memory-architecture',
  'dsh-meta-memory-design-rules',
  'dsh-meta-memory-product-map',
  'dsh-meta-memory-workflow-iterate',
  'feature-review',
  'release-policy',
]
const GROUPS = {
  ui: ['client.js', 'src/client', 'locale'],
  tools: ['plugins/tool-policy.js', 'plugins/tools.js', 'engine/tool-inputs.js', 'plugins/tool-tokens.js'],
  engine: ['index.js', 'engine', 'plugins', 'bin'],
  releaseWorkflow: ['.github/workflows/publish.yml', '.github/workflows/ci.yml', 'scripts/finalize-announcements.mjs'],
  releaseDocs: ['package.json', 'announcements.json', 'CHANGELOG.md', 'README.md', 'README.en.md', 'SECURITY.md', 'THIRD_PARTY_NOTICES.md'],
  docs: ['README.md', 'README.en.md', 'SECURITY.md', 'THIRD_PARTY_NOTICES.md'],
}
const IGNORE_DIRS = new Set(['node_modules', '.git', 'test', 'benchmarks', 'assets', 'vendor'])

function sha256(input) {
  return createHash('sha256').update(input).digest('hex')
}

function walkFiles(root, target, out) {
  const full = join(root, target)
  if (!existsSync(full)) return
  const st = statSync(full)
  if (st.isFile()) { out.push(full); return }
  if (!st.isDirectory()) return
  for (const name of readdirSync(full).sort()) {
    if (IGNORE_DIRS.has(name)) continue
    walkFiles(root, join(target, name), out)
  }
}

/** 计算一组文件的合并哈希；文件不存在时返回空串。 */
export function hashGroup(repoRoot, paths) {
  const files = []
  for (const target of paths) walkFiles(repoRoot, target, files)
  if (files.length === 0) return ''
  const lines = files
    .map((file) => relative(repoRoot, file).replace(/\\/g, '/'))
    .sort()
    .map((rel) => `${rel}:${sha256(readFileSync(join(repoRoot, rel)))}`)
  return sha256(lines.join('\n'))
}

/** 计算项目 skill / AGENTS 文件哈希，用于检测 UI 与文档是否同步更新。 */
export function hashSkills(skillRoot, memoryRoot) {
  const result = {}
  const read = (file) => (existsSync(file) ? sha256(readFileSync(file, 'utf8')) : '')
  result.router = read(join(skillRoot, 'ROUTER.md'))
  result.agents = read(join(memoryRoot, 'AGENTS.md'))
  result.productMap = read(join(skillRoot, 'dsh-meta-memory-product-map', 'SKILL.md'))
  result.designRules = read(join(skillRoot, 'dsh-meta-memory-design-rules', 'SKILL.md'))
  result.architecture = read(join(skillRoot, 'dsh-meta-memory-architecture', 'SKILL.md'))
  result.releasePolicy = read(join(skillRoot, 'release-policy', 'SKILL.md'))
  result.workflowIterate = read(join(skillRoot, 'dsh-meta-memory-workflow-iterate', 'SKILL.md'))
  return result
}

export function computeGroups(repoRoot) {
  const groups = {}
  for (const [name, paths] of Object.entries(GROUPS)) groups[name] = hashGroup(repoRoot, paths)
  return groups
}

/** 读取 TOOL_NAMES（从 tool-policy.js 的 `const names = [...]` 生成 meta_memory_*）。 */
export function listToolNames(repoRoot) {
  const file = join(repoRoot, 'plugins', 'tool-policy.js')
  if (!existsSync(file)) return []
  const text = readFileSync(file, 'utf8')
  const match = /const\s+names\s*=\s*\[([^\]]*)\]/u.exec(text)
  if (!match) return []
  return [...match[1].matchAll(/['"]([a-z0-9_]+)['"]/giu)].map((m) => `meta_memory_${m[1]}`)
}

export function checkVersionSync(repoRoot) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
  const headFile = join(repoRoot, 'src', 'client', '00-head.js')
  const head = existsSync(headFile) ? readFileSync(headFile, 'utf8') : ''
  const match = /PLUGIN_VERSION\s*=\s*['"]([^'"]+)['"]/u.exec(head)
  const headVersion = match ? match[1] : ''
  return { ok: pkg.version === headVersion && headVersion !== '', version: pkg.version, headVersion }
}

export function checkSkillContracts(skillRoot, toolNames) {
  const issues = []
  if (!existsSync(skillRoot)) return issues
  for (const name of OWNED_SKILLS) {
    const file = join(skillRoot, name, 'SKILL.md')
    if (!existsSync(file)) {
      issues.push({ code: 'skill-missing', detail: `缺少项目 skill：${name}/SKILL.md` })
      continue
    }
    const text = readFileSync(file, 'utf8')
    if (!/^---\s*\n[\s\S]*?^name:\s*\S+/mu.test(text) || !/^---\s*\n[\s\S]*?^description:\s*\S+/mu.test(text)) {
      issues.push({ code: 'skill-frontmatter', detail: `${name}/SKILL.md 缺少 name/description` })
    }
  }
  const routerFile = join(skillRoot, 'ROUTER.md')
  if (existsSync(routerFile)) {
    const dirs = new Set(readdirSync(skillRoot).filter((name) => existsSync(join(skillRoot, name, 'SKILL.md'))))
    for (const line of readFileSync(routerFile, 'utf8').split(/\r?\n/u)) {
      if (!line.startsWith('|') || /^\|\s*-{3}/u.test(line)) continue
      const cells = line.split('|').map((cell) => cell.trim())
      for (const cell of cells.slice(1, 4)) {
        for (const match of cell.matchAll(/`([a-z0-9][a-z0-9-]+)`/gu)) {
          if (!dirs.has(match[1])) issues.push({ code: 'router-missing-skill', detail: `ROUTER.md 引用了不存在的技能：${match[1]}` })
        }
      }
    }
  }
  const productMap = join(skillRoot, 'dsh-meta-memory-product-map', 'SKILL.md')
  if (existsSync(productMap)) {
    const line = readFileSync(productMap, 'utf8').split(/\r?\n/u).find((row) => row.startsWith('- **当前工具清单**：'))
    if (!line) {
      issues.push({ code: 'tool-list-missing', detail: '产品地图缺少「当前工具清单」行' })
    } else {
      const listed = [...line.matchAll(/`(meta_memory_[a-z_]+)`/gu)].map((m) => m[1]).sort()
      const expected = [...toolNames].sort()
      if (JSON.stringify(listed) !== JSON.stringify(expected)) {
        issues.push({ code: 'tool-list-mismatch', detail: `产品地图工具清单与 TOOL_NAMES 不一致（地图 ${listed.length} 个，源码 ${expected.length} 个）` })
      }
    }
  }
  const arch = join(skillRoot, 'dsh-meta-memory-architecture', 'SKILL.md')
  if (existsSync(arch)) {
    const text = readFileSync(arch, 'utf8')
    if (/PLUGIN_VERSION\s*=\s*['"]\d+\.\d+\.\d+/u.test(text) || /\d+\s*(条路由|个测试|个片段|个文件|个模块)/u.test(text)) {
      issues.push({ code: 'architecture-snapshot', detail: '架构技能写入了易漂移的版本/计数快照' })
    }
  }
  return issues
}

/** 比较上次基线与当前哈希，发现文档/skill 可能落后于源码。 */
export function detectDrift(previous, current) {
  const issues = []
  if (!previous?.groups || !current?.groups) return issues
  const pg = previous.groups
  const cg = current.groups
  const ps = previous.skills || {}
  const cs = current.skills || {}
  if (pg.ui !== cg.ui && ps.productMap === cs.productMap && ps.designRules === cs.designRules) {
    issues.push({ code: 'product-map-drift', detail: '界面/文案源码有变化，但产品地图与设计规则都未更新；请核对是否需要同步 skill' })
  }
  if (pg.tools !== cg.tools && ps.productMap === cs.productMap) {
    issues.push({ code: 'product-map-tools-drift', detail: '工具注册或入参描述有变化，但产品地图未更新' })
  }
  if (pg.releaseWorkflow !== cg.releaseWorkflow && ps.releasePolicy === cs.releasePolicy) {
    issues.push({ code: 'release-policy-drift', detail: '发布工作流/公告收口脚本有变化，但 release-policy 未更新' })
  }
  return issues
}

function runNode(repoRoot, args, timeout = 120000) {
  const result = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8', timeout })
  return { ok: result.status === 0, stdout: result.stdout || '', stderr: result.stderr || '' }
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean)
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['chrome'], { encoding: 'utf8' })
  const line = which.stdout?.split(/\r?\n/u).map((x) => x.trim()).find(Boolean)
  return line && existsSync(line) ? line : ''
}

function refreshVisualReview(repoRoot) {
  const actions = []
  const styleFile = join(repoRoot, 'src', 'client', '30-styles.js')
  const maker = join(repoRoot, 'make-review.cjs')
  const html = join(repoRoot, 'visual-review.html')
  const png = join(repoRoot, 'visual-review.png')
  if (!existsSync(maker) || !existsSync(styleFile)) return actions
  if (!existsSync(html) || statSync(styleFile).mtimeMs > statSync(html).mtimeMs || statSync(maker).mtimeMs > statSync(html).mtimeMs) {
    const build = spawnSync(process.execPath, ['make-review.cjs'], { cwd: repoRoot, encoding: 'utf8' })
    if (build.status === 0) actions.push('visual-review.html')
  }
  if (!existsSync(html)) return actions
  const needPng = !existsSync(png) || statSync(html).mtimeMs > statSync(png).mtimeMs
  if (!needPng) return actions
  const chrome = findChrome()
  if (!chrome) return actions
  const shot = spawnSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,2200',
    `--screenshot=${png}`, pathToFileURL(html).href,
  ], { encoding: 'utf8', timeout: 60000 })
  if (shot.status === 0 && existsSync(png)) actions.push('visual-review.png')
  return actions
}

function visualReviewIssues(repoRoot) {
  const issues = []
  const maker = join(repoRoot, 'make-review.cjs')
  const styleFile = join(repoRoot, 'src', 'client', '30-styles.js')
  const html = join(repoRoot, 'visual-review.html')
  const png = join(repoRoot, 'visual-review.png')
  if (!existsSync(maker)) return issues
  if (!existsSync(html) || (existsSync(styleFile) && statSync(styleFile).mtimeMs > statSync(html).mtimeMs) || statSync(maker).mtimeMs > statSync(html).mtimeMs) {
    issues.push({ code: 'visual-review-stale', detail: 'visual-review.html 落后于样式源码或生成脚本' })
  } else if (!existsSync(png) || statSync(html).mtimeMs > statSync(png).mtimeMs) {
    issues.push({ code: 'visual-review-png-stale', detail: 'visual-review.png 未随 visual-review.html 更新' })
  }
  return issues
}

export function evaluateWorkflow(options = {}) {
  const repoRoot = resolve(options.repoRoot ?? DEFAULT_REPO_ROOT)
  const memoryRoot = resolve(options.memoryRoot ?? dirname(repoRoot))
  const skillRoot = join(memoryRoot, 'skill')
  const projectMemoryDir = join(memoryRoot, '.projectmemory')
  const stateFile = join(projectMemoryDir, 'workflow-state.json')
  const logFile = join(projectMemoryDir, 'iterations.jsonl')
  const fix = options.fix === true
  const record = options.record !== false && existsSync(projectMemoryDir)
  const previous = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null
  const fixed = []
  const notes = []

  if (fix) {
    const buildCheck = runNode(repoRoot, ['scripts/build-client.mjs', '--check'])
    if (!buildCheck.ok) {
      const build = runNode(repoRoot, ['scripts/build-client.mjs'])
      if (build.ok) fixed.push('client.js')
      else notes.push(`构建 client.js 失败：${(build.stderr || build.stdout).trim()}`)
    }
    fixed.push(...refreshVisualReview(repoRoot))
  }

  const issues = []
  const buildCheck = runNode(repoRoot, ['scripts/build-client.mjs', '--check'])
  if (!buildCheck.ok) issues.push({ code: 'client-build-stale', detail: 'client.js 与 src/client 片段不同步（运行 node scripts/build-client.mjs）' })
  const version = checkVersionSync(repoRoot)
  if (!version.ok) issues.push({ code: 'version-mismatch', detail: `package.json（${version.version}）与 src/client/00-head.js（${version.headVersion}）版本不一致` })
  const toolNames = listToolNames(repoRoot)
  if (toolNames.length === 0) issues.push({ code: 'tool-registry-unreadable', detail: '无法从 plugins/tool-policy.js 读取 TOOL_NAMES' })
  issues.push(...checkSkillContracts(skillRoot, toolNames))
  issues.push(...visualReviewIssues(repoRoot))

  const current = {
    groups: computeGroups(repoRoot),
    skills: hashSkills(skillRoot, memoryRoot),
  }
  issues.push(...detectDrift(previous, current))

  const result = {
    ok: issues.length === 0,
    version: version.version,
    fixed,
    notes,
    issues,
    groups: current.groups,
    skills: current.skills,
  }

  if (record) {
    const now = new Date().toISOString()
    const entry = {
      at: now,
      version: version.version,
      ok: result.ok,
      fixed,
      issues: issues.map((issue) => issue.code),
    }
    try {
      const oldLines = existsSync(logFile) ? readFileSync(logFile, 'utf8').split(/\r?\n/u).filter(Boolean) : []
      oldLines.push(JSON.stringify(entry))
      mkdirSync(projectMemoryDir, { recursive: true })
      writeFileSync(logFile, `${oldLines.slice(-100).join('\n')}\n`, 'utf8')
      if (result.ok || !previous) {
        // 首次运行建立基线（即使还有待修问题也先记录，便于后续观察漂移）；非首次仅无问题时推进基线。
        writeFileSync(stateFile, `${JSON.stringify({
          version: 1,
          updatedAt: now,
          ok: result.ok,
          groups: current.groups,
          skills: current.skills,
        }, null, 2)}\n`, 'utf8')
      }
    } catch (error) {
      notes.push(`写入迭代状态失败：${error instanceof Error ? error.message : String(error)}`)
    }
  } else {
    notes.push('未找到项目 .projectmemory 目录，跳过迭代状态记录')
  }
  return result
}

function main() {
  const args = process.argv.slice(2)
  const fix = args.includes('--fix')
  const json = args.includes('--json')
  const noRecord = args.includes('--no-record')
  const result = evaluateWorkflow({ fix, record: !noRecord })
  if (json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`[workflow-iterate] 版本 ${result.version}${result.fixed.length ? ` · 已刷新 ${result.fixed.join(', ')}` : ''}`)
    for (const note of result.notes) console.log(`NOTE  ${note}`)
    for (const issue of result.issues) console.log(`ISSUE ${issue.code}  ${issue.detail}`)
    console.log(result.ok ? 'RESULT ok' : `RESULT needs-attention (${result.issues.length})`)
  }
  process.exitCode = result.ok ? 0 : 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
