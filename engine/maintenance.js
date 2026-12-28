// 记忆维护节奏：写入时就地净化 + 仅由“记忆债务”触发的全局维护提示。
// 这里的状态文件 `.projectmemory/maintenance.json` 是维护元数据，不是记忆事实源，不参与检索、注入或导出。

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHARD_DIR } from './format.js'
import { atomicWrite } from './fsutil.js'

export const MAINTENANCE_FILE = 'maintenance.json'
export const MAINTENANCE_VERSION = 1
export const MAINTENANCE_COOLDOWN_MS = 24 * 60 * 60 * 1000
export const MAINTENANCE_DEBT_THRESHOLD = 4
export const MAINTENANCE_SEVERE_DEBT = 6
export const MAINTENANCE_DIRTY_WRITES = 3
export const MAINTENANCE_DIRTY_CHARS = 600

export const WRITE_HYGIENE_INSTRUCTION = '写入净化：仅合并重复事实，区分适用条件，纠正后不并列旧说法。'
export const WRITE_HYGIENE_INSTRUCTION_EN = 'On edits, merge exact duplicates. Preserve distinct scopes and remove superseded claims.'

const ISSUE_RULES = Object.freeze({
  duplicate_titles: { weight: 3, zh: '重复标题', en: 'duplicate titles' },
  duplicate_content: { weight: 2, zh: '重复内容', en: 'duplicate content' },
  conflicting_values: { weight: 2, zh: '数值可能冲突', en: 'possible conflicting values' },
  report_like: { weight: 3, zh: '汇报或流水账式内容', en: 'report/log-like content' },
  long_memory: { weight: 3, zh: '整体偏长', en: 'overall memory too long' },
  long_sections: { weight: 2, zh: '条目偏长', en: 'entries too long' },
  handoff_too_long: { weight: 2, zh: '接手区偏长', en: 'handoff too long' },
  no_handoff: { weight: 1, zh: '缺少接手区', en: 'missing handoff' },
  sensitive: { weight: 2, zh: '疑似敏感信息', en: 'possible sensitive data' },
})

const DAY_MS = 24 * 60 * 60 * 1000

export function maintenancePath(root) {
  const value = typeof root === 'string' ? root.trim() : ''
  if (value === '') return ''
  return join(value, SHARD_DIR, MAINTENANCE_FILE)
}

export function defaultMaintenanceState() {
  return {
    version: MAINTENANCE_VERSION,
    dirtyWrites: 0,
    dirtyChars: 0,
    lastWriteAt: 0,
    lastOfferedAt: 0,
    lastOfferedSession: '',
    debtScore: 0,
    lastDebtScore: 0,
  }
}

