// The registry is an inventory. DSH snapshots a scoped subset for each model
// step. Never edit another plugin's declarations or share an intent across agents.
import { explicitRecord, memoryOperation, skipContext, declinesCapture, shortLived,
  discussingMemory, taskContent, indirectRequest, panelCommand, memoryCommand, quotedRequest } from '../engine/user-intent.js'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { MEMORY_FILE } from '../engine/store.js'
import { service, activeAgents, isSubagentAgent, workspaceKey, workspaceOfAgent } from '../engine/host.js'
import { normalizeSubagentMode } from '../engine/config.js'
import { activeSettings } from '../engine/project-settings.js'
import { isWorkspaceTrusted } from '../engine/workspace-trust.js'
import { readLearning } from '../engine/learning-state.js'
import { riskyContext } from '../engine/context-safety.js'
import { extractLocal, unsafeText, digest } from '../engine/extract.js'

const names = ['search', 'list', 'read', 'update', 'habit', 'settings', 'xiaoyuan']
export const TOOL_NAMES = Object.freeze(names.map(name => 'meta_memory_' + name))
const READ_ONLY_TOOLS = new Set(['meta_memory_search', 'meta_memory_list', 'meta_memory_read'])
const quiet = Object.freeze({ quiet: true })
const idle = Object.freeze({})
// Read-only view of the tools a request may actually call. Visibility in the
// harness stays stable; authorization still follows the current request.
const grants = new WeakMap()
export function effectiveTools(agent) { return [...(grants.get(agent) ?? [])] }
const catalog = /(?:哪些记忆|记了什么|都记得什么|记住了什么|记忆(?:列表|目录|清单|条目|有哪些|概览|都有什么)|(?:列出|显示|查看|整理|清理|合并|压缩|浏览|盘点|所有|全部).{0,8}记忆|\b(?:list|show|review|all|organize|summarize)\b.{0,20}\b(?:memories|memory entries|memory catalog)\b)/iu
const preference = /(?:我的习惯|我的偏好|用户习惯|用户偏好|跨项目|所有项目|全局习惯|称呼我|叫我|我喜欢|我偏好|我习惯|以后.{0,18}(?:用|回答|回复)|\b(?:my preferences?|i prefer|my habits?|call me|always (?:use|reply))\b)/iu
const manual = /(?:整理|清理|清空|删除|删掉|合并|压缩|新建|创建|恢复|撤销|移除|忘掉|沉淀|接手区|交接区|PROJECT_MEMORY\.md|手动|调用.{0,6}工具|直接写|直接保存|\b(?:delete|remove|forget|merge|clear|clean|handoff|manually)\b)/iu
const destructive = /^(?:(?:请|麻烦|帮我|请帮我|请你|现在|直接|手动|彻底)\s*){0,3}(?:忘掉|清空|删除|删掉|移除|抹去|把.{1,32}(?:删除|删掉|清空|移除)|(?:please\s+)?(?:delete|remove|forget|clear|erase)\b)/iu
const changeSetting = /(?:开启|打开|关闭|调整|修改|启用|禁用|切换|调高|调低|改一下|换一下|设为|改为|调到|设置为|调成|\b(?:change|configure|disable|enable|set)\b)/iu
const negativeDelete = /(?:不要|禁止|不许|不准|不能|别|勿)[^。！？!?.\n]{0,10}(?:删|移除|清空|抹去)|(?:never|don['’]t|do not)\s+(?:delete|remove|clear|erase)/iu
const crossProject = /(?:跨项目|所有项目|全局习惯|全局偏好|任何项目|\b(?:globally|global habits|all projects|across projects)\b)/iu
const normalized = value => String(value ?? '').normalize('NFKC').trim().replace(/^[-*+]\s+/u, '').replace(/[。.]$/u, '').replace(/\s+/gu, ' ')
const proof = (body, scope) => digest([normalized(body), normalized(scope)])
// A single note can retire its writer on success. Bulk edits and maintenance
// may need more than one call. Keep those available for the rest of the turn.
const multipleNotes = /(?:[;、\n]|[。!！]\s*\S|\.\s+\S|分别|另外|同时|以及|还有|和|另一个|两件事|两条|几条|多条|以下|还要|记住.{1,150}记住|\b(?:also|both|and|separately|following)\b)/iu
const discussion = /^(?:如何|为什么|是否|怎么|什么是|能不能解释|请解释|介绍一下|解释一下|假如|假设|例如|举例|如果|翻译|请翻译|帮我翻译|分析一下|举个例子|how (?:do|can|to)|why|what is|translate|explain|suppose|if\b)|(?:示例|例子|引用|日志|原文|聊天记录|他[说写]|她[说写]|同事说|以下内容|转述|example|quoted text)\s*[:：]/iu
const aboutPlugin = /(?:记忆插件|记忆模块|记忆系统|记忆工具|memory (?:plugin|tools?|feature|module|component))/iu
const replyOnly = /^(?:请|麻烦|帮我)?\s*(?:只|仅)(?:回答|回复|解释|翻译|分析|说明|介绍|讲讲|聊聊|看看)/u

// Retain only flags between steps of the same turn. Tool results, channel
// messages, assistant text and recall context can never grant write intent.
export function requestFlags(messages, settings) {
  const human = (messages ?? []).filter(m => m?.source?.kind === 'user' && !m.source.channel && (!m.role || m.role === 'user'))
  if (!human.length) return null
  if (human.length > 6 || human.some(m => !Array.isArray(m.content) || m.content.length > 16)) return idle
  const parts = human.flatMap(m => m.content)
  if (parts.some(b => b?.type !== 'text' || typeof b.text !== 'string' || b.text.length > 5000)) return idle
  const text = parts.map(b => b.text).join('\n').trim().normalize('NFKC')
  if (!text || text.length > 5000) return idle
  if (skipContext(text)) return quiet
  if (unsafeText(text)) return idle
  const identity = () => digest([text, human.map(m => m.id ?? '')])
  const veto = declinesCapture(text)
  const operation = memoryOperation(text)
  if (operation && !veto) return { ...operation, requested: true, manual: true, ...(operation.list && !negativeDelete.test(text) ? { remove: true } : {}) }
  if (!veto && !shortLived(text) && quotedRequest(text)) return { requested: true, manual: true, single: !multipleNotes.test(text), id: identity() }
  if (discussion.test(text) || discussingMemory(text) || indirectRequest(text)) return { readOnly: true }
  const panel = !veto && panelCommand(text)
  const settingsRequest = panel === 'settings'
  const petRequest = panel === 'pet'
  if (settingsRequest || petRequest) return { id: identity(), settings: settingsRequest, pet: petRequest, changeSettings: settingsRequest && changeSetting.test(text) && !/打开.{0,12}(?:设置|配置|页面|界面|面板)/u.test(text),
    viewHabits: settingsRequest && /(?:查看|看一下|读取|列出|显示|查询).{0,10}(?:跨项目|全局)习惯|\b(?:show|list|read|view)\b.{0,16}\bglobal habits\b/iu.test(text) }
  const command = memoryCommand(text)
  if (!command && taskContent(text)) return { list: catalog.test(text), normalWork: !veto && !shortLived(text) && !aboutPlugin.test(text) && !replyOnly.test(text) && !catalog.test(text) }
  const record = text.split(/[\n。；;]+/u).some(s => explicitRecord.test(s.trim()))
  const requested = !veto && (record || command) && !/[?？]/u.test(text)
    && (!shortLived(text) || (command && destructive.test(text)))
  const candidates = !requested && !veto && settings.captureMode !== 'explicit'
    ? extractLocal(text, false, settings).filter(c => c.kind !== 'task' && (c.origin !== 'correction' || c.appliesTo || /(?:项目|约定|默认|以后|生产|更正[:：]|纠正[:：]|correction:)/iu.test(c.quote))) : []
  const stable = candidates.length > 0
  // Keep only short digests until the next turn, never the user text.
  const evidence = candidates.map(c => proof(c.content, c.appliesTo))
  // 整理/清理/压缩/合并/去重属于同一类维护授权：维护提示词本身允许合并与删除旧条目，
  // 不能只认“删除/清空”开头，否则 AI 整理时 delete 会被政策拒绝。
  const tidy = !!operation?.list || (!!command && /(?:整理|清理|压缩|合并|去重|精简|收敛|维护|\b(?:tidy|clean(?:up)?|compact|merge|dedup(?:licate)?|maintenance)\b)/iu.test(text))
  const remove = requested && (destructive.test(text) || tidy) && !negativeDelete.test(text)
  return { list: catalog.test(text), requested, stable, evidence, global: crossProject.test(text), manual: requested && manual.test(text),
    normalWork: !veto && !stable && !shortLived(text) && !aboutPlugin.test(text) && !replyOnly.test(text) && !catalog.test(text), veto,
    id: requested || stable ? identity() : null,
    single: requested && record && !manual.test(text) && !multipleNotes.test(text),
    remove,
    habit: !veto && (requested || stable) && preference.test(text) }
}

function project(root) {
  if (!root || !isWorkspaceTrusted(root)) return null
  return activeSettings(root)
}

export function selection(root, config, settings, flags, subagent = false) {
  if (!config.enabled || !config.tools || !settings || flags?.quiet) return []
  if (flags?.target && flags.target !== basename(root).normalize('NFKC')) return []
  const mode = subagent ? normalizeSubagentMode(config.subagentMode) : 'inherit'
  if (mode === 'off') return []
  const write = mode === 'inherit' && !config.readOnlyTools
  const result = []
  if (flags?.settings || flags?.pet) {
    if (!subagent && write && flags.settings && config.settingsTool) result.push('settings')
    if (!subagent && write && flags.pet && config.xiaoyuanTool) result.push('xiaoyuan')
  } else {
    if (existsSync(join(root, MEMORY_FILE))) result.push('search', 'read', 'list')
    const normalWork = write && !subagent && flags?.normalWork === true && !flags?.veto && !flags?.readOnly
      && settings.captureMode !== 'explicit' && existsSync(join(root, MEMORY_FILE))
    const mayWrite = flags?.requested || flags?.stable && settings.captureMode !== 'explicit' || normalWork
    if (write && mayWrite) {
      const state = readLearning(root)
      const managed = state.mode !== 'off' && !state.broken
      if (!managed || flags.manual) {
        if (flags.habit && (config.autoHabits || settings.autoHabits)) result.push('habit')
        else result.push('update')
      }
    }
  }
  return result.map(k => 'meta_memory_' + k)
}

// Tools that this agent can never use for its whole lifetime (subagent role,
// disabled features, read-only mode). Kept stable so the host's tool schema
// section is not rewritten between steps or turns.
function staticDeny(config, agent) {
  const subagent = isSubagentAgent(agent)
  const mode = normalizeSubagentMode(config.subagentMode)
  if (!config.enabled || !config.tools || (subagent && mode === 'off')) return [...TOOL_NAMES]
  const deny = new Set()
  if (subagent) {
    deny.add('meta_memory_settings').add('meta_memory_xiaoyuan')
    if (mode === 'readonly') deny.add('meta_memory_update').add('meta_memory_habit')
  } else {
    if (!config.settingsTool) deny.add('meta_memory_settings')
    if (!config.xiaoyuanTool) deny.add('meta_memory_xiaoyuan')
  }
  if (config.readOnlyTools) {
    deny.add('meta_memory_update').add('meta_memory_habit').add('meta_memory_settings').add('meta_memory_xiaoyuan')
  }
  return TOOL_NAMES.filter(name => deny.has(name))
}

export function createToolPolicy(ctx, config, log, privacy) {
  const entries = new Map()
  const blocked = new Set()
  function release(agent) {
    const entry = entries.get(agent)
    entries.delete(agent)
    blocked.delete(agent)
    grants.delete(agent)
    try { entry?.dispose?.() } catch { /* Agent may already have been disposed. */ }
  }
  function refresh(agent, turn, messages) {
    if (!agent) return
    const tools = service(agent.ctx, 'tools')
    if (typeof tools?.restrict !== 'function') return
    let root = '', flags = quiet, allowed = [], continuation = false
    const old = entries.get(agent)
    try {
      if (config.enabled && config.tools) {
        root = workspaceOfAgent(ctx, agent)
        const settings = project(root)
        const same = old && old.turn === turn && old.key === workspaceKey(root) && Number.isSafeInteger(turn)
        if (privacy?.observe(agent, turn, messages)) flags = quiet
        else if (settings && messages) {
          const fresh = requestFlags(messages, settings)
          // 会话中途切换模型后宿主会用新 turn 重试，消息里只有 retry / model-selection / 折叠影子，没有新的用户文本；
          // 此时延续上一轮尚未用完的授权，而不是当成全新空白请求把写工具降成只读。
          const nextTurn = !!old && !same && old.key === workspaceKey(root) && Number.isSafeInteger(turn)
            && Number.isSafeInteger(old.turn) && turn === old.turn + 1
          const retryMessages = Array.isArray(messages) && messages.some(m => m?.source?.kind === 'retry' || m?.source?.kind === 'model-selection')
          const retryContinue = nextTurn && fresh === null && retryMessages
          continuation = (!!same && (!fresh || !!fresh.id && fresh.id === old.flags.id)) || retryContinue
          flags = continuation ? old.remaining ?? old.flags : fresh ?? idle
        } else flags = idle
        allowed = selection(root, config, settings, flags, isSubagentAgent(agent))
      }
    } catch { allowed = [] }
    const deny = staticDeny(config, agent)
    const signature = deny.join('|')
    const next = { turn, key: workspaceKey(root), flags, continuation, allowed, signature, dispose: old?.dispose }
    try {
      // Only install or lift a mask when the agent's static capability set
      // changes (config/subagent role). Per-turn permission lives in `allowed`
      // and never touches tools.restrict(), because the host re-sends the
      // whole tool-schema prompt section whenever the visible set changes.
      if (signature !== old?.signature) {
        next.dispose = deny.length ? tools.restrict({ deny }) : null
        old?.dispose?.()
      }
      entries.set(agent, next)
      blocked.delete(agent)
      grants.set(agent, allowed)
    } catch {
      if (!blocked.has(agent)) log.warn('当前会话无法筛选记忆工具，已阻止调用。')
      blocked.add(agent)
      grants.set(agent, [])
    }
  }
  function authorize(agent, name, args) {
    const entry = entries.get(agent)
    if (blocked.has(agent) || (name === 'meta_memory_settings' && entry?.settingsClosed)) return false
    const root = workspaceOfAgent(ctx, agent)
    if (root && !isWorkspaceTrusted(root)) return false
    if ((name === 'meta_memory_settings' && !config.settingsTool)
      || (name === 'meta_memory_xiaoyuan' && (!config.xiaoyuanTool || args?.action === 'outfit' && !config.xiaoyuanOutfit))
      || (config.readOnlyTools && !['meta_memory_search', 'meta_memory_list', 'meta_memory_read'].includes(name))) return false
    if (name === 'meta_memory_settings' && args?.includeHabits === true && (!config.autoHabits || entry && !entry.flags.viewHabits)) return false
    if (!entry) {
      const tools = service(agent?.ctx, 'tools')
      if (typeof tools?.restrict === 'function') return false
      // 旧宿主无法按轮次筛选工具：只放行只读工具，写工具、设置与小元默认拒绝。
      if (tools !== undefined) return READ_ONLY_TOOLS.has(name)
      // 调用方没有 agent.ctx（旧测试桩）时维持原判据：有工作区或项目设置才放行。
      return !root || name === 'meta_memory_settings' || !!project(root)
    }
    if (name === 'meta_memory_settings' && args?.action === 'update' && !entry.flags.changeSettings) return false
    if (name === 'meta_memory_update' || name === 'meta_memory_habit') {
      const flags = entry.flags
      if (args?.mode !== 'delete' && [args?.title, args?.body, args?.appliesTo].some(s => typeof s === 'string' && riskyContext(s))) return false
      if (flags?.stable && !flags.requested && !flags.normalWork && !flags.evidence.includes(proof(args?.body, args?.appliesTo))) return false
      if (name === 'meta_memory_habit' && args?.scope === 'global' && !flags.global && project(root)?.autoHabits) return false
    }
    return entry.key === workspaceKey(root) && entry.allowed.includes(name)
      && (args?.mode !== 'delete' || entry.flags.remove === true)
      && selection(root, config, project(root), entry.flags, isSubagentAgent(agent)).includes(name)
  }
  function attach() {
    if (typeof ctx.on !== 'function') return []
    const off = [
      ctx.on('agent/created', ({ agent }) => { refresh(agent) }),
      ctx.on('agent/disposed', ({ agent }) => { release(agent) }),
      ctx.on('agent/pre-step', async (payload, next) => {
        const result = await next()
        if (result?.kind === 'enter' && !payload.signal?.aborted) {
          refresh(payload.agent, payload.turn, result.messages ?? payload.messages ?? [])
        }
        return result
      }, { prepend: true }),
    ]
    for (const agent of activeAgents(ctx)) refresh(agent)
    return [...off, () => { for (const agent of [...entries.keys()]) release(agent); blocked.clear() }]
  }
  // DSH captures the step before running tools. Record the remaining rights
  // for the next capture, without invalidating other calls in this step.
  function onResult(agent, name, args) {
    const entry = entries.get(agent)
    if (!entry || !entry.flags.id) return
    return result => {
      if (entries.get(agent) !== entry) return
      if (name === 'meta_memory_settings') {
        const denied = ['USER_CONSENT_DENIED', 'CONSENT_CANCELLED', 'CONSENT_DELEGATED', 'CONSENT_UNAVAILABLE'].includes(result?.code)
        if (denied || (result?.ok && (!entry.flags.changeSettings || result.action === 'update'))) {
          entry.settingsClosed = true
          entry.remaining = { id: entry.flags.id, quiet: true }
        }
        return
      }
      // preview performs read-only duplicate/budget checks and must not consume
      // the evidence or single-write grant for the current request.
      if (result?.ok !== true || (name === 'meta_memory_update' && args?.mode === 'preview')) return
      const flags = entry.remaining ?? entry.flags
      if (name === 'meta_memory_update' || name === 'meta_memory_habit') {
        if (flags.stable) {
          const saved = proof(args?.body, args?.appliesTo)
          const evidence = flags.evidence.filter(key => key !== saved)
          entry.remaining = { ...flags, stable: !!evidence.length, evidence }
        } else if (flags.single) entry.remaining = { id: flags.id }
      }
    }
  }
  function promptAccess(agent, root) {
    const entry = entries.get(agent)
    if (!entry || !Number.isSafeInteger(entry.turn) || entry.key !== workspaceKey(root) || blocked.has(agent)) return ''
    const explicitWrite = entry.flags?.requested || entry.flags?.stable
    if (entry.allowed.includes('meta_memory_habit') && explicitWrite) return 'habit'
    if (entry.allowed.includes('meta_memory_update') && explicitWrite) return 'write'
    return !entry.continuation && entry.flags?.requested && !entry.flags.manual && !isSubagentAgent(agent) ? 'managed' : ''
  }
  function writeGuard(agent, name, args) {
    const entry = entries.get(agent)
    return {
      implicit: entry?.flags.stable === true && !entry.flags.requested,
      permitted: () => entries.get(agent) === entry && authorize(agent, name, args),
    }
  }
  return { attach, authorize, promptAccess, writeGuard, onResult }
}
