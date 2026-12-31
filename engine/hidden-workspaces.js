// 总控台「从列表移除」：只隐藏插件总控里的项目条目，不改 DSH 工作区登记表，也不删除任何项目文件。
// 存在 ~/.dsh/meta-memory/hidden-workspaces.json（可用 DSH_META_MEMORY_HOME 覆盖），可在全局设置里一键恢复。

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, hasSymlinkPath, withLockSync } from './fsutil.js'
import { habitsRoot } from './habits.js'
import { workspaceKey } from './host.js'

export const HIDDEN_WORKSPACES_FILE = 'hidden-workspaces.json'

function hiddenPath(root = habitsRoot()) {
  return join(root, HIDDEN_WORKSPACES_FILE)
}

/** 读取被隐藏的项目路径（保存原始路径，便于恢复后仍可读）。 */
export function readHiddenWorkspaces(root = habitsRoot()) {
  try {
    if (hasSymlinkPath(root, hiddenPath(root))) return []
    const raw = JSON.parse(readFileSync(hiddenPath(root), 'utf8'))
    const list = Array.isArray(raw?.workspaces) ? raw.workspaces : (Array.isArray(raw) ? raw : [])
    return [...new Set(list.filter((item) => typeof item === 'string' && item.trim() !== '').map((item) => item.trim()))]
  } catch {
    return []
  }
}

export function isHiddenWorkspace(path, list) {
  const key = workspaceKey(path)
  if (key === '') return false
  return (Array.isArray(list) ? list : readHiddenWorkspaces()).some((item) => workspaceKey(item) === key)
}

/** 隐藏或恢复一个项目；返回最新隐藏列表。 */
export function setWorkspaceHidden(path, hidden, root = habitsRoot()) {
  const value = typeof path === 'string' ? path.trim() : ''
  if (value === '') return readHiddenWorkspaces(root)
  return withLockSync(root, () => {
    if (hasSymlinkPath(root, hiddenPath(root))) return readHiddenWorkspaces(root)
    const current = readHiddenWorkspaces(root)
    const key = workspaceKey(value)
    const rest = current.filter((item) => workspaceKey(item) !== key)
    const next = hidden === true ? [...rest, value] : rest
    atomicWrite(hiddenPath(root), `${JSON.stringify({ version: 1, workspaces: next }, null, 2)}\n`)
    return next
  })
}

/** 恢复全部隐藏项目（清空名单）。 */
export function restoreHiddenWorkspaces(root = habitsRoot()) {
  return withLockSync(root, () => {
    if (hasSymlinkPath(root, hiddenPath(root))) return []
    atomicWrite(hiddenPath(root), `${JSON.stringify({ version: 1, workspaces: [] }, null, 2)}\n`)
    return []
  })
}