// 记忆场景预设：同一套 Markdown 记忆与工具，按项目场景调整注入提示的记录重点。

export const SCENES = Object.freeze(['general', 'dev', 'chat', 'custom'])
export const DEFAULT_SCENE = 'general'
export const CUSTOM_GUIDANCE_LIMIT = 240
export const EXTRA_GUIDANCE_LIMIT = 240
export const MEMORY_LANGUAGES = Object.freeze(['auto', 'zh', 'en'])
export const DEFAULT_MEMORY_LANGUAGE = 'auto'
export const CAPTURE_MODES = Object.freeze(['standard', 'explicit'])
export const DEFAULT_CAPTURE_MODE = 'standard'
// 记忆风格是完整预设：同时决定条目的结构、密度与语气，不只是换一种文风。
export const MEMORY_STYLES = Object.freeze(['standard', 'compact', 'structured', 'narrative', 'action', 'classical'])
export const DEFAULT_MEMORY_STYLE = 'standard'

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

export function normalizeMemoryStyle(value) {
  return MEMORY_STYLES.includes(value) ? value : DEFAULT_MEMORY_STYLE
}

/** 非默认模式才追加一段短指令，默认标准保持注入精简；命令、路径、数字始终照抄。 */
export function memoryStyleInstruction(value) {
  const style = normalizeMemoryStyle(value)
  if (style === 'compact') {
    return '记忆风格：极简电报体。短句与关键词，省虚词和客套；只留结论、约束和下一步；命令、路径、数字照抄，不得产生歧义'
  }
  if (style === 'structured') {
    return '记忆风格：结构化条目。先写结论，再按需用「依据：」「约束：」「下一步：」分项，没有内容的字段省略；命令、路径、数字照抄'
  }
  if (style === 'narrative') {
    return '记忆风格：叙事条目。用 1–3 句交代背景、选择变化及其原因，保留关键结论和约束；不写成汇报，也不只留干结论'
  }
  if (style === 'action') {
    return '记忆风格：行动清单。只记可执行事项、检查点、约束和下一步；每条用动词开头、可直接照做，省略过程与背景'
  }
  if (style === 'classical') {
    return '记忆风格：浅近文言极简体。能省则省，不炫技；中文用浅近文言，英文从简；正文不要加“之乎者也”式套话；命令、路径、数字照抄，不得产生歧义'
  }
  return ''
}

export function sceneGuidance(value, customGuidance = '') {
  const scene = normalizeScene(value)
  if (scene === 'custom') {
    const custom = cleanCustomGuidance(customGuidance)
    return custom !== '' ? custom : GUIDANCE.general
  }
  return GUIDANCE[scene]
}