// 配置默认值唯一来源。cordis.patch.yml 与 README 里的键都从这里取。

export const DEFAULTS = Object.freeze({
  enabled: true,
  inject: true,
  maxInjectChars: 600,
  tools: true,
  httpApi: true,
})

const TYPES = { enabled: 'boolean', inject: 'boolean', maxInjectChars: 'number', tools: 'boolean', httpApi: 'boolean' }

/**
 * 解析配置：DEFAULTS ← raw，逐键校验；非法值回退默认并告警。
 * @param {Record<string, unknown>} [raw]
 * @param {{ warn?: (message: string) => void }} [options]
 */
export function resolveConfig(raw, options = {}) {
  const warn = options.warn ?? (() => {})
  const config = { ...DEFAULTS }
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (!(key in DEFAULTS) || value === undefined) continue
    const ok = TYPES[key] === 'number'
      ? typeof value === 'number' && Number.isFinite(value) && value >= 0
      : typeof value === TYPES[key]
    if (!ok) {
      warn(`配置项 ${key} 的值不合法，使用默认值`)
      continue
    }
    config[key] = value
  }
  config.maxInjectChars = Math.max(200, Math.min(4000, Math.round(config.maxInjectChars)))
  return config
}