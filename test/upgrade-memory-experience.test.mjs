// 1.3.7 记忆体验升级：置顶每轮注入、整理记录可查看/撤销、本轮写入回执与撤销。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'
import { MEMORY_FILE, saveMemory, readMemory, restoreHistory } from '../engine/store.js'
import { readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'
import { previewProjectInjection } from '../plugins/inject.js'
import { clearTidyBaseline, markTidyBaseline, tidyReport } from '../engine/maintenance.js'
import {
  clearRecallTraces, clearSessionWrites, getSessionWrites, noteRecallTrace, noteSessionWrite, noteTurnStart,
} from '../engine/recall-trace.js'

function setup(prefix = 'dfm-137-') {
  const root = mkdtempSync(join(tmpdir(), prefix))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), [
    '# 项目记忆', '',
    '## 接手', '- 目标　导出模块。', '',
    '## 发布规则', '- 发布前必须先跑完整测试，再对比 npm 和 GitHub 双端版本号，不允许只发一端。这条很长，用来验证置顶摘要会按预算截断而不是无限挤占接手区。', '',
    '## 其他条目', '- 其他内容保持不变。', '',
  ].join('\n'), 'utf8')
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('置顶条目：项目设置开关、预算内注入摘要并优先于标题索引', async () => {
  const s = setup()
  try {
    const revision = readMemory(s.workspace).revision
    assert.equal((await updateProjectSettings(s.workspace, { entryPin: { title: '发布规则', revision: 'stale', pinned: true } })).ok, false, '过期版本拒绝置顶')
    assert.equal((await updateProjectSettings(s.workspace, { entryPin: { title: '接手', revision, pinned: true } })).ok, false, '接手区无需置顶')
    const pinned = await updateProjectSettings(s.workspace, { entryPin: { title: '发布规则', revision, pinned: true } })
    assert.equal(pinned.ok, true)
    assert.deepEqual(readProjectSettings(s.workspace).pinnedTitles, ['发布规则'])

    const preview = previewProjectInjection(s.workspace, { enabled: true, inject: true, maxInjectChars: 2000 })
    assert.match(preview.text, /### 置顶/)
    assert.match(preview.text, /「发布规则」/)
    assert.ok(preview.parts.some((part) => part.id === 'pinned' && part.chars > 0), '注入拆解包含置顶条目')
    assert.ok(preview.text.indexOf('### 置顶') < preview.text.indexOf('### 接手'), '置顶摘要排在接手区之前')
    assert.equal(preview.text.includes('## 发布规则'), false)

    const unpinned = await updateProjectSettings(s.workspace, { entryPin: { title: '发布规则', revision, pinned: false } })
    assert.equal(unpinned.ok, true)
    assert.deepEqual(readProjectSettings(s.workspace).pinnedTitles, [])
    const plain = previewProjectInjection(s.workspace, { enabled: true, inject: true, maxInjectChars: 2000 })
    assert.equal(plain.text.includes('### 置顶'), false)
  } finally { s.cleanup() }
})

test('整理记录：记录基线、统计整理后的改动、可回滚并清除记录', async () => {
  const s = setup()
  try {
    const before = readMemory(s.workspace).revision
    const baseline = markTidyBaseline(s.workspace, { now: 1_800_000_000_000 })
    assert.ok(baseline && baseline.id)
    assert.equal(readMemory(s.workspace).revision, before, '记录基线不修改记忆')
    const again = markTidyBaseline(s.workspace)
    assert.equal(again.id, baseline.id, '未改动时复用同一基线')
    assert.equal(tidyReport(s.workspace).changed, 0)

    await saveMemory(s.workspace, { title: '发布规则', body: '- 发布前先跑测试并核对双端。' })
    await saveMemory(s.workspace, { title: '新增整理项', body: '- 新条目。' })
    const report = tidyReport(s.workspace)
    assert.equal(report.changed, 2)
    assert.equal(report.summary.changed, 1)
    assert.equal(report.summary.added, 1)
    assert.ok(report.entries.some((entry) => entry.title === '发布规则' && entry.status === 'changed'))
    assert.ok(report.entries.some((entry) => entry.title === '新增整理项' && entry.status === 'added'))

    const restored = await restoreHistory(s.workspace, report.id, report.revision)
    assert.equal(restored.ok, true)
    assert.equal(readMemory(s.workspace).sections.some((section) => section.title === '新增整理项'), false)
    assert.equal(readMemory(s.workspace).sections.find((section) => section.title === '发布规则').body.includes('双端版本号'), true)
    assert.equal(tidyReport(s.workspace).changed, 0)
    clearTidyBaseline(s.workspace)
    assert.equal(tidyReport(s.workspace), null)
  } finally { s.cleanup() }
})

test('HTTP：/maintenance-report 记录/清除基线，/overview 返回整理记录与置顶标记', async () => {
  const s = setup()
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const mark = await callRoute(host.routes.get(`${API_PREFIX}/maintenance-report`), {
      method: 'POST', url: '/x', body: { action: 'mark' },
    })
    assert.equal(mark.status, 200)
    assert.equal(mark.json.ok, true)
    assert.ok(mark.json.report)
    assert.equal(mark.json.report.changed, 0)

    const revision = readMemory(s.workspace).revision
    await updateProjectSettings(s.workspace, { entryPin: { title: '发布规则', revision, pinned: true } })
    await saveMemory(s.workspace, { title: '发布规则', body: '- 精简后的发布规则。' })
    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(overview.status, 200)
    assert.equal(overview.json.tidyReport.changed, 1)
    assert.equal(overview.json.tree.sections.find((section) => section.title === '发布规则').pinned, true)

    const clear = await callRoute(host.routes.get(`${API_PREFIX}/maintenance-report`), {
      method: 'POST', url: '/x', body: { action: 'clear' },
    })
    assert.equal(clear.status, 200)
    assert.equal(clear.json.report, null)
    const bad = await callRoute(host.routes.get(`${API_PREFIX}/maintenance-report`), {
      method: 'POST', url: '/x', body: { action: 'oops' },
    })
    assert.equal(bad.status, 400)
  } finally { s.cleanup() }
})

