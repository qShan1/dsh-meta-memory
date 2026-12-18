// 元记忆设置的共享逻辑：面板 HTTP 接口与智能体设置工具共用校验、写入和文案。
// 只有 volatile 字段可在线修改；enabled / httpApi 只能在 DSH 插件设置中修改并重载。

import { configSnapshot } from './config.js'
import { service } from './host.js'
import { habitsRoot, readHabits, USER_HABITS_LIMIT } from './habits.js'
import { redactLocalPaths } from './store.js'

export const SETTINGS_NS = 'dsh-meta-memory'

export const EDITABLE_KEYS = Object.freeze(['inject', 'tools', 'maxInjectChars', 'autoHabits', 'autoEvolve'])

const EDITABLE = {
  inject: 'boolean',
  tools: 'boolean',
  maxInjectChars: 'budget',
  autoHabits: 'boolean',
  autoEvolve: 'boolean',
}

const LABELS_ZH = {
  enabled: '插件总开关',
  inject: '记忆注入',
  tools: '智能体工具',
  maxInjectChars: '注入预算',
  autoHabits: '自动累积用户习惯',
  autoEvolve: '自进化整理',
  httpApi: '面板接口',
}

const LABELS_EN = {
  enabled: 'plugin master switch',
  inject: 'memory injection',
  tools: 'agent tools',
  maxInjectChars: 'injection budget',
  autoHabits: 'auto-accumulate user habits',
  autoEvolve: 'self-evolving memory tidy-up',
  httpApi: 'panel API',
}

/** 校验 HTTP/工具传入的 patch；只允许白名单字段与合法范围。 */
export function parseSettingsPatch(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { error: '设置内容必须是 JSON 对象。' }
  }
  const patch = {}
  for (const [key, value] of Object.entries(input)) {
    const kind = EDITABLE[key]
    if (kind === undefined) return { error: `不支持修改配置项 ${key}。` }
    if (kind === 'boolean') {
      if (typeof value !== 'boolean') return { error: `${key} 必须是布尔值。` }
      patch[key] = value
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value)) return { error: 'maxInjectChars 必须是 200–4000 的数字。' }
      const rounded = Math.round(value)
      if (rounded < 200 || rounded > 4000) return { error: 'maxInjectChars 必须在 200–4000 之间。' }
      patch[key] = rounded
    }
  }
  if (Object.keys(patch).length === 0) return { error: '没有要保存的设置。' }
  return { patch }
}

/** 解析 meta_memory_settings 的参数：action 缺省为 get；get 不接受修改字段。 */
export function parseSettingsArgs(input) {
  const args = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const action = args.action === undefined ? 'get' : args.action
  if (action !== 'get' && action !== 'update') return { error: 'action 只能是 get 或 update。' }
  const entries = Object.entries(args).filter(([key]) => key !== 'action')
  if (action === 'get') {
    if (entries.length > 0) return { error: 'action:"get" 不接受设置字段；要修改请用 action:"update"。' }
    return { action: 'get' }
  }
  if (entries.length === 0) return { error: 'action:"update" 至少需要提供一个可修改的设置项。' }
  const raw = {}
  for (const [key, value] of entries) {
    if (!EDITABLE_KEYS.includes(key)) return { error: `不支持修改配置项 ${key}。` }
    raw[key] = value
  }
  const parsed = parseSettingsPatch(raw)
  if (parsed.error !== undefined) return { error: parsed.error }
  return { action: 'update', patch: parsed.patch }
}

/** 工具与审批文案使用的完整设置快照（含只读的 httpApi）。 */
export function settingsView(config) {
  return {
    ...configSnapshot(config),
    httpApi: config?.httpApi !== false,
  }
}

/** 当前跨项目用户习惯摘要与正文；不暴露本机路径。 */
export function habitsView(config) {
  const enabled = config?.autoHabits === true
  try {
    const habits = readHabits(habitsRoot())
    return {
      enabled,
      exists: habits.exists,
      chars: habits.chars,
      limit: USER_HABITS_LIMIT,
      revision: habits.revision,
      content: habits.body,
    }
  } catch {
    return { enabled, exists: false, chars: 0, limit: USER_HABITS_LIMIT, revision: '', content: '' }
  }
}

