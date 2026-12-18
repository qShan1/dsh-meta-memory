// 五个元记忆动作的共享实现：宿主工具与 MCP bridge 复用同一套文案与返回形状。

import { readMemory, saveMemory, MEMORY_FILE, HANDOFF_TITLE, redactLocalPaths } from './store.js'
import { searchMemory } from './search.js'
import { assessMemory } from './health.js'

function previewOf(body) {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat
}

export function toolSearch(root, args) {
  const query = typeof args?.query === 'string' ? args.query.trim() : ''
  if (query === '') return { ok: false, message: 'query 不能为空：给出要查的关键词。', items: [] }
  if (args?.top !== undefined && args?.top !== null && !Number.isInteger(args.top)) {
    return { ok: false, message: 'top 必须是 1 到 20 的整数。', items: [] }
  }
  const top = Number.isInteger(args?.top) ? Math.min(Math.max(args.top, 1), 20) : 5
  const result = searchMemory(root, query, top)
  if (!result.exists) return { ok: true, message: `这个项目还没有 ${MEMORY_FILE}。`, items: [] }
  if (result.items.length === 0) return { ok: true, message: `没有命中「${query}」（共 ${result.total} 条）。`, items: [] }
  const listing = result.items.map((item, index) => `${index + 1}. ${item.title}（${item.score} 分，${item.lines} 行）\n   ${item.excerpt}`)
  return {
    ok: true,
    message: `命中 ${result.items.length} 条（共 ${result.total} 条）\n${listing.join('\n')}\n用 meta_memory_read 传 title 读全文。`,
    items: result.items,
  }
}

export function toolList(root) {
  const memory = readMemory(root)
  if (!memory.exists) return { ok: true, message: `这个项目还没有 ${MEMORY_FILE}。`, items: [], total: 0, revision: memory.revision }
  const items = memory.sections.map((section) => ({
    title: section.title,
    file: section.source ?? MEMORY_FILE,
    lines: section.lines,
    chars: section.chars,
    excerpt: previewOf(section.body),
  }))
  if (items.length === 0) return { ok: true, message: `记忆文件已建立，但还没有条目（共 0 条）。`, items: [], total: 0, revision: memory.revision }
  const listing = items.map((item, index) => {
    const meta = `${item.file}，${item.lines} 行，${item.chars} 字符`
    return item.excerpt === ''
      ? `${index + 1}. ${item.title}（${meta}）`
      : `${index + 1}. ${item.title}（${meta}）\n   ${item.excerpt}`
  })
  return {
    ok: true,
    message: `目录（共 ${items.length} 条）\n${listing.join('\n')}\n用 meta_memory_read 传 title 读全文。`,
    items,
    total: items.length,
    revision: memory.revision,
  }
}

export function toolRead(root, args) {
  const title = typeof args?.title === 'string' && args.title.trim() !== '' ? args.title.trim() : HANDOFF_TITLE
  const memory = readMemory(root)
  if (!memory.exists) return { ok: false, message: `这个项目还没有 ${MEMORY_FILE}。`, title, content: '', lines: 0, revision: memory.revision }
  const found = memory.sections.find((section) => section.title === title) ?? null
  if (found === null) {
    const titles = memory.sections.map((section) => `「${section.title}」`).join('、')
    return { ok: false, message: `没有找到「${title}」。现有条目：${titles || '（空）'}`, title, content: '', lines: 0, revision: memory.revision }
  }
  return { ok: true, message: `${title}（${found.lines} 行，revision ${memory.revision}）`, title, content: found.body, lines: found.lines, revision: memory.revision }
}

const HEALTH_STATE_TEXT = {
  ready: '可正常使用',
  attention: '有内容待整理',
  missing: '尚未建立',
  empty: '空记忆',
  error: '不可读',
}

export function toolHealth(root, options = {}) {
  const memory = readMemory(root)
  const health = assessMemory(memory)
  const stateText = HEALTH_STATE_TEXT[health.status] ?? health.status
  const lines = [`状态：${stateText}（${health.status}）`, health.summary]
  for (const issue of health.issues) lines.push(`- ${issue.message}`)
  if (options.hint !== false && health.status === 'attention') lines.push('按上面的建议用 meta_memory_update 整理；只删对智能体执行无帮助的汇报、流水账和过时内容，不要误删仍有效的技术结论或用户明确要求记住的约束。')
  return {
    ok: true,
    message: lines.join('\n'),
    status: health.status,
    summary: health.summary,
    entries: health.entries,
    chars: health.chars,
    issues: health.issues,
    revision: memory.revision,
  }
}

export async function toolUpdate(root, args) {
  if (args?.mode !== undefined && args.mode !== 'upsert' && args.mode !== 'append' && args.mode !== 'delete') {
    return { ok: false, message: 'mode 只能是 upsert、append 或 delete。', title: '', mode: 'upsert', lines: 0 }
  }
  const result = await saveMemory(root, {
    title: args?.title,
    body: args?.body,
    mode: args?.mode,
    expectedRevision: args?.expectedRevision,
  })
  if (!result.ok) {
    return {
      ok: false,
      message: redactLocalPaths(result.message),
      title: result.title ?? '',
      mode: result.mode ?? 'upsert',
      lines: 0,
      ...(result.code ? { code: result.code } : {}),
      ...(result.currentRevision ? { currentRevision: result.currentRevision } : {}),
    }
  }
  return { ok: true, message: result.message, title: result.title, mode: result.mode, lines: result.lines ?? 0, revision: result.revision ?? '' }
}