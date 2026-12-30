// 多文件记忆内核测试：迁移、跨文件一致性、并发写、失败回滚、边界与敏感信息、面板/注入兼容。

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, utimesSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  MEMORY_FILE, SHARD_DIR, HANDOFF_TITLE, MAX_BODY_CHARS, MAX_TITLE_CHARS, readMemory, getSection, saveMemory,
  migrateLegacyMemory, clearMemoryCache, scanSecrets, shardNameOf, shardPathOf, replaceAllMemory,
} from '../engine/store.js'
import { searchMemory, rebuildIndex } from '../engine/search.js'
import { reviewMemory, HANDOFF_WARN_CHARS } from '../engine/review.js'
import { buildBlock, buildBlockDetailed } from '../plugins/inject.js'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-multi-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const LEGACY = [
  '# 项目记忆', '',
  '## 接手', '- 目标　导出模块验收。', '',
  '## 决定', '- 数据库选用 SQLite。', '',
  '## 高价值排错', '- robocopy 遇 EPERM 先关句柄。', '',
].join('\n')

const readRoot = (ws) => readFileSync(join(ws, MEMORY_FILE), 'utf8')
const shardNames = (ws) => {
  try { return readdirSync(join(ws, SHARD_DIR)).filter((name) => name.endsWith('.md')).sort() } catch { return [] }
}

test('迁移重复标题：append/upsert 合并到规范分片并清理多余的 -2.md', async () => {
  const legacyDup = '# 项目记忆\n\n## 接手\n\n- 目标　重复标题迁移\n\n## 重复\n\n- 基础正文\n\n## 重复\n\n- 第二份正文\n'
  const s1 = sandbox()
  try {
    writeFileSync(join(s1.workspace, MEMORY_FILE), legacyDup, 'utf8')
    assert.equal((await migrateLegacyMemory(s1.workspace)).ok, true)
    assert.equal(readMemory(s1.workspace).sections.filter((x) => x.title === '重复').length, 2)
    assert.equal(shardNames(s1.workspace).length, 2)
    const appended = await saveMemory(s1.workspace, { title: '重复', mode: 'append', body: '- 追加一行' })
    assert.equal(appended.ok, true, appended.message)
    const sections = readMemory(s1.workspace).sections.filter((x) => x.title === '重复')
    assert.equal(sections.length, 1)
    assert.equal(sections[0].body, '- 基础正文\n- 追加一行')
    assert.deepEqual(shardNames(s1.workspace), [shardNameOf('重复')])
  } finally { s1.cleanup() }

  const s2 = sandbox()
  try {
    writeFileSync(join(s2.workspace, MEMORY_FILE), legacyDup, 'utf8')
    assert.equal((await migrateLegacyMemory(s2.workspace)).ok, true)
    const updated = await saveMemory(s2.workspace, { title: '重复', body: '- 换成新正文' })
    assert.equal(updated.ok, true, updated.message)
    const sections = readMemory(s2.workspace).sections.filter((x) => x.title === '重复')
    assert.equal(sections.length, 1)
    assert.equal(sections[0].body, '- 换成新正文')
    assert.deepEqual(shardNames(s2.workspace), [shardNameOf('重复')])
  } finally { s2.cleanup() }
})

test('快照：外部新建 .projectmemory 目录与分片在下一次读取立即生效', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 目标　只有入口' })).ok, true)
    assert.equal(existsSync(join(s.workspace, SHARD_DIR)), false)
    const first = readMemory(s.workspace)
    assert.equal(first.sections.length, 1)

    mkdirSync(join(s.workspace, SHARD_DIR), { recursive: true })
    writeFileSync(join(s.workspace, SHARD_DIR, shardNameOf('外部新增')), '# 外部新增\n\n- 外部落盘分片\n', 'utf8')
    const second = readMemory(s.workspace)
    assert.ok(second.sections.some((x) => x.title === '外部新增'))
    assert.ok(searchMemory(s.workspace, '外部落盘', 5).items.some((x) => x.title === '外部新增'))
  } finally { s.cleanup() }
})

