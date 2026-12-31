// 主观遗忘曲线：按条目类型给不同半衰期，估算当前记忆剩余强度。
// 只用于面板新鲜度提示，不改变检索与注入，也不自动删除条目。
// 可选反馈数据（采用/未采用）：采用后强化并重新起算，未采用只有基础衰减。
const DAY_MS = 86_400_000

export const HALF_LIFE_DAYS = Object.freeze({
  constraint: 120,
  decision: 90,
  fact: 75,
  preference: 60,
  task: 14,
  '': 60,
})

// 每次采用对半衰期的强化系数：第 n 次采用后半衰期 ×(1 + 0.25*(n-1))，封顶 2 倍。
const REINFORCE_BOOST = 0.25
const REINFORCE_CAP = 2

export function halfLifeDays(kind) {
  const key = typeof kind === 'string' ? kind : ''
  return HALF_LIFE_DAYS[key] ?? HALF_LIFE_DAYS['']
}

/** 结合采用次数计算强化后的半衰期天数；没有采用反馈时回退基础半衰期。 */
export function feedbackHalfLifeDays(kind, feedback) {
  const base = halfLifeDays(kind)
  const adoptedCount = Number.isFinite(Number(feedback?.adoptedCount)) ? Math.max(0, Math.floor(Number(feedback.adoptedCount))) : 0
  if (adoptedCount <= 1) return base
  const boost = Math.min(REINFORCE_CAP, 1 + REINFORCE_BOOST * (adoptedCount - 1))
  return base * boost
}

/**
 * 带反馈的剩余强度：
 * - 有采用记录（adoptedAt 有效）：衰减时钟从最后采用时间重新起算，并按采用次数强化半衰期；
 * - 只有未采用记录或没有反馈：按原始更新时间做基础衰减，不强化、不重置起算时间。
 * @param {number} updatedAt 条目原始更新时间戳
 * @param {string} kind 条目类型
 * @param {object|null} feedback 反馈记录（adoptedAt/rejectedAt/adoptedCount 等），可为空
 * @param {number} [now] 当前时间戳，默认 Date.now()
 * @returns {number} 0–100 的剩余记忆百分比
 */
export function retentionWithFeedback(updatedAt, kind, feedback, now = Date.now()) {
  const adoptedAt = Number(feedback?.adoptedAt)
  const reinforced = Number.isFinite(adoptedAt) && adoptedAt > 0
  const at = reinforced ? adoptedAt : Number(updatedAt)
  if (!Number.isFinite(at) || at <= 0) return 100
  const half = reinforced ? feedbackHalfLifeDays(kind, feedback) : halfLifeDays(kind)
  const days = Math.max(0, (now - at) / DAY_MS)
  const value = Math.round(100 * 0.5 ** (days / half))
  return Math.max(0, Math.min(100, value))
}

/** 返回 0–100 的剩余记忆百分比；没有更新时间时按 100 处理。第四参数 feedback 可选，不传时行为与旧版一致。 */
export function retentionPercent(updatedAt, kind, now = Date.now(), feedback = null) {
  if (feedback) return retentionWithFeedback(updatedAt, kind, feedback, now)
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
