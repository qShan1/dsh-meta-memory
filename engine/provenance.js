// 条目来源链：记录每条记忆从哪里来、何时创建、最近一次修改以及变更历史。
// 独立保存在 .projectmemory/provenance.json，不改 Markdown 元信息行，不参与检索、注入或导出；
// 主文件损坏时回退 .bak，仍不可用时当作暂无记录，不阻断记忆写入。

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { entryFingerprint, lookupEntry, readOrigins } from './import-origin.js'

export const PROVENANCE_FILE = 'provenance.json'
export const PROVENANCE_VERSION = 1
export const PROVENANCE_HISTORY_LIMIT = 12

export const PROVENANCE_SOURCES = Object.freeze(['manual', 'auto', 'import', 'merge', 'restore', 'meta', 'legacy'])

function provenancePath(root) {
  return join(String(root ?? ''), SHARD_DIR, PROVENANCE_FILE)
}

function normalizeSource(value) {
  const key = String(value ?? '').trim().toLowerCase()
  return PROVENANCE_SOURCES.includes(key) ? key : 'manual'
}

function normalizeAction(value, fallback = 'write') {
  const key = String(value ?? '').trim().toLowerCase()
  return ['create', 'update', 'append', 'delete', 'meta', 'import', 'restore'].includes(key) ? key : fallback
}

function cleanEvent(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const at = Number(raw.at)
  if (!Number.isFinite(at) || at <= 0) return null
  return {
    at: Math.round(at),
    source: normalizeSource(raw.source),
    action: normalizeAction(raw.action),
    chars: Number.isFinite(Number(raw.chars)) ? Math.max(0, Math.round(Number(raw.chars))) : 0,
    lines: Number.isFinite(Number(raw.lines)) ? Math.max(0, Math.round(Number(raw.lines))) : 0,
  }
}

function cleanEntry(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const createdAt = Number(raw.createdAt)
  const updatedAt = Number(raw.updatedAt)
  const history = Array.isArray(raw.history)
    ? raw.history.map(cleanEvent).filter(Boolean).slice(-PROVENANCE_HISTORY_LIMIT)
    : []
  if (!Number.isFinite(createdAt) || createdAt <= 0) return null
  return {
    source: normalizeSource(raw.source),
    createdAt: Math.round(createdAt),
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.round(updatedAt) : Math.round(createdAt),
    history,
  }
}

function setOwn(target, key, value) {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

function parseProvenance(text) {
  try {
    const data = JSON.parse(text)
    if (data === null || typeof data !== 'object' || Array.isArray(data)) return null
    const rawEntries = data.entries !== null && typeof data.entries === 'object' && !Array.isArray(data.entries) ? data.entries : {}
    const entries = {}
    for (const [title, value] of Object.entries(rawEntries)) {
      const key = String(title ?? '').trim()
      if (key === '') continue
      const entry = cleanEntry(value)
      if (entry !== null) setOwn(entries, key, entry)
    }
    return entries
  } catch {
    return null
  }
}

/** 读取全部来源链；损坏时尝试 .bak，仍不可用返回空表。 */
export function readProvenance(root) {
  const path = provenancePath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    return { ok: false, code: 'SYMLINK_REFUSED', entries: {} }
  }
  let primaryExists = false
  try {
    const entries = parseProvenance(readFileSync(path, 'utf8'))
    primaryExists = true
    if (entries !== null) return { ok: true, entries }
  } catch (error) {
    if (error?.code !== 'ENOENT') primaryExists = true
  }
  try {
    const entries = parseProvenance(readFileSync(`${path}.bak`, 'utf8'))
    if (entries !== null) return { ok: true, entries, recovered: true }
  } catch { /* 没有可用备份 */ }
  return primaryExists ? { ok: false, entries: {} } : { ok: true, entries: {} }
}

function writeProvenance(root, entries) {
  const path = provenancePath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    const error = new Error('来源链路径包含符号链接，已拒绝读写。')
    error.code = 'SYMLINK_REFUSED'
    throw error
  }
  try {
    if (parseProvenance(readFileSync(path, 'utf8')) !== null) copyFileSync(path, `${path}.bak`)
  } catch { /* 首次写入或旧文件损坏时保留现有内容 */ }
  atomicWrite(path, JSON.stringify({ version: PROVENANCE_VERSION, entries }, null, 2))
}

/**
 * 记录一次条目变更。调用方必须已持有项目锁（saveMemory/replaceAllMemory 内部）。
 * 首次记录写入 source/createdAt；已有来源不会被 meta 等后续操作覆盖。
 */
