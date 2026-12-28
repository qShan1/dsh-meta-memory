// 主观遗忘曲线：按条目类型给不同半衰期，估算当前记忆剩余强度。
// 只用于面板新鲜度提示，不改变检索与注入，也不自动删除条目。
const DAY_MS = 86_400_000

export const HALF_LIFE_DAYS = Object.freeze({
  constraint: 120,
  decision: 90,
  fact: 75,
  preference: 60,
  task: 14,
  '': 60,
})

export function halfLifeDays(kind) {
  const key = typeof kind === 'string' ? kind : ''
  return HALF_LIFE_DAYS[key] ?? HALF_LIFE_DAYS['']
}

/** 返回 0–100 的剩余记忆百分比；没有更新时间时按 100 处理。 */
export function retentionPercent(updatedAt, kind, now = Date.now()) {
  const at = Number(updatedAt)
  if (!Number.isFinite(at) || at <= 0) return 100
  const days = Math.max(0, (now - at) / DAY_MS)
  const half = halfLifeDays(kind)
  const value = Math.round(100 * 0.5 ** (days / half))
  return Math.max(0, Math.min(100, value))
}

/** 给前端画曲线用的采样点（保留两位小数）。 */
export function retentionCurve(kind, days = 90, now = Date.now()) {
  const half = halfLifeDays(kind)
  const points = []
  for (let d = 0; d <= days; d += Math.max(1, Math.round(days / 30))) {
    points.push({ day: d, percent: retentionPercent(now - d * DAY_MS, kind, now) })
  }
  return points
}