// 自动安装更新：从 npm registry 获取最新版 tarball，校验完整性后解压并替换当前 profile 安装目录。
// 只在用户明确点击「安装更新」时执行一次；不轮询、不后台运行。源码链接 / 本地文件安装不自动覆盖。

import { createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { CURRENT_VERSION, PACKAGE_NAME, REGISTRY_LATEST_URL, compareVersions } from './updates.js'

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MAX_TARBALL_BYTES = 25 * 1024 * 1024
const MAX_TAR_BYTES = 80 * 1024 * 1024
const METADATA_TIMEOUT_MS = 20000
const DOWNLOAD_TIMEOUT_MS = 90000
const CORE_INSTALL_FILES = ['package.json', 'index.js', 'client.js', 'announcements.json', 'engine/updates.js', 'plugins/http.js']
let installInFlight = false

function codedError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra }
}

function samePath(a, b) {
  const left = resolve(a)
  const right = resolve(b)
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}

function readJsonFile(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function parseVersion(input) {
  if (typeof input !== 'string') return null
  const match = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(input)
  return match === null ? null : { core: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] === undefined ? [] : match[4].split('.') }
}

/** 解析当前安装目标：必须是 profile 内正常的 node_modules 安装目录，源码链接与路径不一致时拒绝。 */
export function resolveInstallTarget(options = {}) {
  const env = options.env ?? process.env
  const pluginRoot = resolve(options.pluginRoot ?? PLUGIN_ROOT)
  let profileDir = ''
  if (typeof options.profileDir === 'string' && options.profileDir.trim() !== '') profileDir = resolve(options.profileDir)
  else if (typeof env.DSH_PROFILE_DIR === 'string' && env.DSH_PROFILE_DIR.trim() !== '') profileDir = resolve(env.DSH_PROFILE_DIR)
  else {
    const parent = dirname(pluginRoot)
    if (basename(pluginRoot) === PACKAGE_NAME && basename(parent) === 'node_modules') profileDir = dirname(parent)
    else {
      const fallback = join(options.homeDir ?? homedir(), '.dsh', 'profiles', 'desktop')
      if (existsSync(join(fallback, 'package.json'))) profileDir = fallback
    }
  }
  if (profileDir === '') return fail('PROFILE_NOT_FOUND', '找不到 DSH profile，无法自动安装更新；请手动重新安装插件。')
  const profileFile = join(profileDir, 'package.json')
  if (!existsSync(profileFile)) return fail('PROFILE_NOT_FOUND', `找不到 DSH profile 配置：${profileFile}`)
  const profile = readJsonFile(profileFile)
  if (profile === null || typeof profile !== 'object') return fail('PROFILE_UNEXPECTED', `DSH profile 配置不是合法 JSON：${profileFile}`)
  const installDir = join(profileDir, 'node_modules', PACKAGE_NAME)
  let stat
  try { stat = lstatSync(installDir) } catch { return fail('INSTALL_NOT_FOUND', `找不到当前插件安装目录：${installDir}`) }
  if (stat.isSymbolicLink()) return fail('LINKED_INSTALL', '当前插件通过目录链接安装，自动更新不会覆盖源码；请在源码目录更新或改用 npm/插件管理器安装后重启 DSH。')
  if (!stat.isDirectory()) return fail('INSTALL_NOT_FOUND', `插件安装路径不是目录：${installDir}`)
  const dependency = typeof profile?.dependencies?.[PACKAGE_NAME] === 'string' ? profile.dependencies[PACKAGE_NAME].trim() : ''
  if (/^(link:|file:|workspace:)/i.test(dependency)) return fail('LINKED_INSTALL', '当前 profile 把插件登记为本地源码/文件安装，自动更新不会覆盖本地源码；请手动更新或改用 npm/插件管理器安装。')
  if (!samePath(pluginRoot, installDir)) return fail('INSTALL_PATH_MISMATCH', `当前运行的插件目录（${pluginRoot}）与 profile 安装目录（${installDir}）不一致，已停止自动覆盖。`)
  const installedPkg = readJsonFile(join(installDir, 'package.json'))
  if (installedPkg === null || installedPkg.name !== PACKAGE_NAME) return fail('INSTALL_NOT_FOUND', `安装目录里没有有效的 ${PACKAGE_NAME} 包。`)
  const installedVersion = typeof installedPkg.version === 'string' && installedPkg.version.trim() !== '' ? installedPkg.version.trim() : CURRENT_VERSION
  const lockfile = existsSync(join(profileDir, 'pnpm-lock.yaml')) ? 'pnpm-lock.yaml' : ''
  return { ok: true, profileDir, profileFile, installDir, dependency, installedVersion, lockfile }
}

