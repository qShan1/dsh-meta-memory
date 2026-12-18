// 跨项目用户习惯：可选的全局 Markdown 文件，与项目 PROJECT_MEMORY.md 分开保存。
// 默认落在 ~/.dsh/meta-memory/USER_HABITS.md，可用 DSH_META_MEMORY_HOME 覆盖目录。

import { readFileSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { sha1, nl, parseSections, upsertSection, deleteSection, validateEntry } from './format.js'
import { atomicWrite, withLock } from './fsutil.js'

export const USER_HABITS_FILE = 'USER_HABITS.md'
export const USER_HABITS_TITLE = '用户习惯'
export const USER_HABITS_LIMIT = 1800

export function habitsRoot(env = process.env) {
  const configured = typeof env?.DSH_META_MEMORY_HOME === 'string' ? env.DSH_META_MEMORY_HOME.trim() : ''
  return configured !== '' ? configured : join(homedir(), '.dsh', 'meta-memory')
}

export function habitsPath(root = habitsRoot()) {
  return join(root, USER_HABITS_FILE)
}

/** 读取全局用户习惯条目；文件不存在时 exists:false。 */
export function readHabits(root = habitsRoot()) {
  const path = habitsPath(root)
  let raw = ''
  let exists = false
  try {
    raw = readFileSync(path, 'utf8')
    exists = true
  } catch { /* 不存在或不可读按空处理 */ }
  const found = parseSections(raw).find((section) => section.title === USER_HABITS_TITLE)
  const body = found?.body ?? ''
  return { exists, root, path, body, chars: body.length, revision: sha1(raw) }
}

/** 写入/追加/删除全局用户习惯；返回与项目记忆工具一致的 ok/message 形状。 */
export async function saveHabits(root, input) {
  const mode = input?.mode === 'append' || input?.mode === 'delete' ? input.mode : 'upsert'
  const bodyInput = nl(input?.body).trim()
  const expectedRevision = typeof input?.expectedRevision === 'string' ? input.expectedRevision.trim() : ''
  if (mode !== 'delete' && bodyInput === '') return { ok: false, message: '正文不能为空；要清空请用 mode: "delete"。', mode }
  try {
    return await withLock(root, async () => {
      const path = habitsPath(root)
      let raw = ''
      try { raw = readFileSync(path, 'utf8') } catch { raw = '' }
      const revision = sha1(raw)
      if (expectedRevision !== '' && expectedRevision !== revision) {
        return { ok: false, code: 'REVISION_CONFLICT', currentRevision: revision, message: `用户习惯已被修改（当前 revision ${revision}）；请先读取再写。`, mode }
      }
      const current = parseSections(raw).find((section) => section.title === USER_HABITS_TITLE)?.body ?? ''
      if (mode === 'delete') {
        if (current === '') return { ok: false, message: '用户习惯目前为空，无需删除。', mode }
        const next = deleteSection(raw, USER_HABITS_TITLE).trim()
        if (next === '' || parseSections(next).length === 0) {
          try { unlinkSync(path) } catch { /* 已删除 */ }
        } else {
          atomicWrite(path, `${next}\n`)
        }
        return { ok: true, message: '已清空用户习惯。', mode, lines: 0, revision: sha1(next), chars: 0 }
      }
      const body = mode === 'append' && current !== '' ? `${current.trim()}\n${bodyInput}`.trim() : bodyInput
      if (Array.from(body).length > USER_HABITS_LIMIT) {
        return { ok: false, message: `用户习惯超过 ${USER_HABITS_LIMIT} 字符上限；只保留稳定的长期偏好，删掉一次性和过时内容后再写。`, mode }
      }
      const invalid = validateEntry(USER_HABITS_TITLE, body)
      if (invalid !== null) return { ok: false, message: invalid, mode }
      const base = raw.trim() === '' ? '# 用户习惯\n' : raw
      const next = upsertSection(base, USER_HABITS_TITLE, body)
      atomicWrite(path, next)
      return {
        ok: true,
        message: mode === 'append' ? '已追加到用户习惯。' : '已更新用户习惯。',
        mode,
        lines: body === '' ? 0 : body.split('\n').length,
        chars: body.length,
        revision: sha1(next),
      }
    })
  } catch (error) {
    return { ok: false, message: `写入用户习惯失败：${error instanceof Error ? error.message : String(error)}`, mode }
  }
}

/** 截取注入用的用户习惯正文，不带文件路径。 */
export function habitExcerpt(body, limit) {
  const text = String(body ?? '').trim()
  if (limit <= 0 || text === '') return ''
  if (text.length <= limit) return text
  const code = text.charCodeAt(limit - 1)
  const cut = code >= 0xD800 && code <= 0xDBFF ? limit - 1 : limit
  return `${text.slice(0, Math.max(0, cut - 1))}…`
}

