// 插件 Config schema（兼容 DSH 设置服务的 Schemastery JSON 协议，零外部依赖）。
// 只声明本插件真正支持的字段；volatile 字段可在 DSH 设置页或元记忆设置面板里实时修改，无需重载插件。

const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

const FIELD_SPECS = [
  {
    key: 'enabled',
    type: 'boolean',
    default: true,
    volatile: false,
    description: '启用元记忆插件（关闭后整个插件不加载，需在 DSH 插件设置里修改）',
  },
  {
    key: 'inject',
    type: 'boolean',
    default: true,
    volatile: true,
    description: '提供项目接手摘要。关闭也会暂停按问题召回，模型工具单独设置',
  },
  {
    key: 'maxInjectChars',
    type: 'number',
    default: 1000,
    min: 200,
    max: 4000,
    step: 50,
    volatile: true,
    description: '记忆注入的字符预算（仅限制接手区、条目标题与用户习惯等记忆内容；插件说明不计入；200–4000）',
  },
  {
    key: 'tools',
    type: 'boolean',
    default: true,
    volatile: true,
    description: '按项目、会话权限和当前请求提供记忆工具',
  },
  {
    key: 'readOnlyTools', type: 'boolean', default: false, volatile: true,
    description: '模型工具只读，仅提供检索、阅读和目录，后台学习独立控制',
  },
  {
    key: 'settingsTool', type: 'boolean', default: false, volatile: true,
    description: '明确请求时可用全局设置工具，仍需逐次确认',
  },
  {
    key: 'xiaoyuanTool', type: 'boolean', default: false, volatile: true,
    description: '明确请求时允许主会话调用小元气泡与表情',
  },
  {
    key: 'xiaoyuanOutfit', type: 'boolean', default: false, volatile: true,
    description: '允许小元工具临时换装',
  },
  {
    key: 'httpApi',
    type: 'boolean',
    default: true,
    volatile: false,
    description: '注册元记忆面板接口（关闭需重载插件）',
  },
  {
    key: 'autoHabits',
    type: 'boolean',
    default: false,
    volatile: true,
    description: '提供跨项目习惯摘要。写入工具可用时可记录用户明确表达的稳定偏好',
  },
  {
    key: 'autoEvolve',
    type: 'boolean',
    default: false,
    volatile: true,
    description: '写入与整理提示。提醒区分适用条件、合并重复，后台蒸馏单独设置',
  },
  {
    key: 'memoryLimitChars',
    type: 'number',
    default: 0,
    min: 0,
    max: 100000,
    step: 1000,
    volatile: true,
    description: '整理提示阈值，按字符计。超过后可提示整理，0 关闭，不自动删除',
  },
  {
    key: 'subagentMode',
    type: 'string',
    default: 'readonly',
    enum: ['readonly', 'off', 'inherit'],
    volatile: true,
    description: '子智能体记忆策略：readonly 只读（默认）/ off 关闭 / inherit 继承主会话',
  },
  {
    key: 'ragEnabled',
    type: 'boolean',
    default: true,
    volatile: true,
    description: '启用增强检索总开关；关闭后使用纯关键词检索，但保留语义召回与重排配置',
  },
  {
    key: 'embeddingMode',
    type: 'string',
    default: 'local',
    enum: ['local', 'auto', 'ollama', 'openai', 'off'],
    volatile: true,
    description: '语义召回来源：local 本机部署（兼容 Ollama 与 OpenAI 风格本地服务）/ openai（OpenAI 兼容云端接口，如千问）/ off',
  },
  {
    key: 'ollamaUrl',
    type: 'string',
    default: 'http://127.0.0.1:11434',
    maxLength: 500,
    volatile: true,
    description: '本机部署服务地址（embeddingMode 为 local 时使用；兼容 Ollama 与 OpenAI 风格本地服务）',
  },
  {
    key: 'embeddingBaseUrl',
    type: 'string',
    default: '',
    maxLength: 500,
    volatile: true,
    description: 'OpenAI 兼容 embedding 接口地址，例如千问 compatible-mode/v1',
  },
  {
    key: 'embeddingModel',
    type: 'string',
    default: '',
    maxLength: 160,
    volatile: true,
    description: 'embedding 模型名；本机部署留空时自动挑选嵌入模型，openai 时建议填写或点「获取可用模型」选择',
  },
  {
    key: 'embeddingApiKey',
    type: 'string',
    default: '',
    maxLength: 500,
    volatile: true,
    description: 'embedding 接口 API Key；留空时可读环境变量 META_MEMORY_EMBED_KEY 或 DASHSCOPE_API_KEY',
  },
  {
    key: 'rerankMode',
    type: 'string',
    default: 'off',
    enum: ['off', 'openai', 'dashscope'],
    volatile: true,
    description: '重排模式：off 关闭（默认）/ openai（OpenAI 风格 /rerank 接口，可接本地 llama.cpp）/ dashscope（千问 qwen3-rerank）',
  },
  {
    key: 'rerankBaseUrl',
    type: 'string',
    default: '',
    maxLength: 500,
    volatile: true,
    description: '重排接口地址；dashscope 留空时使用官方文本重排地址',
  },
  {
    key: 'rerankModel',
    type: 'string',
    default: '',
    maxLength: 160,
    volatile: true,
    description: '重排模型名，例如 qwen3-rerank 或本地 Qwen3-Reranker-0.6B',
  },
  {
    key: 'rerankApiKey',
    type: 'string',
    default: '',
    maxLength: 500,
    volatile: true,
    description: '重排接口 API Key；留空时可读环境变量 META_MEMORY_RERANK_KEY 或 DASHSCOPE_API_KEY',
  },
  {
    key: 'rerankTopN',
    type: 'number',
    default: 10,
    min: 3,
    max: 20,
    step: 1,
    volatile: true,
    description: '送入重排的候选条目数（3–20）',
  },
]

