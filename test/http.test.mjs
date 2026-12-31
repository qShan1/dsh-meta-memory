// 面板接口测试：概览/读段/待整理提示/SSE + 方法拒绝 + 未知工作区 + 非 owner peer 拒绝（面板检索只走本地词面）。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeHost, callRoute } from './harness.mjs'
import * as plugin from '../index.js'
import { API_PREFIX, ROUTES } from '../plugins/http.js'
import { MEMORY_FILE, readMemory, saveMemory } from '../engine/store.js'
import { CURRENT_VERSION, REGISTRY_LATEST_URL, ANNOUNCEMENTS_URL } from '../engine/updates.js'
import { clearRecallTraces, noteRecallTrace } from '../engine/recall-trace.js'

const retrievalDefaults = { readOnlyTools: false, settingsTool: false, xiaoyuanTool: false, xiaoyuanOutfit: false, ragEnabled: true, embeddingMode: 'local', ollamaUrl: 'http://127.0.0.1:11434', embeddingBaseUrl: '', embeddingModel: '', embeddingApiKeySet: false, rerankMode: 'off', rerankBaseUrl: '', rerankModel: '', rerankApiKeySet: false, rerankTopN: 10 }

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

test('overview：返回单文件概览、接手区与待整理提示', async () => {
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
    assert.equal('state' in res.json, false, '概览不再返回健康状态')
    assert.equal('health' in res.json, false)
    assert.equal(res.json.handoffTitle, '接手')
    assert.equal(res.json.hasProjectFiles, false)
    assert.deepEqual(res.json.review, { count: 0, issues: [], conflicts: [], conflictCount: 0 })
    assert.deepEqual(res.json.status, { enabled: true, inject: true, tools: true, maxInjectChars: 1000, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly', ...retrievalDefaults })
    assert.deepEqual(res.json.projectSettings, { version: 1, enabled: true, scene: 'standard', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', memoryStyle: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, historyRetentionDays: 0, autoRecall: false, recallAliases: '', autoRecallMutedTitles: [], protectedTitles: [], pinnedTitles: [], decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false, exists: false })
    assert.deepEqual(res.json.projectHabits, { enabled: false, exists: false, chars: 0 })
    assert.equal(res.json.rules.global.scope, 'global')
    assert.ok(res.json.rules.global.path.endsWith('AGENTS.md'))
    assert.equal(res.json.rules.project.scope, 'project')
    assert.equal(res.json.rules.project.path, join(s.workspace, 'AGENTS.md'))
    assert.equal(res.json.rules.project.exists, false)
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
    assert.deepEqual(auto.json.projects, [s.workspace], '默认 profile 不能算作已知项目')
    assert.deepEqual(auto.json.review, { count: 0, issues: [], conflicts: [], conflictCount: 0 })
  } finally { s.cleanup() }
})

test('冲突处理接口：概览列出数值冲突，/conflict-resolve 按选择处理并拒绝过期 revision', async () => {
  const s = setup()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), [
      '# 项目记忆', '', '## 接手', '- 目标　验证冲突处理。', '',
      '## 服务端口', '- 服务默认监听端口是 8080。', '',
      '## 新端口', '- 服务默认监听端口是 9090。', '',
    ].join('\n'), 'utf8')
    const host = boot(s)
    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(overview.status, 200)
    assert.equal(overview.json.review.conflictCount, 1)
    const conflict = overview.json.review.conflicts[0]
    assert.deepEqual(conflict.titles, ['服务端口', '新端口'])
    assert.equal(conflict.aLine.includes('8080'), true)
    assert.equal(conflict.bLine.includes('9090'), true)

    const route = host.routes.get(`${API_PREFIX}/conflict-resolve`)
    const body = {
      action: 'keepA', aTitle: conflict.titles[0], bTitle: conflict.titles[1],
      aLine: conflict.aLine, bLine: conflict.bLine,
    }
    const stale = await callRoute(route, { method: 'POST', body: { ...body, expectedRevision: 'stale-rev' } })
    assert.equal(stale.status, 409)
    assert.equal(stale.json.code, 'REVISION_CONFLICT')

    const resolved = await callRoute(route, { method: 'POST', body: { ...body, expectedRevision: overview.json.revision } })
    assert.equal(resolved.status, 200)
    assert.equal(resolved.json.ok, true)
    const memory = readMemory(s.workspace)
    const titles = memory.sections.map((section) => section.title)
    assert.equal(titles.includes('新端口'), false, '保留 A 后删除只含 B 的冲突条目')
    assert.ok(memory.sections.find((section) => section.title === '服务端口')?.body.includes('8080'))
    const after = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(after.json.review.conflictCount, 0)
  } finally { s.cleanup() }
})

test('总控目录：未建立任何项目时不把 profile 当项目；活跃项目按待整理摘要列出并可进入详情', async () => {
  const s = setup()
  try {
    const profile = join(s.root, 'profile')
    mkdirSync(profile, { recursive: true })
    const host = fakeHost({ cwd: '', defaultDirectory: profile })
    plugin.apply(host.ctx, {})
    const overview = host.routes.get(`${API_PREFIX}/overview`)

    const empty = await callRoute(overview, { url: '/x?scope=hub' })
    assert.equal(empty.status, 200)
    assert.equal(empty.json.ok, true)
    assert.equal(empty.json.scope, 'hub')
    assert.deepEqual(empty.json.projects, [], '没有活跃/最近项目时总控为空，不能把 DSH profile 列为项目')
    assert.deepEqual(empty.json.status, { enabled: true, inject: true, tools: true, maxInjectChars: 1000, autoHabits: false, autoEvolve: false, memoryLimitChars: 0, subagentMode: 'readonly', ...retrievalDefaults })
    assert.equal(empty.json.habits.enabled, false)

    host.services.agents.list = () => [{ session: { id: 's2', header: { cwd: s.workspace } } }]
    const listed = await callRoute(overview, { url: '/x?scope=hub' })
    assert.equal(listed.status, 200)
    assert.equal(listed.json.projects.length, 1)
    const project = listed.json.projects[0]
    assert.equal(project.workspace, s.workspace)
    assert.equal(project.state, 'ready')
    assert.equal(project.exists, true)
    assert.equal(project.entries, 2)
    assert.equal(project.chars > 0, true)
    assert.equal(project.totalLines, 2)
    assert.ok(project.updatedAt > 0)
    assert.deepEqual(project.issues, [])
    assert.deepEqual(project.review, { count: 0, issues: [] })

    const selected = await callRoute(overview, { url: `/x?workspace=${encodeURIComponent(s.workspace)}` })
    assert.equal(selected.status, 200)
    assert.equal(selected.json.workspace, s.workspace)
    assert.ok(selected.json.handoff.includes('导出模块'))
    const section = await callRoute(host.routes.get(`${API_PREFIX}/section`), {
      url: `/x?workspace=${encodeURIComponent(s.workspace)}&title=${encodeURIComponent('决定')}`,
    })
    assert.equal(section.status, 200)
    assert.ok(section.json.content.includes('SQLite'))
  } finally { s.cleanup() }
})

