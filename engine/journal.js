// 写前 journal：迁移与全量替换在落盘前先写 .projectmemory/.journal.json；
// 进程中途崩溃后，下一次写入或读取据此把半完成状态回滚或收尾，避免孤儿分片与重复条目。

import { readFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { MEMORY_FILE, SHARD_DIR, sha1 } from './format.js'
import { atomicWrite } from './fsutil.js'

export const JOURNAL_FILE = '.journal.json'

export function journalPathOf(root) {
  return join(String(root ?? ''), SHARD_DIR, JOURNAL_FILE)
}

export function readJournal(root) {
  try {
    const journal = JSON.parse(readFileSync(journalPathOf(root), 'utf8'))
    return journal !== null && typeof journal === 'object' && !Array.isArray(journal) ? journal : null
  } catch {
    return null
  }
}

export function writeJournal(root, journal) {
  atomicWrite(journalPathOf(root), JSON.stringify(journal))
}

export function clearJournal(root) {
  try { unlinkSync(journalPathOf(root)) } catch (error) { if (error?.code !== 'ENOENT') throw error }
}

function safeName(value) {
  return typeof value === 'string' && value !== '' && !value.includes('/') && !value.includes('\\') && !value.includes('..')
}

/**
 * 根据 journal 恢复半完成写入；需在锁内或单进程读取路径调用。
 * migrate：入口仍等于迁移前内容则删除新建分片回滚；否则说明已提交，只清 journal。
 * replace：入口已是目标内容则清理暂存旧分片收尾；否则恢复旧分片与旧入口并删除新建分片。
 */
export function recoverJournal(root) {
  const journal = readJournal(root)
  if (journal === null) return { recovered: false }
  const rootPath = join(String(root ?? ''), MEMORY_FILE)
  const dirPath = join(String(root ?? ''), SHARD_DIR)
  let rootText = ''
  try { rootText = readFileSync(rootPath, 'utf8') } catch { /* 入口不存在视为空 */ }

  if (journal.op === 'migrate') {
    const created = Array.isArray(journal.created) ? journal.created : (Array.isArray(journal.files) ? journal.files : [])
    if (sha1(rootText) === journal.legacyRevision) {
      for (const name of created) {
        if (!safeName(name)) continue
        try { unlinkSync(join(dirPath, name)) } catch { /* 尚未创建或已清理 */ }
      }
      clearJournal(root)
      return { recovered: true, op: 'migrate', action: 'rolled-back' }
    }
    clearJournal(root)
    return { recovered: true, op: 'migrate', action: 'completed' }
  }

  if (journal.op === 'replace' && typeof journal.token === 'string' && /^[0-9a-f]+$/.test(journal.token)) {
    const token = journal.token
    const nextRoot = typeof journal.nextRoot === 'string' ? journal.nextRoot : ''
    if (nextRoot !== '' && sha1(rootText) === nextRoot) {
      for (const name of Array.isArray(journal.moved) ? journal.moved : []) {
        if (!safeName(name)) continue
        try { unlinkSync(join(dirPath, `${name}.stale-${token}`)) } catch { /* 已清理 */ }
      }
      clearJournal(root)
      return { recovered: true, op: 'replace', action: 'completed' }
    }
    const restored = new Set()
    for (const item of Array.isArray(journal.backups) ? journal.backups : []) {
      const name = item?.name
      if (!safeName(name)) continue
      restored.add(name)
      const path = join(dirPath, name)
      try {
        if (typeof item.text === 'string') atomicWrite(path, item.text)
        else unlinkSync(path)
      } catch { /* 尽力恢复 */ }
    }
    for (const name of Array.isArray(journal.moved) ? journal.moved : []) {
      if (!safeName(name)) continue
      try { renameSync(join(dirPath, `${name}.stale-${token}`), join(dirPath, name)) } catch { /* 未移动或已恢复 */ }
    }
    for (const name of Array.isArray(journal.created) ? journal.created : []) {
      if (!safeName(name) || restored.has(name)) continue
      try { unlinkSync(join(dirPath, name)) } catch { /* 未创建 */ }
    }
    if (typeof journal.prevRoot === 'string') {
      try {
        if (journal.prevRoot === '') unlinkSync(rootPath)
        else atomicWrite(rootPath, journal.prevRoot)
      } catch { /* 尽力恢复 */ }
    }
    clearJournal(root)
    return { recovered: true, op: 'replace', action: 'rolled-back' }
  }

  // 未知格式：保留 journal 交给人工/后续版本处理，不动任何文件。
  return { recovered: false }
}
