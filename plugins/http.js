// 面板 HTTP 适配层：注册路由、鉴权、method 校验、错误兜底与 JSON 封包。
// 具体路由处理与数据组装在 plugins/http-routes.js。

import { service, bindEffect } from '../engine/host.js'
import { redactLocalPaths } from '../engine/store.js'
import { ROUTES, createRoutes } from './http-routes.js'

export { ROUTES }

export const API_PREFIX = '/dsh-meta-memory/api'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

function send(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { ...JSON_HEADERS, ...extraHeaders })
  res.end(JSON.stringify(payload))
}

function fail(res, status, code, message, extraHeaders = {}) {
  return send(res, status, { ok: false, code, message }, extraHeaders)
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function hostOf(value) {
  try { return new URL(String(value)).host.toLowerCase() } catch { return '' }
}

function isLoopbackHost(host) {
  const name = String(host ?? '').toLowerCase().replace(/^\[|\](?::\d+)?$/g, '').replace(/:\d+$/, '')
  return name === 'localhost' || name === '127.0.0.1' || name === '::1'
}

function requestAllowed(req, config) {
  const headers = req?.headers ?? {}
  const host = String(headers.host ?? '').trim().toLowerCase()
  if (host !== '' && !isLoopbackHost(host) && config?.allowRemoteHttp !== true) return 'REMOTE_ORIGIN'
  const fetchSite = String(headers['sec-fetch-site'] ?? '').toLowerCase()
  if (fetchSite === 'cross-site') return 'CROSS_SITE'
  const origin = typeof headers.origin === 'string' ? headers.origin : ''
  if (origin !== '' && origin !== 'null') {
    if (host === '' || hostOf(origin) !== host) return 'ORIGIN_MISMATCH'
  }
  if (origin === 'null') return 'ORIGIN_MISMATCH'
  const referer = typeof headers.referer === 'string' ? headers.referer : ''
  if (origin === '' && referer !== '' && host !== '' && hostOf(referer) !== host) return 'ORIGIN_MISMATCH'
  if (UNSAFE_METHODS.has(String(req?.method ?? '').toUpperCase()) && origin === '' && referer === '' && fetchSite === '') {
    // 浏览器跨站表单一定带 Origin/Referer/Sec-Fetch-Site；三者全缺只可能是非浏览器本地客户端。
    return ''
  }
  return ''
}

export function apply({ ctx, config, log }) {
  const server = service(ctx, 'webServer')
  if (server === undefined || typeof server.register !== 'function') {
    log.warn('webServer 服务不可用，跳过面板接口')
    return []
  }
  if (!config.httpApi) {
    log.info('面板接口已关闭')
    return []
  }
  const disposers = []
  const routes = createRoutes(ctx, config)

  function makeHandler(path, route) {
    return async (req, res, peer) => {
      try {
        if (config.enabled === false || config.httpApi === false) {
          fail(res, 403, 'DISABLED', '元记忆已停用。')
          return
        }
        if (peer?.principal?.kind !== 'owner') {
          fail(res, 403, 'FORBIDDEN', '只允许当前用户访问。')
          return
        }
        if (!route.methods.includes(req.method)) {
          fail(res, 405, 'METHOD_NOT_ALLOWED', `这个接口只接受 ${route.methods.join(' 或 ')}。`, { allow: route.methods.join(', ') })
          return
        }
        const originBlock = requestAllowed(req, config)
        if (originBlock !== '') {
          fail(res, 403, originBlock, originBlock === 'REMOTE_ORIGIN' ? '面板接口只允许本机回环访问。' : '拒绝跨站请求。')
          return
        }
        const url = new URL(req.url ?? '/', 'http://dsh-meta-memory.invalid')
        const result = await route.run({ req, res, query: url.searchParams })
        if (result === null) return
        const [status, payload] = result
        return send(res, status, payload)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.warn(`面板接口 ${path} 出错：${message}`)
        try { fail(res, 500, 'INTERNAL', `这个操作没能完成：${redactLocalPaths(message)}`) } catch { /* 响应已发出 */ }
      }
    }
  }

  for (const path of ROUTES) {
    disposers.push(bindEffect(ctx, () => server.register({
      kind: 'exact',
      path: `${API_PREFIX}${path}`,
      auth: 'required',
      handler: makeHandler(path, routes[path]),
    }), `dsh-meta-memory: route ${path}`))
  }
  return disposers
}
