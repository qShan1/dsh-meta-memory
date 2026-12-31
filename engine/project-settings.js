// 项目级设置：跟随项目保存在 .projectmemory/settings.json，存开关、场景、记忆语言与记录规则。
//
// 不是记忆事实源，不参与检索与记忆快照；文件不存在时返回默认设置，读取不创建文件。
// 只允许白名单字段，写入走与记忆相同的项目锁和原子替换。

import { existsSync, lstatSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { MEMORY_FILE, SHARD_DIR, isHandoffTitle, handoffTitleForLanguage, readMemory, redactLocalPaths, saveMemory } from './store.js'
import { transactLearning } from './learning-state.js'
import { parseRecallAliases } from './recall-aliases.js'
import { invalidateMemory } from './snapshot.js'
import { atomicWrite, hasSymlinkPath, withLock } from './fsutil.js'
import {
  CUSTOM_GUIDANCE_LIMIT, DEFAULT_CAPTURE_MODE, DEFAULT_MEMORY_LANGUAGE, DEFAULT_MEMORY_STYLE, DEFAULT_SCENE, EXTRA_GUIDANCE_LIMIT,
  CAPTURE_MODES, MEMORY_LANGUAGES, MEMORY_STYLES, SCENES, cleanCustomGuidance, cleanExtraGuidance,
  normalizeCaptureMode, normalizeMemoryLanguage, normalizeMemoryStyle, normalizeScene,
} from './scenes.js'

export const PROJECT_SETTINGS_FILE = 'settings.json'
export const PROJECT_SETTINGS_VERSION = 1
export const PROJECT_MEMORY_LIMIT_MAX = 100000
export const HISTORY_RETENTION_OPTIONS = Object.freeze([0, 3, 7, 30])
export const TIDY_REMINDER_OPTIONS = Object.freeze([0, 7, 10, 14, 30])
export const DEFAULT_TIDY_REMINDER_DAYS = 10
export const AUTO_RECALL_MUTED_LIMIT = 200
export const PINNED_TITLES_LIMIT = 30
export const INITIAL_HANDOFF_BODY = '- 目标　（待补充：当前项目要完成的目标）\n- 下一步　（待填写：从哪里开始）'
export const INITIAL_HANDOFF_BODY_EN = '- Goal　(TBD: what this project should accomplish)\n- Next　(TBD: where to start)'

export function projectSettingsPath(root) {
  const value = typeof root === 'string' ? root.trim() : ''
  if (value === '') return ''
  return join(value, SHARD_DIR, PROJECT_SETTINGS_FILE)
}

export function defaultProjectSettings() {
  return {
    version: PROJECT_SETTINGS_VERSION,
    enabled: true,
    scene: DEFAULT_SCENE,
    customGuidance: '',
    memoryLanguage: DEFAULT_MEMORY_LANGUAGE,
    extraGuidance: '',
    captureMode: DEFAULT_CAPTURE_MODE,
    memoryStyle: DEFAULT_MEMORY_STYLE,
    autoHabits: false,
    autoEvolve: false,
    memoryLimitChars: 0,
    historyRetentionDays: 0,
    autoRecall: false,
    recallAliases: '',
    autoRecallMutedTitles: [],
    protectedTitles: [],
    pinnedTitles: [],
    decayEnabled: true,
    tidyReminderDays: DEFAULT_TIDY_REMINDER_DAYS,
    postWriteCheck: false,
    exists: false,
  }
}

// A malformed existing file must not re-enable a disabled project.
export function activeSettings(root) {
  const settings = readProjectSettings(root)
  if (!settings.enabled || !settings.exists && existsSync(projectSettingsPath(root))) return null
  return settings
}

/** 读取项目设置；文件缺失或损坏时返回默认值并标记 exists:false。 */
export function readProjectSettings(root) {
  const fallback = defaultProjectSettings()
  const path = projectSettingsPath(root)
  if (path === '' || hasSymlinkPath(root, path)) return fallback
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return fallback
    if (raw.protectedTitles !== undefined && (!Array.isArray(raw.protectedTitles)
      || raw.protectedTitles.some((value) => typeof value !== 'string' || !value.trim()))) return fallback
    if (raw.autoRecallMutedTitles !== undefined && (!Array.isArray(raw.autoRecallMutedTitles)
      || raw.autoRecallMutedTitles.length > AUTO_RECALL_MUTED_LIMIT
      || raw.autoRecallMutedTitles.some((value) => typeof value !== 'string' || !value.trim() || value.trim().length > 200))) return fallback
    if (raw.pinnedTitles !== undefined && (!Array.isArray(raw.pinnedTitles)
      || raw.pinnedTitles.length > PINNED_TITLES_LIMIT
      || raw.pinnedTitles.some((value) => typeof value !== 'string' || !value.trim() || value.trim().length > 200))) return fallback
    return {
      version: PROJECT_SETTINGS_VERSION,
      enabled: raw.enabled !== false,
      scene: normalizeScene(raw.scene),
      customGuidance: cleanCustomGuidance(raw.customGuidance),
      memoryLanguage: normalizeMemoryLanguage(raw.memoryLanguage),
      extraGuidance: cleanExtraGuidance(raw.extraGuidance),
      captureMode: normalizeCaptureMode(raw.captureMode),
      memoryStyle: normalizeMemoryStyle(raw.memoryStyle),
      autoHabits: raw.autoHabits === true,
      autoEvolve: raw.autoEvolve === true,
      memoryLimitChars: typeof raw.memoryLimitChars === 'number' && Number.isFinite(raw.memoryLimitChars)
        ? Math.max(0, Math.min(PROJECT_MEMORY_LIMIT_MAX, Math.round(raw.memoryLimitChars)))
        : 0,
      historyRetentionDays: HISTORY_RETENTION_OPTIONS.includes(raw.historyRetentionDays) ? raw.historyRetentionDays : 0,
      autoRecall: raw.autoRecall === true,
      recallAliases: parseRecallAliases(raw.recallAliases).error ? '' : (raw.recallAliases ?? ''),
      autoRecallMutedTitles: [...new Set((raw.autoRecallMutedTitles ?? []).map((name) => name.trim()))],
      protectedTitles: [...new Set((raw.protectedTitles ?? []).map((name) => name.trim()))],
      pinnedTitles: [...new Set((raw.pinnedTitles ?? []).map((name) => name.trim()))],
      decayEnabled: raw.decayEnabled !== false,
      tidyReminderDays: TIDY_REMINDER_OPTIONS.includes(raw.tidyReminderDays) ? raw.tidyReminderDays : DEFAULT_TIDY_REMINDER_DAYS,
      postWriteCheck: raw.postWriteCheck === true,
      exists: true,
    }
  } catch {
    return fallback
  }
}

