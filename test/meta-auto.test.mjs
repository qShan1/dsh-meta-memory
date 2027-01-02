// 元信息自动维护：写入自动补齐日期、学习场景自动排复查、已解决/已替代不加复查、采纳反馈自动推进掌握状态。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { autoMaintainBoundaryMeta, formatBoundaryMeta, parseBoundaryMeta, addDaysIso } from '../engine/boundaries.js'
import { maintainMetaOnFeedback } from '../engine/section-meta.js'
import { toolUpdate } from '../engine/actions.js'
import { readMemory } from '../engine/store.js'
import { updateProjectSettings } from '../engine/project-settings.js'

function rootOf(t, extra = '') {
  const dir = mkdtempSync(join(tmpdir(), 'mm-meta-auto-'))
  writeFileSync(join(dir, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 接手\n- 核对自动维护。\n${extra}`, 'utf8')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('元信息自动维护：补齐写入/发生日期，学习场景默认待理解并排复查', () => {
  const body = `${formatBoundaryMeta({ kind: 'fact', language: 'zh' })}\n- 光合作用是植物利用光能合成有机物。`
  const study = autoMaintainBoundaryMeta(body, { today: '2027-01-02', scene: 'study' })
  assert.equal(study.ok, true)
  const parsed = parseBoundaryMeta(study.body)
  assert.equal(parsed.writtenAt, '2027-01-02')
  assert.equal(parsed.occurredAt, '2027-01-02')
  assert.equal(parsed.mastery, 'new')
  assert.equal(parsed.reviewAt, '2027-01-03')
  assert.ok(parsed.content.includes('光合作用'), '自动维护不改正文')

  const task = autoMaintainBoundaryMeta(`${formatBoundaryMeta({ kind: 'task' })}\n- 明天发版。`, { today: '2027-01-02' })
  const taskMeta = parseBoundaryMeta(task.body)
  assert.equal(taskMeta.reviewAt, '2027-01-09', '任务条目默认 7 天后复查')
  assert.equal(taskMeta.mastery, '', '标准场景不强行标掌握状态')
  assert.equal(addDaysIso('2027-01-02', 7), '2027-01-09')

  const done = autoMaintainBoundaryMeta(`${formatBoundaryMeta({ kind: 'task', status: 'resolved' })}\n- 已经完成。`, { today: '2027-01-02' })
  assert.equal(parseBoundaryMeta(done.body).reviewAt, '', '已解决条目不自动加复查')
  assert.equal(parseBoundaryMeta(done.body).status, 'resolved')
})

test('元信息自动维护：已有显式发生日期和写入日期不被覆盖，已掌握不保留复查提醒', () => {
  const body = `${formatBoundaryMeta({ kind: 'fact', occurredAt: '2026-12-20', writtenAt: '2026-12-21', mastery: 'mastered', reviewAt: '2026-12-22' })}\n- 结论已经稳定。`
  const out = autoMaintainBoundaryMeta(body, { today: '2027-01-02', now: Date.UTC(2027, 0, 2) })
  const parsed = parseBoundaryMeta(out.body)
  assert.equal(parsed.occurredAt, '2026-12-20', 'AI 显式写入的发生日期保持')
  assert.equal(parsed.writtenAt, '2026-12-21', '已有写入日期保持')
  assert.equal(parsed.mastery, 'mastered')
  assert.equal(parsed.reviewAt, '', '已掌握条目清除复查提醒')
})

test('工具写入：学习场景自动补掌握与复查，AI 通过首行元信息设置已解决/替代会被保留', async (t) => {
  const root = rootOf(t)
  await updateProjectSettings(root, { scene: 'study' })
  const saved = await toolUpdate(root, { title: '光合作用', body: '- 光合作用是植物利用光能合成有机物。', kind: 'fact' })
  assert.equal(saved.ok, true)
  const row = readMemory(root).sections.find((item) => item.title === '光合作用')
  const parsed = parseBoundaryMeta(row.body)
  assert.equal(parsed.mastery, 'new', '学习场景自动标记待理解')
  assert.notEqual(parsed.reviewAt, '', '自动安排复查日期')
  assert.notEqual(parsed.occurredAt, '', '自动补发生日期')
  assert.notEqual(parsed.writtenAt, '', '自动补写入日期')

  const resolved = await toolUpdate(root, {
    title: '练习一',
    body: '> 类型：任务｜状态：已解决\n- 练习题已经完成。',
  })
  assert.equal(resolved.ok, true)
  const done = parseBoundaryMeta(readMemory(root).sections.find((item) => item.title === '练习一').body)
  assert.equal(done.status, 'resolved', 'AI 写入的首行状态被保留')
  assert.equal(done.reviewAt, '', '已解决条目不自动加复查')
})

test('采纳反馈自动推进掌握与复查：待理解→复习中→已掌握，非活跃条目不更新', async (t) => {
  const root = rootOf(t, '\n\n## 公式\n> 类型：事实｜掌握：待理解\n- 勾股定理。\n\n## 已解决\n> 类型：任务｜状态：已解决\n- 已经完成。\n')
  const first = await maintainMetaOnFeedback(root, '公式', 'adopted', new Date(2027, 0, 2).getTime())
  assert.equal(first.ok, true)
  assert.equal(first.changed, true)
  let parsed = parseBoundaryMeta(readMemory(root).sections.find((item) => item.title === '公式').body)
  assert.equal(parsed.mastery, 'learning')
  assert.equal(parsed.reviewAt, '2027-01-09', '复习中安排 7 天后复查')

  const second = await maintainMetaOnFeedback(root, '公式', 'adopted', new Date(2027, 0, 3).getTime())
  assert.equal(second.changed, true)
  parsed = parseBoundaryMeta(readMemory(root).sections.find((item) => item.title === '公式').body)
  assert.equal(parsed.mastery, 'mastered')
  assert.equal(parsed.reviewAt, '', '已掌握后不再带复查日期')

  const third = await maintainMetaOnFeedback(root, '公式', 'adopted', new Date(2027, 0, 4).getTime())
  assert.equal(third.changed, false, '已掌握后重复采纳不再写盘')
  const resolved = await maintainMetaOnFeedback(root, '已解决', 'adopted', new Date(2027, 0, 4).getTime())
  assert.equal(resolved.changed, false, '已解决条目不自动恢复或加复查')
  const rejected = await maintainMetaOnFeedback(root, '公式', 'rejected', new Date(2027, 0, 5).getTime())
  assert.equal(rejected.changed, false, '未采纳不改掌握状态')
})