function valueText(value, lang = 'zh') {
  if (typeof value === 'boolean') return value ? (lang === 'en' ? 'on' : '开') : (lang === 'en' ? 'off' : '关')
  return String(value)
}

/** 生成 “字段（key）旧值 → 新值” 的变更说明；用于审批卡片与保存结果。 */
export function describeSettingsChanges(patch, current, lang = 'zh') {
  const labels = lang === 'en' ? LABELS_EN : LABELS_ZH
  return Object.entries(patch).map(([key, next]) => {
    const from = current?.[key]
    if (lang === 'en') {
      return `${labels[key] ?? key} (${key}) ${valueText(from, 'en')} -> ${valueText(next, 'en')}`
    }
    return `${labels[key] ?? key}（${key}）${valueText(from)} → ${valueText(next)}`
  }).join(lang === 'en' ? '; ' : '；')
}

/**
 * 生成调用 meta_memory_settings 前的用户审批理由。
 * 参数无效时返回 null，不展示审批，让工具本身返回校验错误。
 */
export function settingsApprovalReason(config, args, lang = 'zh') {
  const parsed = parseSettingsArgs(args)
  if (parsed.error !== undefined) return null
  if (parsed.action === 'get') {
    return lang === 'en'
      ? 'Allow the agent to view the meta-memory settings and user habits?'
      : '允许智能体查看元记忆设置和用户习惯吗？'
  }
  const changes = describeSettingsChanges(parsed.patch, settingsView(config), lang)
  return lang === 'en'
    ? `Allow the agent to change the meta-memory settings? ${changes}.`
    : `允许智能体修改元记忆设置吗？将调整：${changes}。`
}

/** 调 DSH 设置服务保存 patch；错误统一成可读 code/message。 */
export async function updateSettings(ctx, patch) {
  const settings = service(ctx, 'settings')
  if (settings === undefined || typeof settings.update !== 'function') {
    return { ok: false, code: 'SETTINGS_UNAVAILABLE', message: '当前环境没有可用的 DSH 设置服务，无法保存插件配置。' }
  }
  try {
    await settings.update(SETTINGS_NS, patch)
    return { ok: true }
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure)
    return { ok: false, code: 'SETTINGS_UPDATE_FAILED', message: `设置没能保存：${redactLocalPaths(reason)}` }
  }
}

function settingsSummary(settings) {
  const mark = (value) => valueText(value)
  return [
    '元记忆设置（当前生效）：',
    `- enabled（插件总开关；只读，修改需在 DSH 插件设置中操作并重载）: ${mark(settings.enabled)}`,
    `- inject（记忆注入；可改）: ${mark(settings.inject)}`,
    `- tools（智能体工具；可改）: ${mark(settings.tools)}`,
    `- maxInjectChars（注入预算，200–4000；可改）: ${settings.maxInjectChars}`,
    `- autoHabits（自动累积用户习惯；可改）: ${mark(settings.autoHabits)}`,
    `- autoEvolve（自进化整理；可改）: ${mark(settings.autoEvolve)}`,
    `- httpApi（面板接口；只读，修改需在 DSH 插件设置中操作并重载）: ${mark(settings.httpApi)}`,
    '说明：浏览器的界面偏好（默认打开页、密度、动效、强调色等）保存在本地浏览器，不在此工具范围内。',
  ].join('\n')
}

function habitsSummary(habits) {
  const state = habits.enabled ? '自动累积已开启' : '自动累积未开启'
  const lines = [`用户习惯（${state}；${habits.exists ? `${habits.chars}/${habits.limit} 字符` : `暂无记录，0/${habits.limit} 字符`}）：`]
  if (habits.revision !== '') lines.push(`- revision: ${habits.revision}`)
  const content = String(habits.content ?? '').trim()
  lines.push(content === '' ? '（空）' : content)
  return lines.join('\n')
}

export function settingsReadMessage(settings, habits) {
  return `${settingsSummary(settings)}\n\n${habitsSummary(habits)}`
}

export function settingsUpdateMessage(applied, before, after, habits) {
  const changes = describeSettingsChanges(applied, before)
  const head = changes === '' ? '元记忆设置未变化。' : `已按用户批准保存元记忆设置：${changes}。`
  return `${head}\n\n${settingsReadMessage(after, habits)}`
}