test('分片 BOM 与标题兜底：剥掉 BOM 后解析 H1，缺标题文件名去掉哈希后缀', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 目标　BOM' })).ok, true)
    const dir = join(s.workspace, SHARD_DIR)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '带bom.md'), '\uFEFF# 带BOM标题\n\n- 正文', 'utf8')
    writeFileSync(join(dir, '文件主题-1234abcd.md'), '\uFEFF- 没有标题的正文\n', 'utf8')
    const memory = readMemory(s.workspace)
    const withBom = memory.sections.find((x) => x.title === '带BOM标题')
    assert.ok(withBom, JSON.stringify(memory.sections.map((x) => x.title)))
    assert.equal(withBom.body, '- 正文')
    assert.equal(withBom.body.includes('\uFEFF'), false)
    const fallback = memory.sections.find((x) => x.title === '文件主题')
    assert.ok(fallback, JSON.stringify(memory.sections.map((x) => x.title)))
    assert.equal(fallback.body, '- 没有标题的正文')
    assert.equal(memory.sections.some((x) => x.title.includes('1234abcd')), false)
  } finally { s.cleanup() }
})

test('清理：写入时回收崩溃残留的 .tmp 与 .stale 文件，不碰正式记忆', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　清理残留' })
    await saveMemory(s.workspace, { title: '决定', body: '- 保留正式分片' })
    const leftovers = [
      join(s.workspace, `${MEMORY_FILE}.tmp-99999-deadbeef`),
      join(s.workspace, SHARD_DIR, '决定-12345678.md.tmp-99999-deadbeef'),
      join(s.workspace, SHARD_DIR, '决定-12345678.md.stale-deadbeef'),
    ]
    for (const path of leftovers) writeFileSync(path, '崩溃残留', 'utf8')
    assert.equal((await saveMemory(s.workspace, { title: '决定', body: '- 更新后清理残留' })).ok, true)
    for (const path of leftovers) assert.equal(existsSync(path), false, path)
    assert.equal(getSection(s.workspace, '决定').body, '- 更新后清理残留')
  } finally { s.cleanup() }
})

test('排序：主题分片按自然数字顺序排列（主题2 在 主题10 前），缓存与重建一致', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　排序' })
    await saveMemory(s.workspace, { title: '主题10', body: '- 十' })
    await saveMemory(s.workspace, { title: '主题2', body: '- 二' })
    const cachedOrder = readMemory(s.workspace).sections.filter((x) => x.title !== '接手').map((x) => x.title)
    assert.deepEqual(cachedOrder, ['主题2', '主题10'])
    clearMemoryCache()
    const coldOrder = readMemory(s.workspace).sections.filter((x) => x.title !== '接手').map((x) => x.title)
    assert.deepEqual(coldOrder, ['主题2', '主题10'])
  } finally { s.cleanup() }
})

test('迁移：旧单文件转为入口 + 分片，内容完整且幂等', async () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), LEGACY, 'utf8')
    const before = readMemory(s.workspace)
    assert.equal(before.layout, 'legacy')
    assert.deepEqual(before.sections.map((x) => x.title), ['接手', '决定', '高价值排错'])

    const result = await migrateLegacyMemory(s.workspace)
    assert.equal(result.ok, true, result.message)
    assert.equal(result.migrated, true)
    assert.equal(result.moved, 2)
    const rootText = readRoot(s.workspace)
    assert.ok(rootText.includes('## 接手'))
    assert.equal(rootText.includes('SQLite'), false)
    assert.equal(rootText.includes('robocopy'), false)
    assert.equal(shardNames(s.workspace).length, 2)
    assert.equal(getSection(s.workspace, '决定').body, '- 数据库选用 SQLite。')
    assert.equal(getSection(s.workspace, HANDOFF_TITLE).body.trim(), '- 目标　导出模块验收。')
    const after = readMemory(s.workspace)
    assert.equal(after.layout, 'multi')
    assert.deepEqual(after.sections.map((x) => x.title).sort(), ['决定', '接手', '高价值排错'].sort())

    const again = await migrateLegacyMemory(s.workspace)
    assert.equal(again.ok, true)
    assert.equal(again.migrated, false)
    assert.equal(readRoot(s.workspace), rootText)
  } finally { s.cleanup() }
})

