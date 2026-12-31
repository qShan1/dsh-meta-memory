// 自检：安装状态 + 引擎冒烟。任何一项 FAIL 退出码为 1。
// 用法：node scripts/doctor.mjs [--profile <dir>] [--json]

import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MEMORY_FILE, SHARD_DIR, saveMemory, readMemory, migrateLegacyMemory } from '../engine/store.js'
import { searchMemory } from '../engine/search.js'
import { reviewMemory } from '../engine/review.js'
import { exportMemory, importMemory } from '../engine/portable.js'
import { resolveConfig } from '../engine/config.js'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const pluginDir = resolve(scriptDir, '..')
const args = process.argv.slice(2)
const profileArg = args.indexOf('--profile')
const profileDir = profileArg >= 0 && args[profileArg + 1]
  ? resolve(args[profileArg + 1])
  : (process.env.DSH_PROFILE_DIR || join(homedir(), '.dsh', 'profiles', 'desktop'))
const PACKAGE_NAME = 'dsh-meta-memory'
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
}

// 1. Node 版本
const major = Number(process.versions.node.split('.')[0])
check('Node >= 20', major >= 20, `当前 v${process.versions.node}`)

// 2. 插件文件齐全
const requiredFiles = [
  'index.js', 'client.js', 'cordis.patch.yml', 'package.json', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'announcements.json',
  'assets/reward-qr-wechat.jpg',
  'assets/reward-qr-alipay.jpg',
  'engine/store.js', 'engine/format.js', 'engine/snapshot.js', 'engine/fsutil.js', 'engine/actions.js', 'engine/import-scan.js',
  'engine/maintenance.js', 'engine/boundaries.js', 'engine/project-settings.js', 'engine/history.js', 'engine/migrate.js',
  'engine/habits.js', 'engine/rules.js', 'engine/scenes.js', 'engine/settings.js', 'engine/config-schema.js',
  'engine/host.js', 'engine/search.js', 'engine/bm25.js', 'engine/review.js', 'engine/events.js', 'engine/updates.js', 'engine/update-install.js', 'engine/portable.js', 'engine/config.js',
  'engine/compaction-recovery.js',
  'plugins/tools.js', 'plugins/inject.js', 'plugins/http.js', 'plugins/http-routes.js', 'plugins/http-query-routes.js', 'plugins/http-shared.js',
  'bin/meta-memory-mcp.mjs',
  'scripts/doctor.mjs', 'scripts/bench.mjs', 'scripts/export.mjs', 'scripts/import.mjs', 'scripts/build-client.mjs',
  'scripts/install.mjs', 'scripts/uninstall.mjs', 'scripts/embed-support-qr.mjs', 'install.bat', 'install.ps1',
]
for (const rel of requiredFiles) {
  check(`文件存在 ${rel}`, existsSync(join(pluginDir, rel)))
}
let pkg = null
try { pkg = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8')) } catch { /* 下面报 */ }
check('package.json 可解析且 name 正确', pkg?.name === PACKAGE_NAME, String(pkg?.name ?? '无法解析'))

// 3. profile 安装状态
const profileFile = join(profileDir, 'package.json')
let profile = null
try { profile = JSON.parse(readFileSync(profileFile, 'utf8')) } catch { /* 下面报 */ }
check('DSH profile 存在', profile !== null, profileFile)
check(`dependencies 含 ${PACKAGE_NAME}`, Boolean(profile?.dependencies?.[PACKAGE_NAME]), String(profile?.dependencies?.[PACKAGE_NAME] ?? '未安装'))
check(`bundles 含 ${PACKAGE_NAME}`, (profile?.dsh?.profile?.bundles ?? []).includes(PACKAGE_NAME))
const linkPath = join(profileDir, 'node_modules', ...PACKAGE_NAME.split('/'))
let installedOk = false
let installedDetail = linkPath
let installedRoot = ''
try {
  const st = lstatSync(linkPath)
  const target = st.isSymbolicLink() ? resolve(dirname(linkPath), readlinkSync(linkPath)) : linkPath
  const samePath = process.platform === 'win32' ? target.toLowerCase() === pluginDir.toLowerCase() : target === pluginDir
  if (samePath) {
    installedOk = true
    installedRoot = target
    installedDetail = `源码链接 ${linkPath}`
  } else {
    // npm / pnpm 安装是真实包目录（或指向包存储的链接），不再指向当前仓库源码。
    const installedPkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))
    if (installedPkg?.name !== PACKAGE_NAME) {
      installedDetail = `包名不一致：${String(installedPkg?.name ?? '无法解析')}（${linkPath}）`
    } else if (installedPkg?.version !== pkg?.version) {
      installedDetail = `npm 包版本不一致：已安装 ${String(installedPkg?.version ?? '未知')}，当前源码 ${String(pkg?.version ?? '未知')}（${linkPath}）`
    } else {
      installedOk = true
      installedRoot = target
      installedDetail = `npm 包 v${installedPkg.version}（与当前源码一致）`
    }
  }
} catch { /* 没有安装 */ }
check('profile 已安装本插件（源码链接或 npm 包）', installedOk, installedDetail)
if (installedRoot !== '') {
  const missing = requiredFiles.filter((rel) => !existsSync(join(installedRoot, rel)))
  check('profile 安装副本核心文件完整', missing.length === 0,
    missing.length === 0
      ? `${requiredFiles.length} 个核心文件齐全`
      : `缺少 ${missing.slice(0, 6).join('、')}${missing.length > 6 ? ` 等 ${missing.length} 项` : ''}`)
}
// 宿主按 cordis.patch.yml 里的 name 解析插件模块；写错名字会让后端整块不加载、接口全 404。
try {
  const patchText = readFileSync(join(pluginDir, 'cordis.patch.yml'), 'utf8')
  const patchName = /^\s*name:\s*['"]?([^'"\n#]+?)['"]?\s*$/m.exec(patchText)?.[1]?.trim() ?? ''
  const patchResolvable = patchName !== '' && existsSync(join(profileDir, 'node_modules', ...patchName.split('/'), 'package.json'))
  check('cordis.patch.yml 的 name 能在 profile 里解析', patchResolvable, patchName || '未找到 name')
  // Host 解析与前端启动清单都要求 patch/entry 名称与 package.json 的 name 完全一致；不一致时面板入口会消失。
  check('cordis.patch.yml 的 name 与 package.json 一致', patchName !== '' && patchName === pkg?.name, `${patchName || '未找到'} vs ${pkg?.name ?? '无法解析'}`)
} catch (error) {
  check('cordis.patch.yml 的 name 能在 profile 里解析', false, error instanceof Error ? error.message : String(error))
}

