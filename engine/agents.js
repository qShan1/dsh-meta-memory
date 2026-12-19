// 只读读取当前 DSH 用户 agents（全局 + 当前项目级）。
//
// agents 由 dsh-useragents 自动从磁盘加载，本模块只做展示用的轻量解析，不写文件、不缓存、不依赖该插件：
//   - 全局：$DSH_HOME/agents/*.md|*.markdown（默认 ~/.dsh/agents）
//   - 项目级：<workspace>/.dsh/agents/*.md|*.markdown
// 只读直接子级文件，忽略隐藏文件与子目录；同名项目级 agent 会完全覆盖全局 agent。
// 解析失败的文件按系统行为跳过，不影响面板其余内容。

import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const AGENT_NAME = /^[a-z][a-z0-9-]{2,49}$/
const EXTENSIONS = new Set(['.md', '.markdown'])

/** DSH 主目录：优先显式传入（测试用），其次 DSH_HOME，最后 ~/.dsh。 */
export function dshHome(options = {}) {
  const injected = typeof options?.dshHome === 'string' ? options.dshHome.trim() : ''
  if (injected !== '') return injected
  const env = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return env !== '' ? env : join(homedir(), '.dsh')
}

/** 全局与项目级 agents 目录；没有工作区时项目目录为空串。 */
export function agentsRoots(workspace, options = {}) {
  const project = typeof workspace === 'string' && workspace.trim() !== ''
    ? join(workspace.trim(), '.dsh', 'agents')
    : ''
  return { global: join(dshHome(options), 'agents'), project }
}

function splitFrontmatter(raw) {
  const text = String(raw).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  if (lines.length < 3 || lines[0].trimEnd() !== '---') return null
  let end = -1
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trimEnd() === '---') { end = i; break }
  }
  if (end === -1) return null
  return { front: lines.slice(1, end), body: lines.slice(end + 1).join('\n').trim() }
}

function scalar(value) {
  const text = value.trim()
  if (text === '') return ''
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
    try { return JSON.parse(text) } catch { return null }
  }
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) {
    return text.slice(1, -1).replace(/''/g, "'")
  }
  if (text === 'true') return true
  if (text === 'false') return false
  if (/^-?\d+$/.test(text)) return Number(text)
  return text
}

/** 只解析顶层的简单 YAML 字段与 | / > 块文本；复杂 YAML 交给 dsh-useragents，这里够展示即可。 */
function parseFrontmatter(lines) {
  const fields = {}
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    if (/^\s/.test(line)) continue
    const match = /^([A-Za-z][A-Za-z0-9_-]*)\s*:(.*)$/.exec(line)
    if (match === null) return null
    const key = match[1]
    const rest = match[2].trim()
    const block = /^([|>])([+-]?)$/.exec(rest)
    if (block !== null) {
      const collected = []
      let j = i + 1
      for (; j < lines.length; j += 1) {
        if (lines[j].trim() === '') { collected.push(''); continue }
        if (!/^\s/.test(lines[j])) break
        collected.push(lines[j])
      }
      i = j - 1
      const indents = collected.filter((l) => l.trim() !== '').map((l) => /^\s*/.exec(l)[0].length)
      const indent = indents.length > 0 ? Math.min(...indents) : 0
      const dedented = collected.map((l) => l.slice(indent))
      const joined = block[1] === '|'
        ? dedented.join('\n')
        : dedented.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ')
      fields[key] = joined.trim()
      continue
    }
    const parsed = scalar(rest)
    if (parsed === null) return null
    fields[key] = parsed
  }
  return fields
}

function parseAgentFile(filePath, stem) {
  const text = readFileSync(filePath, 'utf8')
  const split = splitFrontmatter(text)
  if (split === null || split.body === '') return null
  const fields = parseFrontmatter(split.front)
  if (fields === null) return null
  const name = typeof fields.name === 'string' ? fields.name.trim() : ''
  if (!AGENT_NAME.test(name) || name !== stem) return null
  const description = typeof fields.description === 'string' ? fields.description.trim() : ''
  if (description === '') return null
  if (fields.enabled !== undefined && typeof fields.enabled !== 'boolean') return null
  if (fields.order !== undefined && !Number.isInteger(fields.order)) return null
  const context = fields.context === undefined ? 'fresh' : fields.context
  if (context !== 'fresh' && context !== 'fork') return null
  if (fields.agentsMd !== undefined && typeof fields.agentsMd !== 'boolean') return null
  if (context === 'fork' && fields.agentsMd === false) return null
  return {
    name,
    description,
    enabled: fields.enabled !== false,
    order: fields.order ?? 100,
    context,
  }
}

function readScope(dir) {
  if (dir === '') return []
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const agents = []
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue
    const dot = entry.name.lastIndexOf('.')
    if (dot <= 0) continue
    const ext = entry.name.slice(dot).toLowerCase()
    if (!EXTENSIONS.has(ext)) continue
    const stem = entry.name.slice(0, dot)
    try {
      const parsed = parseAgentFile(join(dir, entry.name), stem)
      if (parsed !== null) agents.push(parsed)
    } catch { /* 坏文件按系统行为不展示 */ }
  }
  // 同作用域内同名（.md 与 .markdown 并存）系统会全部排除；这里同样不展示。
  const counts = new Map()
  for (const agent of agents) counts.set(agent.name, (counts.get(agent.name) ?? 0) + 1)
  return agents
    .filter((agent) => counts.get(agent.name) === 1)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}

/** 读取全局与项目级 agents，并标出同名覆盖关系。 */
export function listAgents(workspace, options = {}) {
  const roots = agentsRoots(workspace, options)
  const global = readScope(roots.global)
  const project = readScope(roots.project)
  const globalNames = new Set(global.map((agent) => agent.name))
  const projectNames = new Set(project.map((agent) => agent.name))
  return {
    global: {
      dir: roots.global,
      agents: global.map((agent) => ({ ...agent, overriddenByProject: projectNames.has(agent.name) })),
    },
    project: {
      dir: roots.project,
      agents: project.map((agent) => ({ ...agent, overridesGlobal: globalNames.has(agent.name) })),
    },
  }
}