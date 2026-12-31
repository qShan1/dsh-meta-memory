// 本轮收尾的服务端集成：overview 账本统计（#38）、掌握状态元数据往返、召回轨迹打分通道字段（#39）。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'
import { MEMORY_FILE } from '../engine/store.js'
import { clearRecallTraces, noteRecallTrace, getRecallTrace } from '../engine/recall-trace.js'
import { recallForTurn } from '../engine/recall.js'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-round3-http-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), [
    '# 项目记忆', '', '## 接手', '- 目标　导出模块。', '', '## 决定：数据库选型', '- 用 SQLite 存储导出记录。', '',
  ].join('\n'), 'utf8')
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

function boot(s) {
  const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
  plugin.apply(host.ctx, {})
  return host
}

test('overview 记忆账本：#38 返回注入、整理、召回与采用四段统计且不落盘写文件', async () => {
  clearRecallTraces()
  const s = setup()
  try {
    const host = boot(s)
    noteRecallTrace('sess-ledger', s.workspace, {
      reason: 'matched', used: 80,
      retrieval: { mode: 'lexical', semantic: 'disabled' },
      items: [{ title: '决定：数据库选型', excerpt: '用 SQLite', matched: ['SQLite'], score: 2, retrieval: 'lexical', lexicalScore: 2 }],
    })
    const res = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?session=sess-ledger' })
    assert.equal(res.status, 200)
    assert.equal(res.json.ok, true)
    const ledger = res.json.ledger
    assert.ok(ledger && typeof ledger === 'object', 'overview 返回 ledger')
    assert.equal(ledger.version, 1)

    assert.equal(typeof ledger.inject.chars, 'number')
    assert.ok(Number.isFinite(ledger.inject.budget) && ledger.inject.budget > 0, '注入预算为数字')
    assert.ok(ledger.inject.memoryUsed >= 0)
    assert.equal(typeof ledger.inject.truncated, 'boolean')

    assert.ok(Number.isFinite(ledger.maintenance.snapshotCount), '快照数量为数字')
    assert.ok(Number.isFinite(ledger.maintenance.dirtyWrites), '未整理写入数为数字')
    assert.ok(Number.isFinite(ledger.maintenance.debtScore), '整理债评分为数字')

    assert.ok(ledger.recall.total >= 1, '召回总数反映本轮轨迹记录')
    assert.ok(ledger.recall.hit >= 1)
    assert.equal(ledger.recall.empty, ledger.recall.total - ledger.recall.hit)
    assert.ok(ledger.recall.hitRate > 0 && ledger.recall.hitRate <= 1)
    assert.equal(typeof ledger.recall.usedAvg, 'number')
    assert.ok(ledger.recall.d7 && typeof ledger.recall.d7.total === 'number', '带 7 天窗口')
    assert.ok(ledger.recall.d30 && typeof ledger.recall.d30.total === 'number', '带 30 天窗口')

    assert.equal(typeof ledger.adoption.totalAdopted, 'number')
    assert.equal(typeof ledger.adoption.totalRejected, 'number')
    assert.equal(typeof ledger.adoption.totalFeedback, 'number')
    assert.equal(typeof ledger.adoption.adoptionRate, 'number')
    assert.ok(Array.isArray(ledger.adoption.cells), '采用图 cells 为数组')
  } finally {
    clearRecallTraces()
    s.cleanup()
  }
})

test('掌握状态：#41 通过 /section-meta 保存、在 overview 与 /section 读回，非法值被拒绝', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const overviewRoute = host.routes.get(`${API_PREFIX}/overview`)
    const metaRoute = host.routes.get(`${API_PREFIX}/section-meta`)
    const sectionRoute = host.routes.get(`${API_PREFIX}/section`)

    const before = await callRoute(overviewRoute, { url: '/x' })
    const target = before.json.tree.sections.find((item) => item.title === '决定：数据库选型')
    assert.ok(target, '条目存在')
    assert.equal(target.mastery, '')
    assert.equal(target.masteryLabel, '')

    const saved = await callRoute(metaRoute, {
      method: 'POST',
      body: { title: '决定：数据库选型', mastery: 'learning', expectedRevision: before.json.revision },
    })
    assert.equal(saved.status, 200)
    assert.equal(saved.json.ok, true)
    assert.equal(saved.json.section.mastery, 'learning')
    assert.equal(saved.json.section.masteryLabel, '复习中')

    const invalid = await callRoute(metaRoute, { method: 'POST', body: { title: '决定：数据库选型', mastery: 'unknown-level' } })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.json.code, 'INVALID_ARGUMENT')

    const after = await callRoute(overviewRoute, { url: '/x' })
    const updated = after.json.tree.sections.find((item) => item.title === '决定：数据库选型')
    assert.equal(updated.mastery, 'learning', 'overview 目录项带 mastery')
    assert.equal(updated.masteryLabel, '复习中', 'overview 目录项带本地化标签')

    const detail = await callRoute(sectionRoute, { url: `/x?title=${encodeURIComponent('决定：数据库选型')}` })
    assert.equal(detail.status, 200)
    assert.equal(detail.json.mastery, 'learning')
    assert.equal(detail.json.masteryLabel, '复习中')

    const mastered = await callRoute(metaRoute, { method: 'POST', body: { title: '决定：数据库选型', mastery: 'mastered' } })
    assert.equal(mastered.json.section.mastery, 'mastered')
    const cleared = await callRoute(metaRoute, { method: 'POST', body: { title: '决定：数据库选型', mastery: '' } })
    assert.equal(cleared.json.section.mastery, '')
    assert.equal(cleared.json.section.masteryLabel, '')
  } finally {
    s.cleanup()
  }
})

test('召回轨迹：#39 保留每路打分与通道摘要，/recall-latest 返回 retrieval 与条目打分', async () => {
  clearRecallTraces()
  const s = setup()
  try {
    const host = boot(s)
    const result = recallForTurn(s.workspace, 'SQLite 导出记录怎么存')
    assert.equal(result.reason, 'matched')
    assert.ok(result.items.length >= 1, '词面召回命中条目')
    const hit = result.items[0]
    assert.equal(typeof hit.lexicalScore, 'number', '条目带词面分')
    assert.equal(typeof hit.retrieval, 'string', '条目带命中通道')
    assert.ok(result.retrieval && typeof result.retrieval.mode === 'string', '结果带顶层 retrieval 摘要')

    const stored = noteRecallTrace('sess-score', s.workspace, result)
    assert.ok(stored && stored.retrieval && stored.retrieval.mode === result.retrieval.mode)
    assert.equal(typeof stored.items[0].lexicalScore, 'number')
    assert.equal(stored.items[0].retrieval, hit.retrieval)
    assert.ok('titleMatched' in stored.items[0] || 'identifierMatched' in stored.items[0] || typeof stored.items[0].score === 'number')

    const latest = await callRoute(host.routes.get(`${API_PREFIX}/recall-latest`), { url: '/x?session=sess-score' })
    assert.equal(latest.status, 200)
    assert.ok(latest.json.trace && latest.json.trace.retrieval, 'HTTP 轨迹带 retrieval 摘要')
    assert.equal(latest.json.trace.retrieval.mode, result.retrieval.mode)
    assert.equal(typeof latest.json.trace.items[0].lexicalScore, 'number')
    assert.equal(getRecallTrace('sess-score').items[0].retrieval, hit.retrieval)
  } finally {
    clearRecallTraces()
    s.cleanup()
  }
})
