// 更新检测与公告读取：版本比较、npm 最新版本查询、公告校验。
// 由客户端在每次启动 DSH、按设置周期或手动检测时调用；后端只做一次请求，不写文件、不缓存、不轮询、不驻留后台任务。

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const PACKAGE_NAME = 'dsh-meta-memory'
export const PACKAGE_URL = 'https://www.npmjs.com/package/dsh-meta-memory'
export const GITHUB_REPO_URL = 'https://github.com/qShan1/dsh-meta-memory'
export const RELEASES_URL = `${GITHUB_REPO_URL}/releases`
export const REGISTRY_LATEST_URL = 'https://registry.npmjs.org/dsh-meta-memory/latest'
export const ANNOUNCEMENTS_URL = 'https://raw.githubusercontent.com/qShan1/dsh-meta-memory/main/announcements.json'
export const DEFAULT_TIMEOUT_MS = 6000

function readJson(filePath, fallback) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return fallback
  }
}

const PACKAGE_JSON = readJson(join(ROOT, 'package.json'), {})
export const CURRENT_VERSION = typeof PACKAGE_JSON.version === 'string' && PACKAGE_JSON.version.trim() !== ''
  ? PACKAGE_JSON.version.trim()
  : '0.0.0'

export function currentVersion() {
  return CURRENT_VERSION
}

function parseVersion(input) {
  if (typeof input !== 'string') return null
  const match = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(input)
  if (match === null) return null
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.'),
  }
}

/** 比较两个 semver 版本；a > b 返回 1，相等返回 0，a < b 返回 -1，无法解析返回 null。 */
export function compareVersions(a, b) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (left === null || right === null) return null
  for (let index = 0; index < 3; index += 1) {
    if (left.core[index] !== right.core[index]) return left.core[index] > right.core[index] ? 1 : -1
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0
  if (left.pre.length === 0) return 1
  if (right.pre.length === 0) return -1
  const length = Math.max(left.pre.length, right.pre.length)
  for (let index = 0; index < length; index += 1) {
    const l = left.pre[index]
    const r = right.pre[index]
    if (l === undefined) return -1
    if (r === undefined) return 1
    if (l === r) continue
    const ln = /^\d+$/.test(l)
    const rn = /^\d+$/.test(r)
    if (ln && rn) return Number(l) > Number(r) ? 1 : -1
    if (ln !== rn) return ln ? -1 : 1
    return l > r ? 1 : -1
  }
  return 0
}

/** GitHub 发布页地址：已知合法版本时指向对应 tag，否则退回 releases/latest。 */
export function releaseUrlFor(version) {
  const clean = typeof version === 'string' ? version.trim().replace(/^v/i, '') : ''
  return parseVersion(clean) === null ? `${RELEASES_URL}/latest` : `${RELEASES_URL}/tag/v${clean}`
}

function codedError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

async function fetchJson(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') throw codedError('UPDATE_FETCH_FAILED', '当前环境不支持网络请求')
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller === null ? null : setTimeout(() => controller.abort(), timeoutMs)
  if (timer !== null && typeof timer.unref === 'function') timer.unref()
  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: 'application/json',
        'user-agent': `${PACKAGE_NAME}/${CURRENT_VERSION}`,
      },
      signal: controller?.signal,
    })
    if (!response || response.ok !== true) {
      throw codedError('UPDATE_FETCH_FAILED', `HTTP ${Number(response?.status ?? 0) || 'error'}`)
    }
    return await response.json()
  } catch (error) {
    if (error?.name === 'AbortError' || controller?.signal?.aborted === true) {
      throw codedError('UPDATE_TIMEOUT', '检查更新超时')
    }
    if (error && typeof error.code === 'string') throw error
    throw codedError('UPDATE_FETCH_FAILED', error instanceof Error ? error.message : String(error))
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** 查询 npm 上的最新版本。网络异常不抛错，返回 { ok:false, code } 交给接口层处理。 */
export async function checkForUpdate(options = {}) {
  const checkedAt = Date.now()
  const current = CURRENT_VERSION
  try {
    const data = await fetchJson(options.registryUrl ?? REGISTRY_LATEST_URL, options)
    const latest = typeof data?.version === 'string' ? data.version.trim() : ''
    if (parseVersion(latest) === null) throw codedError('UPDATE_BAD_RESPONSE', 'npm 返回了无法识别的版本号')
    const diff = compareVersions(latest, current)
    return {
      ok: true,
      current,
      latest,
      hasUpdate: diff !== null && diff > 0,
      url: releaseUrlFor(latest),
      checkedAt,
    }
  } catch (error) {
    return {
      ok: false,
      code: typeof error?.code === 'string' ? error.code : 'UPDATE_FETCH_FAILED',
      message: error instanceof Error ? error.message : String(error),
      current,
      url: `${RELEASES_URL}/latest`,
      checkedAt,
    }
  }
}

function normalizeLocalized(value, maxLength) {
  const clean = (text) => (typeof text === 'string' ? text.trim().slice(0, maxLength) : '')
  if (typeof value === 'string') {
    const text = clean(value)
    return text === '' ? null : { zh: text, en: text }
  }
  if (value === null || typeof value !== 'object') return null
  let zh = clean(value.zh)
  let en = clean(value.en)
  if (zh === '' && en === '') return null
  if (zh === '') zh = en
  if (en === '') en = zh
  return { zh, en }
}

/** 校验公告数据；非法输入返回 null，合法输入返回最多 20 条标准化公告。 */
export function normalizeAnnouncements(raw) {
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : null)
  if (list === null) return null
  const items = []
  for (let index = 0; index < list.length && items.length < 20; index += 1) {
    const source = list[index]
    if (source === null || typeof source !== 'object') continue
    const title = normalizeLocalized(source.title, 120)
    if (title === null) continue
    const body = normalizeLocalized(source.body, 1200) ?? { zh: '', en: '' }
    const id = typeof source.id === 'string' && source.id.trim() !== ''
      ? source.id.trim().slice(0, 80)
      : `announcement-${index + 1}`
    const date = typeof source.date === 'string' ? source.date.trim().slice(0, 40) : ''
    const version = typeof source.version === 'string'
      ? source.version.trim().slice(0, 40)
      : (typeof source.tag === 'string' ? source.tag.trim().slice(0, 40) : '')
    items.push({ id, date, version, title, body })
  }
  return items
}

/** 读取随包携带的本地公告，始终同步返回，不联网。 */
export function readBundledAnnouncements() {
  const raw = readJson(join(ROOT, 'announcements.json'), null)
  const normalized = normalizeAnnouncements(raw)
  return normalized ?? []
}

/** 尝试从 GitHub raw 拉取最新公告；失败或格式不合法时返回 null，由调用方保留本地公告。 */
export async function fetchRemoteAnnouncements(options = {}) {
  try {
    const raw = await fetchJson(options.url ?? ANNOUNCEMENTS_URL, options)
    return normalizeAnnouncements(raw)
  } catch {
    return null
  }
}