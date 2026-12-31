// 导入来源登记：把一次导入的条目按来源（旧文件/旧记忆）分组，登记确定性指纹，
// 支持重复登记去重、撤销来源，撤销后仍可回溯条目来自哪个来源。
// 登记数据只保存在项目 .projectmemory/ 下，不参与检索、注入或导出；
// 写入沿用 fsutil 的原子写、.bak 回退与跨进程锁写法。

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR, sha1 } from './format.js'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'

export const ORIGIN_FILE = 'import-origins.json'
export const ORIGIN_VERSION = 1
// 单个来源最多保留的条目指纹数量，防止异常大的导入撑爆登记文件。
export const ORIGIN_ENTRY_LIMIT = 500

function originPath(root) {
  return join(String(root ?? ''), SHARD_DIR, ORIGIN_FILE)
}

function nonNegInt(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

/** 归一化用于指纹计算的文本：统一换行、去首尾空白；空白折叠交给条目指纹本身处理。 */
export function normalizeOriginText(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').trim()
}

/** 条目指纹：标题 + 正文归一化后做 sha1，同样内容永远得到同一指纹。 */
export function entryFingerprint(title, body) {
  return sha1(`${normalizeOriginText(title)}\n${normalizeOriginText(body)}`, 16)
}

/** 来源指纹：来源名 + 全部条目指纹排序后做 sha1，保证与条目顺序无关。 */
export function sourceFingerprint(sourceName, entries) {
  const fingerprints = (Array.isArray(entries) ? entries : [])
    .map((entry) => String(entry?.fingerprint ?? ''))
    .filter((fp) => fp !== '')
    .sort()
  return sha1(`${normalizeOriginText(sourceName)}\n${fingerprints.join('\n')}`, 16)
}

/** 确定性来源 id：由来源名与来源指纹派生，同一批内容重复登记得到同一个 id。 */
export function computeSourceId(sourceName, fingerprint) {
  return sha1(`origin:${normalizeOriginText(sourceName)}:${fingerprint}`, 12)
}

function cleanEntry(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const title = String(raw.title ?? '').trim().slice(0, 120)
  const fingerprint = String(raw.fingerprint ?? '').trim().slice(0, 40)
  if (title === '' || fingerprint === '') return null
  return {
    title,
    fingerprint,
    importedAt: nonNegInt(raw.importedAt),
  }
}

function cleanSource(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const sourceId = String(raw.sourceId ?? '').trim().slice(0, 120)
  if (sourceId === '') return null
  return {
    sourceId,
    sourceName: String(raw.sourceName ?? '').trim().slice(0, 120),
    fingerprint: String(raw.fingerprint ?? '').trim().slice(0, 40),
    createdAt: nonNegInt(raw.createdAt),
    revoked: raw.revoked === true,
    entries: Array.isArray(raw.entries) ? raw.entries.map(cleanEntry).filter(Boolean).slice(0, ORIGIN_ENTRY_LIMIT) : [],
  }
}

function parseOrigins(text) {
  try {
    const data = JSON.parse(text)
    if (data === null || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.sources)) return null
    return data.sources.map(cleanSource).filter(Boolean)
  } catch {
    return null
  }
}

/** 读取全部来源登记；主文件损坏时回退 .bak，都不可用时返回空列表。 */
export function readOrigins(root) {
  const path = originPath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    return { ok: false, code: 'SYMLINK_REFUSED', sources: [] }
  }
  let primaryExists = false
  try {
    const sources = parseOrigins(readFileSync(path, 'utf8'))
    primaryExists = true
    if (sources !== null) return { ok: true, sources }
  } catch (error) {
    if (error?.code !== 'ENOENT') primaryExists = true
  }
  try {
    const sources = parseOrigins(readFileSync(`${path}.bak`, 'utf8'))
    if (sources !== null) return { ok: true, sources, recovered: true }
  } catch { /* 没有可用备份时继续返回空状态 */ }
  return primaryExists ? { ok: false, sources: [] } : { ok: true, sources: [] }
}

