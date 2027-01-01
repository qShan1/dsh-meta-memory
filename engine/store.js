// 记忆写入入口：保存（upsert / append / delete）、旧单文件迁移与全量替换。
// Markdown 是唯一事实源；快照/格式/锁拆在同目录 format.js、snapshot.js、fsutil.js，本文件保留原导出。

import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  MEMORY_FILE, SHARD_DIR, isHandoffTitle, nl, scanSecrets, parseSections, sha1,
  shardNameOf, renderShard, upsertSection, deleteSection, validateEntry,
} from './format.js'
import { emitMemoryEvent } from './events.js'
import { invalidateMemory, readMemory, refreshAfterWrite, revisionAfterWrite } from './snapshot.js'
import { atomicWrite, hasSymlinkPath, rollbackFiles, withLock } from './fsutil.js'
import { recordHistory, readHistorySnapshot } from './history.js'
import { cleanTempArtifacts, migrateUnderLock } from './migrate.js'
import { clearJournal, recoverJournal, writeJournal } from './journal.js'
import { externalModificationGuard, recordKnownRevision } from './write-state.js'
import { recordRecycle } from './recycle.js'
import { recordProvenance } from './provenance.js'
import { isForgotten } from './forget.js'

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

function symlinkRefusal(root, ...paths) {
  const targets = paths.length > 0 ? paths : [join(root, MEMORY_FILE), join(root, SHARD_DIR)]
  if (!targets.some((target) => hasSymlinkPath(root, target))) return null
  return { ok: false, code: 'SYMLINK_REFUSED', message: '项目记忆路径包含符号链接，已拒绝读写。' }
}

function beforeChange(root, memory, reason, detail, strict = false, onBackup) {
  if (memory.unreadable) return { ok: false, code: 'UNREADABLE', message: '记忆未能完整读取，已取消写入。' }
  if (!memory.exists) return null
  const requireBackup = strict || reason === 'restore'
  const saved = recordHistory(root, memory, { reason, detail, requireBackup })
  if (saved?.id && typeof onBackup === 'function') onBackup(saved.id)
  if (requireBackup && !saved) return { ok: false, code: 'BACKUP_FAILED', message: '未能保存当前版本，已取消写入。' }
  return null
}

