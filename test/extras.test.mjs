import test from 'node:test'
import assert from 'node:assert/strict'
import { retentionPercent, halfLifeDays } from '../engine/forgetting.js'
import { clearRecallTraces, noteRecallTrace, recallLedger } from '../engine/recall-trace.js'

test('主观遗忘曲线：不同类型半衰期不同，时间越久记忆强度越低', () => {
  const now = 1_800_000_000_000
  assert.ok(halfLifeDays('constraint') > halfLifeDays('task'))
  assert.equal(retentionPercent(now, 'fact', now), 100)
  const old = retentionPercent(now - 75 * 86_400_000, 'fact', now)
  assert.ok(old >= 45 && old <= 55)
  assert.ok(retentionPercent(now - 30 * 86_400_000, 'fact', now) > retentionPercent(now - 30 * 86_400_000, 'task', now))
})

test('集中召回账本：按工作区统计最近命中与高频条目', () => {
  clearRecallTraces()
  try {
    noteRecallTrace('s1', 'E:/demo', { reason: 'matched', used: 100, items: [{ title: '约定', excerpt: 'x', matched: [] }] })
    noteRecallTrace('s2', 'E:/demo', { reason: 'miss', used: 0, items: [] })
    noteRecallTrace('s3', 'E:/other', { reason: 'matched', used: 50, items: [{ title: '别的', excerpt: 'y', matched: [] }] })
    const summary = recallLedger('E:/demo')
    assert.equal(summary.total, 2)
    assert.equal(summary.hit, 1)
    assert.equal(summary.usedAvg, 100)
    assert.equal(summary.topTitles[0].title, '约定')
  } finally {
    clearRecallTraces()
  }
})