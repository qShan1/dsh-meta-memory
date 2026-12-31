// 引擎测试：单文件存储（解析/写入/删除/锁）、检索、敏感信息拦截。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, unlinkSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MEMORY_FILE, readMemory, getSection, parseSections, upsertSection, deleteSection, saveMemory, scanSecrets, redactLocalPaths, shardNameOf,
} from '../engine/store.js'
import { lockPathOf } from '../engine/fsutil.js'
import { searchMemory, termsOf } from '../engine/search.js'
import { reviewMemory } from '../engine/review.js'
import { resolveConfig } from '../engine/config.js'
import { workspaceKey, isDshProfileDir } from '../engine/host.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-engine-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const SAMPLE = [
  '# 项目记忆',
  '',
  '## 接手',
  '- 目标　v1.2 导出模块完成，等验收。',
  '- 下一步　从 `src/export.js` 入手改分页参数，预期导出 200 行不报错。',
  '',
  '## 高价值排错',
  '- robocopy 跨盘复制遇 EPERM：改用 `/MIR` 并先关闭目标句柄。',
  '',
  '## 决定',
  '- 数据库选用 SQLite，不引 ORM，查询集中在 `repo.ts`。',
  '',
].join('\n')

test('存储：解析两级标题外的内容忽略，条目行数准确', () => {
  const sections = parseSections(SAMPLE)
  assert.deepEqual(sections.map((s) => s.title), ['接手', '高价值排错', '决定'])
  assert.equal(sections[0].lines, 2)
})

test('存储：代码围栏里的二级标题不会拆分条目，更新和删除边界正确', () => {
  const text = [
    '# 项目记忆',
    '',
    '## 决定',
    '',
    '```md',
    '## 这不是条目',
    '```',
    '- 正文仍属于决定。',
    '',
    '~~~text',
    '## 波浪号里的标题',
    '~~~',
    '',
    '## 下一步',
    '- 继续验收。',
  ].join('\n')
  const parsed = parseSections(text)
  assert.deepEqual(parsed.map((section) => section.title), ['决定', '下一步'])
  assert.match(parsed[0].body, /## 这不是条目/)
  assert.match(parsed[0].body, /## 波浪号里的标题/)

  const updated = upsertSection(text, '决定', '- 已更新。')
  assert.deepEqual(parseSections(updated).map((section) => section.title), ['决定', '下一步'])
  assert.equal(parseSections(updated)[0].body, '- 已更新。')
  const deleted = deleteSection(text, '决定')
  assert.deepEqual(parseSections(deleted).map((section) => section.title), ['下一步'])
})

test('写入：新建文件、追加条目、替换条目都保留其他内容', () => {
  let text = upsertSection('', '接手', '- 目标　跑通导出')
  text = upsertSection(text, '决定', '- 用 SQLite')
  text = upsertSection(text, '接手', '- 目标　导出已完成')
  const sections = parseSections(text)
  assert.deepEqual(sections.map((s) => s.title), ['接手', '决定'])
  assert.ok(sections[0].body.includes('导出已完成'))
  assert.ok(text.startsWith('# 项目记忆'))
})

test('删除：删掉目标条目并收拢空行，其余不动', () => {
  const text = deleteSection(SAMPLE, '高价值排错')
  const titles = parseSections(text).map((s) => s.title)
  assert.deepEqual(titles, ['接手', '决定'])
  assert.equal(text.includes('robocopy'), false)
})

test('saveMemory：新建 → 更新 → 删除，全程只写 PROJECT_MEMORY.md', async () => {
  const s = sandbox()
  try {
    assert.equal(MEMORY_FILE, 'PROJECT_MEMORY.md')
    const add = await saveMemory(s.workspace, { title: '接手', body: '- 目标　跑通导出' })
    assert.equal(add.ok, true, add.message)
    assert.equal(add.created, true)
    assert.ok(add.revision.length > 0)
    assert.ok(readFileSync(join(s.workspace, MEMORY_FILE), 'utf8').includes('跑通导出'))
    const upd = await saveMemory(s.workspace, { title: '决定', body: '- 用 SQLite' })
    assert.equal(upd.ok, true)
    assert.equal(upd.created, true)
    const again = await saveMemory(s.workspace, { title: '决定', body: '- 用 SQLite 和 FTS' })
    assert.equal(again.created, false)
    assert.equal(readMemory(s.workspace).sections.length, 2)
    const del = await saveMemory(s.workspace, { title: '接手', mode: 'delete' })
    assert.equal(del.ok, true)
    assert.equal(del.removed, true)
    assert.deepEqual(readMemory(s.workspace).sections.map((x) => x.title), ['决定'])
    const handoffAlias = await saveMemory(s.workspace, { title: 'Handoff', body: '- 目标　恢复入口' })
    assert.equal(handoffAlias.ok, true)
    const deleteAlias = await saveMemory(s.workspace, { title: 'Handoff', mode: 'delete' })
    assert.equal(deleteAlias.ok, true)
    assert.equal(readMemory(s.workspace).sections.some((x) => x.title === '接手' || x.title === 'Handoff'), false)
    const miss = await saveMemory(s.workspace, { title: '没有', mode: 'delete' })
    assert.equal(miss.ok, false)
  } finally { s.cleanup() }
})

test('saveMemory：空内容、超长与敏感信息都返回人话 ok:false', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '', body: 'x' })).ok, false)
    assert.equal((await saveMemory(s.workspace, { title: 'x', body: '   ' })).ok, false)
    assert.equal((await saveMemory(s.workspace, { title: 'x', body: 'a'.repeat(8001) })).ok, false)
    const secret = await saveMemory(s.workspace, { title: '配置', body: 'api_key = sk-abcdefghijklmnopqrstuvwx' })
    assert.equal(secret.ok, false)
    assert.ok(secret.message.includes('密钥'))
    assert.equal(readMemory(s.workspace).exists, false, '被拒的写入不应留下文件')
    assert.equal(scanSecrets('服务地址 192.168.1.20').includes('内网地址'), true)
    assert.deepEqual(scanSecrets('普通结论：改用 pnpm。'), [])
  } finally { s.cleanup() }
})

