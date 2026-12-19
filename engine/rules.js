// 只读读取当前 AGENTS.md 规则文件：全局一份 + 当前项目级一份。
//
// 只读取约定的大写 AGENTS.md，不列 ~/.dsh/agents/*.md 子智能体定义，也不写文件、不缓存：
//   - 全局：$DSH_HOME/AGENTS.md（默认 ~/.dsh/AGENTS.md）
//   - 项目级：<workspace>/AGENTS.md

import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const RULES_FILE = 'AGENTS.md'

export function dshHome(options = {}) {
  const injected = typeof options?.dshHome === 'string' ? options.dshHome.trim() : ''
  if (injected !== '') return injected
  const env = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return env !== '' ? env : join(homedir(), '.dsh')
}

export function rulesPaths(workspace, options = {}) {
  const project = typeof workspace === 'string' && workspace.trim() !== ''
    ? join(workspace.trim(), RULES_FILE)
    : ''
  return { global: join(dshHome(options), RULES_FILE), project }
}

function readRule(path, scope) {
  if (path === '') return { scope, path: '', exists: false, chars: 0, lines: 0, updatedAt: 0, content: '' }
  try {
    const raw = readFileSync(path, 'utf8')
    const content = raw.replace(/^\uFEFF/, '')
    const body = content.replace(/(?:\r\n?|\n)+$/, '')
    const lines = body === '' ? 0 : body.split(/\r\n?|\n/).length
    return { scope, path, exists: true, chars: content.length, lines, updatedAt: statSync(path).mtimeMs, content }
  } catch {
    return { scope, path, exists: false, chars: 0, lines: 0, updatedAt: 0, content: '' }
  }
}

/** 读取全局与项目级 AGENTS.md；文件不存在时按空条目返回（保留预期路径）。 */
export function readAgentRules(workspace, options = {}) {
  const paths = rulesPaths(workspace, options)
  return {
    global: readRule(paths.global, 'global'),
    project: readRule(paths.project, 'project'),
  }
}