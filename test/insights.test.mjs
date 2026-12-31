// 本批新增的记忆引用、复查/替代元信息与相关条目回归测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  applyBoundaryMeta, cleanReviewAt, formatBoundaryMeta, isReviewDue, parseBoundaryMeta,
} from '../engine/boundaries.js'
import { updateSectionMeta } from '../engine/section-meta.js'
import { readMemory } from '../engine/store.js'
import { relatedEntries } from '../engine/search.js'
import { recallFromMemory } from '../engine/recall.js'
import { clearRecallTraces, getRecallTrace, noteRecallTrace } from '../engine/recall-trace.js'

function setupMemory(lines = []) {
  const dir = mkdtempSync(join(tmpdir(), 'dfm-insights-'))
  writeFileSync(join(dir, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 接手\n- 目标 验证新功能。\n\n${lines.join('\n\n')}\n`, 'utf8')
  return dir
}

test('复查日期与替代元信息：格式化、解析、到期判定与旧格式兼容', () => {
  assert.equal(cleanReviewAt('2027/1/5'), '2027-01-05')
  assert.equal(cleanReviewAt('2027-02-30'), '', '不存在的日期不视为有效')
  assert.equal(cleanReviewAt(''), '')
  assert.equal(isReviewDue('2026-12-26', new Date(2026, 11, 26, 12).getTime()), true, '复查当天即视为到期')
  assert.equal(isReviewDue('2026-12-27', new Date(2026, 11, 26, 12).getTime()), false)

  const line = formatBoundaryMeta({ kind: 'decision', appliesTo: '测试环境', reviewAt: '2027-01-15', supersededBy: '新标题', language: 'zh' })
  assert.equal(line, '> 类型：决策｜适用：测试环境｜复查：2027-01-15｜替代：新标题')
  const parsed = parseBoundaryMeta(`${line}\n- 正文`)
  assert.equal(parsed.kind, 'decision')
  assert.equal(parsed.appliesTo, '测试环境')
  assert.equal(parsed.reviewAt, '2027-01-15')
  assert.equal(parsed.supersededBy, '新标题')
  assert.equal(parsed.content, '- 正文')

  const legacy = parseBoundaryMeta('> 类型：决策｜适用：测试环境\n- 正文')
  assert.equal(legacy.reviewAt, '')
  assert.equal(legacy.supersededBy, '')

  const cleared = applyBoundaryMeta(`${line}\n- 正文`, { kind: 'decision', reviewAt: '', supersededBy: '', language: 'zh' })
  assert.equal(cleared.body, '> 类型：决策｜适用：测试环境\n- 正文')
  const invalid = applyBoundaryMeta('- 正文', { kind: 'fact', reviewAt: '2027-99-99' })
  assert.equal(invalid.ok, false, '非法日期拒绝写入')
})

test('条目元信息接口：无分类条目补记为事实，支持设置、清除与 revision 冲突保护', async () => {
  const dir = setupMemory(['## 旧决定\n- 采用方案 A。', '## 新决定\n- 采用方案 B。'])
  try {
    const saved = await updateSectionMeta(dir, { title: '旧决定', reviewAt: '2026-12-26', supersededBy: '新决定' })
    assert.equal(saved.ok, true)
    assert.equal(saved.section.kind, 'fact', '未分类条目首次保存元信息时记为事实')
    assert.equal(saved.section.reviewDue, true)
    assert.equal(saved.section.superseded, true)
    const after = readMemory(dir).sections.find((section) => section.title === '旧决定')
    assert.ok(after.body.startsWith('> 类型：事实｜复查：2026-12-26｜替代：新决定'))

    const stale = await updateSectionMeta(dir, { title: '旧决定', supersededBy: '', expectedRevision: 'stale-rev' })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'REVISION_CONFLICT')

    const self = await updateSectionMeta(dir, { title: '旧决定', supersededBy: '旧决定' })
    assert.equal(self.ok, false)
    assert.equal(self.code, 'INVALID_ARGUMENT')

    const missing = await updateSectionMeta(dir, { title: '不存在', reviewAt: '2027-01-01' })
    assert.equal(missing.ok, false)
    assert.equal(missing.code, 'NOT_FOUND')

    const cleared = await updateSectionMeta(dir, { title: '旧决定', reviewAt: '', supersededBy: '' })
    assert.equal(cleared.ok, true)
    assert.equal(cleared.section.reviewDue, false)
    assert.equal(cleared.section.superseded, false)
    assert.ok(readMemory(dir).sections.find((section) => section.title === '旧决定')?.body.includes('采用方案 A'), '清除元信息后条目仍保留')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('相关条目：只用本地 BM25 返回相关条目并排除自身', () => {
  const dir = setupMemory([
    '## 部署脚本\n- 构建后把静态文件上传到服务器发布目录。',
    '## 上传目录\n- 静态文件构建完成后上传到发布目录 deploy。',
    '## 其他约定\n- 周会固定在周四下午。',
  ])
  try {
    const memory = readMemory(dir)
    const related = relatedEntries(memory, '部署脚本', 3)
    assert.ok(related.length >= 1, '应能找到相关条目')
    assert.equal(related.some((item) => item.title === '部署脚本'), false, '相关条目排除自身')
    assert.equal(related[0].title, '上传目录')
    assert.equal(relatedEntries(memory, '接手', 3).length, 0, '接手区不返回相关条目')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('相关条目：长正文末尾的关键术语也参与关联计算', () => {
  const dir = setupMemory([
    `## 长部署记录\n- ${'通用流水说明 '.repeat(90)}最终回滚命令 deploy-revert --safe。`,
    '## 回滚命令\n- 发布失败时执行 deploy-revert --safe 并确认服务恢复。',
    '## 其他约定\n- 周会固定在周四下午。',
  ])
  try {
    const related = relatedEntries(readMemory(dir), '长部署记录', 3)
    assert.equal(related[0]?.title, '回滚命令', '正文末尾的独特术语应召回相关条目')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('自动召回：跳过被排除、已替代与到期待复查条目，手动检索不受影响', async () => {
  const dir = setupMemory([
    '## 缓存策略\n- Redis 缓存过期时间设为 300 秒，写入后刷新。',
    '## 缓存旧方案\n- Redis 缓存过期时间设为 60 秒，旧版刷新逻辑。',
    '## 缓存替代方案\n- Redis 缓存过期时间设为 120 秒，新版刷新逻辑。',
    '## 缓存到期待复查\n- Redis 缓存过期时间设为 90 秒，等待复查。',
  ])
  try {
    const memory = readMemory(dir)
    const query = 'Redis 缓存过期时间怎么设置'
    const baseline = recallFromMemory(memory, query, 480, '', { now: new Date(2026, 11, 26, 12).getTime() })
    assert.ok(baseline.items.length >= 1, '正常条目应被召回')
    const first = baseline.items[0].title

    const muted = recallFromMemory(memory, query, 480, '', { mutedTitles: [first], now: new Date(2026, 11, 26, 12).getTime() })
    assert.equal(muted.items.some((item) => item.title === first), false, '被排除条目不再自动召回')
    assert.equal(muted.text.includes(first), false)

    // 给旧方案写入替代、给另一条写到期复查日期后，它们都应从自动召回消失。
    const superseded = await updateSectionMeta(dir, { title: '缓存旧方案', supersededBy: '缓存替代方案' })
    const review = await updateSectionMeta(dir, { title: '缓存到期待复查', reviewAt: '2026-12-25' })
    assert.equal(superseded.ok && review.ok, true)
    const changed = recallFromMemory(readMemory(dir), query, 480, '', { now: new Date(2026, 11, 26, 12).getTime() })
    assert.equal(changed.items.some((item) => item.title === '缓存旧方案'), false, '已替代条目不自动召回')
    assert.equal(changed.items.some((item) => item.title === '缓存到期待复查'), false, '到期待复查条目不自动召回')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('本轮召回轨迹：只保留有限条目、不污染原结果、最多保存 60 个会话', () => {
  clearRecallTraces()
  const noted = noteRecallTrace('sess-a', 'E:/demo', {
    reason: 'matched', used: 120,
    items: Array.from({ length: 8 }, (_, index) => ({ title: `条目${index}`, excerpt: '摘录', matched: ['缓存', '过期', 'x', 'y', 'z', 'a', 'b'] })),
    aliases: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  })
  assert.equal(noted.items.length, 5)
  assert.equal(noted.items[0].matched.length, 6)
  assert.equal(noted.aliases.length, 6)
  assert.equal(noteRecallTrace('', 'E:/demo', {}), null, '没有会话 id 不记录')
  for (let i = 0; i < 65; i += 1) noteRecallTrace(`sess-${i}`, 'E:/demo', { reason: 'miss', items: [] })
  assert.equal(getRecallTrace('sess-a'), null, '超过上限后旧轨迹被移除')
  assert.ok(getRecallTrace('sess-64') !== null)
  clearRecallTraces()
  assert.equal(getRecallTrace('sess-64'), null)
})