function writeOrigins(root, sources) {
  const path = originPath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    const error = new Error('导入来源路径包含符号链接，已拒绝读写。')
    error.code = 'SYMLINK_REFUSED'
    throw error
  }
  try {
    if (parseOrigins(readFileSync(path, 'utf8')) !== null) copyFileSync(path, `${path}.bak`)
  } catch { /* 首次写入或旧文件损坏时保留现有内容，不阻断更新 */ }
  atomicWrite(path, JSON.stringify({ version: ORIGIN_VERSION, sources }, null, 2))
}

/**
 * 按来源把扫描条目分组。条目上的 sourceId 优先，其次 source（来源文件名）；
 * 保持首次出现顺序，返回 [{ sourceId, sourceName, sections }]。纯函数，不落盘。
 */
export function groupBySource(sections) {
  const list = Array.isArray(sections) ? sections : []
  const groups = new Map()
  for (const section of list) {
    if (section === null || typeof section !== 'object') continue
    const sourceId = String(section.sourceId ?? '').trim()
    const sourceName = String(section.source ?? '').trim()
    const key = sourceId !== '' ? sourceId : sourceName
    let group = groups.get(key)
    if (group === undefined) {
      group = { sourceId: sourceId || sourceName, sourceName, sections: [] }
      groups.set(key, group)
    }
    group.sections.push(section)
  }
  return [...groups.values()]
}

/**
 * 标记列表内同名条目：标题出现多次时，对应条目 duplicate=true。
 * 返回新数组，不改动入参。
 */
export function markDuplicateTitles(sections) {
  const list = Array.isArray(sections) ? sections : []
  const counts = new Map()
  for (const section of list) {
    const title = String(section?.title ?? '')
    counts.set(title, (counts.get(title) ?? 0) + 1)
  }
  return list.map((section) => ({ ...section, duplicate: (counts.get(String(section?.title ?? '')) ?? 0) > 1 }))
}

/**
 * 同名跳过标记：标题已在目标记忆中存在（existingTitles），或在本次列表中属于重复出现的
 * 后续条目时，skip=true；首次出现的重复条目不跳过。返回新数组，附带 duplicate 标记。
 */
export function flagSkippable(sections, existingTitles = []) {
  const list = Array.isArray(sections) ? sections : []
  const existing = new Set((Array.isArray(existingTitles) ? existingTitles : []).map((title) => String(title ?? '')))
  const counts = new Map()
  for (const section of list) {
    const title = String(section?.title ?? '')
    counts.set(title, (counts.get(title) ?? 0) + 1)
  }
  const seen = new Set()
  return list.map((section) => {
    const title = String(section?.title ?? '')
    const duplicate = (counts.get(title) ?? 0) > 1
    const skip = existing.has(title) || seen.has(title)
    seen.add(title)
    return { ...section, duplicate, skip }
  })
}

/** 列出来源登记；默认只返回未撤销来源，includeRevoked=true 时连同已撤销来源一起返回。 */
export function listOrigins(root, options = {}) {
  const opts = options && typeof options === 'object' ? options : {}
  const includeRevoked = opts.includeRevoked === true
  const sources = readOrigins(root).sources
  return includeRevoked ? sources : sources.filter((source) => !source.revoked)
}

function buildBatchEntries(batch) {
  const sections = Array.isArray(batch?.sections) ? batch.sections : []
  const entries = []
  for (const section of sections) {
    const title = String(section?.title ?? '').trim()
    const body = String(section?.body ?? '')
    if (title === '') continue
    entries.push({ title, fingerprint: entryFingerprint(title, body), importedAt: Date.now() })
  }
  return entries
}

