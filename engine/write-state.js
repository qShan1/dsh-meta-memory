// 写入版本护栏：记录插件最后一次写入后的 revision。
// 如果用户或其他工具手动改了 PROJECT_MEMORY.md / 分片，下一次无 expectedRevision 的写入不会直接覆盖，
// 而是返回冲突，要求重新读取并显式携带最新 revision（或走面板/工具确认流程）后再写。

import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite, hasSymlinkPath } from './fsutil.js'

export const WRITE_STATE_FILE = 'write-state.json'
export const WRITE_STATE_VERSION = 1

export function writeStatePath(root) {
  return join(String(root ?? ''), SHARD_DIR, WRITE_STATE_FILE)
}

function parseState(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const revision = typeof raw.revision === 'string' ? raw.revision.trim() : ''
  if (revision === '' || revision.length > 128) return null
  return {
    version: WRITE_STATE_VERSION,
    revision,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
  }
}

/**
 * 读取写入护栏状态，区分三种情况：
 * - 正常：revision 非空（主文件损坏时回退 .bak）
 * - 旧项目无状态：主文件与 .bak 都不存在，revision 为空、corrupt:false（放行首写）
 * - 状态损坏：文件存在但无法解析或没有有效 revision，corrupt:true（护栏必须拦截）
 */
export function readWriteState(root) {
  const path = writeStatePath(root)
  if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) {
    return { version: WRITE_STATE_VERSION, revision: '', updatedAt: 0, corrupt: true }
  }
  let sawFile = false
  for (const candidate of [path, `${path}.bak`]) {
    try {
      const parsed = parseState(candidate)
      if (parsed !== null) return { ...parsed, corrupt: false }
      sawFile = true
    } catch (error) {
      // ENOTDIR：.projectmemory 被同名文件占用时，状态文件等同于不存在，按旧项目无状态处理。
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        if (existsSync(candidate)) sawFile = true
      } else sawFile = true
    }
  }
  return { version: WRITE_STATE_VERSION, revision: '', updatedAt: 0, corrupt: sawFile }
}

/** 记录本次插件写入后的 revision；失败不影响主写入结果。 */
export function recordKnownRevision(root, revision, now = Date.now()) {
  const value = typeof revision === 'string' ? revision.trim() : ''
  if (value === '') return
  try {
    // 只有项目已经采用 .projectmemory 多文件目录时才写护栏状态，避免单文件项目凭空多出隐藏目录。
    if (!existsSync(join(String(root ?? ''), SHARD_DIR))) return
    const path = writeStatePath(root)
    if (hasSymlinkPath(root, path) || hasSymlinkPath(root, `${path}.bak`)) return
    try { if (existsSync(path)) copyFileSync(path, `${path}.bak`) } catch { /* 备份失败不阻断本次写入 */ }
    atomicWrite(path, `${JSON.stringify({ version: WRITE_STATE_VERSION, revision: value, updatedAt: now }, null, 2)}\n`)
  } catch { /* 护栏状态写失败时不阻断正常保存 */ }
}

/**
 * 写入前检查：如果存在已记录版本，且当前 revision 与之不同，说明文件被外部改过。
 * 没有记录过状态（旧项目第一次升级/首次写入）时不拦截，写入成功后会开始记录。
 */
export function externalModificationGuard(root, currentRevision) {
  const state = readWriteState(root)
  if (state.corrupt) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      stateCorrupt: true,
      message: '写入护栏状态文件损坏，无法确认记忆是否被外部修改；已停止自动覆盖。请重新读取并核对内容，然后携带最新 expectedRevision 再写。',
      currentRevision,
    }
  }
  if (!state.revision) return null
  if (state.revision === currentRevision) return null
  return {
    ok: false,
    code: 'REVISION_CONFLICT',
    message: '检测到项目记忆在上次写入后被外部修改（可能手动编辑了 PROJECT_MEMORY.md 或分片）；已停止覆盖。请重新读取并核对内容，然后携带最新 expectedRevision 再写。',
    currentRevision,
  }
}

export function hasWriteState(root) {
  const path = writeStatePath(root)
  return existsSync(path) && !hasSymlinkPath(root, path)
}