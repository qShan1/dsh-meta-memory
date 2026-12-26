// In-memory registration snapshot. Never send a sample to a model or retain its text.
import { createHash } from 'node:crypto'
import { activeSettings } from '../engine/project-settings.js'
import { readLearning } from '../engine/learning-state.js'
import { requestFlags, selection } from './tool-policy.js'
import { referenceTokens } from './tool-tokens.js'

const catalogs = new WeakMap()

export function trackInputs(config, definitions, scoped) {
  catalogs.set(config, { definitions, scoped })
  return () => { catalogs.delete(config) }
}

export function serializeInputs(rows) {
  // DSH assembles by tool name, while registration follows the source order.
  // Canonicalize only the reference copy. Do not change host order or inputs.
  const ordered = [...rows].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  return ordered.length ? JSON.stringify(ordered.map(({ name, description, parameters }) => ({
    type: 'function', function: { name, description, parameters },
  }))) : ''
}

export function inputId(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 24)
}

export function estimateInputs(rows) {
  const text = serializeInputs(rows)
  const tokens = text ? referenceTokens[inputId(text)] ?? null : 0
  return { names: rows.map(d => d.name.slice('meta_memory_'.length)), chars: text.length, tokens }
}

export function previewTools(root, config, text) {
  const state = catalogs.get(config)
  const settings = activeSettings(root)
  const enabled = !!settings && config.enabled && config.tools
  const capture = !!settings && readLearning(root).mode !== 'off'
  if (!state || !enabled) return { ...estimateInputs([]), reason: 'disabled', capture }
  if (!state.scoped) return { ...estimateInputs(state.definitions), reason: 'legacy', capture }
  const message = { source: { kind: 'user' }, role: 'user', content: [{ type: 'text', text }] }
  const flags = requestFlags([message], settings)
  const allowed = selection(root, config, settings, flags)
  const rows = state.definitions.filter(d => allowed.includes(d.name))
  let reason = 'normal'
  if (flags.quiet) reason = 'quiet'
  else if (config.readOnlyTools) reason = 'readOnly'
  else if (flags.pet || flags.settings) reason = rows.length ? 'requested' : 'disabled'
  else if (allowed.includes('meta_memory_update') || allowed.includes('meta_memory_habit')) reason = flags.stable ? 'implicit' : 'requested'
  else if (capture && (flags.requested || flags.stable) && !flags.manual) reason = 'managed'
  else if (!rows.length) reason = 'empty'
  return { ...estimateInputs(rows), reason, capture }
}