/**
 * 登记一批导入来源。重复登记同一批内容时按指纹去重，不会重复堆积条目；
 * 已撤销的来源再次登记后恢复为有效。
 * @param {string} root 项目根目录
 * @param {Array<{ sourceName: string, sourceId?: string, sections: Array<{ title: string, body: string }> }>} batches
 * @returns {{ ok: true, registered: number, sources: Array }} 本次新增登记的条目数与当前来源列表
 */
export function registerOrigins(root, batches) {
  const batchList = Array.isArray(batches) ? batches : []
  return withLockSync(root, () => {
    const current = readOrigins(root).sources
    let registered = 0
    for (const batch of batchList) {
      const sourceName = String(batch?.sourceName ?? '').trim().slice(0, 120)
      const providedId = String(batch?.sourceId ?? '').trim().slice(0, 120)
      const entries = buildBatchEntries(batch)
      if (entries.length === 0) continue
      const fingerprint = sourceFingerprint(sourceName, entries)
      const sourceId = providedId || computeSourceId(sourceName, fingerprint)
      const existing = current.find((source) => source.sourceId === sourceId)
      if (existing === undefined) {
        current.push({
          sourceId,
          sourceName,
          fingerprint,
          createdAt: Date.now(),
          revoked: false,
          entries: entries.slice(0, ORIGIN_ENTRY_LIMIT),
        })
        registered += entries.length
        continue
      }
      // 重复登记：已有指纹不再重复记录；撤销过的来源重新登记时恢复有效。
      const known = new Set(existing.entries.map((entry) => entry.fingerprint))
      for (const entry of entries) {
        if (known.has(entry.fingerprint)) continue
        existing.entries.push(entry)
        known.add(entry.fingerprint)
        registered += 1
      }
      existing.entries = existing.entries.slice(0, ORIGIN_ENTRY_LIMIT)
      existing.sourceName = existing.sourceName || sourceName
      existing.fingerprint = fingerprint
      existing.revoked = false
    }
    writeOrigins(root, current)
    return { ok: true, registered, sources: current }
  })
}

/**
 * 撤销来源：标记 revoked=true，条目指纹保留在登记文件中，仍可被回溯识别。
 * @returns {{ ok: true, source: object }} 或 { ok: false, code: 'NOT_FOUND' }
 */
export function revokeOrigin(root, sourceId) {
  const target = String(sourceId ?? '').trim()
  return withLockSync(root, () => {
    const current = readOrigins(root).sources
    const source = current.find((item) => item.sourceId === target)
    if (source === undefined) return { ok: false, code: 'NOT_FOUND' }
    source.revoked = true
    writeOrigins(root, current)
    return { ok: true, source }
  })
}

/** 按条目指纹回溯来源（含已撤销来源）；找不到返回 null。 */
export function lookupEntry(root, title, fingerprint) {
  const targetFp = String(fingerprint ?? '').trim()
  const targetTitle = String(title ?? '').trim()
  for (const source of readOrigins(root).sources) {
    const entry = source.entries.find((item) => item.fingerprint === targetFp)
    if (entry !== undefined) {
      return { sourceId: source.sourceId, sourceName: source.sourceName, revoked: source.revoked, entry }
    }
    if (targetFp === '' && targetTitle !== '') {
      const byTitle = source.entries.find((item) => item.title === targetTitle)
      if (byTitle !== undefined) {
        return { sourceId: source.sourceId, sourceName: source.sourceName, revoked: source.revoked, entry: byTitle }
      }
    }
  }
  return null
}

/** 条目是否已登记在某个有效（未撤销）来源下。 */
export function isEntryImported(root, title, fingerprint) {
  const hit = lookupEntry(root, title, fingerprint)
  return hit !== null && !hit.revoked
}

/** 判断来源 id 是否存在（含已撤销）。 */
export function hasOrigin(root, sourceId) {
  const target = String(sourceId ?? '').trim()
  return readOrigins(root).sources.some((source) => source.sourceId === target)
}
