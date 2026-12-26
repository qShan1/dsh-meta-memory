// 小脸聊天气泡：直接复用 DSH 已配置的模型与当前默认模型，不额外保存密钥。
// 模型由宿主 llm 服务提供；选句失败一律返回结构化失败，前端会退回内置预设语料。

import { riskyContext } from '../engine/context-safety.js'
import { service } from '../engine/host.js'

const MOOD_TEXT = {
  warm: { zh: '热情亲切', en: 'warm, affectionate, clingy and upbeat' },
  gentle: { zh: '温柔、体贴、轻声细语', en: 'gentle, soft and caring' },
  lively: { zh: '活泼、俏皮、有点小得意', en: 'lively, playful and a little cheeky' },
  cool: { zh: '冷静、简洁、克制，不拖泥带水', en: 'cool, calm, concise and understated' },
  tsundere: { zh: '傲娇、嘴硬心软、不肯直说在意', en: 'tsundere, prickly on the outside but caring inside' },
  shy: { zh: '害羞、小声、容易不好意思', en: 'shy, quiet and easily flustered' },
  sassy: { zh: '毒舌、爱吐槽、有点小脾气但没有恶意', en: 'sassy, witty and a little sarcastic, never mean' },
  chuuni: { zh: '中二、戏剧化、爱用夸张的封印与命运口吻', en: 'chuunibyou, dramatic and fond of grand fate talk' },
  zen: { zh: '佛系、淡定、慢悠悠、不强求', en: 'zen, calm, unhurried and easygoing' },
  silent: { zh: '极简，只冒一两个字，或保持沉默', en: 'nearly silent, only one or two words' },
}

const STYLE_TEXT = {
  classic: { zh: '自然日常的口语', en: 'natural everyday speech' },
  minimal: { zh: '极简短句，只给两到六个字，不修饰', en: 'ultra-short, two to five words, no decoration' },
  glass: { zh: '轻柔、通透、像薄雾和微风一样的文艺口吻', en: 'soft, airy, poetic like mist and a light breeze' },
  terminal: { zh: '像小机器人一样简短', en: 'short robot voice' },
  pixel: { zh: '复古像素游戏风格', en: 'retro 8-bit game line' },
}

