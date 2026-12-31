import { projectTools } from '../engine/tool-inputs.js'
import { modelOutput } from '../engine/model-output.js'
// DSH 按会话筛选项目工具、习惯、设置与小元，执行时重新校验。
// 走 dsh-tools 的公开契约：ctx.tools.register({ name, description, parameters, output: { schema, render }, execute })。

import { redactLocalPaths } from '../engine/store.js'
import { toolSearchHybrid, toolList, toolRead, toolUpdate } from '../engine/actions.js'
import { habitsRoot, saveHabits, saveProjectHabits } from '../engine/habits.js'
import { readProjectSettings } from '../engine/project-settings.js'
import { normalizeSubagentMode } from '../engine/config.js'
import {
  EDITABLE_KEYS, habitsView, parseSettingsArgs, requestSettingsConsent,
  settingsReadMessage, settingsUpdateMessage, settingsView, updateSettings,
} from '../engine/settings.js'
import { service, bindEffect, workspaceOfAgent, rememberWorkspace, isSubagentAgent } from '../engine/host.js'
import { emitMemoryEvent } from '../engine/events.js'
import { noteSessionAccess, noteSessionWrite } from '../engine/recall-trace.js'
import { schedulePostWriteCheck } from '../engine/post-write-check.js'

import { safeBubble } from './bubble.js'
import { trackInputs } from './tool-preview.js'
import { registerWritingHints } from './inject.js'
import { createToolPolicy } from './tool-policy.js'
export { TOOL_NAMES } from './tool-policy.js'
const WRITE_TOOLS = new Set(['meta_memory_update', 'meta_memory_habit', 'meta_memory_settings'])
const XIAOYUAN_EXPRESSIONS = ['happy', 'joy', 'excited', 'love', 'shy', 'surprised', 'curious', 'thinking', 'focus', 'sleepy', 'sad', 'worried', 'smug', 'confused', 'content', 'relieved']
const XIAOYUAN_OUTFITS = ['santa', 'starlight', 'angel']

const text = (value) => [{ type: 'text', text: String(value ?? '') }]
const obj = (properties, required = []) => ({ type: 'object', additionalProperties: false, properties, required })