test('本轮写入回执：同轮累积、新轮清空；工具写入可撤销最近一次并同步清空回执', async () => {
  const s = setup()
  try {
    clearRecallTraces()
    noteTurnStart('sess-1', s.workspace, 1)
    noteSessionWrite('sess-1', s.workspace, { title: '发布规则', action: 'update', backupId: 'snap-1' })
    noteSessionWrite('sess-1', s.workspace, { title: '新增条目', action: 'add' })
    assert.equal(getSessionWrites('sess-1', s.workspace).length, 2)
    noteTurnStart('sess-1', s.workspace, 1)
    assert.equal(getSessionWrites('sess-1').length, 2, '同一轮保持')
    noteTurnStart('sess-1', s.workspace, 2)
    assert.equal(getSessionWrites('sess-1').length, 0, '新轮清空')
    assert.deepEqual(getSessionWrites('sess-1', 'E:/other'), [], '不同工作区不返回其他项目回执')

    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const exec = { agent: { session: { id: 'main-9', header: { cwd: s.workspace } } } }
    noteTurnStart('main-9', s.workspace, 1)
    const updated = await host.tools.get('meta_memory_update').execute({ title: '发布规则', body: '- 发布前先跑测试并核对双端。' }, exec)
    assert.equal(updated.ok, true)
    assert.ok(updated.backupId, '写入返回写入前快照 id')
    const added = await host.tools.get('meta_memory_update').execute({ title: '临时条目', body: '- 这一步做错了。' }, exec)
    assert.equal(added.ok, true)
    assert.ok(added.backupId)
    noteRecallTrace('main-9', s.workspace, { reason: 'matched', used: 20, items: [{ title: '发布规则', excerpt: '发布前先跑测试', matched: ['发布'] }] })
    const latest = await callRoute(host.routes.get(`${API_PREFIX}/recall-latest`), { url: '/x?session=main-9' })
    assert.equal(latest.status, 200)
    assert.equal(latest.json.writes.length, 2)
    assert.equal(latest.json.writes[0].title, '发布规则')
    assert.equal(latest.json.writes[0].action, 'update')
    assert.equal(latest.json.writes[0].backupId, updated.backupId)
    assert.equal(latest.json.writes[1].title, '临时条目')
    assert.equal(latest.json.writes[1].action, 'add')

    const undo = await callRoute(host.routes.get(`${API_PREFIX}/history-restore`), {
      method: 'POST', url: '/x?session=main-9', body: { id: added.backupId },
    })
    assert.equal(undo.status, 200)
    assert.equal(readMemory(s.workspace).sections.some((section) => section.title === '临时条目'), false)
    assert.equal(readMemory(s.workspace).sections.find((section) => section.title === '发布规则').body.includes('发布前先跑测试并核对双端'), true)
    assert.deepEqual(getSessionWrites('main-9').map((item) => item.title), ['发布规则'], '只移除被撤销的那条回执，保留本轮更早写入')
    const undoFirst = await callRoute(host.routes.get(`${API_PREFIX}/history-restore`), {
      method: 'POST', url: '/x?session=main-9', body: { id: updated.backupId },
    })
    assert.equal(undoFirst.status, 200)
    assert.equal(readMemory(s.workspace).sections.find((section) => section.title === '发布规则').body.includes('双端版本号'), true)
    assert.deepEqual(getSessionWrites('main-9'), [])
    clearSessionWrites('main-9')
    assert.deepEqual(getSessionWrites('main-9'), [])
  } finally {
    clearRecallTraces()
    s.cleanup()
  }
})
