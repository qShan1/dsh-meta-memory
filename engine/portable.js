// 可移植记忆交换格式：JSON 包装器，不改变 PROJECT_MEMORY.md 作为唯一事实源。
// 格式标识 meta-memory/v2，便于导出、备份、跨智能体迁移；MCP/其他工具可直接读取 sections。

import { readdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { readMemory, saveMemory, replaceAllMemory, validateEntry, MEMORY_FILE, SHARD_DIR, isHandoffTitle } from './store.js'
import { redactSecrets } from './format.js'
import { atomicWrite, hasSymlinkPath, rollbackFiles, withLock } from './fsutil.js'
import { invalidateMemory } from './snapshot.js'
import { recordKnownRevision } from './write-state.js'

export const FORMAT_ID = 'meta-memory/v2'

export function exportMemory(root) {
  const memory = readMemory(root)
  return {
    format: FORMAT_ID,
    file: MEMORY_FILE,
    revision: memory.revision,
    exportedAt: new Date().toISOString(),
    redacted: true,
    sections: memory.sections.map((section) => ({ title: redactSecrets(section.title), body: redactSecrets(section.body) })),
  }
}

export function serializeExport(root) {
  return JSON.stringify(exportMemory(root), null, 2) + '\n'
}

function normalizeImport(data) {
  if (data === null || typeof data !== 'object') return { ok: false, message: '导入文件不是 JSON 对象。' }
  if (typeof data.format !== 'string' || data.format !== FORMAT_ID) {
    return { ok: false, message: `不支持的格式标识：${String(data.format ?? '（缺少 format）')}。` }
  }
  if (!Array.isArray(data.sections)) return { ok: false, message: '导入文件缺少 sections 数组。' }
  const sections = data.sections.map((item) => ({
    title: typeof item?.title === 'string' ? item.title.trim() : '',
    body: typeof item?.body === 'string' ? item.body.replace(/\r\n/g, '\n').trim() : '',
  }))
  return { ok: true, sections }
}

function memoryFileSnapshot(root) {
  const rootPath = join(String(root), MEMORY_FILE)
  const shardDir = join(String(root), SHARD_DIR)
  if (hasSymlinkPath(root, rootPath) || hasSymlinkPath(root, shardDir)) return null
  const paths = [rootPath]
  try {
    for (const entry of readdirSync(shardDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) return null
      if (entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.')) paths.push(join(shardDir, entry.name))
    }
  } catch { /* 尚未创建分片目录 */ }
  const files = []
  for (const path of paths) {
    if (hasSymlinkPath(root, path)) return null
    try { files.push({ path, text: readFileSync(path, 'utf8') }) } catch { /* 文件不存在 */ }
  }
  return files
}

/** 恢复合并导入前的入口文件与分片，避免按标题回滚时误删别名或重复条目。 */
async function restoreMemoryFileSnapshot(root, snapshot, expectedRevision = '') {
  try {
    return await withLock(root, async () => {
      const currentMemory = readMemory(root)
      if (expectedRevision !== '' && currentMemory.revision !== expectedRevision) {
        return { ok: false, code: 'REVISION_CONFLICT', message: '记忆在导入失败后又被其他操作修改，已跳过自动回滚。' }
      }
      const current = memoryFileSnapshot(root)
      if (current === null) return { ok: false, code: 'SYMLINK_REFUSED', message: '项目记忆路径包含符号链接，已取消自动回滚。' }
      const desired = new Map(snapshot.map((item) => [item.path, item.text]))
      const currentMap = new Map(current.map((item) => [item.path, item.text]))
      const paths = new Set([...currentMap.keys(), ...desired.keys()])
      const backups = []
      try {
        for (const path of paths) {
          const hasCurrent = currentMap.has(path)
          const hasDesired = desired.has(path)
          if (!hasDesired) {
            if (hasCurrent) {
              backups.push({ path, text: currentMap.get(path) })
              unlinkSync(path)
            }
            continue
          }
          const next = desired.get(path)
          if (!hasCurrent || currentMap.get(path) !== next) {
            backups.push({ path, text: hasCurrent ? currentMap.get(path) : null })
            atomicWrite(path, next)
          }
        }
      } catch (error) {
        rollbackFiles(backups)
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
      invalidateMemory(root)
      const restored = readMemory(root)
      recordKnownRevision(root, restored.revision)
      return { ok: true }
    })
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * 导入记忆。默认按标题合并（覆盖同名、追加新条目）；replace=true 时整份替换。
 * @param {string} root
 * @param {unknown} data
 * @param {{ replace?: boolean }} [options]
 */
export async function importMemory(root, data, options = {}) {
  const parsed = normalizeImport(data)
  if (!parsed.ok) return parsed
  if (options.replace === true) return replaceAllMemory(root, parsed.sections)
  if (hasSymlinkPath(root, join(root, MEMORY_FILE)) || hasSymlinkPath(root, join(root, SHARD_DIR))) {
    return { ok: false, code: 'SYMLINK_REFUSED', message: '项目记忆路径包含符号链接，已拒绝导入。', imported: 0 }
  }
  const seen = new Set()
  let seenHandoff = false
  for (const section of parsed.sections) {
    const invalid = validateEntry(section.title, section.body)
    if (invalid !== null) return { ok: false, message: `导入「${section.title || '未命名'}」失败：${invalid}`, imported: 0 }
    if (isHandoffTitle(section.title)) {
      if (seenHandoff) return { ok: false, message: '导入内容里有重复的接手区标题（接手 / Handoff 只能保留一个）。', imported: 0 }
      seenHandoff = true
    } else {
      if (seen.has(section.title)) return { ok: false, message: `导入内容里有重复标题「${section.title}」。`, imported: 0 }
      seen.add(section.title)
    }
  }
  const beforeSnapshot = memoryFileSnapshot(root)
  if (beforeSnapshot === null) return { ok: false, code: 'SYMLINK_REFUSED', message: '项目记忆路径包含符号链接，已拒绝导入。', imported: 0 }
  let lastRevision = readMemory(root).revision
  let imported = 0
  for (const section of parsed.sections) {
    const result = await saveMemory(root, { title: section.title, body: section.body }, { source: 'import', provenanceAction: 'import' })
    if (!result.ok) {
      // 合并导入中途失败：恢复入口文件与全部分片的原始快照。不能按标题逐条删除，
      // 因为「接手」/「Handoff」是同一条，且旧项目可能存在重复标题分片。
      const restored = await restoreMemoryFileSnapshot(root, beforeSnapshot, lastRevision)
      const rolledBack = restored.ok === true ? imported : 0
      const rollbackFailed = restored.ok === true ? 0 : 1
      const suffix = restored.ok === true
        ? ''
        : `；自动回滚失败（${restored.message || '未知错误'}），请立即检查记忆文件`
      return { ok: false, message: `导入「${section.title || '未命名'}」失败：${result.message}；已回滚 ${rolledBack} 条${suffix}`, imported: 0, rolledBack, rollbackFailed }
    }
    if (typeof result.revision === 'string' && result.revision !== '') lastRevision = result.revision
    imported += 1
  }
  return { ok: true, message: `已合并导入 ${imported} 条记忆。`, imported }
}