export function apply({ ctx, config, log, privacy }) {
  const registry = service(ctx, 'tools')
  if (registry === undefined || typeof registry.register !== 'function') {
    log.warn('tools 服务不可用，跳过工具注册')
    return []
  }
  const disposers = []
  const definitions = []
  const policy = createToolPolicy(ctx, config, log, privacy)
  const asking = new WeakSet()
  const scoped = typeof registry.restrict === 'function' && typeof ctx.on === 'function'
  const wrap = (name, fallback, body, { needsWorkspace = true } = {}) => async (args, exec) => {
    try {
      if (config.enabled === false || config.tools === false) return { ...fallback, ok: false, message: '元记忆工具已关闭。' }
      const subagent = isSubagentAgent(exec?.agent)
      const subagentMode = normalizeSubagentMode(config.subagentMode)
      if (subagent && subagentMode === 'off') {
        return { ...fallback, ok: false, message: '子智能体记忆已关闭，不使用项目元记忆；需要时由主会话处理。' }
      }
      if (subagent && subagentMode === 'readonly' && WRITE_TOOLS.has(name)) {
        return { ...fallback, ok: false, message: '子智能体处于只读记忆模式，请把结论交回主智能体写入。' }
      }
      if (!policy.authorize(exec?.agent, name, args)) return { ...fallback, ok: false, message: '当前请求未开放此操作，请勿重试。' }
      let root = ''
      if (needsWorkspace) {
        root = workspaceOfAgent(ctx, exec?.agent)
        if (root === '') return { ...fallback, ok: false, message: '无法确定当前项目目录。' }
        rememberWorkspace(ctx, root)
      }
      const completed = WRITE_TOOLS.has(name) && policy.onResult(exec?.agent, name, args)
      const value = await body(args ?? {}, root, exec)
      if (value?.ok !== false && root !== '' && exec?.agent?.session?.id
        && ['meta_memory_search', 'meta_memory_list', 'meta_memory_read'].includes(name)) {
        const titles = name === 'meta_memory_read'
          ? [value.title]
          : Array.isArray(value.items) ? value.items.map(item => item?.title) : []
        noteSessionAccess(exec.agent.session.id, root, titles)
      }
      if (completed) completed(value)
      if (value?.ok === false && typeof value.message === 'string') return { ...value, message: redactLocalPaths(value.message) }
      return value
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      log.warn(`${name} 失败：${message}`)
      return { ...fallback, ok: false, message: redactLocalPaths(message) }
    }
  }
  const register = (definition, label) => {
    // Older hosts cannot maintain separate masks. Keep only safe readers.
    if (!scoped && (!config.tools || !['meta_memory_search', 'meta_memory_read'].includes(definition.name))) return
    disposers.push(bindEffect(ctx, () => registry.register(definition), label))
    definitions.push(definition)
  }

  register({
    ...projectTools.search,
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        revision: { type: 'string' },
        items: {
          type: 'array',
          items: obj({
            title: { type: 'string' },
            file: { type: 'string' },
            retrieval: { type: 'string' },
            semanticScore: { type: 'number' },
            lexicalScore: { type: 'number' },
            rerankScore: { type: 'number' },
            score: { type: 'number' },
            excerpt: { type: 'string' },
            lines: { type: 'integer' },
            kind: { type: 'string' },
            appliesTo: { type: 'string' },
            reviewAt: { type: 'string', description: '复查日期 YYYY-MM-DD；到期条目默认不参与自动召回。' },
            reviewDue: { type: 'boolean' },
            supersededBy: { type: 'string', description: '替代它的条目标题；已替代条目默认不参与自动召回。' },
            reason: { type: 'string', description: '为什么命中：标题/正文/标识符命中的词。' },
            matchedTerms: { type: 'array', items: { type: 'string' } },
            titleMatched: { type: 'array', items: { type: 'string' } },
            bodyMatched: { type: 'array', items: { type: 'string' } },
            phraseMatch: { type: 'string' },
            identifierMatched: { type: 'boolean' },
          }),
        },
        suggestions: { type: 'array', items: { type: 'string' }, description: '零命中时按标题相似度给出的候选记忆标题。' },
        explanation: {
          type: 'object',
          description: '本次检索的诊断信息：检索词、标识符、候选与命中数、未命中原因。',
        },
      }, ['ok', 'message', 'items']),
      render: (args, value) => text(modelOutput('search', args, value)),
    },
    execute: wrap('meta_memory_search', { items: [] }, async (args, root) => toolSearchHybrid(root, args, config)),
  }, 'dsh-meta-memory: search tool')

  register({
    ...projectTools.list,
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        total: { type: 'integer' },
        revision: { type: 'string' },
        items: {
          type: 'array',
          items: obj({
            title: { type: 'string' },
            file: { type: 'string' },
            lines: { type: 'integer' },
            chars: { type: 'integer' },
            excerpt: { type: 'string' },
            kind: { type: 'string' },
            appliesTo: { type: 'string' },
            pinned: { type: 'boolean', description: '是否已置顶到每轮注入。' },
            reviewAt: { type: 'string' },
            supersededBy: { type: 'string' },
            status: { type: 'string' },
          }),
        },
      }, ['ok', 'message', 'total', 'items']),
      render: (args, value) => text(modelOutput('list', args, value)),
    },
    execute: wrap('meta_memory_list', { total: 0, items: [] }, async (_args, root) => toolList(root)),
  }, 'dsh-meta-memory: list tool')

  register({
    ...projectTools.read,
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        lines: { type: 'integer' },
        revision: { type: 'string' },
        kind: { type: 'string' },
        appliesTo: { type: 'string' },
        resolvedFrom: { type: 'string', description: '标题经归一化或相近匹配时，模型原先传入的标题。' },
        pinned: { type: 'boolean', description: '是否已置顶到每轮注入。' },
        reviewAt: { type: 'string' },
        supersededBy: { type: 'string' },
        status: { type: 'string' },
      }, ['ok', 'message', 'title', 'content']),
      render: (args, value) => text(modelOutput('read', args, value)),
    },
    execute: wrap('meta_memory_read', { title: '', content: '', lines: 0 }, async (args, root) => toolRead(root, args)),
  }, 'dsh-meta-memory: read tool')

  register({
    ...projectTools.update,
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        title: { type: 'string' },
        mode: { type: 'string' },
        lines: { type: 'integer' },
        revision: { type: 'string' },
        kind: { type: 'string' },
        appliesTo: { type: 'string' },
        status: { type: 'string' },
        code: { type: 'string' },
        currentRevision: { type: 'string' },
        changed: { type: 'boolean' },
        created: { type: 'boolean' },
        removed: { type: 'boolean' },
        backupId: { type: 'string' },
        budget: { type: 'object' },
        candidates: { type: 'array', items: { type: 'object' } },
        warnings: { type: 'array', items: { type: 'string' } },
      }, ['ok', 'message']),
      render: (_args, value) => text(value?.message),
    },
    execute: wrap('meta_memory_update', { title: '', mode: 'upsert', lines: 0 }, async (args, root, exec) => {
      const result = await toolUpdate(root, args, { ...policy.writeGuard(exec?.agent, 'meta_memory_update', args), maxInjectChars: config.maxInjectChars })
      if (result?.ok === true && result.mode !== 'preview' && result.changed !== false && typeof result.title === 'string' && result.title !== '') {
        const action = result.removed === true || result.mode === 'delete' ? 'delete' : (result.created === true ? 'add' : 'update')
        try {
          noteSessionWrite(exec?.agent?.session?.id ?? '', root, {
            title: result.title,
            action,
            ...(typeof result.backupId === 'string' && result.backupId !== '' ? { backupId: result.backupId } : {}),
          })
        } catch { /* 回执记录失败不影响写入结果 */ }
        // 写后检查默认关闭；开启后写入成功才排队，延迟校验并在下一次提示一次。
        if (action !== 'delete') {
          try {
            if (readProjectSettings(root).postWriteCheck === true) {
              schedulePostWriteCheck(root, { title: result.title, action, at: Date.now() })
            }
          } catch { /* 写后检查排队失败不影响写入结果 */ }
        }
      }
      return result
    }),
  }, 'dsh-meta-memory: update tool')

  register({
    name: 'meta_memory_habit',
    description: '只在已开启的范围记录用户明确的稳定习惯，最多 1800 字。变化时更新原文，不存隐私或一次性要求。',
    parameters: obj({
      body: { type: 'string', description: '习惯全文或追加内容' },
      mode: { type: 'string', enum: ['upsert', 'append', 'delete'], description: '默认替换，delete 清空该范围' },
      scope: { type: 'string', enum: ['project', 'global'], description: '优先项目，其次全局' },
      expectedRevision: { type: 'string', description: '习惯版本号' },
    }),
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        mode: { type: 'string' },
        scope: { type: 'string' },
        lines: { type: 'integer' },
        chars: { type: 'integer' },
        revision: { type: 'string' },
        code: { type: 'string' },
        currentRevision: { type: 'string' },
      }, ['ok', 'message']),
      render: (_args, value) => text(value?.message),
    },
    execute: wrap('meta_memory_habit', { mode: 'upsert', lines: 0 }, async (args, root, exec) => {
      const guard = policy.writeGuard(exec?.agent, 'meta_memory_habit', args)
      let projectOn = false
      try { projectOn = readProjectSettings(root).autoHabits === true } catch { /* 项目设置不可读时视为未开启 */ }
      const globalOn = config.autoHabits === true
      const requested = args?.scope === 'project' || args?.scope === 'global' ? args.scope : ''
      const scope = requested !== '' ? requested : (projectOn ? 'project' : (globalOn ? 'global' : ''))
      if (scope === '') {
        return { ok: false, message: '自动累积用户习惯未开启：请先在项目设置（项目习惯）或全局设置（全局习惯）里开启后再记录。', mode: args?.mode ?? 'upsert', scope: '', lines: 0 }
      }
      if (scope === 'project' && !projectOn) {
        return { ok: false, message: '本项目的自动累积用户习惯未开启：请先在项目设置里开启后再记录。', mode: args?.mode ?? 'upsert', scope, lines: 0 }
      }
      if (scope === 'global' && !globalOn) {
        return { ok: false, message: '全局用户习惯未开启：请先在全局设置里开启后再记录。', mode: args?.mode ?? 'upsert', scope, lines: 0 }
      }
      const result = scope === 'project'
        ? await saveProjectHabits(root, { body: args?.body, mode: args?.mode, expectedRevision: args?.expectedRevision }, guard)
        : await saveHabits(habitsRoot(), { body: args?.body, mode: args?.mode, expectedRevision: args?.expectedRevision }, guard)
      return result.ok ? { ...result, scope } : { ...result, scope, message: redactLocalPaths(result.message) }
    }),
  }, 'dsh-meta-memory: habit tool')

  register({
    name: 'meta_memory_xiaoyuan',
    description: '小元临时互动。仅作装饰，不能充当结果或确认。',
    get parameters() {
      const dress = config.xiaoyuanOutfit === true
      return obj({
        action: { type: 'string', enum: dress ? ['say', 'emote', 'outfit'] : ['say', 'emote'] },
        line: { type: 'string', description: 'say 纯文本 ≤40 字' },
        expression: { type: 'string', enum: XIAOYUAN_EXPRESSIONS },
        ...(dress ? { outfit: { type: 'string', enum: XIAOYUAN_OUTFITS } } : {}),
        duration: { type: 'integer', description: '1500–15000 毫秒' },
      }, ['action'])
    },
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        action: { type: 'string' },
      }, ['ok', 'message']),
      render: (_args, value) => text(value?.message),
    },
    execute: wrap('meta_memory_xiaoyuan', { action: 'say' }, async (args, root, exec) => {
      if (isSubagentAgent(exec?.agent)) {
        return { ok: false, action: String(args?.action ?? ''), message: '小元只允许主会话调用，子智能体不要调用。' }
      }
      const action = args?.action === 'emote' ? 'emote' : (args?.action === 'outfit' ? 'outfit' : (args?.action === 'say' ? 'say' : ''))
      if (action === '') return { ok: false, action: 'say', message: 'action 必须是 say、emote 或 outfit。' }
      const rawDuration = Number(args?.duration)
      const fallbackDuration = action === 'outfit' ? 8000 : (action === 'emote' ? 3200 : 3600)
      const duration = Number.isFinite(rawDuration) ? Math.max(1500, Math.min(15000, Math.round(rawDuration))) : fallbackDuration
      const payload = { type: 'xiaoyuan', workspace: root, action, duration }
      if (action === 'say') {
        const line = Array.from(String(args?.line ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 40).join('')
        if (line === '') return { ok: false, action, message: 'say 需要非空的 line（≤40 字纯文本）。' }
        if (!safeBubble(line)) return { ok: false, action, message: '小元只用于互动，不代报任务结果或授权。' }
        payload.line = line
      } else if (action === 'emote') {
        const expression = XIAOYUAN_EXPRESSIONS.includes(args?.expression) ? args.expression : ''
        if (expression === '') return { ok: false, action, message: 'emote 需要有效的 expression。' }
        payload.expression = expression
      } else {
        const outfit = XIAOYUAN_OUTFITS.includes(args?.outfit) ? args.outfit : ''
        if (outfit === '') return { ok: false, action, message: 'outfit 需要有效的 outfit（santa / starlight / angel）。' }
        payload.outfit = outfit
      }
      emitMemoryEvent(payload)
      return { ok: true, action, message: action === 'say' ? '小元已收到气泡请求（用户关闭「允许 AI 调用小元」时不会显示）。' : (action === 'outfit' ? '小元已收到装扮请求（需用户开启「允许 AI 换装」才会显示）。' : '小元已收到表情请求（用户关闭「允许 AI 调用小元」时不会显示）。') }
    }),
  }, 'dsh-meta-memory: xiaoyuan tool')

  register({
    name: 'meta_memory_settings',
    description: '全局设置需“允许一次”，拒绝则不会读取或修改。',
    get parameters() { return obj({
      action: { type: 'string', enum: ['get', 'update'], description: '默认 get，update 至少传一项' },
      ...(config.autoHabits ? { includeHabits: { type: 'boolean', description: '仅明确要求查看全局习惯时随 get 传入' } } : {}),
      inject: { type: 'boolean', description: '接手提示与按问题召回' },
      tools: { type: 'boolean', description: '记忆工具' },
      maxInjectChars: { type: 'integer', description: '接手内容预算 200–4000 字，不含说明' },
      autoHabits: { type: 'boolean', description: '全局习惯' },
      autoEvolve: { type: 'boolean', description: '写入整理提示' },
      memoryLimitChars: { type: 'integer', description: '整理阈值 0–100000 字，0 关闭' },
      subagentMode: { type: 'string', enum: ['readonly', 'off', 'inherit'], description: '子智能体权限' },
      ragEnabled: { type: 'boolean', description: '检索增强总开关（语义召回 + 重排）' },
    }) },
    output: {
      schema: obj({
        ok: { type: 'boolean' },
        message: { type: 'string' },
        action: { type: 'string' },
        code: { type: 'string' },
        applied: obj({
          inject: { type: 'boolean' },
          tools: { type: 'boolean' },
          maxInjectChars: { type: 'integer' },
          autoHabits: { type: 'boolean' },
          autoEvolve: { type: 'boolean' },
          memoryLimitChars: { type: 'integer' },
          subagentMode: { type: 'string' },
          ragEnabled: { type: 'boolean' },
        }),
        editable: { type: 'array', items: { type: 'string' } },
        settings: obj({
          enabled: { type: 'boolean' },
          inject: { type: 'boolean' },
          tools: { type: 'boolean' },
          maxInjectChars: { type: 'integer' },
          autoHabits: { type: 'boolean' },
          autoEvolve: { type: 'boolean' },
          memoryLimitChars: { type: 'integer' },
          subagentMode: { type: 'string' },
          ragEnabled: { type: 'boolean' },
          embeddingMode: { type: 'string' },
          rerankMode: { type: 'string' },
          httpApi: { type: 'boolean' },
        }),
        habits: obj({
          enabled: { type: 'boolean' },
          exists: { type: 'boolean' },
          chars: { type: 'integer' },
          limit: { type: 'integer' },
          revision: { type: 'string' },
          content: { type: 'string' },
        }),
      }, ['ok', 'message', 'action']),
      render: (_args, value) => text(
        value?.ok === false && typeof value?.code === 'string' && value.code !== ''
          ? `${value?.message ?? ''}（${value.code}）`
          : value?.message,
      ),
    },
    execute: wrap('meta_memory_settings', { action: 'get' }, async (args, _root, exec) => {
      const action = typeof args?.action === 'string' ? args.action : 'get'
      const parsed = parseSettingsArgs(args)
      if (parsed.error !== undefined) return { ok: false, action, code: 'INVALID_ARGUMENT', message: parsed.error }

      if (parsed.includeHabits && !config.autoHabits) return { ok: false, action, message: '全局习惯未开启。' }
      const agent = exec?.agent
      if (asking.has(agent)) return { ok: false, action, code: 'CONSENT_PENDING', message: '已有设置请求等待确认。' }
      const guard = policy.writeGuard(agent, 'meta_memory_settings', args)
      if (agent) asking.add(agent)
      let consent
      try { consent = await requestSettingsConsent(ctx, exec, args, config) }
      finally { if (agent) asking.delete(agent) }
      if (!consent.allowed) return { ok: false, action: parsed.action, code: consent.code, message: consent.message }

      if (exec.signal?.aborted || !config.enabled || !config.tools || !guard.permitted()) {
        return { ok: false, action, message: '授权状态已变化，本次未执行。' }
      }
      if (parsed.action === 'get') {
        const settings = settingsView(config)
        const habits = parsed.includeHabits && config.autoHabits ? habitsView(config) : null
        return {
          ok: true,
          action: 'get',
          settings,
          editable: [...EDITABLE_KEYS],
          ...(habits ? { habits } : {}),
          message: settingsReadMessage(settings, habits),
        }
      }
      const before = settingsView(config)
      const saved = await updateSettings(ctx, parsed.patch)
      if (!saved.ok) return { ok: false, action: 'update', code: saved.code, message: saved.message }
      const after = { ...before, ...parsed.patch }
      return {
        ok: true,
        action: 'update',
        applied: parsed.patch,
        settings: after,
        editable: [...EDITABLE_KEYS],
        message: settingsUpdateMessage(parsed.patch, before),
      }
    }, { needsWorkspace: false }),
  }, 'dsh-meta-memory: settings tool')

  disposers.push(trackInputs(config, definitions, scoped))
  if (scoped) {
    disposers.push(...policy.attach())
    try { disposers.push(...registerWritingHints(ctx, config, policy)) }
    catch { log.warn('当前宿主不支持按请求提供记忆写入偏好。') }
  }
  return disposers
}
