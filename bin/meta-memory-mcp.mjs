#!/usr/bin/env node
// 元记忆 MCP 桥（零依赖，stdio + NDJSON，JSON-RPC 2.0）。
// 让 Claude Code / Codex / Cursor 等 MCP 客户端共享同一份项目记忆（入口 PROJECT_MEMORY.md + .projectmemory/ 分片）。
// 用法：node bin/meta-memory-mcp.mjs [--workspace <dir>] [--read-only]
// 环境变量：META_MEMORY_WORKSPACE=<dir>

import { readFileSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { projectTools } from '../engine/tool-inputs.js'
import { modelOutput } from '../engine/model-output.js'
import { activeSettings } from '../engine/project-settings.js'
import { redactLocalPaths } from '../engine/store.js'
import { toolSearch, toolList, toolRead, toolUpdate } from '../engine/actions.js'
import { recheckEntryWrite } from '../engine/entry-guard.js'
import { isWorkspaceTrusted, setWorkspaceTrusted } from '../engine/workspace-trust.js'

const here = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(resolve(here, '..', 'package.json'), 'utf8'))
const args = process.argv.slice(2)
const workspaceArg = args.indexOf('--workspace')
const workspaceNext = workspaceArg >= 0 ? args[workspaceArg + 1] : undefined
const workspace = resolve(workspaceNext !== undefined && !workspaceNext.startsWith('--')
  ? workspaceNext
  : (process.env.META_MEMORY_WORKSPACE || process.cwd()))
const allowWriteArg = args.find((arg) => arg === '--allow-write' || arg.startsWith('--allow-write='))
const allowWrite = allowWriteArg !== undefined && !/^false$/i.test(allowWriteArg.split('=')[1] ?? '')
const readOnlyArg = args.find((arg) => arg === '--read-only' || arg.startsWith('--read-only='))
const readOnly = !allowWrite || (readOnlyArg !== undefined && !/^false$/i.test(readOnlyArg.split('=')[1] ?? ''))
const trustWorkspace = args.includes('--trust-workspace')

if (trustWorkspace) setWorkspaceTrusted(workspace, true)

function assertWorkspace() {
  try {
    if (!statSync(workspace).isDirectory()) throw new Error('not a directory')
  } catch {
    throw new Error('工作区不存在或不可读。')
  }
}

const text = (value) => [{ type: 'text', text: String(value ?? '') }]
const withRevision = (message, revision) => `${message}${typeof revision === 'string' && revision !== '' ? `\n\n[revision ${revision}]` : ''}`
const tools = Object.entries(projectTools).filter(([kind]) => !readOnly || kind !== 'update')
  .map(([, { name, description, parameters }]) => ({ name, description, inputSchema: parameters }))

async function callTool(name, input) {
  assertWorkspace()
  if (!isWorkspaceTrusted(workspace)) return { isError: true, content: text('此工作区尚未信任（已在项目设置取消信任），请在项目设置重新信任，或用 --trust-workspace 明确启用。') }
  if (!activeSettings(workspace)) return { isError: true, content: text('项目记忆已关闭或配置不可读。') }
  const a = input && typeof input === 'object' ? input : {}
  if (name === 'meta_memory_search') {
    const result = toolSearch(workspace, a)
    return result.ok ? { content: text(modelOutput('search', a, result, true)) } : { isError: true, content: text(result.message) }
  }
  if (name === 'meta_memory_list') {
    const result = toolList(workspace)
    return result.ok ? { content: text(modelOutput('list', a, result, true)) } : { isError: true, content: text(result.message) }
  }
  if (name === 'meta_memory_read') {
    const result = toolRead(workspace, a)
    if (!result.ok) return { isError: true, content: text(result.message) }
    return { content: text(modelOutput('read', a, result, true)) }
  }
  if (name === 'meta_memory_update') {
    if (readOnly) return { isError: true, content: text('当前 MCP 服务为只读模式；如需写入请用 --allow-write 启动。') }
    if (a.mode !== 'delete' && typeof a.title === 'string' && typeof a.body === 'string') {
      const blocked = recheckEntryWrite(workspace, a.title, a.body)
      if (blocked) return { isError: true, content: text(blocked.message) }
    }
    const result = await toolUpdate(workspace, a)
    if (!result.ok) return { isError: true, content: text(result.message) }
    return { content: text(withRevision(result.message, result.revision)) }
  }
  return { isError: true, content: text(`没有这个工具：${name}`) }
}

const send = (message) => { process.stdout.write(JSON.stringify(message) + '\n') }

async function handle(message) {
  if (message === null || typeof message !== 'object' || message.jsonrpc !== '2.0') {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } })
    return
  }
  const { id, method, params } = message
  const isNotification = id === undefined || id === null
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: { protocolVersion: '2024-11-05', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'meta-memory', version: pkg.version } },
    })
    return
  }
  if (method === 'ping') {
    if (!isNotification) send({ jsonrpc: '2.0', id, result: {} })
    return
  }
  if (method === 'tools/list') { send({ jsonrpc: '2.0', id, result: { tools: isWorkspaceTrusted(workspace) && activeSettings(workspace) ? tools : [] } }); return }
  if (method === 'tools/call') {
    try {
      const result = await callTool(params?.name, params?.arguments)
      send({ jsonrpc: '2.0', id, result })
    } catch (error) {
      send({ jsonrpc: '2.0', id, result: { isError: true, content: text(redactLocalPaths(error instanceof Error ? error.message : String(error))) } })
    }
    return
  }
  if (!isNotification) send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${String(method)}` } })
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  if (line.length > 1024 * 1024) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request line exceeds 1 MiB limit' } })
    return
  }
  const trimmed = line.trim()
  if (trimmed === '') return
  let message
  try {
    message = JSON.parse(trimmed)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    return
  }
  handle(message).catch((error) => {
    if (message?.id !== undefined && message?.id !== null) {
      send({ jsonrpc: '2.0', id: message.id, error: { code: -32603, message: redactLocalPaths(error instanceof Error ? error.message : String(error)) } })
    }
  })
})
