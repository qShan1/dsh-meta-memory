// 可移植记忆交换格式：JSON 包装器，不改变 PROJECT_MEMORY.md 作为唯一事实源。
// 格式标识 meta-memory/v2，便于导出、备份、跨智能体迁移；MCP/其他工具可直接读取 sections。

import { readMemory, saveMemory, replaceAllMemory, validateEntry, MEMORY_FILE } from './store.js'
import { redactSecrets } from './format.js'

export const FORMAT_ID = 'meta-memory/v2'

export function exportMemory(root) {
  const memory = readMemory(root)
  return {
    format: FORMAT_ID,
    file: MEMORY_FILE,
    revision: memory.revision,
    exportedAt: new Date().toISOString(),
    redacted: true,
    sections: memory.sections.map((section) => ({ title: redactSecrets(section.title), body: redactSecrets(section.body) })),
  }
}

export function serializeExport(root) {
  return JSON.stringify(exportMemory(root), null, 2) + '\n'
}

function normalizeImport(data) {
  if (data === null || typeof data !== 'object') return { ok: false, message: '导入文件不是 JSON 对象。' }
  if (typeof data.format !== 'string' || !/^meta-memory\/v\d+$/.test(data.format)) {
    return { ok: false, message: `不支持的格式标识：${String(data.format ?? '（缺少 format）')}。` }
  }
  if (!Array.isArray(data.sections)) return { ok: false, message: '导入文件缺少 sections 数组。' }
  const sections = data.sections.map((item) => ({
    title: typeof item?.title === 'string' ? item.title.trim() : '',
    body: typeof item?.body === 'string' ? item.body.replace(/\r\n/g, '\n').trim() : '',
  }))
  return { ok: true, sections }
}

/**
 * 导入记忆。默认按标题合并（覆盖同名、追加新条目）；replace=true 时整份替换。
 * @param {string} root
 * @param {unknown} data
 * @param {{ replace?: boolean }} [options]
 */
export async function importMemory(root, data, options = {}) {
  const parsed = normalizeImport(data)
  if (!parsed.ok) return parsed
  if (options.replace === true) return replaceAllMemory(root, parsed.sections)
  const seen = new Set()
  for (const section of parsed.sections) {
    const invalid = validateEntry(section.title, section.body)
    if (invalid !== null) return { ok: false, message: `导入「${section.title || '未命名'}」失败：${invalid}`, imported: 0 }
    if (seen.has(section.title)) return { ok: false, message: `导入内容里有重复标题「${section.title}」。`, imported: 0 }
    seen.add(section.title)
  }
  const beforeByTitle = new Map()
  for (const section of readMemory(root).sections) {
    if (!beforeByTitle.has(section.title)) beforeByTitle.set(section.title, [])
    beforeByTitle.get(section.title).push(section)
  }
  const applied = []
  let imported = 0
  for (const section of parsed.sections) {
    const result = await saveMemory(root, { title: section.title, body: section.body })
    if (!result.ok) {
      // 合并导入中途失败：把本次已写入的条目按相反顺序恢复原状，避免半份导入。
      let rolledBack = 0
      let rollbackFailed = 0
      for (const item of [...applied].reverse()) {
        const originals = beforeByTitle.get(item.title) ?? []
        const undo = originals.length === 0
          ? await saveMemory(root, { title: item.title, mode: 'delete' })
          : await saveMemory(root, { title: item.title, body: originals[0].body })
        if (undo.ok) rolledBack += 1
        else rollbackFailed += 1
      }
      const suffix = rollbackFailed > 0 ? `；其中 ${rollbackFailed} 条未能自动回滚，请检查记忆` : ''
      return { ok: false, message: `导入「${section.title || '未命名'}」失败：${result.message}；已回滚 ${rolledBack} 条${suffix}`, imported: 0, rolledBack, rollbackFailed }
    }
    applied.push({ title: section.title, originals: beforeByTitle.get(section.title) ?? [] })
    imported += 1
  }
  return { ok: true, message: `已合并导入 ${imported} 条记忆。`, imported }
}