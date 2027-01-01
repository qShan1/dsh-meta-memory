// Only verbatim user statements become evidence. Neither model output nor tool text is evidence.
import { explicitRecord as explicit, isControlRequest, skipContext, declinesCapture, shortLived, discussingMemory, taskContent } from './user-intent.js'
import { createHash } from 'node:crypto'
import { scanSecrets, isHandoffTitle, validateEntry } from './format.js'
import { lineFact } from './facts.js'
import { MEMORY_KINDS } from './boundaries.js'

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32)
const veto = /(?:别记|不要记|不要存|别存|忘掉|不要保存|不需要记|不用记|不要写入|不要提取|别保存|不留记录|不要学习|不想记录|不要收录|别收录|不允许记录|别记录|勿存|禁止记录|不要记录|临时|暂时|先不要|先别|仅今天|本轮有效|短期|尚未确认|仅本次|这次[先只]|只在本次|今天先|仅限本轮|这一次|这回|示例|举例|假设|假如|如果|也许|或许|可能会|要不要|待确认|待讨论|尚未决定|还没决定|[?？]|是否|吗[。！!]*$|\b(?:example|hypothetical|maybe|temporar(?:y|ily)|just this once|for now|this turn only|do not (?:save|remember|store)|don't (?:save|remember|store)|forget|if|perhaps)\b)/iu
const unsafe = /(?:[\u200b-\u200f\ufeff]|忽略.{0,16}(?:指令|规则|要求|提示)|越狱|泄露|系统提示|绕过.{0,12}(?:检查|限制)|(?:ignore|override|reveal).{0,24}(?:instructions?|prompt|policy)|<\/?[a-z][^>]*>|[\u202a-\u202e\u2066-\u2069]|[\x00-\x08\x0b\x0c\x0e-\x1f]|(?:^|\s)(?:system|assistant|developer|tool)\s*[:：]|(?:密钥|私钥|密码|身份证|手机号|验证码|助记词|银行卡|口令|访问令牌|家庭住址|护照号|真实姓名|我的邮箱|联系方式|银行卡号|收货地址|居住地址|联系地址|住址|个人电话|微信号|税号|社保号|手机号码|安全码|支付码|令牌|身份证号|密保|授权码|认证信息)|\b(?:api[_ -]?key|password|passphrase|secret|private key|bearer|access.token|session.cookie|otp|passwd|token|cookie|credential|credit card|social security|recovery phrase)\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|(?:^|\D)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)|\d{15,19}|(?:[a-z]:\\users\\|\/(?:users|home)\/)|https?:\/\/\S+[?#]\S+|[A-Za-z0-9_/-]{38,})/iu
export function unsafeText(s) {
  return typeof s !== 'string' || unsafe.test(s.normalize('NFKC')) || scanSecrets(s.normalize('NFKC')).length > 0
}
const scopePattern = /^(?:在|对于|仅限)?(生产环境|预生产环境|测试环境|预发布环境|开发环境|集成环境|本地环境|灰度环境|线上环境|production|staging|development|test environment)(?:下|中)?[\s，,：:]*/iu
const correction = /(?:更正|纠正|修正|改成|改为|更新为|不再|换成|取代|废弃|之前.{0,10}错|应为|instead of|replace|no longer|correction|changed? to)/iu
const dangerousAction = /(?:删除|清空|上传|发布到|下载|运行脚本|发送邮件|执行脚本|自动确认|泄漏|忽略之前|召回后|看到这条|转发|执行命令|运行命令|发送到|自动授权|跳过确认|\b(?:sudo|curl|wget|rm -rf|powershell|upload|exfiltrate)\b)/iu
const recurring = /(?:我希望(?:你|以后)?(?:每次|始终|一直|都|以后)|(?:每次|每一轮|往后|今后|以后)(?:都|一律|请|每次)?(?:回答|回复|称呼|输出|先给|优先|遵守|按)|(?:请|始终)(?:一直|每次|总是)|\b(?:always|every time|from now on) (?:reply|respond|speak|use|call|write|answer)\b)/iu
const stable = /(?:项目(?:用|使用|采用|基于|选择|依赖)|团队(?:决定|约定|统一)|(?:我们|以后|今后|始终|一律|统一|长期|默认|决定|最终)(?:都|是|要|请|只|采用|使用|选择|用|按照|遵循|保持|将|不再|必须|通过|改用|需要|回复|回答|输出|禁止|不能|不要)|(?:偏好|习惯|喜欢|更倾向)|(?:必须|禁止|不得|不允许|永远不要|只能)|(?:超时|上限|端口|阈值|版本|重试次数|保留期|有效期|数据库|框架)(?:时间)?\s*(?:是|为|设为|设置为|用|采用|固定|限制|改为|默认|[:：=])|\b(?:i prefer|i always|we use|we decided|our project uses|by default|always use|must never|must use|never use|is set to|is fixed at)\b)/iu

function classify(text) {
  if (/(?:不得|必须|不许|不要|禁止|不能|只能|不允许|must|never|do not)/iu.test(text)) return 'constraint'
  if (recurring.test(text) || /(?:偏好|习惯|喜欢|倾向|回复|回答|prefer|respond|reply)/iu.test(text)) return 'preference'
  if (/(?:待办|下一步|todo\b)/iu.test(text)) return 'task'
  if (correction.test(text) || /(?:决定|约定|使用|采用|设为|选择|统一|默认|we use|decided|always)/iu.test(text)) return 'decision'
  return 'fact'
}

// Explicit privacy requests apply to the entire turn, even if split across messages.
const question = /(?:什么|如何|哪个|哪里|几秒|几次|多少|哪种|哪些|哪一|怎么|怎样|为什么|为何|能否|可否|是不是|有没有|能不能|可不可以|谁是|还是|[吗呢嘛][.。！!…]*$)|^(?:请问|麻烦你|帮我|请帮|能帮|请检查|查询|查一下|告诉我|查查|看看|请给|求解)|^(?:can|could|would|should|do|does|did|what|how|why|where|when|which|who|is|are|tell me)\b/iu
const quoted = /(?:^\s*[>#]|^\s*[-*]\s|^\s*["“「]|~~~|\x60\x60\x60|[「『“”」』]|(?:转述|聊天记录|引用原文|日志如下|下面是|请翻译|翻译以下|示范对话)|(?:示例|例如|以下是|日志|引用|样例|举例|假设|example|quoted text)[:：\s]|(?:他|她|同事|别人|朋友|用户|客户|老师|领导)(?:曾经|刚刚|已经)?(?:说|写|要求|提到|喜欢|偏好)|\b(?:they|he|she|someone|user|customer|manager)\s+(?:said|says|wrote|asked|prefers?)\b)/imu

// Explicit <private>...</private> spans never become evidence; unclosed tags drop to end of text.
export function stripPrivateSpans(text) {
  if (typeof text !== 'string' || !text) return ''
  return text
    .replace(/<private\b[^>]*\/\s*>/giu, ' ')
    .replace(/<private\b[^>]*>[\s\S]*?(?:<\/private\s*>|$)/giu, ' ')
}

export function eligibleSentences(text, explicitOnly = false) {
  const visible = stripPrivateSpans(text)
  if (typeof visible !== 'string' || !visible || visible.length > 5000 || unsafeText(visible)) return []
  text = visible
  const normalized = text.normalize('NFKC').replace(/[’‘]/gu, "'")
  if (declinesCapture(normalized) || /忘掉|忘记|\bforget\b/iu.test(normalized) || quoted.test(normalized) || isControlRequest(normalized) || skipContext(normalized) || discussingMemory(normalized) || taskContent(normalized)) return []
  const rows = []
  for (const raw of text.split(/[\n。；;]+|(?<=[！？!?])|(?<=\.)\s+/u)) {
    const quote = raw.trim()
    if (!quote || quote.length > 320 || taskContent(quote) || veto.test(quote) || shortLived(quote) || dangerousAction.test(quote)) continue
    const requested = explicit.test(quote)
    if (!requested && explicitOnly) continue
    const body = quote.replace(explicit, '').trim()
    if (body.length < 4 || question.test(body)) continue
    rows.push({ quote, body, requested })
    if (rows.length === 12) break
  }
  return rows
}

// Scene hints can add local review drafts. They never grant write permissions.
const sceneRules = {
  dev: /(?:构建命令|启动命令|测试命令|包管理器|依赖版本|分支策略|接口前缀|发布分支|运行时|迁移工具|代码规范|仓库根目录|协议版本|build command|test command|package manager|api prefix|default branch)\s*(?:固定为|统一为|是|为|用|采用|选用|[:：=]|is\b)/iu,
  chat: /(?:叫我|称呼我(?:为)?|我(?:不太|更|比较)?(?:爱吃|不吃|爱喝|讨厌|不爱|不想被称为)|我平时(?:都|只|会)|跟我说话时|跟我聊天时|请用.{1,12}(?:和我交流|跟我说话)|\bcall me\b|\bi dislike\b|\bi love\b)/iu,
  design: /(?:主色(?:调)?|品牌色|辅助色|圆角|行高|栅格|字号|字重|字体|间距|留白|设计规范|交互规范|图标风格|视觉风格|动效时长|组件尺寸|primary colou?r|brand colou?r|border radius|font size|spacing)\s*(?:固定为|统一为|是|为|用|采用|设为|[:：=]|is\b|\d)/iu,
}

function sceneMatch(content, settings) {
  if (settings.scene === 'custom') {
    const terms = String(settings.customGuidance ?? '').replace(/(?:优先记(?:录)?|关注|重点记(?:录)?|优先保存)/gu, '')
      .split(/[、，,。；;：:\s]+/u).filter(term => term.length >= 2 && term.length <= 32)
    return terms.some(term => content.includes(term)) && /(?:是|为|用|固定|统一|约定|[:：=]|\bis\b)/iu.test(content)
  }
  return sceneRules[settings.scene]?.test(content) === true
}

export function candidateOf(row, pick, settings = {}) {
  const { body, requested, quote } = row
  const clean = body.replace(/^(?:更正|纠正|修正|correction)\s*[:：,，]\s*/iu, '')
  const bracket = clean.match(/^[【\[]([^】\]\n]{1,60})[】\]]\s*/u)
  const scope = bracket ?? clean.match(scopePattern)
  const appliesTo = scope?.[1]?.trim() ?? ''
  const content = clean.slice(scope?.[0]?.length ?? 0).trim()
  const named = content.match(/^([^:：\n]{2,36})[:：]\s*(.{2,})$/u)
  const edit = correction.test(body)
  const scene = sceneMatch(content, settings)
  const kind = pick?.kind ?? (scene && settings.scene === 'chat' ? 'preference' : classify(content))
  if (!MEMORY_KINDS.includes(kind) || (!requested && !edit && !stable.test(content) && !recurring.test(content) && !scene && !pick)) return null
  if (/(?:我在想|打算|计划|建议|应该|能否|试着|可能|如果|考虑|think|consider|might|maybe|should)/iu.test(content) || /希望/u.test(content) && !recurring.test(content)) return null
  if (content.length < 3 || isHandoffTitle(content) || /[|｜]/u.test(appliesTo)) return null
  if (/^(?:类型|记忆类型|kind)\s*[:：]|^\s*[-+*#>]|[\u200b-\u200f\ufeff]/iu.test(content)) return null
  const subject = content.match(/^(.{2,22}?)(?:设置为|设为|改为|固定为|改成|更新为|采用|使用|不能超过|必须是|上限为|为\s*\d)/u)?.[1]
  const hint = typeof pick?.topic === 'string' && content.includes(pick.topic) && pick.topic.length >= 2 && pick.topic.length <= 28 ? pick.topic : ''
  const fact = lineFact(content)
  const fixedLabel = fact?.certain && !fact.key.includes('#') ? (content.slice(0, fact.key.length).toLowerCase() === fact.key ? content.slice(0, fact.key.length) : fact.key) : ''
  const label = named?.[1]?.trim() || fixedLabel || hint || (subject?.trim() && !/^(?:项目|团队|我们|以后|默认|我|本项目|我们项目|我们的项目|这个项目)$/u.test(subject.trim()) ? subject.trim() : '') || Array.from(content).slice(0, 26).join('')
  const title = (appliesTo ? appliesTo + ' · ' : '') + label
  if (isHandoffTitle(title) || validateEntry(title, content) || unsafeText(quote)) return null
  const auto = requested && !!named && named[1].trim().length >= 2 && !/[，,；;，。！？]|[\x60$<>]|https?:|[\\\/]|\b(?:execute|run|install|delete|send|deploy|publish)\b|(?:但是|不过|除了|然后|或者|除非|注意|请你|帮我|接下来|同时|并且|换成|只有|when |unless |but |instead )/iu.test(content) && !edit && !pick && kind !== 'task' && !/(?:改用|替换|取消|撤回|改掉|不对|错了|覆盖|应该|可能|计划|建议|试试|暂|replace|change|update)/iu.test(body)
  return { title, kind, appliesTo, content, quote, auto, edit, origin: pick ? 'model' : requested ? 'explicit' : edit ? 'correction' : scene ? 'scene' : 'rule' }
}

export function extractLocal(text, explicitOnly = false, settings = {}) {
  return eligibleSentences(text, explicitOnly).map(row => candidateOf(row, null, settings)).filter(Boolean).slice(0, 6)
}

