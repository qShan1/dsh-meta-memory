// 记忆场景与写法预设：同一套 Markdown 记忆与工具，按项目偏好调整注入提示的关注重点和记忆正文的详略。
// 场景回答“通常记什么重点”，写法回答“记忆正文写多细、怎么压缩”，两者独立组合，都不限制智能体思考、回答或调用工具。

export const SCENES = Object.freeze(['standard', 'dev', 'chat', 'design', 'custom'])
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
  standard: '面向智能体的目标、事实、约定、关键资料、用户稳定偏好、未完成项与下一步',
  dev: '面向智能体执行的目标、决策及原因、接口/命令、约定、坑、协作偏好与下一步',
  chat: '人物与关系、用户明确说出的稳定偏好（喜欢/不喜欢、称呼与沟通方式）、约定、重要事件、未完成话题与下一步；偏好变化以最新明确说法为准',
  design: '视觉与产品规则、风格与参考、设计决策及原因、组件/资产规范、限制条件、评审结论、待确认项与下一步',
}

const STYLE_INSTRUCTIONS = {
  minimal: '记忆写法偏好（仅影响记忆正文，不限制思考、回答或工具使用）：极简。只留结论、约束、下一步，可用短句或关键词；命令、路径、数字原样保留，不因压缩制造歧义。例：接口：POST /login；约束：token 7 天有效',
  brief: '记忆写法偏好（仅影响记忆正文，不限制思考、回答或工具使用）：简。用短句写结论和关键原因，省略展开背景；命令、路径、数字原样保留。例：改用 SQLite：单文件部署更简单；旧 JSON 数据启动时自动迁移',
  caveman: '记忆写法偏好（仅影响记忆正文，不限制思考、回答或工具使用）：穴居人式压缩。省客套、语气词、可省虚词和完整句法，允许短句碎片；保留事实、原因、命令、路径、数字、技术术语和否定词；不角色扮演，不编缩写，影响理解或安全时改清晰表达。例：数据库→SQLite。因单文件。不删旧 JSON',
  detailed: '记忆写法偏好（仅影响记忆正文，不限制思考、回答或工具使用）：详细。保留背景、权衡和来龙去脉，方便后续理解；简单事实或偏好保持简短，不写流水账',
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
  return '写入语言：跟随当前对话语言；已有记忆保持原语言'
}

export function captureModeInstruction(value) {
  return normalizeCaptureMode(value) === 'explicit'
    ? '写入时机：默认不主动写入；仅当用户明确要求记录，或出现会明显影响后续协作的稳定结论、约束时，才更新记忆'
    : ''
}

export function normalizeMemoryStyle(value) {
  if (MEMORY_STYLES.includes(value)) return value
  return STYLE_ALIASES[value] ?? DEFAULT_MEMORY_STYLE
}

/** 标准写法不追加额外指令以保持注入精简；其他写法只补充正文详略偏好。 */
export function memoryStyleInstruction(value) {
  const style = normalizeMemoryStyle(value)
  return STYLE_INSTRUCTIONS[style] ?? ''
}

export function sceneGuidance(value, customGuidance = '') {
  const scene = normalizeScene(value)
  if (scene === 'custom') {
    const custom = cleanCustomGuidance(customGuidance)
    return custom !== '' ? `按补充重点记录：${custom}` : `通常优先关注${GUIDANCE.standard}`
  }
  return `通常优先关注${GUIDANCE[scene]}`
}