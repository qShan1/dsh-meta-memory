import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readMemory, saveMemory, clearMemoryCache } from '../engine/store.js'
import {
  badEntryReason, detectBadEntries, quarantineEntry, readQuarantine, restoreQuarantined,
} from '../engine/quarantine.js'
import { buildBlockDetailed } from '../plugins/inject.js'
import { toolList, toolRead, toolSearch } from '../engine/actions.js'

test('坏条目隔离：敏感条目被识别并从自动注入、目录、读取、搜索中隔离', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fm-quarantine-'))
  try {
    assert.equal((await saveMemory(root, { title: '项目约定', body: '构建用 npm run build。' })).ok, true)
    // 直接写入分片模拟外部或旧版本留下的敏感条目，绕过写入校验。
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(join(root, '.projectmemory'), { recursive: true })
    writeFileSync(join(root, '.projectmemory', 'bad-secret.md'), '# 坏条目\n\napi_key = sk-abcdefghijklmnopqrstuvwx\n', 'utf8')
    clearMemoryCache()
    const memory = readMemory(root)
    const bad = detectBadEntries(memory)
    assert.ok(bad.some((item) => item.title === '坏条目' && item.reason === 'secret'))
    assert.ok(badEntryReason(memory.sections.find((s) => s.title === '坏条目')) !== null)
    const block = buildBlockDetailed(root, { maxInjectChars: 1000, tools: true })
    assert.equal(block.text.includes('坏条目'), false)
    assert.equal(block.text.includes('sk-abcdef'), false)
    assert.equal(toolList(root).items.some((item) => item.title === '坏条目'), false)
    assert.equal(toolRead(root, { title: '坏条目' }).ok, false)
    const found = toolSearch(root, { query: 'api_key' })
    assert.equal(found.items.some((item) => item.title === '坏条目'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('手动隔离与恢复：隔离后从活动记忆移除，恢复后回到活动记忆', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fm-quarantine-manual-'))
  try {
    await saveMemory(root, { title: '待隔离', body: '这是一条普通记忆正文。' })
    await saveMemory(root, { title: '保留', body: '正常条目保留。' })
    const result = await quarantineEntry(root, '待隔离')
    assert.equal(result.ok, true)
    assert.equal(readMemory(root).sections.some((s) => s.title === '待隔离'), false)
    const stored = readQuarantine(root)
    assert.equal(stored.length, 1)
    assert.equal(stored[0].title, '待隔离')
    const restored = await restoreQuarantined(root, stored[0].id)
    assert.equal(restored.ok, true)
    assert.equal(readMemory(root).sections.some((s) => s.title === '待隔离'), true)
    assert.equal(readQuarantine(root).length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})