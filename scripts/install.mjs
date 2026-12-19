// 安装脚本：把本插件挂进 DSH 桌面 profile。
// 关键约束：profile 依赖键、bundles 条目、cordis.patch.yml 的 name、package.json 的 name 必须完全一致，
// 否则 Host 路由不注册（404）或前端不进入启动清单（面板入口消失）。
//   dependencies."dsh-meta-memory" = "link:<插件目录>"
//   dsh.profile.bundles 追加 "dsh-meta-memory"
//   node_modules/dsh-meta-memory → 插件目录（ junction / symlink ）
// 修改前备份 profile 的 package.json；幂等。
// 用法：node scripts/install.mjs [--profile <dir>] [--dry-run]

import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const pluginDir = resolve(scriptDir, '..')
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const profileArg = args.indexOf('--profile')
const profileDir = profileArg >= 0 && args[profileArg + 1]
  ? resolve(args[profileArg + 1])
  : (process.env.DSH_PROFILE_DIR || join(homedir(), '.dsh', 'profiles', 'desktop'))
const PACKAGE_NAME = 'dsh-meta-memory'
const linkTarget = pluginDir.replace(/\\/g, '/')

function fail(message) {
  console.error(`[meta-memory] 安装失败：${message}`)
  process.exit(1)
}

function samePath(a, b) {
  const x = resolve(a)
  const y = resolve(b)
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y
}

function linkStateOf(linkPath) {
  try {
    const st = lstatSync(linkPath)
    if (!st.isSymbolicLink()) return { kind: 'other', target: linkPath }
    return { kind: 'link', target: resolve(dirname(linkPath), readlinkSync(linkPath)) }
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'missing', target: null }
    return { kind: 'error', target: null, message: error instanceof Error ? error.message : String(error) }
  }
}

function removeLink(linkPath) {
  if (process.platform === 'win32') rmdirSync(linkPath)
  else unlinkSync(linkPath)
}

const profileFile = join(profileDir, 'package.json')
if (!existsSync(profileFile)) fail(`找不到 DSH profile：${profileFile}`)

let pkg
try {
  pkg = JSON.parse(readFileSync(profileFile, 'utf8'))
} catch (error) {
  fail(`profile/package.json 不是合法 JSON：${error.message}`)
}

const before = JSON.stringify(pkg, null, 2)
pkg.dependencies = pkg.dependencies ?? {}
pkg.dsh = pkg.dsh ?? {}
pkg.dsh.profile = pkg.dsh.profile ?? {}
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []

pkg.dependencies[PACKAGE_NAME] = `link:${linkTarget}`
if (!pkg.dsh.profile.bundles.includes(PACKAGE_NAME)) pkg.dsh.profile.bundles.push(PACKAGE_NAME)
const after = JSON.stringify(pkg, null, 2)

const linkPath = join(profileDir, 'node_modules', ...PACKAGE_NAME.split('/'))

if (dryRun) {
  console.log(`[dry-run] 将写入 ${profileFile}（变化：${before === after ? '无' : '有'}）`)
  console.log(`[dry-run] ${PACKAGE_NAME} → link:${linkTarget}`)
  console.log(`[dry-run] bundles 追加 ${PACKAGE_NAME}`)
  console.log(`[dry-run] 链接 ${linkPath} → ${pluginDir}`)
  process.exit(0)
}

if (before !== after) {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
  const backup = join(profileDir, `package.json.bak-${stamp}`)
  copyFileSync(profileFile, backup)
  console.log(`[meta-memory] 已备份 profile → ${backup}`)
}

// 目录链接：已有且指向本插件就复用；指向别处则报错，不擅自覆盖。
mkdirSync(dirname(linkPath), { recursive: true })
const linkState = linkStateOf(linkPath)
if (linkState.kind === 'error') fail(`无法检查已有目录链接：${linkPath}（${linkState.message}）`)
if (linkState.kind === 'other') fail(`${linkPath} 已存在且不是目录链接，请先手动处理`)
if (linkState.kind === 'link' && !samePath(linkState.target, pluginDir)) {
  if (existsSync(linkState.target)) {
    fail(`${linkPath} 已存在且指向其他位置（${linkState.target}），请先手动处理`)
  }
  // 指向已不存在的旧插件目录：是失效的 Junction/链接，安全移除后重建，不触碰源码。
  try {
    removeLink(linkPath)
    console.log(`[meta-memory] 已清理失效的旧链接 ${linkPath} → ${linkState.target}`)
  } catch (error) {
    fail(`清理失效的目录链接失败：${error.message}`)
  }
}
let createdLink = false
if (linkState.kind === 'missing' || (linkState.kind === 'link' && !samePath(linkState.target, pluginDir))) {
  try {
    symlinkSync(pluginDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir')
    createdLink = true
    console.log(`[meta-memory] 已创建链接 ${linkPath} → ${pluginDir}`)
  } catch (error) {
    fail(`创建目录链接失败：${error.message}。可手动把 ${pluginDir} 链接到 ${linkPath}`)
  }
}

const temp = `${profileFile}.tmp-${process.pid}`
try {
  writeFileSync(temp, after + '\n', 'utf8')
  renameSync(temp, profileFile)
} catch (error) {
  try { unlinkSync(temp) } catch { /* 临时文件可能未创建 */ }
  if (createdLink) { try { removeLink(linkPath) } catch { /* 尽力回滚 */ } }
  fail(`写入 profile/package.json 失败：${error.message}${createdLink ? '（已回滚新建的目录链接）' : ''}`)
}
console.log(`[meta-memory] 已写入 ${profileFile}`)
console.log('[meta-memory] 下一步：完全退出并重新打开 DSH 桌面端（宿主会缓存模块与前端清单），然后运行：node scripts/doctor.mjs')