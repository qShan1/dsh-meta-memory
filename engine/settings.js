// 元记忆设置的共享逻辑：面板 HTTP 接口与智能体设置工具共用校验、写入和文案。
// 只有 volatile 字段可在线修改；enabled / httpApi 只能在 DSH 插件设置中修改并重载。

import { configSnapshot } from './config.js'
import { service } from './host.js'
import { habitsRoot, readHabits, USER_HABITS_LIMIT } from './habits.js'
import { redactLocalPaths } from './store.js'

export const SETTINGS_NS = 'dsh-meta-memory'

export const EDITABLE_KEYS = Object.freeze([
  'inject', 'tools', 'maxInjectChars', 'autoHabits', 'autoEvolve', 'memoryLimitChars', 'subagentMode',
  'embeddingMode', 'ollamaUrl', 'embeddingBaseUrl', 'embeddingModel', 'embeddingApiKey',
  'rerankMode', 'rerankBaseUrl', 'rerankModel', 'rerankApiKey', 'rerankTopN',
])

const EDITABLE = {
  inject: 'boolean',
  tools: 'boolean',
  maxInjectChars: 'budget',
  autoHabits: 'boolean',
  autoEvolve: 'boolean',
  memoryLimitChars: 'limit',
  subagentMode: 'subagent',
  embeddingMode: 'embedMode',
  ollamaUrl: 'shortText',
  embeddingBaseUrl: 'url',
  embeddingModel: 'shortText',
  embeddingApiKey: 'secret',
  rerankMode: 'rerankMode',
  rerankBaseUrl: 'url',
  rerankModel: 'shortText',
  rerankApiKey: 'secret',
  rerankTopN: 'rerankTopN',
}
const SUBAGENT_MODES = ['readonly', 'off', 'inherit']
const EMBEDDING_MODES = ['local', 'openai', 'off', 'auto', 'ollama']
const RERANK_MODES = ['off', 'openai', 'dashscope']

const LABELS_ZH = {
  enabled: '插件总开关',
  inject: '记忆注入',
  tools: '智能体工具',
  maxInjectChars: '注入预算',
  autoHabits: '自动累积用户习惯',
  autoEvolve: '会话中自动更新记忆（写入净化 + 债务维护）',
  memoryLimitChars: '记忆维护上限',
  subagentMode: '子智能体记忆策略',
  httpApi: '面板接口',
  embeddingMode: '语义召回来源',
  ollamaUrl: '本机服务地址',
  embeddingBaseUrl: 'Embedding 接口地址',
  embeddingModel: 'Embedding 模型',
  embeddingApiKey: 'Embedding API Key',
  rerankMode: '重排模式',
  rerankBaseUrl: '重排接口地址',
  rerankModel: '重排模型',
  rerankApiKey: '重排 API Key',
  rerankTopN: '重排候选数',
}

