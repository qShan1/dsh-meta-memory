import { scanSecrets } from './format.js'

// Literal, single-pass, project-defined vocabulary. Never evaluate expressions or expand recursively.
const normalize = (s) => s.normalize('NFKC').trim()
const escape = (s) => s.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')

export function parseRecallAliases(raw = '') {
  if (typeof raw !== 'string' || raw.length > 2000 || scanSecrets(raw).length) {
    return { error: '别名必须是 2000 字符以内的文本，不能包含敏感信息。' }
  }
  const pairs = new Map()
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    const parts = normalize(line).split('=').map(normalize)
    if (parts.length !== 2 || parts.some(s => s.length < 2 || s.length > 60 || /[\x00-\x1f<>]/.test(s))) {
      return { error: '每行写「别名 = 标准写法」，两边各 2 至 60 字符。' }
    }
    const [alias, target] = parts
    const key = alias.toLowerCase()
    if (key === target.toLowerCase() || pairs.has(key)) return { error: '别名不可重复或指向自身。' }
    pairs.set(key, target)
    if (pairs.size > 32) return { error: '最多设置 32 条召回别名。' }
  }
  return { pairs }
}

export function expandAliases(input, raw, scopes) {
  const text = normalize(input)
  if (!raw) return { text, aliases: [] }
  const { pairs } = parseRecallAliases(raw)
  if (!pairs?.size) return { text, aliases: [] }
  const names = [...pairs.keys()].sort((a, b) => b.length - a.length)
  const re = new RegExp('(?<![a-z0-9_-])(' + names.map(escape).join('|') + ')(?![a-z0-9_-])', 'giu')
  const used = new Set()
  const expanded = text.replace(re, (word) => {
    const key = word.toLowerCase()
    const target = pairs.get(key)
    if (!target || scopes.has(key)) return word
    used.add(word + ' → ' + target)
    return target
  })
  // A phrase alias must never erase an explicitly named condition.
  for (const scope of scopes) {
    if (text.toLowerCase().includes(scope) && !expanded.toLowerCase().includes(scope)) return { text, aliases: [] }
  }
  return { text: expanded, aliases: [...used] }
}
