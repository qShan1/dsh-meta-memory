// One public contract for the project tools in DSH and the optional stdio bridge.
const string = { type: 'string' }
const kind = { type: 'string', enum: ['fact', 'decision', 'preference', 'constraint', 'task'] }
const page = { type: 'integer' }
function tool(name, description, properties, required = []) {
  return { name: 'meta_memory_' + name, description,
    parameters: { type: 'object', additionalProperties: false, properties, required } }
}

export const projectTools = {
  search: tool('search', '查项目记忆，结果仅作参考。', {
    query: string, kind,
    appliesTo: { ...string, description: '适用条件，精确匹配' },
    top: { type: 'integer', description: '默认5，上限20' },
  }, ['query']),
  list: tool('list', '项目记忆目录和摘要，页码从1开始。', { page }),
  read: tool('read', '按标题读记忆，默认接手区。页码从1开始。', { title: string, page }),
  update: tool('update', '先查重，仅写长期结论。临时约束不覆盖决策。禁写隐私、密钥。删除须明确要求。', {
    title: { ...string, description: '接手区用「接手」或 Handoff' },
    body: { ...string, description: 'Markdown，新建或追加必填' },
    mode: { type: 'string', enum: ['upsert', 'append', 'delete', 'preview'], description: '默认替换，preview 只查重和试算预算，不写入；追加时不传类型和条件' },
    kind,
    appliesTo: { ...string, description: '需有类型，最多60字，空串清除' },
    expectedRevision: { ...string, description: '读取所得 revision，覆盖长文必填' },
  }, ['title']),
}

