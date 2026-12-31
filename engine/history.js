// 项目记忆的历史快照：在写入/导入/回滚前保存上一版，供面板查看差异与回滚。
// 快照保存在项目 .projectmemory/history/ 下，只做本地恢复用途，不影响记忆正文读取与注入。

import { randomBytes } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite, assertNoSymlinkPath, hasSymlinkPath } from './fsutil.js'

export const HISTORY_LIMIT = 20
const HISTORY_FILE_MAX_BYTES = 8 * 1024 * 1024

function historyDir(root) {
  return join(root, SHARD_DIR, 'history')
}

function snapshotPath(root, id) {
  return join(historyDir(root), `${id}.json`)
}

function cleanSections(sections) {
  if (!Array.isArray(sections)) return []
  return sections.map((section) => ({
    title: String(section?.title ?? '').trim(),
    body: String(section?.body ?? ''),
  })).filter((section) => section.title !== '')
}

function cleanMeta(snapshot) {
  const sections = Array.isArray(snapshot?.sections) ? snapshot.sections : []
  const storedTitles = Array.isArray(snapshot?.sectionTitles) ? snapshot.sectionTitles : []
  const sectionTitles = (storedTitles.length > 0 ? storedTitles : sections.map((item) => item?.title))
    .map((title) => String(title ?? '').trim())
    .filter(Boolean)
    .slice(0, 60)
  return {
    id: String(snapshot?.id ?? ''),
    time: Number.isFinite(Number(snapshot?.time)) ? Number(snapshot.time) : 0,
    reason: String(snapshot?.reason ?? 'write'),
    detail: String(snapshot?.detail ?? ''),
    revision: String(snapshot?.revision ?? ''),
    entries: Number.isFinite(Number(snapshot?.entries)) ? Number(snapshot.entries) : sections.length,
    chars: Number.isFinite(Number(snapshot?.chars)) ? Number(snapshot.chars) : sections.reduce((sum, item) => sum + String(item?.body ?? '').length, 0),
    sectionTitles,
  }
}

function uniqueSectionTitles(sections) {
  const titles = new Set()
  for (const section of sections) {
    if (titles.has(section.title)) return null
    titles.add(section.title)
  }
  return [...titles]
}

function snapshotDelta(beforeSections, afterSections, order) {
  if (order === null) return null
  const before = new Map(beforeSections.map((section) => [section.title, section.body]))
  const after = new Map(afterSections.map((section) => [section.title, section.body]))
  const upsert = []
  for (const section of afterSections) {
    if (before.get(section.title) !== section.body) upsert.push({ title: section.title, body: section.body })
  }
  const remove = beforeSections.map((section) => section.title).filter((title) => !after.has(title))
  return { upsert, remove, order }
}

function applyDelta(beforeSections, changes, order) {
  const map = new Map(beforeSections.map((section) => [section.title, section]))
  for (const title of Array.isArray(changes?.remove) ? changes.remove : []) map.delete(String(title))
  for (const item of Array.isArray(changes?.upsert) ? changes.upsert : []) {
    const title = String(item?.title ?? '').trim()
    if (title === '') continue
    map.set(title, { title, body: String(item?.body ?? '') })
  }
  const ordered = []
  const seen = new Set()
  const titles = Array.isArray(order) ? order : []
  for (const raw of titles) {
    const title = String(raw ?? '').trim()
    if (map.has(title) && !seen.has(title)) {
      ordered.push(map.get(title))
      seen.add(title)
    }
  }
  for (const [title, section] of map) {
    if (!seen.has(title)) ordered.push(section)
  }
  return ordered
}

