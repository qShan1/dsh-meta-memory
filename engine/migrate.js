// 旧单文件记忆迁移：把入口文件里的非「接手」条目搬到 .projectmemory/，失败回滚并保留原文件。

import { lstatSync, readFileSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  MEMORY_FILE, SHARD_DIR, isHandoffTitle, sha1, nl, parseSections, parseShard,
  shardNameOf, renderShard, MAX_MEMORY_FILE_BYTES,
} from './format.js'
import { invalidateMemory } from './snapshot.js'
import { atomicWrite, hasSymlinkPath, withLock } from './fsutil.js'
import { clearJournal, recoverJournal, writeJournal } from './journal.js'

const H2 = /^##\s+(.+?)\s*$/

function buildMigratedRoot(rootText, sections) {
  const lines = nl(rootText).split('\n')
  const firstH2 = lines.findIndex((line) => H2.test(line))
  const preamble = (firstH2 === -1 ? lines.join('\n') : lines.slice(0, firstH2).join('\n')).trim() || '# 项目记忆'
  const handoff = sections.find((section) => isHandoffTitle(section.title))
  const parts = [preamble]
  if (handoff !== undefined) parts.push(handoff.body.trim() === '' ? `## ${handoff.title}` : `## ${handoff.title}\n\n${handoff.body.trim()}`)
  return parts.join('\n\n').trimEnd() + '\n'
}

export function cleanTempArtifacts(root) {
  const patterns = [/\.tmp-\d+-[0-9a-f]+$/, /\.stale-[0-9a-f]+$/]
  const sweep = (dirPath, prefix = '') => {
    let names = []
    try { names = readdirSync(dirPath) } catch { return }
    for (const name of names) {
      if (prefix !== '' && !name.startsWith(prefix)) continue
      if (!patterns.some((re) => re.test(name))) continue
      try { unlinkSync(join(dirPath, name)) } catch { /* 忽略清理失败 */ }
    }
  }
  sweep(root, MEMORY_FILE)
  const shardDir = join(root, SHARD_DIR)
  if (!hasSymlinkPath(root, shardDir)) sweep(shardDir)
}

/** 锁内迁移：把入口文件里的非「接手」条目搬到 .projectmemory/，失败回滚并保留原文件。 */
export function migrateUnderLock(root) {
  const rootPath = join(root, MEMORY_FILE)
  const dirPath = join(root, SHARD_DIR)
  if (hasSymlinkPath(root, rootPath) || hasSymlinkPath(root, dirPath)) {
    return { ok: false, code: 'SYMLINK_REFUSED', migrated: false, moved: 0, message: '迁移中止：项目记忆路径包含符号链接，已拒绝读写。' }
  }
  const recovered = recoverJournal(root)
  if (recovered.recovered) invalidateMemory(root)
  cleanTempArtifacts(root)
  let raw
  try {
    const stat = lstatSync(rootPath)
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return { ok: false, code: 'SYMLINK_REFUSED', migrated: false, moved: 0, message: '迁移失败：入口文件不是普通文件，原记忆未改动。' }
    }
    if (stat.size > MAX_MEMORY_FILE_BYTES) {
      return { ok: false, migrated: false, moved: 0, message: `迁移失败：入口文件超过 ${MAX_MEMORY_FILE_BYTES} 字节读取上限，原记忆未改动。` }
    }
    raw = readFileSync(rootPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, migrated: false, moved: 0, message: '无需迁移：入口文件不存在。' }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：读取入口文件失败（${error.message}），原记忆未改动。` }
  }
  const sections = parseSections(raw)
  const moved = sections.filter((section) => !isHandoffTitle(section.title))
  if (moved.length === 0) return { ok: true, migrated: false, moved: 0, message: '无需迁移：入口文件没有主题条目。' }

  const plan = []
  const used = new Set()
  for (const section of moved) {
    let name = shardNameOf(section.title)
    let seq = 2
    while (used.has(name)) {
      name = shardNameOf(section.title).replace(/\.md$/i, `-${seq}.md`)
      seq += 1
    }
    used.add(name)
    const content = renderShard(section.title, section.body)
    const path = join(dirPath, name)
    if (hasSymlinkPath(root, path)) {
      return { ok: false, code: 'SYMLINK_REFUSED', migrated: false, moved: 0, message: `迁移中止：目标分片 ${name} 是符号链接，原记忆未改动。` }
    }
    let existing = null
    try {
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_MEMORY_FILE_BYTES) {
        return { ok: false, code: 'SYMLINK_REFUSED', migrated: false, moved: 0, message: `迁移中止：目标分片 ${name} 不是可读取的普通文件，原记忆未改动。` }
      }
      existing = readFileSync(path, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') return { ok: false, migrated: false, moved: 0, message: `迁移中止：读取目标分片 ${name} 失败，原记忆未改动。` }
    }
    if (existing !== null) {
      const parsed = parseShard(existing, name)
      if (parsed.title !== section.title || parsed.body !== section.body.trim()) {
        return { ok: false, migrated: false, moved: 0, message: `迁移中止：目标分片 ${name} 已存在且内容不同，原记忆未改动。` }
      }
      plan.push({ name, content, exists: true })
    } else {
      plan.push({ name, content, exists: false })
    }
  }

  const newRoot = buildMigratedRoot(raw, sections)
  const createdNames = plan.filter((item) => !item.exists).map((item) => item.name)
  const journal = { op: 'migrate', legacyRevision: sha1(raw), files: plan.map((item) => item.name), created: createdNames }
  const created = []
  try {
    writeJournal(root, journal)
  } catch (error) {
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error.message}，原记忆未改动。` }
  }
  try {
    for (const item of plan) {
      if (item.exists) continue
      const path = join(dirPath, item.name)
      atomicWrite(path, item.content)
      created.push(path)
    }
    atomicWrite(rootPath, newRoot)
  } catch (error) {
    for (const path of created) { try { unlinkSync(path) } catch { /* 忽略 */ } }
    try { clearJournal(root) } catch { /* 忽略 */ }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error.message}，原记忆未改动。` }
  }
  try { clearJournal(root) } catch { /* 忽略 */ }
  invalidateMemory(root)
  return { ok: true, migrated: true, moved: moved.length, files: plan.map((item) => item.name), message: `已迁移 ${moved.length} 条主题到 ${SHARD_DIR}/，入口文件只保留接手区。` }
}

/** 显式迁移旧单文件记忆；幂等，失败不破坏原文件。 */
export async function migrateLegacyMemory(root) {
  try {
    return await withLock(root, async () => {
      invalidateMemory(root)
      return migrateUnderLock(root)
    })
  } catch (error) {
    if (error?.code === 'LOCK_TIMEOUT') return { ok: false, migrated: false, moved: 0, message: error.message }
    return { ok: false, migrated: false, moved: 0, message: `迁移失败：${error instanceof Error ? error.message : String(error)}，原记忆未改动。` }
  }
}