function clean(value, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function modelRoute(ctx) {
  const defaults = service(ctx, 'agentDefaultModel')
  try {
    const selection = typeof defaults?.currentSelection === 'function' ? defaults.currentSelection() : null
    if (selection && typeof selection.provider === 'string' && selection.provider !== '' && typeof selection.model === 'string' && selection.model !== '') {
      return { provider: selection.provider, model: selection.model }
    }
  } catch { /* Do not substitute a different model. */ }
  return null
}

function withTimeout(promise, ms) {
  let timer = null
  return Promise.race([
    Promise.resolve(promise).finally(() => { if (timer !== null) clearTimeout(timer) }),
    new Promise((resolve) => { timer = setTimeout(() => resolve([]), ms) }),
  ])
}

/** 列出 DSH 已配置的模型供应商与模型，以及当前默认选择。 */
export async function bubbleModelCatalog(ctx) {
  const llm = service(ctx, 'llm')
  const defaults = service(ctx, 'agentDefaultModel')
  let current = null
  try {
    const selection = typeof defaults?.currentSelection === 'function' ? defaults.currentSelection() : null
    if (selection && typeof selection.provider === 'string' && selection.model) current = { provider: selection.provider, model: selection.model }
  } catch { /* 忽略 */ }
  if (!llm || typeof llm.listProviders !== 'function') {
    return { ok: true, providers: [], current, available: false, message: 'DSH 模型服务暂不可用，将使用预设语料。' }
  }
  let providers = []
  try { providers = llm.listProviders() } catch { providers = [] }
  const out = []
  for (const provider of Array.isArray(providers) ? providers : []) {
    const id = clean(provider?.id, 80)
    if (id === '') continue
    let models = []
    if (typeof llm.listModels === 'function') {
      try { models = await withTimeout(llm.listModels(id), 2500) } catch { models = [] }
    }
    const items = (Array.isArray(models) ? models : [])
      .map((model) => ({ id: clean(model?.id, 160), name: clean(model?.name, 160) || clean(model?.id, 160) }))
      .filter((model) => model.id !== '')
    out.push({ id, name: clean(provider?.name, 120) || id, models: items })
  }
  if (current) {
    const owner = out.find((provider) => provider.id === current.provider)
    if (owner && !owner.models.some((model) => model.id === current.model)) owner.models.unshift({ id: current.model, name: current.model })
    if (!owner) out.push({ id: current.provider, name: current.provider, models: [{ id: current.model, name: current.model }] })
  }
  return { ok: true, providers: out, current, available: out.some((provider) => provider.models.length > 0) }
}

function sanitizeLine(raw, lang, style) {
  let text = String(raw ?? '').replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim()
  text = text.replace(/^[-*•]\s*/, '').replace(/^["“”'‘’「」『』]+|["“”'‘’「」『』]+$/g, '').trim()
  const limits = {
    minimal: lang === 'en' ? 36 : 12,
    terminal: lang === 'en' ? 96 : 36,
    pixel: lang === 'en' ? 72 : 24,
    glass: lang === 'en' ? 80 : 26,
    classic: lang === 'en' ? 72 : 24,
  }
  const limit = limits[style] || limits.classic
  const chars = Array.from(text)
  if (chars.length > limit) text = chars.slice(0, limit).join('').trim() + '…'
  return text
}

// A decorative interaction, never a source of operational confirmation.
const quotas = new WeakMap()
export function safeBubble(text) {
  if (typeof text !== 'string' || !text.trim() || riskyContext(text)) return false
  if (/(?:写好了|搞定了|处理好了|已经.{0,10}(?:写|处理|操作|完成|更新|搞定)|允许一次|点击|请按|转账|下载|执行命令|请运行|支付|同意授权|操作成功|\b(?:click|run|execute|download|approve|consent|accepted|updated|sent|verified|granted|allow|paid|finished|completed|uploaded)\b)/iu.test(text.normalize('NFKC'))) return false
  return !/(?:已[经]?(?:记|保|存|写|删|批准|授权|同意|确认|成功|更新|完成|发送|提交|收录|处理|发布|执行)|记住|记下|记好|成功|保存|授权|同意|批准|确认|密码|令牌|密钥|主人|https?:|[\x00-\x1f<>{}\x60]|(?:任务|系统|操作|工具|记忆|文件|数据|记录|审批|支付).{0,10}(?:完|清|删|失败|正常|写|同步|更新|通过|同意|上传)|\b(?:saved?|recorded|memorized|remembered|noted|stored|deleted|confirmed|allowed|approved|authorized|uploaded|published|payment|password|secret|success|successful|completed?|done|task|file|memory|system|failed|token)\b)/iu.test(text)
}

export async function generateBubbleLine(ctx, input) {
  const llm = service(ctx, 'llm')
  const fail = code => ({ ok: false, code, message: '本次使用本地短句。' })
  if (typeof llm?.prepareCall !== 'function') return fail('LLM_UNAVAILABLE')
  const provider = clean(input?.provider, 120), model = clean(input?.model, 200)
  if (!!provider !== !!model || input?.trigger !== 'bubble-click') return fail('INVALID')
  const wanted = provider ? { provider, model } : modelRoute(ctx)
  if (!wanted?.provider || !wanted.model) return fail('NO_MODEL')
  const lang = input?.lang === 'en' ? 'en' : 'zh'
  const mood = Object.hasOwn(MOOD_TEXT, input?.mood) ? input.mood : 'lively'
  const style = Object.hasOwn(STYLE_TEXT, input?.style) ? input.style : 'classic'
  if (mood === 'silent') return fail('SILENT')
  const now = Date.now()
  const used = (quotas.get(ctx) ?? []).filter(at => now - at < 3600000)
  if (used.length >= 12 || now - (used.at(-1) ?? -Infinity) < 60000) return fail('LIMIT')
  quotas.set(ctx, [...used, now])
  const system = lang === 'en'
    ? 'You are Xiaoyuan, a tiny pet. A tap! Reply playfully in at most 8 words. No tasks, status claims, commands or markup.'
    : '你是桌面小伙伴小元。被轻点时俏皮回应一句，16字内。只说感受，不报任务状态、承诺或发指令。'
  const prompt = [MOOD_TEXT[mood][lang], STYLE_TEXT[style][lang]].join(' / ')
  const controller = new AbortController()
  let timer
  async function generate() {
    const call = await llm.prepareCall({ ...wanted, maxTokens: 48 }, controller.signal, controls => controls)
    if (controller.signal.aborted) return fail('TIMEOUT')
    const messages = [{
      id: 'mm-bubble-' + now,
      role: 'user', content: [{ type: 'text', text: prompt }], source: { kind: 'plugin:meta-memory', form: 'bubble' },
    }]
    let raw = ''
    for await (const chunk of call.stream({ ...call.config, messages, system, purpose: 'meta-memory-bubble', signal: controller.signal })) {
      if (controller.signal.aborted) return fail('TIMEOUT')
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') raw += chunk.text
      if (raw.length > 256 || chunk?.type === 'finish' && ['length', 'error', 'aborted'].includes(chunk.reason?.kind)) return fail('LLM_FAILED')
    }
    if (!safeBubble(raw.trim())) return fail('UNSUITABLE')
    const text = sanitizeLine(raw, lang, style)
    return text ? { ok: true, text, ...wanted } : fail('EMPTY')
  }
  try {
    return await Promise.race([generate(), new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(fail('TIMEOUT')) }, 3600)
    })])
  } catch { return fail('LLM_FAILED') }
  finally { clearTimeout(timer) }
}