// 4. 引擎冒烟：临时工作区里写一条 → 检索 → 读回 → 清理
const sandbox = mkdtempSync(join(tmpdir(), 'dsh-meta-memory-doctor-'))
try {
  const workspace = join(sandbox, 'workspace')
  mkdirSync(workspace, { recursive: true })
  const saved = await saveMemory(workspace, { title: '排错', body: '- robocopy 跨盘复制遇 EPERM：改用镜像参数。' })
  check('写入冒烟：建立 PROJECT_MEMORY.md', saved.ok && existsSync(join(workspace, MEMORY_FILE)))
  const result = searchMemory(workspace, 'robocopy EPERM', 3)
  check('检索冒烟：命中「排错」', result.items[0]?.title === '排错', JSON.stringify(result.items.map((item) => item.title)))
  const memory = readMemory(workspace)
  check('读回冒烟：1 条', memory.exists && memory.sections.length === 1)
  const review = reviewMemory(memory)
  check('待整理提示冒烟：能发现缺少接手区', review.issues.some((issue) => issue.code === 'no_handoff'))
  const handoff = await saveMemory(workspace, { title: '接手', body: '- 目标　自检接手区。' })
  const multi = readMemory(workspace)
  check('多文件冒烟：入口只留接手区，主题写入分片', handoff.ok && multi.layout === 'multi' && multi.sections.length === 2
    && existsSync(join(workspace, SHARD_DIR)) && !readFileSync(join(workspace, MEMORY_FILE), 'utf8').includes('robocopy'))
  const exported = exportMemory(workspace)
  const restored = await importMemory(join(sandbox, 'restored'), exported, { replace: true })
  check('可移植导出/导入冒烟', restored.ok && exportMemory(join(sandbox, 'restored')).sections.length === 2)
  const longHandoff = await saveMemory(workspace, { title: '接手', body: `- ${'很长的接手区内容'.repeat(70)}` })
  const longReview = reviewMemory(readMemory(workspace))
  check('长接手区冒烟：待整理提示能告警', longHandoff.ok
    && longReview.issues.some((issue) => issue.code === 'handoff_too_long'))
  const legacyWs = join(sandbox, 'legacy')
  mkdirSync(legacyWs, { recursive: true })
  const legacyText = '# 项目记忆\n\n## 接手\n\n- 旧接手\n\n## 旧主题\n\n- 旧内容\n'
  writeFileSync(join(legacyWs, MEMORY_FILE), legacyText, 'utf8')
  const migrated = await migrateLegacyMemory(legacyWs)
  const afterMigrate = readMemory(legacyWs)
  check('迁移冒烟：旧单文件转为多文件且原内容保留', migrated.ok && migrated.migrated && afterMigrate.layout === 'multi'
    && afterMigrate.sections.some((section) => section.title === '旧主题')
    && !readFileSync(join(legacyWs, MEMORY_FILE), 'utf8').includes('旧内容'))
  const config = resolveConfig({})
  check('配置冒烟：默认注入预算 1000', config.maxInjectChars === 1000)
} catch (error) {
  check('引擎冒烟', false, error instanceof Error ? error.message : String(error))
} finally {
  try { rmSync(sandbox, { recursive: true, force: true }) } catch { /* Windows 占用时留给系统清理 */ }
}

if (args.includes('--json')) {
  console.log(JSON.stringify({ ok: results.every((item) => item.ok), results }, null, 2))
} else {
  for (const item of results) {
    console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.detail === '' ? '' : `  (${item.detail})`}`)
  }
  console.log(results.every((item) => item.ok) ? '\n全部通过。' : '\n有失败项，见上。')
}
process.exit(results.every((item) => item.ok) ? 0 : 1)
