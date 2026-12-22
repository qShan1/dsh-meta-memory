// 记忆历史与用户习惯管理：快照生成、差异、回滚、修订冲突与 HTTP 接口。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'
import { readMemory, saveMemory, restoreHistory, replaceAllMemory } from '../engine/store.js'
import { listHistory, readHistorySnapshot, diffMemorySections, pruneHistory, clearHistory } from '../engine/history.js'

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
    assert.ok(afterWrite[0].sectionTitles.includes('决定'), '历史列表摘要携带条目标题用于前端搜索')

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

test('历史快照：同一毫秒内连续保存仍按发生顺序排列', async () => {
  const s = setupWorkspace()
  const realNow = Date.now
  try {
    const fixed = realNow()
    Date.now = () => fixed
    await saveMemory(s.workspace, { title: '决定', body: '- 第一版。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 第二版。', mode: 'upsert' })
    await replaceAllMemory(s.workspace, [{ title: '新条目', body: '- 导入内容。' }], { reason: 'import' })
    const history = listHistory(s.workspace)
    assert.equal(history.length, 2)
    assert.equal(history[0].reason, 'import', '最新快照应稳定排在第一位')
    assert.ok(history[0].time > history[1].time, '快照时间严格递增')
  } finally {
    Date.now = realNow
    s.cleanup()
  }
})

test('历史清理：pruneHistory 按保留天数删除过期快照，clearHistory 清空全部历史但不影响当前记忆', async () => {
  const s = setupWorkspace()
  try {
    await saveMemory(s.workspace, { title: '决定', body: '- 第一版。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 第二版。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 第三版。', mode: 'upsert' })
    assert.equal(listHistory(s.workspace).length, 2)
    assert.equal(pruneHistory(s.workspace, 0, Date.now() + 10 * 86400000), 0, '保留最近 20 份时不按天清理')
    const future = Date.now() + 4 * 86400000
    assert.equal(pruneHistory(s.workspace, 3, future), 2, '4 天后的时间点应清理全部 3 天前的快照')
    assert.equal(listHistory(s.workspace).length, 0)
    await saveMemory(s.workspace, { title: '决定', body: '- 第四版。', mode: 'upsert' })
    assert.equal(listHistory(s.workspace).length, 1)
    assert.equal(clearHistory(s.workspace), 1)
    assert.equal(listHistory(s.workspace).length, 0)
    assert.ok(readMemory(s.workspace).sections[0].body.includes('第四版'), '清空历史不应改动当前记忆正文')
  } finally { s.cleanup() }
})

test('HTTP：历史保留期限、过期清理、/history-clear 清空与已删除工作目录过滤', async () => {
  const s = setupWorkspace()
  try {
    await saveMemory(s.workspace, { title: '决定', body: '- 第一版。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '决定', body: '- 第二版。', mode: 'upsert' })
    const missing = join(s.root, 'deleted-workspace')
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace, workspaces: [{ path: missing }, { path: s.workspace }] })
    plugin.apply(host.ctx, {})

    const hub = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/?scope=hub' })
    assert.equal(hub.status, 200)
    assert.deepEqual(hub.json.projects.map((item) => item.workspace), [s.workspace], '已删除的工作目录不再出现在总控项目列表')

    const settingsRoute = host.routes.get(`${API_PREFIX}/project-settings`)
    const invalid = await callRoute(settingsRoute, { method: 'POST', url: '/x', body: { historyRetentionDays: 5 } })
    assert.equal(invalid.status, 400, '保留期限只接受 0 / 3 / 7 / 30')
    const saved = await callRoute(settingsRoute, { method: 'POST', url: '/x', body: { historyRetentionDays: 3 } })
    assert.equal(saved.status, 200)
    assert.equal(saved.json.projectSettings.historyRetentionDays, 3)

    const historyRoute = host.routes.get(`${API_PREFIX}/history`)
    const before = await callRoute(historyRoute, { url: '/x' })
    assert.equal(before.json.retentionDays, 3)
    assert.equal(before.json.entries.length, 1)
    assert.ok(existsSync(join(s.workspace, '.projectmemory', 'history', `${before.json.entries[0].id}.json`)))
    const snapshotFile = join(s.workspace, '.projectmemory', 'history', `${before.json.entries[0].id}.json`)
    const snapshot = JSON.parse(readFileSync(snapshotFile, 'utf8'))
    snapshot.time = Date.now() - 4 * 86400000
    writeFileSync(snapshotFile, JSON.stringify(snapshot), 'utf8')

    const pruned = await callRoute(historyRoute, { url: '/x' })
    assert.equal(pruned.json.pruned, 1)
    assert.equal(pruned.json.entries.length, 0, '打开历史时按 3 天保留期清理过期快照')

    await saveMemory(s.workspace, { title: '决定', body: '- 第三版。', mode: 'upsert' })
    const withEntry = await callRoute(historyRoute, { url: '/x' })
    assert.equal(withEntry.json.entries.length, 1)
    const clearRoute = host.routes.get(`${API_PREFIX}/history-clear`)
    const wrongMethod = await callRoute(clearRoute, { method: 'GET', url: '/x' })
    assert.equal(wrongMethod.status, 405)
    const cleared = await callRoute(clearRoute, { method: 'POST', url: '/x', body: {} })
    assert.equal(cleared.status, 200)
    assert.equal(cleared.json.ok, true)
    assert.equal(cleared.json.removed, 1)
    const afterClear = await callRoute(historyRoute, { url: '/x' })
    assert.equal(afterClear.json.entries.length, 0)
    assert.ok(readMemory(s.workspace).sections[0].body.includes('第三版'), '清空历史不影响当前记忆')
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