export function recordProvenance(root, records) {
  const list = Array.isArray(records) ? records : [records]
  if (list.length === 0) return { ok: true, recorded: 0 }
  try {
    if (hasSymlinkPath(root, provenancePath(root))) return { ok: false, code: 'SYMLINK_REFUSED' }
    const entries = readProvenance(root).entries
    let recorded = 0
    const now = Date.now()
    for (const item of list) {
      const title = String(item?.title ?? '').trim()
      if (title === '') continue
      const source = normalizeSource(item.source)
      const action = normalizeAction(item.action, 'write')
      const at = Number.isFinite(Number(item.at)) && Number(item.at) > 0 ? Math.round(Number(item.at)) : now
      const chars = Number.isFinite(Number(item.chars)) ? Math.max(0, Math.round(Number(item.chars))) : 0
      const lines = Number.isFinite(Number(item.lines)) ? Math.max(0, Math.round(Number(item.lines))) : 0
      const existing = Object.hasOwn(entries, title) ? entries[title] : undefined
      const event = { at, source, action, chars, lines }
      if (existing === undefined) {
        setOwn(entries, title, {
          source: source === 'meta' ? 'manual' : source,
          createdAt: at,
          updatedAt: at,
          history: [event],
        })
      } else {
        // 保留首次来源；仅当已有来源为空或为 legacy 且新来源更具体时更新。
        if ((existing.source === 'legacy' || existing.source === '') && source !== 'meta') existing.source = source
        existing.updatedAt = Math.max(existing.updatedAt, at)
        existing.history = [...(Array.isArray(existing.history) ? existing.history : []), event].slice(-PROVENANCE_HISTORY_LIMIT)
      }
      recorded += 1
    }
    if (recorded > 0) writeProvenance(root, entries)
    return { ok: true, recorded }
  } catch {
    // 来源链是辅助信息，写入失败不影响记忆主流程。
    return { ok: false, recorded: 0 }
  }
}

/** 单条来源链视图；没有记录时返回 null。 */
export function provenanceView(root, title) {
  const key = String(title ?? '').trim()
  if (key === '') return null
  const entries = readProvenance(root).entries
  const entry = Object.hasOwn(entries, key) ? entries[key] : undefined
  if (entry === undefined) return null
  const last = entry.history.length > 0 ? entry.history[entry.history.length - 1] : null
  return {
    source: entry.source,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    lastAction: last?.action ?? '',
    history: entry.history.map((item) => ({ ...item })),
  }
}

/** 旧版导入条目回退来源：没有来源链记录时，从既有 import-origins 登记里按指纹回溯来源名。 */
export function legacyImportProvenance(root, title, body) {
  const key = String(title ?? '').trim()
  if (key === '') return null
  try {
    const hit = lookupEntry(root, key, entryFingerprint(key, body)) ?? lookupEntry(root, key, '')
    if (hit === null) return null
    const at = Number(hit.entry?.importedAt)
    const time = Number.isFinite(at) && at > 0 ? Math.round(at) : 0
    return {
      source: 'import',
      legacy: true,
      sourceName: String(hit.sourceName ?? '').slice(0, 120),
      revoked: hit.revoked === true,
      createdAt: time,
      updatedAt: time,
      lastAction: 'import',
      history: [],
    }
  } catch {
    return null
  }
}

/** 供目录列表一次性查询旧导入来源：按条目指纹与标题建索引，避免逐条读取登记文件。 */
export function buildLegacyImportSourceMap(root) {
  const map = new Map()
  try {
    for (const source of readOrigins(root).sources) {
      const value = { sourceName: source.sourceName, revoked: source.revoked === true }
      for (const entry of source.entries) {
        if (typeof entry?.fingerprint === 'string' && entry.fingerprint !== '' && !map.has(`f:${entry.fingerprint}`)) map.set(`f:${entry.fingerprint}`, value)
        if (typeof entry?.title === 'string' && entry.title !== '' && !map.has(`t:${entry.title}`)) map.set(`t:${entry.title}`, value)
      }
    }
  } catch { /* 来源登记不可用时返回空索引 */ }
  return map
}

export function legacySourceFromMap(map, title, body) {
  const key = String(title ?? '').trim()
  if (key === '' || !(map instanceof Map)) return null
  const byFp = map.get(`f:${entryFingerprint(key, body)}`)
  if (byFp !== undefined) return byFp
  return map.get(`t:${key}`) ?? null
}

/** 删除来源链记录（仅内部维护/彻底遗忘时使用）；自行获取项目锁，避免与并发写入互相覆盖。 */
export function forgetProvenance(root, title) {
  const key = String(title ?? '').trim()
  if (key === '') return { ok: true, removed: false }
  try {
    return withLockSync(root, () => {
      const entries = readProvenance(root).entries
      if (!Object.hasOwn(entries, key)) return { ok: true, removed: false }
      delete entries[key]
      writeProvenance(root, entries)
      return { ok: true, removed: true }
    })
  } catch {
    return { ok: false, removed: false }
  }
}