test('迁移：首次写入主题时自动迁移，旧条目保留', async () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), LEGACY, 'utf8')
    const saved = await saveMemory(s.workspace, { title: '新主题', body: '- 新内容' })
    assert.equal(saved.ok, true, saved.message)
    assert.equal(readMemory(s.workspace).layout, 'multi')
    assert.equal(getSection(s.workspace, '新主题').body, '- 新内容')
    assert.equal(getSection(s.workspace, '决定').body, '- 数据库选用 SQLite。')
    assert.equal(readRoot(s.workspace).includes('新主题'), false)
    assert.equal(shardNames(s.workspace).length, 3)
  } finally { s.cleanup() }
})

test('迁移：目标分片冲突时中止，不改入口也不改已有分片', async () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), LEGACY, 'utf8')
    mkdirSync(join(s.workspace, SHARD_DIR), { recursive: true })
    const conflict = join(s.workspace, SHARD_DIR, shardNameOf('决定'))
    writeFileSync(conflict, '# 决定\n\n- 完全不同的内容\n', 'utf8')
    const result = await migrateLegacyMemory(s.workspace)
    assert.equal(result.ok, false)
    assert.match(result.message, /迁移中止/)
    assert.equal(readRoot(s.workspace), LEGACY)
    assert.equal(readFileSync(conflict, 'utf8'), '# 决定\n\n- 完全不同的内容\n')
    assert.deepEqual(shardNames(s.workspace), [shardNameOf('决定')])
    assert.equal(existsSync(join(s.workspace, SHARD_DIR, '.journal.json')), false)
  } finally { s.cleanup() }
})

test('迁移：journal 无法写入时不产生分片、原入口文件不变', async () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), LEGACY, 'utf8')
    mkdirSync(join(s.workspace, SHARD_DIR, '.journal.json'), { recursive: true })
    const result = await migrateLegacyMemory(s.workspace)
    assert.equal(result.ok, false)
    assert.equal(readRoot(s.workspace), LEGACY)
    assert.deepEqual(shardNames(s.workspace), [])
    assert.equal(readMemory(s.workspace).layout, 'legacy')
  } finally { s.cleanup() }
})

test('迁移：敏感信息写入在校验阶段被拒，不会触发迁移或落盘', async () => {
  const s = sandbox()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), LEGACY, 'utf8')
    const bad = await saveMemory(s.workspace, { title: '密钥', body: 'api_key=sk-abcdefghijklmnopqrstuvwx' })
    assert.equal(bad.ok, false)
    assert.match(bad.message, /敏感|密钥/)
    assert.equal(readRoot(s.workspace), LEGACY)
    assert.equal(existsSync(join(s.workspace, SHARD_DIR)), false)
    assert.equal(readMemory(s.workspace).layout, 'legacy')
  } finally { s.cleanup() }
})

test('跨文件：入口只存接手区，主题分片可读、可改、可删，搜索覆盖全部文件', async () => {
  const s = sandbox()
  try {
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 目标　跑通导出' })).ok, true)
    assert.equal((await saveMemory(s.workspace, { title: '决定', body: '- 数据库选用 SQLite，不引 ORM。' })).ok, true)
    assert.equal((await saveMemory(s.workspace, { title: 'SQLite 选型', body: '- 导出分页与索引都走 SQLite，批量写入用事务。' })).ok, true)
    const rootText = readRoot(s.workspace)
    assert.ok(rootText.includes('## 接手'))
    assert.equal(rootText.includes('SQLite'), false)
    assert.equal(shardNames(s.workspace).length, 2)
    const memory = readMemory(s.workspace)
    assert.equal(memory.layout, 'multi')
    assert.equal(memory.sections.length, 3)
    assert.equal(memory.sections.find((x) => x.title === '决定').source, `${SHARD_DIR}/${shardNameOf('决定')}`)

    const hit = searchMemory(s.workspace, 'SQLite', 5)
    assert.equal(hit.items[0].title, 'SQLite 选型')
    assert.ok(hit.items.some((x) => x.title === '决定'))
    assert.equal(hit.revision, memory.revision)

    const upd = await saveMemory(s.workspace, { title: '决定', body: '- 数据库选用 SQLite + FTS5。' })
    assert.equal(upd.ok, true)
    assert.equal(upd.created, false)
    assert.equal(searchMemory(s.workspace, 'SQLite', 5).revision, upd.revision)
    assert.equal(getSection(s.workspace, '决定').body.includes('FTS5'), true)

    const del = await saveMemory(s.workspace, { title: '决定', mode: 'delete' })
    assert.equal(del.ok, true)
    assert.equal(del.removed, true)
    assert.equal(getSection(s.workspace, '决定'), null)
    assert.equal(shardNames(s.workspace).length, 1)
    assert.ok(readRoot(s.workspace).includes('跑通导出'))
    const delHandoff = await saveMemory(s.workspace, { title: '接手', mode: 'delete' })
    assert.equal(delHandoff.ok, true)
    assert.equal(readRoot(s.workspace).includes('跑通导出'), false)
    assert.equal(readMemory(s.workspace).sections.some((x) => x.title === '接手'), false)
  } finally { s.cleanup() }
})