function charCount(value) {
  return Array.from(String(value ?? '').replace(/\s+/g, ' ').trim()).length
}

/** 校验项目设置补丁：只接受白名单字段。 */
export function parseProjectSettingsPatch(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { error: '项目设置内容必须是 JSON 对象。' }
  }
  const patch = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'enabled') {
      if (typeof value !== 'boolean') return { error: 'enabled 必须是布尔值。' }
      patch.enabled = value
    } else if (key === 'scene') {
      if (!SCENES.includes(value) && value !== 'general') return { error: `scene 只能是 ${SCENES.join(' / ')}。` }
      patch.scene = normalizeScene(value)
    } else if (key === 'customGuidance') {
      if (typeof value !== 'string') return { error: 'customGuidance 必须是字符串。' }
      if (charCount(value) > CUSTOM_GUIDANCE_LIMIT) return { error: `customGuidance 不能超过 ${CUSTOM_GUIDANCE_LIMIT} 个字符。` }
      patch.customGuidance = cleanCustomGuidance(value)
    } else if (key === 'memoryLanguage') {
      if (!MEMORY_LANGUAGES.includes(value)) return { error: `memoryLanguage 只能是 ${MEMORY_LANGUAGES.join(' / ')}。` }
      patch.memoryLanguage = value
    } else if (key === 'extraGuidance') {
      if (typeof value !== 'string') return { error: 'extraGuidance 必须是字符串。' }
      if (charCount(value) > EXTRA_GUIDANCE_LIMIT) return { error: `extraGuidance 不能超过 ${EXTRA_GUIDANCE_LIMIT} 个字符。` }
      patch.extraGuidance = cleanExtraGuidance(value)
    } else if (key === 'captureMode') {
      if (!CAPTURE_MODES.includes(value)) return { error: `captureMode 只能是 ${CAPTURE_MODES.join(' / ')}。` }
      patch.captureMode = value
    } else if (key === 'memoryStyle') {
      const legacy = ['compact', 'structured', 'narrative', 'action', 'classical'].includes(value)
      if (!MEMORY_STYLES.includes(value) && !legacy) return { error: `memoryStyle 只能是 ${MEMORY_STYLES.join(' / ')}。` }
      patch.memoryStyle = normalizeMemoryStyle(value)
    } else if (key === 'autoHabits' || key === 'autoEvolve') {
      if (typeof value !== 'boolean') return { error: `${key} 必须是布尔值。` }
      patch[key] = value
    } else if (key === 'memoryLimitChars') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { error: `memoryLimitChars 必须是 0–${PROJECT_MEMORY_LIMIT_MAX} 的整数（0 表示不限制）。` }
      }
      const rounded = Math.round(value)
      if (rounded < 0 || rounded > PROJECT_MEMORY_LIMIT_MAX) {
        return { error: `memoryLimitChars 必须在 0–${PROJECT_MEMORY_LIMIT_MAX} 之间（0 表示不限制）。` }
      }
      patch.memoryLimitChars = rounded
    } else if (key === 'historyRetentionDays') {
      if (!Number.isInteger(value) || !HISTORY_RETENTION_OPTIONS.includes(value)) {
        return { error: `historyRetentionDays 只能是 ${HISTORY_RETENTION_OPTIONS.join(' / ')}（0 表示不按天清理）。` }
      }
      patch.historyRetentionDays = value
    } else if (key === 'entryProtection') {
      if (!value || typeof value.title !== 'string' || !value.title.trim() || typeof value.locked !== 'boolean'
        || typeof value.revision !== 'string' || !value.revision.trim()) return { error: '保护条目需要标题、开关与当前版本。' }
      patch.entryProtection = { title: value.title.trim(), locked: value.locked, revision: value.revision }
    } else if (key === 'entryPin') {
      if (!value || typeof value.title !== 'string' || !value.title.trim() || typeof value.pinned !== 'boolean'
        || typeof value.revision !== 'string' || !value.revision.trim()) return { error: '置顶条目需要标题、开关与当前版本。' }
      patch.entryPin = { title: value.title.trim(), pinned: value.pinned, revision: value.revision }
    } else if (key === 'recallAliases') {
      const parsed = parseRecallAliases(value)
      if (parsed.error || typeof value !== 'string') return { error: parsed.error || '别名必须是字符串。' }
      patch.recallAliases = value.trim()
    } else if (key === 'autoRecall') {
      if (typeof value !== 'boolean') return { error: 'autoRecall 必须是布尔值。' }
      patch.autoRecall = value
    } else if (key === 'autoRecallMutedTitles') {
      if (!Array.isArray(value)) return { error: 'autoRecallMutedTitles 必须是条目标题数组。' }
      const names = []
      const seen = new Set()
      for (const item of value) {
        if (typeof item !== 'string') return { error: 'autoRecallMutedTitles 只能包含字符串标题。' }
        const name = item.trim()
        if (name === '' || Array.from(name).length > 200) return { error: 'autoRecallMutedTitles 只能包含 1–200 字的非空标题。' }
        if (!seen.has(name)) {
          seen.add(name)
          names.push(name)
        }
      }
      if (names.length > AUTO_RECALL_MUTED_LIMIT) return { error: `autoRecallMutedTitles 最多 ${AUTO_RECALL_MUTED_LIMIT} 条。` }
      patch.autoRecallMutedTitles = names
    } else if (key === 'decayEnabled') {
      if (typeof value !== 'boolean') return { error: 'decayEnabled 必须是布尔值。' }
      patch.decayEnabled = value
    } else if (key === 'tidyReminderDays') {
      if (!Number.isInteger(value) || !TIDY_REMINDER_OPTIONS.includes(value)) {
        return { error: `tidyReminderDays 只能是 ${TIDY_REMINDER_OPTIONS.join(' / ')}（0 表示不提醒）。` }
      }
      patch.tidyReminderDays = value
    } else if (key === 'postWriteCheck') {
      if (typeof value !== 'boolean') return { error: 'postWriteCheck 必须是布尔值。' }
      patch.postWriteCheck = value
    } else {
      return { error: `不支持修改项目设置项 ${key}。` }
    }
  }
  if (Object.keys(patch).length === 0) return { error: '没有要保存的项目设置。' }
  return { patch }
}

