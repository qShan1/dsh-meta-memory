// 回收站：删除进回收站、恢复、同标题保护、彻底删除与损坏文件兜底。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory, saveMemory } from '../engine/store.js'
import { readRecycle } from '../engine/recycle.js'
import { restoreRecycleEntry, purgeRecycleEntry } from '../engine/actions.js'

function setupMemory(lines = []) {
  const dir = mkdtempSync(join(tmpdir(), 'dfm-recycle-'))
  writeFileSync(join(dir, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 接手\n- 目标 验证回收站。\n\n${lines.join('\n\n')}\n`, 'utf8')
  return dir
}

test('回收站：删除条目后记录正文，可恢复且恢复后从回收站移除', async () => {
  const dir = setupMemory(['## 待删条目\n- 这条以后可能还要用。'])
  try {
    const deleted = await saveMemory(dir, { title: '待删条目', mode: 'delete' })
    assert.equal(deleted.ok, true)
    assert.equal(deleted.recycled, true)
    assert.equal(readMemory(dir).sections.some((s) => s.title === '待删条目'), false)
    const bin = readRecycle(dir)
    assert.equal(bin.ok, true)
    assert.equal(bin.items.length, 1)
    assert.equal(bin.items[0].title, '待删条目')
    assert.match(bin.items[0].body, /这条以后可能还要用/)

    const restored = await restoreRecycleEntry(dir, { id: bin.items[0].id })
    assert.equal(restored.ok, true)
    assert.equal(readMemory(dir).sections.some((s) => s.title === '待删条目'), true)
    assert.equal(readRecycle(dir).items.length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('回收站：同标题已存在时拒绝恢复，彻底删除后不可再恢复', async () => {
  const dir = setupMemory(['## 同名条目\n- 旧内容。'])
  try {
    await saveMemory(dir, { title: '同名条目', mode: 'delete' })
    const item = readRecycle(dir).items[0]
    await saveMemory(dir, { title: '同名条目', body: '- 新内容。', mode: 'upsert' })
    const conflict = await restoreRecycleEntry(dir, { id: item.id })
    assert.equal(conflict.ok, false)
    assert.equal(conflict.code, 'TITLE_EXISTS')
    assert.equal(readRecycle(dir).items.length, 1, '恢复失败不移出回收站')

    const purged = purgeRecycleEntry(dir, item.id)
    assert.equal(purged.ok, true)
    assert.equal(readRecycle(dir).items.length, 0)
    const missing = await restoreRecycleEntry(dir, { id: item.id })
    assert.equal(missing.ok, false)
    assert.equal(missing.code, 'NOT_FOUND')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('回收站：损坏文件按空列表处理；重复删除相同内容不重复堆积', async () => {
  const dir = setupMemory(['## 重复条目\n- 同样内容。'])
  try {
    const first = await saveMemory(dir, { title: '重复条目', mode: 'delete' })
    assert.equal(first.ok, true)
    await saveMemory(dir, { title: '重复条目', body: '- 同样内容。', mode: 'upsert' })
    await saveMemory(dir, { title: '重复条目', mode: 'delete' })
    assert.equal(readRecycle(dir).items.length, 1)

    writeFileSync(join(dir, '.projectmemory', 'recycle.json'), '{bad json', 'utf8')
    const broken = readRecycle(dir)
    assert.equal(broken.ok, false)
    assert.deepEqual(broken.items, [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('回收站：主文件损坏时回退到最近有效备份', async () => {
  const dir = setupMemory(['## 可恢复条目\n- 这条记录需要保留。', '## 另一个条目\n- 用于生成回收站备份。'])
  try {
    await saveMemory(dir, { title: '可恢复条目', mode: 'delete' })
    const first = readRecycle(dir)
    assert.equal(first.ok, true)
    await saveMemory(dir, { title: '另一个条目', mode: 'delete' })
    const current = readRecycle(dir)
    assert.equal(current.ok, true)
    assert.equal(current.items.length, 2)

    writeFileSync(join(dir, '.projectmemory', 'recycle.json'), '{ broken primary', 'utf8')
    const recovered = readRecycle(dir)
    assert.equal(recovered.ok, true)
    assert.equal(recovered.recovered, true)
    assert.equal(recovered.items.length, 1)
    assert.equal(recovered.items[0].title, '可恢复条目')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
