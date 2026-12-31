// 概览“记忆账本”轻量统计：把注入、历史快照/维护、召回漏斗、采用漏斗汇总成只读结构。
// 纯函数：不读盘、不写盘，入参由调用方从现有模块读取后传入；所有字段对 null/undefined/非法输入安全兜底。
// 统计口径与单位见各字段注释；字符数均为 JS 字符串长度（UTF-16 码元），时间戳为毫秒级 epoch。

import { summarizeFeedback } from './usage-feedback.js'

/** 统计结构版本，后续字段扩展时递增；调用方可据此判断字段兼容性。 */
export const LEDGER_STATS_VERSION = 1

// ---------- 基础兜底工具 ----------

/** 转有限数字，非法输入回退 0。 */
function toNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** 非负整数；非法输入回退 0。 */
function nonNegInt(value) {
  return Math.max(0, Math.floor(toNumber(value)))
}

/** 普通对象判断（排除 null / 数组）。 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 比率：分母为 0 时返回 0，避免除零。 */
function rate(hit, total) {
  return total > 0 ? hit / total : 0
}

/** 本地日期键 YYYY-MM-DD（按本机时区分桶）。 */
function dayKey(ts) {
  const d = new Date(toNumber(ts))
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- 召回窗口 ----------

function emptyWindow() {
  return { total: 0, hit: 0, empty: 0, hitRate: 0 }
}

/** 从 recallLedger 趋势桶（{ total, hit, empty }）规整一个窗口。 */
function windowFromBucket(bucket) {
  if (!isObject(bucket)) return emptyWindow()
  const total = nonNegInt(bucket.total)
  const hit = nonNegInt(bucket.hit)
  return {
    total,
    hit,
    empty: Math.max(0, total - hit),
    hitRate: rate(hit, total),
  }
}

/** 从持久化统计的 days 分桶（{ 'YYYY-MM-DD': { total, hit } }）按最近 N 天聚合；窗口外日期不计入。 */
function aggregateWindow(days, now, windowDays) {
  const today = new Date(now)
  let total = 0
  let hit = 0
  for (let i = 0; i < windowDays; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    const key = dayKey(d.getTime())
    const bucket = isObject(days[key]) ? days[key] : null
    if (bucket) {
      total += nonNegInt(bucket.total)
      hit += nonNegInt(bucket.hit)
    }
  }
  return { total, hit, empty: Math.max(0, total - hit), hitRate: rate(hit, total) }
}

function emptyRecall() {
  return {
    total: 0, hit: 0, empty: 0, hitRate: 0, usedAvg: 0, topCount: 0,
    d7: emptyWindow(), d30: emptyWindow(),
  }
}

/**
 * 规整召回统计。兼容两种来源：
 * - recallLedger() 输出：含 total / hit / usedAvg / topTitles / trend（d7、d30）；
 * - .recall-stats.json 原始结构：含 total / hit / usedAvg / titles / days（按天分桶）。
 */
function normalizeRecall(recall, now) {
  if (!isObject(recall)) return emptyRecall()
  const total = nonNegInt(recall.total)
  const hit = nonNegInt(recall.hit)
  const usedAvg = nonNegInt(recall.usedAvg)
  let d7
  let d30
  let topCount
  if (isObject(recall.trend)) {
    // recallLedger 输出：趋势窗口已由 engine/recall-trace.js 算好
    d7 = windowFromBucket(recall.trend.d7)
    d30 = windowFromBucket(recall.trend.d30)
    topCount = Array.isArray(recall.topTitles)
      ? recall.topTitles.length
      : (isObject(recall.titles) ? Object.keys(recall.titles).length : 0)
  } else if (isObject(recall.days)) {
    // 原始持久化统计：按最近 7/30 天自行聚合，窗口外日期不计入
    d7 = aggregateWindow(recall.days, now, 7)
    d30 = aggregateWindow(recall.days, now, 30)
    topCount = isObject(recall.titles) ? Object.keys(recall.titles).length : 0
  } else {
    d7 = emptyWindow()
    d30 = emptyWindow()
    topCount = Array.isArray(recall.topTitles) ? recall.topTitles.length : 0
  }
  return {
    total,
    hit,
    empty: Math.max(0, total - hit),
    hitRate: rate(hit, total),
    usedAvg,
    topCount,
    d7,
    d30,
  }
}

// ---------- 注入字符 ----------

/**
 * 规整注入统计。优先取 /injection-preview（previewProjectInjection）的实测字段；
 * 缺失时回退到记忆正文规模与预算，截断标记按“已用是否超预算”推断。
 */
function normalizeInject(memory, injection) {
  const mem = isObject(memory) ? memory : {}
  const memoryChars = nonNegInt(mem.chars)
  const entryCount = Array.isArray(mem.sections)
    ? mem.sections.length
    : nonNegInt(mem.entries)
  const src = isObject(injection) ? injection : null
  const fallbackUsed = memoryChars
  const budget = src ? toNumber(src.budget) : 0
  const memoryUsed = src
    ? (Number.isFinite(Number(src.memoryUsed)) ? Number(src.memoryUsed) : fallbackUsed)
    : fallbackUsed
  const chars = src
    ? (Number.isFinite(Number(src.chars)) ? Number(src.chars) : memoryUsed)
    : memoryUsed
  const instructionChars = src ? toNumber(src.instructionChars) : 0
  const truncated = src
    ? src.truncated === true
    : (budget > 0 && memoryUsed > budget)
  return {
    /** 注入块总字符数（含固定附带的说明文字）；来源 preview 时为 preview.chars。 */
    chars: Math.max(0, Math.round(chars)),
    /** 记忆内容注入预算（字符）；来源 preview 时为 preview.budget。 */
    budget: Math.max(0, Math.round(budget)),
    /** 预算内实际注入的记忆字符数；来源 preview 时为 preview.memoryUsed。 */
    memoryUsed: Math.max(0, Math.round(memoryUsed)),
    /** 固定附带、不占记忆预算的说明性字符数；来源 preview 时为 preview.instructionChars。 */
    instructionChars: Math.max(0, Math.round(instructionChars)),
    /** 记忆内容是否被预算截断。 */
    truncated: truncated === true,
    /** 数据来源：preview=注入预览实测；fallback=无预览数据，按记忆正文回退估算。 */
    source: src ? 'preview' : 'fallback',
    /** 当前记忆正文总字符数（参考值，未截断前的规模）。 */
    memoryChars,
    /** 当前记忆条目数。 */
    entryCount,
  }
}

// ---------- 历史快照与维护成本 ----------

/**
 * 规整快照/维护成本。history 为 listHistory() 返回的快照摘要数组；
 * maintenance 为 readMaintenanceState() 返回的维护状态对象。
 * 快照字节没有现成字段，以快照记录的 chars 作为体量代理；字段缺失时返回 0/空。
 */
function normalizeMaintenance(history, maintenance) {
  const list = Array.isArray(history) ? history.filter(isObject) : []
  let latest = null
  let totalSnapshotChars = 0
  for (const snap of list) {
    const time = toNumber(snap.time)
    totalSnapshotChars += nonNegInt(snap.chars)
    if (latest === null || time > toNumber(latest.time)) latest = snap
  }
  const state = isObject(maintenance) ? maintenance : {}
  const tidyBaselineId = typeof state.tidyBaselineId === 'string' ? state.tidyBaselineId.trim() : ''
  return {
    /** 历史快照数量。 */
    snapshotCount: list.length,
    /** 最近一次快照时间戳（毫秒）；无快照为 0。 */
    latestSnapshotAt: latest ? toNumber(latest.time) : 0,
    /** 全部快照记录的字符体量之和（chars 代理字节体量）。 */
    totalSnapshotChars,
    /** 最近一次快照的字符体量。 */
    latestSnapshotChars: latest ? nonNegInt(latest.chars) : 0,
    /** 最近一次快照的条目数。 */
    latestSnapshotEntries: latest ? nonNegInt(latest.entries) : 0,
    /** 最近一次快照的触发原因（如 write / maintenance）；无快照为空串。 */
    latestSnapshotReason: latest && typeof latest.reason === 'string' ? latest.reason : '',
    /** 自上次整理以来累计的脏写入次数。 */
    dirtyWrites: nonNegInt(state.dirtyWrites),
    /** 自上次整理以来累计的脏写入字符数。 */
    dirtyChars: nonNegInt(state.dirtyChars),
    /** 当前记忆债务评分（缺失时回退 lastDebtScore）。 */
    debtScore: nonNegInt(state.debtScore ?? state.lastDebtScore),
    /** 最近一次记忆写入时间戳（毫秒）；无记录为 0。 */
    lastWriteAt: toNumber(state.lastWriteAt),
    /** 最近一次提示维护时间戳（毫秒）；无记录为 0。 */
    lastOfferedAt: toNumber(state.lastOfferedAt),
    /** 当前整理基线建立时间戳（毫秒）；无基线为 0。 */
    tidyBaselineAt: toNumber(state.tidyBaselineAt),
    /** 是否存在未结束的整理基线。 */
    hasTidyBaseline: tidyBaselineId !== '' || toNumber(state.tidyBaselineAt) > 0,
  }
}

// ---------- 采用漏斗 ----------

/**
 * 规整采用统计。基于 summarizeFeedback 的近 28 天分桶汇总；
 * feedbackEntries 为 listFeedback() 返回的反馈记录数组。
 */
function normalizeAdoption(feedbackEntries, now) {
  const entries = Array.isArray(feedbackEntries) ? feedbackEntries : []
  const summary = summarizeFeedback(entries, { now })
  const totalFeedback = summary.totalAdopted + summary.totalRejected
  return {
    /** 窗口内采用次数。 */
    totalAdopted: summary.totalAdopted,
    /** 窗口内未采用次数。 */
    totalRejected: summary.totalRejected,
    /** 窗口内反馈总次数（采用 + 未采用）。 */
    totalFeedback,
    /** 采用率 = 采用 / 反馈总次数；无反馈为 0。 */
    adoptionRate: rate(summary.totalAdopted, totalFeedback),
    /** 窗口内有反馈的天数。 */
    activeDays: summary.activeDays,
    /** 汇总窗口天数（默认 28）。 */
    days: summary.days,
    /** 按天分桶明细（{ date, adopted, rejected, total }）。 */
    cells: summary.cells,
  }
}

/**
 * 构建概览记忆账本统计（纯函数，不读盘、不写盘）。
 *
 * @param {object} input
 * @param {object} [input.memory] readMemory() 返回的记忆聚合（sections / chars / updatedAt 等）。
 * @param {object} [input.injection] previewProjectInjection() 返回的注入预览（chars / budget / memoryUsed / instructionChars / truncated 等）。
 * @param {Array<object>} [input.feedbackEntries] listFeedback() 返回的反馈记录数组。
 * @param {object} [input.recall] recallLedger() 输出，或 .recall-stats.json 原始统计结构。
 * @param {Array<object>} [input.history] listHistory() 返回的快照摘要数组。
 * @param {object} [input.maintenance] readMaintenanceState() 返回的维护状态对象。
 * @param {number} [input.now] 时间戳（毫秒）；缺省取 Date.now()。供窗口统计与测试固定时间。
 * @returns {object} 结构化只读统计，字段见各分组注释。
 */
export function buildLedgerStats({
  memory,
  injection,
  feedbackEntries,
  recall,
  history,
  maintenance,
  now,
} = {}) {
  const nowTs = Number.isFinite(Number(now)) && Number(now) > 0 ? Number(now) : Date.now()
  return {
    /** 统计结构版本。 */
    version: LEDGER_STATS_VERSION,
    /** 本次统计生成时间戳（毫秒）。 */
    generatedAt: nowTs,
    /** 注入字符统计。 */
    inject: normalizeInject(memory, injection),
    /** 历史快照与维护成本统计。 */
    maintenance: normalizeMaintenance(history, maintenance),
    /** 召回漏斗统计（累计 + 近 7/30 天窗口）。 */
    recall: normalizeRecall(recall, nowTs),
    /** 采用漏斗统计（近 28 天窗口）。 */
    adoption: normalizeAdoption(feedbackEntries, nowTs),
  }
}

// 便于复用的窗口时长常量（天）。
export const RECALL_WINDOW_DAYS = Object.freeze({ d7: 7, d30: 30 })