function nonNegativeInt(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

function cleanSession(value) {
  return typeof value === 'string' ? value.trim().slice(0, 200) : ''
}

function parseMaintenanceState(text) {
  try {
    const raw = JSON.parse(text)
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
    return {
      version: MAINTENANCE_VERSION,
      dirtyWrites: nonNegativeInt(raw.dirtyWrites),
      dirtyChars: nonNegativeInt(raw.dirtyChars),
      lastWriteAt: nonNegativeInt(raw.lastWriteAt),
      lastOfferedAt: nonNegativeInt(raw.lastOfferedAt),
      lastOfferedSession: cleanSession(raw.lastOfferedSession),
      debtScore: nonNegativeInt(raw.debtScore ?? raw.lastDebtScore),
      lastDebtScore: nonNegativeInt(raw.lastDebtScore ?? raw.debtScore),
    }
  } catch {
    return null
  }
}

export function readMaintenanceState(root) {
  const fallback = defaultMaintenanceState()
  const path = maintenancePath(root)
  if (path === '') return fallback
  try {
    const parsed = parseMaintenanceState(readFileSync(path, 'utf8'))
    if (parsed !== null) return parsed
  } catch { /* 主文件不可读或被截断时尝试 .bak */ }
  try {
    const backup = parseMaintenanceState(readFileSync(`${path}.bak`, 'utf8'))
    if (backup !== null) return backup
  } catch { /* 没有可用备份时回到默认值 */ }
  return fallback
}

function writeMaintenanceState(root, state) {
  const path = maintenancePath(root)
  if (path === '') return false
  try {
    try {
      if (parseMaintenanceState(readFileSync(path, 'utf8')) !== null) copyFileSync(path, `${path}.bak`)
    } catch { /* 首次写入或旧文件损坏时无需备份 */ }
    atomicWrite(path, `${JSON.stringify({ ...state, version: MAINTENANCE_VERSION }, null, 2)}\n`)
    return true
  } catch {
    return false
  }
}

/** 记忆写入成功后累计“新增脏”，只有攒够新增脏或债务严重时才会在后续会话提示全局维护。 */
export function recordMaintenanceWrite(root, { chars = 0, at = Date.now() } = {}) {
  if (typeof root !== 'string' || root.trim() === '') return defaultMaintenanceState()
  const state = readMaintenanceState(root)
  const safeChars = Number.isFinite(chars) ? Math.max(0, Math.round(chars)) : 0
  const next = {
    ...state,
    dirtyWrites: state.dirtyWrites + 1,
    dirtyChars: state.dirtyChars + Math.max(1, safeChars),
    lastWriteAt: Number.isFinite(at) && at > 0 ? Math.round(at) : Date.now(),
  }
  writeMaintenanceState(root, next)
  return next
}

export function markMaintenanceOffered(root, { sessionId = '', at = Date.now(), score = 0 } = {}) {
  const state = readMaintenanceState(root)
  const next = {
    ...state,
    dirtyWrites: 0,
    dirtyChars: 0,
    lastOfferedAt: Number.isFinite(at) && at > 0 ? Math.round(at) : Date.now(),
    lastOfferedSession: cleanSession(sessionId),
    debtScore: nonNegativeInt(score),
    lastDebtScore: nonNegativeInt(score),
  }
  writeMaintenanceState(root, next)
  return next
}

/**
 * 债务结算：只在真实整理过记忆（当前债务已归零/下降）时更新记录；
 * 单纯提示过维护不会把债务当成已清理。上一次有债务、这次归零时清空新增脏计数。
 */
export function settleMaintenanceDebt(root, { memory, issues = [], settings = {}, now = Date.now(), language = 'zh' } = {}) {
  if (typeof root !== 'string' || root.trim() === '') return defaultMaintenanceState()
  const state = readMaintenanceState(root)
  const debt = computeMaintenanceDebt({ memory, issues, settings, state, now, language })
  const previousDebt = Math.max(state.debtScore, state.lastDebtScore)
  const next = {
    ...state,
    debtScore: debt.score,
    lastDebtScore: debt.score,
  }
  if (previousDebt > 0 && debt.score === 0) {
    next.dirtyWrites = 0
    next.dirtyChars = 0
  }
  if (
    next.debtScore === state.debtScore
    && next.lastDebtScore === state.lastDebtScore
    && next.dirtyWrites === state.dirtyWrites
    && next.dirtyChars === state.dirtyChars
    && next.lastWriteAt === state.lastWriteAt
    && next.lastOfferedAt === state.lastOfferedAt
    && next.lastOfferedSession === state.lastOfferedSession
  ) return state
  writeMaintenanceState(root, next)
  return next
}

function issueCodes(issues) {
  const codes = new Set()
  for (const item of Array.isArray(issues) ? issues : []) {
    const code = typeof item === 'string' ? item : item?.code
    if (typeof code === 'string' && code !== '') codes.add(code)
  }
  return codes
}

/** 只计算记忆债务评分与组成，不读写状态、不判断冷却。 */
export function computeMaintenanceDebt({ memory, issues = [], settings = {}, state = defaultMaintenanceState(), now = Date.now(), language = 'zh' } = {}) {
  const codes = issueCodes(issues)
  const issueReasons = []
  let score = 0
  for (const [code, rule] of Object.entries(ISSUE_RULES)) {
    if (!codes.has(code)) continue
    score += rule.weight
    issueReasons.push(language === 'en' ? rule.en : rule.zh)
  }

  const rawLimit = settings.memoryLimitChars
  const limit = typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? Math.max(0, Math.round(rawLimit)) : 0
  const chars = typeof memory?.chars === 'number' && Number.isFinite(memory.chars) ? memory.chars : 0
  const overLimit = limit > 0 && chars > limit
  const primaryReasons = []
  if (overLimit) {
    score += 4
    primaryReasons.push(language === 'en' ? `over character limit (${chars}/${limit})` : `超过字符上限（${chars}/${limit}）`)
  }

  const rawDays = settings.tidyReminderDays
  const reminderDays = rawDays === 0 || (Number.isInteger(rawDays) && rawDays > 0) ? rawDays : 0
  const updatedAt = typeof memory?.updatedAt === 'number' && Number.isFinite(memory.updatedAt) ? memory.updatedAt : 0
  const ageDays = updatedAt > 0 && now > updatedAt ? Math.floor((now - updatedAt) / DAY_MS) : 0
  const stale = reminderDays > 0 && ageDays >= reminderDays
  const tailReasons = []
  if (stale) {
    score += 1
    tailReasons.push(language === 'en' ? `not updated for ${ageDays} days` : `超过 ${ageDays} 天未更新`)
  }
  const reasons = [...primaryReasons, ...issueReasons, ...tailReasons]

  const dirtyWrites = nonNegativeInt(state?.dirtyWrites)
  const dirtyChars = nonNegativeInt(state?.dirtyChars)
  const dirtyEnough = dirtyWrites >= MAINTENANCE_DIRTY_WRITES || dirtyChars >= MAINTENANCE_DIRTY_CHARS
  const debtEnough = score >= MAINTENANCE_DEBT_THRESHOLD
  const severeDebt = overLimit || score >= MAINTENANCE_SEVERE_DEBT
  const dueByDebt = debtEnough && (dirtyEnough || severeDebt)

  return {
    score,
    reasons,
    codes: [...codes],
    overLimit,
    stale,
    ageDays,
    dirtyWrites,
    dirtyChars,
    dirtyEnough,
    debtEnough,
    severeDebt,
    dueByDebt,
    threshold: MAINTENANCE_DEBT_THRESHOLD,
  }
}

/** 结合冷却与同会话限制，判断当前会话是否应注入一次维护提示。 */
export function evaluateMaintenance({ root = '', memory, issues = [], settings = {}, state, sessionId = '', now = Date.now(), enabled = true, language = 'zh' } = {}) {
  const currentState = state ?? readMaintenanceState(root)
  const debt = computeMaintenanceDebt({ memory, issues, settings, state: currentState, now, language })
  const lastOfferedAt = nonNegativeInt(currentState.lastOfferedAt)
  const cooldownRemainingMs = lastOfferedAt > 0 ? Math.max(0, lastOfferedAt + MAINTENANCE_COOLDOWN_MS - now) : 0
  const cooldownActive = cooldownRemainingMs > 0
  const currentSession = cleanSession(sessionId)
  const sameSession = currentSession !== '' && currentSession === cleanSession(currentState.lastOfferedSession)
  const hasMemory = memory?.exists === true && Array.isArray(memory?.sections) && memory.sections.length > 0
  const due = enabled !== false && hasMemory && debt.dueByDebt && !cooldownActive && !sameSession
  return {
    ...debt,
    due,
    cooldownActive,
    cooldownRemainingMs,
    sameSession,
    lastOfferedAt,
    lastOfferedSession: cleanSession(currentState.lastOfferedSession),
  }
}

/** 真正注入时调用：判断后立刻记录“已提示”，清空新增脏并开始冷却。 */
export function claimMaintenanceCue({ root, sessionId = '', memory, issues = [], settings = {}, state, now = Date.now(), enabled = true, language = 'zh' } = {}) {
  const evaluation = evaluateMaintenance({ root, sessionId, memory, issues, settings, state, now, enabled, language })
  if (!evaluation.due) return evaluation
  markMaintenanceOffered(root, { sessionId, at: now, score: evaluation.score })
  return { ...evaluation, claimed: true }
}

export function maintenanceCueText(evaluation, language = 'zh') {
  if (!evaluation || (!evaluation.due && !evaluation.claimed)) return ''
  const reasons = (evaluation.reasons ?? []).filter(Boolean).slice(0, 3)
  const why = reasons.length > 0
    ? reasons.join(language === 'en' ? ', ' : '、')
    : (language === 'en' ? 'memory debt has built up' : '记忆债务已累积')
  if (language === 'en') {
    return `Memory maintenance (now): ${why}. Only when asked to tidy, preserve distinct conclusions and valid constraints.`
  }
  return `记忆维护（本次）：${why}。仅应要求合并重复，区分相似但不同的结论。保留有效约束、决策与下一步。`
}