test('跨文件：外部改动分片、新增分片或修改入口后快照自动失效', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　初始' })
    await saveMemory(s.workspace, { title: '决定', body: '- 旧结论' })
    const first = readMemory(s.workspace)
    assert.equal(first.sections.find((x) => x.title === '决定').body, '- 旧结论')

    const shardPath = shardPathOf(s.workspace, '决定')
    writeFileSync(shardPath, '# 决定\n\n- 外部写入的新结论，长度不同\n', 'utf8')
    // 原地改写不改目录 mtime，下一次读取就应立即校验并发现变化。
    const second = readMemory(s.workspace)
    assert.notEqual(second.revision, first.revision)
    assert.match(second.sections.find((x) => x.title === '决定').body, /外部写入/)

    const extraName = shardNameOf('外部新增')
    writeFileSync(join(s.workspace, SHARD_DIR, extraName), '# 外部新增\n\n- 直接落盘的分片\n', 'utf8')
    // 部分文件系统目录 mtime 粒度较粗，显式推进时间戳，避免新建分片与上一次快照落在同一刻度。
    const bumped = new Date(Date.now() + 2000)
    utimesSync(join(s.workspace, SHARD_DIR), bumped, bumped)
    const third = readMemory(s.workspace)
    assert.ok(third.sections.some((x) => x.title === '外部新增'))
    assert.ok(searchMemory(s.workspace, '落盘', 5).items.some((x) => x.title === '外部新增'))

    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n\n- 入口被外部改写，长度也变了\n', 'utf8')
    const fourth = readMemory(s.workspace)
    assert.match(fourth.sections.find((x) => x.title === '接手').body, /外部改写/)
  } finally { s.cleanup() }
})

test('跨文件：重复标题被待整理提示发现，索引可显式重建', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　继续' })
    await saveMemory(s.workspace, { title: '决定', body: '- 分片里的决定' })
    // 手工把同名主题写进入口文件，制造跨文件重复。
    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n\n- 目标　继续\n\n## 决定\n\n- 入口里的决定\n', 'utf8')
    const memory = readMemory(s.workspace)
    assert.equal(memory.sections.filter((x) => x.title === '决定').length, 2)
    const review = reviewMemory(memory)
    assert.ok(review.issues.some((x) => x.code === 'duplicate_titles'))

    searchMemory(s.workspace, '决定', 5)
    const rebuilt = rebuildIndex(s.workspace)
    assert.equal(rebuilt.sections, 3)
    assert.ok(rebuilt.terms > 0)
    assert.equal(rebuilt.revision, readMemory(s.workspace).revision)
  } finally { s.cleanup() }
})

test('并发：多个进程同时写不同主题，全部保留且锁串行生效', async () => {
  const s = sandbox()
  try {
    const storeUrl = new URL('../engine/store.js', import.meta.url).href
    const script = `
      const mod = await import(${JSON.stringify(storeUrl)})
      const r = await mod.saveMemory(process.env.MM_ROOT, { title: process.env.MM_TITLE, body: '- 记录 ' + process.env.MM_TITLE })
      console.log(JSON.stringify(r))
      process.exit(r.ok ? 0 : 1)
    `
    const titles = ['并发-A', '并发-B', '并发-C', '并发-D', '并发-E', '并发-F']
    const results = await Promise.all(titles.map((title) => new Promise((resolveDone, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, MM_ROOT: s.workspace, MM_TITLE: title },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let out = ''
      let err = ''
      child.stdout.on('data', (chunk) => { out += chunk })
      child.stderr.on('data', (chunk) => { err += chunk })
      child.on('error', reject)
      child.on('close', (code) => resolveDone({ code, out: out.trim(), err: err.trim() }))
    })))
    for (const result of results) {
      assert.equal(result.code, 0, result.err || result.out)
      assert.equal(JSON.parse(result.out.split('\n').pop()).ok, true)
    }
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 并发后接手' })).ok, true)
    const memory = readMemory(s.workspace)
    for (const title of titles) {
      assert.equal(getSection(s.workspace, title)?.body, `- 记录 ${title}`, title)
    }
    assert.equal(memory.sections.length, titles.length + 1)
    assert.equal(shardNames(s.workspace).length, titles.length)
  } finally { s.cleanup() }
})

