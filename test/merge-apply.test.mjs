// 合并预览写回：单组/多组应用、过期预览拒绝、冲突组拒绝、非法入参拒绝、版本冲突不落盘、历史快照可回滚。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory, restoreHistory, MEMORY_FILE } from '../engine/store.js'
import { listHistory, readHistorySnapshot } from '../engine/history.js'
import { buildMergePreview } from '../engine/merge-preview.js'
import { applyMergePreview } from '../engine/merge-apply.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-merge-apply-'))
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

// 接手区 + 一组重复（标题不同、正文相同）+ 一组相近（两条独有结论）+ 一组数值冲突。
const SEED = [
  ['接手', '- 目标　验证合并写回。'],
  ['端口方案 A', '> 类型：决策\n- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。'],
  ['端口方案 B', '- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。'],
  ['前端约定', '- 组件样式统一走 styles 目录的设计令牌。\n- 列表页分页大小固定为 20 条每页。\n- 颜色主题跟随系统明暗模式切换。'],
  ['前端约定补充', '- 组件样式统一走 styles 目录的设计令牌。\n- 列表页分页大小固定为 20 条每页。\n- 图标资源统一放在 assets 图标目录。'],
  ['开发配置', '- 请求超时时间 30 秒，最多重试 3 次。'],
  ['生产配置', '- 请求超时时间 60 秒，最多重试 3 次。'],
]

function seed(root) {
  const lines = ['# 项目记忆', '']
  for (const [title, body] of SEED) {
    lines.push(`## ${title}`, '', ...body.split('\n'), '')
  }
  writeFileSync(join(root, MEMORY_FILE), lines.join('\n'), 'utf8')
}

/** 遍历工作区全部文件，记录字节，用于校验拒绝路径没有任何落盘。 */
function snapshotFiles(root) {
  const files = {}
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      const stat = statSync(full)
      if (stat.isDirectory()) walk(full)
      else files[full] = readFileSync(full)
    }
  }
  walk(root)
  return files
}

function unchanged(before, after) {
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort())
  for (const [file, buffer] of Object.entries(before)) {
    assert.ok(after[file].equals(buffer), `文件 ${file} 不应被改动`)
  }
}

test('单组应用：保留目标换成草案、其余成员删除，原有元信息行保留，返回新 revision', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const dup = preview.groups.find((group) => group.type === 'duplicate')
    assert.ok(dup, '应存在重复分组')

    const result = await applyMergePreview(s.root, {
      runId: preview.runId,
      groupIds: [dup.id],
      expectedRevision: memory.revision,
    })
    assert.equal(result.ok, true)
    assert.deepEqual(result.appliedGroupIds, [dup.id])
    assert.deepEqual(result.keptTitles, [dup.suggestedKeep.title])
    const removed = dup.members.map((member) => member.title).filter((title) => title !== dup.suggestedKeep.title)
    assert.deepEqual(result.removedTitles, removed)
    assert.ok(typeof result.revision === 'string' && result.revision !== '' && result.revision !== memory.revision)

    const next = readMemory(s.root)
    const titles = next.sections.map((section) => section.title)
    for (const title of removed) assert.equal(titles.includes(title), false, `成员「${title}」应被删除`)
    const kept = next.sections.find((section) => section.title === dup.suggestedKeep.title)
    assert.ok(kept, '保留目标条目仍在')
    assert.ok(kept.body.startsWith('> 类型：决策'), '保留条目原有首行元信息不能丢')
    assert.ok(kept.body.includes('8080'), '草案内容应落到保留目标')
    // 未参与本次合并的条目保持原样
    assert.ok(titles.includes('前端约定'))
    assert.ok(titles.includes('开发配置'))
  } finally {
    s.cleanup()
  }
})

test('多组勾选：重复组与相近组在一次调用内合并，双方独有结论都进入保留条目', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const duplicate = preview.groups.find((group) => group.type === 'duplicate')
    const similar = preview.groups.find((group) => group.type === 'similar')
    assert.ok(duplicate && similar)

    const result = await applyMergePreview(s.root, {
      runId: preview.runId,
      groupIds: [duplicate.id, similar.id],
      expectedRevision: memory.revision,
    })
    assert.equal(result.ok, true)
    assert.equal(result.appliedGroupIds.length, 2)
    assert.deepEqual([...result.keptTitles].sort(), [duplicate.suggestedKeep.title, similar.suggestedKeep.title].sort())
    assert.equal(result.removedTitles.length, 2)

    const next = readMemory(s.root)
    const titles = next.sections.map((section) => section.title)
    for (const group of [duplicate, similar]) {
      for (const member of group.members) {
        if (member.title !== group.suggestedKeep.title) assert.equal(titles.includes(member.title), false)
      }
    }
    const simKeep = next.sections.find((section) => section.title === similar.suggestedKeep.title)
    assert.ok(simKeep.body.includes('颜色主题跟随系统明暗模式切换'))
    assert.ok(simKeep.body.includes('图标资源统一放在 assets 图标目录'))
  } finally {
    s.cleanup()
  }
})

