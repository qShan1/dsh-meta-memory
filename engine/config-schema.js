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
    description: '向对话注入项目接手区与元记忆用法提示',
  },
  {
    key: 'maxInjectChars',
    type: 'number',
    default: 600,
    min: 200,
    max: 4000,
    step: 50,
    volatile: true,
    description: '单次注入的字符预算（200–4000）',
  },
  {
    key: 'tools',
    type: 'boolean',
    default: true,
    volatile: true,
    description: '向智能体提供元记忆读写与检索工具',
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
    description: '自动累积跨项目用户习惯：注入习惯记忆，并允许智能体用习惯工具记录用户本人明确表达的稳定偏好',
  },
  {
    key: 'autoEvolve',
    type: 'boolean',
    default: false,
    volatile: true,
    description: '会话中自动更新记忆：写入时提示查重、事实确实重复时就地合并，相似但不同保留并区分适用条件；仅当记忆债务累积并满足新增写入与冷却条件时提示维护（非后台任务）',
  },
  {
    key: 'memoryLimitChars',
    type: 'number',
    default: 0,
    min: 0,
    max: 100000,
    step: 1000,
    volatile: true,
    description: '记忆维护上限（字符）：超过时记为记忆债务，满足触发条件后提示压缩整理；0 表示不限制（默认关闭）',
  },
  {
    key: 'subagentMode',
    type: 'string',
    default: 'readonly',
    volatile: true,
    description: '子智能体记忆策略：readonly 只读（默认）/ off 关闭 / inherit 继承主会话',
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
  return value === undefined ? spec.default : value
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