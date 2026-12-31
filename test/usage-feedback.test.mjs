import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withLockSync } from '../engine/fsutil.js'
import {
  recordFeedback,
  readFeedback,
  listFeedback,
  clearFeedback,
  summarizeFeedback,
  FEEDBACK_FILE,
  MAX_ENTRIES,
} from '../engine/usage-feedback.js'
import {
  retentionPercent,
  retentionWithFeedback,
  feedbackHalfLifeDays,
} from '../engine/forgetting.js'

const DAY = 86_400_000
const NOW = 1_800_000_000_000

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-feedback-'))
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('采用/未采用反馈：记录结论、计数与时间，同标题再次反馈累加刷新', () => {
  const s = setup()
  try {
    recordFeedback(s.root, '约定甲', 'adopted', NOW)
    recordFeedback(s.root, '约定乙', 'rejected', NOW + 1000)

    const adopted = readFeedback(s.root, '约定甲')
    assert.equal(adopted.outcome, 'adopted')
    assert.equal(adopted.adoptedCount, 1)
    assert.equal(adopted.rejectedCount, 0)
    assert.equal(adopted.adoptedAt, NOW)
    assert.equal(adopted.rejectedAt, 0)
    assert.equal(adopted.lastAt, NOW)

    const rejected = readFeedback(s.root, '约定乙')
    assert.equal(rejected.outcome, 'rejected')
    assert.equal(rejected.rejectedCount, 1)
    assert.equal(rejected.adoptedCount, 0)
    assert.equal(rejected.rejectedAt, NOW + 1000)

    // 同标题再次采用：计数累加、采用时间与最后时间刷新
    recordFeedback(s.root, '约定甲', 'adopted', NOW + 5000)
    const again = readFeedback(s.root, '约定甲')
    assert.equal(again.adoptedCount, 2)
    assert.equal(again.adoptedAt, NOW + 5000)
    assert.equal(again.lastAt, NOW + 5000)

    // 非法标题或非法结论不落盘，返回 null
    assert.equal(recordFeedback(s.root, '  ', 'adopted', NOW), null)
    assert.equal(recordFeedback(s.root, '约定丙', 'maybe', NOW), null)
    assert.equal(readFeedback(s.root, '不存在'), null)
  } finally {
    s.cleanup()
  }
})

test('反馈条目上限：超出后裁剪最旧记录，新记录保留', () => {
  const s = setup()
  try {
    for (let i = 0; i < MAX_ENTRIES + 5; i += 1) {
      recordFeedback(s.root, `条目${i}`, 'adopted', 1_700_000_000_000 + i)
    }
    const list = listFeedback(s.root)
    assert.equal(list.length, MAX_ENTRIES)
    // 时间最早的 5 条被裁剪
    assert.equal(readFeedback(s.root, '条目0'), null)
    assert.equal(readFeedback(s.root, '条目4'), null)
    assert.ok(readFeedback(s.root, `条目${MAX_ENTRIES + 4}`))
    // 列表按最后反馈时间新到旧
    assert.equal(list[0].title, `条目${MAX_ENTRIES + 4}`)
  } finally {
    s.cleanup()
  }
})

test('原子写与 .bak 回退：主文件损坏时从备份恢复上一版', () => {
  const s = setup()
  try {
    const path = join(s.root, '.projectmemory', FEEDBACK_FILE)
    recordFeedback(s.root, '甲', 'adopted', NOW)
    recordFeedback(s.root, '乙', 'adopted', NOW + 1000)

    // 第二次写入前已把上一版复制为 .bak
    assert.ok(existsSync(`${path}.bak`))
    const bak = JSON.parse(readFileSync(`${path}.bak`, 'utf8'))
    assert.ok(bak.entries['甲'])
    assert.equal(bak.entries['乙'], undefined)

    // 主文件被写坏（截断/非法 JSON），读取回退到 .bak
    writeFileSync(path, '{ 不是合法 json ')
    assert.equal(readFeedback(s.root, '乙'), null)
    const restored = readFeedback(s.root, '甲')
    assert.ok(restored)
    assert.equal(restored.outcome, 'adopted')
  } finally {
    s.cleanup()
  }
})

test('跨进程锁：持锁期间写入超时抛 LOCK_TIMEOUT，释放后可正常记录', () => {
  const s = setup()
  try {
    withLockSync(s.root, () => {
      assert.throws(
        () => recordFeedback(s.root, '被锁住', 'adopted', NOW),
        (error) => error.code === 'LOCK_TIMEOUT',
      )
    })
    const ok = recordFeedback(s.root, '被锁住', 'adopted', NOW)
    assert.ok(ok)
    assert.equal(readFeedback(s.root, '被锁住').outcome, 'adopted')
  } finally {
    s.cleanup()
  }
})

test('clearFeedback：清空全部反馈记录与备份', () => {
  const s = setup()
  try {
    recordFeedback(s.root, '甲', 'adopted', NOW)
    recordFeedback(s.root, '乙', 'rejected', NOW)
    assert.equal(listFeedback(s.root).length, 2)
    clearFeedback(s.root)
    assert.equal(listFeedback(s.root).length, 0)
    assert.equal(existsSync(join(s.root, '.projectmemory', FEEDBACK_FILE)), false)
  } finally {
    s.cleanup()
  }
})

