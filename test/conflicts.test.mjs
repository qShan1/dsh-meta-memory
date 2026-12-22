// 冲突处理：保留 A、保留 B、改写合并，带 revision 防覆盖并留下历史快照。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConflict } from '../engine/conflicts.js'
import { readMemory } from '../engine/store.js'
import { reviewMemory } from '../engine/review.js'
import { listHistory } from '../engine/history.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-conflicts-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('冲突处理：同一条目内保留 A，删除 B 并留下历史', async () => {
  const s = sandbox()
  try {
    const a = '- 服务默认端口 3000，启动入口是 app.js。'
    const b = '- 服务默认端口 4000，启动入口是 app.js。'
    writeFileSync(join(s.workspace, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 决定\n\n${a}\n${b}\n`, 'utf8')
    const before = readMemory(s.workspace)
    const conflicts = reviewMemory(before).conflicts
    assert.equal(conflicts.length, 1)
    assert.equal(conflicts[0].sameEntry, true)
    const outcome = await resolveConflict(s.workspace, {
      action: 'keepA',
      aTitle: '决定',
      bTitle: '决定',
      aLine: conflicts[0].aLine,
      bLine: conflicts[0].bLine,
      expectedRevision: before.revision,
    })
    assert.equal(outcome.ok, true, outcome.message)
    const after = readMemory(s.workspace)
    const body = after.sections.find((section) => section.title === '决定')?.body ?? ''
    assert.ok(body.includes('3000'))
    assert.equal(body.includes('4000'), false)
    assert.deepEqual(reviewMemory(after).conflicts, [])
    assert.ok(listHistory(s.workspace).length >= 1, '冲突处理写入应记录历史')
  } finally {
    s.cleanup()
  }
})

test('冲突处理：跨条目改写合并，改写落在 A 并把空的 B 条目删掉', async () => {
  const s = sandbox()
  try {
    const a = '- 请求超时时间 30 秒，最多重试 3 次。'
    const b = '- 请求超时时间 60 秒，最多重试 3 次。'
    writeFileSync(join(s.workspace, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 开发配置\n\n${a}\n\n## 生产配置\n\n${b}\n`, 'utf8')
    const before = readMemory(s.workspace)
    const conflicts = reviewMemory(before).conflicts
    assert.equal(conflicts.length, 1)
    assert.equal(conflicts[0].sameEntry, false)
    const merged = '- 请求超时时间 30 秒（开发）/ 60 秒（生产），最多重试 3 次。'
    const outcome = await resolveConflict(s.workspace, {
      action: 'replace',
      aTitle: conflicts[0].titles[0],
      bTitle: conflicts[0].titles[1],
      aLine: conflicts[0].aLine,
      bLine: conflicts[0].bLine,
      replacement: merged,
      expectedRevision: before.revision,
    })
    assert.equal(outcome.ok, true, outcome.message)
    const after = readMemory(s.workspace)
    assert.ok(after.sections.some((section) => section.title === '开发配置' && section.body.includes('开发') && section.body.includes('生产')))
    assert.equal(after.sections.some((section) => section.title === '生产配置'), false, '只有冲突行的条目清空后应删除')
    assert.deepEqual(reviewMemory(after).conflicts, [])
  } finally {
    s.cleanup()
  }
})

test('冲突处理：过期 revision 被拒绝，不覆盖已经变化的记忆', async () => {
  const s = sandbox()
  try {
    const a = '- 服务默认端口 3000，启动入口是 app.js。'
    const b = '- 服务默认端口 4000，启动入口是 app.js。'
    writeFileSync(join(s.workspace, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 决定\n\n${a}\n${b}\n`, 'utf8')
    const outcome = await resolveConflict(s.workspace, {
      action: 'keepB',
      aTitle: '决定',
      bTitle: '决定',
      aLine: a,
      bLine: b,
      expectedRevision: 'stale-revision',
    })
    assert.equal(outcome.ok, false)
    assert.equal(outcome.code, 'REVISION_CONFLICT')
    const body = readMemory(s.workspace).sections[0].body
    assert.ok(body.includes('3000') && body.includes('4000'), '过期请求不应改动记忆')
  } finally {
    s.cleanup()
  }
})