test('总控目录：活跃会话关闭后记住最近项目；默认目录只有确实有记忆时才列入', async () => {
  const s = setup()
  try {
    const profile = join(s.root, 'profile')
    mkdirSync(profile, { recursive: true })
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: profile })
    plugin.apply(host.ctx, {})
    const overview = host.routes.get(`${API_PREFIX}/overview`)

    // 打开一次项目（inject/tool/面板任一入口都会记住），随后关闭活跃会话。
    const first = await callRoute(overview, { url: `/x?session=s1` })
    assert.equal(first.status, 200)
    host.services.agents.list = () => []
    host.services.agents.get = () => undefined

    const hub = await callRoute(overview, { url: '/x?scope=hub' })
    assert.equal(hub.status, 200)
    assert.deepEqual(hub.json.projects.map((project) => project.workspace), [s.workspace], '最近项目保留，profile 仍被排除')
    const auto = await callRoute(overview, { url: '/x' })
    assert.equal(auto.status, 200)
    assert.equal(auto.json.workspace, s.workspace, '无活跃会话时优先最近项目，而不是默认 profile 目录')
    const selected = await callRoute(overview, { url: `/x?workspace=${encodeURIComponent(s.workspace)}` })
    assert.equal(selected.status, 200)

    // 默认目录本身有 PROJECT_MEMORY.md 时，允许作为真实项目列入。
    const defaultProject = join(s.root, 'default-project')
    mkdirSync(defaultProject, { recursive: true })
    writeFileSync(join(defaultProject, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 默认目录项目。\n', 'utf8')
    const host2 = fakeHost({ cwd: '', defaultDirectory: defaultProject })
    plugin.apply(host2.ctx, {})
    const hub2 = await callRoute(host2.routes.get(`${API_PREFIX}/overview`), { url: '/x?scope=hub' })
    assert.equal(hub2.status, 200)
    assert.deepEqual(hub2.json.projects.map((project) => project.workspace), [defaultProject])
  } finally { s.cleanup() }
})

test('human panel API：提供本地全文检索；设置路由只接受 POST', () => {
  assert.deepEqual([...ROUTES].sort(), ['/announcements', '/bubble-line', '/bubble-models', '/conflict-resolve', '/events', '/graph', '/habits', '/history', '/history-clear', '/history-restore', '/initialize', '/injection-preview', '/learning', '/maintenance-report', '/memory-delete', '/memory-forget', '/memory-import', '/memory-quarantine', '/memory-recycle', '/merge-preview', '/merge-preview/apply', '/overview', '/post-write-check', '/project-settings', '/recall-latest', '/retrieval-models', '/rules', '/search', '/section', '/section-meta', '/session-override', '/settings', '/update', '/update-install', '/usage-feedback', '/workspace-hide', '/workspace-trust'])
  assert.equal(ROUTES.includes('/search'), true)
  assert.equal(ROUTES.includes('/health'), false, '不再提供健康检查路由')
})

test('工作区信任路由：默认阻断未信任项目，确认后恢复并可撤销', async () => {
  const s = setup()
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace, trusted: false })
    plugin.apply(host.ctx, {})
    const overview = host.routes.get(`${API_PREFIX}/overview`)
    const trust = host.routes.get(`${API_PREFIX}/workspace-trust`)
    const before = await callRoute(overview, { url: '/x' })
    assert.equal(before.status, 200)
    assert.equal(before.json.workspaceTrusted, false)
    const enabled = await callRoute(trust, { method: 'POST', url: '/x', body: { trusted: true } })
    assert.equal(enabled.status, 200)
    assert.equal(enabled.json.trusted, true)
    const after = await callRoute(overview, { url: '/x' })
    assert.equal(after.json.workspaceTrusted, true)
    const disabled = await callRoute(trust, { method: 'POST', url: '/x', body: { trusted: false } })
    assert.equal(disabled.status, 200)
    assert.equal(disabled.json.trusted, false)
  } finally { s.cleanup() }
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

