// 面板接口测试：概览/读段 + 方法拒绝 + 未知工作区 + 非 owner peer 拒绝（检索与健康度只给 AI 工具，不暴露 HTTP）。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX, ROUTES } from '../plugins/http.js'
import { MEMORY_FILE } from '../engine/store.js'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-http-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), [
    '# 项目记忆', '', '## 接手', '- 目标　导出模块。', '', '## 决定', '- 用 SQLite。', '',
  ].join('\n'), 'utf8')
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

function boot(s) {
  const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
  plugin.apply(host.ctx, {})
  return host
}

test('注册的路径与 ROUTES 一致，且都声明 auth: required', () => {
  const s = setup()
  try {
    const host = boot(s)
    const paths = [...host.routes.keys()].sort()
    assert.deepEqual(paths, ROUTES.map((route) => `${API_PREFIX}${route}`).sort())
    for (const route of host.routes.values()) assert.equal(route.auth, 'required')
  } finally { s.cleanup() }
})

test('overview：返回单文件概览、接手区与状态', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const res = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(res.status, 200)
    assert.equal(res.json.ok, true)
    assert.equal(res.json.workspace, s.workspace)
    assert.deepEqual(res.json.projects, [s.workspace])
    assert.equal(res.json.file, MEMORY_FILE)
    assert.ok(res.json.handoff.includes('导出模块'))
    assert.equal(res.json.tree.exists, true)
    assert.equal(res.json.tree.entries, 2)
    assert.equal(res.json.tree.totalLines, 2)
    assert.ok(res.json.revision.length > 0)
    assert.ok(res.json.tree.updatedAt > 0)
    assert.deepEqual(res.json.tree.sections.map((x) => x.title), ['接手', '决定'])
    assert.equal(typeof res.json.tree.sections[0].chars, 'number')
    assert.ok(res.json.tree.sections[0].preview.includes('导出模块'))
    assert.equal(res.json.state, 'ready')
    assert.deepEqual(res.json.status, { enabled: true, inject: true, tools: true, maxInjectChars: 600 })
  } finally { s.cleanup() }
})

test('overview：带 session 参数按会话解析；无参数时优先活跃会话而非 defaultDirectory', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const res = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?session=s1' })
    assert.equal(res.status, 200)
    assert.equal(res.json.workspace, s.workspace)
    const unknown = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: `/x?workspace=${encodeURIComponent('C:/not/opened')}` })
    assert.equal(unknown.status, 409)

    // 侧栏主面板没有 session 参数；默认目录是 DSH profile 时，不能被误当成当前项目。
    const profile = join(s.root, 'profile')
    mkdirSync(profile, { recursive: true })
    const host2 = fakeHost({ cwd: s.workspace, defaultDirectory: profile })
    plugin.apply(host2.ctx, {})
    const auto = await callRoute(host2.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(auto.status, 200)
    assert.equal(auto.json.workspace, s.workspace)
    assert.deepEqual(auto.json.projects, [s.workspace, profile])
    assert.equal(auto.json.state, 'ready')
  } finally { s.cleanup() }
})

test('human panel API：不提供检索路由，搜索只走 AI 工具 meta_memory_search', () => {
  assert.deepEqual([...ROUTES].sort(), ['/overview', '/section'])
  assert.equal(ROUTES.includes('/search'), false)
})

test('section：默认读接手区；指定 title 读命中段；不存在返回 ok:false', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const handoff = await callRoute(host.routes.get(`${API_PREFIX}/section`), { url: '/x' })
    assert.equal(handoff.json.ok, true)
    assert.equal(handoff.json.title, '接手')
    const res = await callRoute(host.routes.get(`${API_PREFIX}/section`), { url: `/x?title=${encodeURIComponent('决定')}` })
    assert.equal(res.json.ok, true)
    assert.ok(res.json.content.includes('SQLite'))
    assert.equal(res.json.file, MEMORY_FILE)
    assert.equal(typeof res.json.chars, 'number')
    assert.ok(res.json.chars > 0)
    assert.ok(res.json.revision.length > 0)
    assert.ok(res.json.updatedAt > 0)
    const miss = await callRoute(host.routes.get(`${API_PREFIX}/section`), { url: '/x?title=没有' })
    assert.equal(miss.status, 404)
    assert.equal(miss.json.ok, false)
    assert.equal(miss.json.code, 'NOT_FOUND')
  } finally { s.cleanup() }
})

test('安全：POST 拒绝；未知 workspace 拒绝；非 owner peer 拒绝', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const overview = host.routes.get(`${API_PREFIX}/overview`)
    const post = await callRoute(overview, { method: 'POST', url: '/x' })
    assert.equal(post.status, 405)
    assert.equal(post.json.code, 'METHOD_NOT_ALLOWED')
    const unknown = await callRoute(overview, { url: `/x?workspace=${encodeURIComponent('C:/not/opened')}` })
    assert.equal(unknown.status, 409)
    assert.equal(unknown.json.ok, false)
    assert.equal(unknown.json.code, 'WORKSPACE_UNKNOWN')

    const owner = await callRoute(overview, { url: '/x', peer: { principal: { kind: 'owner' } } })
    assert.equal(owner.status, 200)
    const guest = await callRoute(overview, { url: '/x', peer: { principal: { kind: 'guest' } } })
    assert.equal(guest.status, 403)
    assert.equal(guest.json.ok, false)
    assert.equal(guest.json.code, 'FORBIDDEN')
  } finally { s.cleanup() }
})