test('失败回滚：.projectmemory 被同名文件占用时写入失败，入口文件不变', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　安全写入' })
    rmSync(join(s.workspace, SHARD_DIR), { recursive: true, force: true })
    writeFileSync(join(s.workspace, SHARD_DIR), '挡住目录', 'utf8')
    const before = readRoot(s.workspace)
    const failed = await saveMemory(s.workspace, { title: '决定', body: '- 这条写不进去' })
    assert.equal(failed.ok, false)
    assert.equal(readRoot(s.workspace), before)
    assert.equal(statSync(join(s.workspace, SHARD_DIR)).isFile(), true)
    assert.equal((await saveMemory(s.workspace, { title: '接手', body: '- 改成新目标' })).ok, true)
    assert.match(readRoot(s.workspace), /改成新目标/)
  } finally { s.cleanup() }
})

test('边界：8000 字符可写、8001 拒绝、CRLF 归一化、标题换行拒绝、路径安全', async () => {
  const s = sandbox()
  try {
    const exact = 'a'.repeat(MAX_BODY_CHARS)
    assert.equal((await saveMemory(s.workspace, { title: '上限内', body: exact })).ok, true)
    assert.equal(readMemory(s.workspace).sections.find((x) => x.title === '上限内').body.length, MAX_BODY_CHARS)
    const tooLong = await saveMemory(s.workspace, { title: '超限', body: 'a'.repeat(MAX_BODY_CHARS + 1) })
    assert.equal(tooLong.ok, false)
    assert.match(tooLong.message, /超过单条上限/)
    assert.equal(getSection(s.workspace, '超限'), null)

    const crlf = await saveMemory(s.workspace, { title: '换行', body: '第一行\r\n第二行\r\n' })
    assert.equal(crlf.ok, true)
    const body = getSection(s.workspace, '换行').body
    assert.equal(body, '第一行\n第二行')
    assert.equal(body.includes('\r'), false)

    assert.equal((await saveMemory(s.workspace, { title: '坏\n标题', body: 'x' })).ok, false)
    assert.equal((await saveMemory(s.workspace, { title: '   ', body: 'x' })).ok, false)

    const emojiBody = '😀'.repeat(4001)
    const emojiSaved = await saveMemory(s.workspace, { title: '表情', body: emojiBody })
    assert.equal(emojiSaved.ok, true, '上限按字符计数，不因 emoji 占两个 UTF-16 单元减半')
    assert.equal(getSection(s.workspace, '表情').body, emojiBody)
    const tooManyEmoji = await saveMemory(s.workspace, { title: '表情超限', body: '😀'.repeat(8001) })
    assert.equal(tooManyEmoji.ok, false)
    const longTitle = await saveMemory(s.workspace, { title: '题'.repeat(MAX_TITLE_CHARS + 1), body: 'x' })
    assert.equal(longTitle.ok, false)
    assert.match(longTitle.message, /标题有 \d+ 个字符，超过上限/)

    const evil = '../../evil'
    assert.equal((await saveMemory(s.workspace, { title: evil, body: '- 合法内容' })).ok, true)
    const evilPath = shardPathOf(s.workspace, evil)
    assert.equal(dirname(evilPath), join(s.workspace, SHARD_DIR))
    assert.equal(existsSync(join(s.root, 'evil.md')), false)
    assert.equal(getSection(s.workspace, evil).body, '- 合法内容')

    const reserved = await saveMemory(s.workspace, { title: 'CON', body: '- 保留名也能安全落盘' })
    assert.equal(reserved.ok, true)
    assert.ok(shardNameOf('CON').startsWith('t-CON-'))
  } finally { s.cleanup() }
})

