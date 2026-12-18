// dsh-meta-memory — DSH 宿主插件入口（Cordis）。
//
// 多文件项目记忆：注入一段极短的接手提示、七个模型工具（设置工具每次调用先向用户确认）、面板接口。
// 没有数据目录、没有后台任务、没有磁盘索引缓存。

export const name = 'dsh-meta-memory'

// Cordis 只有在 inject 声明的服务就绪后才会调用 apply，且只有注入后的 ctx 才能取到这些服务。
// 缺这三个会导致 webServer 不可用、面板路由不注册（宿主表现为 404）。
export const inject = ['webServer', 'tools', 'systemPrompt', 'workingDirectory', 'agents']

import { DEFAULTS, resolveConfig, resolveLiveConfig } from './engine/config.js'
import { Config } from './engine/config-schema.js'
import { makeLog } from './engine/host.js'
import * as promptInject from './plugins/inject.js'
import * as tools from './plugins/tools.js'
import * as http from './plugins/http.js'

export { Config }
export { DEFAULTS, resolveConfig }

/**
 * @param {any} ctx - Cordis 上下文
 * @param {object} [rawConfig]
 * @returns {() => void}
 */
export function apply(ctx, rawConfig) {
  const log = makeLog(ctx?.logger)
  const config = resolveLiveConfig(rawConfig, { warn: (message) => log.warn(message) })
  if (!config.enabled) {
    log.info('dsh-meta-memory 已停用（config.enabled = false）')
    return () => {}
  }

  const context = { ctx, config, log }
  /** @type {Array<() => void>} */
  const disposers = []
  for (const [label, plugin] of [['inject', promptInject], ['tools', tools], ['http', http]]) {
    try {
      const result = plugin.apply(context)
      if (Array.isArray(result)) disposers.push(...result.filter((fn) => typeof fn === 'function'))
    } catch (error) {
      log.warn(`${label} 注册失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  log.info(`dsh-meta-memory 已启用：${disposers.length} 项注册`)

  return () => {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* 卸载容错 */ }
    }
    disposers.length = 0
  }
}