/** 保存项目设置；只写 .projectmemory/settings.json，不触碰记忆 Markdown。 */
export async function updateProjectSettings(root, input) {
  if (typeof root !== 'string' || root.trim() === '') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少项目目录。' }
  }
  const parsed = parseProjectSettingsPatch(input)
  if (parsed.error !== undefined) return { ok: false, code: 'INVALID_ARGUMENT', message: parsed.error }
  try {
    return await withLock(root, async () => {
      if (hasSymlinkPath(root, projectSettingsPath(root))) {
        return { ok: false, code: 'SYMLINK_REFUSED', message: '项目设置路径包含符号链接，已拒绝读写。' }
      }
      const current = readProjectSettings(root)
      if (!current.exists && existsSync(projectSettingsPath(root))) {
        return { ok: false, code: 'UNREADABLE', message: '项目设置不可读，已取消保存，请先检查 settings.json。' }
      }
      const protectedTitles = new Set(current.protectedTitles)
      const protection = parsed.patch.entryProtection
      if (protection) {
        const memory = readMemory(root)
        if (memory.revision !== protection.revision || !memory.sections.some(s => s.title === protection.title)) {
          return { ok: false, code: 'REVISION_CONFLICT', message: '记忆已变化，请刷新后重试。' }
        }
        if (isHandoffTitle(protection.title)) {
          for (const name of protectedTitles) if (isHandoffTitle(name)) protectedTitles.delete(name)
        }
        if (protection.locked) protectedTitles.add(protection.title)
        else protectedTitles.delete(protection.title)
      }
      const pinnedTitles = new Set(current.pinnedTitles)
      const pin = parsed.patch.entryPin
      if (pin) {
        const memory = readMemory(root)
        if (memory.revision !== pin.revision || !memory.sections.some(s => s.title === pin.title)) {
          return { ok: false, code: 'REVISION_CONFLICT', message: '记忆已变化，请刷新后重试。' }
        }
        if (isHandoffTitle(pin.title)) {
          if (pin.pinned) return { ok: false, code: 'INVALID_ARGUMENT', message: '接手区每轮都会注入，不需要置顶。' }
          for (const name of [...pinnedTitles]) if (isHandoffTitle(name)) pinnedTitles.delete(name)
        } else if (pin.pinned) {
          if (!pinnedTitles.has(pin.title) && pinnedTitles.size >= PINNED_TITLES_LIMIT) {
            return { ok: false, code: 'LIMIT', message: `最多置顶 ${PINNED_TITLES_LIMIT} 条，请先取消一些置顶。` }
          }
          pinnedTitles.add(pin.title)
        } else {
          pinnedTitles.delete(pin.title)
        }
      }
      const next = {
        version: PROJECT_SETTINGS_VERSION,
        enabled: parsed.patch.enabled !== undefined ? parsed.patch.enabled : current.enabled,
        scene: parsed.patch.scene !== undefined ? parsed.patch.scene : current.scene,
        customGuidance: parsed.patch.customGuidance !== undefined ? parsed.patch.customGuidance : current.customGuidance,
        memoryLanguage: parsed.patch.memoryLanguage !== undefined ? parsed.patch.memoryLanguage : current.memoryLanguage,
        extraGuidance: parsed.patch.extraGuidance !== undefined ? parsed.patch.extraGuidance : current.extraGuidance,
        captureMode: parsed.patch.captureMode !== undefined ? parsed.patch.captureMode : current.captureMode,
        memoryStyle: parsed.patch.memoryStyle !== undefined ? parsed.patch.memoryStyle : current.memoryStyle,
        autoHabits: parsed.patch.autoHabits !== undefined ? parsed.patch.autoHabits : current.autoHabits,
        autoEvolve: parsed.patch.autoEvolve !== undefined ? parsed.patch.autoEvolve : current.autoEvolve,
        memoryLimitChars: parsed.patch.memoryLimitChars !== undefined ? parsed.patch.memoryLimitChars : current.memoryLimitChars,
        historyRetentionDays: parsed.patch.historyRetentionDays !== undefined ? parsed.patch.historyRetentionDays : current.historyRetentionDays,
        protectedTitles: [...protectedTitles],
        pinnedTitles: [...pinnedTitles],
        autoRecallMutedTitles: parsed.patch.autoRecallMutedTitles !== undefined ? parsed.patch.autoRecallMutedTitles : current.autoRecallMutedTitles,
        recallAliases: parsed.patch.recallAliases ?? current.recallAliases,
        autoRecall: parsed.patch.autoRecall ?? current.autoRecall,
        decayEnabled: parsed.patch.decayEnabled !== undefined ? parsed.patch.decayEnabled : current.decayEnabled,
        tidyReminderDays: parsed.patch.tidyReminderDays !== undefined ? parsed.patch.tidyReminderDays : current.tidyReminderDays,
        postWriteCheck: parsed.patch.postWriteCheck !== undefined ? parsed.patch.postWriteCheck : current.postWriteCheck,
      }
      atomicWrite(projectSettingsPath(root), `${JSON.stringify(next, null, 2)}\n`)
      return { ok: true, projectSettings: { ...next, exists: true } }
    })
  } catch (error) {
    return {
      ok: false,
      code: 'WRITE_FAILED',
      message: `项目设置没能保存：${redactLocalPaths(error instanceof Error ? error.message : String(error))}`,
    }
  }
}