test('默认目录位于 DSH profile：不把 profile 当项目，overview 返回无法确定目录', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-http-profile-'))
  const profile = join(root, '.dsh', 'profiles', 'desktop')
  mkdirSync(profile, { recursive: true })
  try {
    const host = fakeHost({ cwd: '', defaultDirectory: profile })
    plugin.apply(host.ctx, {})
    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(overview.status, 409)
    assert.equal(overview.json.code, 'WORKSPACE_UNRESOLVED')
    const hub = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?scope=hub' })
    assert.equal(hub.status, 200)
    assert.deepEqual(hub.json.projects, [])
    const created = await callRoute(host.routes.get(`${API_PREFIX}/section`), { url: '/x' })
    assert.equal(created.status, 409)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('总控目录：读取 DSH 持久工作区登记表，重启后无活跃会话也能列出所有项目', async () => {
  const s = setup()
  try {
    const other = join(s.root, 'second')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 第二个项目。\n', 'utf8')
    mkdirSync(join(other, '.projectmemory'), { recursive: true })
    writeFileSync(join(other, '.projectmemory', 'settings.json'), JSON.stringify({ version: 1, enabled: false, scene: 'dev', customGuidance: '' }), 'utf8')
    const profile = join(s.root, '.dsh', 'profiles', 'desktop')
    mkdirSync(profile, { recursive: true })
    const host = fakeHost({ cwd: '', defaultDirectory: profile, workspaces: [s.workspace, other, profile] })
    plugin.apply(host.ctx, {})
    const hub = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?scope=hub' })
    assert.equal(hub.status, 200)
    assert.deepEqual(hub.json.projects.map((project) => project.workspace), [s.workspace, other], '应列出持久工作区并过滤 profile')
    assert.equal(hub.json.projects[0].state, 'ready')
    assert.deepEqual(hub.json.projects[0].review.issues.map((item) => item.code), [])
    assert.equal(hub.json.projects[0].projectSettings.enabled, true, '总控项目条目带项目级设置')
    assert.equal(hub.json.projects[1].state, 'ready')
    assert.equal(hub.json.projects[1].projectSettings.enabled, false, '总控能读到关闭状态')
    assert.equal(hub.json.projects[1].projectSettings.scene, 'dev')
    const detail = await callRoute(host.routes.get(`${API_PREFIX}/overview`), {
      url: `/x?workspace=${encodeURIComponent(other)}`,
    })
    assert.equal(detail.status, 200)
    assert.ok(detail.json.handoff.includes('第二个项目'))
  } finally { s.cleanup() }
})

test('设置接口：POST 白名单校验并调用 ctx.settings.update；无设置服务返回明确错误', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/settings`)
    assert.ok(route, '应注册 /settings 路由')

    const get = await callRoute(route, { url: '/x' })
    assert.equal(get.status, 405)
    assert.equal(get.headers.allow, 'POST')

    const invalidJson = await callRoute(route, { method: 'POST', body: '{bad' })
    assert.equal(invalidJson.status, 400)
    const unknown = await callRoute(route, { method: 'POST', body: { enabled: false } })
    assert.equal(unknown.status, 400)
    const outOfRange = await callRoute(route, { method: 'POST', body: { maxInjectChars: 99999 } })
    assert.equal(outOfRange.status, 400)
    const wrongType = await callRoute(route, { method: 'POST', body: { inject: 'yes' } })
    assert.equal(wrongType.status, 400)
    const badLimit = await callRoute(route, { method: 'POST', body: { memoryLimitChars: 100001 } })
    assert.equal(badLimit.status, 400)
    const badLimitType = await callRoute(route, { method: 'POST', body: { memoryLimitChars: '8000' } })
    assert.equal(badLimitType.status, 400)
    const badScene = await callRoute(route, { method: 'POST', body: { scene: 'design' } })
    assert.equal(badScene.status, 400, 'scene 已移到项目设置，不再接受全局修改')
    assert.equal(host.settingsUpdates.length, 0)

    const ok = await callRoute(route, {
      method: 'POST',
      body: { inject: false, maxInjectChars: 1200, autoHabits: true, autoEvolve: true, memoryLimitChars: 8000 },
    })
    assert.equal(ok.status, 200)
    assert.equal(ok.json.ok, true)
    assert.deepEqual(host.settingsUpdates, [{
      namespace: 'dsh-meta-memory',
      patch: { inject: false, maxInjectChars: 1200, autoHabits: true, autoEvolve: true, memoryLimitChars: 8000 },
    }])
    assert.equal(ok.json.status.inject, false)
    assert.equal(ok.json.status.maxInjectChars, 1200)
    assert.equal(ok.json.status.autoHabits, true)
    assert.equal(ok.json.status.autoEvolve, true)
    assert.equal(ok.json.status.memoryLimitChars, 8000)

    const unlimited = await callRoute(route, { method: 'POST', body: { memoryLimitChars: 0 } })
    assert.equal(unlimited.status, 200)
    assert.equal(unlimited.json.status.memoryLimitChars, 0)

    const badEmbed = await callRoute(route, { method: 'POST', body: { embeddingMode: 'cloud' } })
    assert.equal(badEmbed.status, 400)
    const badRerank = await callRoute(route, { method: 'POST', body: { rerankMode: 'local' } })
    assert.equal(badRerank.status, 400)
    const secretSaved = await callRoute(route, {
      method: 'POST',
      body: {
        embeddingMode: 'openai', embeddingBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        embeddingModel: 'text-embedding-v4', embeddingApiKey: 'sk-embed-secret',
        rerankMode: 'dashscope', rerankModel: 'qwen3-rerank', rerankApiKey: 'sk-rerank-secret', rerankTopN: 8,
      },
    })
    assert.equal(secretSaved.status, 200)
    assert.equal(secretSaved.json.status.embeddingMode, 'openai')
    assert.equal(secretSaved.json.status.embeddingApiKeySet, true)
    assert.equal(secretSaved.json.status.rerankApiKeySet, true)
    assert.equal(secretSaved.json.status.rerankTopN, 8)
    assert.equal(JSON.stringify(secretSaved.json).includes('sk-embed-secret'), false, '响应不能回显 embedding key')
    assert.equal(JSON.stringify(secretSaved.json).includes('sk-rerank-secret'), false, '响应不能回显 rerank key')
    assert.equal('embeddingApiKey' in secretSaved.json.applied, false)
    const lastPatch = host.settingsUpdates.at(-1).patch
    assert.equal(lastPatch.embeddingApiKey, 'sk-embed-secret')
    assert.equal(lastPatch.rerankApiKey, 'sk-rerank-secret')

    const embedOff = await callRoute(route, { method: 'POST', body: { embeddingMode: 'off' } })
    assert.equal(embedOff.status, 200)
    assert.equal(embedOff.json.status.embeddingMode, 'off')
    assert.equal(embedOff.json.status.ragEnabled, true, '关闭语义召回来源不应连带关闭检索增强总开关')
    const ragOff = await callRoute(route, { method: 'POST', body: { ragEnabled: false } })
    assert.equal(ragOff.status, 200)
    assert.equal(ragOff.json.status.ragEnabled, false)
    assert.deepEqual(ragOff.json.applied, { ragEnabled: false })
    assert.deepEqual(host.settingsUpdates.at(-1).patch, { ragEnabled: false }, '总开关单独保存，不改写语义召回来源')

    const guest = await callRoute(route, { method: 'POST', body: { inject: true }, peer: { principal: { kind: 'guest' } } })
    assert.equal(guest.status, 403)

    delete host.services.settings
    const missing = await callRoute(route, { method: 'POST', body: { inject: true } })
    assert.equal(missing.status, 503)
    assert.equal(missing.json.code, 'SETTINGS_UNAVAILABLE')
  } finally { s.cleanup() }
})

test('项目设置接口：只接受 POST，按项目保存校验后的 scene/customGuidance，overview 能读回', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/project-settings`)
    assert.ok(route, '应注册 /project-settings 路由')
    const get = await callRoute(route, { url: '/x' })
    assert.equal(get.status, 405)
    assert.equal(get.headers.allow, 'POST')

    assert.equal((await callRoute(route, { method: 'POST', body: '{bad' })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { scene: 'poetic' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { enabled: 'no' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { autoHabits: 'yes' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { autoEvolve: 1 } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { memoryLimitChars: 100001 } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { memoryLimitChars: '8000' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { customGuidance: '字'.repeat(241) } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: {} })).status, 400)

    const before = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.deepEqual(before.json.projectSettings, { version: 1, enabled: true, scene: 'standard', customGuidance: '', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', memoryStyle: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, historyRetentionDays: 0, autoRecall: false, recallAliases: '', autoRecallMutedTitles: [], protectedTitles: [], pinnedTitles: [], decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false, exists: false })

    const ok = await callRoute(route, { method: 'POST', body: { scene: 'custom', customGuidance: '  只记 实验参数\n和结论  ' } })
    assert.equal(ok.status, 200)
    assert.equal(ok.json.ok, true)
    assert.deepEqual(ok.json.projectSettings, { version: 1, enabled: true, scene: 'custom', customGuidance: '只记 实验参数 和结论', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', memoryStyle: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, historyRetentionDays: 0, autoRecall: false, recallAliases: '', autoRecallMutedTitles: [], protectedTitles: [], pinnedTitles: [], decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false, exists: true })
    const stored = JSON.parse(readFileSync(join(s.workspace, '.projectmemory', 'settings.json'), 'utf8'))
    assert.deepEqual(stored, { version: 1, enabled: true, scene: 'custom', customGuidance: '只记 实验参数 和结论', memoryLanguage: 'auto', extraGuidance: '', captureMode: 'standard', memoryStyle: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, historyRetentionDays: 0, autoRecall: false, recallAliases: '', autoRecallMutedTitles: [], protectedTitles: [], pinnedTitles: [], decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false })

    const personalized = await callRoute(route, { method: 'POST', body: { memoryLanguage: 'en', memoryStyle: 'caveman', extraGuidance: '  只记英文结论  ', captureMode: 'explicit' } })
    assert.equal(personalized.status, 200)
    assert.equal(personalized.json.projectSettings.memoryLanguage, 'en')
    assert.equal(personalized.json.projectSettings.memoryStyle, 'caveman')
    assert.equal(personalized.json.projectSettings.extraGuidance, '只记英文结论')
    assert.equal(personalized.json.projectSettings.captureMode, 'explicit')
    assert.equal((await callRoute(route, { method: 'POST', body: { memoryLanguage: 'jp' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { captureMode: 'always' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { memoryStyle: 'poetic' } })).status, 400)
    assert.equal((await callRoute(route, { method: 'POST', body: { extraGuidance: '字'.repeat(241) } })).status, 400)

    const legacyStyle = await callRoute(route, { method: 'POST', body: { memoryStyle: 'compact' } })
    assert.equal(legacyStyle.status, 200)
    assert.equal(legacyStyle.json.projectSettings.memoryStyle, 'brief', '旧写法值读取/保存时兼容映射到新预设')
    await callRoute(route, { method: 'POST', body: { memoryStyle: 'caveman' } })
    const legacyScene = await callRoute(route, { method: 'POST', body: { scene: 'general' } })
    assert.equal(legacyScene.status, 200)
    assert.equal(legacyScene.json.projectSettings.scene, 'standard', '旧通用场景兼容映射到标准场景')

    const projectHabitOpts = await callRoute(route, { method: 'POST', body: { autoHabits: true, autoEvolve: true, memoryLimitChars: 8000 } })
    assert.equal(projectHabitOpts.status, 200)
    assert.equal(projectHabitOpts.json.projectSettings.autoHabits, true)
    assert.equal(projectHabitOpts.json.projectSettings.autoEvolve, true)
    assert.equal(projectHabitOpts.json.projectSettings.memoryLimitChars, 8000)
    assert.equal(projectHabitOpts.json.projectSettings.extraGuidance, '只记英文结论', '只改项目习惯/进化字段时保留其他个性化设置')
    assert.equal(projectHabitOpts.json.projectSettings.memoryLanguage, 'en')
    assert.equal(projectHabitOpts.json.projectSettings.memoryStyle, 'caveman', '只改项目习惯字段时保留记忆写法')

    const after = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.deepEqual(after.json.projectSettings, projectHabitOpts.json.projectSettings)
    const partial = await callRoute(route, { method: 'POST', body: { scene: 'dev' } })
    assert.equal(partial.status, 200)
    assert.equal(partial.json.projectSettings.customGuidance, '只记 实验参数 和结论', '只改 scene 时保留自定义说明')
    assert.equal(partial.json.projectSettings.enabled, true)

    const off = await callRoute(route, { method: 'POST', body: { enabled: false } })
    assert.equal(off.status, 200)
    assert.equal(off.json.projectSettings.enabled, false)
    assert.equal(off.json.projectSettings.scene, 'dev')
    const offOverview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(offOverview.json.projectSettings.enabled, false)

    const unknown = await callRoute(route, {
      method: 'POST',
      url: `/x?workspace=${encodeURIComponent('C:/not/opened')}`,
      body: { scene: 'dev' },
    })
    assert.equal(unknown.status, 409)
    assert.equal(unknown.json.code, 'WORKSPACE_UNKNOWN')
    const guest = await callRoute(route, { method: 'POST', body: { scene: 'dev' }, peer: { principal: { kind: 'guest' } } })
    assert.equal(guest.status, 403)
  } finally { s.cleanup() }
})

test('项目用户习惯接口：/habits?scope=project 按项目读写，与全局文件隔离；overview 返回 projectHabits', async () => {
  const s = setup()
  const oldHome = process.env.DSH_META_MEMORY_HOME
  const home = join(s.root, 'habits-home')
  process.env.DSH_META_MEMORY_HOME = home
  try {
    const host = boot(s)
    const habitsRoute = host.routes.get(`${API_PREFIX}/habits`)
    const projectUrl = `/x?scope=project&workspace=${encodeURIComponent(s.workspace)}`
    const initial = await callRoute(habitsRoute, { url: projectUrl })
    assert.equal(initial.status, 200)
    assert.equal(initial.json.scope, 'project')
    assert.equal(initial.json.enabled, false)
    assert.equal(initial.json.body, '')

    const settingsRoute = host.routes.get(`${API_PREFIX}/project-settings`)
    const savedSettings = await callRoute(settingsRoute, { method: 'POST', body: { autoHabits: true } })
    assert.equal(savedSettings.status, 200)

    const save = await callRoute(habitsRoute, {
      method: 'POST',
      url: projectUrl,
      body: { body: '- 本项目偏好：先给结论。', expectedRevision: initial.json.revision },
    })
    assert.equal(save.status, 200)
    assert.equal(save.json.scope, 'project')
    assert.equal(save.json.body, '- 本项目偏好：先给结论。')
    const file = join(s.workspace, '.projectmemory', 'habits', 'USER_HABITS.md')
    assert.equal(existsSync(file), true)
    assert.equal(readFileSync(file, 'utf8').includes('先给结论'), true)
    assert.equal(existsSync(join(home, 'USER_HABITS.md')), false, '项目习惯不写全局文件')

    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(overview.status, 200)
    assert.deepEqual(overview.json.projectHabits, { enabled: true, exists: true, chars: save.json.chars })
    assert.equal(overview.json.habits.enabled, false, '全局习惯仍默认关闭')
    assert.equal(overview.json.habits.exists, false)

    const globalHabits = await callRoute(habitsRoute, { url: '/x' })
    assert.equal(globalHabits.status, 200)
    assert.equal(globalHabits.json.scope, 'global')
    assert.equal(globalHabits.json.body, '')

    const clear = await callRoute(habitsRoute, {
      method: 'POST',
      url: projectUrl,
      body: { mode: 'delete', expectedRevision: save.json.revision },
    })
    assert.equal(clear.status, 200)
    assert.equal(clear.json.exists, false)
    assert.equal(existsSync(file), false)

    const unknown = await callRoute(habitsRoute, { url: `/x?scope=project&workspace=${encodeURIComponent('C:/not/opened')}` })
    assert.equal(unknown.status, 409)
    assert.equal(unknown.json.code, 'WORKSPACE_UNKNOWN')
  } finally {
    if (oldHome === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = oldHome
    s.cleanup()
  }
})

test('初始化接口：只接受 POST，空项目创建最小接手模板，已有记忆返回 409 不覆盖', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/initialize`)
    assert.ok(route, '应注册 /initialize 路由')
    const get = await callRoute(route, { url: '/x' })
    assert.equal(get.status, 405)
    assert.equal(get.headers.allow, 'POST')

    const existing = await callRoute(route, { method: 'POST', body: '{}' })
    assert.equal(existing.status, 409)
    assert.equal(existing.json.ok, false)
    assert.equal(existing.json.code, 'ALREADY_EXISTS')
    assert.ok(readFileSync(join(s.workspace, MEMORY_FILE), 'utf8').includes('导出模块'), '已有记忆不被覆盖')

    const empty = join(s.root, 'empty')
    mkdirSync(empty, { recursive: true })
    host.services.workspaceRegistry.list = () => [{ path: s.workspace }, { path: empty }]
    const created = await callRoute(route, {
      method: 'POST',
      url: `/x?workspace=${encodeURIComponent(empty)}`,
      body: '{}',
    })
    assert.equal(created.status, 200)
    assert.equal(created.json.ok, true)
    assert.equal(created.json.created, true)
    assert.equal(created.json.workspace, empty)
    assert.equal('state' in created.json, false)
    const content = readFileSync(join(empty, MEMORY_FILE), 'utf8')
    assert.ok(content.includes('## 接手'))
    assert.ok(content.includes('待补充'))

    const guest = await callRoute(route, {
      method: 'POST',
      url: `/x?workspace=${encodeURIComponent(empty)}`,
      body: '{}',
      peer: { principal: { kind: 'guest' } },
    })
    assert.equal(guest.status, 403)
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
    const anonymous = await callRoute(overview, { url: '/x', peer: null })
    assert.equal(anonymous.status, 403)
    assert.equal(anonymous.json.code, 'FORBIDDEN')
    const malformed = await callRoute(overview, { url: '/x', peer: {} })
    assert.equal(malformed.status, 403)
    assert.equal(malformed.json.code, 'FORBIDDEN')
  } finally { s.cleanup() }
})
test('公告与更新：/announcements 返回本地公告与当前版本；/update 检测 npm 版本并刷新远端公告，失败返回 502', async () => {
  const s = setup()
  const originalFetch = globalThis.fetch
  try {
    const host = boot(s)
    const announcementsRoute = host.routes.get(`${API_PREFIX}/announcements`)
    const updateRoute = host.routes.get(`${API_PREFIX}/update`)
    const installRoute = host.routes.get(`${API_PREFIX}/update-install`)
    assert.ok(announcementsRoute, '应注册 /announcements 路由')
    assert.ok(updateRoute, '应注册 /update 路由')
    assert.ok(installRoute, '应注册 /update-install 路由')
    assert.equal((await callRoute(installRoute, { method: 'GET' })).status, 405)

    const local = await callRoute(announcementsRoute, { url: '/x' })
    assert.equal(local.status, 200)
    assert.equal(local.json.ok, true)
    assert.equal(local.json.current, CURRENT_VERSION)
    assert.ok(Array.isArray(local.json.items) && local.json.items.length >= 1)
    assert.ok(local.json.items.some((item) => item.id === CURRENT_VERSION))
    assert.equal((await callRoute(announcementsRoute, { method: 'POST' })).status, 405)
    assert.equal((await callRoute(announcementsRoute, { peer: { principal: { kind: 'guest' } } })).status, 403)

    const calls = []
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      if (String(url) === REGISTRY_LATEST_URL) {
        return { ok: true, status: 200, async json() { return { version: '9.9.9' } } }
      }
      if (String(url) === ANNOUNCEMENTS_URL) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { items: [{ id: 'remote-1', title: { zh: '远端公告', en: 'Remote' }, body: { zh: '内容' } }] }
          },
        }
      }
      throw new Error(`unexpected url ${url}`)
    }
    const checked = await callRoute(updateRoute, { url: '/x' })
    assert.equal(checked.status, 200)
    assert.equal(checked.json.ok, true)
    assert.equal(checked.json.current, CURRENT_VERSION)
    assert.equal(checked.json.latest, '9.9.9')
    assert.equal(checked.json.hasUpdate, true)
    assert.equal(checked.json.url, 'https://github.com/qShan1/dsh-meta-memory/releases/tag/v9.9.9')
    assert.equal(checked.json.announcements[0].id, 'remote-1')
    assert.deepEqual(calls.map((call) => call.url).sort(), [ANNOUNCEMENTS_URL, REGISTRY_LATEST_URL].sort())
    assert.equal(calls.find((call) => call.url === REGISTRY_LATEST_URL).init.headers['user-agent'], `dsh-meta-memory/${CURRENT_VERSION}`)

    globalThis.fetch = async () => { throw new Error('offline') }
    const failed = await callRoute(updateRoute, { url: '/x' })
    assert.equal(failed.status, 502)
    assert.equal(failed.json.ok, false)
    assert.equal(failed.json.code, 'UPDATE_FETCH_FAILED')
    assert.equal(failed.json.current, CURRENT_VERSION)

    assert.equal((await callRoute(updateRoute, { method: 'POST' })).status, 405)
    assert.equal((await callRoute(updateRoute, { peer: { principal: { kind: 'guest' } } })).status, 403)
  } finally {
    globalThis.fetch = originalFetch
    s.cleanup()
  }
})

test('SSE /events：owner 建立事件流，写入时推送 write-start/write-end，断开后停止推送', async () => {
  const s = setup()
  try {
    const host = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace })
    plugin.apply(host.ctx, {})
    const route = host.routes.get(`${API_PREFIX}/events`)
    const handler = typeof route === 'function' ? route : route.handler
    const listeners = new Map()
    const req = {
      method: 'GET',
      url: `/x?session=s1&workspace=${encodeURIComponent(s.workspace)}`,
      on(event, fn) { listeners.set(event, fn) },
    }
    const chunks = []
    const res = {
      status: 0,
      headers: {},
      writeHead(status, headers) { this.status = status; this.headers = headers ?? {} },
      write(chunk) { chunks.push(String(chunk)); return true },
      on() {},
    }
    await handler(req, res, { principal: { kind: 'owner' } })
    assert.equal(res.status, 200)
    assert.match(res.headers['content-type'], /text\/event-stream/)
    assert.equal(res.headers['cache-control'], 'no-cache, no-transform')
    assert.equal(req.method, 'GET')
    assert.ok(chunks.join('').includes(': connected'), '连接后立即写入注释帧，避免缓冲')

    const write = await saveMemory(s.workspace, { title: '实时', body: '- 测试写入事件' })
    assert.equal(write.ok, true)
    const stream = chunks.join('')
    assert.ok(stream.includes('"type":"write-start"'), '写入开始事件')
    assert.ok(stream.includes('"type":"write-end"'), '写入结束事件')
    assert.ok(stream.includes('"title":"实时"'))
    assert.ok(stream.includes('"ok":true'))
    const dataFrames = chunks.filter((chunk) => chunk.startsWith('data: '))
    assert.ok(dataFrames.length >= 2)
    assert.equal(JSON.parse(dataFrames[0].slice(6)).type, 'write-start')
    assert.equal(JSON.parse(dataFrames[dataFrames.length - 1].slice(6)).type, 'write-end')

    listeners.get('close')()
    const count = chunks.length
    await saveMemory(s.workspace, { title: '关闭后', body: '- 不应再推送' })
    assert.equal(chunks.length, count, '连接关闭后取消订阅')

    const guest = await callRoute(route, { peer: { principal: { kind: 'guest' } } })
    assert.equal(guest.status, 403)
    const wrongMethod = await callRoute(route, { method: 'POST' })
    assert.equal(wrongMethod.status, 405)
  } finally { s.cleanup() }
})

test('项目维护接口：规则保存、隐藏与恢复项目、注入预览、衰退设置校验与删除记忆', async () => {
  const s = setup()
  const prevMetaHome = process.env.DSH_META_MEMORY_HOME
  const prevDshHome = process.env.DSH_HOME
  const envRoot = join(s.root, 'env')
  mkdirSync(join(envRoot, 'dsh'), { recursive: true })
  mkdirSync(join(envRoot, 'meta'), { recursive: true })
  process.env.DSH_HOME = join(envRoot, 'dsh')
  process.env.DSH_META_MEMORY_HOME = join(envRoot, 'meta')
  try {
    const host = boot(s)
    const wsQuery = `?workspace=${encodeURIComponent(s.workspace)}`

    const preview = await callRoute(host.routes.get(`${API_PREFIX}/injection-preview`), { url: `/x${wsQuery}` })
    assert.equal(preview.status, 200)
    assert.equal(preview.json.ok, true)
    assert.ok(preview.json.text.includes('导出模块'), '注入预览应包含当前项目记忆正文')
    assert.equal(typeof preview.json.chars, 'number')
    assert.equal(preview.json.entries, 2)

    const rulesRoute = host.routes.get(`${API_PREFIX}/rules`)
    assert.equal((await callRoute(rulesRoute, { url: '/x' })).status, 405)
    assert.equal((await callRoute(rulesRoute, { method: 'POST', body: { scope: 'bad', content: 'x' } })).status, 400)
    const globalSave = await callRoute(rulesRoute, { method: 'POST', body: { scope: 'global', content: '# 全局规则\n- 默认中文\n' } })
    assert.equal(globalSave.status, 200)
    assert.equal(globalSave.json.rules.global.exists, true)
    assert.ok(readFileSync(join(envRoot, 'dsh', 'AGENTS.md'), 'utf8').includes('全局规则'))
    const projectSave = await callRoute(rulesRoute, { method: 'POST', url: `/x${wsQuery}`, body: { scope: 'project', content: '# 项目规则\n' } })
    assert.equal(projectSave.status, 200)
    assert.ok(readFileSync(join(s.workspace, 'AGENTS.md'), 'utf8').includes('项目规则'))

    const hideRoute = host.routes.get(`${API_PREFIX}/workspace-hide`)
    const hidden = await callRoute(hideRoute, { method: 'POST', body: { workspace: s.workspace, hidden: true } })
    assert.equal(hidden.status, 200)
    assert.equal(hidden.json.hiddenCount, 1)
    const hubHidden = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?scope=hub' })
    assert.equal(hubHidden.json.projects.some((item) => item.workspace === s.workspace), false, '隐藏后的项目不应继续出现在总控列表')
    assert.equal(hubHidden.json.hiddenCount, 1)
    assert.equal(hubHidden.json.rules.global.exists, true, '总控应携带全局规则信息')
    const restored = await callRoute(hideRoute, { method: 'POST', body: { restoreAll: true } })
    assert.equal(restored.status, 200)
    assert.equal(restored.json.hiddenCount, 0)
    const hubRestored = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x?scope=hub' })
    assert.equal(hubRestored.json.projects.some((item) => item.workspace === s.workspace), true)

    const psRoute = host.routes.get(`${API_PREFIX}/project-settings`)
    assert.equal((await callRoute(psRoute, { method: 'POST', body: { tidyReminderDays: 5 } })).status, 400)
    assert.equal((await callRoute(psRoute, { method: 'POST', body: { decayEnabled: 'yes' } })).status, 400)
    const decayed = await callRoute(psRoute, { method: 'POST', body: { decayEnabled: false, tidyReminderDays: 30 } })
    assert.equal(decayed.status, 200)
    assert.equal(decayed.json.projectSettings.decayEnabled, false)
    assert.equal(decayed.json.projectSettings.tidyReminderDays, 30)

    const deleted = await callRoute(host.routes.get(`${API_PREFIX}/memory-delete`), { method: 'POST', body: {}, url: `/x${wsQuery}` })
    assert.equal(deleted.status, 200)
    assert.equal(deleted.json.removed, 2)
    assert.equal(existsSync(join(s.workspace, MEMORY_FILE)), false)
    assert.equal(existsSync(join(s.workspace, '.projectmemory')), false)
    assert.equal(existsSync(join(s.workspace, 'AGENTS.md')), true, '删除记忆不应带走项目规则文件')
  } finally {
    if (prevMetaHome === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = prevMetaHome
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    s.cleanup()
  }
})

test('条目元信息与本轮召回接口：保存复查日期、拒绝过期 revision、按工作区读取最近轨迹', async () => {
  clearRecallTraces()
  const s = setup()
  try {
    const host = boot(s)
    const metaRoute = host.routes.get(`${API_PREFIX}/section-meta`)
    assert.equal((await callRoute(metaRoute, { url: '/x' })).status, 405)

    const overview = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    const saved = await callRoute(metaRoute, {
      method: 'POST',
      body: { title: '决定', reviewAt: '2026-12-25', expectedRevision: overview.json.revision },
    })
    assert.equal(saved.status, 200)
    assert.equal(saved.json.ok, true)
    assert.equal(saved.json.section.reviewAt, '2026-12-25')
    assert.equal(saved.json.section.reviewDue, true)

    const stale = await callRoute(metaRoute, { method: 'POST', body: { title: '决定', reviewAt: '', expectedRevision: 'stale' } })
    assert.equal(stale.status, 409)
    assert.equal(stale.json.code, 'REVISION_CONFLICT')

    const missing = await callRoute(metaRoute, { method: 'POST', body: { title: '不存在', reviewAt: '2027-01-01' } })
    assert.equal(missing.status, 404)
    assert.equal(missing.json.code, 'NOT_FOUND')

    noteRecallTrace('sess-1', s.workspace, {
      reason: 'matched', used: 12,
      items: [{ title: '决定', excerpt: '用 SQLite。', matched: ['SQLite'] }],
    })
    const traceRoute = host.routes.get(`${API_PREFIX}/recall-latest`)
    const latest = await callRoute(traceRoute, { url: '/x?session=sess-1' })
    assert.equal(latest.status, 200)
    assert.equal(latest.json.trace.items[0].title, '决定')
    const none = await callRoute(traceRoute, { url: '/x' })
    assert.equal(none.status, 200)
    assert.equal(none.json.trace, null)
    const tooLong = await callRoute(traceRoute, { url: `/x?session=${'a'.repeat(201)}` })
    assert.equal(tooLong.status, 400)
    noteRecallTrace('sess-2', 'E:/not-this-workspace', { reason: 'matched', used: 12, items: [{ title: '决定', excerpt: '用 SQLite。', matched: ['SQLite'] }] })
    const mismatched = await callRoute(traceRoute, { url: '/x?session=sess-2' })
    assert.equal(mismatched.status, 200)
    assert.equal(mismatched.json.trace, null, '不同工作区不返回其他项目的召回轨迹')
  } finally {
    clearRecallTraces()
    s.cleanup()
  }
})

test('回收站接口：GET 列已删条目，POST 恢复带 revision，彻底删除后消失', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const recycleRoute = host.routes.get(`${API_PREFIX}/memory-recycle`)
    const q = `?workspace=${encodeURIComponent(s.workspace)}`
    const deleted = await saveMemory(s.workspace, { title: '决定', mode: 'delete' })
    assert.equal(deleted.ok, true)
    const listed = await callRoute(recycleRoute, { url: `/x${q}` })
    assert.equal(listed.status, 200)
    assert.equal(listed.json.items.length, 1)
    assert.equal(listed.json.items[0].title, '决定')
    assert.equal(listed.json.items[0].body, undefined, '列表不返回完整正文')
    assert.ok(listed.json.revision.length > 0)
    assert.equal(listed.json.recovered, false)

    await saveMemory(s.workspace, { title: '另一条', body: '- 备份测试。', mode: 'upsert' })
    await saveMemory(s.workspace, { title: '另一条', mode: 'delete' })
    writeFileSync(join(s.workspace, '.projectmemory', 'recycle.json'), '{ broken primary', 'utf8')
    const recoveredList = await callRoute(recycleRoute, { url: `/x${q}` })
    assert.equal(recoveredList.status, 200)
    assert.equal(recoveredList.json.recovered, true)
    assert.equal(recoveredList.json.items.length, 1)
    assert.equal(recoveredList.json.items[0].title, '决定')

    const stale = await callRoute(recycleRoute, { method: 'POST', url: `/x${q}`, body: { action: 'restore', id: listed.json.items[0].id, expectedRevision: 'stale' } })
    assert.equal(stale.status, 409)
    const restored = await callRoute(recycleRoute, { method: 'POST', url: `/x${q}`, body: { action: 'restore', id: listed.json.items[0].id, expectedRevision: listed.json.revision } })
    assert.equal(restored.status, 200)
    assert.equal(restored.json.ok, true)
    assert.ok(readMemory(s.workspace).sections.some((section) => section.title === '决定'))
    assert.equal(readMemory(s.workspace).sections.find((section) => section.title === '决定').body.includes('SQLite'), true)

    await saveMemory(s.workspace, { title: '决定', mode: 'delete' })
    const again = await callRoute(recycleRoute, { url: `/x${q}` })
    const purged = await callRoute(recycleRoute, { method: 'POST', url: `/x${q}`, body: { action: 'purge', id: again.json.items[0].id } })
    assert.equal(purged.status, 200)
    const empty = await callRoute(recycleRoute, { url: `/x${q}` })
    assert.equal(empty.json.items.length, 0)
  } finally { s.cleanup() }
})

test('旧记忆导入接口：扫描标出同名候选，导入所选条目并拒绝空内容', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/memory-import`)
    const q = `?workspace=${encodeURIComponent(s.workspace)}`
    const scan = await callRoute(route, {
      method: 'POST',
      url: `/x${q}`,
      body: { action: 'scan', text: '# 旧记录\n\n## 决定\n- 新说法\n\n## 发布约定\n- 先跑测试再发布。' },
    })
    assert.equal(scan.status, 200)
    assert.equal(scan.json.candidates.length, 2)
    const existing = scan.json.candidates.find((item) => item.title === '决定')
    const fresh = scan.json.candidates.find((item) => item.title === '发布约定')
    assert.equal(existing.exists, true)
    assert.equal(fresh.exists, false)
    assert.match(fresh.body, /先跑测试/)

    const imported = await callRoute(route, {
      method: 'POST',
      url: `/x${q}`,
      body: { action: 'import', sections: [{ title: fresh.title, body: fresh.body }] },
    })
    assert.equal(imported.status, 200)
    assert.equal(imported.json.imported, 1)
    assert.ok(readMemory(s.workspace).sections.some((section) => section.title === '发布约定'))

    const blank = await callRoute(route, { method: 'POST', url: `/x${q}`, body: { action: 'scan', text: '   ' } })
    assert.equal(blank.status, 400)
    const none = await callRoute(route, { method: 'POST', url: `/x${q}`, body: { action: 'import', sections: [] } })
    assert.equal(none.status, 400)
  } finally { s.cleanup() }
})

test('usage-feedback：记录采用/未采用，并在 overview 的条目上返回反馈', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/usage-feedback`)
    const bad = await callRoute(route, { method: 'POST', body: { title: '', outcome: 'adopted' } })
    assert.equal(bad.status, 400)
    const badOutcome = await callRoute(route, { method: 'POST', body: { title: '决定', outcome: 'maybe' } })
    assert.equal(badOutcome.status, 400)

    const before = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    assert.equal(before.json.tree.sections.find((item) => item.title === '决定').feedback, null)

    const adopted = await callRoute(route, { method: 'POST', body: { title: '决定', outcome: 'adopted' } })
    assert.equal(adopted.status, 200)
    assert.equal(adopted.json.feedback.outcome, 'adopted')
    assert.equal(adopted.json.feedback.adoptedCount, 1)

    const after = await callRoute(host.routes.get(`${API_PREFIX}/overview`), { url: '/x' })
    const decided = after.json.tree.sections.find((item) => item.title === '决定')
    assert.equal(decided.feedback.outcome, 'adopted')
    assert.equal(decided.feedback.adoptedCount, 1)
    assert.ok(decided.retention >= before.json.tree.sections.find((item) => item.title === '决定').retention)
    assert.equal(after.json.tree.sections.find((item) => item.title === '接手').feedback, null)
  } finally { s.cleanup() }
})

test('memory-import：来源名进入扫描/导入，origins 可查可撤销', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/memory-import`)
    const text = '## 决定\n\n- 新的一条\n\n## 新主题\n\n- 内容\n'
    const scanned = await callRoute(route, { method: 'POST', body: { action: 'scan', text, sourceName: '旧笔记.md' } })
    assert.equal(scanned.status, 200)
    assert.equal(scanned.json.sourceName, '旧笔记.md')
    assert.equal(scanned.json.candidates.length, 2)
    assert.equal(scanned.json.candidates[0].skip, true)
    assert.equal(scanned.json.candidates[1].skip, false)

    const imported = await callRoute(route, { method: 'POST', body: { action: 'import', sourceName: '旧笔记.md', sections: [{ title: '新主题', body: '- 内容' }] } })
    assert.equal(imported.status, 200)
    assert.equal(imported.json.origin?.sourceName, '旧笔记.md')
    assert.equal(imported.json.origin?.registered, 1)

    const listed = await callRoute(route, { method: 'POST', body: { action: 'origins' } })
    assert.equal(listed.status, 200)
    assert.equal(listed.json.origins.length, 1)
    const sourceId = listed.json.origins[0].sourceId
    assert.ok(sourceId)
    assert.equal(listed.json.origins[0].entries[0].title, '新主题')

    const revoked = await callRoute(route, { method: 'POST', body: { action: 'revoke-origin', sourceId } })
    assert.equal(revoked.status, 200)
    const after = await callRoute(route, { method: 'POST', body: { action: 'origins' } })
    assert.equal(after.json.origins.length, 0)
    const missing = await callRoute(route, { method: 'POST', body: { action: 'revoke-origin', sourceId: 'nope' } })
    assert.equal(missing.status, 404)
  } finally { s.cleanup() }
})

test('merge-preview：只读返回重复/相近分组预览，不改动记忆文件；未信任工作区与现有只读路由一致', async () => {
  const s = setup()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), [
      '# 项目记忆', '', '## 接手', '- 目标　验证合并预览。', '',
      '## 端口方案 A', '- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。', '',
      '## 端口方案 B', '- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。', '',
    ].join('\n'), 'utf8')
    const host = boot(s)
    const route = host.routes.get(`${API_PREFIX}/merge-preview`)
    assert.ok(route, '应注册 /merge-preview 路由')

    const beforeBytes = readFileSync(join(s.workspace, MEMORY_FILE))
    const res = await callRoute(route, { url: '/x' })
    assert.equal(res.status, 200)
    assert.equal(res.json.ok, true)
    assert.equal(res.json.readOnly, true)
    assert.equal(typeof res.json.runId, 'string')
    assert.ok(res.json.runId.length > 0)
    assert.equal(typeof res.json.fingerprint, 'string')
    assert.ok(res.json.fingerprint.length > 0)
    assert.ok(Array.isArray(res.json.groups))
    assert.equal(res.json.entryCount, 2, '接手区不参与合并分组')
    assert.deepEqual(res.json.summary, {
      duplicate: res.json.groups.filter((g) => g.type === 'duplicate').length,
      similar: res.json.groups.filter((g) => g.type === 'similar').length,
      conflict: res.json.groups.filter((g) => g.type === 'conflict').length,
      total: res.json.groups.length,
    })
    const dup = res.json.groups.find((g) => g.type === 'duplicate')
    assert.ok(dup, '两条正文重合的条目应被分到重复组')
    assert.deepEqual([...dup.titles].sort(), ['端口方案 A', '端口方案 B'])
    assert.ok(dup.suggestedKeep.title)
    assert.ok(Array.isArray(dup.members) && dup.members.length === 2)

    const afterBytes = readFileSync(join(s.workspace, MEMORY_FILE))
    assert.ok(beforeBytes.equals(afterBytes), '只读预览不能改动记忆文件')

    // 未信任工作区：与 /overview 等现有只读 GET 路由一样放行，不在这里做信任阻断。
    const untrusted = fakeHost({ cwd: s.workspace, defaultDirectory: s.workspace, trusted: false })
    plugin.apply(untrusted.ctx, {})
    const un = await callRoute(untrusted.routes.get(`${API_PREFIX}/merge-preview`), { url: '/x' })
    assert.equal(un.status, 200)
    assert.equal(un.json.ok, true)
  } finally { s.cleanup() }
})