function pnpmLockReferencesVersion(profileDir, version) {
  try {
    const text = readFileSync(join(profileDir, 'pnpm-lock.yaml'), 'utf8')
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`dsh-meta-memory@${escaped}(?:[:(]|$)`, 'm').test(text)
  } catch {
    return false
  }
}

function shellSingleQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`
}

function resolveDshCli(options = {}) {
  if (typeof options.dshCli === 'string' && options.dshCli.trim() !== '' && existsSync(options.dshCli)) return options.dshCli
  if (process.platform !== 'win32') return ''
  const candidate = join(dirname(process.execPath), 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')
  return existsSync(candidate) ? candidate : ''
}

/** Windows 桌面 profile 运行时由 pnpm/桌面壳管理，生成退出 DSH 后执行的标准更新命令。 */
export function buildPnpmUpdateCommand(profileDir, version, options = {}) {
  const resolvedProfileDir = resolve(profileDir)
  const escapedPath = shellSingleQuote(resolvedProfileDir)
  const profileName = basename(resolvedProfileDir)
  const safeProfileName = /^[\w.-]+$/.test(profileName) ? profileName : 'desktop'
  const pnpmArgs = `add ${PACKAGE_NAME}@${version} --save-exact --ignore-scripts --config.minimum-release-age=0`
  const dshCli = resolveDshCli(options)
  const updateCommand = dshCli === ''
    ? `pnpm ${pnpmArgs}`
    : `& ${shellSingleQuote(dshCli)} plugin --profile ${safeProfileName} ${pnpmArgs}`
  return `Set-Location -LiteralPath ${escapedPath}; ${updateCommand}`
}

async function fetchJson(url, timeoutMs, options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') throw codedError('UPDATE_FETCH_FAILED', '当前环境不支持网络请求')
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller === null ? null : setTimeout(() => controller.abort(), timeoutMs)
  if (timer !== null && typeof timer.unref === 'function') timer.unref()
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': `${PACKAGE_NAME}/${CURRENT_VERSION}` },
      signal: controller?.signal,
    })
    if (!response || response.ok !== true) throw codedError('UPDATE_FETCH_FAILED', `HTTP ${Number(response?.status ?? 0) || 'error'}`)
    return await response.json()
  } catch (error) {
    if (error?.name === 'AbortError' || controller?.signal?.aborted === true) throw codedError('UPDATE_TIMEOUT', '检查更新超时')
    if (error && typeof error.code === 'string' && error.code.startsWith('UPDATE_')) throw error
    throw codedError('UPDATE_FETCH_FAILED', error instanceof Error ? error.message : String(error))
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

async function fetchBuffer(url, maxBytes, timeoutMs, options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') throw codedError('UPDATE_FETCH_FAILED', '当前环境不支持网络请求')
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller === null ? null : setTimeout(() => controller.abort(), timeoutMs)
  if (timer !== null && typeof timer.unref === 'function') timer.unref()
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/octet-stream', 'user-agent': `${PACKAGE_NAME}/${CURRENT_VERSION}` },
      signal: controller?.signal,
    })
    if (!response || response.ok !== true) throw codedError('UPDATE_FETCH_FAILED', `HTTP ${Number(response?.status ?? 0) || 'error'}`)
    const length = Number(response.headers?.get?.('content-length') ?? 0)
    if (Number.isFinite(length) && length > maxBytes) throw codedError('UPDATE_PACKAGE_INVALID', '更新包体积超过限制，已停止下载。')
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > maxBytes) throw codedError('UPDATE_PACKAGE_INVALID', '更新包体积超过限制，已停止下载。')
    return buffer
  } catch (error) {
    if (error?.name === 'AbortError' || controller?.signal?.aborted === true) throw codedError('UPDATE_TIMEOUT', '下载更新包超时')
    if (error && typeof error.code === 'string' && error.code.startsWith('UPDATE_')) throw error
    throw codedError('UPDATE_FETCH_FAILED', error instanceof Error ? error.message : String(error))
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

function verifyPackageIntegrity(buffer, dist) {
  const integrity = typeof dist?.integrity === 'string' ? dist.integrity.trim() : ''
  if (integrity !== '') {
    for (const item of integrity.split(/\s+/)) {
      const match = /^(sha512|sha256|sha1)-([A-Za-z0-9+/=]+)$/.exec(item)
      if (match === null) continue
      const actual = createHash(match[1]).update(buffer).digest()
      const expected = Buffer.from(match[2], 'base64')
      if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true
    }
    return false
  }
  const shasum = typeof dist?.shasum === 'string' ? dist.shasum.trim().toLowerCase() : ''
  if (/^[0-9a-f]{40}$/.test(shasum)) return createHash('sha1').update(buffer).digest('hex') === shasum
  return false
}

function readCString(buffer, start, length) {
  let end = start
  const limit = Math.min(buffer.length, start + length)
  while (end < limit && buffer[end] !== 0) end += 1
  return buffer.subarray(start, end).toString('utf8')
}

function parseOctal(buffer, start, length) {
  const text = readCString(buffer, start, length).trim()
  if (text === '') return 0
  if (!/^[0-7]+$/.test(text)) throw codedError('UPDATE_PACKAGE_INVALID', '更新包 tar 头损坏。')
  return parseInt(text, 8)
}

function verifyTarChecksum(header) {
  const stored = parseOctal(header, 148, 8)
  let sum = 0
  for (let index = 0; index < 512; index += 1) sum += index >= 148 && index < 156 ? 32 : header[index]
  if (sum !== stored) throw codedError('UPDATE_PACKAGE_INVALID', '更新包 tar 校验和不匹配。')
}

function parsePaxPath(data) {
  let offset = 0
  let found = ''
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset)
    if (space < 0) break
    const length = Number.parseInt(data.subarray(offset, space).toString('ascii'), 10)
    if (!Number.isFinite(length) || length <= 0 || offset + length > data.length) break
    const record = data.subarray(space + 1, offset + length).toString('utf8').replace(/\n$/, '')
    const eq = record.indexOf('=')
    if (eq > 0 && record.slice(0, eq) === 'path') found = record.slice(eq + 1)
    offset += length
  }
  return found
}

function extractPackageTarball(tarGzBuffer, destination) {
  let tar
  try {
    tar = gunzipSync(tarGzBuffer, { maxOutputLength: MAX_TAR_BYTES })
  } catch (error) {
    throw codedError('UPDATE_PACKAGE_INVALID', `更新包解压失败：${error instanceof Error ? error.message : String(error)}`)
  }
  if (tar.length > MAX_TAR_BYTES) throw codedError('UPDATE_PACKAGE_INVALID', '更新包解压后超过体积限制。')
  const destRoot = resolve(destination)
  mkdirSync(destRoot, { recursive: true })
  let offset = 0
  let paxPath = ''
  let gnuName = ''
  let files = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    verifyTarChecksum(header)
    const size = parseOctal(header, 124, 12)
    const typeFlag = String.fromCharCode(header[156] || 48)
    const dataStart = offset + 512
    const dataEnd = dataStart + size
    if (dataEnd > tar.length) throw codedError('UPDATE_PACKAGE_INVALID', '更新包 tar 数据不完整。')
    const data = tar.subarray(dataStart, dataEnd)
    offset = dataStart + Math.ceil(size / 512) * 512
    if (typeFlag === 'x') {
      const parsed = parsePaxPath(data)
      if (parsed !== '') paxPath = parsed
      continue
    }
    if (typeFlag === 'g') continue
    if (typeFlag === 'L') {
      gnuName = data.toString('utf8').replace(/\0+$/, '')
      continue
    }
    const rawName = gnuName || paxPath || [readCString(header, 345, 155), readCString(header, 0, 100)].filter(Boolean).join('/')
    paxPath = ''
    gnuName = ''
    if (typeFlag !== '0' && typeFlag !== '\0' && typeFlag !== '5') continue
    if (rawName === 'package' || rawName === 'package/' || rawName === '.') continue
    if (!rawName.startsWith('package/')) continue
    const relative = rawName.slice('package/'.length).replace(/\\/g, '/')
    if (relative === '') continue
    const normalized = relative.replace(/^\.\//, '')
    if (isAbsolute(normalized)) throw codedError('UPDATE_PACKAGE_INVALID', '更新包包含非法绝对路径。')
    const target = resolve(destRoot, normalized)
    if (target !== destRoot && !target.startsWith(destRoot + sep)) throw codedError('UPDATE_PACKAGE_INVALID', '更新包包含越界路径。')
    if (typeFlag === '5' || rawName.endsWith('/')) {
      mkdirSync(target, { recursive: true })
      continue
    }
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, data)
    files += 1
  }
  if (files === 0) throw codedError('UPDATE_PACKAGE_INVALID', '更新包里没有可安装的文件。')
}

function validateExtractedPackage(packageRoot, expectedVersion) {
  const pkg = readJsonFile(join(packageRoot, 'package.json'))
  if (pkg === null || pkg.name !== PACKAGE_NAME) throw codedError('UPDATE_PACKAGE_INVALID', '更新包里的包名与插件不匹配。')
  if (typeof pkg.version !== 'string' || pkg.version.trim() !== expectedVersion) throw codedError('UPDATE_PACKAGE_INVALID', '更新包里的版本号与 registry 不一致。')
  for (const file of CORE_INSTALL_FILES) {
    if (!existsSync(join(packageRoot, file))) throw codedError('UPDATE_PACKAGE_INVALID', `更新包缺少必要文件：${file}`)
  }
}

function updateProfileDependencyText(text, version) {
  const keyPattern = /("dsh-meta-memory"\s*:\s*)"(?:[^"\\]|\\.)*"/
  if (!keyPattern.test(text)) return null
  const next = text.replace(keyPattern, `$1"${version}"`)
  let parsed
  try { parsed = JSON.parse(next) } catch { return null }
  if (parsed?.dependencies?.[PACKAGE_NAME] !== version) return null
  return next
}

function pruneOldBackups(profileDir, keepDir) {
  const backupRoot = join(profileDir, '.backups')
  let entries = []
  try { entries = readdirSync(backupRoot, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^dsh-meta-memory-\d/.test(entry.name)) continue
    const dir = join(backupRoot, entry.name)
    if (samePath(dir, keepDir)) continue
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* 保留清理失败不影响本次安装 */ }
  }
}

/** 下载并安装 npm 上的最新版到当前 profile 的 node_modules；成功替换后只保留最近一份旧版备份用于自动回退。 */
export async function installLatestUpdate(options = {}) {
  if (installInFlight) return fail('UPDATE_INSTALL_BUSY', '已有更新安装任务正在进行，请稍候。')
  installInFlight = true
  let tempRoot = ''
  try {
    const target = resolveInstallTarget(options)
    if (!target.ok) return target
    if (typeof (options.fetchImpl ?? globalThis.fetch) !== 'function') return fail('UPDATE_FETCH_FAILED', '当前环境不支持网络请求。', { current: target.installedVersion })
    let metadata
    try {
      metadata = await fetchJson(options.registryUrl ?? REGISTRY_LATEST_URL, options.metadataTimeoutMs ?? METADATA_TIMEOUT_MS, options)
    } catch (error) {
      return fail(error?.code ?? 'UPDATE_FETCH_FAILED', `获取最新版本信息失败：${error instanceof Error ? error.message : String(error)}`, { current: target.installedVersion })
    }
    const latest = typeof metadata?.version === 'string' ? metadata.version.trim() : ''
    if (parseVersion(latest) === null) return fail('UPDATE_BAD_RESPONSE', 'npm 返回了无法识别的版本号。', { current: target.installedVersion })
    const current = target.installedVersion
    const diff = compareVersions(latest, current)
    if (diff === null) return fail('UPDATE_BAD_RESPONSE', '无法比较当前版本与最新版本。', { current, latest })
    if (diff <= 0) {
      return {
        ok: true, alreadyInstalled: true, current, latest, installedVersion: current, previousVersion: current,
        restartRequired: true,
        message: `当前安装已是 v${current}，无需再次安装；如果刚更新过，请完全退出并重新打开 DSH 生效。`,
      }
    }
    const platform = options.platform ?? process.platform
    if (target.lockfile === 'pnpm-lock.yaml' && platform === 'win32' && options.allowRunningReplace !== true) {
      const command = buildPnpmUpdateCommand(target.profileDir, latest, { dshCli: options.dshCli })
      return fail(
        'PNPM_RESTART_REQUIRED',
        'Windows 上的 pnpm profile 需要在完全退出 DSH 后通过 pnpm 更新，以避免文件占用和 lockfile 漂移。',
        { current, latest, profileDir: target.profileDir, command, packageManager: 'pnpm', restartRequired: true },
      )
    }
    const tarballUrl = typeof metadata?.dist?.tarball === 'string' ? metadata.dist.tarball.trim() : ''
    let parsedUrl = null
    try { parsedUrl = new URL(tarballUrl) } catch { parsedUrl = null }
    if (parsedUrl === null || parsedUrl.protocol !== 'https:') return fail('UPDATE_BAD_RESPONSE', 'npm 返回的更新包地址无效或不是 HTTPS。', { current, latest })
    let tarball
    try {
      tarball = await fetchBuffer(tarballUrl, MAX_TARBALL_BYTES, options.downloadTimeoutMs ?? DOWNLOAD_TIMEOUT_MS, options)
    } catch (error) {
      return fail(error?.code ?? 'UPDATE_FETCH_FAILED', `下载更新包失败：${error instanceof Error ? error.message : String(error)}`, { current, latest })
    }
    if (!verifyPackageIntegrity(tarball, metadata.dist)) return fail('UPDATE_INTEGRITY_FAILED', '更新包完整性校验失败，已停止安装。', { current, latest })
    tempRoot = join(target.profileDir, `.dsh-meta-memory-update-${process.pid}-${Date.now()}`)
    const extractedRoot = join(tempRoot, 'package')
    try {
      extractPackageTarball(tarball, extractedRoot)
      validateExtractedPackage(extractedRoot, latest)
    } catch (error) {
      return fail(error?.code ?? 'UPDATE_PACKAGE_INVALID', error instanceof Error ? error.message : String(error), { current, latest })
    }
    const originalProfileText = readFileSync(target.profileFile, 'utf8')
    const updatedProfileText = updateProfileDependencyText(originalProfileText, latest)
    if (updatedProfileText === null) return fail('PROFILE_UNEXPECTED', 'profile 的依赖声明里找不到可更新的 dsh-meta-memory 版本。', { current, latest })
    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 17)
    const backupDir = join(target.profileDir, '.backups', `dsh-meta-memory-${current}-${stamp}`)
    const profileTemp = `${target.profileFile}.tmp-${process.pid}`
    let oldMoved = false
    let newMoved = false
    let profileWritten = false
    try {
      mkdirSync(dirname(backupDir), { recursive: true })
      renameSync(target.installDir, backupDir)
      oldMoved = true
      renameSync(extractedRoot, target.installDir)
      newMoved = true
      writeFileSync(profileTemp, updatedProfileText, 'utf8')
      renameSync(profileTemp, target.profileFile)
      profileWritten = true
    } catch (error) {
      let rollbackNote = ''
      let failedDir = ''
      try {
        if (profileWritten) {
          const rollbackProfile = `${target.profileFile}.rollback-${process.pid}`
          writeFileSync(rollbackProfile, originalProfileText, 'utf8')
          renameSync(rollbackProfile, target.profileFile)
        }
        if (newMoved && existsSync(target.installDir)) {
          failedDir = join(target.profileDir, `.dsh-meta-memory-failed-${process.pid}-${Date.now()}`)
          try {
            renameSync(target.installDir, failedDir)
          } catch {
            rmSync(target.installDir, { recursive: true, force: true })
          }
        }
        if (oldMoved && existsSync(backupDir)) renameSync(backupDir, target.installDir)
        if (failedDir !== '') try { rmSync(failedDir, { recursive: true, force: true }) } catch { /* 保留失败目录供排查 */ }
      } catch (rollbackError) {
        rollbackNote = `；回滚也遇到问题：${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}，旧版备份在 ${backupDir}`
      }
      try { if (existsSync(profileTemp)) unlinkSync(profileTemp) } catch { /* 忽略清理失败 */ }
      return fail('UPDATE_INSTALL_FAILED', `安装 v${latest} 失败：${error instanceof Error ? error.message : String(error)}${rollbackNote}`, { current, latest })
    }
    let warningCode = ''
    let warning = ''
    pruneOldBackups(target.profileDir, backupDir)
    if (target.lockfile === 'pnpm-lock.yaml' && !pnpmLockReferencesVersion(target.profileDir, latest)) {
      warningCode = 'PNPM_LOCKFILE_STALE'
      warning = '插件文件已替换，但 pnpm-lock.yaml 仍记录旧版本；若 DSH 或手动执行 pnpm install 按锁文件重建依赖，可能回退。请优先通过 DSH 插件管理器更新，或在确认后让 pnpm 重新解析依赖。'
    }
    return {
      ok: true, alreadyInstalled: false, current, latest, installedVersion: latest, previousVersion: current,
      profileDir: target.profileDir, backupPath: backupDir, restartRequired: true,
      warningCode, warning,
      message: `已安装 v${latest}（原 v${current}）；请完全退出并重新打开 DSH 生效。`,
    }
  } finally {
    if (tempRoot !== '') {
      try { rmSync(tempRoot, { recursive: true, force: true }) } catch { /* 忽略临时目录清理失败 */ }
    }
    installInFlight = false
  }
}