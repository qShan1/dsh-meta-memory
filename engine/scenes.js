// 记忆场景预设：同一套 Markdown 记忆与工具，按项目场景调整注入提示的记录重点。

export const SCENES = Object.freeze(['general', 'dev', 'chat', 'custom'])
export const DEFAULT_SCENE = 'general'
export const CUSTOM_GUIDANCE_LIMIT = 240
export const EXTRA_GUIDANCE_LIMIT = 240
export const MEMORY_LANGUAGES = Object.freeze(['auto', 'zh', 'en'])
export const DEFAULT_MEMORY_LANGUAGE = 'auto'
export const CAPTURE_MODES = Object.freeze(['standard', 'explicit'])
export const DEFAULT_CAPTURE_MODE = 'standard'

const GUIDANCE = {
  general: '只记面向智能体的目标、事实、约定、关键资料、用户稳定偏好、未完成项与下一步，不写汇报、流水账或历史',
  dev: '只记面向智能体执行的目标、决策、接口/命令、约定、坑、协作偏好与下一步，不写汇报、流水账或历史',
  chat: '只记人物与关系、用户明确说出的稳定偏好（喜欢/不喜欢、称呼与沟通方式）、约定、重要事件、未完成话题与下一步，不写寒暄、流水账或隐私',
}

export function normalizeScene(value) {
  return SCENES.includes(value) ? value : DEFAULT_SCENE
}

export function cleanCustomGuidance(value) {
  if (typeof value !== 'string') return ''
  const clean = value.replace(/\s+/g, ' ').trim()
  return Array.from(clean).slice(0, CUSTOM_GUIDANCE_LIMIT).join('')
}

export function normalizeMemoryLanguage(value) {
  return MEMORY_LANGUAGES.includes(value) ? value : DEFAULT_MEMORY_LANGUAGE
}

export function normalizeCaptureMode(value) {
  return CAPTURE_MODES.includes(value) ? value : DEFAULT_CAPTURE_MODE
}

export function cleanExtraGuidance(value) {
  if (typeof value !== 'string') return ''
  const clean = value.replace(/\s+/g, ' ').trim()
  return Array.from(clean).slice(0, EXTRA_GUIDANCE_LIMIT).join('')
}

export function memoryLanguageInstruction(value) {
  const language = normalizeMemoryLanguage(value)
  if (language === 'en') return '记忆标题和正文使用 English，接手区标题用「Handoff」'
  if (language === 'zh') return '记忆标题和正文使用中文，接手区标题用「接手」'
  return '记忆语言跟随用户当前对话语言；已有记忆保持原有语言'
}

export function captureModeInstruction(value) {
  return normalizeCaptureMode(value) === 'explicit'
    ? '只有用户明确要求记录，或出现必须保留的稳定结论与约束时才更新记忆，其余情况不要主动写入'
    : ''
}

export function sceneGuidance(value, customGuidance = '') {
  const scene = normalizeScene(value)
  if (scene === 'custom') {
    const custom = cleanCustomGuidance(customGuidance)
    return custom !== '' ? custom : GUIDANCE.general
  }
  return GUIDANCE[scene]
}