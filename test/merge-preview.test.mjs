// 合并 dry-run 预览：分组、保留建议、合并草案与确定性指纹；只读，不写记忆库。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory } from '../engine/store.js'
import { buildMergePreview } from '../engine/merge-preview.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-merge-preview-'))
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const duplicateEntries = [
  { title: '部署配置', body: '- 服务默认端口 3000，启动入口是 app.js。\n- 运行日志统一写到 logs 目录下。\n' },
  { title: '部署配置（旧记录）', body: '- 服务默认端口 3000，启动入口是 app.js。\n- 运行日志统一写到 logs 目录下。\n' },
]

const similarEntries = [
  { title: '前端约定', body: '- 组件样式统一走 styles 目录的设计令牌。\n- 列表页分页大小固定为 20 条每页。\n- 颜色主题跟随系统明暗模式切换。\n' },
  { title: '前端约定补充', body: '- 组件样式统一走 styles 目录的设计令牌。\n- 列表页分页大小固定为 20 条每页。\n- 图标资源统一放在 assets 图标目录。\n' },
]

const conflictEntries = [
  { title: '开发配置', body: '- 请求超时时间 30 秒，最多重试 3 次。\n' },
  { title: '生产配置', body: '- 请求超时时间 60 秒，最多重试 3 次。\n' },
]

test('重复条目：高重合度聚成重复组，给出保留目标与合并草案', () => {
  const report = buildMergePreview({ entries: duplicateEntries })
  assert.equal(report.readOnly, true)
  assert.equal(report.summary.duplicate, 1)
  assert.equal(report.summary.similar, 0)
  const group = report.groups.find((item) => item.type === 'duplicate')
  assert.ok(group, '应存在重复分组')
  assert.equal(group.entryIds.length, 2)
  assert.ok(group.suggestedKeep.id !== '')
  assert.ok(group.members.every((member) => typeof member.body === 'string'))
  assert.match(group.mergedDraft, /服务默认端口 3000/)
  assert.match(group.mergedDraft, /运行日志统一写到 logs 目录下/)
})

test('相近条目：中等重合度聚成相近组，草案保留双方独有结论', () => {
  const report = buildMergePreview({ entries: similarEntries })
  assert.equal(report.summary.similar, 1)
  const group = report.groups.find((item) => item.type === 'similar')
  assert.ok(group, '应存在相近分组')
  assert.equal(group.entryIds.length, 2)
  assert.ok(group.overlap >= 0.35 && group.overlap < 0.8)
  assert.match(group.mergedDraft, /颜色主题跟随系统明暗模式切换/)
  assert.match(group.mergedDraft, /图标资源统一放在 assets 图标目录/)
})

test('冲突条目：数值骨架相同但取值不同，识别为冲突组并保留冲突双方原文', () => {
  const report = buildMergePreview({ entries: conflictEntries })
  assert.equal(report.summary.conflict, 1)
  const group = report.groups.find((item) => item.type === 'conflict')
  assert.ok(group, '应存在冲突分组')
  assert.equal(group.conflict.sameEntry, false)
  assert.match(group.conflict.aLine, /30 秒/)
  assert.match(group.conflict.bLine, /60 秒/)
  assert.match(group.conflict.signature, /^[0-9a-f]{16}$/)
  assert.ok(group.notes.length >= 1)
  assert.match(group.mergedDraft, /请求超时时间/)
})

test('空输入：无分组、计数为零，指纹仍稳定生成', () => {
  const report = buildMergePreview({ entries: [] })
  assert.equal(report.entryCount, 0)
  assert.deepEqual(report.groups, [])
  assert.deepEqual(report.summary, { duplicate: 0, similar: 0, conflict: 0, total: 0 })
  assert.match(report.fingerprint, /^[0-9a-f]{40}$/)
  assert.match(report.runId, /^mp-[0-9a-f]{12}$/)
})

test('run 指纹：同输入同指纹，条目换序指纹不变，内容变化指纹改变', () => {
  const first = buildMergePreview({ entries: [...duplicateEntries, ...similarEntries] })
  const reordered = buildMergePreview({ entries: [...similarEntries, ...duplicateEntries] })
  assert.equal(first.runId, reordered.runId)
  assert.equal(first.fingerprint, reordered.fingerprint)

  const changed = buildMergePreview({
    entries: [
      { title: '部署配置', body: '- 服务默认端口 3001，启动入口是 app.js。\n- 运行日志统一写到 logs 目录下。\n' },
      duplicateEntries[1],
    ],
  })
  assert.notEqual(changed.fingerprint, first.fingerprint)
  assert.notEqual(changed.runId, first.runId)

  const empty = buildMergePreview({ entries: [] })
  assert.notEqual(empty.fingerprint, first.fingerprint)
})

test('只读：调用前后记忆文件与分片目录均无变化', () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.root, 'PROJECT_MEMORY.md'), [
      '# 项目记忆',
      '',
      '## 开发配置',
      '',
      '- 请求超时时间 30 秒，最多重试 3 次。',
      '',
      '## 生产配置',
      '',
      '- 请求超时时间 60 秒，最多重试 3 次。',
      '',
    ].join('\n'), 'utf8')
    const memory = readMemory(s.root)

    const snapshot = () => {
      const files = {}
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name)
          const stat = statSync(full)
          if (stat.isDirectory()) walk(full)
          else files[full] = readFileSync(full)
        }
      }
      walk(s.root)
      return files
    }
    const before = snapshot()
    const report = buildMergePreview(memory)
    const after = snapshot()

    assert.equal(report.entryCount, 2)
    assert.equal(Object.keys(after).length, Object.keys(before).length)
    for (const [file, buffer] of Object.entries(before)) {
      assert.ok(existsSync(file), '预览不应删除已有文件')
      assert.ok(after[file].equals(buffer), `文件 ${file} 内容不应变化`)
    }
    assert.equal(report.summary.conflict, 1)
  } finally {
    s.cleanup()
  }
})
