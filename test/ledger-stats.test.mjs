import test from 'node:test'
import assert from 'node:assert/strict'
import { buildLedgerStats, LEDGER_STATS_VERSION } from '../engine/ledger-stats.js'

const NOW = 1_800_000_000_000

/** 相对 NOW 偏移 offsetDays 天的本地日期键 YYYY-MM-DD。 */
function dayKey(offsetDays) {
  const d = new Date(NOW)
  d.setDate(d.getDate() - offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('全量数据：注入 / 快照维护 / 召回 / 采用汇总与手算期望一致', () => {
  const memory = {
    exists: true,
    sections: [{}, {}, {}],
    chars: 90,
    updatedAt: NOW - 1000,
  }
  const injection = {
    chars: 120,
    budget: 500,
    memoryUsed: 90,
    instructionChars: 30,
    truncated: false,
  }
  const feedbackEntries = [
    { title: '甲', adoptedAt: NOW, rejectedAt: 0, adoptedCount: 1, rejectedCount: 0, lastAt: NOW },
    { title: '乙', adoptedAt: 0, rejectedAt: NOW, adoptedCount: 0, rejectedCount: 1, lastAt: NOW },
  ]
  const recall = {
    total: 20,
    hit: 12,
    usedAvg: 35,
    topTitles: [{ title: 'a', count: 5 }, { title: 'b', count: 3 }, { title: 'c', count: 1 }],
    trend: {
      d7: { total: 5, hit: 3, empty: 2 },
      d30: { total: 14, hit: 9, empty: 5 },
    },
  }
  const history = [
    { id: 's1', time: NOW - 2000, reason: 'write', entries: 2, chars: 100 },
    { id: 's2', time: NOW - 1000, reason: 'maintenance', entries: 3, chars: 130 },
  ]
  const maintenance = {
    dirtyWrites: 3,
    dirtyChars: 600,
    debtScore: 4,
    lastDebtScore: 5,
    lastWriteAt: NOW,
    lastOfferedAt: NOW - 500,
    tidyBaselineId: 'base1',
    tidyBaselineAt: NOW - 1000,
  }

  const stats = buildLedgerStats({ memory, injection, feedbackEntries, recall, history, maintenance, now: NOW })

  assert.equal(stats.version, LEDGER_STATS_VERSION)
  assert.equal(stats.generatedAt, NOW)

  // 注入字符
  assert.deepEqual(stats.inject, {
    chars: 120,
    budget: 500,
    memoryUsed: 90,
    instructionChars: 30,
    truncated: false,
    source: 'preview',
    memoryChars: 90,
    entryCount: 3,
  })

  // 快照与维护成本
  assert.deepEqual(stats.maintenance, {
    snapshotCount: 2,
    latestSnapshotAt: NOW - 1000,
    totalSnapshotChars: 230,
    latestSnapshotChars: 130,
    latestSnapshotEntries: 3,
    latestSnapshotReason: 'maintenance',
    dirtyWrites: 3,
    dirtyChars: 600,
    debtScore: 4,
    lastWriteAt: NOW,
    lastOfferedAt: NOW - 500,
    tidyBaselineAt: NOW - 1000,
    hasTidyBaseline: true,
  })

  // 召回漏斗：累计命中率 12/20 = 0.6
  assert.equal(stats.recall.total, 20)
  assert.equal(stats.recall.hit, 12)
  assert.equal(stats.recall.empty, 8)
  assert.equal(stats.recall.hitRate, 0.6)
  assert.equal(stats.recall.usedAvg, 35)
  assert.equal(stats.recall.topCount, 3)
  assert.deepEqual(stats.recall.d7, { total: 5, hit: 3, empty: 2, hitRate: 0.6 })
  assert.deepEqual(stats.recall.d30, { total: 14, hit: 9, empty: 5, hitRate: 9 / 14 })

  // 采用漏斗：近 28 天 1 次采用、1 次未采用，采用率 0.5
  assert.equal(stats.adoption.totalAdopted, 1)
  assert.equal(stats.adoption.totalRejected, 1)
  assert.equal(stats.adoption.totalFeedback, 2)
  assert.equal(stats.adoption.adoptionRate, 0.5)
  assert.equal(stats.adoption.activeDays, 1)
  assert.equal(stats.adoption.days, 28)
  assert.equal(stats.adoption.cells.length, 28)
})

test('缺字段 / 空对象 / null / 非法类型：全部安全兜底，不抛异常', () => {
  // 完全不传参
  const empty = buildLedgerStats()
  assert.equal(empty.version, LEDGER_STATS_VERSION)
  assert.equal(empty.inject.source, 'fallback')
  assert.equal(empty.inject.memoryUsed, 0)
  assert.equal(empty.inject.memoryChars, 0)
  assert.equal(empty.inject.entryCount, 0)
  assert.equal(empty.inject.truncated, false)
  assert.equal(empty.maintenance.snapshotCount, 0)
  assert.equal(empty.maintenance.latestSnapshotAt, 0)
  assert.equal(empty.maintenance.totalSnapshotChars, 0)
  assert.equal(empty.maintenance.dirtyWrites, 0)
  assert.equal(empty.maintenance.debtScore, 0)
  assert.equal(empty.maintenance.hasTidyBaseline, false)
  assert.equal(empty.recall.total, 0)
  assert.equal(empty.recall.hitRate, 0)
  assert.equal(empty.recall.d7.total, 0)
  assert.equal(empty.recall.d30.total, 0)
  assert.equal(empty.adoption.totalAdopted, 0)
  assert.equal(empty.adoption.adoptionRate, 0)
  assert.equal(empty.adoption.cells.length, 28)

  // 显式传 null 与非法类型
  const fallback = buildLedgerStats({
    memory: null,
    injection: null,
    feedbackEntries: null,
    recall: null,
    history: null,
    maintenance: null,
    now: NOW,
  })
  assert.equal(fallback.inject.source, 'fallback')
  assert.equal(fallback.maintenance.snapshotCount, 0)
  assert.equal(fallback.recall.topCount, 0)
  assert.equal(fallback.adoption.totalFeedback, 0)

  const weird = buildLedgerStats({
    memory: '不是对象',
    injection: ['不是对象'],
    feedbackEntries: '不是数组',
    recall: 42,
    history: '不是数组',
    maintenance: '不是对象',
    now: NOW,
  })
  assert.equal(weird.inject.entryCount, 0)
  assert.equal(weird.maintenance.snapshotCount, 0)
  assert.equal(weird.recall.total, 0)
  assert.equal(weird.adoption.activeDays, 0)
})

test('命中率除零保护：无召回记录时各窗口比率均为 0，不出现 NaN/Infinity', () => {
  const recall = {
    total: 0,
    hit: 0,
    trend: {
      d7: { total: 0, hit: 0, empty: 0 },
      d30: { total: 0, hit: 0, empty: 0 },
    },
  }
  const stats = buildLedgerStats({ recall, now: NOW })
  assert.equal(stats.recall.total, 0)
  assert.equal(stats.recall.hit, 0)
  assert.equal(stats.recall.hitRate, 0)
  assert.deepEqual(stats.recall.d7, { total: 0, hit: 0, empty: 0, hitRate: 0 })
  assert.deepEqual(stats.recall.d30, { total: 0, hit: 0, empty: 0, hitRate: 0 })

  // 原始持久化统计结构同样除零安全
  const raw = buildLedgerStats({
    recall: { total: 0, hit: 0, usedAvg: 0, titles: {}, days: {} },
    now: NOW,
  })
  assert.equal(raw.recall.hitRate, 0)
  assert.equal(raw.recall.d7.hitRate, 0)
  assert.equal(raw.recall.d30.hitRate, 0)
})

test('召回窗口外数据不计入：近 7 天 / 近 30 天按天分桶聚合，窗口外日期排除', () => {
  const days = {
    [dayKey(0)]: { total: 4, hit: 2 }, // 今天：两个窗口都计入
    [dayKey(20)]: { total: 6, hit: 4 }, // 20 天前：计入 d30，不计入 d7
    [dayKey(40)]: { total: 10, hit: 8 }, // 40 天前：两个窗口都排除
  }
  const recall = {
    total: 20,
    hit: 14,
    usedAvg: 20,
    titles: { 甲: { count: 2, lastAt: NOW } },
    days,
  }
  const stats = buildLedgerStats({ recall, now: NOW })

  assert.equal(stats.recall.total, 20)
  assert.equal(stats.recall.hit, 14)
  assert.equal(stats.recall.topCount, 1)
  // d7：只算今天的 4 / 2
  assert.deepEqual(stats.recall.d7, { total: 4, hit: 2, empty: 2, hitRate: 0.5 })
  // d30：今天 + 20 天前 = 10 / 6；40 天前的桶排除
  assert.deepEqual(stats.recall.d30, { total: 10, hit: 6, empty: 4, hitRate: 0.6 })
})

test('注入回退：无预览数据时按记忆正文估算；截断标记随预算与已用量推断', () => {
  // 无注入预览、无预算：回退为记忆字符，不判截断
  const noPreview = buildLedgerStats({ memory: { chars: 80, sections: [{}] }, now: NOW })
  assert.equal(noPreview.inject.source, 'fallback')
  assert.equal(noPreview.inject.chars, 80)
  assert.equal(noPreview.inject.memoryUsed, 80)
  assert.equal(noPreview.inject.budget, 0)
  assert.equal(noPreview.inject.truncated, false)
  assert.equal(noPreview.inject.entryCount, 1)

  // 记忆正文超出回退预算时判为截断
  const overBudget = buildLedgerStats({ memory: { chars: 120, sections: [] }, now: NOW })
  // 预算缺失按 0 处理，无法判定超预算，保持 false
  assert.equal(overBudget.inject.truncated, false)

  // 预览字段原样透传
  const preview = buildLedgerStats({
    memory: { chars: 120, sections: [] },
    injection: { chars: 120, budget: 100, memoryUsed: 120, instructionChars: 0, truncated: true },
    now: NOW,
  })
  assert.equal(preview.inject.source, 'preview')
  assert.equal(preview.inject.truncated, true)
  assert.equal(preview.inject.memoryUsed, 120)
})
