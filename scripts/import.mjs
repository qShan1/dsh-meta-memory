// 从可移植 JSON（meta-memory/v2）导入项目记忆。
// 用法：node scripts/import.mjs <workspace> <file.json> [--replace]

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { importMemory } from '../engine/portable.js'

const args = process.argv.slice(2)
const replace = args.includes('--replace')
const positional = args.filter((arg) => !arg.startsWith('--'))
const workspaceInput = positional[0] || process.env.META_MEMORY_WORKSPACE || ''
const fileInput = positional[1] || ''
if (workspaceInput === '' || fileInput === '') {
  console.error('用法：node scripts/import.mjs <workspace> <file.json> [--replace]')
  process.exit(1)
}
const workspace = resolve(workspaceInput)
const file = fileInput
let data
try {
  data = JSON.parse(readFileSync(resolve(file), 'utf8'))
} catch (error) {
  console.error(`[meta-memory] 读取失败：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
const result = await importMemory(workspace, data, { replace })
console.log(`[meta-memory] ${result.message}`)
process.exit(result.ok ? 0 : 1)