async function saveUnderLock(root, title, mode, inputBody, expectedRevision = '', { restoring = false, beforeToolWrite, guard, requireBackup = false, onBackup, source = '', provenanceAction = '' } = {}) {
  const unsafe = symlinkRefusal(root)
  if (unsafe) return { ...unsafe, title, mode }
  // 先处理上次崩溃留下的 journal（可能需要 .stale 文件回滚），再清理临时残留。
  const recovered = recoverJournal(root)
  if (recovered.recovered) invalidateMemory(root)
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
  if (guard) {
    const denied = guard(memory)
    if (denied) return { ...denied, title, mode }
  }
  const previous = memory.sections.filter((item) => isHandoffTitle(title) ? isHandoffTitle(item.title) : item.title === title)
  const noteProvenance = (action, text) => {
    if (isHandoffTitle(title)) return
    recordProvenance(root, {
      title,
      source,
      action: provenanceAction || action,
      chars: typeof text === 'string' ? text.length : 0,
      lines: typeof text === 'string' && text !== '' ? text.split('\n').length : 0,
    })
  }
  if (mode !== 'delete' && typeof inputBody === 'string') {
    const candidateBody = mode === 'append' && previous.length > 0 ? `${previous[0].body.trim()}\n${inputBody.trim()}`.trim() : inputBody
    if (isForgotten(root, title, candidateBody)) {
      return { ok: false, code: 'FORGOTTEN', message: '这条内容已被用户要求遗忘，不会重新记住；如需新的替代结论，请先向用户确认。', title, mode }
    }
  }
  if (previous.length && typeof beforeToolWrite === 'function') {
    const denied = beforeToolWrite(previous[0]?.title ?? title)
    if (denied) return { ...denied, title, mode }
  }
  if (mode !== 'upsert' && !previous.length) {
    return { ok: false, message: mode === 'append'
      ? `没有找到「${title}」，不能追加；请用 mode: "upsert" 新建。`
      : `没有找到「${title}」这一条。`, title, mode }
  }
  if (restoring && previous.length > 1) return { ok: false, code: 'AMBIGUOUS', message: '当前存在同名条目，请先消除重复。', title, mode }
  if (mode === 'upsert' && !memory.unreadable && memory.layout !== 'legacy'
    && previous.length === 1 && previous[0].body === inputBody && statOf(rootPath)?.isFile()) {
    return { ok: true, message: '内容未变化。', title: previous[0].title, mode, lines: previous[0].lines,
      created: false, removed: false, changed: false, revision: memory.revision }
  }
  if (expectedRevision === '') {
    const external = externalModificationGuard(root, memory.revision)
    if (external) return { ...external, title, mode }
  }
  const failure = beforeChange(root, memory, restoring ? 'restore' : 'write', title, requireBackup, onBackup)
  if (failure) return { ...failure, title, mode }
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
    // 接手区同时兼容「接手」与「Handoff」，删除时必须沿用前面的别名匹配规则。
    const targets = memory.sections.filter((section) => isHandoffTitle(title)
      ? isHandoffTitle(section.title)
      : section.title === title)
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
        if (hasSymlinkPath(root, path)) {
          rollbackFiles(backups)
          return { ok: false, code: 'SYMLINK_REFUSED', message: '分片路径包含符号链接，已拒绝删除。', title, mode }
        }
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
    recordKnownRevision(root, revision)
    let recycled = false
    try {
      recordRecycle(root, targets, 'delete')
      recycled = true
    } catch { /* 回收站写入失败不影响删除结果 */ }
    noteProvenance('delete', '')
    return { ok: true, message: `已删除「${title}」。`, title, mode, lines: 0, created: false, removed: true, changed: true, revision, recycled }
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
    recordKnownRevision(root, revision)
    const lines = body.split('\n').length
    if (next !== memory.rootText) noteProvenance(mode === 'append' ? 'append' : (old === undefined ? 'create' : 'update'), body)
    return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, changed: next !== memory.rootText, revision }
  }

  const rootMissing = statOf(rootPath) === undefined
  const shardPath = join(root, SHARD_DIR, shardName)
  if (hasSymlinkPath(root, shardPath)) {
    return { ok: false, code: 'SYMLINK_REFUSED', message: '分片路径包含符号链接，已拒绝读写。', title, mode }
  }
  const duplicateNames = [...new Set(matches
    .filter((section) => section.source.startsWith(`${SHARD_DIR}/`))
    .map((section) => section.source.slice(SHARD_DIR.length + 1))
    .filter((name) => name !== shardName))]
  for (const name of duplicateNames) {
    if (hasSymlinkPath(root, join(root, SHARD_DIR, name))) {
      return { ok: false, code: 'SYMLINK_REFUSED', message: '重复分片路径包含符号链接，已拒绝读写。', title, mode }
    }
  }
  const nextShard = renderShard(title, body)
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
  recordKnownRevision(root, revision)
  const lines = body === '' ? 0 : body.split('\n').length
  if (existing !== nextShard || duplicateNames.length > 0 || rootMissing) {
    noteProvenance(mode === 'append' ? 'append' : (old === undefined ? 'create' : 'update'), body)
  }
  return { ok: true, message: `${action}「${title}」（${lines} 行）。`, title, mode, lines, created: old === undefined, removed: false, changed: existing !== nextShard || duplicateNames.length > 0 || rootMissing, revision }
}

/**
 * 唯一的写入口：upsert（「接手」写入口文件，其余写 .projectmemory/ 分片）、append（向已有条目追加正文）或 delete。
 * @param {string} root
 * @param {{ title: string, body?: string, mode?: 'upsert'|'append'|'delete', expectedRevision?: string }} input
 */
