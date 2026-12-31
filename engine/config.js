// 配置默认值唯一来源。cordis.patch.yml 与 README 里的键都从这里取。

export const DEFAULTS = Object.freeze({
  enabled: true,
  inject: true,
  maxInjectChars: 1000,
  tools: true,
  readOnlyTools: false,
  settingsTool: false,
  xiaoyuanTool: false,
  xiaoyuanOutfit: false,
  httpApi: true,
  autoHabits: false,
  autoEvolve: false,
  memoryLimitChars: 0,
  subagentMode: 'readonly',
  ragEnabled: true,
  embeddingMode: 'local',
  ollamaUrl: 'http://127.0.0.1:11434',
  embeddingBaseUrl: '',
  embeddingModel: '',
  embeddingApiKey: '',
  rerankMode: 'off',
  rerankBaseUrl: '',
  rerankModel: '',
  rerankApiKey: '',
  rerankTopN: 10,
})

// 仅官方 DashScope 域名才允许自动使用 DASHSCOPE_API_KEY；防止相似后缀域名窃取环境密钥。
export const DASHSCOPE_OFFICIAL_HOSTS = Object.freeze(['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'])

/** 严格校验 DashScope 官方地址：https、无内嵌凭据、无自定义端口、hostname 完全匹配。 */
export function isOfficialDashScopeUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (raw === '') return false
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:'
      && parsed.username === ''
      && parsed.password === ''
      && parsed.port === ''
      && DASHSCOPE_OFFICIAL_HOSTS.includes(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

const TYPES = {
  enabled: 'boolean', inject: 'boolean', maxInjectChars: 'number', tools: 'boolean',
  readOnlyTools: 'boolean', settingsTool: 'boolean', xiaoyuanTool: 'boolean', xiaoyuanOutfit: 'boolean',
  httpApi: 'boolean', autoHabits: 'boolean', autoEvolve: 'boolean', memoryLimitChars: 'number',
  subagentMode: 'enum',
  ragEnabled: 'boolean',
  embeddingMode: 'enum', ollamaUrl: 'string', embeddingBaseUrl: 'string', embeddingModel: 'string',
  embeddingApiKey: 'string', rerankMode: 'enum', rerankBaseUrl: 'string', rerankModel: 'string',
  rerankApiKey: 'string', rerankTopN: 'number',
}
const ENUMS = {
  subagentMode: ['readonly', 'off', 'inherit'],
  embeddingMode: ['local', 'openai', 'off', 'auto', 'ollama'],
  rerankMode: ['off', 'openai', 'dashscope'],
}
const EMBEDDING_MODES = ['local', 'auto', 'ollama', 'openai', 'off']

/** 旧版 auto / ollama 统一归入「本机部署」，保持旧配置可读。 */
export function normalizeEmbeddingMode(value) {
  if (value === 'off' || value === 'openai') return value
  return EMBEDDING_MODES.includes(value) ? 'local' : DEFAULTS.embeddingMode
}
const STRING_LIMITS = {
  ollamaUrl: 500, embeddingBaseUrl: 500, embeddingModel: 160, embeddingApiKey: 500,
  rerankBaseUrl: 500, rerankModel: 160, rerankApiKey: 500,
}

const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

function unwrap(value) {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function' && VOLATILE_WRITE in value) {
    try { return value.get() } catch { return undefined }
  }
  return value
}

function normalizeValue(key, value, warn) {
  if (!(key in DEFAULTS) || value === undefined) return undefined
  const ok = TYPES[key] === 'enum'
    ? typeof value === 'string' && (ENUMS[key] ?? []).includes(value)
    : TYPES[key] === 'number'
      ? typeof value === 'number' && Number.isFinite(value) && value >= 0
      : typeof value === TYPES[key]
  if (!ok) {
    if (typeof warn === 'function') warn(`配置项 ${key} 的值不合法，使用默认值`)
    return undefined
  }
  if (key === 'maxInjectChars') return Math.max(200, Math.min(4000, Math.round(value)))
  if (key === 'embeddingMode') return normalizeEmbeddingMode(value)
  if (key === 'memoryLimitChars') return Math.max(0, Math.min(100000, Math.round(value)))
  if (key === 'rerankTopN') return Math.max(3, Math.min(20, Math.round(value)))
  if (TYPES[key] === 'string') return value.trim().slice(0, STRING_LIMITS[key] ?? 300)
  return value
}

/** 当前配置里子智能体策略，缺省只读。 */
export function normalizeSubagentMode(value) {
  return value === 'off' || value === 'inherit' || value === 'readonly' ? value : DEFAULTS.subagentMode
}

/**
 * 解析配置：DEFAULTS ← raw，逐键校验；非法值回退默认并告警。
 * @param {Record<string, unknown>} [raw]
 * @param {{ warn?: (message: string) => void }} [options]
 */
