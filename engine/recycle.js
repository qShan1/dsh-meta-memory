// 删除条目的回收站：只存最近少量已删条目，供误删恢复；不参与检索和注入。
// 文件放在 .projectmemory/recycle.json，不污染记忆条目与 history 快照。

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { sha1 } from './format.js'

export const RECYCLE_FILE = '.projectmemory/recycle.json'
export const RECYCLE_LIMIT = 50

function recyclePath(root) {
  return join(root, RECYCLE_FILE)
}

function cleanItem(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' ? raw.id : ''
  const title = typeof raw.title === 'string' ? raw.title : ''
  const body = typeof raw.body === 'string' ? raw.body : ''
  if (id === '' || title === '') return null
  return {
    id,
    title,
    body,
    source: typeof raw.source === 'string' ? raw.source : '',
    deletedAt: Number.isFinite(Number(raw.deletedAt)) ? Number(raw.deletedAt) : 0,
    reason: typeof raw.reason === 'string' ? raw.reason : 'delete',
  }
}

function parseRecycle(text) {
  try {
    const data = JSON.parse(text)
    if (!Array.isArray(data?.items)) return null
    return data.items.map(cleanItem).filter(Boolean).slice(0, RECYCLE_LIMIT)
  } catch {
    return null
  }
}

/** 读取回收站；文件不存在或损坏时返回空列表，不影响主流程。 */
export function readRecycle(root) {
  const path = recyclePath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    return { ok: false, code: 'SYMLINK_REFUSED', items: [] }
  }
  let primaryExists = false
  try {
    const items = parseRecycle(readFileSync(path, 'utf8'))
    primaryExists = true
    if (items !== null) return { ok: true, items }
  } catch (error) {
    if (error?.code !== 'ENOENT') primaryExists = true
  }
  try {
    const items = parseRecycle(readFileSync(`${path}.bak`, 'utf8'))
    if (items !== null) return { ok: true, items, recovered: true }
  } catch { /* 没有可用备份时继续返回损坏状态 */ }
  return primaryExists ? { ok: false, items: [] } : { ok: true, items: [] }
}

function writeRecycle(root, items) {
  const path = recyclePath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    const error = new Error('回收站路径包含符号链接，已拒绝读写。')
    error.code = 'SYMLINK_REFUSED'
    throw error
  }
  try {
    if (parseRecycle(readFileSync(path, 'utf8')) !== null) copyFileSync(path, `${path}.bak`)
  } catch { /* 首次写入或旧文件损坏时保留现有内容，不阻断回收站更新 */ }
  atomicWrite(path, JSON.stringify({ version: 1, items: items.slice(0, RECYCLE_LIMIT) }, null, 2))
}

/** 删除成功后在锁内调用：把被删条目正文记入回收站；相同正文不重复堆积。 */
export function recordRecycle(root, sections, reason = 'delete') {
  const current = readRecycle(root).items
  let changed = false
  for (const section of Array.isArray(sections) ? sections : []) {
    const title = typeof section?.title === 'string' ? section.title : ''
    const body = typeof section?.body === 'string' ? section.body : ''
    if (title === '') continue
    if (current.some((item) => item.title === title && item.body === body)) continue
    current.unshift({
      id: `r_${sha1(`${title}\n${body}\n${Date.now()}\n${randomBytes(4).toString('hex')}`)}`,
      title,
      body,
      source: typeof section?.source === 'string' ? section.source : '',
      deletedAt: Date.now(),
      reason,
    })
    changed = true
  }
  if (!changed) return current.length
  writeRecycle(root, current)
  return Math.min(current.length, RECYCLE_LIMIT)
}

export function recycleItemView(item) {
  const text = String(item?.body ?? '').replace(/\s+/g, ' ').trim()
  return {
    id: item.id,
    title: item.title,
    excerpt: text.length > 120 ? `${text.slice(0, 119)}…` : text,
    chars: String(item?.body ?? '').length,
    lines: String(item?.body ?? '') === '' ? 0 : String(item.body).split('\n').length,
    source: item.source ?? '',
    deletedAt: item.deletedAt ?? 0,
    reason: item.reason ?? 'delete',
  }
}

/** 按 id 移除回收站条目；返回被移除的原始条目（没有则 null）。 */
export function removeRecycleItem(root, id) {
  return withLockSync(root, () => {
    const current = readRecycle(root).items
    const index = current.findIndex((item) => item.id === id)
    if (index < 0) return null
    const [removed] = current.splice(index, 1)
    writeRecycle(root, current)
    return removed
  })
}
