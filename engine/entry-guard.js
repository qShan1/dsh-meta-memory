// 恢复 / 导入写回前的统一条目复查：受保护条目、上下文风险、接手区预算。

import { existsSync } from 'node:fs'
import { isHandoffTitle } from './store.js'
import { riskyContext } from './context-safety.js'
import { projectSettingsPath, readProjectSettings } from './project-settings.js'
import { parseBoundaryMeta } from './boundaries.js'

export const HANDOFF_LIMIT_CAP = 1000

export function recheckEntryWrite(root, title, body, options = {}) {
  const name = String(title ?? '').trim()
  const text = String(body ?? '')
  if (riskyContext(name)) {
    return { ok: false, code: 'HIDDEN_CONTENT', message: '条目标题命中上下文安全规则，已拒绝写回。' }
  }
  const settings = readProjectSettings(root)
  if (!settings.exists && existsSync(projectSettingsPath(root))) {
    return { ok: false, code: 'UNREADABLE', message: '无法确认条目保护状态，已停止写回。' }
  }
  if (settings.protectedTitles.some((item) => item === name || (isHandoffTitle(item) && isHandoffTitle(name)))) {
    return { ok: false, code: 'ENTRY_PROTECTED', message: '此条目已保护，请先在目录详情解除保护后再写回。' }
  }
  if (isHandoffTitle(name)) {
    const budget = Number(options?.maxInjectChars)
    const limit = Number.isFinite(budget) && budget > 0 ? Math.min(HANDOFF_LIMIT_CAP, Math.max(200, Math.round(budget))) : HANDOFF_LIMIT_CAP
    const chars = parseBoundaryMeta(text).content.trim().length
    if (chars > limit) {
      return { ok: false, code: 'HANDOFF_TOO_LONG', message: `接手区有 ${chars} 字符，超过注入硬上限 ${limit} 字符，未写入。` }
    }
  }
  return null
}