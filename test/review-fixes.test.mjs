// 审阅修复回归：崩溃 journal 恢复、护栏状态损坏识别、合并导入回滚、配置枚举收敛。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory, replaceAllMemory, saveMemory } from '../engine/store.js'
import { recoverJournal, writeJournal, journalPathOf } from '../engine/journal.js'
import { readWriteState, writeStatePath } from '../engine/write-state.js'
import { importMemory } from '../engine/portable.js'
import { forgetMemory } from '../engine/forget.js'
import { Config, CONFIG_FIELDS } from '../engine/config-schema.js'
import { sha1, SHARD_DIR, MEMORY_FILE } from '../engine/format.js'

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mm-fixes-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('崩溃恢复：migrate journal 未提交时删除新建孤儿分片，已提交时只清 journal', async t => {
  const root = workspace(t)
  const legacy = '# 项目记忆\n\n## 主题甲\n- 内容甲。\n\n## 主题乙\n- 内容乙。\n'
  writeFileSync(join(root, MEMORY_FILE), legacy, 'utf8')
  const dir = join(root, SHARD_DIR)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'orphan.md'), '## 主题甲\n- 内容甲。\n', 'utf8')
  writeJournal(root, { op: 'migrate', legacyRevision: sha1(legacy), files: ['orphan.md'], created: ['orphan.md'] })
  const rolled = recoverJournal(root)
  assert.equal(rolled.action, 'rolled-back')
  assert.equal(existsSync(join(dir, 'orphan.md')), false, '未提交的孤儿分片被删除')
  assert.equal(existsSync(journalPathOf(root)), false, 'journal 已清理')
  const memory = readMemory(root)
  assert.equal(memory.sections.filter((section) => section.title === '主题甲').length, 1, '不会出现重复条目')

  writeFileSync(join(dir, 'kept.md'), '## 主题甲\n- 内容甲。\n', 'utf8')
  writeFileSync(join(root, MEMORY_FILE), '# 项目记忆\n\n- 交接：已迁移\n', 'utf8')
  writeJournal(root, { op: 'migrate', legacyRevision: sha1(legacy), files: ['kept.md'], created: ['kept.md'] })
  const done = recoverJournal(root)
  assert.equal(done.action, 'completed')
  assert.equal(existsSync(join(dir, 'kept.md')), true, '已提交的分片保留')
  assert.equal(existsSync(journalPathOf(root)), false)
})

test('崩溃恢复：replace journal 未提交时恢复旧分片与旧入口', async t => {
  const root = workspace(t)
  await saveMemory(root, { title: '零', body: '- 先写一条触发多文件。\n' })
  await saveMemory(root, { title: '甲', body: '- 原始内容。\n' })
  const dir = join(root, SHARD_DIR)
  const shard = readdirSync(dir).find((name) => name.endsWith('.md') && name !== 'x')
  assert.ok(shard, '存在分片文件')
  const oldShard = readFileSync(join(dir, shard), 'utf8')
  const oldRoot = readFileSync(join(root, MEMORY_FILE), 'utf8')
  writeFileSync(join(dir, shard), '## 被半写的新内容\n- 坏的。\n', 'utf8')
  writeFileSync(join(root, MEMORY_FILE), '半写的新入口\n', 'utf8')
  writeJournal(root, {
    op: 'replace', token: 'abcd1234', prevRoot: oldRoot, nextRoot: sha1('不存在的新入口'),
    backups: [{ name: shard, text: oldShard }], created: [], moved: [],
  })
  const result = recoverJournal(root)
  assert.equal(result.action, 'rolled-back')
  assert.equal(readFileSync(join(dir, shard), 'utf8'), oldShard, '旧分片内容恢复')
  assert.equal(readFileSync(join(root, MEMORY_FILE), 'utf8'), oldRoot, '旧入口恢复')
  assert.equal(existsSync(journalPathOf(root)), false)

  // 已提交的 replace：入口已是目标内容，只清理暂存旧分片
  const nextRoot = '# 新入口\n'
  writeFileSync(join(root, MEMORY_FILE), nextRoot, 'utf8')
  writeJournal(root, {
    op: 'replace', token: 'abcd1234', prevRoot: oldRoot, nextRoot: sha1(nextRoot),
    backups: [], created: [], moved: [shard],
  })
  const committed = recoverJournal(root)
  assert.equal(committed.action, 'completed')
  assert.equal(readFileSync(join(root, MEMORY_FILE), 'utf8'), nextRoot)
})

