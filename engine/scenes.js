// 记忆场景预设：同一套 Markdown 记忆与工具，按项目场景调整注入提示的记录重点。

export const SCENES = Object.freeze(['general', 'dev', 'chat', 'custom'])
export const DEFAULT_SCENE = 'general'
export const CUSTOM_GUIDANCE_LIMIT = 240

const GUIDANCE = {
  general: '只记面向智能体的目标、事实、约定、关键资料、未完成项与下一步，不写汇报、流水账或历史',
  dev: '只记面向智能体执行的目标、决策、接口/命令、约定、坑与下一步，不写汇报、流水账或历史',
  chat: '只记人物与关系、稳定偏好、约定、重要事件、未完成话题与下一步，不写寒暄、流水账或隐私',
}

export function normalizeScene(value) {
  return SCENES.includes(value) ? value : DEFAULT_SCENE
}

export function cleanCustomGuidance(value) {
  if (typeof value !== 'string') return ''
  const clean = value.replace(/\s+/g, ' ').trim()
  return Array.from(clean).slice(0, CUSTOM_GUIDANCE_LIMIT).join('')
}

export function sceneGuidance(value, customGuidance = '') {
  const scene = normalizeScene(value)
  if (scene === 'custom') {
    const custom = cleanCustomGuidance(customGuidance)
    return custom !== '' ? custom : GUIDANCE.general
  }
  return GUIDANCE[scene]
}