// 遗忘机制：遗忘后只保存哈希；原样重写会被工具拒绝，新结论不受影响。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory } from '../engine/store.js'
import { toolUpdate } from '../engine/actions.js'
import { forgetMemory, isForgotten, readForgotten } from '../engine/forget.js'

test('遗忘：删除条目后记录哈希，原样重写被拒绝', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dfm-forget-'))
  try {
    writeFileSync(join(dir, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n- 目标 验证遗忘。\n\n## 临时口令\n- 旧口令是 abc。\n', 'utf8')
    const memory = readMemory(dir)
    const before = memory.sections.find((section) => section.title === '临时口令')
    assert.ok(before)
    const done = await forgetMemory(dir, '临时口令', memory.revision)
    assert.equal(done.ok, true)
    assert.equal(readMemory(dir).sections.some((section) => section.title === '临时口令'), false)
    assert.equal(readForgotten(dir).items.length, 1)
    assert.equal(isForgotten(dir, '临时口令', before.body), true)

    const again = await toolUpdate(dir, { title: '临时口令', body: before.body, mode: 'upsert' })
    assert.equal(again.ok, false)
    assert.equal(again.code, 'FORGOTTEN')

    const fresh = await toolUpdate(dir, { title: '临时口令', body: '- 新口令是 xyz。', mode: 'upsert' })
    assert.equal(fresh.ok, true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})