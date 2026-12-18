// 卸载脚本：从 profile 移除依赖与 bundles 条目，删掉 node_modules 链接。
// 不改 profile 的其它内容；不碰任何项目里的 PROJECT_MEMORY.md。
// 用法：node scripts/uninstall.mjs [--profile <dir>]

import { copyFileSync, existsSync, lstatSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const profileArg = args.indexOf('--profile')
const profileDir = profileArg >= 0 && args[profileArg + 1]
  ? resolve(args[profileArg + 1])
  : (process.env.DSH_PROFILE_DIR || join(homedir(), '.dsh', 'profiles', 'desktop'))
const PACKAGE_NAME = 'dsh-meta-memory'
const profileFile = join(profileDir, 'package.json')
if (!existsSync(profileFile)) {
  console.error(`[meta-memory] 找不到 profile：${profileFile}`)
  process.exit(1)
}
let pkg
try {
  pkg = JSON.parse(readFileSync(profileFile, 'utf8'))
} catch (error) {
  console.error(`[meta-memory] profile/package.json 不是合法 JSON：${error.message}`)
  process.exit(1)
}
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
copyFileSync(profileFile, join(profileDir, `package.json.bak-${stamp}`))
if (pkg.dependencies) delete pkg.dependencies[PACKAGE_NAME]
if (Array.isArray(pkg.dsh?.profile?.bundles)) {
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((entry) => entry !== PACKAGE_NAME)
}
const temp = `${profileFile}.tmp-${process.pid}`
try {
  writeFileSync(temp, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  renameSync(temp, profileFile)
} catch (error) {
  try { unlinkSync(temp) } catch { /* 临时文件可能未创建 */ }
  console.error(`[meta-memory] 写入 profile/package.json 失败：${error.message}`)
  process.exit(1)
}
const linkPath = join(profileDir, 'node_modules', ...PACKAGE_NAME.split('/'))
try {
  const st = lstatSync(linkPath)
  if (st.isSymbolicLink()) rmSync(linkPath)
} catch { /* 本来就没有 */ }
console.log('[meta-memory] 已从 profile 移除。项目里的记忆文件未受影响。重启 DSH 桌面端生效。')