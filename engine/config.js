// 配置默认值唯一来源。cordis.patch.yml 与 README 里的键都从这里取。

export const DEFAULTS = Object.freeze({
  enabled: true,
  inject: true,
  maxInjectChars: 600,
  tools: true,
  httpApi: true,
  autoHabits: false,
  autoEvolve: false,
  memoryLimitChars: 0,
  subagentMode: 'readonly',
})

const TYPES = {
  enabled: 'boolean', inject: 'boolean', maxInjectChars: 'number', tools: 'boolean',
  httpApi: 'boolean', autoHabits: 'boolean', autoEvolve: 'boolean', memoryLimitChars: 'number',
  subagentMode: 'enum',
}
const ENUMS = { subagentMode: ['readonly', 'off', 'inherit'] }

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
  if (key === 'memoryLimitChars') return Math.max(0, Math.min(100000, Math.round(value)))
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
export function configSnapshot(config) {
  return {
    enabled: config.enabled !== false,
    inject: config.inject === true,
    maxInjectChars: config.maxInjectChars,
    tools: config.tools === true,
    autoHabits: config.autoHabits === true,
    autoEvolve: config.autoEvolve === true,
    memoryLimitChars: Number.isFinite(config.memoryLimitChars) ? config.memoryLimitChars : 0,
    subagentMode: normalizeSubagentMode(config.subagentMode),
  }
}