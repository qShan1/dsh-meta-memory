// MCP stdio 桥测试：initialize、tools/list、tools/call（检索/读取/写入）与只读模式。

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MEMORY_FILE, getSection } from '../engine/store.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const mcpPath = join(root, 'bin', 'meta-memory-mcp.mjs')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function startMcp(workspace, extra = [], { trusted = true } = {}) {
  const trustArgs = trusted ? ['--trust-workspace'] : []
  const child = spawn(process.execPath, [mcpPath, '--workspace', workspace, ...trustArgs, ...extra], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, DSH_META_MEMORY_HOME: join(dirname(workspace), '.meta-memory-home') },
  })
  let buffer = ''
  const pending = []
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let at
    while ((at = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, at).trim()
      buffer = buffer.slice(at + 1)
      if (line === '') continue
      const msg = JSON.parse(line)
      const index = pending.findIndex((item) => item.id === msg.id)
      if (index !== -1) pending.splice(index, 1)[0].resolve(msg)
    }
  })
  let nextId = 1
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++
    pending.push({ id, resolve })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    setTimeout(() => reject(new Error(`MCP timeout: ${method}`)), 5000)
  })
  const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n')
  return { child, request, notify }
}

test('MCP：initialize / tools/list / 只读工具 / 写入工具', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-mcp-'))
  const workspace = join(sandbox, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标 MCP 桥接\n\n## 决定\n- 保持 Markdown 单一事实源\n', 'utf8')
  const { child, request, notify } = startMcp(workspace, ['--allow-write'])
  try {
    const init = await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    assert.equal(init.result.serverInfo.name, 'meta-memory')
    assert.equal(init.result.serverInfo.version, pkg.version)
    assert.equal(init.result.capabilities.tools.listChanged, false)
    notify('notifications/initialized', {})
    const list = await request('tools/list', {})
    assert.deepEqual(list.result.tools.map((t) => t.name).sort(), [
      'meta_memory_list', 'meta_memory_read', 'meta_memory_search', 'meta_memory_update',
    ])
    assert.equal(list.result.tools.some((t) => t.name === 'meta_memory_health'), false, '健康检查工具已移除')

    const catalog = await request('tools/call', { name: 'meta_memory_list', arguments: {} })
    assert.equal(catalog.result.isError, undefined)
    assert.ok(catalog.result.content[0].text.includes('目录（共 2 条）'))
    assert.match(catalog.result.content[0].text, /\[revision [0-9a-f]+\]/, 'MCP 目录结果应附 revision')
    const search = await request('tools/call', { name: 'meta_memory_search', arguments: { query: 'Markdown' } })
    assert.equal(search.result.isError, undefined)
    assert.ok(search.result.content[0].text.includes('决定'))
    const read = await request('tools/call', { name: 'meta_memory_read', arguments: {} })
    assert.ok(read.result.content[0].text.includes('MCP 桥接'))
    assert.match(read.result.content[0].text, /\[revision [0-9a-f]+\]/, 'MCP 读取结果应附 revision 供 expectedRevision 使用')

    const update = await request('tools/call', { name: 'meta_memory_update', arguments: { title: '约定', kind: 'decision', appliesTo: '生产', body: '- 使用 MCP 共享记忆' } })
    assert.equal(update.result.isError, undefined, JSON.stringify(update))
    assert.match(update.result.content[0].text, /\[revision [0-9a-f]+\]/, 'MCP 写入成功应返回新 revision')
    assert.ok(getSection(workspace, '约定')?.body.includes('使用 MCP 共享记忆'), '非接手条目应写入 .projectmemory 分片并可读回')
    const lookup = (appliesTo) => request('tools/call', { name: 'meta_memory_search', arguments: { query: 'MCP', kind: 'decision', appliesTo } })
    const found = (await lookup('生产')).result.content[0].text
    assert.match(found, /来源 .projectmemory/)
    assert.match(found, /\[revision [0-9a-f]+\]/)
    assert.match((await lookup('测试')).result.content[0].text, /没有符合/)
    const append = await request('tools/call', { name: 'meta_memory_update', arguments: { title: '约定', mode: 'append', body: '- 追加一条约定' } })
    assert.equal(append.result.isError, undefined, JSON.stringify(append))
    assert.ok(getSection(workspace, '约定')?.body.includes('使用 MCP 共享记忆'))
    assert.ok(getSection(workspace, '约定')?.body.includes('追加一条约定'))
  } finally {
    child.kill()
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('MCP：--read-only=true 也生效，不暴露写入工具', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-mcp-ro-eq-'))
  const workspace = join(sandbox, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标\n', 'utf8')
  const { child, request } = startMcp(workspace, ['--read-only=true'])
  try {
    const list = await request('tools/list', {})
    assert.equal(list.result.tools.some((t) => t.name === 'meta_memory_update'), false)
    const update = await request('tools/call', { name: 'meta_memory_update', arguments: { title: 'x', body: 'y' } })
    assert.equal(update.result.isError, true)
    assert.equal(readFileSync(join(workspace, MEMORY_FILE), 'utf8').includes('## x'), false)
  } finally {
    child.kill()
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('MCP：显式取消信任的工作区不暴露工具，--trust-workspace 可恢复信任', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-mcp-trust-'))
  const workspace = join(sandbox, 'ws')
  const home = join(sandbox, '.meta-memory-home')
  mkdirSync(workspace, { recursive: true })
  mkdirSync(home, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标\n', 'utf8')
  writeFileSync(join(home, 'trusted-workspaces.json'), JSON.stringify({ version: 2, untrusted: [workspace] }), 'utf8')
  const { child, request } = startMcp(workspace, [], { trusted: false })
  try {
    const list = await request('tools/list', {})
    assert.deepEqual(list.result.tools, [])
    const result = await request('tools/call', { name: 'meta_memory_list', arguments: {} })
    assert.equal(result.result.isError, true)
    assert.match(result.result.content[0].text, /尚未信任/)
  } finally {
    child.kill()
  }
  const revived = startMcp(workspace, [], { trusted: true })
  try {
    const list = await revived.request('tools/list', {})
    assert.ok(list.result.tools.length > 0, '--trust-workspace 将显式不信任的工作区恢复为默认信任')
  } finally {
    revived.child.kill()
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('MCP：错误消息不泄露本机绝对路径', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-mcp-missing-'))
  const workspace = join(sandbox, 'missing-ws')
  const { child, request } = startMcp(workspace)
  try {
    const result = await request('tools/call', { name: 'meta_memory_list', arguments: {} })
    assert.equal(result.result.isError, true)
    const message = result.result.content[0].text
    assert.ok(message.includes('工作区不存在或不可读'))
    assert.equal(message.includes(sandbox), false, '不应回传本机临时目录路径')
    assert.equal(message.includes(workspace), false)
  } finally {
    child.kill()
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('MCP：--read-only 不暴露且拒绝写入', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-mcp-ro-'))
  const workspace = join(sandbox, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标\n', 'utf8')
  const { child, request } = startMcp(workspace, ['--read-only'])
  try {
    const list = await request('tools/list', {})
    assert.equal(list.result.tools.some((t) => t.name === 'meta_memory_update'), false)
    assert.equal(list.result.tools.some((t) => t.name === 'meta_memory_list'), true, '只读模式仍应提供目录工具')
    const catalog = await request('tools/call', { name: 'meta_memory_list', arguments: {} })
    assert.equal(catalog.result.isError, undefined)
    assert.ok(catalog.result.content[0].text.includes('接手'))
    const update = await request('tools/call', { name: 'meta_memory_update', arguments: { title: 'x', body: 'y' } })
    assert.equal(update.result.isError, true)
    assert.equal(existsSync(join(workspace, MEMORY_FILE)), true)
    assert.equal(readFileSync(join(workspace, MEMORY_FILE), 'utf8').includes('## x'), false)
  } finally {
    child.kill()
    rmSync(sandbox, { recursive: true, force: true })
  }
})
