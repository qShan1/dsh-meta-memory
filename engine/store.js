// 记忆写入入口：保存（upsert / append / delete）、旧单文件迁移与全量替换。
// Markdown 是唯一事实源；快照/格式/锁拆在同目录 format.js、snapshot.js、fsutil.js，本文件保留原导出。

import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  MEMORY_FILE, SHARD_DIR, isHandoffTitle, nl, scanSecrets, parseSections,
  shardNameOf, renderShard, upsertSection, deleteSection, validateEntry,
} from './format.js'
import { emitMemoryEvent } from './events.js'
import { invalidateMemory, readMemory, refreshAfterWrite, revisionAfterWrite } from './snapshot.js'
import { atomicWrite, rollbackFiles, withLock } from './fsutil.js'
import { recordHistory, readHistorySnapshot } from './history.js'
import { cleanTempArtifacts, migrateUnderLock } from './migrate.js'

export * from './format.js'
export { clearMemoryCache, readMemory, getSection } from './snapshot.js'
export { migrateLegacyMemory } from './migrate.js'

function statOf(path) {
  try {
    return statSync(path, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

async function saveUnderLock(root, title, mode, inputBody, expectedRevision = '') {
  cleanTempArtifacts(root)
  const rootPath = join(root, MEMORY_FILE)
  let memory = readMemory(root)
  if (expectedRevision !== '' && memory.revision !== expectedRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: `记忆已被其他操作修改（当前 revision ${memory.revision}，读取时是 ${expectedRevision}）；请重新读取后再写。`,
      title,
      mode,
      currentRevision: memory.revision,
    }
  }
  if (memory.exists === true) recordHistory(root, memory, { reason: 'write', detail: title })
  if (memory.layout === 'legacy') {
    const migrated = migrateUnderLock(root)
    if (!migrated.ok) return { ok: false, message: migrated.message, title, mode }
    memory = readMemory(root)
  }
  // 接手区兼容中英文两种标题：已有哪种就沿用哪种，避免同时出现 ## 接手 与 ## Handoff。
  if (isHandoffTitle(title)) {
    const existingHandoff = memory.sections.find((section) => isHandoffTitle(section.title))
    if (existingHandoff !== undefined) title = existingHandoff.title
  }
  if (mode === 'delete') {
    const targets = memory.sections.filter((section) => section.title === title)
    if (targets.length === 0) return { ok: false, message: `没有找到「${title}」这一条。`, title, mode }
    const backups = []
    let nextRoot = memory.rootText
    let rootChanged = false
    const names = new Set(targets.filter((section) => section.source !== MEMORY_FILE).map((section) => section.source.slice(SHARD_DIR.length + 1)))
    try {
      if (targets.some((section) => section.source === MEMORY_FILE)) {
        while (parseSections(nextRoot).some((section) => section.title === title)) nextRoot = deleteSection(nextRoot, title)
        backups.push({ path: rootPath, text: memory.rootText })
        atomicWrite(rootPath, nextRoot)
        rootChanged = true
      }
      for (const name of names) {
        const path = join(root, SHARD_DIR, name)
        try {
          const old = readFileSync(path, 'utf8')
          backups.push({ path, text: old })
          unlinkSync(path)
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
      }
    } catch (error) {
      rollbackFiles(backups)
      return { ok: false, message: `删除失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
    }
    const revision = revisionAfterWrite(root, {
      rootText: rootChanged ? nextRoot : undefined,
      shards: [...names].map((name) => ({ name, text: null })),
    })
    return { ok: true, message: `已删除「${title}」。`, title, mode, lines: 0, created: false, removed: true, changed: true, revision }
  }

  const matches = memory.sections.filter((section) => section.title === title)
  const shardName = shardNameOf(title)
  const baseSource = `${SHARD_DIR}/${shardName}`
  const old = matches.find((section) => section.source === baseSource) ?? matches[0]
  let body = inputBody
  if (mode === 'append') {
    if (old === undefined) {
      return { ok: false, message: `没有找到「${title}」，不能追加；请用 mode: "upsert" 新建。`, title, mode }
    }
    body = `${old.body.trim()}\n${inputBody.trim()}`.trim()
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: invalid, title, mode }
  }
  const action = mode === 'append' ? '已追加到' : old === undefined ? '记下了' : '更新了'
  if (isHandoffTitle(title)) {
    const next = upsertSection(memory.rootText, title, body)
    try {
      if (next !== memory.rootText) atomicWrite(rootPath, next)
    } catch (error) {
      return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
    }
    const revision = next === memory.rootText ? memory.revision : revisionAfterWrite(root, { rootText: next })
    const lines = body.split('\n').length
    return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, changed: next !== memory.rootText, revision }
  }

  const rootMissing = statOf(rootPath) === undefined
  const shardPath = join(root, SHARD_DIR, shardName)
  const nextShard = renderShard(title, body)
  const duplicateNames = [...new Set(matches
    .filter((section) => section.source.startsWith(`${SHARD_DIR}/`))
    .map((section) => section.source.slice(SHARD_DIR.length + 1))
    .filter((name) => name !== shardName))]
  let existing = null
  try { existing = readFileSync(shardPath, 'utf8') } catch { /* 新建 */ }
  const backups = []
  const changedShards = []
  try {
    if (existing !== nextShard) {
      backups.push({ path: shardPath, text: existing })
      atomicWrite(shardPath, nextShard)
      changedShards.push({ name: shardName, text: nextShard })
    }
    for (const name of duplicateNames) {
      const path = join(root, SHARD_DIR, name)
      let oldText = null
      try { oldText = readFileSync(path, 'utf8') } catch (error) {
        if (error?.code !== 'ENOENT') throw error
      }
      if (oldText === null) continue
      backups.push({ path, text: oldText })
      unlinkSync(path)
      changedShards.push({ name, text: null })
    }
    if (rootMissing) {
      backups.push({ path: rootPath, text: null })
      atomicWrite(rootPath, '# 项目记忆\n')
    }
  } catch (error) {
    rollbackFiles(backups)
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
  }
  const revision = revisionAfterWrite(root, {
    rootText: rootMissing ? '# 项目记忆\n' : undefined,
    shards: changedShards,
  })
  const lines = body === '' ? 0 : body.split('\n').length
  return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, changed: existing !== nextShard || duplicateNames.length > 0 || rootMissing, revision }
}

/**
 * 唯一的写入口：upsert（「接手」写入口文件，其余写 .projectmemory/ 分片）、append（向已有条目追加正文）或 delete。
 * @param {string} root
 * @param {{ title: string, body?: string, mode?: 'upsert'|'append'|'delete', expectedRevision?: string }} input
 */
export async function saveMemory(root, input) {
  const title = String(input?.title ?? '').trim()
  const expectedRevision = typeof input?.expectedRevision === 'string' ? input.expectedRevision.trim() : ''
  const rawMode = input?.mode
  const mode = rawMode === undefined || rawMode === null || rawMode === '' ? 'upsert' : rawMode
  if (mode !== 'upsert' && mode !== 'append' && mode !== 'delete') {
    return { ok: false, message: 'mode 只能是 upsert、append 或 delete。', title, mode: 'upsert' }
  }
  if (title === '' || /[\r\n]/.test(title)) return { ok: false, message: '标题不能为空，也不能换行。', title, mode }
  const body = nl(input?.body).trim()
  if (mode === 'append' && body === '') {
    return { ok: false, message: '追加内容不能为空；要覆盖整条请用 mode: "upsert"。', title, mode }
  }
  if (mode === 'upsert' || mode === 'append') {
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: invalid, title, mode }
  }
  emitMemoryEvent({ type: 'write-start', workspace: root, title, mode })
  let outcome
  try {
    outcome = await withLock(root, () => saveUnderLock(root, title, mode, body, expectedRevision))
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') outcome = { ok: false, message: error.message, title, mode }
    else outcome = { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
  }
  emitMemoryEvent({
    type: 'write-end',
    workspace: root,
    title: outcome?.title || title,
    mode: outcome?.mode || mode,
    ok: outcome?.ok === true,
    message: outcome?.ok === true ? '' : String(outcome?.message ?? ''),
    revision: outcome?.revision ?? '',
  })
  return outcome
}

/** 全量替换记忆（导入/恢复用）：校验全部条目后原子写入，失败回滚。 */
export async function replaceAllMemory(root, sections, options = {}) {
  if (!Array.isArray(sections) || sections.length === 0) return { ok: false, message: '没有可导入的条目。' }
  const clean = []
    const seen = new Set()
    let seenHandoff = false
  for (const item of sections) {
    const title = String(item?.title ?? '').trim()
    const body = nl(item?.body).trim()
    const invalid = validateEntry(title, body)
    if (invalid !== null) return { ok: false, message: `「${title || '未命名'}」：${invalid}` }
    if (isHandoffTitle(title)) {
      if (seenHandoff) return { ok: false, message: '导入内容里有重复的接手区标题（接手 / Handoff 只能保留一个）。' }
      seenHandoff = true
    } else if (seen.has(title)) return { ok: false, message: `导入内容里有重复标题「${title}」。` }
    seen.add(title)
    clean.push({ title, body })
  }
  if (scanSecrets(clean.map((item) => `${item.title}\n${item.body}`).join('\n')).length > 0) {
    return { ok: false, message: '导入内容里有敏感信息，已拒绝写入。' }
  }
  try {
    return await withLock(root, async () => {
      cleanTempArtifacts(root)
      const rootPath = join(root, MEMORY_FILE)
      const dirPath = join(root, SHARD_DIR)
      const current = readMemory(root)
      const expectedRevision = typeof options?.expectedRevision === 'string' ? options.expectedRevision.trim() : ''
      if (expectedRevision !== '' && current.revision !== expectedRevision) {
        return {
          ok: false,
          code: 'REVISION_CONFLICT',
          currentRevision: current.revision,
          message: `记忆已被其他操作修改（当前 revision ${current.revision}）；请刷新后再试。`,
        }
      }
      if (options?.skipHistory !== true && current.exists === true) {
        recordHistory(root, current, { reason: options?.reason || 'import', detail: options?.detail || '' })
      }
      invalidateMemory(root)
      let oldRoot = ''
      try { oldRoot = readFileSync(rootPath, 'utf8') } catch { /* 入口不存在 */ }
      const handoff = clean.find((item) => isHandoffTitle(item.title))
      const nextRoot = handoff === undefined ? '# 项目记忆\n' : `# 项目记忆\n\n## ${handoff.title}\n\n${handoff.body}\n`
      const plan = new Map()
      for (const item of clean) {
        if (!isHandoffTitle(item.title)) plan.set(shardNameOf(item.title), renderShard(item.title, item.body))
      }
      let existingNames = []
      try {
        existingNames = readdirSync(dirPath, { withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.')).map((entry) => entry.name)
      } catch { /* 目录尚未创建 */ }
      const backups = []
      const moved = []
      const token = randomBytes(4).toString('hex')
      try {
        for (const [name, content] of plan) {
          const path = join(dirPath, name)
          let before = null
          try { before = readFileSync(path, 'utf8') } catch { /* 新建 */ }
          if (before === content) continue
          backups.push({ path, text: before })
          atomicWrite(path, content)
        }
        for (const name of existingNames) {
          if (plan.has(name)) continue
          const path = join(dirPath, name)
          const trash = `${path}.stale-${token}`
          renameSync(path, trash)
          moved.push({ path, trash })
        }
        atomicWrite(rootPath, nextRoot)
      } catch (error) {
        for (const item of moved.reverse()) { try { renameSync(item.trash, item.path) } catch { /* 忽略 */ } }
        rollbackFiles(backups)
        try { if (oldRoot !== '') atomicWrite(rootPath, oldRoot) } catch { /* 忽略 */ }
        return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
      }
      for (const item of moved) { try { unlinkSync(item.trash) } catch { /* 忽略 */ } }
      invalidateMemory(root)
      return { ok: true, message: `已导入 ${clean.length} 条记忆。`, entries: clean.length, revision: readMemory(root).revision }
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message }
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
  }
}

/** 回滚到指定历史快照：先保存当前版本，再全量替换；带 revision 防止覆盖并发写入。 */
export async function restoreHistory(root, id, expectedRevision = '') {
  const snapshot = readHistorySnapshot(root, id)
  if (snapshot === null) {
    return { ok: false, code: 'HISTORY_NOT_FOUND', message: '没有找到这条历史快照，可能已被清理。' }
  }
  const outcome = await replaceAllMemory(root, snapshot.sections, {
    reason: 'restore',
    detail: new Date(snapshot.time).toISOString(),
    expectedRevision,
  })
  if (!outcome.ok) return outcome
  return {
    ...outcome,
    restored: { id: snapshot.id, time: snapshot.time, reason: snapshot.reason },
    message: '已回滚到所选历史版本，回滚前的版本已自动保存。',
  }
}