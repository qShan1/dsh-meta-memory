// 写后检查测试：默认关闭、写入后排队延后校验、发现问题只提示一次、面板可忽略、状态文件损坏回退。

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX } from '../plugins/http.js'
import { MEMORY_FILE } from '../engine/store.js'
import { readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'
import {
  POST_WRITE_CHECK_FILE,
  claimPostWriteNotice,
  collectPostWriteIssues,
  describePostWriteCheck,
  dismissPostWriteCheck,
  postWriteCheckPath,
  readPostWriteCheckState,
  recordPostWritePending,
  runPostWriteCheck,
  schedulePostWriteCheck,
} from '../engine/post-write-check.js'

const NOW = 1_800_000_000_000

function setup(memoryText) {
  const root = mkdtempSync(join(tmpdir(), 'dfm-pwc-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), memoryText ?? [
    '# 项目记忆', '', '## 接手', '- 目标　排查导出模块。', '', '## 决定', '- 用 SQLite，不引 ORM。', '',
  ].join('\n'), 'utf8')
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const DUP_MEMORY = [
  '# 项目记忆', '', '## 接手', '- 目标　排查导出模块。', '',
  '## 条目一', '- 所有导出任务在入口统一校验分页参数并重置临时状态。', '',
  '## 条目二', '- 所有导出任务在入口统一校验分页参数并重置临时状态。', '',
].join('\n')

test('项目设置：写后检查默认关闭，可显式开启，非法值拒绝且不落盘', async () => {
  const s = setup()
  try {
    assert.equal(readProjectSettings(s.workspace).postWriteCheck, false)
    const bad = await updateProjectSettings(s.workspace, { postWriteCheck: 'yes' })
    assert.equal(bad.ok, false)
    assert.equal(bad.code, 'INVALID_ARGUMENT')
    assert.equal(existsSync(join(s.workspace, '.projectmemory', 'settings.json')), false, '非法补丁不写设置文件')

    const on = await updateProjectSettings(s.workspace, { postWriteCheck: true })
    assert.equal(on.ok, true)
    assert.equal(on.projectSettings.postWriteCheck, true)
    assert.equal(readProjectSettings(s.workspace).postWriteCheck, true)

    const off = await updateProjectSettings(s.workspace, { postWriteCheck: false })
    assert.equal(off.projectSettings.postWriteCheck, false)
  } finally { s.cleanup() }
})

test('引擎：排队写入后检查重复与元数据，问题只提示一次，忽略后清空', () => {
  const s = setup(DUP_MEMORY)
  try {
    // 默认未记录排队时不写状态文件
    assert.equal(describePostWriteCheck(s.workspace, { now: NOW }), null)
    assert.equal(existsSync(postWriteCheckPath(s.workspace)), false)

    recordPostWritePending(s.workspace, { title: '条目一', action: 'update', at: NOW })
    const result = runPostWriteCheck(s.workspace, { now: NOW })
    assert.equal(result.checkedAt, NOW)
    assert.deepEqual(result.titles, ['条目一'])
    const codes = result.issues.map((item) => item.code)
    assert.ok(result.issues.length >= 2, `应发现元数据与重复内容问题：${JSON.stringify(result.issues)}`)
    assert.ok(result.issues.some((item) => item.message.includes('类型标记')), '缺少类型标记属于元数据问题')
    assert.ok(result.issues.some((item) => item.message.includes('重复内容')), '重复内容应被写后检查发现')
    assert.equal(codes.includes('write_warning'), true)
    assert.equal(readPostWriteCheckState(s.workspace).pending.length, 0, '检查完成后清空排队项')
    assert.equal(result.notifiedAt, 0)

    const notice = claimPostWriteNotice(s.workspace, { sessionId: 's1', at: NOW + 1, language: 'zh' })
    assert.ok(notice.includes('写后检查') && notice.includes('条目一'), notice)
    assert.ok(notice.includes('仅提醒这一次'))
    assert.equal(claimPostWriteNotice(s.workspace, { sessionId: 's1', at: NOW + 2, language: 'zh' }), '', '同一结果只提示一次')
    const afterClaim = readPostWriteCheckState(s.workspace).result
    assert.equal(afterClaim.notifiedAt, NOW + 1)
    assert.equal(afterClaim.notifiedSession, 's1')

    const view = describePostWriteCheck(s.workspace, { now: NOW + 3 })
    assert.ok(view.issues.length >= 2)
    assert.equal(view.notifiedAt, NOW + 1)
    assert.equal(dismissPostWriteCheck(s.workspace), true)
    assert.equal(describePostWriteCheck(s.workspace, { now: NOW + 4 }), null)
    assert.equal(dismissPostWriteCheck(s.workspace), false, '没有结果时重复忽略不报错')
  } finally { s.cleanup() }
})

test('引擎：删除不入检查、英文提示、排队项超限只留最新 10 条', () => {
  const s = setup(DUP_MEMORY)
  try {
    recordPostWritePending(s.workspace, { title: '条目一', action: 'delete', at: NOW })
    const deleted = runPostWriteCheck(s.workspace, { now: NOW })
    assert.deepEqual(deleted.titles, ['条目一'])
    assert.deepEqual(deleted.issues, [])
    assert.equal(claimPostWriteNotice(s.workspace, { sessionId: 's1', at: NOW + 1 }), '', '没有问题时不出提示')

    recordPostWritePending(s.workspace, { title: '条目二', action: 'update', at: NOW })
    const updated = runPostWriteCheck(s.workspace, { now: NOW + 2 })
    assert.ok(updated.issues.length > 0)
    const english = claimPostWriteNotice(s.workspace, { sessionId: 's2', at: NOW + 3, language: 'en' })
    assert.ok(english.startsWith('Post-write check:'), english)
    assert.ok(english.includes('"条目二"'))

    for (let i = 0; i < 14; i += 1) recordPostWritePending(s.workspace, { title: `条目-${i}`, action: 'add', at: NOW + i })
    const pending = readPostWriteCheckState(s.workspace).pending
    assert.equal(pending.length, 10)
    assert.equal(pending[0].title, '条目-4')
    assert.equal(pending[9].title, '条目-13')
    // 同一标题再次写入只保留一条最新记录
    recordPostWritePending(s.workspace, { title: '条目-13', action: 'update', at: NOW + 99 })
    const again = readPostWriteCheckState(s.workspace).pending
    assert.equal(again.length, 10)
    assert.equal(again.filter((item) => item.title === '条目-13').length, 1)
  } finally { s.cleanup() }
})

test('引擎：状态文件损坏时回退 .bak；.bak 也坏时回到空状态', () => {
  const s = setup(DUP_MEMORY)
  try {
    recordPostWritePending(s.workspace, { title: '条目一', action: 'update', at: NOW })
    runPostWriteCheck(s.workspace, { now: NOW })
    // 再写一次产生合法备份
    recordPostWritePending(s.workspace, { title: '条目二', action: 'update', at: NOW + 1 })
    runPostWriteCheck(s.workspace, { now: NOW + 1 })
    const path = postWriteCheckPath(s.workspace)
    assert.ok(existsSync(`${path}.bak`))

    writeFileSync(path, '{ broken json', 'utf8')
    const fallback = readPostWriteCheckState(s.workspace)
    assert.deepEqual(fallback.result.titles, ['条目一'], '主文件损坏时回到最近一份有效备份')

    writeFileSync(`${path}.bak`, 'not json either', 'utf8')
    assert.deepEqual(readPostWriteCheckState(s.workspace), { version: 1, pending: [], result: null })
  } finally { s.cleanup() }
})

test('引擎：只收集本次写入相关的问题与整体问题，不报无关条目', () => {
  const memory = {
    exists: true,
    unreadable: false,
    chars: 200,
    revision: 'rev-1',
    sections: [
      { title: '接手', body: '- 目标　继续开发。' },
      { title: '已带类型', body: '> 类型：决策\n- 决定采用方案甲。' },
    ],
  }
  assert.deepEqual(collectPostWriteIssues(memory, [{ title: '已带类型', action: 'update' }]), [])
  const limit = collectPostWriteIssues(memory, [{ title: '已带类型', action: 'update' }], { memoryLimitChars: 100 })
  assert.equal(limit.length, 1)
  assert.equal(limit[0].code, 'over_limit')
})

test('工具：开启写后检查后，meta_memory_update 成功才排队；preview 与关闭时不排队', async () => {
  const s = setup()
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const exec = { agent: { session: { id: 's', header: { cwd: s.workspace } } } }
    const update = host.tools.get('meta_memory_update')

    // 默认关闭：正常写入不排队
    const writeOff = await update.execute({ title: '决定', body: '- 用 SQLite，不引 ORM。', kind: 'decision' }, exec)
    assert.equal(writeOff.ok, true)
    assert.equal(readPostWriteCheckState(s.workspace).pending.length, 0)
    assert.equal(existsSync(postWriteCheckPath(s.workspace)), false)

    await updateProjectSettings(s.workspace, { postWriteCheck: true })
    const preview = await update.execute({ title: '决定', body: '- 用 SQLite。', mode: 'preview' }, exec)
    assert.equal(preview.ok, true)
    assert.equal(readPostWriteCheckState(s.workspace).pending.length, 0, 'preview 不排队')

    const writeOn = await update.execute({ title: '新想法', body: '- 用 MySQL 8，端口 3306。' }, exec)
    assert.equal(writeOn.ok, true, writeOn.message)
    const queued = readPostWriteCheckState(s.workspace).pending
    assert.equal(queued.length, 1)
    assert.deepEqual({ title: queued[0].title, action: queued[0].action }, { title: '新想法', action: 'add' })

    const checked = runPostWriteCheck(s.workspace, { now: NOW })
    assert.deepEqual(checked.titles, ['新想法'])
    assert.ok(checked.issues.some((item) => item.message.includes('类型标记')), '新写条目缺少类型标记应被发现')
  } finally { s.cleanup() }
})

test('引擎：schedulePostWriteCheck 延迟执行后产出检查结果', async () => {
  const s = setup(DUP_MEMORY)
  try {
    schedulePostWriteCheck(s.workspace, { title: '条目二', action: 'update', at: NOW }, { delayMs: 5 })
    assert.equal(readPostWriteCheckState(s.workspace).pending.length, 1)
    const deadline = Date.now() + 3000
    while (Date.now() < deadline && readPostWriteCheckState(s.workspace).pending.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const state = readPostWriteCheckState(s.workspace)
    assert.equal(state.pending.length, 0, '延迟检查应自动执行并清空排队项')
    assert.ok(state.result !== null && state.result.issues.length > 0)
  } finally { s.cleanup() }
})

test('注入：下一轮写入提示里带出一次写后检查提醒，之后不再出现', async () => {
  const s = setup(DUP_MEMORY)
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    const hints = []
    host.services.systemPrompt.context = (hint) => { hints.push(hint); return () => hints.pop() }
    const dispose = plugin.apply(host.ctx, { embeddingMode: 'off' })
    const view = host.scopedAgent({ id: 'pwc-s1', header: { cwd: s.workspace } })
    for (const listener of host.listeners.get('agent/created') ?? []) listener(view)
    const messages = [{ source: { kind: 'user' }, role: 'user', content: [{ type: 'text', text: '请记住：导出分页：入口统一校验' }] }]
    const payload = { ...view, turn: 1, step: 0, messages }
    let next = async () => ({ kind: 'enter', messages })
    for (const listener of [...(host.listeners.get('agent/pre-step') ?? [])].reverse()) {
      const inner = next
      next = () => listener(payload, inner)
    }
    await next()
    await updateProjectSettings(s.workspace, { postWriteCheck: true })
    const written = await host.tools.get('meta_memory_update').execute(
      { title: '条目一', body: '- 所有导出任务在入口统一校验分页参数并重置临时状态。\n- 补充：写后检查专用说明行。' },
      { agent: view.agent },
    )
    assert.equal(written.ok, true, written.message)
    runPostWriteCheck(s.workspace, { now: NOW })
    const hint = () => hints[0].text({ scope: view.agent, session: view.agent.session })
    const first = hint()
    assert.ok(first.includes('写后检查') && first.includes('条目一'), first)
    assert.equal(hint().includes('写后检查'), false, '同一结果只在下一次提示一次')
    dispose()
  } finally { s.cleanup() }
})

test('HTTP：overview 返回写后检查结果，/post-write-check 只接受 dismiss 并清除结果', async () => {
  const s = setup(DUP_MEMORY)
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const overviewRoute = host.routes.get(`${API_PREFIX}/overview`)
    const dismissRoute = host.routes.get(`${API_PREFIX}/post-write-check`)

    const before = await callRoute(overviewRoute, { url: '/x' })
    assert.equal(before.status, 200)
    assert.equal(before.json.postWriteCheck, null)

    recordPostWritePending(s.workspace, { title: '条目一', action: 'update', at: NOW })
    const afterWrite = await callRoute(overviewRoute, { url: '/x' })
    assert.ok(afterWrite.json.postWriteCheck !== null)
    assert.deepEqual(afterWrite.json.postWriteCheck.titles, ['条目一'])
    assert.ok(afterWrite.json.postWriteCheck.issues.length > 0)
    assert.equal(readPostWriteCheckState(s.workspace).pending.length, 0, 'overview 会补跑排队中的检查')

    const bad = await callRoute(dismissRoute, { method: 'POST', body: { action: 'clear' } })
    assert.equal(bad.status, 400)

    const dismissed = await callRoute(dismissRoute, { method: 'POST', body: { action: 'dismiss' } })
    assert.equal(dismissed.status, 200)
    assert.equal(dismissed.json.dismissed, true)
    const cleared = await callRoute(overviewRoute, { url: '/x' })
    assert.equal(cleared.json.postWriteCheck, null)
  } finally { s.cleanup() }
})