test('append：向已有条目追加正文并保留原内容；缺条目、超限、敏感信息都拒绝', async () => {
  const s = sandbox()
  try {
    const added = await saveMemory(s.workspace, { title: '决定', body: '- 用 SQLite' })
    assert.equal(added.ok, true)
    const appended = await saveMemory(s.workspace, { title: '决定', mode: 'append', body: '- 查询集中在 `repo.ts`' })
    assert.equal(appended.ok, true, appended.message)
    assert.equal(appended.mode, 'append')
    assert.equal(appended.created, false)
    assert.ok(appended.message.includes('已追加'))
    assert.equal(readMemory(s.workspace).sections.find((x) => x.title === '决定')?.body, '- 用 SQLite\n- 查询集中在 `repo.ts`')

    const handoffAdded = await saveMemory(s.workspace, { title: '接手', body: '- 目标　完成导出' })
    assert.equal(handoffAdded.ok, true)
    const handoffAppended = await saveMemory(s.workspace, { title: '接手', mode: 'append', body: '- 下一步　改分页' })
    assert.equal(handoffAppended.ok, true)
    assert.equal(readMemory(s.workspace).sections.find((x) => x.title === '接手')?.body, '- 目标　完成导出\n- 下一步　改分页')

    const before = readMemory(s.workspace).revision
    const missing = await saveMemory(s.workspace, { title: '不存在', mode: 'append', body: '- 不应新建' })
    assert.equal(missing.ok, false)
    assert.ok(missing.message.includes('不能追加'))
    assert.equal(readMemory(s.workspace).sections.some((x) => x.title === '不存在'), false)
    const empty = await saveMemory(s.workspace, { title: '决定', mode: 'append', body: '  ' })
    assert.equal(empty.ok, false)
    assert.ok(empty.message.includes('追加内容不能为空'))
    const secret = await saveMemory(s.workspace, { title: '决定', mode: 'append', body: '- token: ghp_abcdefghijklmnopqrstuvwxyz123456' })
    assert.equal(secret.ok, false)
    const tooLong = await saveMemory(s.workspace, { title: '决定', mode: 'append', body: 'x'.repeat(7990) })
    assert.equal(tooLong.ok, false)
    assert.equal(tooLong.message.includes('上限'), true)
    assert.equal(readMemory(s.workspace).revision, before, '被拒绝的追加不应改动记忆')
    const invalid = await saveMemory(s.workspace, { title: '决定', mode: 'insert', body: 'x' })
    assert.equal(invalid.ok, false)
  } finally { s.cleanup() }
})

test('append：并发追加同一主题不会互相覆盖', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '清单', body: '- 第一项' })
    const results = await Promise.all([
      saveMemory(s.workspace, { title: '清单', mode: 'append', body: '- 第二项' }),
      saveMemory(s.workspace, { title: '清单', mode: 'append', body: '- 第三项' }),
    ])
    assert.equal(results.every((result) => result.ok), true)
    const body = readMemory(s.workspace).sections.find((x) => x.title === '清单')?.body ?? ''
    assert.ok(body.includes('第一项'))
    assert.ok(body.includes('第二项'))
    assert.ok(body.includes('第三项'))
  } finally { s.cleanup() }
})

