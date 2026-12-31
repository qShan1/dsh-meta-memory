// #41 掌握状态标签：引擎层归一化、元信息行解析/写入与 updateSectionMeta 落盘回归测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MEMORY_MASTERY,
  applyBoundaryMeta,
  formatBoundaryMeta,
  memoryMasteryLabel,
  normalizeMemoryMastery,
  parseBoundaryMeta,
} from '../engine/boundaries.js'
import { updateSectionMeta } from '../engine/section-meta.js'
import { readMemory } from '../engine/store.js'

function setupMemory(lines = []) {
  const dir = mkdtempSync(join(tmpdir(), 'dfm-mastery-'))
  writeFileSync(join(dir, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 接手\n- 目标 验证掌握状态。\n\n${lines.join('\n\n')}\n`, 'utf8')
  return dir
}

test('掌握状态：枚举、归一化与中英标签', () => {
  assert.deepEqual([...MEMORY_MASTERY], ['new', 'learning', 'mastered'])
  // 英文 id
  assert.equal(normalizeMemoryMastery('new'), 'new')
  assert.equal(normalizeMemoryMastery('learning'), 'learning')
  assert.equal(normalizeMemoryMastery('mastered'), 'mastered')
  // 中文标签
  assert.equal(normalizeMemoryMastery('待理解'), 'new')
  assert.equal(normalizeMemoryMastery('复习中'), 'learning')
  assert.equal(normalizeMemoryMastery('已掌握'), 'mastered')
  // 别名与大小写
  assert.equal(normalizeMemoryMastery('Unfamiliar'), 'new')
  assert.equal(normalizeMemoryMastery('Reviewing'), 'learning')
  assert.equal(normalizeMemoryMastery('REVIEW'), 'learning')
  // 未知 / 空 / 非字符串
  assert.equal(normalizeMemoryMastery('expert'), '')
  assert.equal(normalizeMemoryMastery(''), '')
  assert.equal(normalizeMemoryMastery(123), '')
  assert.equal(normalizeMemoryMastery(null), '')

  assert.equal(memoryMasteryLabel('new', 'zh'), '待理解')
  assert.equal(memoryMasteryLabel('learning', 'zh'), '复习中')
  assert.equal(memoryMasteryLabel('mastered', 'zh'), '已掌握')
  assert.equal(memoryMasteryLabel('待理解', 'en'), 'Unfamiliar')
  assert.equal(memoryMasteryLabel('复习中', 'en'), 'Reviewing')
  assert.equal(memoryMasteryLabel('已掌握', 'en'), 'Mastered')
  assert.equal(memoryMasteryLabel('expert', 'zh'), '')
  assert.equal(memoryMasteryLabel('', 'en'), '')
})

test('掌握状态：解析旧条目与新条目（中英）', () => {
  const legacy = parseBoundaryMeta('- 旧条目没有元信息。')
  assert.equal(legacy.hasMeta, false)
  assert.equal(legacy.mastery, '')

  const zh = parseBoundaryMeta('> 类型：决策｜掌握：复习中\n- 先验证再推广。')
  assert.equal(zh.mastery, 'learning')
  assert.equal(zh.content, '- 先验证再推广。')
  assert.equal(memoryMasteryLabel(zh.mastery, 'zh'), '复习中')

  const zhLabel = parseBoundaryMeta('> 类型：事实｜掌握：已掌握\n- 结论已经稳定。')
  assert.equal(zhLabel.mastery, 'mastered')

  const en = parseBoundaryMeta('> Kind: fact | Mastery: Mastered\n- Stable conclusion.')
  assert.equal(en.mastery, 'mastered')

  const enId = parseBoundaryMeta('> Kind: decision | Mastery: learning\n- Still reviewing.')
  assert.equal(enId.mastery, 'learning')

  // 旧条目带上其他字段但没有掌握状态时，mastery 缺省为空。
  const oldMeta = parseBoundaryMeta('> 类型：偏好｜适用：当前项目\n- 先给结论。')
  assert.equal(oldMeta.mastery, '')
})

test('掌握状态：formatBoundaryMeta 写出元信息行', () => {
  assert.equal(
    formatBoundaryMeta({ kind: 'decision', appliesTo: '当前项目', mastery: 'learning', language: 'zh' }),
    '> 类型：决策｜适用：当前项目｜掌握：复习中',
  )
  assert.equal(
    formatBoundaryMeta({ kind: 'fact', mastery: 'mastered', language: 'zh' }),
    '> 类型：事实｜掌握：已掌握',
  )
  assert.equal(
    formatBoundaryMeta({ kind: 'fact', mastery: 'new', language: 'en' }),
    '> Kind: fact | Mastery: Unfamiliar',
  )
  // 未传 mastery 时不写出该段。
  assert.equal(formatBoundaryMeta({ kind: 'task', language: 'zh' }), '> 类型：任务')
})

test('掌握状态：applyBoundaryMeta 设置、清除、保留其他字段', () => {
  const base = applyBoundaryMeta('- 先验证再推广。', { kind: 'decision', appliesTo: '当前项目', reviewAt: '2027-01-15', language: 'zh' })
  assert.equal(base.ok, true)
  assert.equal(base.body, '> 类型：决策｜适用：当前项目｜复查：2027-01-15\n- 先验证再推广。')

  // 设置 mastery，其他字段保留。
  const set = applyBoundaryMeta(base.body, { mastery: 'mastered' })
  assert.equal(set.ok, true)
  assert.equal(set.mastery, 'mastered')
  assert.equal(set.appliesTo, '当前项目')
  assert.equal(set.reviewAt, '2027-01-15')
  assert.equal(set.body, '> 类型：决策｜适用：当前项目｜复查：2027-01-15｜掌握：已掌握\n- 先验证再推广。')

  // 只改其他字段时，已有 mastery 不被清掉。
  const touchReview = applyBoundaryMeta(set.body, { reviewAt: '2027-02-20' })
  assert.equal(touchReview.ok, true)
  assert.equal(touchReview.mastery, 'mastered')
  assert.ok(touchReview.body.includes('｜掌握：已掌握'))

  // 空字符串清除 mastery，其他字段仍在。
  const clear = applyBoundaryMeta(set.body, { mastery: '' })
  assert.equal(clear.ok, true)
  assert.equal(clear.mastery, '')
  assert.equal(clear.appliesTo, '当前项目')
  assert.equal(clear.reviewAt, '2027-01-15')
  assert.equal(clear.body, '> 类型：决策｜适用：当前项目｜复查：2027-01-15\n- 先验证再推广。')

  // 非法 mastery 拒绝且不改动正文。
  const invalid = applyBoundaryMeta(base.body, { mastery: 'expert' })
  assert.equal(invalid.ok, false)
  assert.equal(invalid.body, base.body)
})

test('掌握状态：updateSectionMeta 设置、修改、清除后落盘并回传视图', async () => {
  const dir = setupMemory(['## 缓存策略\n- Redis 过期时间设为 300 秒。', '## 检索规则\n- 只看最近三条结果。'])
  try {
    // 设置
    const saved = await updateSectionMeta(dir, { title: '缓存策略', mastery: 'learning' })
    assert.equal(saved.ok, true)
    assert.equal(saved.section.mastery, 'learning')
    assert.equal(saved.section.masteryLabel, '复习中')
    let onDisk = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    assert.ok(onDisk.body.includes('｜掌握：复习中'), '落盘文本包含掌握状态')
    assert.ok(onDisk.body.includes('Redis 过期时间设为 300 秒'), '正文保留')

    // 修改为已掌握
    const changed = await updateSectionMeta(dir, { title: '缓存策略', mastery: 'mastered' })
    assert.equal(changed.ok, true)
    assert.equal(changed.section.mastery, 'mastered')
    assert.equal(changed.section.masteryLabel, '已掌握')
    onDisk = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    assert.ok(onDisk.body.includes('｜掌握：已掌握'))
    assert.ok(!onDisk.body.includes('复习中'))

    // 再改复查日期/状态，mastery 仍保留
    const touched = await updateSectionMeta(dir, { title: '缓存策略', reviewAt: '2027-03-01', status: 'resolved' })
    assert.equal(touched.ok, true)
    assert.equal(touched.section.mastery, 'mastered')
    onDisk = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    assert.ok(onDisk.body.includes('｜掌握：已掌握'))
    assert.ok(onDisk.body.includes('｜复查：2027-03-01'))

    // 清除 mastery
    const cleared = await updateSectionMeta(dir, { title: '缓存策略', mastery: '' })
    assert.equal(cleared.ok, true)
    assert.equal(cleared.section.mastery, '')
    assert.equal(cleared.section.masteryLabel, '')
    onDisk = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    assert.ok(!onDisk.body.includes('掌握：'))
    assert.ok(onDisk.body.includes('Redis 过期时间设为 300 秒'))

    // 未设置过 mastery 的旧条目回传空值
    const legacyView = await updateSectionMeta(dir, { title: '检索规则', reviewAt: '2027-01-10' })
    assert.equal(legacyView.ok, true)
    assert.equal(legacyView.section.mastery, '')
    assert.equal(legacyView.section.masteryLabel, '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('掌握状态：非法 mastery 被拒绝且不落盘', async () => {
  const dir = setupMemory(['## 缓存策略\n- Redis 过期时间设为 300 秒。'])
  try {
    const before = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    const beforeBody = before.body

    const badId = await updateSectionMeta(dir, { title: '缓存策略', mastery: 'expert' })
    assert.equal(badId.ok, false)
    assert.equal(badId.code, 'INVALID_ARGUMENT')

    const badType = await updateSectionMeta(dir, { title: '缓存策略', mastery: 1 })
    assert.equal(badType.ok, false)
    assert.equal(badType.code, 'INVALID_ARGUMENT')

    const after = readMemory(dir).sections.find((s) => s.title === '缓存策略')
    assert.equal(after.body, beforeBody, '拒绝后落盘正文保持不变')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