const LABELS_EN = {
  enabled: 'plugin master switch',
  inject: 'memory injection',
  tools: 'agent tools',
  maxInjectChars: 'injection budget',
  autoHabits: 'auto-accumulate user habits',
  autoEvolve: 'in-session memory update hints (write hygiene + debt-triggered maintenance)',
  memoryLimitChars: 'memory maintenance limit',
  subagentMode: 'subagent memory policy',
  httpApi: 'panel API',
  embeddingMode: 'semantic recall source',
  ollamaUrl: 'local service URL',
  embeddingBaseUrl: 'embedding endpoint',
  embeddingModel: 'embedding model',
  embeddingApiKey: 'embedding API key',
  rerankMode: 'rerank mode',
  rerankBaseUrl: 'rerank endpoint',
  rerankModel: 'rerank model',
  rerankApiKey: 'rerank API key',
  rerankTopN: 'rerank candidates',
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
    } else if (kind === 'budget') {
      if (typeof value !== 'number' || !Number.isFinite(value)) return { error: 'maxInjectChars 必须是 200–4000 的数字。' }
      const rounded = Math.round(value)
      if (rounded < 200 || rounded > 4000) return { error: 'maxInjectChars 必须在 200–4000 之间。' }
      patch[key] = rounded
    } else if (kind === 'limit') {
      if (typeof value !== 'number' || !Number.isFinite(value)) return { error: 'memoryLimitChars 必须是 0–100000 的整数（0 表示不限制）。' }
      const rounded = Math.round(value)
      if (rounded < 0 || rounded > 100000) return { error: 'memoryLimitChars 必须在 0–100000 之间（0 表示不限制）。' }
      patch[key] = rounded
    } else if (kind === 'subagent') {
      if (!SUBAGENT_MODES.includes(value)) return { error: 'subagentMode 只能是 readonly / off / inherit。' }
      patch[key] = value
    } else if (kind === 'embedMode') {
      if (!EMBEDDING_MODES.includes(value)) return { error: 'embeddingMode 只能是 local / openai / off。' }
      patch[key] = value === 'auto' || value === 'ollama' ? 'local' : value
    } else if (kind === 'rerankMode') {
      if (!RERANK_MODES.includes(value)) return { error: 'rerankMode 只能是 off / openai / dashscope。' }
      patch[key] = value
    } else if (kind === 'rerankTopN') {
      if (typeof value !== 'number' || !Number.isFinite(value)) return { error: 'rerankTopN 必须是 3–20 的整数。' }
      const rounded = Math.round(value)
      if (rounded < 3 || rounded > 20) return { error: 'rerankTopN 必须在 3–20 之间。' }
      patch[key] = rounded
    } else if (kind === 'shortText' || kind === 'url' || kind === 'secret') {
      if (typeof value !== 'string') return { error: `${key} 必须是字符串。` }
      const clean = value.trim()
      const max = kind === 'url' ? 500 : (kind === 'secret' ? 500 : 160)
      if (clean.length > max) return { error: `${key} 不能超过 ${max} 个字符。` }
      if (kind === 'url' && clean !== '' && !/^https?:\/\//i.test(clean)) return { error: `${key} 必须以 http:// 或 https:// 开头。` }
      patch[key] = clean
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
    if (/ApiKey$/i.test(key)) {
      const wasSet = current?.[`${key}Set`] === true || (typeof from === 'string' && from !== '')
      const fromText = wasSet ? (lang === 'en' ? 'set' : '已设置') : (lang === 'en' ? 'unset' : '未设置')
      const nextText = typeof next === 'string' && next !== '' ? (lang === 'en' ? 'set' : '已设置') : (lang === 'en' ? 'unset' : '未设置')
      return lang === 'en'
        ? `${labels[key] ?? key} (${key}) ${fromText} -> ${nextText}`
        : `${labels[key] ?? key}（${key}）${fromText} → ${nextText}`
    }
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

export const SETTINGS_CONSENT_ALLOW = '允许一次'
export const SETTINGS_CONSENT_DENY = '拒绝'
const SETTINGS_CONSENT_ID = 'meta_memory_settings_consent'

/**
 * 通过 DSH userQuestions 向用户发起一次显式确认。
 * 必须等用户在卡片上选择“允许一次”才返回 allowed；拒绝、取消、超时、无确认界面
 * 或子智能体调用都失败闭合，且发生在读取设置或写入设置之前。
 */
export async function requestSettingsConsent(ctx, exec, args, config) {
  const parsed = parseSettingsArgs(args)
  if (parsed.error !== undefined) return { allowed: false, code: 'INVALID_ARGUMENT', message: parsed.error }
  const reasonZh = settingsApprovalReason(config ?? {}, args, 'zh') ?? '允许智能体执行元记忆设置操作吗？'
  const reasonEn = settingsApprovalReason(config ?? {}, args, 'en') ?? reasonZh
  const questions = service(ctx, 'userQuestions')
  if (questions === undefined || typeof questions.ask !== 'function') {
    return { allowed: false, code: 'CONSENT_UNAVAILABLE', message: '当前环境无法发起用户确认（缺少用户提问服务），未读取或修改设置。' }
  }
  if (exec === null || exec === undefined || exec.agent === undefined || exec.agent === null) {
    return { allowed: false, code: 'CONSENT_UNAVAILABLE', message: '当前调用没有关联会话，无法向用户申请确认，未读取或修改设置。' }
  }
  const detailZh = '本次确认只对当前调用生效，不会记住授权；拒绝后不会读取或修改任何元记忆设置。'
  const detailEn = 'This confirmation applies only to this call and is not remembered; declining leaves meta-memory settings untouched.'
  let result
  try {
    result = await questions.ask({
      agent: exec.agent,
      ...(exec.signal === undefined ? {} : { signal: exec.signal }),
      questions: [{
        id: SETTINGS_CONSENT_ID,
        header: '元记忆设置',
        question: reasonZh,
        detail: detailZh,
        options: [
          { label: SETTINGS_CONSENT_ALLOW, description: '仅本次调用允许智能体执行该操作。' },
          { label: SETTINGS_CONSENT_DENY, description: '不读取、不修改任何设置。' },
        ],
        intent: {
          kind: 'approval',
          approve: SETTINGS_CONSENT_ALLOW,
          reject: SETTINGS_CONSENT_DENY,
          display: {
            question: { zh: reasonZh, en: reasonEn },
            detail: { zh: detailZh, en: detailEn },
            approve: { zh: SETTINGS_CONSENT_ALLOW, en: 'Allow once' },
          },
        },
      }],
    })
  } catch (error) {
    const code = typeof error?.code === 'string' ? error.code : ''
    if (code === 'DELEGATED_CALLER') {
      return { allowed: false, code: 'CONSENT_DELEGATED', message: '子智能体不能调整元记忆设置，请由主会话向用户确认。' }
    }
    if (code === 'ASK_ABORTED' || code === 'ASK_TIMED_OUT' || code === 'ASK_CANCELLED') {
      return { allowed: false, code: 'CONSENT_CANCELLED', message: '用户确认已取消或超时，未读取或修改设置。' }
    }
    if (code === 'NO_PROVIDER' || code === 'PROVIDER_ERROR') {
      return { allowed: false, code: 'CONSENT_UNAVAILABLE', message: '当前环境没有可用的用户确认界面，未读取或修改设置。' }
    }
    const reason = error instanceof Error && error.message !== '' ? `（${redactLocalPaths(error.message)}）` : ''
    return { allowed: false, code: 'CONSENT_UNAVAILABLE', message: `未能获得用户确认${reason}，未读取或修改设置。` }
  }
  const answer = Array.isArray(result?.answers) ? result.answers.find((item) => item?.id === SETTINGS_CONSENT_ID) : undefined
  const selected = Array.isArray(answer?.selected) ? answer.selected : []
  const custom = typeof answer?.custom === 'string' ? answer.custom.trim() : ''
  const allowed = selected.length === 1 && selected[0] === SETTINGS_CONSENT_ALLOW && custom === ''
  if (!allowed) return { allowed: false, code: 'USER_CONSENT_DENIED', message: '用户未同意本次操作，未读取或修改元记忆设置。' }
  return { allowed: true }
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
    `- autoEvolve（会话中自动更新记忆：写入时就地净化，仅在记忆债务累积时触发全局维护；非后台任务；可改）: ${mark(settings.autoEvolve)}`,
    `- memoryLimitChars（记忆维护上限，超过即记为记忆债务；0=不限制，默认 0；可改）: ${settings.memoryLimitChars === 0 ? '0（不限制）' : settings.memoryLimitChars}`,
    `- subagentMode（子智能体记忆策略 readonly/off/inherit，默认 readonly；可改）: ${settings.subagentMode}`,
    `- httpApi（面板接口；只读，修改需在 DSH 插件设置中操作并重载）: ${mark(settings.httpApi)}`,
    '说明：项目级的记忆场景、记忆语言、记忆写法（极简/简/穴居人/标准/详细）、补充说明、写入时机与新鲜度/维护选项保存在项目内的 .projectmemory/settings.json；场景决定通常关注什么重点，写法决定记忆正文的详略与压缩方式，两者独立组合，只影响后续写入的提示，不限制思考、回答或工具使用，也不自动改写已有记忆。通常优先记录事实/决策/偏好/约束/任务等长期有用信息，可按需要补充其他长期信息，不写代码、文档、规则、过程汇报或一次性内容；写入时可用类型与适用条件标注，读取时先判断是否适用。自动更新是会话中的写入与维护提示，不是后台任务；维护元数据保存在 .projectmemory/maintenance.json，不是记忆事实源。项目级用户习惯保存在 .projectmemory/habits/USER_HABITS.md，与全局用户习惯分开。元记忆界面语言只保存在插件本地；浏览器的界面偏好按项目保存在本地浏览器，不在此工具范围内。',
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