function snapshotFileNames(root) {
  try {
    if (hasSymlinkPath(root, historyDir(root))) return []
    return readdirSync(historyDir(root), { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /^[a-z0-9][a-z0-9-]*\.json$/.test(entry.name))
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

function snapshotTimeFromName(name) {
  const id = name.endsWith('.json') ? name.slice(0, -5) : name
  const prefix = id.split('-')[0]
  const time = Number.parseInt(prefix, 36)
  return Number.isFinite(time) ? time : 0
}

function compareSnapshotNames(a, b) {
  return snapshotTimeFromName(b) - snapshotTimeFromName(a) || b.localeCompare(a)
}

function sortedSnapshotNames(root) {
  return snapshotFileNames(root).sort(compareSnapshotNames)
}

function readSnapshotFile(root, name) {
  try {
    const path = join(historyDir(root), name)
    if (hasSymlinkPath(root, path)) return null
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > HISTORY_FILE_MAX_BYTES) return null
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function sortedSnapshotFiles(root) {
  const rows = []
  for (const name of sortedSnapshotNames(root)) {
    const snapshot = readSnapshotFile(root, name)
    if (snapshot !== null) rows.push({ name, snapshot })
  }
  rows.sort((a, b) => (Number(b.snapshot?.time) || 0) - (Number(a.snapshot?.time) || 0) || compareSnapshotNames(a.name, b.name))
  return rows
}

function latestSnapshotFile(root) {
  for (const name of sortedSnapshotNames(root)) {
    const snapshot = readSnapshotFile(root, name)
    if (snapshot !== null) return { name, snapshot }
  }
  return undefined
}

/**
 * 在写入前记录当前记忆快照；如果与最新快照内容相同则跳过，避免重复占位。
 * 失败时返回 null，不阻断正常写入。
 */
export function recordHistory(root, memory, meta = {}) {
  try {
    if (!memory || memory.exists !== true || !Array.isArray(memory.sections)) return null
    if (hasSymlinkPath(root, historyDir(root))) return null
    const revision = String(memory.revision ?? '')
    const latestRow = latestSnapshotFile(root)
    const latest = latestRow === undefined ? undefined : cleanMeta(latestRow.snapshot)
    if (revision !== '' && latest !== undefined && latest.revision === revision) {
      if (!meta.requireBackup) return null
      const latestDetail = readHistorySnapshot(root, latest.id)
      if (latestDetail !== null && JSON.stringify(cleanSections(latestDetail.sections)) === JSON.stringify(cleanSections(memory.sections))) {
        return latestRow.snapshot
      }
    }
    const sections = cleanSections(memory.sections)
    const now = Date.now()
    // 同一毫秒内连续写入时也保持快照时间严格递增，避免倒序列举顺序随机
    const time = latest !== undefined && latest.time >= now ? latest.time + 1 : now
    const id = `${time.toString(36)}-${randomBytes(3).toString('hex')}`
    const sectionTitles = sections.map((item) => item.title).slice(0, 60)
    const base = {
      id,
      time,
      reason: String(meta.reason ?? 'write'),
      detail: String(meta.detail ?? ''),
      revision,
      entries: sections.length,
      chars: sections.reduce((sum, item) => sum + item.body.length, 0),
      sectionTitles,
      formatVersion: 2,
    }
    let snapshot
    const parentDetail = latestRow !== undefined && latest !== undefined ? readHistorySnapshot(root, latest.id) : null
    const order = uniqueSectionTitles(sections)
    if (parentDetail !== null && order !== null && uniqueSectionTitles(parentDetail.sections) !== null) {
      // 增量快照：只记录相对上一份快照发生变化的条目、删除项和标题顺序，避免每次复制全部正文。
      snapshot = {
        ...base,
        parent: latest.id,
        changes: snapshotDelta(parentDetail.sections, sections, order),
      }
    } else {
      snapshot = { ...base, sections }
    }
    const targetPath = snapshotPath(root, id)
    assertNoSymlinkPath(root, targetPath)
    mkdirSync(historyDir(root), { recursive: true })
    atomicWrite(targetPath, JSON.stringify(snapshot))
    const names = sortedSnapshotNames(root)
    const staleNames = names.slice(HISTORY_LIMIT)
    if (staleNames.length > 0) {
      // 保留链的根必须是完整快照：删除旧快照前，先把剩余最旧的一份物化为完整快照。
      const remainingNames = names.slice(0, HISTORY_LIMIT)
      const oldestRemaining = remainingNames[remainingNames.length - 1]
      if (oldestRemaining !== undefined) materializeSnapshot(root, oldestRemaining)
      for (const staleName of staleNames) {
        try { unlinkSync(join(historyDir(root), staleName)) } catch { /* 忽略清理失败 */ }
      }
    }
    return snapshot
  } catch {
    return null
  }
}

/** 把指定快照物化为完整快照（含 sections，不再依赖 parent）；失败返回 false。 */
function materializeSnapshot(root, name) {
  try {
    const raw = readSnapshotFile(root, name)
    if (raw === null || Array.isArray(raw.sections)) return raw !== null
    const id = String(raw.id ?? name.replace(/\.json$/, ''))
    const resolved = readHistorySnapshot(root, id)
    if (resolved === null) return false
    const full = {
      id: resolved.id || id,
      time: resolved.time,
      reason: resolved.reason,
      detail: resolved.detail,
      revision: resolved.revision,
      entries: resolved.entries,
      chars: resolved.chars,
      sectionTitles: resolved.sectionTitles,
      formatVersion: 2,
      sections: resolved.sections,
    }
    const targetPath = join(historyDir(root), name)
    assertNoSymlinkPath(root, targetPath)
    atomicWrite(targetPath, JSON.stringify(full))
    return true
  } catch {
    return false
  }
}


/** 按保留天数清理过期快照；retentionDays <= 0 时不清理，返回删除数量。 */
export function pruneHistory(root, retentionDays, now = Date.now()) {
  const days = Number(retentionDays)
  if (!Number.isFinite(days) || days <= 0) return 0
  const cutoff = (Number.isFinite(now) ? now : Date.now()) - days * 24 * 60 * 60 * 1000
  const rows = sortedSnapshotFiles(root)
  const removeNames = new Set()
  for (const row of rows) {
    const time = Number(row.snapshot?.time) || 0
    if (time > 0 && time < cutoff) removeNames.add(row.name)
  }
  if (removeNames.size === 0) return 0
  const remaining = rows.filter((row) => !removeNames.has(row.name))
  // 删除旧快照前，把剩余最旧快照物化为完整快照，保证增量链不会断根。
  if (remaining.length > 0) materializeSnapshot(root, remaining[remaining.length - 1].name)
  let removed = 0
  for (const name of removeNames) {
    try {
      unlinkSync(join(historyDir(root), name))
      removed += 1
    } catch { /* 忽略清理失败 */ }
  }
  return removed
}

/** 清空当前项目的全部历史快照，返回删除数量；当前记忆正文不受影响。 */
export function clearHistory(root) {
  const names = sortedSnapshotNames(root)
  let removed = 0
  for (const name of names) {
    try {
      unlinkSync(join(historyDir(root), name))
      removed += 1
    } catch { /* 忽略清理失败 */ }
  }
  return removed
}

/** 按时间倒序列出历史快照摘要（不返回正文）。 */
export function listHistory(root, limit = HISTORY_LIMIT) {
  const max = Number.isFinite(Number(limit)) ? Math.max(0, Math.min(HISTORY_LIMIT, Math.trunc(Number(limit)))) : HISTORY_LIMIT
  if (max === 0) return []
  return sortedSnapshotFiles(root).slice(0, max).map((row) => cleanMeta(row.snapshot))
}

function resolveSnapshot(root, id, seen = new Set(), depth = 0) {
  if (!/^[a-z0-9][a-z0-9-]{5,80}$/.test(id)) return null
  if (seen.has(id) || depth > HISTORY_LIMIT + 2) return null
  const raw = readSnapshotFile(root, `${id}.json`)
  if (raw === null || typeof raw !== 'object') return null
  if (Array.isArray(raw.sections)) {
    return { ...cleanMeta(raw), sections: cleanSections(raw.sections) }
  }
  const parentId = typeof raw.parent === 'string' ? raw.parent.trim() : ''
  if (parentId === '' || raw.changes === null || typeof raw.changes !== 'object') return null
  seen.add(id)
  const parent = resolveSnapshot(root, parentId, seen, depth + 1)
  if (parent === null) return null
  const changes = raw.changes
  const order = Array.isArray(changes.order) ? changes.order : (Array.isArray(raw.order) ? raw.order : [])
  const sections = applyDelta(parent.sections, changes, order)
  return { ...cleanMeta(raw), sections }
}

/** 读取一条历史快照（含 sections）；不存在或 id 非法时返回 null。 */
export function readHistorySnapshot(root, id) {
  const safeId = String(id ?? '').trim()
  if (!/^[a-z0-9][a-z0-9-]{5,80}$/.test(safeId)) return null
  try {
    return resolveSnapshot(root, safeId)
  } catch {
    return null
  }
}

function diffLines(oldText, newText) {
  const a = String(oldText ?? '').trim() === '' ? [] : String(oldText).split('\n')
  const b = String(newText ?? '').trim() === '' ? [] : String(newText).split('\n')
  const maxCells = 250000
  if (a.length * b.length > maxCells) {
    return [
      ...a.map((text) => ({ type: 'del', text })),
      ...b.map((text) => ({ type: 'add', text })),
    ]
  }
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const lines = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ type: 'same', text: a[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'del', text: a[i] })
      i += 1
    } else {
      lines.push({ type: 'add', text: b[j] })
      j += 1
    }
  }
  while (i < a.length) { lines.push({ type: 'del', text: a[i] }); i += 1 }
  while (j < b.length) { lines.push({ type: 'add', text: b[j] }); j += 1 }
  return lines
}

/** 条目级差异：added / removed / changed / unchanged；变更条目附带逐行差异。 */
export function diffMemorySections(currentSections, oldSections) {
  const current = Array.isArray(currentSections) ? currentSections : []
  const old = Array.isArray(oldSections) ? oldSections : []
  const oldMap = new Map(old.map((section) => [section.title, section]))
  const currentMap = new Map(current.map((section) => [section.title, section]))
  const summary = { added: 0, removed: 0, changed: 0, unchanged: 0 }
  const entries = []
  for (const section of current) {
    const before = oldMap.get(section.title)
    if (before === undefined) {
      summary.added += 1
      entries.push({
        title: section.title,
        status: 'added',
        lines: diffLines('', section.body),
      })
    } else if (String(before.body ?? '').trim() !== String(section.body ?? '').trim()) {
      summary.changed += 1
      entries.push({
        title: section.title,
        status: 'changed',
        lines: diffLines(before.body, section.body),
      })
    } else {
      summary.unchanged += 1
    }
  }
  for (const section of old) {
    if (currentMap.has(section.title)) continue
    summary.removed += 1
    entries.push({
      title: section.title,
      status: 'removed',
      lines: diffLines(section.body, ''),
    })
  }
  return { summary, entries }
}