export function resolveConfig(raw, options = {}) {
  const warn = options.warn ?? (() => {})
  const config = { ...DEFAULTS }
  for (const [key, rawValue] of Object.entries(raw ?? {})) {
    const value = unwrap(rawValue)
    const normalized = normalizeValue(key, value, warn)
    if (normalized !== undefined) config[key] = normalized
  }
  // 旧配置没有独立的检索增强总开关：两项都关闭视为曾关闭增强检索。
  if (unwrap(raw?.ragEnabled) === undefined && config.embeddingMode === 'off' && config.rerankMode === 'off') config.ragEnabled = false
  return config
}

/** 解析可实时读取 volatile 配置引用的配置对象；普通配置对象保持完全兼容。 */
export function resolveLiveConfig(raw, options = {}) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const initial = resolveConfig(source, options)
  const refs = {}
  for (const key of Object.keys(DEFAULTS)) {
    const value = source[key]
    if (value !== null && typeof value === 'object' && typeof value.get === 'function' && VOLATILE_WRITE in value) refs[key] = value
  }
  if (Object.keys(refs).length === 0) return initial
  return new Proxy(initial, {
    get(target, key, receiver) {
      if (typeof key === 'string' && Object.hasOwn(refs, key)) {
        const normalized = normalizeValue(key, unwrap(refs[key]), null)
        return normalized === undefined ? DEFAULTS[key] : normalized
      }
      return Reflect.get(target, key, receiver)
    },
  })
}

/** 给设置面板/接口返回当前生效的插件配置。 */
function envKeyPresent(...names) {
  return names.some((name) => typeof process !== 'undefined' && typeof process.env?.[name] === 'string' && process.env[name].trim() !== '')
}

export function configSnapshot(config) {
  const embeddingBase = typeof config.embeddingBaseUrl === 'string' ? config.embeddingBaseUrl : ''
  const rerankBase = typeof config.rerankBaseUrl === 'string' ? config.rerankBaseUrl : ''
  const embeddingKeySet = (typeof config.embeddingApiKey === 'string' && config.embeddingApiKey !== '')
    || envKeyPresent('META_MEMORY_EMBED_KEY')
    || (isOfficialDashScopeUrl(embeddingBase) && envKeyPresent('DASHSCOPE_API_KEY'))
  const rerankOfficialBase = config.rerankMode === 'dashscope' ? (rerankBase === '' || isOfficialDashScopeUrl(rerankBase)) : false
  const rerankKeySet = (typeof config.rerankApiKey === 'string' && config.rerankApiKey !== '')
    || envKeyPresent('META_MEMORY_RERANK_KEY')
    || ((rerankOfficialBase || isOfficialDashScopeUrl(rerankBase)) && envKeyPresent('DASHSCOPE_API_KEY'))
  return {
    enabled: config.enabled !== false,
    inject: config.inject === true,
    maxInjectChars: config.maxInjectChars,
    tools: config.tools === true,
    readOnlyTools: config.readOnlyTools === true,
    settingsTool: config.settingsTool === true,
    xiaoyuanTool: config.xiaoyuanTool === true,
    xiaoyuanOutfit: config.xiaoyuanOutfit === true,
    autoHabits: config.autoHabits === true,
    autoEvolve: config.autoEvolve === true,
    memoryLimitChars: Number.isFinite(config.memoryLimitChars) ? config.memoryLimitChars : 0,
    subagentMode: normalizeSubagentMode(config.subagentMode),
    ragEnabled: config.ragEnabled === undefined
      ? !(config.embeddingMode === 'off' && config.rerankMode === 'off')
      : config.ragEnabled === true,
    embeddingMode: normalizeEmbeddingMode(config.embeddingMode),
    ollamaUrl: typeof config.ollamaUrl === 'string' && config.ollamaUrl !== '' ? config.ollamaUrl : DEFAULTS.ollamaUrl,
    embeddingBaseUrl: typeof config.embeddingBaseUrl === 'string' ? config.embeddingBaseUrl : '',
    embeddingModel: typeof config.embeddingModel === 'string' ? config.embeddingModel : '',
    embeddingApiKeySet: embeddingKeySet,
    rerankMode: ['off', 'openai', 'dashscope'].includes(config.rerankMode) ? config.rerankMode : 'off',
    rerankBaseUrl: typeof config.rerankBaseUrl === 'string' ? config.rerankBaseUrl : '',
    rerankModel: typeof config.rerankModel === 'string' ? config.rerankModel : '',
    rerankApiKeySet: rerankKeySet,
    rerankTopN: Number.isFinite(config.rerankTopN) ? Math.max(3, Math.min(20, Math.round(config.rerankTopN))) : 10,
  }
}