test('merge-preview/apply：POST 应用勾选分组，成功后预览分组消失；409/400 错误路径与现有写路由一致', async () => {
  const s = setup()
  try {
    writeFileSync(join(s.workspace, MEMORY_FILE), [
      '# 项目记忆', '', '## 接手', '- 目标　验证合并写回接口。', '',
      '## 端口方案 A', '- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。', '',
      '## 端口方案 B', '- 服务默认监听端口是 8080，所有对外请求都经过本机回环地址转发到本地进程。', '',
      '## 开发配置', '- 请求超时时间 30 秒，最多重试 3 次。', '',
      '## 生产配置', '- 请求超时时间 60 秒，最多重试 3 次。', '',
    ].join('\n'), 'utf8')
    const host = boot(s)
    const previewRoute = host.routes.get(`${API_PREFIX}/merge-preview`)
    const applyRoute = host.routes.get(`${API_PREFIX}/merge-preview/apply`)
    assert.ok(applyRoute, '应注册 /merge-preview/apply 路由')

    const methodOnly = await callRoute(applyRoute, { url: '/x' })
    assert.equal(methodOnly.status, 405)
    assert.equal(methodOnly.headers.allow, 'POST')

    const preview = await callRoute(previewRoute, { url: '/x' })
    assert.equal(preview.status, 200)
    const dup = preview.json.groups.find((group) => group.type === 'duplicate')
    const conflict = preview.json.groups.find((group) => group.type === 'conflict')
    assert.ok(dup && conflict)
    const revision = readMemory(s.workspace).revision

    // 冲突组必须人工确认：400
    const conflictRes = await callRoute(applyRoute, {
      method: 'POST',
      body: { runId: preview.json.runId, groupIds: [conflict.id], expectedRevision: revision },
    })
    assert.equal(conflictRes.status, 400)
    assert.equal(conflictRes.json.code, 'CONFLICT_REQUIRES_REVIEW')

    // 预览过期：409
    const stale = await callRoute(applyRoute, {
      method: 'POST',
      body: { runId: 'mp-stale-runid', groupIds: [dup.id], expectedRevision: revision },
    })
    assert.equal(stale.status, 409)
    assert.equal(stale.json.code, 'STALE_PREVIEW')

    // 版本不匹配：409，不落盘
    const revConflict = await callRoute(applyRoute, {
      method: 'POST',
      body: { runId: preview.json.runId, groupIds: [dup.id], expectedRevision: 'stale-rev' },
    })
    assert.equal(revConflict.status, 409)
    assert.equal(revConflict.json.code, 'REVISION_CONFLICT')

    // 非法分组：400
    const invalid = await callRoute(applyRoute, {
      method: 'POST',
      body: { runId: preview.json.runId, groupIds: ['not-a-group'], expectedRevision: revision },
    })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.json.code, 'INVALID_GROUP')

    // 成功应用重复组
    const ok = await callRoute(applyRoute, {
      method: 'POST',
      body: { runId: preview.json.runId, groupIds: [dup.id], expectedRevision: revision },
    })
    assert.equal(ok.status, 200)
    assert.equal(ok.json.ok, true)
    assert.deepEqual(ok.json.appliedGroupIds, [dup.id])
    assert.equal(ok.json.keptTitles.length, 1)
    assert.ok(ok.json.removedTitles.includes('端口方案 B'))

    const memory = readMemory(s.workspace)
    const titles = memory.sections.map((section) => section.title)
    assert.equal(titles.includes('端口方案 B'), false)
    assert.ok(memory.sections.find((section) => section.title === dup.suggestedKeep.title).body.includes('8080'))

    const after = await callRoute(previewRoute, { url: '/x' })
    assert.equal(after.status, 200)
    assert.equal(after.json.groups.find((group) => group.type === 'duplicate'), undefined, '合并后重复分组应消失')
    assert.ok(after.json.groups.some((group) => group.type === 'conflict'), '冲突组仍保留待人工处理')
  } finally { s.cleanup() }
})