test('并发写：两笔不同条目的写入同时完成，不互相覆盖', async () => {
  const s = sandbox()
  try {
    const results = await Promise.all([
      saveMemory(s.workspace, { title: '甲', body: '第一条' }),
      saveMemory(s.workspace, { title: '乙', body: '第二条' }),
    ])
    assert.ok(results.every((r) => r.ok))
    assert.deepEqual(readMemory(s.workspace).sections.map((x) => x.title).sort(), ['乙', '甲'])
  } finally { s.cleanup() }
})

test('锁超时：不抢活跃锁，返回稍后重试而不是并发覆盖', async () => {
  const s = sandbox()
  const lock = lockPathOf(s.workspace)
  try {
    writeFileSync(lock, `${process.pid}:${Date.now()}:test`, 'utf8')
    const result = await saveMemory(s.workspace, { title: '甲', body: '第一条' })
    assert.equal(result.ok, false)
    assert.ok(result.message.includes('稍后重试'))
    assert.equal(existsSync(lock), true, '活跃锁不应被删除')
    assert.equal(readMemory(s.workspace).exists, false)
  } finally {
    try { unlinkSync(lock) } catch { /* 忽略 */ }
    s.cleanup()
  }
})

test('锁路径：同一目录的不同写法共用一把锁', async () => {
  const s = sandbox()
  const lock = lockPathOf(s.workspace)
  try {
    assert.equal(lockPathOf(`${s.workspace}/`), lock)
    assert.equal(lockPathOf(join(s.workspace, '.', 'sub', '..')), lock)
    if (process.platform === 'win32') assert.equal(lockPathOf(s.workspace.toUpperCase()), lock)
    writeFileSync(lock, `${process.pid}:${Date.now()}:test`, 'utf8')
    const result = await saveMemory(s.workspace, { title: '甲', body: '第一条' })
    assert.equal(result.ok, false)
    assert.ok(result.message.includes('稍后重试'))
  } finally {
    try { unlinkSync(lock) } catch { /* 忽略 */ }
    s.cleanup()
  }
})

test('写入校验：接手区禁止行首二级标题，主题分片原样保存；标题拒绝回车与 emoji 截断安全', async () => {
  const s = sandbox()
  try {
    const handoff = await saveMemory(s.workspace, { title: '接手', body: '- 目标\n## 小节\n- 内容' })
    assert.equal(handoff.ok, false)
    assert.ok(handoff.message.includes('"## "'))
    assert.equal(readMemory(s.workspace).exists, false)

    const topicBody = '- 总述\n## 小节\n- 细节'
    const topic = await saveMemory(s.workspace, { title: '设计', body: topicBody })
    assert.equal(topic.ok, true, topic.message)
    assert.equal(getSection(s.workspace, '设计')?.body, topicBody)
    assert.equal(readMemory(s.workspace).layout, 'multi')

    const cr = await saveMemory(s.workspace, { title: '标\r题', body: '- x' })
    assert.equal(cr.ok, false)
    assert.ok(cr.message.includes('换行'))

    const longTitle = '🚀'.repeat(60)
    const saved = await saveMemory(s.workspace, { title: longTitle, body: '- 长标题' })
    assert.equal(saved.ok, true, saved.message)
    assert.ok(readMemory(s.workspace).sections.some((section) => section.title === longTitle))
    const name = shardNameOf(longTitle)
    assert.equal(name.isWellFormed(), true)
    assert.equal(Array.from(name.replace(/-[0-9a-f]{8}\.md$/, '')).length <= 48, true)
  } finally { s.cleanup() }
})

test('工作目录键：尾斜杠归一，Windows 忽略大小写，POSIX 保留大小写；profile 路径识别', () => {
  assert.equal(workspaceKey('/tmp/a//'), workspaceKey('/tmp/a'))
  assert.equal(workspaceKey(''), '')
  if (process.platform === 'win32') {
    assert.equal(workspaceKey('E:\\Work\\App\\'), workspaceKey('e:/work/app'))
  } else {
    assert.notEqual(workspaceKey('/tmp/App'), workspaceKey('/tmp/app'))
    assert.notEqual(workspaceKey('/tmp/a\\b'), workspaceKey('/tmp/a/b'))
  }
  assert.equal(isDshProfileDir('C:\\Users\\demo\\.dsh\\profiles\\desktop'), true)
  assert.equal(isDshProfileDir('/home/u/.dsh/profiles/desktop/'), true)
  assert.equal(isDshProfileDir('/home/u/.dsh/profiles'), false)
  assert.equal(isDshProfileDir('/home/u/work/.dsh/profiles-notes'), false)
  assert.equal(isDshProfileDir('/home/u/work/project'), false)
})