test('敏感信息：各类密钥、令牌、内网地址都被拦截且不落盘', async () => {
  const cases = [
    'sk-abcdefghijklmnopqrstuvwx',
    'ghp_abcdefghijklmnopqrstuvwxyz',
    'AKIAABCDEFGHIJKLMNOP',
    'password=hunter2',
    '密码：abc123',
    '-----BEGIN RSA PRIVATE KEY-----',
    'Authorization: Bearer abcdefghijklmnop',
    '服务地址 192.168.1.20',
    'https://alice:hunter2@example.com/foo.git',
    'SK-ABCDEFGHIJKLMNOP1234567890',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
  ]
  assert.equal(scanSecrets('仓库地址 https://example.com/foo.git 没有凭据').length, 0)
  for (const content of cases) {
    const s = sandbox()
    try {
      assert.ok(scanSecrets(content).length > 0, content)
      const res = await saveMemory(s.workspace, { title: '敏感', body: content })
      assert.equal(res.ok, false, content)
      assert.equal(existsSync(join(s.workspace, MEMORY_FILE)), false, content)
      assert.equal(existsSync(join(s.workspace, SHARD_DIR)), false, content)
    } finally { s.cleanup() }
  }
})

test('兼容：导入替换会清理旧分片，只保留新条目', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 旧接手' })
    await saveMemory(s.workspace, { title: '旧主题', body: '- 应被清理' })
    const replaced = await replaceAllMemory(s.workspace, [
      { title: '接手', body: '- 新接手' },
      { title: '新主题', body: '- 新内容' },
    ])
    assert.equal(replaced.ok, true, replaced.message)
    assert.deepEqual(readMemory(s.workspace).sections.map((x) => x.title).sort(), ['接手', '新主题'].sort())
    assert.equal(getSection(s.workspace, '旧主题'), null)
    assert.deepEqual(shardNames(s.workspace), [shardNameOf('新主题')])
  } finally { s.cleanup() }
})

test('读取：冷读直接定位目标分片，手写文件名与入口重复标题走正确回退', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　冷读测试' })
    await saveMemory(s.workspace, { title: '决定', body: '- 分片里的决定' })
    clearMemoryCache()
    const shard = getSection(s.workspace, '决定')
    assert.equal(shard.body, '- 分片里的决定')
    assert.equal(shard.source, `${SHARD_DIR}/${shardNameOf('决定')}`)
    assert.equal(getSection(s.workspace, '接手').source, MEMORY_FILE)
    assert.equal(getSection(s.workspace, '不存在'), null)

    writeFileSync(join(s.workspace, SHARD_DIR, '手写名字.md'), '# 手写主题\n\n- 手写内容\n', 'utf8')
    clearMemoryCache()
    const manual = getSection(s.workspace, '手写主题')
    assert.equal(manual.body, '- 手写内容')
    assert.equal(manual.source, `${SHARD_DIR}/手写名字.md`)

    clearMemoryCache()
    writeFileSync(join(s.workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n\n- 目标　冷读测试\n\n## 决定\n\n- 入口里的决定\n', 'utf8')
    const fromRoot = getSection(s.workspace, '决定')
    assert.equal(fromRoot.body.trim(), '- 入口里的决定')
    assert.equal(fromRoot.source, MEMORY_FILE)
  } finally { s.cleanup() }
})

test('通用长记忆：接手区超长时待整理提示告警，注入截断并提示保留内容', async () => {
  const s = sandbox()
  try {
    const longBody = `- 目标　${'很长的接手区内容'.repeat(70)}`
    await saveMemory(s.workspace, { title: '接手', body: longBody })
    await saveMemory(s.workspace, { title: '主题甲', body: '- 细节放在分片里。' })
    const memory = readMemory(s.workspace)
    assert.ok(memory.sections.find((x) => x.title === '接手').body.trim().length > HANDOFF_WARN_CHARS)
    const review = reviewMemory(memory)
    const issue = review.issues.find((x) => x.code === 'handoff_too_long')
    assert.ok(issue)
    assert.match(issue.message, /汇报式数据/)
    assert.match(issue.message, /不要误删/)

    const detailed = buildBlockDetailed(s.workspace, { maxInjectChars: 600 })
    const block = detailed.text
    assert.ok(detailed.memoryUsed <= 600, '记忆预算只约束记忆内容')
    assert.ok(block.includes('接手区超长'))
    assert.doesNotMatch(block, /汇报|流水账|meta_memory_/)
    assert.ok(block.includes('当前要求优先'))
    assert.ok(block.includes('勿直接删'))
    assert.ok(block.includes('整理时保留关键结论'))
    assert.ok(block.includes('「主题甲」'))
    assert.equal(block.includes(longBody.trim()), false)
    assert.equal(block.includes('先迁细节'), false)
  } finally { s.cleanup() }
})

