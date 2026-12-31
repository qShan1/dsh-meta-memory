// 只读/编辑当前 AGENTS.md 规则文件：全局一份 + 当前项目级一份。
//
// 只读写约定的大写 AGENTS.md，不列 ~/.dsh/agents/*.md 子智能体定义，不缓存：
//   - 全局：$DSH_HOME/AGENTS.md（默认 ~/.dsh/AGENTS.md）
//   - 项目级：<workspace>/AGENTS.md

import { lstatSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { withLockSync, atomicWrite, hasSymlinkPath } from './fsutil.js'

export const RULES_FILE = 'AGENTS.md'
export const RULES_MAX_CHARS = 40000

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
    if (lstatSync(path).isSymbolicLink()) return { scope, path, exists: false, chars: 0, lines: 0, updatedAt: 0, content: '' }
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

/** 保存全局或项目级 AGENTS.md。只写白名单协议路径；空内容会写成空文件。 */
export function saveAgentRules(workspace, scope, content, options = {}) {
  if (scope !== 'global' && scope !== 'project') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: 'scope 只能是 global / project。' }
  }
  if (typeof content !== 'string') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '规则内容必须是字符串。' }
  }
  const text = content.replace(/^\uFEFF/, '')
  if (text.length > RULES_MAX_CHARS) {
    return { ok: false, code: 'INVALID_ARGUMENT', message: `AGENTS.md 不能超过 ${RULES_MAX_CHARS} 个字符。` }
  }
  const paths = rulesPaths(workspace, options)
  const path = paths[scope]
  if (path === '') {
    return { ok: false, code: 'INVALID_ARGUMENT', message: '缺少项目目录，无法保存项目级规则。' }
  }
  try {
    if (hasSymlinkPath(dirname(path), path)) {
      return { ok: false, code: 'SYMLINK_REFUSED', message: 'AGENTS.md 路径包含符号链接，已拒绝读写。' }
    }
    // 同一目录的 AGENTS.md 保存串行化，避免两个窗口整文件覆盖时交错。
    withLockSync(dirname(path), () => atomicWrite(path, text))
    return { ok: true, rules: readAgentRules(workspace, options) }
  } catch (error) {
    return { ok: false, code: 'WRITE_FAILED', message: `规则文件没能保存：${error instanceof Error ? error.message : String(error)}` }
  }
}