// 来源链与检索 token 估算测试：创建/修改来源、元信息修改不覆盖来源、遗忘清理、搜索结果估算字段。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SHARD_DIR, readMemory, saveMemory, replaceAllMemory } from '../engine/store.js'
import { forgetMemory } from '../engine/forget.js'
import { updateSectionMeta } from '../engine/section-meta.js'
import { readProvenance, provenanceView, legacyImportProvenance, buildLegacyImportSourceMap, legacySourceFromMap, forgetProvenance, PROVENANCE_FILE } from '../engine/provenance.js'
import { registerOrigins } from '../engine/import-origin.js'
import { readRecycle } from '../engine/recycle.js'
import { purgeRecycleEntry } from '../engine/actions.js'
import { searchMemory, estimateSearchTokens, rebuildIndex } from '../engine/search.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-provenance-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('来源链：首次来源保留，后续修改追加历史，元信息修改不覆盖来源', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '部署端口', body: '- 使用 8787 端口。' }, { source: 'manual' })).ok, true)
    let view = provenanceView(s.workspace, '部署端口')
    assert.equal(view.source, 'manual')
    assert.equal(view.history.length, 1)
    assert.equal(view.history[0].action, 'create')
    assert.ok(view.createdAt > 0)

    assert.equal((await saveMemory(s.workspace, { title: '部署端口', body: '- 使用 9898 端口。' }, { source: 'auto', provenanceAction: 'update' })).ok, true)
    view = provenanceView(s.workspace, '部署端口')
    assert.equal(view.source, 'manual', '首次来源不应被后续自动修改覆盖')
    assert.equal(view.history.length, 2)
    assert.equal(view.history[1].source, 'auto')
    assert.equal(view.history[1].action, 'update')

    assert.equal((await updateSectionMeta(s.workspace, { title: '部署端口', reviewAt: '2027-02-01' })).ok, true)
    view = provenanceView(s.workspace, '部署端口')
    assert.equal(view.source, 'manual')
    assert.equal(view.history.at(-1).source, 'meta')
    assert.equal(view.history.at(-1).action, 'meta')
  } finally { s.cleanup() }
})

test('来源链：导入来源与遗忘清理', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '导入条目', body: '- 来自旧记忆。' }, { source: 'import', provenanceAction: 'import' })).ok, true)
    assert.equal(provenanceView(s.workspace, '导入条目').source, 'import')
    assert.equal(existsSync(join(s.workspace, SHARD_DIR, PROVENANCE_FILE)), true)

    const forgotten = await forgetMemory(s.workspace, '导入条目', readMemory(s.workspace).revision)
    assert.equal(forgotten.ok, true)
    assert.equal(provenanceView(s.workspace, '导入条目'), null)
    assert.deepEqual(readProvenance(s.workspace).entries, {})
  } finally { s.cleanup() }
})

test('来源链：整库替换只为实际变更或新增的条目追加来源记录', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '保留条目', body: '- 内容保持不变。' }, { source: 'manual' })).ok, true)
    assert.equal((await saveMemory(s.workspace, { title: '改写条目', body: '- 旧内容。' }, { source: 'manual' })).ok, true)
    const beforeKeep = provenanceView(s.workspace, '保留条目').history.length
    const beforeEdit = provenanceView(s.workspace, '改写条目').history.length
    const outcome = await replaceAllMemory(s.workspace, [
      { title: '保留条目', body: '- 内容保持不变。' },
      { title: '改写条目', body: '- 新内容。' },
      { title: '新增条目', body: '- 合并后新增。' },
    ], { source: 'merge', provenanceAction: 'update' })
    assert.equal(outcome.ok, true)
    assert.equal(provenanceView(s.workspace, '保留条目').history.length, beforeKeep)
    const edited = provenanceView(s.workspace, '改写条目')
    assert.equal(edited.history.length, beforeEdit + 1)
    assert.equal(edited.history.at(-1).source, 'merge')
    const created = provenanceView(s.workspace, '新增条目')
    assert.equal(created.source, 'merge')
    assert.equal(created.history[0].action, 'create')
  } finally { s.cleanup() }
})

test('来源链：仅写接手区不创建 .projectmemory 目录', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 目标：记录来源。' }, { source: 'manual' })).ok, true)
    assert.equal(existsSync(join(s.workspace, SHARD_DIR)), false)
    assert.equal(readProvenance(s.workspace).entries['接手'], undefined)
  } finally { s.cleanup() }
})