test('检索：中文与英文标识符命中，标题优先，返回摘要', () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), SAMPLE, 'utf8')
    const hit = searchMemory(s.workspace, 'robocopy EPERM', 3)
    assert.equal(hit.items[0].title, '高价值排错')
    assert.ok(hit.items[0].excerpt.includes('robocopy'))
    assert.ok(hit.items[0].reason.includes('robocopy') || hit.items[0].reason.includes('EPERM'), '命中项说明命中的词')
    assert.ok(hit.items[0].matchedTerms.includes('robocopy'))
    assert.equal(hit.explanation.reason, 'matched')
    const missingId = searchMemory(s.workspace, 'foo_missing', 3)
    assert.equal(missingId.explanation.reason, 'identifiers_not_found')
    assert.ok(missingId.explanation.identifiers.includes('foo_missing'))
    const sql = searchMemory(s.workspace, '数据库', 3)
    assert.ok(sql.items.some((item) => item.title === '决定'))
    const titled = searchMemory(s.workspace, '决定', 3)
    assert.equal(titled.items[0].title, '决定')
    assert.deepEqual(searchMemory(s.workspace, '   ', 3).items, [])
    assert.ok(termsOf('导出 Export').includes('导出'))
    assert.ok(termsOf('导出 Export').includes('export'))
  } finally { s.cleanup() }
})

test('检索：中文长词不拆单字误命中，单字查询仍可用', () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), SAMPLE, 'utf8')
    assert.deepEqual(termsOf('路径解析'), ['路径', '径解', '解析'])
    assert.deepEqual(termsOf('坑'), ['坑'])
    assert.deepEqual(searchMemory(s.workspace, '不存在词', 3).items, [])
    assert.ok(searchMemory(s.workspace, '排错', 3).items.some((item) => item.title === '高价值排错'))
    assert.ok(searchMemory(s.workspace, '错', 3).items.some((item) => item.title === '高价值排错'))
  } finally { s.cleanup() }
})

test('检索：长条目不会因字数多压过短条目，命中片段落在命中词附近', () => {
  const s = sandbox()
  try {
    const longBody = `- ${'通用说明'.repeat(120)} robocopy EPERM 处理方式`
    const text = [
      '# 项目记忆', '', '## 长流水账', '', longBody, '',
      '## 排错结论', '', '- robocopy 跨盘复制失败时先关闭目标句柄。', '',
    ].join('\n')
    writeFileSync(join(s.workspace, MEMORY_FILE), text, 'utf8')
    const hit = searchMemory(s.workspace, 'robocopy', 3)
    assert.equal(hit.items[0].title, '排错结论')
    assert.ok(hit.items[0].excerpt.includes('robocopy'))
  } finally { s.cleanup() }
})

test('检索：技术标识符按完整边界匹配，缺失实体时不被泛词带偏', () => {
  const s = sandbox()
  try {
    const text = [
      '# 项目记忆', '',
      '## 旧版', '', '- 使用 foo_bar 处理导出队列。', '',
      '## 新版', '', '- 使用 foo_bar_v2 处理导出队列。', '',
    ].join('\n')
    writeFileSync(join(s.workspace, MEMORY_FILE), text, 'utf8')
    assert.deepEqual(searchMemory(s.workspace, 'foo_bar', 5).items.map((item) => item.title), ['旧版'])
    assert.deepEqual(searchMemory(s.workspace, 'foo_bar_v2', 5).items.map((item) => item.title), ['新版'])
    assert.deepEqual(searchMemory(s.workspace, '不存在的_标识符', 5).items, [])
  } finally { s.cleanup() }
})

test('检索：没有记忆文件时返回 exists:false 与空列表', () => {
  const s = sandbox()
  try {
    const r = searchMemory(s.workspace, '任何词', 3)
    assert.equal(r.exists, false)
    assert.deepEqual(r.items, [])
  } finally { s.cleanup() }
})

