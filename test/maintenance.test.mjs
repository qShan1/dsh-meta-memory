// 记忆维护节奏测试：写入时净化 + 仅由记忆债务触发的全局维护提示（冷却、同会话、新增脏、预览不消费）。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost } from './harness.mjs'
import * as plugin from '../index.js'
import { previewProjectInjection } from '../plugins/inject.js'
import { MEMORY_FILE, readMemory } from '../engine/store.js'
import { todayIsoDate } from '../engine/boundaries.js'
import { toolUpdate } from '../engine/actions.js'
import { updateProjectSettings } from '../engine/project-settings.js'
import { reviewMemory } from '../engine/review.js'
import {
  MAINTENANCE_COOLDOWN_MS,
  computeMaintenanceDebt,
  evaluateMaintenance,
  maintenancePath,
  markMaintenanceOffered,
  readMaintenanceState,
  recordMaintenanceWrite,
} from '../engine/maintenance.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

function tempRoot(prefix = 'dfm-maint-') {
  const root = mkdtempSync(join(tmpdir(), prefix))
  return { root, workspace: join(root, 'ws'), cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

function debtMemoryText() {
  const bigLines = Array.from({ length: 130 }, (_, index) => `- 条目细节 ${String(index).padStart(3, '0')}：导出任务状态记录 ${index}`).join('\n')
  return [
    '# 项目记忆',
    '',
    '## 接手',
    '- 目标　排查导出模块。',
    '',
    '## 条目一',
    '- 所有导出任务在入口统一校验分页参数并重置临时状态。',
    '',
    '## 条目二',
    '- 所有导出任务在入口统一校验分页参数并重置临时状态。',
    '',
    '## 大条目',
    bigLines,
    '',
  ].join('\n')
}

test('纯函数：债务权重、超限、长期未更新、新增脏阈值与严重债务', () => {
  const memory = { exists: true, sections: [{ title: '接手' }], chars: 100, updatedAt: NOW }
  const empty = computeMaintenanceDebt({ memory, issues: [], settings: {}, state: {}, now: NOW })
  assert.equal(empty.score, 0)
  assert.equal(empty.dueByDebt, false)

  // duplicate_titles(3) + long_sections(2) = 5：中等债务，必须有新增脏才触发。
  const moderateIssues = [{ code: 'duplicate_titles' }, { code: 'long_sections' }]
  const noDirty = computeMaintenanceDebt({ memory, issues: moderateIssues, settings: {}, state: { dirtyWrites: 2, dirtyChars: 599 }, now: NOW })
  assert.equal(noDirty.score, 5)
  assert.equal(noDirty.debtEnough, true)
  assert.equal(noDirty.severeDebt, false)
  assert.equal(noDirty.dueByDebt, false, '只有中等债务、没有新增脏时不触发全局维护')
  const dirtyWrites = computeMaintenanceDebt({ memory, issues: moderateIssues, settings: {}, state: { dirtyWrites: 3, dirtyChars: 0 }, now: NOW })
  assert.equal(dirtyWrites.dueByDebt, true)
  const dirtyChars = computeMaintenanceDebt({ memory, issues: moderateIssues, settings: {}, state: { dirtyWrites: 0, dirtyChars: 600 }, now: NOW })
  assert.equal(dirtyChars.dueByDebt, true)

  // 严重债务（>=6）可不需要新增脏。
  const severe = computeMaintenanceDebt({ memory, issues: [{ code: 'duplicate_titles' }, { code: 'report_like' }], settings: {}, state: {}, now: NOW })
  assert.equal(severe.score, 6)
  assert.equal(severe.severeDebt, true)
  assert.equal(severe.dueByDebt, true)

  // 超字符上限直接算严重债务，且原因排在第一位。
  const over = computeMaintenanceDebt({ memory, issues: [{ code: 'duplicate_content' }], settings: { memoryLimitChars: 50 }, state: {}, now: NOW })
  assert.equal(over.overLimit, true)
  assert.equal(over.score, 6)
  assert.ok(over.reasons[0].includes('超过字符上限（100/50）'))

  // 长期未更新只加 1 分，单独不触发。
  const stale = computeMaintenanceDebt({ memory: { ...memory, updatedAt: NOW - 12 * DAY }, issues: [], settings: { tidyReminderDays: 10 }, state: {}, now: NOW })
  assert.equal(stale.stale, true)
  assert.equal(stale.ageDays, 12)
  assert.equal(stale.score, 1)
  assert.equal(stale.dueByDebt, false)
})

test('冷却与同会话限制：评估不写状态，满 24 小时后才重新可提示', () => {
  const base = {
    root: '',
    memory: { exists: true, sections: [{ title: '接手' }], chars: 100, updatedAt: NOW },
    issues: [{ code: 'duplicate_titles' }, { code: 'long_sections' }],
    settings: {},
    sessionId: 's2',
    now: NOW,
  }
  const ready = evaluateMaintenance({ ...base, state: { dirtyWrites: 3, dirtyChars: 30, lastOfferedAt: 0, lastOfferedSession: '' } })
  assert.equal(ready.due, true)

  const same = evaluateMaintenance({ ...base, state: { dirtyWrites: 3, dirtyChars: 30, lastOfferedAt: 0, lastOfferedSession: 's2' }, sessionId: 's2' })
  assert.equal(same.sameSession, true)
  assert.equal(same.due, false, '同一会话最多提示一次')

  const cooling = evaluateMaintenance({ ...base, state: { dirtyWrites: 3, dirtyChars: 30, lastOfferedAt: NOW - 60_000, lastOfferedSession: 's1' } })
  assert.equal(cooling.cooldownActive, true)
  assert.equal(cooling.due, false, '24 小时冷却期内不重复提示')

  const stillCooling = evaluateMaintenance({ ...base, now: NOW + MAINTENANCE_COOLDOWN_MS, state: { dirtyWrites: 3, dirtyChars: 30, lastOfferedAt: NOW + 1, lastOfferedSession: 's1' } })
  assert.equal(stillCooling.cooldownActive, true)
  assert.equal(stillCooling.due, false)
  const expired = evaluateMaintenance({ ...base, now: NOW + MAINTENANCE_COOLDOWN_MS + 1, state: { dirtyWrites: 3, dirtyChars: 30, lastOfferedAt: NOW, lastOfferedSession: 's1' } })
  assert.equal(expired.cooldownActive, false)
  assert.equal(expired.due, true)
})

test('维护状态文件：成功写入累计新增脏，标记提示后清零并记住会话', () => {
  const s = tempRoot()
  try {
    assert.equal(readMaintenanceState(s.workspace).dirtyWrites, 0)
    recordMaintenanceWrite(s.workspace, { chars: 120, at: NOW })
    recordMaintenanceWrite(s.workspace, { chars: 80, at: NOW + 1 })
    recordMaintenanceWrite(s.workspace, { chars: 1, at: NOW + 2 })
    assert.equal(maintenancePath(s.workspace).endsWith(join('.projectmemory', 'maintenance.json')), true)
    const written = readMaintenanceState(s.workspace)
    assert.equal(written.dirtyWrites, 3)
    assert.equal(written.dirtyChars, 201)
    assert.equal(written.lastWriteAt, NOW + 2)

    markMaintenanceOffered(s.workspace, { sessionId: 'sess-a', at: NOW + 100, score: 7 })
    const offered = readMaintenanceState(s.workspace)
    assert.equal(offered.dirtyWrites, 0)
    assert.equal(offered.dirtyChars, 0)
    assert.equal(offered.lastOfferedAt, NOW + 100)
    assert.equal(offered.lastOfferedSession, 'sess-a')
    assert.equal(offered.lastDebtScore, 7)
  } finally { s.cleanup() }
})

test('维护脏计数：删除与无变化 upsert 不累计，实际改写才累计', async () => {
  const s = tempRoot()
  try {
    mkdirSync(s.workspace, { recursive: true })
    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n\n- 目标：测试维护脏计数。\n', 'utf8')
    const created = await toolUpdate(s.workspace, { title: '临时', body: '- 临时内容用于验证维护计数。', kind: 'fact' })
    assert.equal(created.ok, true)
    assert.equal(readMaintenanceState(s.workspace).dirtyWrites, 1)
    const today = todayIsoDate()
    assert.equal(readMaintenanceState(s.workspace).dirtyChars, `> 类型：事实｜发生：${today}｜写入：${today}\n- 临时内容用于验证维护计数。`.length)

    const beforeDelete = readMaintenanceState(s.workspace)
    const deleted = await toolUpdate(s.workspace, { title: '临时', mode: 'delete' })
    assert.equal(deleted.ok, true)
    assert.deepEqual(readMaintenanceState(s.workspace), beforeDelete, '删除条目不应累计新增脏')

    const again = await toolUpdate(s.workspace, { title: '临时', body: '- 另一条临时内容。', kind: 'fact' })
    assert.equal(again.ok, true)
    const afterCreate = readMaintenanceState(s.workspace)
    assert.equal(afterCreate.dirtyWrites, beforeDelete.dirtyWrites + 1)

    const noop = await toolUpdate(s.workspace, { title: '临时', body: '- 另一条临时内容。', kind: 'fact' })
    assert.equal(noop.ok, true)
    assert.deepEqual(readMaintenanceState(s.workspace), afterCreate, '内容未变化的 upsert 不应累计新增脏')

    const appended = await toolUpdate(s.workspace, { title: '临时', body: '- 追加一句。', mode: 'append' })
    assert.equal(appended.ok, true)
    assert.equal(readMaintenanceState(s.workspace).dirtyWrites, afterCreate.dirtyWrites + 1, '真实改写仍会累计新增脏')
  } finally { s.cleanup() }
})

test('预览维护诊断：只设置维护上限时显示 limit 模式，超限后才可触发', async () => {
  const s = tempRoot()
  try {
    mkdirSync(s.workspace, { recursive: true })
    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n\n- 目标：验证只设上限时的维护诊断。\n', 'utf8')
    await updateProjectSettings(s.workspace, { autoEvolve: false, memoryLimitChars: 100000 })
    const notOver = previewProjectInjection(s.workspace, { enabled: true, inject: true, maxInjectChars: 2000 })
    assert.equal(notOver.maintenance.mode, 'limit')
    assert.equal(notOver.maintenance.overLimit, false)
    assert.equal(notOver.maintenance.enabled, false)
    assert.equal(notOver.maintenance.due, false)

    await updateProjectSettings(s.workspace, { autoEvolve: false, memoryLimitChars: 5 })
    const over = previewProjectInjection(s.workspace, { enabled: true, inject: true, maxInjectChars: 2000 })
    assert.equal(over.maintenance.mode, 'limit')
    assert.equal(over.maintenance.overLimit, true)
    assert.equal(over.maintenance.enabled, true)
    assert.equal(over.maintenance.due, true)
    assert.ok(over.maintenance.reasons[0].includes('超过字符上限'))
  } finally { s.cleanup() }
})

test('插件联动：无新增脏不提示维护；写入 3 次后预览可见但不消费，真实会话消费一次并进入冷却', async () => {
  const s = tempRoot()
  try {
    mkdirSync(s.workspace, { recursive: true })
    writeFileSync(join(s.workspace, MEMORY_FILE), debtMemoryText(), 'utf8')
    const beforeIssues = reviewMemory(readMemory(s.workspace)).issues.map((item) => item.code)
    assert.ok(beforeIssues.includes('duplicate_content') && beforeIssues.includes('long_sections'), `夹具应包含重复内容与偏大条目：${beforeIssues.join(',')}`)

    const updated = await updateProjectSettings(s.workspace, { autoEvolve: true })
    assert.equal(updated.ok, true)

    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, { maxInjectChars: 2000 })
    const session0 = { id: 'maint-0', header: { cwd: s.workspace } }
    const initial = host.sections[0].text({ session: session0 })
    assert.ok(initial.includes('写入净化'), '开启自动更新后始终注入写入时净化指令')
    assert.equal(initial.includes('记忆维护（本次）'), false, '债务 4 分但没有新增脏，不触发全局维护')

    const exec = { agent: { session: { id: 'maint-0', header: { cwd: s.workspace } } } }
    const tool = host.tools.get('meta_memory_update')
    for (const name of ['记录A', '记录B', '记录C']) {
      const result = await tool.execute({ title: name, body: `- 导出排查记录 ${name}，用于验证维护债务累计。` }, exec)
      assert.equal(result.ok, true, result.message)
    }
    assert.equal(readMaintenanceState(s.workspace).dirtyWrites, 3)

    const preview = previewProjectInjection(s.workspace, { enabled: true, inject: true, maxInjectChars: 2000 })
    assert.equal(preview.maintenance.due, true)
    assert.equal(preview.maintenance.mode, 'auto')
    assert.equal(preview.maintenance.enabled, true)
    assert.equal(preview.maintenance.threshold, 4)
    assert.equal(preview.maintenance.dirtyWrites, 3)
    assert.equal(preview.maintenance.dirtyChars > 0, true)
    assert.equal(preview.maintenance.debtEnough, true)
    assert.equal(preview.maintenance.dirtyThresholdWrites, 3)
    assert.equal(preview.maintenance.dirtyThresholdChars, 600)
    assert.equal(preview.maintenance.cooldownRemainingMs, 0)
    assert.ok(preview.memoryChars > 0)
    assert.ok(preview.text.includes('记忆维护（本次）'))
    assert.equal(readMaintenanceState(s.workspace).lastOfferedAt, 0, '预览不能消费维护提示状态')

    const session1 = { id: 'maint-1', header: { cwd: s.workspace } }
    const injected = host.sections[0].text({ session: session1 })
    assert.ok(injected.includes('记忆维护（本次）'))
    assert.ok(injected.includes('重复内容') || injected.includes('有条目偏大') || injected.includes('条目偏长'))
    assert.ok(injected.includes('相似但不同'), '维护提示要求保守合并，避免吞并相似但不同的结论')
    const consumed = readMaintenanceState(s.workspace)
    assert.equal(consumed.dirtyWrites, 0)
    assert.equal(consumed.lastOfferedSession, 'maint-1')
    assert.ok(consumed.lastOfferedAt > 0)

    const session2 = { id: 'maint-2', header: { cwd: s.workspace } }
    const next = host.sections[0].text({ session: session2 })
    assert.equal(next.includes('记忆维护（本次）'), false, '冷却期内新会话不再提示')
    assert.equal(readMaintenanceState(s.workspace).lastOfferedSession, 'maint-1', '未触发时不得改写维护状态')
  } finally { s.cleanup() }
})

test('维护状态文件损坏时回退到 .bak 备份', () => {
  const s = tempRoot('dfm-maint-bak-')
  try {
    mkdirSync(join(s.workspace, '.projectmemory'), { recursive: true })
    const path = maintenancePath(s.workspace)
    writeFileSync(path, '{broken json', 'utf8')
    writeFileSync(`${path}.bak`, JSON.stringify({ dirtyWrites: 3, dirtyChars: 420, lastOfferedAt: 123, lastOfferedSession: 'bak-sess' }), 'utf8')
    const state = readMaintenanceState(s.workspace)
    assert.equal(state.dirtyWrites, 3)
    assert.equal(state.dirtyChars, 420)
    assert.equal(state.lastOfferedSession, 'bak-sess')
  } finally { s.cleanup() }
})