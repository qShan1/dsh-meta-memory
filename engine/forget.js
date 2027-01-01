// 遗忘记录：只保存“标题 + 正文”的哈希，不保留原文；用于阻止已遗忘内容被自动重新记住。
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseBoundaryMeta } from './boundaries.js'
import { atomicWrite, assertNoSymlinkPath, hasSymlinkPath, withLockSync } from './fsutil.js'
import { SHARD_DIR } from './format.js'
import { readMemory, saveMemory } from './store.js'
import { forgetProvenance } from './provenance.js'

export const FORGOTTEN_FILE = 'forgotten.json'
export const FORGOTTEN_VERSION = 1
export const FORGOTTEN_LIMIT = 500

export function forgottenPath(root) {
  return join(String(root ?? ''), SHARD_DIR, FORGOTTEN_FILE)
}

function normalize(text) {
  return String(text ?? '').replace(/\s+/gu, '').toLowerCase()
}

export function contentHash(title, body) {
  const plain = parseBoundaryMeta(String(body ?? '')).content
  return createHash('sha256').update(`${normalize(title)}\n${normalize(plain)}`).digest('hex')
}

export function readForgotten(root) {
  const path = forgottenPath(root)
  if (hasSymlinkPath(root, path)) return { version: FORGOTTEN_VERSION, items: [], broken: true }
  if (!existsSync(path)) return { version: FORGOTTEN_VERSION, items: [] }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw === null || typeof raw !== 'object' || !Array.isArray(raw.items)) {
      return { version: FORGOTTEN_VERSION, items: [], broken: true }
    }
    const items = raw.items
      .filter((item) => item !== null && typeof item === 'object'
        && typeof item.hash === 'string' && item.hash.length === 64
        && typeof item.at === 'number' && Number.isFinite(item.at))
      .slice(-FORGOTTEN_LIMIT)
      .map((item) => ({ hash: item.hash, at: item.at }))
    return { version: FORGOTTEN_VERSION, items }
  } catch {
    return { version: FORGOTTEN_VERSION, items: [], broken: true }
  }
}

export function isForgotten(root, title, body) {
  if (typeof title !== 'string' || typeof body !== 'string') return false
  const hash = contentHash(title, body)
  return readForgotten(root).items.some((item) => item.hash === hash)
}

export function recordForgotten(root, title, body, now = Date.now()) {
  assertNoSymlinkPath(root, forgottenPath(root))
  return withLockSync(root, () => {
    const list = readForgotten(root)
    const hash = contentHash(title, body)
    const items = list.items.filter((item) => item.hash !== hash)
    items.push({ hash, at: now })
    const next = { version: FORGOTTEN_VERSION, items: items.slice(-FORGOTTEN_LIMIT) }
    atomicWrite(forgottenPath(root), `${JSON.stringify(next, null, 2)}\n`)
    return { hash, count: next.items.length }
  })
}

export async function forgetMemory(root, title, expectedRevision) {
  const name = typeof title === 'string' ? title.trim() : ''
  if (name === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少要遗忘的条目标题。' }
  const memory = readMemory(root)
  const section = memory.sections.find((row) => row.title === name)
  if (!section) return { ok: false, code: 'NOT_FOUND', message: `没有找到「${name}」这一条。` }
  const removed = await saveMemory(root, { title: name, mode: 'delete', expectedRevision }, {})
  if (!removed.ok) return removed
  try { forgetProvenance(root, name) } catch { /* 来源链清理失败不影响遗忘 */ }
  let recorded
  try { recorded = recordForgotten(root, name, section.body) } catch (error) {
    return { ok: false, code: error?.code === 'SYMLINK_REFUSED' ? 'SYMLINK_REFUSED' : 'WRITE_FAILED', message: `条目已删除，但遗忘记录写入失败：${error instanceof Error ? error.message : String(error)}` }
  }
  return { ok: true, title: name, hash: recorded.hash, forgotten: recorded.count }
}