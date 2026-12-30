// 待整理提示：只读计算，供面板显示「待整理」提示与复制整理提示词。
// 不再叫健康检查、不打分、不注册给智能体的工具；结果不写文件、不自动修改记忆。

import { isBoundaryMetaLine, isReviewDue, parseBoundaryMeta, hasHandoffMixedContent } from './boundaries.js'
import { isHandoffTitle, MAX_BODY_CHARS, scanSecrets } from './store.js'

export const LONG_TOTAL_CHARS = 16000
export const LONG_SECTIONS = 40
export const LONG_SECTION_LINES = 120
export const LONG_SECTION_CHARS = 4000
export const HANDOFF_WARN_CHARS = 400
// 冲突/重复配对上限：正常记忆远达不到；超大记忆里降级为采样比较，避免 O(n²) 卡死面板。
export const MAX_PAIR_GROUP = 24
export const MAX_PAIRS = 400

const REPORT_SIGNALS = [
  { label: '基准/性能数字', re: /(?:\b\d+(?:\.\d+)?\s*(?:ms|µs|μs|ns|MB|KB|GB|RSS|heap)\b|\bLOC\b|\bsearchHot\b|\bsearchCold\b|\bwriteUpsert\b|基准(?:数据|结果))/i },
  { label: '测试计数', re: /(?:\b\d+\s*\/\s*\d+\b|\b\d+\s+tests?\b|测试(?:全过|全部通过|通过\s*\d+)|doctor\s*全|全部通过)/i },
  { label: '提交/发布记录', re: /(?:(?:推送|提交|commit|push|HEAD)[^\n]{0,24}\b[0-9a-f]{7,40}\b|\b[0-9a-f]{7,40}\b[^\n]{0,24}(?:推送|提交|commit|push|HEAD)|未发\s*Release|已发(?:布)?\s*Release|发布状态)/i },
]

function reportSignals(text) {
  return REPORT_SIGNALS.filter((signal) => signal.re.test(text)).map((signal) => signal.label)
}

const issue = (code, label, message) => ({ code, label, message })

function contentLines(body) {
  const lines = []
  for (const raw of String(body ?? '').split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (line.length < 12 || line.startsWith('#') || isBoundaryMetaLine(raw)) continue
    lines.push(line)
  }
  return lines
}

function normalizedContentLines(body) {
  return [...new Set(contentLines(body))]
}

function repeatedContentLines(body) {
  const counts = new Map()
  for (const line of contentLines(body)) counts.set(line, (counts.get(line) ?? 0) + 1)
  return [...counts.entries()].filter(([, count]) => count > 1).map(([line]) => line)
}

function maskNumbers(line) {
  return line.replace(/\d+(?:\.\d+)?/g, '#')
}

// 只有骨架里出现数量/版本/时间/端口等语义线索时才当作数值冲突，避免把编号列表、步骤清单误报成矛盾。
const NUMERIC_CUES = /(?:端口|\bport\b|版本|\bversion\b|\bv\d|超时|\btimeout\b|延迟|\blatency\b|秒|分钟|小时|天|周|个月|年|日期|截止|期限|次数|数量|上限|下限|阈值|限制|大小|长度|容量|内存|显存|频率|帧率|\bfps\b|\bms\b|毫秒|\bKB\b|\bMB\b|\bGB\b|\bTB\b|%|元|美元|预算|价格|编号|地址|\bIP\b)/i

function hasNumericCue(skeleton) {
  return NUMERIC_CUES.test(skeleton)
}

export function numericSkeleton(line) {
  if (!/\d/.test(line)) return null
  const skeleton = maskNumbers(line)
  return hasNumericCue(skeleton) ? skeleton : null
}

// 按“去掉数字后的骨架”建倒排索引，避免条目两两配对扫描全部行。
function indexNumericLines(sections) {
  const groups = new Map()
  for (const section of sections) {
    for (const line of section.lines) {
      const skeleton = numericSkeleton(line)
      if (skeleton === null) continue
      let entries = groups.get(skeleton)
      if (entries === undefined) {
        entries = []
        groups.set(skeleton, entries)
      }
      entries.push({ sectionId: section.id, title: section.title, appliesTo: section.appliesTo, line })
    }
  }
  return groups
}

function numericSections(memory) {
  const sections = []
  for (let index = 0; index < memory.sections.length; index += 1) {
    const section = memory.sections[index]
    if (isHandoffTitle(section.title)) continue
    sections.push({
      id: index,
      title: section.title,
      appliesTo: parseBoundaryMeta(section.body).appliesTo,
      lines: normalizedContentLines(section.body),
    })
  }
  return sections
}

function compatibleApplies(a, b) {
  return a === '' || b === '' || a === b
}