test('记忆减负：待整理提示识别汇报式内容，不误伤技术约束', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, {
      title: '接手',
      body: '- 结论：已推送（`abc1234`）。\n- 基线：searchHot 0.0126ms；测试 59/59，doctor 全过。',
    })
    const bloated = reviewMemory(readMemory(s.workspace))
    const issue = bloated.issues.find((x) => x.code === 'report_like')
    assert.ok(issue)
    assert.match(issue.message, /面向人的汇报内容/)

    await saveMemory(s.workspace, {
      title: '接手',
      body: '- 当前目标：完成多文件内核。\n- 约束：版本保持 1.0.0，不发 Release；改后跑 `node --test test/*.test.mjs` 和 `node scripts/doctor.mjs`。\n- 下一步：检查面板并做旧单文件迁移演练。',
    })
    const lean = reviewMemory(readMemory(s.workspace))
    assert.equal(lean.issues.some((x) => x.code === 'report_like'), false)
    assert.equal(lean.issueCount, 0)
  } finally { s.cleanup() }
})

test('待整理提示：重复内容只提示不误伤接手区摘要，摘要用可读标签', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 当前目标：验证重复内容提示。\n- 约束：导出必须保持 SQLite 单库，不引入 ORM。' })
    await saveMemory(s.workspace, { title: '决定', body: '- 约束：导出必须保持 SQLite 单库，不引入 ORM。\n- 导出分页放在 repo.ts。' })
    const clean = reviewMemory(readMemory(s.workspace))
    assert.equal(clean.issues.some((x) => x.code === 'duplicate_content'), false, '接手区与分片重复属于摘要，不算重复内容')
    assert.equal(clean.issueCount, 0)

    await saveMemory(s.workspace, { title: '技术约束', body: '- 约束：导出必须保持 SQLite 单库，不引入 ORM。\n- 其他约束：保持零依赖。' })
    const review = reviewMemory(readMemory(s.workspace))
    const issue = review.issues.find((x) => x.code === 'duplicate_content')
    assert.ok(issue)
    assert.equal(issue.label, '有重复内容')
    assert.equal(JSON.stringify(issue).includes('duplicate_content'), true, '内部 code 仍保留给面板映射文案')
    assert.match(issue.message, /决定.*技术约束|技术约束.*决定/)
    assert.match(issue.message, /保留各自独有的结论/)
  } finally { s.cleanup() }
})

test('写入冲突保护：expectedRevision 过期时拒绝覆盖，重新读取后可写', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　初始目标。' })
    await saveMemory(s.workspace, { title: '决定', body: '- 数据库选 SQLite。' })
    const first = readMemory(s.workspace).revision
    assert.ok(first)

    const saved = await saveMemory(s.workspace, {
      title: '决定', body: '- 数据库选 SQLite，不引 ORM。', expectedRevision: first,
    })
    assert.equal(saved.ok, true, saved.message)
    assert.equal(getSection(s.workspace, '决定').body, '- 数据库选 SQLite，不引 ORM。')
    const second = saved.revision
    assert.ok(second && second !== first)

    const stale = await saveMemory(s.workspace, {
      title: '决定', body: '- 数据库改 PostgreSQL。', expectedRevision: first,
    })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'REVISION_CONFLICT')
    assert.equal(stale.currentRevision, second)
    assert.match(stale.message, /重新读取/)
    assert.equal(getSection(s.workspace, '决定').body, '- 数据库选 SQLite，不引 ORM。', '冲突不能落盘')
    assert.equal(readMemory(s.workspace).revision, second)

    const retry = await saveMemory(s.workspace, {
      title: '决定', body: '- 数据库选 SQLite，不引 ORM；查询集中在 repo.ts。', expectedRevision: second,
    })
    assert.equal(retry.ok, true, retry.message)
    assert.match(getSection(s.workspace, '决定').body, /repo\.ts/)
  } finally { s.cleanup() }
})

