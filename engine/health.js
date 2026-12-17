// 记忆健康度：给 AI 看的诊断结果（工具 meta_memory_health 与提示注入），不是给人改写的操作面板。
// 只读计算，不写文件、不删条目；快照对象不可变，诊断结果按快照缓存。

import { HANDOFF_TITLE, MAX_BODY_CHARS, scanSecrets } from './store.js'

export const LONG_TOTAL_CHARS = 16000
export const LONG_SECTIONS = 40
export const LONG_SECTION_LINES = 120
export const LONG_SECTION_CHARS = 4000
export const HANDOFF_WARN_CHARS = 400

const healthCache = new WeakMap()

function computeHealth(memory) {
  const base = {
    status: 'missing',
    summary: '这个项目还没有记忆文件。',
    issues: [],
    entries: memory.sections.length,
    chars: memory.chars,
    lines: memory.totalLines,
    revision: memory.revision,
  }
  if (memory.unreadable) {
    return { ...base, status: 'error', summary: '记忆文件存在，但当前读不出来（检查权限或文件占用）。' }
  }
  if (!memory.exists) return base
  if (memory.sections.length === 0) {
    return { ...base, status: 'empty', summary: '记忆文件已建立，但还没有任何 `## 标题` 条目。' }
  }

  const issues = []
  const counts = new Map()
  for (const section of memory.sections) counts.set(section.title, (counts.get(section.title) ?? 0) + 1)
  const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([title]) => title)
  if (duplicates.length > 0) {
    issues.push({ code: 'duplicate_titles', message: `重复标题：${duplicates.slice(0, 4).map((t) => `「${t}」`).join('、')}。保留一条，其余合并或删除。` })
  }

  const handoff = memory.sections.find((section) => section.title === HANDOFF_TITLE)
  const handoffBody = handoff?.body.trim() ?? ''
  if (handoff === undefined || handoffBody === '') {
    issues.push({ code: 'no_handoff', message: `缺少「${HANDOFF_TITLE}」区或内容为空；新会话会不知道从哪里接着做。` })
  } else if (handoffBody.length > HANDOFF_WARN_CHARS) {
    issues.push({ code: 'handoff_too_long', message: `「${HANDOFF_TITLE}」区有 ${handoffBody.length} 字符，超过建议值 ${HANDOFF_WARN_CHARS}，注入时会被截断；先用 meta_memory_update 把细节迁到主题分片并保留关键结论，再压缩接手区，不要直接删除原文。` })
  }

  const hugeSections = memory.sections.filter((section) =>
    section.chars > Math.min(LONG_SECTION_CHARS, MAX_BODY_CHARS) || section.lines > LONG_SECTION_LINES)
  if (hugeSections.length > 0) {
    const names = hugeSections.slice(0, 4).map((section) => `「${section.title}」`).join('、')
    issues.push({ code: 'long_sections', message: `${names} 偏大（单条建议 ≤ ${LONG_SECTION_LINES} 行、≤ ${LONG_SECTION_CHARS} 字符），拆成更小的主题条。` })
  }

  if (memory.chars > LONG_TOTAL_CHARS || memory.sections.length > LONG_SECTIONS) {
    issues.push({ code: 'long_memory', message: `记忆较长（${memory.sections.length} 条 / ${memory.chars} 字符）。检索用具体关键词；把过时条目归档或删并，保留当前有效的结论。` })
  }

  const secrets = scanSecrets(memory.text)
  if (secrets.length > 0) {
    issues.push({ code: 'sensitive', message: `疑似包含${secrets.join('、')}；不要保留敏感信息，提醒用户处理。` })
  }

  if (issues.length === 0) {
    return { ...base, status: 'ready', summary: `正常：${memory.sections.length} 条，${memory.chars} 字符。` }
  }
  return {
    ...base,
    status: 'attention',
    summary: `需要整理：${issues.map((issue) => issue.code).join('、')}。`,
    issues,
  }
}

/**
 * @param {ReturnType<import('./store.js').readMemory>} memory
 */
export function assessMemory(memory) {
  if (memory !== null && typeof memory === 'object' && Object.isFrozen(memory)) {
    let cached = healthCache.get(memory)
    if (cached === undefined) { cached = computeHealth(memory); healthCache.set(memory, cached) }
    return cached
  }
  return computeHealth(memory)
}