function duplicateContent(memory) {
  const sections = memory.sections
    .filter((section) => !isHandoffTitle(section.title))
    .map((section, index) => ({
      index,
      title: section.title,
      appliesTo: parseBoundaryMeta(section.body).appliesTo,
      lines: normalizedContentLines(section.body),
    }))
  const byLine = new Map()
  for (const section of sections) {
    for (const line of section.lines) {
      const list = byLine.get(line) ?? []
      list.push(section)
      byLine.set(line, list)
    }
  }
  const repeated = []
  let pairBudget = MAX_PAIRS
  for (const [line, entries] of byLine) {
    if (pairBudget <= 0) break
    const unique = [...new Map(entries.map((entry) => [`${entry.index}\n${entry.title}`, entry])).values()].slice(0, MAX_PAIR_GROUP)
    if (unique.length < 2) continue
    const titles = new Set()
    for (let i = 0; i < unique.length && pairBudget > 0; i += 1) {
      for (let j = i + 1; j < unique.length && pairBudget > 0; j += 1) {
        pairBudget -= 1
        const a = unique[i]
        const b = unique[j]
        if (a.title === b.title || !compatibleApplies(a.appliesTo, b.appliesTo)) continue
        titles.add(a.title)
        titles.add(b.title)
      }
    }
    if (titles.size > 1) repeated.push({ line, titles: [...titles] })
  }
  return repeated
}

function conflictingValues(memory) {
  const groups = indexNumericLines(numericSections(memory))
  const crossConflicts = []
  const sameEntryConflicts = []
  const seen = new Set()
  let pairBudget = MAX_PAIRS
  for (const [skeleton, rawEntries] of groups) {
    if (pairBudget <= 0) break
    const entries = rawEntries.length > MAX_PAIR_GROUP ? rawEntries.slice(0, MAX_PAIR_GROUP) : rawEntries
    for (let i = 0; i < entries.length && pairBudget > 0; i += 1) {
      for (let j = i + 1; j < entries.length && pairBudget > 0; j += 1) {
        pairBudget -= 1
        const a = entries[i]
        const b = entries[j]
        if (a.line === b.line) continue
        if (a.sectionId === b.sectionId) {
          sameEntryConflicts.push({ titles: [a.title, b.title], aLine: a.line, bLine: b.line, sameEntry: true })
          continue
        }
        if (a.title === b.title || !compatibleApplies(a.appliesTo, b.appliesTo)) continue
        const key = `${a.title}\n${b.title}\n${skeleton}`
        if (seen.has(key)) continue
        seen.add(key)
        crossConflicts.push({ titles: [a.title, b.title], aLine: a.line, bLine: b.line, sameEntry: false })
      }
    }
  }
  return [...crossConflicts, ...sameEntryConflicts]
}

const reviewCache = new WeakMap()

function computeReview(memory) {
  const base = { issues: [], conflicts: [], entries: memory.sections.length, chars: memory.chars, lines: memory.totalLines, revision: memory.revision, unreadable: memory.unreadable === true }
  if (memory.unreadable || !memory.exists || memory.sections.length === 0) return base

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
    issues.push(issue('duplicate_content', '有重复内容', `发现 ${repeated.length} 处重复内容：${detail}。确认后合并到一条并删掉重复表述，保留各自独有的结论；适用条件不同的保留为独立条目并区分，不要直接删除有效内容。`))
  }

  const conflicts = conflictingValues(memory)
  if (conflicts.length > 0) {
    const detail = conflicts.slice(0, 3).map((item) => {
      const a = item.aLine.length > 28 ? `${item.aLine.slice(0, 27)}…` : item.aLine
      const b = item.bLine.length > 28 ? `${item.bLine.slice(0, 27)}…` : item.bLine
      if (item.sameEntry) return `「${item.titles[0]}」里同时写了「${a}」和「${b}」`
      return `「${item.titles.join('」「')}」分别写了「${a}」和「${b}」`
    }).join('；')
    issues.push(issue('conflicting_values', '数值可能冲突', `发现 ${conflicts.length} 处结构相同但数值不同的内容：${detail}。确认是新结论就更新为当前值（同一条目里删掉旧说法），还是适用条件不同需要保留并区分，避免新旧数值并存。`))
  }

  const reviewDue = []
  const superseded = []
  for (const section of memory.sections) {
    if (isHandoffTitle(section.title)) continue
    const boundary = parseBoundaryMeta(section.body)
    if (boundary.status === 'superseded' || boundary.supersededBy !== '') {
      superseded.push(`「${section.title}」${boundary.supersededBy ? `→「${boundary.supersededBy}」` : ''}`)
      continue
    }
    if (boundary.status === 'resolved') continue
    if (isReviewDue(boundary.reviewAt)) reviewDue.push(`「${section.title}」（${boundary.reviewAt}）`)
  }
  if (reviewDue.length > 0) {
    issues.push(issue('review_due', '有到期未复查', `${reviewDue.slice(0, 4).join('、')} 已到复查日期；在条目详情里确认是否仍有效，更新内容或清除复查日期即可。到期条目默认不参与按问题自动召回，不会被自动删除。`))
  }
  if (superseded.length > 0) {
    issues.push(issue('superseded', '有已被替代的条目', `${superseded.slice(0, 4).join('、')} 已标记为被其他条目替代；默认不参与按问题自动召回，确认新条目完整后可手动归档或删除旧条目（不会自动删除）。`))
  }

  const handoff = memory.sections.find((section) => isHandoffTitle(section.title))
  const handoffTitle = handoff?.title ?? '接手 / Handoff'
  const handoffBody = handoff?.body.trim() ?? ''
  if (handoff === undefined || handoffBody === '') {
    issues.push(issue('no_handoff', '缺少接手区', `缺少「${handoffTitle}」区或内容为空；新会话会不知道当前目标、约束和下一步。`))
  } else {
    if (handoffBody.length > HANDOFF_WARN_CHARS) {
      issues.push(issue('handoff_too_long', '接手区偏长', `「${handoffTitle}」区有 ${handoffBody.length} 字符，超过建议值 ${HANDOFF_WARN_CHARS}，注入时会被截断；整理时只留当前有效目标、有效约束、权威验收命令和下一步，删掉偏好、事实、汇报式数据、流水账和历史记录，不要误删有效约束。`))
    }
    if (hasHandoffMixedContent(handoffBody)) {
      issues.push(issue('handoff_mixed', '接手区混入偏好/事实', `「${handoffTitle}」区里出现了偏好、事实或过程记录；把稳定偏好移到偏好的主题条目、事实移到事实条目，接手区只保留当前目标、有效约束、权威验收命令和下一步。`))
    }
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

  return { ...base, issues, issueCount: issues.length, conflicts }
}