test('锁回收：崩溃留下的空锁或损坏锁超过宽限期后被回收，不永久卡住写入', async () => {
  const s = sandbox()
  const lock = lockPathOf(s.workspace)
  try {
    for (const content of ['', 'not-a-valid-lock']) {
      writeFileSync(lock, content, 'utf8')
      const past = new Date(Date.now() - 60_000)
      utimesSync(lock, past, past)
      const result = await saveMemory(s.workspace, { title: '恢复', body: '- 锁残留后仍能写入' })
      assert.equal(result.ok, true, `${content}: ${result.message}`)
      assert.equal(existsSync(lock), false, '回收后锁应随写入结束释放')
      assert.equal(getSection(s.workspace, '恢复')?.body, '- 锁残留后仍能写入')
    }
  } finally {
    try { unlinkSync(lock) } catch { /* 忽略 */ }
    s.cleanup()
  }
})

test('快照缓存：同版本复用，外部改写后自动失效，revision 随之变化', () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), SAMPLE, 'utf8')
    const first = readMemory(s.workspace)
    const second = readMemory(s.workspace)
    assert.equal(second.revision, first.revision)
    assert.equal(second.text, first.text)
    assert.equal(first.totalLines, 4)
    writeFileSync(join(s.workspace, MEMORY_FILE), SAMPLE.replace('SQLite', 'PostgreSQL'), 'utf8')
    const third = readMemory(s.workspace)
    assert.notEqual(third.revision, first.revision)
    assert.ok(third.text.includes('PostgreSQL'))
    const hit = searchMemory(s.workspace, 'PostgreSQL', 3)
    assert.equal(hit.revision, third.revision)
    assert.ok(hit.items.some((item) => item.title === '决定'))
  } finally { s.cleanup() }
})

test('错误脱敏：本机绝对路径被替换，普通文本保留', () => {
  const raw = "EACCES: permission denied, open 'C:\\Users\\alice\\AppData\\Local\\Temp\\dsh-meta-memory-x\\a.md' 和 /tmp/meta-memory/ws/file.md"
  const safe = redactLocalPaths(raw)
  assert.equal(safe.includes('C:\\Users\\alice'), false)
  assert.equal(safe.includes('/tmp/meta-memory'), false)
  assert.ok(safe.includes('<本机路径>'))
  assert.ok(safe.includes('permission denied'))
  assert.equal(redactLocalPaths('普通中文错误：没有找到条目'), '普通中文错误：没有找到条目')
})

test('配置：未知键被忽略，maxInjectChars 收进 200–4000', () => {
  const warns = []
  const config = resolveConfig({ maxInjectChars: 10, bogus: 1, inject: 'yes' }, { warn: (m) => warns.push(m) })
  assert.equal(config.maxInjectChars, 200)
  assert.equal(config.bogus, undefined)
  assert.equal(config.inject, true)
  assert.equal(warns.length, 1)
})

test('待整理提示：正常 / 缺少接手 / 重复标题 / 偏长 / 敏感信息', () => {
  const s = sandbox()
  try {
    assert.deepEqual(reviewMemory(readMemory(s.workspace)).issues, [])
    writeFileSync(join(s.workspace, MEMORY_FILE), SAMPLE, 'utf8')
    assert.deepEqual(reviewMemory(readMemory(s.workspace)).issues, [])

    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 决定\n- 一条\n', 'utf8')
    const noHandoff = reviewMemory(readMemory(s.workspace))
    assert.equal(noHandoff.issueCount, 1)
    assert.ok(noHandoff.issues.some((issue) => issue.code === 'no_handoff'))

    const dup = '# 项目记忆\n\n## 接手\n- 目标\n\n## 决定\n- A\n\n## 决定\n- B\n'
    writeFileSync(join(s.workspace, MEMORY_FILE), dup, 'utf8')
    assert.ok(reviewMemory(readMemory(s.workspace)).issues.some((issue) => issue.code === 'duplicate_titles'))

    const many = Array.from({ length: 45 }, (_, i) => `## 条目 ${i}\n- 内容 ${i}`).join('\n\n')
    writeFileSync(join(s.workspace, MEMORY_FILE), `# 项目记忆\n\n## 接手\n- 目标\n\n${many}\n`, 'utf8')
    const big = reviewMemory(readMemory(s.workspace))
    assert.ok(big.issues.some((issue) => issue.code === 'long_memory'))

    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 内网 192.168.1.20\n', 'utf8')
    assert.ok(reviewMemory(readMemory(s.workspace)).issues.some((issue) => issue.code === 'sensitive'))
    assert.equal('status' in reviewMemory(readMemory(s.workspace)), false, '只返回待整理项，不再返回健康状态')
  } finally { s.cleanup() }
})
