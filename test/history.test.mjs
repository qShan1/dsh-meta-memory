// 记忆历史与用户习惯管理：快照生成、差异、回滚、修订冲突与 HTTP 接口。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'
import { readMemory, saveMemory, restoreHistory, replaceAllMemory } from '../engine/store.js'
import { listHistory, readHistorySnapshot, diffMemorySections } from '../engine/history.js'

function setupWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-history-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('历史快照：写入前保存上一版，可查看差异并回滚，回滚前再次保存当前版本', async () => {
  const s = setupWorkspace()
  try {
    const first = await saveMemory(s.workspace, { title: '决定', body: '- 用 SQLite。', mode: 'upsert' })
    assert.equal(first.ok, true)
    assert.equal(listHistory(s.workspace).length, 0, '首次创建没有旧版本可保存')

    const second = await saveMemory(s.workspace, { title: '决定', body: '- 用 PostgreSQL。', mode: 'upsert' })
    assert.equal(second.ok, true)
    const afterWrite = listHistory(s.workspace)
    assert.equal(afterWrite.length, 1)
    assert.equal(afterWrite[0].reason, 'write')
    assert.equal(afterWrite[0].detail, '决定')

    const afterDelete = await saveMemory(s.workspace, { title: '决定', mode: 'delete' })
    assert.equal(afterDelete.ok, true)
    assert.equal(listHistory(s.workspace).length, 2)
    assert.equal(readMemory(s.workspace).sections.some((item) => item.title === '决定'), false)

    const snapshots = listHistory(s.workspace)
    const oldSnapshot = snapshots[1]
    assert.equal(oldSnapshot.reason, 'write')
    const detail = readHistorySnapshot(s.workspace, oldSnapshot.id)
    assert.ok(detail)
    assert.ok(detail.sections.some((item) => item.title === '决定' && item.body.includes('SQLite')))
    assert.equal(typeof diffMemorySections(readMemory(s.workspace).sections, detail.sections).summary, 'object')

    const restored = await restoreHistory(s.workspace, oldSnapshot.id, readMemory(s.workspace).revision)
    assert.equal(restored.ok, true)
    assert.equal(readMemory(s.workspace).sections.some((item) => item.title === '决定' && item.body.includes('SQLite')), true)
    const afterRestore = listHistory(s.workspace)
    assert.equal(afterRestore[0].reason, 'restore', '回滚前的状态被保存为可撤销快照')
    assert.equal(afterRestore[0].revision, afterDelete.revision)

    const conflict = await restoreHistory(s.workspace, oldSnapshot.id, 'stale-revision')
    assert.equal(conflict.ok, false)
    assert.equal(conflict.code, 'REVISION_CONFLICT')
  } finally { s.cleanup() }
})

test('历史差异：新增、修改、删除分别标注，逐行包含增删内容', async () => {
  const s = setupWorkspace()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标：导出模块。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 用 SQLite。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '接手', body: '- 目标：导出模块并支持筛选。', mode: 'upsert' })
    const snapshot = readHistorySnapshot(s.workspace, listHistory(s.workspace)[0].id)
    const diff = diffMemorySections(readMemory(s.workspace).sections, snapshot.sections)
    assert.equal(diff.summary.added, 0)
    assert.equal(diff.summary.removed, 0)
    assert.equal(diff.summary.changed, 1)
    const changed = diff.entries.find((entry) => entry.title === '接手')
    assert.ok(changed)
    assert.ok(changed.lines.some((line) => line.type === 'add' && line.text.includes('筛选')))
    assert.ok(changed.lines.some((line) => line.type === 'del' && !line.text.includes('筛选')))
  } finally { s.cleanup() }
})

test('全量替换也会保留历史快照；历史目录不污染记忆条目计数', async () => {
  const s = setupWorkspace()
  try {
    await saveMemory(s.workspace, { title: '决定', body: '- 第一版。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 第二版。', mode: 'upsert' })
    const replaced = await replaceAllMemory(s.workspace, [{ title: '新条目', body: '- 导入内容。' }], { reason: 'import' })
    assert.equal(replaced.ok, true)
    assert.equal(listHistory(s.workspace)[0].reason, 'import')
    const memory = readMemory(s.workspace)
    assert.deepEqual(memory.sections.map((item) => item.title), ['新条目'], 'history 目录不会被当作记忆条目读取')
  } finally { s.cleanup() }
})

test('HTTP：/history 列表与差异、/history-restore 回滚、/habits 读取与保存冲突', async () => {
  const s = setupWorkspace()
  const habitsHome = mkdtempSync(join(tmpdir(), 'dfm-habits-'))
  const previousHome = process.env.DSH_META_MEMORY_HOME
  process.env.DSH_META_MEMORY_HOME = habitsHome
  try {
    await saveMemory(s.workspace, { title: '决定', body: '- 第一版。', mode: 'upsert' })
    const second = await saveMemory(s.workspace, { title: '决定', body: '- 第二版。', mode: 'upsert' })
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})

    const list = await callRoute(host.routes.get(`${API_PREFIX}/history`), { url: '/x' })
    assert.equal(list.status, 200)
    assert.equal(list.json.entries.length, 1)
    assert.equal(list.json.entries[0].reason, 'write')

    const detail = await callRoute(host.routes.get(`${API_PREFIX}/history`), { url: `/x?id=${list.json.entries[0].id}` })
    assert.equal(detail.status, 200)
    assert.equal(detail.json.diff.summary.changed, 1)
    assert.ok(detail.json.diff.entries[0].lines.some((line) => line.type === 'add'))

    const restored = await callRoute(host.routes.get(`${API_PREFIX}/history-restore`), {
      method: 'POST',
      url: '/x',
      body: { id: list.json.entries[0].id, expectedRevision: second.revision },
    })
    assert.equal(restored.status, 200)
    assert.equal(restored.json.ok, true)
    assert.equal(readMemory(s.workspace).sections[0].body.includes('第一版'), true)

    const stale = await callRoute(host.routes.get(`${API_PREFIX}/history-restore`), {
      method: 'POST',
      url: '/x',
      body: { id: list.json.entries[0].id, expectedRevision: 'stale' },
    })
    assert.equal(stale.status, 409)
    assert.equal(stale.json.code, 'REVISION_CONFLICT')

    const habitsGet = await callRoute(host.routes.get(`${API_PREFIX}/habits`), { url: '/x' })
    assert.equal(habitsGet.status, 200)
    assert.equal(habitsGet.json.body, '')
    const habitsSave = await callRoute(host.routes.get(`${API_PREFIX}/habits`), {
      method: 'POST',
      url: '/x',
      body: { body: '- 偏好先给结论。', expectedRevision: habitsGet.json.revision },
    })
    assert.equal(habitsSave.status, 200)
    assert.equal(habitsSave.json.body, '- 偏好先给结论。')
    const habitsStale = await callRoute(host.routes.get(`${API_PREFIX}/habits`), {
      method: 'POST',
      url: '/x',
      body: { body: '- 冲突修改。', expectedRevision: habitsGet.json.revision },
    })
    assert.equal(habitsStale.status, 409)
    assert.equal(habitsStale.json.code, 'REVISION_CONFLICT')
    const habitsDelete = await callRoute(host.routes.get(`${API_PREFIX}/habits`), {
      method: 'POST',
      url: '/x',
      body: { mode: 'delete', expectedRevision: habitsSave.json.revision },
    })
    assert.equal(habitsDelete.status, 200)
    assert.equal(habitsDelete.json.body, '')
  } finally {
    if (previousHome === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = previousHome
    rmSync(habitsHome, { recursive: true, force: true })
    s.cleanup()
  }
})