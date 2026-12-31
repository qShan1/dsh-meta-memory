// 工作区信任登记放在用户目录，仓库自身不能替自己打开记忆访问权限。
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

export function readTrustedWorkspaces(root = habitsRoot()) {
  const path = trustPath(root)
  if (hasSymlinkPath(root, path)) return []
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw?.version !== 1 || !Array.isArray(raw.workspaces)) return []
    const seen = new Set()
    return raw.workspaces.filter((item) => {
      const value = cleanWorkspace(item)
      const key = workspaceKey(value)
      if (value === '' || key === '' || seen.has(key)) return false
      seen.add(key)
      return true
    })
  } catch {
    return []
  }
}

export function isWorkspaceTrusted(workspace, root = habitsRoot()) {
  const value = cleanWorkspace(workspace)
  if (value === '') return false
  const key = workspaceKey(value)
  return readTrustedWorkspaces(root).some((item) => workspaceKey(item) === key)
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
    const current = readTrustedWorkspaces(root)
    const next = current.filter((item) => workspaceKey(item) !== key)
    if (trusted) next.unshift(value)
    atomicWrite(path, `${JSON.stringify({ version: 1, workspaces: next }, null, 2)}\n`)
    return { ok: true, workspace: value, trusted, workspaces: next }
  })
}
