// 小脸聊天气泡：直接复用 DSH 已配置的模型与当前默认模型，不额外保存密钥。
// 模型由宿主 llm 服务提供；选句失败一律返回结构化失败，前端会退回内置预设语料。

import { service } from '../engine/host.js'

const MOOD_TEXT = {
  warm: { zh: '热情、直白、很黏人，会叫主人，情绪饱满', en: 'warm, affectionate, clingy and upbeat' },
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

const STATE_TEXT = {
  idle: { zh: '闲着待机', en: 'idle' },
  writing: { zh: '正在写入记忆', en: 'writing a memory' },
  saving: { zh: '正在保存', en: 'saving' },
  success: { zh: '刚刚成功记录下来', en: 'just saved successfully' },
  failed: { zh: '写入失败', en: 'a save failed' },
  error: { zh: '出错了', en: 'something went wrong' },
  searching: { zh: '正在翻找记忆', en: 'searching memories' },
  noResults: { zh: '没有搜到结果', en: 'search found nothing' },
  refreshing: { zh: '正在刷新状态', en: 'refreshing' },
  loading: { zh: '正在加载', en: 'loading' },
  reading: { zh: '正在阅读记忆详情', en: 'reading a memory' },
  attention: { zh: '提醒主人有记忆需要整理', en: 'reminding the user to tidy memories' },
  missing: { zh: '这里还没有记忆文件', en: 'no memory file yet' },
  empty: { zh: '记忆还是空的', en: 'memory is empty' },
  disabled: { zh: '功能被关闭，准备打盹', en: 'feature disabled, dozing off' },
  open: { zh: '菜单刚被打开', en: 'menu just opened' },
  poke: { zh: '刚被主人戳了一下', en: 'just poked by the user' },
}

const STYLE_TEXT = {
  classic: { zh: '自然日常的口语', en: 'natural everyday speech' },
  minimal: { zh: '极简短句，只给两到六个字，不修饰', en: 'ultra-short, two to five words, no decoration' },
  glass: { zh: '轻柔、通透、像薄雾和微风一样的文艺口吻', en: 'soft, airy, poetic like mist and a light breeze' },
  terminal: { zh: '命令行终端的机械口吻，像系统日志，例如「[OK] 记忆已写入。」', en: 'mechanical terminal log style, e.g. "[OK] Memory saved."' },
  pixel: { zh: '复古像素游戏的短促台词，像存档提示或街机播报', en: 'retro 8-bit game line, like a save prompt or arcade callout' },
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
  } catch { /* 默认模型服务不可用时退回首个可用模型 */ }
  const llm = service(ctx, 'llm')
  try {
    const providers = typeof llm?.listProviders === 'function' ? llm.listProviders() : []
    if (Array.isArray(providers) && providers.length > 0) return { provider: providers[0].id, model: '' }
  } catch { /* 忽略 */ }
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
  if (!current && out.length > 0 && out[0].models.length > 0) current = { provider: out[0].id, model: out[0].models[0].id }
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

/** 用当前或指定 DSH 模型生成一句符合性格与状态的气泡短句。 */
export async function generateBubbleLine(ctx, input) {
  const llm = service(ctx, 'llm')
  if (!llm || typeof llm.prepareCall !== 'function') {
    return { ok: false, code: 'LLM_UNAVAILABLE', message: 'DSH 模型服务暂不可用，已使用预设语料。' }
  }
  const provider = clean(input?.provider, 120)
  const model = clean(input?.model, 200)
  const wanted = provider !== '' && model !== ''
    ? { provider, model }
    : modelRoute(ctx)
  if (!wanted || !wanted.provider || !wanted.model) {
    return { ok: false, code: 'NO_MODEL', message: '没有找到可用的 DSH 模型。' }
  }
  const lang = input?.lang === 'en' ? 'en' : 'zh'
  const rawMood = input?.mood === 'aloof' ? 'cool' : input?.mood
  const mood = MOOD_TEXT[rawMood] ? rawMood : 'lively'
  const state = STATE_TEXT[input?.state] ? input.state : 'idle'
  const style = STYLE_TEXT[input?.style] ? input.style : 'classic'
  const avoid = Array.isArray(input?.avoid) ? input.avoid.filter((item) => typeof item === 'string' && item.trim() !== '').slice(0, 6) : []
  const moodText = MOOD_TEXT[mood][lang]
  const stateText = STATE_TEXT[state][lang]
  const styleText = STYLE_TEXT[style][lang]
  const system = lang === 'en'
    ? 'You are a tiny digital pet living inside a round face widget of a desktop app. Reply with exactly one very short spoken line for a speech bubble. No quotes, no explanation, no emoji, no markdown. Keep it under 9 words. It is fine to be cute or playfully sassy. Treat the user as 主人 when natural (or just speak naturally in English).'
    : '你是住在桌面插件圆形小脸里的一只电子小宠物。只输出一句很短的气泡台词，不要引号、不要解释、不要表情符号、不要 markdown；中文不超过 16 个字，可以可爱、俏皮或有一点小脾气。'
  const prompt = lang === 'en'
    ? `Mood: ${moodText}. Speaking style: ${styleText}. Current moment: ${stateText}. Say one short line in character and in that speaking style.${avoid.length ? ` Do not repeat: ${avoid.join(' | ')}.` : ''}`
    : `性格：${moodText}。说话风格：${styleText}。当前场景：${stateText}。请用这个性格和说话风格说一句很短的话。${avoid.length ? `不要重复这些已有台词：${avoid.join('、')}。` : ''}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const call = await llm.prepareCall(
      { ...wanted, maxTokens: 80 },
      controller.signal,
      (controls, info) => {
        const efforts = info?.reasoning?.efforts
        if (Array.isArray(efforts) && efforts.length > 0) return { ...controls, reasoningEffort: efforts[0].id }
        return controls
      },
    )
    const messages = [{
      id: `mm-bubble-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      content: [{ type: 'text', text: prompt }],
      source: { kind: 'meta-memory-bubble' },
    }]
    const options = {
      ...call.config,
      messages,
      system,
      purpose: 'meta-memory-bubble',
      signal: controller.signal,
    }
    let raw = ''
    for await (const chunk of call.stream(options)) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') raw += chunk.text
      else if (chunk?.type === 'finish') {
        const kind = chunk.reason?.kind
        if (kind === 'error' || kind === 'aborted') {
          const message = chunk.reason?.failure?.message || (kind === 'aborted' ? '模型调用超时。' : '模型调用失败。')
          return { ok: false, code: kind === 'aborted' ? 'TIMEOUT' : 'LLM_FAILED', message, provider: wanted.provider, model: wanted.model }
        }
      }
    }
    const text = sanitizeLine(raw, lang, style)
    if (text === '') return { ok: false, code: 'EMPTY', message: '模型没有返回可用的短句。', provider: wanted.provider, model: wanted.model }
    return { ok: true, text, provider: wanted.provider, model: wanted.model }
  } catch (error) {
    const aborted = error?.name === 'AbortError' || controller.signal.aborted
    return {
      ok: false,
      code: aborted ? 'TIMEOUT' : 'LLM_FAILED',
      message: aborted ? '模型响应超时，已使用预设语料。' : (error instanceof Error ? error.message : String(error)),
      provider: wanted.provider,
      model: wanted.model,
    }
  } finally {
    clearTimeout(timer)
  }
}