/** 初始化项目记忆：只在该项目尚无 PROJECT_MEMORY.md 时写入最小接手模板，不覆盖已有记忆。 */
export async function initializeProjectMemory(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少项目目录。' }
  }
  const memory = readMemory(root)
  if (memory.exists) {
    return { ok: false, code: 'ALREADY_EXISTS', message: '项目已有 PROJECT_MEMORY.md，未覆盖。' }
  }
  const settings = readProjectSettings(root)
  const english = settings.memoryLanguage === 'en'
  const saved = await saveMemory(root, {
    title: handoffTitleForLanguage(settings.memoryLanguage),
    body: english ? INITIAL_HANDOFF_BODY_EN : INITIAL_HANDOFF_BODY,
  })
  if (!saved.ok) return { ok: false, code: 'WRITE_FAILED', message: saved.message }
  return { ok: true }
}

/** 删除项目记忆：移除 PROJECT_MEMORY.md 与整个 .projectmemory 目录（含设置、历史、项目级习惯）。
 *  不删除项目目录里的其他文件；先做路径安全校验，返回实际删除的路径数量。 */
export async function deleteProjectMemory(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少项目目录。' }
  }
  const dir = root.trim()
  try {
    return await transactLearning(dir, () => withLock(dir, async () => {
      let removed = 0
      const memoryPath = join(dir, MEMORY_FILE)
      const shardPath = join(dir, SHARD_DIR)
      for (const target of [memoryPath, shardPath]) {
        try {
          if (lstatSync(target).isSymbolicLink()) {
            const error = new Error('记忆路径是符号链接，已拒绝跟随删除。')
            error.code = 'SYMLINK_REFUSED'
            throw error
          }
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error
        }
      }
      if (existsSync(memoryPath)) {
        rmSync(memoryPath, { force: true })
        removed += 1
      }
      if (existsSync(shardPath)) {
        rmSync(shardPath, { recursive: true, force: true })
        removed += 1
      }
      invalidateMemory(dir)
      return { reset: true, value: { ok: true, removed, workspace: dir } }
    }))
  } catch (error) {
    return {
      ok: false,
      code: error?.code === 'LOCK_TIMEOUT' ? 'LOCK_TIMEOUT' : 'DELETE_FAILED',
      message: `项目记忆没能删除：${redactLocalPaths(error instanceof Error ? error.message : String(error))}`,
    }
  }
}

/** 判断项目是否已有文件/目录（忽略 .git、node_modules、.projectmemory 等），用于决定是否提供可选的初稿生成入口。 */
export function hasProjectFiles(root) {
  if (typeof root !== 'string' || root.trim() === '') return false
  try {
    const ignored = new Set(['.projectmemory', '.git', 'node_modules', '.DS_Store', 'PROJECT_MEMORY.md'])
    return readdirSync(root).some((name) => !ignored.has(name))
  } catch {
    return false
  }
}