/** 写入后的非阻塞提醒：仅针对本次写入条目，提示缺少类型、重复内容、汇报式信号与体积/接手区长度。 */
export function reviewWriteWarnings(memory, title) {
  const warnings = []
  if (memory === null || typeof memory !== 'object' || memory.exists !== true || !Array.isArray(memory.sections)) return warnings
  const targetTitle = String(title ?? '').trim()
  const targets = memory.sections.filter((section) => section.title === targetTitle)
  if (targets.length === 0) return warnings

  const labels = [...new Set(targets.flatMap((section) => reportSignals(section.body)))]
  if (labels.length >= 2) {
    warnings.push(`提醒：这条内容含面向人的汇报信号（${labels.join('、')}）；记忆只留会影响执行的结论，汇报放 README、CHANGELOG 或对话回复。`)
  }

  if (!isHandoffTitle(targetTitle)) {
    if (targets.every((section) => parseBoundaryMeta(section.body).kind === '')) {
      warnings.push('提醒：这条记忆还没有类型标记；写入或整理时补传 kind（fact/decision/preference/constraint/task），读取时更容易判断优先级与适用条件。')
    }
    const huge = targets.find((section) => section.chars > Math.min(LONG_SECTION_CHARS, MAX_BODY_CHARS) || section.lines > LONG_SECTION_LINES)
    if (huge !== undefined) {
      warnings.push(`提醒：这条内容偏大（${huge.lines} 行 / ${huge.chars} 字符，建议 ≤ ${LONG_SECTION_LINES} 行、≤ ${LONG_SECTION_CHARS} 字符）；拆成更小的主题条目，完整文档留在仓库文件里。`)
    }
  } else {
    const bodyChars = targets.reduce((sum, section) => sum + String(section.body ?? '').trim().length, 0)
    if (bodyChars > HANDOFF_WARN_CHARS) {
      warnings.push(`提醒：接手区有 ${bodyChars} 字符，超过建议值 ${HANDOFF_WARN_CHARS}，注入时会被截断；只留当前有效目标、有效约束、权威验收命令和下一步，偏好/事实和细节放主题条目。`)
    }
    if (targets.some((section) => hasHandoffMixedContent(section.body))) {
      warnings.push('提醒：接手区混入了偏好/事实/过程记录；把稳定偏好与事实移到独立主题条目，接手区只保留当前有效目标、有效约束、权威验收命令和下一步。')
    }
  }

  if (!isHandoffTitle(targetTitle)) {
    const internalRepeats = [...new Set(targets.flatMap((section) => repeatedContentLines(section.body)))]
    if (internalRepeats.length > 0) {
      const sample = internalRepeats[0].length > 28 ? `${internalRepeats[0].slice(0, 27)}…` : internalRepeats[0]
      warnings.push(`提醒：这条内容里有重复行（「${sample}」）；合并为一条表述，避免同一结论反复出现。`)
    }
    const targetSections = targets.map((section, index) => ({
      id: index,
      title: targetTitle,
      appliesTo: parseBoundaryMeta(section.body).appliesTo,
      lines: normalizedContentLines(section.body),
    }))
    const targetGroups = indexNumericLines(targetSections)
    const internalConflicts = []
    let internalBudget = MAX_PAIRS
    for (const entries of targetGroups.values()) {
      const sample = entries.length > MAX_PAIR_GROUP ? entries.slice(0, MAX_PAIR_GROUP) : entries
      for (let i = 0; i < sample.length && internalBudget > 0; i += 1) {
        for (let j = i + 1; j < sample.length && internalBudget > 0; j += 1) {
          internalBudget -= 1
          const a = sample[i]
          const b = sample[j]
          if (a.sectionId === b.sectionId && a.line !== b.line) internalConflicts.push({ aLine: a.line, bLine: b.line })
        }
      }
      if (internalBudget <= 0) break
    }
    if (internalConflicts.length > 0) {
      const ownSample = internalConflicts[0].aLine.length > 28 ? `${internalConflicts[0].aLine.slice(0, 27)}…` : internalConflicts[0].aLine
      const otherSample = internalConflicts[0].bLine.length > 28 ? `${internalConflicts[0].bLine.slice(0, 27)}…` : internalConflicts[0].bLine
      warnings.push(`提醒：这条内容里有结构相同但数值不同的行（「${ownSample}」↔「${otherSample}」）；若是更新后的结论，删掉旧说法只保留当前值；若适用条件不同，拆成两条并标明适用条件。`)
    }
    const ownLines = new Set(targets.flatMap((section) => normalizedContentLines(section.body)))
    const ownApplies = new Set(targetSections.map((section) => section.appliesTo).filter((value) => value !== ''))
    const matches = []
    const conflicts = []
    const seen = new Set()
    const seenConflicts = new Set()
    for (const section of memory.sections) {
      if (matches.length >= 20 && conflicts.length >= 20) break
      if (section.title === targetTitle || isHandoffTitle(section.title)) continue
      const otherApplies = parseBoundaryMeta(section.body).appliesTo
      if (otherApplies !== '' && ownApplies.size > 0 && !ownApplies.has(otherApplies)) continue
      for (const line of normalizedContentLines(section.body)) {
        if (ownLines.has(line)) {
          if (matches.length >= 20) continue
          const key = `${section.title}\n${line}`
          if (!seen.has(key)) {
            seen.add(key)
            matches.push({ title: section.title, line })
          }
          continue
        }
        const otherSkeleton = numericSkeleton(line)
        if (otherSkeleton === null) continue
        for (const ownEntry of (targetGroups.get(otherSkeleton) ?? []).slice(0, MAX_PAIR_GROUP)) {
          if (conflicts.length >= 20) break
          if (ownEntry.line === line) continue
          const key = `${section.title}\n${ownEntry.line}\n${line}`
          if (seenConflicts.has(key)) continue
          seenConflicts.add(key)
          conflicts.push({ title: section.title, ownLine: ownEntry.line, otherLine: line })
        }
      }
    }
    if (matches.length > 0) {
      const otherTitles = [...new Set(matches.map((item) => item.title))].slice(0, 3)
      const sample = matches[0].line.length > 28 ? `${matches[0].line.slice(0, 27)}…` : matches[0].line
      warnings.push(`提醒：这条内容与「${otherTitles.join('」「')}」有重复内容（「${sample}」）；确认后合并到同一条（若适用条件不同则保留并区分），避免重复记忆或新旧说法并存。`)
    }
    if (conflicts.length > 0) {
      const otherTitles = [...new Set(conflicts.map((item) => item.title))].slice(0, 3)
      const ownSample = conflicts[0].ownLine.length > 28 ? `${conflicts[0].ownLine.slice(0, 27)}…` : conflicts[0].ownLine
      const otherSample = conflicts[0].otherLine.length > 28 ? `${conflicts[0].otherLine.slice(0, 27)}…` : conflicts[0].otherLine
      warnings.push(`提醒：这条内容与「${otherTitles.join('」「')}」结构相同但数值不同（「${ownSample}」↔「${otherSample}」）；确认是新结论应更新旧条目，还是适用条件不同需要保留并区分，避免新旧数值并存。`)
    }
  }
  return warnings
}

/** 只读看待整理项；没有待整理项时 issues 为空数组。 */
export function reviewMemory(memory) {
  if (memory !== null && typeof memory === 'object' && Object.isFrozen(memory)) {
    let cached = reviewCache.get(memory)
    if (cached === undefined) { cached = computeReview(memory); reviewCache.set(memory, cached) }
    return cached
  }
  return computeReview(memory)
}

/** 兼容旧命名：内部只读检查。 */
export const assessMemory = reviewMemory