test('注入：其余条目过多时只按完整标题截断并加省略号', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　验证注入截断。' })
    for (let i = 1; i <= 12; i += 1) {
      await saveMemory(s.workspace, { title: `很长的主题名称第${i}号`, body: `- 主题 ${i}` })
    }
    const detailed = buildBlockDetailed(s.workspace, { maxInjectChars: 400 })
    const block = detailed.text
    assert.ok(detailed.memoryUsed <= 400)
    const line = block.split('\n').find((item) => item.startsWith('其余条目：'))
    assert.ok(line)
    assert.ok(line.endsWith('…'), line)
    const body = line.slice('其余条目：'.length, -1)
    assert.equal((body.match(/「/g) ?? []).length, (body.match(/」/g) ?? []).length)
    assert.ok(body.includes('「很长的主题名称第1号」'))
  } finally { s.cleanup() }
})

test('注入：预算只限制记忆内容，插件规则说明固定附带、不被截断', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　验证短预算保留接手区。' })
    for (let i = 1; i <= 12; i += 1) {
      await saveMemory(s.workspace, { title: `很长的主题名称第${i}号`, body: `- 主题 ${i}` })
    }
    const detailed = buildBlockDetailed(s.workspace, { maxInjectChars: 400 })
    assert.ok(detailed.memoryUsed <= 400)
    assert.ok(detailed.text.includes('验证短预算保留接手区'), '短预算优先保留完整接手区正文')
    const rules = detailed.parts.find((part) => part.id === 'rules')
    assert.ok(rules && rules.truncated === false && rules.visibleChars === rules.chars, '规则说明属于插件说明，不占记忆预算')
    assert.ok(detailed.text.split('\n').some((line) => line.startsWith('其余条目：')), '其余条目标题仍保留')
  } finally { s.cleanup() }
})

test('注入截断：emoji 预算截断不产生孤立代理且不超预算', async () => {
  const s = sandbox()
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
  try {
    await saveMemory(s.workspace, { title: '接手', body: `- 目标　${'😀'.repeat(180)}` })
    await saveMemory(s.workspace, { title: '表情主题😀', body: '- 细节' })
    for (const budget of [200, 240, 281, 359, 559, 600]) {
      const detailed = buildBlockDetailed(s.workspace, { maxInjectChars: budget })
      assert.ok(detailed.memoryUsed <= budget, `预算 ${budget} 记忆占用 ${detailed.memoryUsed}`)
      assert.equal(lone.test(detailed.text), false, `预算 ${budget} 出现了孤立代理`)
    }
  } finally { s.cleanup() }
})

test('宿主兼容：多文件下注入块短而含接手区与标题，面板 overview/section 返回真实文件', async () => {
  const s = sandbox()
  try {
    await saveMemory(s.workspace, { title: '接手', body: '- 目标　完成多文件面板。' })
    await saveMemory(s.workspace, { title: '决定', body: '- 采用入口 + 主题分片布局。' })
    const block = buildBlock(s.workspace, { maxInjectChars: 600 })
    assert.ok(block.includes('完成多文件面板'))
    assert.ok(block.includes('「决定」'))
    assert.equal(block.includes('采用入口 + 主题分片布局'), false)

    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(overview.status, 200)
    assert.equal(overview.json.layout, 'multi')
    assert.equal(overview.json.shardDir, SHARD_DIR)
    assert.equal(overview.json.file, MEMORY_FILE)
    assert.equal(overview.json.tree.sections.find((x) => x.title === '接手').file, MEMORY_FILE)
    assert.equal(overview.json.tree.sections.find((x) => x.title === '决定').file, `${SHARD_DIR}/${shardNameOf('决定')}`)

    const section = await callRoute(host.routes.get(`${API_PREFIX}/section`), { url: '/x?title=' + encodeURIComponent('决定') })
    assert.equal(section.status, 200)
    assert.equal(section.json.file, `${SHARD_DIR}/${shardNameOf('决定')}`)
    assert.match(section.json.content, /入口 \+ 主题分片/)
  } finally { s.cleanup() }
})