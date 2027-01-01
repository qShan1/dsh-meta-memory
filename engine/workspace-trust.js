// 工作区信任登记放在用户目录；默认信任，只有用户显式取消信任的工作区才被阻断。
import { isAbsolute, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { habitsRoot } from './habits.js'
import { workspaceKey } from './host.js'

export const WORKSPACE_TRUST_FILE = 'trusted-workspaces.json'

function trustPath(root = habitsRoot()) {
  return resolve(root, WORKSPACE_TRUST_FILE)
}

function cleanWorkspace(path) {
  const value = typeof path === 'string' ? path.trim() : ''
  return value !== '' && isAbsolute(value) ? value : ''
}

function readTrustRecord(root = habitsRoot()) {
  const path = trustPath(root)
  if (hasSymlinkPath(root, path)) return { version: 2, untrusted: [] }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    // 旧版记录的是显式可信列表；默认信任后旧列表不再需要，且不会把任何项目标记为不信任。
    if (raw?.version !== 2 || !Array.isArray(raw.untrusted)) return { version: 2, untrusted: [] }
    const seen = new Set()
    const untrusted = raw.untrusted.filter((item) => {
      const value = cleanWorkspace(item)
      const key = workspaceKey(value)
      if (value === '' || key === '' || seen.has(key)) return false
      seen.add(key)
      return true
    })
    return { version: 2, untrusted }
  } catch {
    return { version: 2, untrusted: [] }
  }
}

export function readUntrustedWorkspaces(root = habitsRoot()) {
  return readTrustRecord(root).untrusted
}

/** 兼容旧调用：返回当前被显式取消信任的工作区列表。 */
export function readTrustedWorkspaces(root = habitsRoot()) {
  return readUntrustedWorkspaces(root)
}

export function isWorkspaceTrusted(workspace, root = habitsRoot()) {
  const value = cleanWorkspace(workspace)
  if (value === '') return false
  const key = workspaceKey(value)
  return !readUntrustedWorkspaces(root).some((item) => workspaceKey(item) === key)
}

export function setWorkspaceTrusted(workspace, trusted, root = habitsRoot()) {
  const value = cleanWorkspace(workspace)
  if (value === '' || typeof trusted !== 'boolean') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '需要绝对项目路径和明确的信任状态。' }
  }
  const path = trustPath(root)
  return withLockSync(root, () => {
    if (hasSymlinkPath(root, path)) {
      return { ok: false, code: 'SYMLINK_REFUSED', message: '信任登记路径包含符号链接，已拒绝读写。' }
    }
    const key = workspaceKey(value)
    const current = readUntrustedWorkspaces(root)
    const next = current.filter((item) => workspaceKey(item) !== key)
    // trusted=true 表示恢复默认信任；trusted=false 才写入显式不信任名单。
    if (!trusted) next.unshift(value)
    atomicWrite(path, `${JSON.stringify({ version: 2, untrusted: next }, null, 2)}\n`)
    return { ok: true, workspace: value, trusted, workspaces: next }
  })
}