export async function saveMemory(root, input, options = {}) {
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
  let backupId = ''
  const captureBackup = (id) => {
    backupId = typeof id === 'string' ? id : ''
    if (typeof options.onBackup === 'function') options.onBackup(id)
  }
  try {
    outcome = await withLock(root, () => saveUnderLock(root, title, mode, body, expectedRevision, { ...options, onBackup: captureBackup }))
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') outcome = { ok: false, message: error.message, title, mode }
    else outcome = { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}`, title, mode }
  }
  if (outcome?.ok === true && backupId !== '' && outcome.backupId === undefined) outcome.backupId = backupId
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
      const unsafe = symlinkRefusal(root)
      if (unsafe) return unsafe
      const rootPath = join(root, MEMORY_FILE)
      const dirPath = join(root, SHARD_DIR)
      const recovered = recoverJournal(root)
      if (recovered.recovered) invalidateMemory(root)
      cleanTempArtifacts(root)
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
      if (current.unreadable) return { ok: false, code: 'UNREADABLE', message: '记忆未能完整读取，已取消替换。' }
      if (expectedRevision === '') {
        const external = externalModificationGuard(root, current.revision)
        if (external) return external
      }
      if (options?.skipHistory !== true && current.exists === true) {
        const failure = beforeChange(root, current, options?.reason || 'import', options?.detail || '')
        if (failure) return failure
      }
      invalidateMemory(root)
      let oldRoot = ''
      try { oldRoot = readFileSync(rootPath, 'utf8') } catch { /* 入口不存在 */ }
      const handoff = clean.find((item) => isHandoffTitle(item.title))
      const nextRoot = handoff === undefined ? '# 项目记忆\n' : `# 项目记忆\n\n## ${handoff.title}\n\n${handoff.body}\n`
      const plan = new Map()
      for (const item of clean) {
        if (!isHandoffTitle(item.title)) {
          const name = shardNameOf(item.title)
          if (hasSymlinkPath(root, join(dirPath, name))) {
            return { ok: false, code: 'SYMLINK_REFUSED', message: '分片路径包含符号链接，已拒绝替换。' }
          }
          plan.set(name, renderShard(item.title, item.body))
        }
      }
      let existingNames = []
      try {
        const entries = readdirSync(dirPath, { withFileTypes: true })
          .filter((entry) => entry.name.endsWith('.md') && !entry.name.startsWith('.'))
        if (entries.some((entry) => entry.isSymbolicLink())) {
          return { ok: false, code: 'SYMLINK_REFUSED', message: '分片目录包含符号链接，已拒绝替换。' }
        }
        existingNames = entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
      } catch { /* 目录尚未创建 */ }
      const backups = []
      const createdNames = []
      for (const [name, content] of plan) {
        const path = join(dirPath, name)
        if (hasSymlinkPath(root, path)) {
          return { ok: false, code: 'SYMLINK_REFUSED', message: '分片路径包含符号链接，已拒绝替换。' }
        }
        let before = null
        try { before = readFileSync(path, 'utf8') } catch { /* 新建 */ }
        if (before === content) continue
        if (before === null) createdNames.push(name)
        backups.push({ name, path, text: before })
      }
      const movedNames = []
      const moved = []
      const token = randomBytes(4).toString('hex')
      // 写前 journal：中途崩溃时下一次读取/写入据此回滚或收尾。
      const journal = {
        op: 'replace',
        token,
        prevRoot: oldRoot,
        nextRoot: sha1(nextRoot),
        backups: backups.map((item) => ({ name: item.name, text: item.text })),
        created: createdNames,
        moved: [...movedNames],
      }
      for (const name of existingNames) {
        if (!plan.has(name)) movedNames.push(name)
      }
      journal.moved = movedNames
      try {
        writeJournal(root, journal)
      } catch (error) {
        return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
      }
      try {
        for (const item of backups) {
          atomicWrite(item.path, plan.get(item.name))
        }
        for (const name of movedNames) {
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
        try { clearJournal(root) } catch { /* 忽略 */ }
        return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
      }
      try { clearJournal(root) } catch { /* 忽略 */ }
      for (const item of moved) { try { unlinkSync(item.trash) } catch { /* 忽略 */ } }
      invalidateMemory(root)
      const nextRevision = readMemory(root).revision
      recordKnownRevision(root, nextRevision)
      const previousBodies = new Map(current.sections.map((item) => [item.title, item.body]))
      const source = typeof options?.source === 'string' && options.source !== '' ? options.source : 'import'
      const requestedAction = typeof options?.provenanceAction === 'string' && options.provenanceAction !== '' ? options.provenanceAction : ''
      recordProvenance(root, clean.flatMap((item) => {
        if (isHandoffTitle(item.title) || previousBodies.get(item.title) === item.body) return []
        const exists = previousBodies.has(item.title)
        const action = requestedAction === ''
          ? (exists ? 'import' : 'create')
          : (requestedAction === 'update' && !exists ? 'create' : requestedAction)
        return [{
          title: item.title,
          source,
          action,
          chars: item.body.length,
          lines: item.body === '' ? 0 : item.body.split('\n').length,
        }]
      }))
      return { ok: true, message: `已导入 ${clean.length} 条记忆。`, entries: clean.length, revision: nextRevision }
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, message: error.message }
    return { ok: false, message: `写入失败：${error instanceof Error ? error.message : String(error)}` }
  }
}

/** 只恢复快照中实际存在的条目。必须使用打开差异时的版本，避免覆盖后来写入。 */
export async function restoreHistoryEntry(root, id, title, expectedRevision) {
  if (typeof title !== 'string' || !title.trim() || typeof expectedRevision !== 'string' || !expectedRevision.trim()) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '单条恢复需要标题和查看差异时的版本。' }
  }
  const snapshot = readHistorySnapshot(root, id)
  if (!snapshot) return { ok: false, code: 'HISTORY_NOT_FOUND', message: '历史快照不存在。' }
  const matches = snapshot.sections.filter((entry) => entry.title === title)
  if (matches.length !== 1) return { ok: false, code: 'INVALID_ARGUMENT', message: '快照中没有唯一对应的条目。' }
  const result = await saveMemory(root, { title, body: matches[0].body, expectedRevision }, { restoring: true, source: 'restore', provenanceAction: 'restore' })
  if (!result.ok) return result
  return { ...result, restored: { id, title }, message: '已恢复所选条目，其他条目保持不变。' }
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
    source: 'restore',
    provenanceAction: 'restore',
  })
  if (!outcome.ok) return outcome
  return {
    ...outcome,
    restored: { id: snapshot.id, time: snapshot.time, reason: snapshot.reason },
    message: '已回滚到所选历史版本，回滚前的版本已自动保存。',
  }
}
