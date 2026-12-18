// 可移植导出/导入测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FORMAT_ID, exportMemory, serializeExport, importMemory } from '../engine/portable.js'
import { MEMORY_FILE, readMemory } from '../engine/store.js'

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

    const bad = await importMemory(s.workspace, { format: 'other/v1', sections: [] })
    assert.equal(bad.ok, false)
    const secret = await importMemory(s.workspace, {
      format: FORMAT_ID,
      sections: [{ title: '密钥', body: 'token: ghp_abcdefghijklmnopqrstuvwxyz123456' }],
    }, { replace: true })
    assert.equal(secret.ok, false)
    assert.equal(readMemory(s.workspace).sections[0].title, '只留一条', '拒绝导入时不应改动原记忆')
  } finally { s.cleanup() }
})