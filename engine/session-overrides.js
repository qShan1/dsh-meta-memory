// 会话级设置覆盖：只记录该会话临时关闭自动召回等少量开关，不改项目设置，也不删除历史。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { SHARD_DIR } from './format.js'

export const SESSION_OVERRIDES_FILE = 'session-overrides.json'
export const SESSION_OVERRIDES_LIMIT = 100

export function sessionOverridesPath(root) {
  return join(String(root ?? ''), SHARD_DIR, SESSION_OVERRIDES_FILE)
}

export function readSessionOverrides(root) {
  const path = sessionOverridesPath(root)
  if (hasSymlinkPath(root, path)) return {}
  if (!existsSync(path)) return {}
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out = {}
    for (const [id, value] of Object.entries(raw).slice(-SESSION_OVERRIDES_LIMIT)) {
      if (typeof id !== 'string' || id === '' || value === null || typeof value !== 'object') continue
      if (typeof value.autoRecall !== 'boolean') continue
      out[id] = { autoRecall: value.autoRecall, updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0 }
    }
    return out
  } catch {
    return {}
  }
}

export function getSessionOverride(root, sessionId) {
  const id = typeof sessionId === 'string' ? sessionId.trim() : ''
  if (id === '') return null
  return readSessionOverrides(root)[id] ?? null
}

export function setSessionOverride(root, sessionId, patch, now = Date.now()) {
  const id = typeof sessionId === 'string' ? sessionId.trim() : ''
  if (id === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少会话 ID。' }
  return withLockSync(root, () => {
    if (hasSymlinkPath(root, sessionOverridesPath(root))) {
      return { ok: false, code: 'SYMLINK_REFUSED', message: '会话设置路径包含符号链接，已拒绝读写。' }
    }
    const current = readSessionOverrides(root)
    const previous = current[id] ?? {}
    const next = {
      autoRecall: typeof patch?.autoRecall === 'boolean' ? patch.autoRecall : (typeof previous.autoRecall === 'boolean' ? previous.autoRecall : true),
      updatedAt: now,
    }
    current[id] = next
    const entries = Object.entries(current).slice(-SESSION_OVERRIDES_LIMIT)
    atomicWrite(sessionOverridesPath(root), `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`)
    return { ok: true, sessionId: id, override: next }
  })
}