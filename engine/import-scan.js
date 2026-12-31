// 旧记忆扫描：把任意 Markdown / 文本按二级标题切成候选条目，供导入向导勾选与预览。
// 纯函数，不落盘；代码块里的标题不会被误当成条目。
// 可选 options 携带来源信息（来源文件名/来源 id），供按来源分组与同名跳过标记使用。

export const IMPORT_SCAN_LIMIT = 200
export const IMPORT_TEXT_LIMIT = 200000

function cleanTitle(raw) {
  return String(raw ?? '').replace(/^#+\s*/, '').replace(/\s+#+\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 120)
}

function fenceOf(line) {
  const match = /^\s*(`{3,}|~{3,})/.exec(String(line ?? ''))
  return match === null ? null : { char: match[1][0], length: match[1].length }
}

function closesFence(line, fence) {
  if (fence === null) return false
  const match = /^\s*(`{3,}|~{3,})\s*$/.exec(String(line ?? ''))
  return match !== null && match[1][0] === fence.char && match[1].length >= fence.length
}

/**
 * 扫描旧记忆文本，切分出候选条目。
 * @param {string} text 待导入的 Markdown / 纯文本
 * @param {{ sourceName?: string, sourceId?: string }} [options] 来源信息：sourceName 为来源文件名，sourceId 为来源标识；均可为空
 * @returns 现有字段保持不变；每个 section 追加 source / sourceId / duplicate 字段
 */
export function scanLegacyMemory(text, options = {}) {
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, message: '要导入的内容为空。' }
  const opts = options && typeof options === 'object' ? options : {}
  const sourceName = String(opts.sourceName ?? '').trim().slice(0, 120)
  const sourceId = String(opts.sourceId ?? '').trim().slice(0, 120)
  const clean = text.replace(/\r\n?/g, '\n')
  if (clean.length > IMPORT_TEXT_LIMIT) return { ok: false, message: `内容超过 ${IMPORT_TEXT_LIMIT} 字符，请分批导入。` }
  const lines = clean.split('\n')
  const blocks = []
  let current = null
  let fence = null
  let preLines = []
  let firstH1 = ''
  for (const line of lines) {
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      if (current) current.body.push(line)
      else preLines.push(line)
      continue
    }
    const opened = fenceOf(line)
    if (opened !== null) {
      fence = opened
      if (current) current.body.push(line)
      else preLines.push(line)
      continue
    }
    const h2 = /^##(?!#)\s+(.+?)\s*$/.exec(line)
    if (h2) {
      if (current) blocks.push(current)
      current = { title: cleanTitle(h2[1]), body: [] }
      continue
    }
    if (!current && firstH1 === '') {
      const h1 = /^#(?!#)\s+(.+?)\s*$/.exec(line)
      if (h1) { firstH1 = cleanTitle(h1[1]); continue }
    }
    if (current) current.body.push(line)
    else preLines.push(line)
  }
  if (current) blocks.push(current)

  const preText = preLines.join('\n').trim()
  let sections = blocks.map((block) => ({ title: block.title, body: block.body.join('\n').trim() }))
  if (sections.length === 0) {
    const title = (firstH1 || '导入内容').slice(0, 120)
    sections = [{ title, body: clean.replace(/^#\s+.+$/m, '').trim() }]
  } else if (preText !== '' && !/^[-*_]{3,}$/.test(preText)) {
    sections.unshift({ title: '概述', body: preText })
  }

  // 同名标题合并，避免导入时后一条覆盖前一条；重复出现的标题打上 duplicate 标记。
  const merged = []
  const index = new Map()
  for (const section of sections) {
    if (section.title === '' || section.body === '') continue
    const existing = index.get(section.title)
    if (existing !== undefined) {
      merged[existing].body = `${merged[existing].body}\n\n${section.body}`.trim()
      merged[existing].duplicate = true
    } else {
      index.set(section.title, merged.length)
      merged.push({ title: section.title, body: section.body, source: sourceName, sourceId, duplicate: false })
    }
  }
  if (merged.length === 0) return { ok: false, message: '没有找到带标题和正文的可导入条目。' }
  if (merged.length > IMPORT_SCAN_LIMIT) return { ok: false, message: `识别出 ${merged.length} 条，超过 ${IMPORT_SCAN_LIMIT} 条上限，请分批导入。` }
  return {
    ok: true,
    sections: merged,
    count: merged.length,
    summary: merged.map((section) => ({
      title: section.title,
      chars: section.body.length,
      lines: section.body === '' ? 0 : section.body.split('\n').length,
      excerpt: section.body.replace(/\s+/g, ' ').trim().slice(0, 120),
      source: section.source,
      sourceId: section.sourceId,
      duplicate: section.duplicate,
    })),
  }
}
