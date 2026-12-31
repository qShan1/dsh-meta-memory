// 导出项目记忆为可移植 JSON（meta-memory/v2）。
// 用法：node scripts/export.mjs [workspace] [--out <file>]

import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { serializeExport } from '../engine/portable.js'

const args = process.argv.slice(2)
const outIndex = args.indexOf('--out')
const out = outIndex >= 0 ? args[outIndex + 1] : ''
if (outIndex >= 0 && (typeof out !== 'string' || out === '' || out.startsWith('--'))) {
  console.error('用法：node scripts/export.mjs [workspace] [--out <file>]')
  process.exit(1)
}
const positional = args.filter((arg, index) => !arg.startsWith('--') && !(outIndex >= 0 && index === outIndex + 1))
const workspace = resolve(positional[0] || process.env.META_MEMORY_WORKSPACE || process.cwd())
const json = serializeExport(workspace)
if (out) {
  writeFileSync(resolve(out), json, 'utf8')
  console.log(`[meta-memory] 已导出到 ${resolve(out)}`)
} else {
  process.stdout.write(json)
}
