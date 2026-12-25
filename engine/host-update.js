// 优先让 DSH 宿主插件管理器原地更新当前插件：与「设置 → 插件」的更新同一路径，直接走 pnpm/缓存，不经过插件市场的全局单任务锁。
// 宿主不提供插件管理器或 updateBundle 时返回 { fallback: true }，由调用方退回原有更新链路。

import { CURRENT_VERSION, PACKAGE_NAME, checkForUpdate, compareVersions } from './updates.js'
import { resolveInstallTarget } from './update-install.js'
import { service } from './host.js'

/** 同一时刻只允许一个宿主更新任务；并发请求直接复用同一个 Promise，而不是返回“已有任务进行中”。 */
let hostUpdateInFlight = null

/** 仅供测试清理模块级进行中状态。 */
export function resetHostUpdateStateForTests() {
  hostUpdateInFlight = null
}

function cleanVersion(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim().replace(/^v/i, '')
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(text) ? text : ''
}

/** 查找 DSH 宿主的 pluginManager 服务；不在宿主内运行时返回 undefined。 */
export function lookupHostPluginManager(ctx) {
  const candidates = []
  try { candidates.push(service(ctx, 'pluginManager')) } catch { /* 忽略 */ }
  try { if (ctx?.root) candidates.push(service(ctx.root, 'pluginManager')) } catch { /* 忽略 */ }
  try { candidates.push(ctx?.pluginManager) } catch { /* 忽略 */ }
  for (const manager of candidates) {
    if (manager && typeof manager.updateBundle === 'function') return manager
  }
  return undefined
}

function errorText(error) {
  if (error === null || error === undefined) return ''
  if (typeof error === 'string') return error
  if (typeof error === 'object') {
    const message = typeof error.message === 'string' ? error.message : ''
    const diagnostic = typeof error.diagnostic === 'string' ? error.diagnostic : ''
    const code = typeof error.code === 'string' ? error.code : ''
    return [message, diagnostic].filter(Boolean).join('：') || code
  }
  return String(error)
}

function errorCode(error) {
  return error && typeof error === 'object' && typeof error.code === 'string' ? error.code : ''
}

function mapFailure(code, message) {
  const text = `${code} ${message}`.toLowerCase()
  if (/operation-error|lock|timeout|busy|in progress|in-progress|already running/.test(text)) {
    return { ok: false, code: 'UPDATE_INSTALL_BUSY', message: message || 'DSH 插件管理器正在执行其他安装任务，请等它结束后再试。' }
  }
  if (code === 'plugin-manager-unavailable' || /disposed/.test(text)) {
    return { ok: false, code: 'HOST_MANAGER_UNAVAILABLE', message: message || 'DSH 插件管理器暂时不可用，请重启 DSH 后再更新。' }
  }
  return { ok: false, code: 'UPDATE_INSTALL_FAILED', message: message || '宿主插件管理器未能完成更新。' }
}

function diskInstalledVersion() {
  const target = resolveInstallTarget()
  return target.ok && typeof target.installedVersion === 'string' ? target.installedVersion : CURRENT_VERSION
}

async function runHostUpdate(manager, options) {
  let targetVersion = cleanVersion(options.version)
  if (targetVersion === '') {
    const check = await checkForUpdate({
      fetchImpl: options.fetchImpl,
      registryUrl: options.registryUrl,
      timeoutMs: options.timeoutMs,
    })
    if (!check.ok) {
      return { ok: false, code: check.code || 'UPDATE_FETCH_FAILED', message: check.message || '检查更新失败' }
    }
    targetVersion = cleanVersion(check.latest)
  }
  if (targetVersion === '') return { ok: false, code: 'UPDATE_BAD_RESPONSE', message: 'npm 返回的版本号无效。' }

  const current = diskInstalledVersion()
  const diff = compareVersions(targetVersion, current)
  if (diff === null) return { ok: false, code: 'UPDATE_BAD_RESPONSE', message: '无法比较当前版本与最新版本。', current, latest: targetVersion }
  if (diff <= 0) {
    return {
      ok: true,
      alreadyInstalled: true,
      current,
      latest: targetVersion,
      installedVersion: current,
      previousVersion: current,
      via: 'host-manager',
      liveSwap: false,
      refreshRequired: false,
      restartRequired: false,
      message: `当前安装已是 v${current}，无需再次安装；如果刚更新过，刷新页面或重启 DSH 即可生效。`,
    }
  }

  let outcome
  try {
    outcome = await manager.updateBundle(PACKAGE_NAME, targetVersion)
  } catch (error) {
    return mapFailure(errorCode(error), errorText(error))
  }
  const result = outcome !== null && typeof outcome === 'object' && outcome.result !== null && typeof outcome.result === 'object'
    ? outcome.result
    : {}
  const application = typeof result.application === 'string' ? result.application : ''
  const step = typeof outcome?.step === 'string' ? outcome.step : ''
  const installed = typeof outcome?.to === 'string' && outcome.to !== '' ? outcome.to : targetVersion
  if (step === 'install' && (application === 'applied' || application === 'restart-required')) {
    const live = application === 'applied'
    return {
      ok: true,
      alreadyInstalled: false,
      current,
      latest: installed,
      installedVersion: installed,
      previousVersion: current,
      via: 'host-manager',
      liveSwap: live,
      refreshRequired: live,
      restartRequired: !live,
      message: live
        ? `已更新 v${installed}，刷新页面后生效。`
        : `已安装 v${installed}，请完全退出并重新打开 DSH 生效。`,
    }
  }
  // 兼容宿主以 already-installed / version-unchanged 拒绝但磁盘已是目标版本的情况。
  const landed = diskInstalledVersion()
  if (application !== 'cancelled' && compareVersions(landed, targetVersion) === 0) {
    return {
      ok: true,
      alreadyInstalled: true,
      current: landed,
      latest: targetVersion,
      installedVersion: landed,
      previousVersion: current,
      via: 'host-manager',
      liveSwap: false,
      refreshRequired: true,
      restartRequired: false,
      message: `已更新 v${landed}，刷新页面后生效。`,
    }
  }
  if (application === 'cancelled') return { ok: false, code: 'UPDATE_CANCELLED', message: '更新已取消。' }
  return mapFailure(errorCode(result.error), errorText(result.error))
}

/**
 * 通过 DSH 宿主插件管理器更新当前插件。
 * 返回 { fallback: true } 表示当前环境不提供可用的 pluginManager.updateBundle。
 */
export async function installUpdateInHost(ctx, options = {}) {
  const manager = lookupHostPluginManager(ctx)
  if (manager === undefined) return { fallback: true }
  if (hostUpdateInFlight !== null) return hostUpdateInFlight
  const job = runHostUpdate(manager, options)
  hostUpdateInFlight = job
  try {
    return await job
  } finally {
    if (hostUpdateInFlight === job) hostUpdateInFlight = null
  }
}