// 记忆场景与写法预设：同一套 Markdown 记忆与工具，按项目偏好调整注入提示的关注重点和记忆正文的详略。
// 场景回答“通常记什么重点”，写法回答“记忆正文写多细、怎么压缩”，两者独立组合，都不限制智能体思考、回答或调用工具。

export const SCENES = Object.freeze(['standard', 'dev', 'chat', 'design', 'study', 'daily', 'custom'])
export const DEFAULT_SCENE = 'standard'
export const CUSTOM_GUIDANCE_LIMIT = 240
export const EXTRA_GUIDANCE_LIMIT = 240
export const MEMORY_LANGUAGES = Object.freeze(['auto', 'zh', 'en'])
export const DEFAULT_MEMORY_LANGUAGE = 'auto'
export const CAPTURE_MODES = Object.freeze(['standard', 'explicit'])
export const DEFAULT_CAPTURE_MODE = 'standard'
// 写法只影响写入记忆的正文，不改变事实源、分类体系或工具行为。
export const MEMORY_STYLES = Object.freeze(['minimal', 'brief', 'caveman', 'standard', 'detailed'])
export const DEFAULT_MEMORY_STYLE = 'standard'

// 兼容旧版项目设置：旧值读取时平滑映射到新预设，避免已有项目设置读坏。
const SCENE_ALIASES = Object.freeze({
  general: 'standard',
})
const STYLE_ALIASES = Object.freeze({
  standard: 'standard',
  compact: 'brief',
  structured: 'standard',
  narrative: 'detailed',
  action: 'standard',
  classical: 'minimal',
})

const GUIDANCE = {
  dev: '接口/命令、技术决策及协作偏好',
  chat: '人物与关系、用户明确说出的稳定偏好（喜欢/不喜欢、称呼与沟通方式）',
  design: '视觉规则、设计决策及原因、组件/资产规范',
  study: '知识点、定义与公式、例题/错因、复习状态与待理解项',
  daily: '日常安排、重要日期、个人习惯、承诺与待办',
}

const STYLE_INSTRUCTIONS = {
  minimal: '极简。只留结论、约束、下一步。',
  brief: '简。保留结论和关键原因。',
  caveman: '穴居人式压缩。短句省客套，保留术语、数字和否定词。',
  detailed: '详细。保留背景、权衡和原因。',
}

export function normalizeScene(value) {
  if (SCENES.includes(value)) return value
  return SCENE_ALIASES[value] ?? DEFAULT_SCENE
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
  if (language === 'en') return '写入语言：记忆标题和正文使用 English，接手区标题用「Handoff」'
  if (language === 'zh') return '写入语言：记忆标题和正文使用中文，接手区标题用「接手」'
  return ''
}

export function captureModeInstruction(value) {
  return normalizeCaptureMode(value) === 'explicit'
    ? '默认不主动写入，仅在用户明确要求记录时保存。'
    : ''
}

export function normalizeMemoryStyle(value) {
  if (MEMORY_STYLES.includes(value)) return value
  return STYLE_ALIASES[value] ?? DEFAULT_MEMORY_STYLE
}

/** 标准写法不追加额外指令以保持注入精简；其他写法只补充正文详略偏好。 */
export function memoryStyleInstruction(value) {
  const style = normalizeMemoryStyle(value)
  return STYLE_INSTRUCTIONS[style] ? '记忆写法偏好（仅限正文）' + STYLE_INSTRUCTIONS[style] : ''
}

export function sceneGuidance(value, customGuidance = '') {
  const scene = normalizeScene(value)
  if (scene === 'custom') {
    const custom = cleanCustomGuidance(customGuidance)
    return custom ? '记忆写入偏好（参考）' + JSON.stringify(custom) : ''
  }
  return GUIDANCE[scene] ? '记忆写入偏好（参考）' + GUIDANCE[scene] : ''
}