test('护栏：状态文件损坏时拦截无 expectedRevision 写入，显式 revision 可恢复', async t => {
  const root = workspace(t)
  const first = await saveMemory(root, { title: '主题', body: '- 第一条内容。\n' })
  assert.equal(first.ok, true)
  await saveMemory(root, { title: '主题二', body: '- 第二条内容。\n' })
  writeFileSync(writeStatePath(root), '{坏掉的 json', 'utf8')
  writeFileSync(`${writeStatePath(root)}.bak`, '{也坏了', 'utf8')
  const state = readWriteState(root)
  assert.equal(state.corrupt, true, '识别为损坏而非旧项目无状态')
  const blocked = await saveMemory(root, { title: '主题三', body: '- 第三条内容。\n' })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'REVISION_CONFLICT')
  assert.match(blocked.message, /损坏/)
  const current = readMemory(root).revision
  const allowed = await saveMemory(root, { title: '主题三', body: '- 第三条内容。\n', expectedRevision: current })
  assert.equal(allowed.ok, true, '显式携带最新 revision 时允许恢复写入')
  assert.equal(readWriteState(root).corrupt, false)
})

test('合并导入：中途条目失败时回滚已写入的条目', async t => {
  const root = workspace(t)
  await saveMemory(root, { title: '旧条目', body: '- 旧内容。\n' })
  await saveMemory(root, { title: '临时口令', body: '- 旧口令是 abc。\n' })
  const forgot = await forgetMemory(root, '临时口令')
  assert.equal(forgot.ok, true)
  const result = await importMemory(root, {
    format: 'meta-memory/v2',
    sections: [
      { title: '新条目', body: '- 新内容。\n' },
      { title: '临时口令', body: '- 旧口令是 abc。\n' },
    ],
  })
  assert.equal(result.ok, false)
  assert.equal(result.imported, 0)
  assert.equal(result.rolledBack, 1)
  const memory = readMemory(root)
  assert.equal(memory.sections.some((section) => section.title === '新条目'), false, '失败后已写入的新条目被回滚')
  assert.equal(memory.sections.some((section) => section.title === '旧条目'), true)
})

test('配置 schema：枚举字段非法值回退默认，旧 embeddingMode 归一', () => {
  assert.ok(CONFIG_FIELDS.includes('embeddingMode'))
  const value = Config['~standard'].validate({
    subagentMode: 'evil',
    embeddingMode: 'ollama',
    rerankMode: 'bogus',
    ollamaUrl: 'http://127.0.0.1:11434/' + 'a'.repeat(600),
  }).value
  const get = (v) => (v !== null && typeof v === 'object' && typeof v.get === 'function' ? v.get() : v)
  assert.equal(get(value.subagentMode), 'readonly')
  assert.equal(get(value.embeddingMode), 'local')
  assert.equal(get(value.rerankMode), 'off')
  assert.equal(get(value.ollamaUrl).length, 500)
  const explicit = Config['~standard'].validate({ embeddingMode: 'openai', rerankMode: 'dashscope' }).value
  assert.equal(get(explicit.embeddingMode), 'openai')
  assert.equal(get(explicit.rerankMode), 'dashscope')
})

test('全量替换：写前 journal 清理后无残留', async t => {
  const root = workspace(t)
  await saveMemory(root, { title: '甲', body: '- 内容甲。\n' })
  const out = await replaceAllMemory(root, [{ title: '乙', body: '- 内容乙。\n' }])
  assert.equal(out.ok, true)
  assert.equal(existsSync(journalPathOf(root)), false)
  const memory = readMemory(root)
  assert.deepEqual(memory.sections.map((section) => section.title), ['乙'])
})

test('护栏：.projectmemory 被同名文件占用时按无状态处理，不误判为状态损坏', t => {
  const root = workspace(t)
  writeFileSync(join(root, SHARD_DIR), '挡住目录', 'utf8')
  const state = readWriteState(root)
  assert.equal(state.corrupt, false)
  assert.equal(state.revision, '')
})