function snapshot(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot))
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item)])))
}

function volatileRef(initial) {
  let current = snapshot(initial)
  return Object.freeze({
    get: () => current,
    [VOLATILE_WRITE]: (value) => { current = snapshot(value) },
  })
}

function normalized(spec, value) {
  if (spec.type === 'boolean') return typeof value === 'boolean' ? value : spec.default
  if (spec.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return spec.default
    return Math.max(spec.min, Math.min(spec.max, Math.round(value)))
  }
  if (typeof value !== 'string') return spec.default
  let text = value.trim()
  if (Array.isArray(spec.enum)) {
    if (!spec.enum.includes(text)) return spec.default
    // 旧版 auto / ollama 统一归入 local，与 engine/config.js 保持一致。
    if (spec.key === 'embeddingMode' && (text === 'auto' || text === 'ollama')) text = 'local'
  }
  return text.slice(0, spec.maxLength ?? 300)
}

function fieldMeta(spec) {
  const meta = { default: spec.default, description: spec.description }
  if (spec.volatile) meta.volatile = true
  if (spec.type === 'number') {
    meta.min = spec.min
    meta.max = spec.max
    if (spec.step !== undefined) meta.step = spec.step
  }
  return meta
}

const dict = {}
const refs = {}
let uid = 1
for (const spec of FIELD_SPECS) {
  const id = String(uid)
  uid += 1
  dict[spec.key] = Number(id)
  refs[id] = { type: spec.type, meta: fieldMeta(spec) }
}
const rootId = uid
refs[String(rootId)] = { type: 'object', meta: { default: {} }, dict }

/** 供 DSH 设置服务生成表单的 Schemastery 兼容 schema。 */
export const Config = {
  type: 'object',
  meta: { default: {} },
  dict: Object.fromEntries(FIELD_SPECS.map((spec) => [spec.key, {
    type: spec.type,
    meta: fieldMeta(spec),
    toJSON() {
      return { uid: 0, refs: { 0: { type: spec.type, meta: fieldMeta(spec) } } }
    },
  }])),
  toJSON() {
    return { uid: rootId, refs: JSON.parse(JSON.stringify(refs)) }
  },
  '~standard': {
    version: 1,
    vendor: 'schemastery',
    validate(input) {
      const source = input !== null && typeof input === 'object' ? input : {}
      const value = {}
      for (const spec of FIELD_SPECS) {
        const next = normalized(spec, source[spec.key])
        value[spec.key] = spec.volatile ? volatileRef(next) : next
      }
      return { value }
    },
  },
}

export const CONFIG_FIELDS = FIELD_SPECS.map((spec) => spec.key)