test('overview：usageFeedback 返回近 28 天按天统计，记录采用后 totalAdopted 增加', async () => {
  const s = setup()
  try {
    const host = boot(s)
    const overview = host.routes.get(`${API_PREFIX}/overview`)
    const feedback = host.routes.get(`${API_PREFIX}/usage-feedback`)

    const before = await callRoute(overview, { url: '/x' })
    assert.equal(before.status, 200)
    const uf = before.json.usageFeedback
    assert.ok(uf, '概览应返回 usageFeedback')
    assert.equal(uf.days, 28)
    assert.equal(uf.weeks, 4)
    assert.equal(uf.cells.length, 28)
    for (const cell of uf.cells) {
      assert.ok(typeof cell.date === 'string' && cell.date.length === 10)
      assert.equal(typeof cell.adopted, 'number')
      assert.equal(typeof cell.rejected, 'number')
      assert.equal(typeof cell.total, 'number')
      assert.equal(cell.total, cell.adopted + cell.rejected)
    }
    assert.equal(uf.totalAdopted, 0)
    assert.equal(uf.totalRejected, 0)
    assert.equal(uf.activeDays, 0)
    assert.ok(typeof uf.start === 'string' && uf.start.length === 10)
    assert.ok(typeof uf.end === 'string' && uf.end.length === 10)

    const adopted = await callRoute(feedback, { method: 'POST', body: { title: '决定', outcome: 'adopted' } })
    assert.equal(adopted.status, 200)

    const after = await callRoute(overview, { url: '/x' })
    const uf2 = after.json.usageFeedback
    assert.equal(uf2.totalAdopted, 1)
    assert.equal(uf2.totalRejected, 0)
    assert.equal(uf2.activeDays, 1)
    const todayCell = uf2.cells.find((cell) => cell.date === uf2.end)
    assert.equal(todayCell.adopted, 1)
    assert.equal(todayCell.total, 1)

    const rejected = await callRoute(feedback, { method: 'POST', body: { title: '接手', outcome: 'rejected' } })
    assert.equal(rejected.status, 200)
    const afterReject = await callRoute(overview, { url: '/x' })
    assert.equal(afterReject.json.usageFeedback.totalRejected, 1)
    assert.equal(afterReject.json.usageFeedback.totalAdopted, 1)
  } finally { s.cleanup() }
})