test('采用热力图汇总：近 4 周按天分桶、窗口外忽略、采用与未采用同日分别计数', () => {
  const today = new Date(2026, 0, 15, 12, 0, 0)
  const at = (offsetDays, hour = 10) => new Date(2026, 0, 15 + offsetDays, hour, 0, 0).getTime()

  const entries = [
    { title: '甲', adoptedAt: at(0, 9), rejectedAt: 0, adoptedCount: 3, rejectedCount: 0 },
    { title: '乙', adoptedAt: at(-3, 8), rejectedAt: at(-3, 20), adoptedCount: 1, rejectedCount: 1 },
    { title: '丙', adoptedAt: at(-27, 23), rejectedAt: at(-27, 1), adoptedCount: 1, rejectedCount: 1 },
    { title: '丁', adoptedAt: at(-28, 12), rejectedAt: at(-40, 12), adoptedCount: 1, rejectedCount: 1 }, // 窗口外
    { title: '戊', adoptedAt: 0, rejectedAt: 0, adoptedCount: 0, rejectedCount: 0 },
  ]
  const summary = summarizeFeedback(entries, { now: today.getTime() })

  assert.equal(summary.days, 28)
  assert.equal(summary.weeks, 4)
  assert.equal(summary.cells.length, 28)
  assert.equal(summary.end, '2026-01-15')
  assert.equal(summary.start, '2025-12-19')

  const byDate = new Map(summary.cells.map((cell) => [cell.date, cell]))
  assert.deepEqual(byDate.get('2026-01-15'), { date: '2026-01-15', adopted: 1, rejected: 0, total: 1 })
  assert.deepEqual(byDate.get('2026-01-12'), { date: '2026-01-12', adopted: 1, rejected: 1, total: 2 })
  assert.deepEqual(byDate.get('2025-12-19'), { date: '2025-12-19', adopted: 1, rejected: 1, total: 2 })
  // 窗口外不统计
  const outside = summary.cells.reduce((sum, cell) => sum + cell.total, 0)
  assert.equal(outside, 5)
  assert.equal(summary.totalAdopted, 3)
  assert.equal(summary.totalRejected, 2)
  assert.equal(summary.activeDays, 3)

  // 非数组/非法入参安全兜底
  const empty = summarizeFeedback(null, { now: today.getTime(), days: 7 })
  assert.equal(empty.cells.length, 7)
  assert.equal(empty.weeks, 1)
  assert.equal(empty.totalAdopted + empty.totalRejected, 0)
  assert.equal(empty.activeDays, 0)
  const clamped = summarizeFeedback([], { now: today.getTime(), days: 9999 })
  assert.equal(clamped.days, 365)
  assert.equal(summarizeFeedback([], { days: 0, now: today.getTime() }).cells.length, 1)
})

test('采用热力图汇总：与落盘反馈联动，按最后采用/未采用时间入桶', () => {
  const s = setup()
  try {
    const day1 = new Date(2026, 2, 2, 9, 0, 0).getTime()
    const day2 = new Date(2026, 2, 4, 18, 0, 0).getTime()
    recordFeedback(s.root, '甲', 'adopted', day1)
    recordFeedback(s.root, '丙', 'adopted', day1)
    recordFeedback(s.root, '乙', 'rejected', day2)
    // 甲再次采用：只保留最后一次采用时间，day1 的那次被刷新到 day2
    recordFeedback(s.root, '甲', 'adopted', day2)
    const summary = summarizeFeedback(listFeedback(s.root), { now: new Date(2026, 2, 5, 12).getTime() })
    const byDate = new Map(summary.cells.map((cell) => [cell.date, cell]))
    assert.deepEqual(byDate.get('2026-03-02'), { date: '2026-03-02', adopted: 1, rejected: 0, total: 1 })
    assert.deepEqual(byDate.get('2026-03-04'), { date: '2026-03-04', adopted: 1, rejected: 1, total: 2 })
    assert.equal(summary.totalAdopted, 2)
    assert.equal(summary.totalRejected, 1)
    assert.equal(summary.activeDays, 2)
  } finally {
    s.cleanup()
  }
})

test('遗忘曲线旧调用兼容：不传反馈数据时行为与原版一致', () => {
  assert.equal(retentionPercent(NOW, 'fact', NOW), 100)
  const old = retentionPercent(NOW - 75 * DAY, 'fact', NOW)
  assert.ok(old >= 45 && old <= 55)
  // 旧三参调用与新反馈入口传 null 结果一致
  assert.equal(
    retentionPercent(NOW - 30 * DAY, 'fact', NOW),
    retentionWithFeedback(NOW - 30 * DAY, 'fact', null, NOW),
  )
})

test('遗忘曲线新逻辑：采用后强化并重新起算，未采用只有基础衰减', () => {
  const oldAt = NOW - 100 * DAY
  const base = retentionPercent(oldAt, 'fact', NOW)

  // 采用后衰减时钟从最后采用时间重新起算，强度回到接近满分
  const reinforced = retentionWithFeedback(oldAt, 'fact', { adoptedAt: NOW, adoptedCount: 1 }, NOW)
  assert.equal(reinforced, 100)
  assert.ok(reinforced > base)

  // 只有未采用记录：不强化、不重置起算时间，退化为基础衰减
  const rejected = retentionWithFeedback(oldAt, 'fact', { rejectedAt: NOW, adoptedCount: 0, rejectedCount: 1 }, NOW)
  assert.equal(rejected, base)

  // 多次采用拉长半衰期：同一经过时间，采用 3 次比 1 次剩余强度更高
  const adoptedAt = NOW - 30 * DAY
  const once = retentionWithFeedback(adoptedAt, 'fact', { adoptedAt, adoptedCount: 1 }, NOW)
  const thrice = retentionWithFeedback(adoptedAt, 'fact', { adoptedAt, adoptedCount: 3 }, NOW)
  assert.ok(thrice > once)
  assert.ok(feedbackHalfLifeDays('fact', { adoptedCount: 3 }) > feedbackHalfLifeDays('fact', { adoptedCount: 1 }))
})
