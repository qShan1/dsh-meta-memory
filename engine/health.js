// 记忆健康度：给 AI 看的诊断结果（工具 meta_memory_health 与提示注入），不是给人改写的操作面板。
// 只读计算，不写文件、不删条目；快照对象不可变，诊断结果按快照缓存。

import { HANDOFF_TITLE, MAX_BODY_CHARS, scanSecrets } from './store.js'

export const LONG_TOTAL_CHARS = 16000
export const LONG_SECTIONS = 40
export const LONG_SECTION_LINES = 120
export const LONG_SECTION_CHARS = 4000
export const HANDOFF_WARN_CHARS = 400

// 只抓高置信度的“给人看的汇报”信号：同一段里同时出现两类才报，避免把版本号、阈值等执行信息误判。
const REPORT_SIGNALS = [
  { label: '基准/性能数字', re: /(?:\b\d+(?:\.\d+)?\s*(?:ms|µs|μs|ns|MB|KB|GB|RSS|heap)\b|\bLOC\b|\bsearchHot\b|\bsearchCold\b|\bwriteUpsert\b|基准(?:数据|结果))/i },
  { label: '测试计数', re: /(?:\b\d+\s*\/\s*\d+\b|\b\d+\s+tests?\b|测试(?:全过|全部通过|通过\s*\d+)|doctor\s*全|全部通过)/i },
  { label: '提交/发布记录', re: /(?:(?:推送|提交|commit|push|HEAD)[^\n]{0,24}\b[0-9a-f]{7,40}\b|\b[0-9a-f]{7,40}\b[^\n]{0,24}(?:推送|提交|commit|push|HEAD)|未发\s*Release|已发(?:布)?\s*Release|发布状态)/i },
]

function reportSignals(text) {
  return REPORT_SIGNALS.filter((signal) => signal.re.test(text)).map((signal) => signal.label)
}

const issue = (code, label, message) => ({ code, label, message })

function duplicateContent(memory) {
  const byLine = new Map()
  for (const section of memory.sections) {
    if (section.title === HANDOFF_TITLE) continue
    const seen = new Set()
    for (const raw of String(section.body ?? '').split('\n')) {
      const line = raw.replace(/\s+/g, ' ').trim()
      if (line.length < 12 || line.startsWith('#') || seen.has(line)) continue
      seen.add(line)
      const list = byLine.get(line) ?? []
      list.push(section.title)
      byLine.set(line, list)
    }
  }
  return [...byLine.entries()]
    .filter(([, titles]) => new Set(titles).size > 1)
    .map(([line, titles]) => ({ line, titles: [...new Set(titles)] }))
}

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
    issues.push(issue('duplicate_titles', '有重复标题', `重复标题：${duplicates.slice(0, 4).map((t) => `「${t}」`).join('、')}。保留一条，其余合并或删除。`))
  }

  const repeated = duplicateContent(memory)
  if (repeated.length > 0) {
    const detail = repeated.slice(0, 3).map((item) => {
      const excerpt = item.line.length > 28 ? `${item.line.slice(0, 27)}…` : item.line
      return `「${item.titles.slice(0, 2).join('」「')}」都写了「${excerpt}」`
    }).join('；')
    issues.push(issue('duplicate_content', '有重复内容', `发现 ${repeated.length} 处重复内容：${detail}。确认后合并到一条并删掉重复表述，保留各自独有的结论，不要直接删除有效内容。`))
  }

  const handoff = memory.sections.find((section) => section.title === HANDOFF_TITLE)
  const handoffBody = handoff?.body.trim() ?? ''
  if (handoff === undefined || handoffBody === '') {
    issues.push(issue('no_handoff', '缺少接手区', `缺少「${HANDOFF_TITLE}」区或内容为空；新会话会不知道当前目标、约束和下一步。`))
  } else if (handoffBody.length > HANDOFF_WARN_CHARS) {
    issues.push(issue('handoff_too_long', '接手区偏长', `「${HANDOFF_TITLE}」区有 ${handoffBody.length} 字符，超过建议值 ${HANDOFF_WARN_CHARS}，注入时会被截断；整理时只留智能体接手所需：当前目标、关键结论/决策、未完成项与下一步，删掉汇报式数据、流水账和历史记录，不要误删仍有效的技术结论。`))
  }

  const reportLike = []
  for (const section of memory.sections) {
    const signals = reportSignals(section.body)
    if (signals.length >= 2) reportLike.push({ title: section.title, signals })
  }
  if (reportLike.length > 0) {
    const names = reportLike.slice(0, 4).map((item) => `「${item.title}」`).join('、')
    const labels = [...new Set(reportLike.flatMap((item) => item.signals))].join('、')
    issues.push(issue('report_like', '混入汇报式内容', `${names}混入面向人的汇报内容（${labels}）；这类信息留在 README、benchmarks、CHANGELOG 或 git 历史，记忆只留会影响智能体执行的目标、约束、入口、坑和下一步。`))
  }

  const hugeSections = memory.sections.filter((section) =>
    section.chars > Math.min(LONG_SECTION_CHARS, MAX_BODY_CHARS) || section.lines > LONG_SECTION_LINES)
  if (hugeSections.length > 0) {
    const names = hugeSections.slice(0, 4).map((section) => `「${section.title}」`).join('、')
    issues.push(issue('long_sections', '有条目偏大', `${names} 偏大（单条建议 ≤ ${LONG_SECTION_LINES} 行、≤ ${LONG_SECTION_CHARS} 字符）；拆成更小的主题条，只留面向智能体的执行信息，完整文档留在仓库文件里。`))
  }

  if (memory.chars > LONG_TOTAL_CHARS || memory.sections.length > LONG_SECTIONS) {
    issues.push(issue('long_memory', '整体偏长', `记忆较长（${memory.sections.length} 条 / ${memory.chars} 字符）。先按“是否影响智能体行动”判断：删掉汇报数据、流水账、历史记录和重复内容，仓库文档已有的只留指针，保留当前有效的约束、坑和下一步。`))
  }

  const secrets = scanSecrets(memory.text)
  if (secrets.length > 0) {
    issues.push(issue('sensitive', '疑似敏感信息', `疑似包含${secrets.join('、')}；不要保留敏感信息，提醒用户处理。`))
  }

  if (issues.length === 0) {
    return { ...base, status: 'ready', summary: `未发现待整理问题（${memory.sections.length} 条，${memory.chars} 字符）。` }
  }
  return {
    ...base,
    status: 'attention',
    summary: `有 ${issues.length} 项待整理：${issues.map((item) => item.label).join('、')}。`,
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