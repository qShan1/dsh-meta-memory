// 坏条目隔离：自动识别空正文、超长、敏感/可疑指令等异常条目，自动注入与召回跳过；
// 手动隔离时把条目原文备份到 .projectmemory/quarantine.json 后从活动记忆删除，之后可恢复。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite } from './fsutil.js'
import { SHARD_DIR, MAX_BODY_CHARS, MAX_TITLE_CHARS, isHandoffTitle, scanSecrets, sha1 } from './format.js'
import { parseBoundaryMeta } from './boundaries.js'
import { riskyContext } from './context-safety.js'
import { readMemory, saveMemory } from './store.js'

export const QUARANTINE_FILE = 'quarantine.json'
export const QUARANTINE_LIMIT = 100

export function quarantinePath(root) {
  return join(String(root ?? ''), SHARD_DIR, QUARANTINE_FILE)
}

/** 判断单条是否属于坏条目；返回 { code, label } 或 null。接手区不参与单条隔离，由注入过滤坏行。 */
export function badEntryReason(section) {
  const title = String(section?.title ?? '').trim()
  const body = String(section?.body ?? '').replace(/\r\n/g, '\n').trim()
  if (title === '' || /[\r\n]/.test(title)) return { code: 'malformed', label: '标题异常' }
  if (isHandoffTitle(title)) return null
  if (Array.from(title).length > MAX_TITLE_CHARS) return { code: 'oversize', label: '标题超长' }
  if (body === '') return { code: 'empty', label: '正文为空' }
  if (parseBoundaryMeta(body).content.trim() === '') return { code: 'empty', label: '只有元信息' }
  if (Array.from(body).length > MAX_BODY_CHARS) return { code: 'oversize', label: '正文超长' }
  if (scanSecrets(`${title}\n${body}`).length > 0) return { code: 'secret', label: '含敏感信息' }
  if (riskyContext(`${title}\n${body}`)) return { code: 'unsafe', label: '含可疑指令或隐私信息' }
  return null
}

/** 扫描当前记忆中的坏条目（只读，不修改文件）。 */
export function detectBadEntries(memory) {
  const out = []
  for (const section of memory?.sections ?? []) {
    const bad = badEntryReason(section)
    if (bad === null) continue
    out.push({
      title: section.title,
      source: section.source ?? '',
      reason: bad.code,
      label: bad.label,
      chars: section.chars ?? 0,
    })
  }
  return out
}

export function readQuarantine(root) {
  const path = quarantinePath(root)
  if (!existsSync(path)) return []
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(raw)) return []
    return raw.filter((item) => item && typeof item === 'object' && typeof item.id === 'string'
      && typeof item.title === 'string' && typeof item.body === 'string')
      .slice(-QUARANTINE_LIMIT)
      .map((item) => ({
        id: item.id, title: item.title, body: item.body,
        reason: typeof item.reason === 'string' ? item.reason : 'manual',
        label: typeof item.label === 'string' ? item.label : '手动隔离',
        source: typeof item.source === 'string' ? item.source : '',
        quarantinedAt: Number.isFinite(item.quarantinedAt) ? item.quarantinedAt : 0,
      }))
  } catch {
    return []
  }
}

function writeQuarantine(root, items) {
  atomicWrite(quarantinePath(root), `${JSON.stringify(items.slice(-QUARANTINE_LIMIT), null, 2)}\n`)
}

/** 手动隔离：备份原文后从活动记忆删除（同时进入回收站）。 */
export async function quarantineEntry(root, title, reason = 'manual', now = Date.now()) {
  const cleanTitle = String(title ?? '').trim()
  if (cleanTitle === '') return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少条目标题。' }
  if (isHandoffTitle(cleanTitle)) return { ok: false, code: 'INVALID_ARGUMENT', message: '接手区不支持整条隔离。' }
  const memory = readMemory(root)
  const targets = memory.sections.filter((section) => section.title === cleanTitle)
  if (targets.length === 0) return { ok: false, code: 'NOT_FOUND', message: `没有找到「${cleanTitle}」。` }
  const existing = readQuarantine(root)
  const added = targets.map((section) => {
    const bad = badEntryReason(section)
    return {
      id: sha1(`${section.title}\n${section.body}\n${now}`),
      title: section.title,
      body: section.body,
      reason: reason || bad?.code || 'manual',
      label: bad?.label ?? '手动隔离',
      source: section.source ?? '',
      quarantinedAt: now,
    }
  })
  writeQuarantine(root, [...existing, ...added])
  const outcome = await saveMemory(root, { title: cleanTitle, mode: 'delete' })
  if (!outcome.ok) {
    writeQuarantine(root, existing)
    return { ok: false, code: 'DELETE_FAILED', message: outcome.message }
  }
  return { ok: true, title: cleanTitle, items: added, revision: outcome.revision }
}

/** 从隔离区恢复一条到活动记忆。 */
export async function restoreQuarantined(root, id, now = Date.now()) {
  const cleanId = String(id ?? '').trim()
  const items = readQuarantine(root)
  const found = items.find((item) => item.id === cleanId)
  if (!found) return { ok: false, code: 'NOT_FOUND', message: '隔离区里没有这一条。' }
  const outcome = await saveMemory(root, { title: found.title, body: found.body, mode: 'upsert' })
  if (!outcome.ok) return { ok: false, code: 'RESTORE_FAILED', message: outcome.message }
  writeQuarantine(root, items.filter((item) => item.id !== cleanId))
  if (!items.some((item) => item.id !== cleanId && item.title === found.title)) {
    // 保留恢复记录无意义；更新时间仅用于调用方展示。
    void now
  }
  return { ok: true, title: found.title, revision: outcome.revision }
}