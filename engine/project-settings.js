// 项目级设置：跟随项目保存在 .projectmemory/settings.json，存开关、场景、记忆语言与记录规则。
//
// 不是记忆事实源，不参与检索与记忆快照；文件不存在时返回默认设置，读取不创建文件。
// 只允许白名单字段，写入走与记忆相同的项目锁和原子替换。

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR, handoffTitleForLanguage, readMemory, redactLocalPaths, saveMemory } from './store.js'
import { atomicWrite, withLock } from './fsutil.js'
import {
  CUSTOM_GUIDANCE_LIMIT, DEFAULT_CAPTURE_MODE, DEFAULT_MEMORY_LANGUAGE, DEFAULT_SCENE, EXTRA_GUIDANCE_LIMIT,
  CAPTURE_MODES, MEMORY_LANGUAGES, SCENES, cleanCustomGuidance, cleanExtraGuidance,
  normalizeCaptureMode, normalizeMemoryLanguage, normalizeScene,
} from './scenes.js'

export const PROJECT_SETTINGS_FILE = 'settings.json'
export const PROJECT_SETTINGS_VERSION = 1
export const PROJECT_MEMORY_LIMIT_MAX = 100000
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
    autoHabits: false,
    autoEvolve: false,
    memoryLimitChars: 0,
    exists: false,
  }
}

/** 读取项目设置；文件缺失或损坏时返回默认值并标记 exists:false。 */
export function readProjectSettings(root) {
  const fallback = defaultProjectSettings()
  const path = projectSettingsPath(root)
  if (path === '') return fallback
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return fallback
    return {
      version: PROJECT_SETTINGS_VERSION,
      enabled: raw.enabled !== false,
      scene: normalizeScene(raw.scene),
      customGuidance: cleanCustomGuidance(raw.customGuidance),
      memoryLanguage: normalizeMemoryLanguage(raw.memoryLanguage),
      extraGuidance: cleanExtraGuidance(raw.extraGuidance),
      captureMode: normalizeCaptureMode(raw.captureMode),
      autoHabits: raw.autoHabits === true,
      autoEvolve: raw.autoEvolve === true,
      memoryLimitChars: typeof raw.memoryLimitChars === 'number' && Number.isFinite(raw.memoryLimitChars)
        ? Math.max(0, Math.min(PROJECT_MEMORY_LIMIT_MAX, Math.round(raw.memoryLimitChars)))
        : 0,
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
      if (!SCENES.includes(value)) return { error: `scene 只能是 ${SCENES.join(' / ')}。` }
      patch.scene = value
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
      const current = readProjectSettings(root)
      const next = {
        version: PROJECT_SETTINGS_VERSION,
        enabled: parsed.patch.enabled !== undefined ? parsed.patch.enabled : current.enabled,
        scene: parsed.patch.scene !== undefined ? parsed.patch.scene : current.scene,
        customGuidance: parsed.patch.customGuidance !== undefined ? parsed.patch.customGuidance : current.customGuidance,
        memoryLanguage: parsed.patch.memoryLanguage !== undefined ? parsed.patch.memoryLanguage : current.memoryLanguage,
        extraGuidance: parsed.patch.extraGuidance !== undefined ? parsed.patch.extraGuidance : current.extraGuidance,
        captureMode: parsed.patch.captureMode !== undefined ? parsed.patch.captureMode : current.captureMode,
        autoHabits: parsed.patch.autoHabits !== undefined ? parsed.patch.autoHabits : current.autoHabits,
        autoEvolve: parsed.patch.autoEvolve !== undefined ? parsed.patch.autoEvolve : current.autoEvolve,
        memoryLimitChars: parsed.patch.memoryLimitChars !== undefined ? parsed.patch.memoryLimitChars : current.memoryLimitChars,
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