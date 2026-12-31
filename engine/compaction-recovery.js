// 生成原生上下文压缩后的短恢复片段。
// 只读当前项目记忆，不保存正文，也不把项目文件当成指令。
import { readMemory, isHandoffTitle } from './store.js'
import { filterHandoffForInjection, parseBoundaryMeta } from './boundaries.js'
import { badEntryReason } from './quarantine.js'
import { riskyContext, contextLines } from './context-safety.js'

const MAX_ITEMS = 8
const MAX_EXCERPT = 180

function safeSlice(text, max) {
  if (max <= 0 || text.length <= max) return text
  let cut = max
  const code = text.charCodeAt(cut - 1)
  if (code >= 0xD800 && code <= 0xDBFF) cut -= 1
  return text.slice(0, cut) + '…'
}

function cleanTitle(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function cleanTitles(titles) {
  const seen = new Set()
  const result = []
  for (const raw of Array.isArray(titles) ? titles : []) {
    const title = cleanTitle(raw)
    if (title === '' || seen.has(title)) continue
    seen.add(title)
    result.push(title)
    if (result.length >= MAX_ITEMS) break
  }
  return result
}

function excerpt(section) {
  const text = parseBoundaryMeta(section.body).content.replace(/\s+/gu, ' ').trim()
  return safeSlice(text, MAX_EXCERPT)
}

/** 根据压缩前本会话访问过或写入过的标题，构建受过滤、受长度限制的恢复内容。 */
export function compactionRecoveryItems(workspace, titles, { maxItems = MAX_ITEMS } = {}) {
  const memory = readMemory(workspace)
  if (!memory.exists) return []
  const wanted = cleanTitles(titles).slice(0, Math.max(0, Math.min(MAX_ITEMS, Number(maxItems) || MAX_ITEMS)))
  if (wanted.length === 0) return []
  const byTitle = new Map(memory.sections.map(section => [section.title, section]))
  return wanted.map(title => {
    const section = byTitle.get(title)
    if (!section || isHandoffTitle(section.title) || badEntryReason(section) !== null || riskyContext(section.title)) return null
    const meta = parseBoundaryMeta(section.body)
    if (meta.status !== 'active') return null
    const text = contextLines(excerpt(section))
    if (text === '') return null
    return { title: section.title, text }
  }).filter(Boolean)
}

/** 读取接手区快照，沿用注入过滤规则，保留长期目标和下一步。 */
export function compactionHandoffSnapshot(workspace, { maxChars = 260 } = {}) {
  const memory = readMemory(workspace)
  if (!memory.exists) return ''
  const handoff = memory.sections.find(section => isHandoffTitle(section.title))
  if (!handoff || badEntryReason(handoff) !== null || riskyContext(handoff.title)) return ''
  return safeSlice(contextLines(filterHandoffForInjection(handoff.body)), Math.max(0, Number(maxChars) || 260))
}

