// Offline reference for the compact function input schemas, excluding runtime
// messages, tool outputs, host wrappers and billing. No DSH session is created.
// To refresh after editing a schema:
//   node scripts/evaluate-tools.mjs --samples > samples.json
// Count each string with the DeepSeek V4.1 Flash tokenizer, no added special
// tokens. Save as { sampleName: count }. Then regenerate the digest table:
//   node scripts/evaluate-tools.mjs --table counts.json > tool-tokens.new.js
// Replace plugins/tool-tokens.js with the generated file after review.
import { readFileSync } from 'node:fs'
import { apply } from '../plugins/tools.js'
import { serializeInputs, inputId, estimateInputs } from '../plugins/tool-preview.js'
import { resolveConfig } from '../engine/config.js'

const config = resolveConfig({ embeddingMode: 'off', settingsTool: true, xiaoyuanTool: true })
const rows = []
const ctx = {
  tools: { register(def) { rows.push(def); return () => {} }, restrict() {} },
  agents: { list: () => [] }, on: () => () => {},
}
const stop = apply({ ctx, config, log: console })
const samples = {}, cost = {}
function add(...requested) {
  const defs = rows.filter(r => requested.includes(r.name.slice('meta_memory_'.length)))
  if (defs.length !== requested.length) throw Error('Missing declaration: ' + requested.join(','))
  const id = requested.join('+') + (config.xiaoyuanOutfit ? '.dress' : '') + (config.autoHabits ? '.habits' : '')
  samples[id] = serializeInputs(defs)
  cost[id] = estimateInputs(defs).tokens
}
for (const readers of [[], ['search', 'read']]) {
  for (const list of [[], ['list']]) for (const edit of [[], ['update'], ['habit']]) {
    if (readers.length + list.length + edit.length) add(...readers, ...list, ...edit)
  }
}
for (const dress of [false, true]) for (const habits of [false, true]) {
  config.xiaoyuanOutfit = dress
  config.autoHabits = habits
  if (!habits) add('xiaoyuan')
  if (!dress) add('settings')
  add('settings', 'xiaoyuan')
}
for (const fn of stop.reverse()) fn?.()
if (process.argv[2] === '--samples') console.log(JSON.stringify(samples, null, 2))
else if (process.argv[2] === '--table') {
  const scores = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  const table = {}
  for (const [id, text] of Object.entries(samples)) {
    if (!Number.isSafeInteger(scores[id]) || scores[id] <= 0) throw Error('Missing count: ' + id)
    table[inputId(text)] = scores[id]
  }
  console.log('// Measured for DeepSeek V4.1 Flash. Refresh with scripts/evaluate-tools.mjs.')
  console.log('export const referenceTokens = Object.freeze(' + JSON.stringify(table, null, 2) + ')')
} else {
  console.log(JSON.stringify(cost, null, 2))
  if (Object.values(cost).includes(null)) process.exitCode = 1
}