test('来源链：旧导入条目可从 import-origins 回退来源名，彻底删除回收站条目清理来源链', async () => {
  const s = sandbox()
  try {
    const body = '- 来自旧项目的导入条目。'
    const registered = registerOrigins(s.workspace, [{ sourceName: '旧项目记忆备份', sections: [{ title: '旧导入条目', body }] }])
    assert.equal(registered.ok, true)
    assert.equal((await saveMemory(s.workspace, { title: '旧导入条目', body })).ok, true)
    forgetProvenance(s.workspace, '旧导入条目')
    const legacy = legacyImportProvenance(s.workspace, '旧导入条目', readMemory(s.workspace).sections[0].body)
    assert.equal(legacy.source, 'import')
    assert.equal(legacy.sourceName, '旧项目记忆备份')
    assert.equal(legacy.legacy, true)
    const legacyMap = buildLegacyImportSourceMap(s.workspace)
    assert.equal(legacySourceFromMap(legacyMap, '旧导入条目', '正文已被改写')?.sourceName, '旧项目记忆备份')
    assert.equal((await saveMemory(s.workspace, { title: '旧导入条目', body: '- 改写后的正文。' })).ok, true)
    forgetProvenance(s.workspace, '旧导入条目')
    const editedLegacy = legacyImportProvenance(s.workspace, '旧导入条目', readMemory(s.workspace).sections[0].body)
    assert.equal(editedLegacy?.sourceName, '旧项目记忆备份', '条目被改写后仍可按标题回溯旧导入来源')

    assert.equal((await saveMemory(s.workspace, { title: '旧导入条目', mode: 'delete' })).ok, true)
    const recycled = readRecycle(s.workspace).items[0]
    assert.ok(recycled && recycled.id)
    const purged = purgeRecycleEntry(s.workspace, recycled.id)
    assert.equal(purged.ok, true)
    assert.equal(readProvenance(s.workspace).entries['旧导入条目'], undefined)
  } finally { s.cleanup() }
})

test('来源链：特殊标题（__proto__ / constructor）不会污染对象原型或丢失记录', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '__proto__', body: '- 特殊标题条目。' })).ok, true)
    assert.equal((await saveMemory(s.workspace, { title: 'constructor', body: '- 另一个特殊标题。' })).ok, true)
    assert.equal(Object.prototype.source, undefined, '不应污染 Object.prototype')
    assert.equal(provenanceView(s.workspace, '__proto__')?.source, 'manual')
    assert.equal(provenanceView(s.workspace, 'constructor')?.source, 'manual')
    const entries = readProvenance(s.workspace).entries
    assert.equal(Object.hasOwn(entries, '__proto__'), true)
    assert.equal(Object.hasOwn(entries, 'constructor'), true)
  } finally { s.cleanup() }
})

test('检索渐进披露：结果带正文字符数与 token 估算，中英文估算合理', async () => {
  const s = sandbox()
  try {
    const body = '- 记忆检索先展示摘要与 token 估算，展开详情后再读完整正文。Local-first memory search returns excerpts first.'
    assert.equal((await saveMemory(s.workspace, { title: '渐进披露', body })).ok, true)
    rebuildIndex(s.workspace)
    const result = searchMemory(s.workspace, 'token 估算', 5)
    assert.equal(result.items.length, 1)
    const item = result.items[0]
    assert.ok(item.chars > 0)
    assert.ok(item.tokens > 0)
    assert.equal(item.tokens, estimateSearchTokens(readMemory(s.workspace).sections[0].body))
    assert.ok(estimateSearchTokens('中文记忆') > 0)
    assert.ok(estimateSearchTokens('local first memory') > 0)
    assert.equal(estimateSearchTokens(''), 0)
  } finally { s.cleanup() }
})

test('来源链：同一内容从多个来源导入时目录与详情回溯到同一来源', () => {
  const s = sandbox()
  try {
    const body = '- 同一份旧记忆内容。'
    registerOrigins(s.workspace, [{ sourceName: '第一个来源', sections: [{ title: '重复导入条目', body }] }])
    registerOrigins(s.workspace, [{ sourceName: '第二个来源', sections: [{ title: '重复导入条目', body }] }])
    const detail = legacyImportProvenance(s.workspace, '重复导入条目', body)
    const map = buildLegacyImportSourceMap(s.workspace)
    const directory = legacySourceFromMap(map, '重复导入条目', body)
    assert.equal(detail?.sourceName, '第一个来源')
    assert.equal(directory?.sourceName, detail?.sourceName, '目录来源标签与详情一致')
  } finally { s.cleanup() }
})
