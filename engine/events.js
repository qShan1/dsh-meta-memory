// 进程内写入事件：给面板右上角的状态圆点提供「写入中 / 成功 / 失败」实时状态。
// 只在项目记忆写入口触发；不落盘、不轮询，供本地 HTTP SSE 接口订阅。

const listeners = new Set()

export function subscribeMemoryEvents(listener) {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function emitMemoryEvent(event) {
  if (event === null || typeof event !== 'object') return
  const payload = { ...event, at: Date.now() }
  for (const listener of [...listeners]) {
    try { listener(payload) } catch { /* 单个订阅者失败不影响写入 */ }
  }
}