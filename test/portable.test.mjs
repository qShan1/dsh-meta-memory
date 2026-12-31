// 可移植导出/导入测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FORMAT_ID, exportMemory, serializeExport, importMemory } from '../engine/portable.js'
import { MEMORY_FILE, readMemory } from '../engine/store.js'
import { recordForgotten } from '../engine/forget.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'meta-memory-portable-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('导出：包含格式标识、文件、revision 与条目', () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标 A\n\n## 决定\n- 用 Markdown\n', 'utf8')
    const data = exportMemory(s.workspace)
    assert.equal(data.format, FORMAT_ID)
    assert.equal(data.file, MEMORY_FILE)
    assert.equal(data.sections.length, 2)
    assert.deepEqual(data.sections.map((x) => x.title), ['接手', '决定'])
    assert.ok(data.revision.length > 0)
    assert.ok(JSON.parse(serializeExport(s.workspace)).sections[1].body.includes('Markdown'))
  } finally { s.cleanup() }
})

test('导入：默认合并，replace 模式整份替换，非法格式拒绝', async () => {
  const s = sandbox()
  try {
    const data = {
      format: FORMAT_ID,
      sections: [
        { title: '接手', body: '- 目标 A' },
        { title: '决定', body: '- 用 Markdown' },
      ],
    }
    const merged = await importMemory(s.workspace, data)
    assert.equal(merged.ok, true, merged.message)
    assert.deepEqual(readMemory(s.workspace).sections.map((x) => x.title), ['接手', '决定'])

    const replaced = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [{ title: '只留一条', body: '- 新内容' }],
    }, { replace: true })
    assert.equal(replaced.ok, true, replaced.message)
    assert.deepEqual(readMemory(s.workspace).sections.map((x) => x.title), ['只留一条'])

    const dup = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [
        { title: '重复', body: '- 第一份' },
        { title: '重复', body: '- 第二份' },
      ],
    })
    assert.equal(dup.ok, false)
    assert.equal(dup.imported, 0)
    assert.match(dup.message, /重复标题/)
    assert.equal(readMemory(s.workspace).sections.some((x) => x.title === '重复'), false, '重复导入被拒时不写入任何条目')

    const dupHandoff = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [
        { title: '接手', body: '- 第一份接手' },
        { title: 'Handoff', body: '- 第二份接手' },
      ],
    })
    assert.equal(dupHandoff.ok, false)
    assert.match(dupHandoff.message, /接手区标题/)

    const bad = await importMemory(s.workspace, { format: 'other/v1', sections: [] })
    assert.equal(bad.ok, false)
    const unknownVersion = await importMemory(s.workspace, {
      format: 'meta-memory/v999',
      sections: [{ title: '不应写入', body: '- 未知格式不应改动当前记忆' }],
    })
    assert.equal(unknownVersion.ok, false)
    assert.equal(readMemory(s.workspace).sections.some((x) => x.title === '不应写入'), false)
    const secret = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [{ title: '密钥', body: 'token: ghp_abcdefghijklmnopqrstuvwxyz123456' }],
    }, { replace: true })
    assert.equal(secret.ok, false)
    assert.equal(readMemory(s.workspace).sections[0].title, '只留一条', '拒绝导入时不应改动原记忆')
  } finally { s.cleanup() }
})

test('导入失败回滚：接手与 Handoff 别名不会误删原接手区', async () => {
  const s = sandbox()
  try {
    const memoryPath = join(s.workspace, MEMORY_FILE)
    const before = '# 项目记忆\n\n## 接手\n- 原接手内容\n'
    writeFileSync(memoryPath, before, 'utf8')
    recordForgotten(s.workspace, '阻断条目', '- 已忘记内容')

    const failed = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [
        { title: 'Handoff', body: '- 导入中的新接手' },
        { title: '阻断条目', body: '- 已忘记内容' },
      ],
    })
    assert.equal(failed.ok, false)
    assert.equal(failed.rolledBack, 1)
    assert.equal(failed.rollbackFailed, 0)
    assert.equal(readFileSync(memoryPath, 'utf8'), before, '失败导入必须恢复原始入口文件')
    assert.deepEqual(readMemory(s.workspace).sections.map((item) => [item.title, item.body]), [['接手', '- 原接手内容']])
  } finally { s.cleanup() }
})

test('导入失败回滚：重复标题分片完整恢复，不只恢复第一份', async () => {
  const s = sandbox()
  try {
    const memoryPath = join(s.workspace, MEMORY_FILE)
    const shardDir = join(s.workspace, '.projectmemory')
    mkdirSync(shardDir, { recursive: true })
    const before = '# 项目记忆\n'
    writeFileSync(memoryPath, before, 'utf8')
    const first = '# 重复条目\n\n- 第一份原文\n'
    const second = '# 重复条目\n\n- 第二份原文\n'
    writeFileSync(join(shardDir, 'duplicate-a.md'), first, 'utf8')
    writeFileSync(join(shardDir, 'duplicate-b.md'), second, 'utf8')
    recordForgotten(s.workspace, '阻断条目', '- 已忘记内容')

    const failed = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [
        { title: '重复条目', body: '- 导入覆盖内容' },
        { title: '阻断条目', body: '- 已忘记内容' },
      ],
    })
    assert.equal(failed.ok, false)
    assert.equal(failed.rolledBack, 1)
    assert.equal(failed.rollbackFailed, 0)
    assert.equal(readFileSync(join(shardDir, 'duplicate-a.md'), 'utf8'), first)
    assert.equal(readFileSync(join(shardDir, 'duplicate-b.md'), 'utf8'), second)
    assert.deepEqual(readMemory(s.workspace).sections.map((item) => [item.title, item.body]), [
      ['重复条目', '- 第一份原文'],
      ['重复条目', '- 第二份原文'],
    ])
  } finally { s.cleanup() }
})