test('runId 不匹配或缺失：STALE_PREVIEW，记忆文件字节不变', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const dup = preview.groups.find((group) => group.type === 'duplicate')
    const before = snapshotFiles(s.root)

    const stale = await applyMergePreview(s.root, {
      runId: 'mp-000000000000',
      groupIds: [dup.id],
      expectedRevision: memory.revision,
    })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'STALE_PREVIEW')
    unchanged(before, snapshotFiles(s.root))

    const missing = await applyMergePreview(s.root, { groupIds: [dup.id], expectedRevision: memory.revision })
    assert.equal(missing.ok, false)
    assert.equal(missing.code, 'STALE_PREVIEW')
    unchanged(before, snapshotFiles(s.root))
  } finally {
    s.cleanup()
  }
})

test('选中冲突组：CONFLICT_REQUIRES_REVIEW，不自动合并、记忆不变', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const conflict = preview.groups.find((group) => group.type === 'conflict')
    assert.ok(conflict)
    const before = snapshotFiles(s.root)

    const result = await applyMergePreview(s.root, {
      runId: preview.runId,
      groupIds: [conflict.id],
      expectedRevision: memory.revision,
    })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'CONFLICT_REQUIRES_REVIEW')
    unchanged(before, snapshotFiles(s.root))
  } finally {
    s.cleanup()
  }
})

test('groupIds 非法：未知 id、重复、空数组、非数组均拒绝，记忆不变', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const dup = preview.groups.find((group) => group.type === 'duplicate')
    const before = snapshotFiles(s.root)

    const unknown = await applyMergePreview(s.root, { runId: preview.runId, groupIds: ['not-a-group'], expectedRevision: memory.revision })
    assert.equal(unknown.ok, false)
    assert.equal(unknown.code, 'INVALID_GROUP')

    const duplicated = await applyMergePreview(s.root, { runId: preview.runId, groupIds: [dup.id, dup.id], expectedRevision: memory.revision })
    assert.equal(duplicated.ok, false)
    assert.equal(duplicated.code, 'INVALID_GROUP')

    const empty = await applyMergePreview(s.root, { runId: preview.runId, groupIds: [], expectedRevision: memory.revision })
    assert.equal(empty.ok, false)
    assert.equal(empty.code, 'INVALID_GROUP')

    const notArray = await applyMergePreview(s.root, { runId: preview.runId, groupIds: dup.id, expectedRevision: memory.revision })
    assert.equal(notArray.ok, false)
    assert.equal(notArray.code, 'INVALID_GROUP')

    unchanged(before, snapshotFiles(s.root))
  } finally {
    s.cleanup()
  }
})

test('expectedRevision 不匹配：REVISION_CONFLICT，不落盘', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const dup = preview.groups.find((group) => group.type === 'duplicate')
    const before = snapshotFiles(s.root)

    const result = await applyMergePreview(s.root, {
      runId: preview.runId,
      groupIds: [dup.id],
      expectedRevision: 'stale-revision',
    })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'REVISION_CONFLICT')
    assert.equal(result.currentRevision, memory.revision)
    unchanged(before, snapshotFiles(s.root))
  } finally {
    s.cleanup()
  }
})

test('写前记录整库历史快照，可按现有历史 API 回滚恢复原状', async () => {
  const s = sandbox()
  try {
    seed(s.root)
    const memory = readMemory(s.root)
    const preview = buildMergePreview(memory)
    const dup = preview.groups.find((group) => group.type === 'duplicate')
    const similar = preview.groups.find((group) => group.type === 'similar')

    const applied = await applyMergePreview(s.root, {
      runId: preview.runId,
      groupIds: [dup.id, similar.id],
      expectedRevision: memory.revision,
    })
    assert.equal(applied.ok, true)

    const history = listHistory(s.root)
    assert.ok(history.length >= 1, '写前应留下历史快照')
    assert.equal(history[0].reason, 'merge-apply')
    const snapshot = readHistorySnapshot(s.root, history[0].id)
    assert.ok(snapshot, '快照应可读回')
    const beforeTitles = new Set(snapshot.sections.map((section) => section.title))
    assert.ok(beforeTitles.has('端口方案 B'))
    assert.ok(beforeTitles.has('前端约定补充'))

    const restored = await restoreHistory(s.root, history[0].id, readMemory(s.root).revision)
    assert.equal(restored.ok, true)
    const after = readMemory(s.root)
    const afterTitles = after.sections.map((section) => section.title)
    assert.ok(afterTitles.includes('端口方案 B'), '回滚后被删条目恢复')
    assert.ok(afterTitles.includes('前端约定补充'))
    const keepA = after.sections.find((section) => section.title === '端口方案 A')
    assert.ok(keepA.body.includes('8080'))
  } finally {
    s.cleanup()
  }
})
