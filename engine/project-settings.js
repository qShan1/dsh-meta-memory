// 项目级设置：跟随项目保存在 .projectmemory/settings.json，只存开关、场景与自定义记录重点。
//
// 不是记忆事实源，不参与检索与记忆快照；文件不存在时返回默认设置，读取不创建文件。
// 只允许白名单字段，写入走与记忆相同的项目锁和原子替换。

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite, withLock } from './fsutil.js'
import { HANDOFF_TITLE, readMemory, redactLocalPaths, saveMemory } from './store.js'
import { CUSTOM_GUIDANCE_LIMIT, DEFAULT_SCENE, SCENES, cleanCustomGuidance, normalizeScene } from './scenes.js'

export const PROJECT_SETTINGS_FILE = 'settings.json'
export const PROJECT_SETTINGS_VERSION = 1
export const INITIAL_HANDOFF_BODY = '- 目标　（待补充：当前项目要完成的目标）\n- 下一步　（待填写：从哪里开始）'

export function projectSettingsPath(root) {
  const value = typeof root === 'string' ? root.trim() : ''
  if (value === '') return ''
  return join(value, SHARD_DIR, PROJECT_SETTINGS_FILE)
}

/** 读取项目设置；文件缺失或损坏时返回默认值并标记 exists:false。 */
export function readProjectSettings(root) {
  const path = projectSettingsPath(root)
  const fallback = { version: PROJECT_SETTINGS_VERSION, enabled: true, scene: DEFAULT_SCENE, customGuidance: '', exists: false }
  if (path === '') return fallback
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return fallback
    return {
      version: PROJECT_SETTINGS_VERSION,
      enabled: raw.enabled !== false,
      scene: normalizeScene(raw.scene),
      customGuidance: cleanCustomGuidance(raw.customGuidance),
      exists: true,
    }
  } catch {
    return fallback
  }
}

/** 校验项目设置补丁：只接受 enabled、scene 与 customGuidance。 */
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
      const clean = cleanCustomGuidance(value)
      if (Array.from(value.replace(/\s+/g, ' ').trim()).length > CUSTOM_GUIDANCE_LIMIT) {
        return { error: `customGuidance 不能超过 ${CUSTOM_GUIDANCE_LIMIT} 个字符。` }
      }
      patch.customGuidance = clean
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
  const saved = await saveMemory(root, { title: HANDOFF_TITLE, body: INITIAL_HANDOFF_BODY })
  if (!saved.ok) return { ok: false, code: 'WRITE_FAILED', message: saved.message }
  return { ok: true }
}