// 关系图：显式替代与词面相关两种边，排除接手区，限制规模与噪声。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readMemory } from '../engine/store.js'
import { buildMemoryGraph } from '../engine/graph.js'
import { queryRoutes } from '../plugins/http-query-routes.js'

function setupMemory(lines = []) {
  const dir = mkdtempSync(join(tmpdir(), 'dfm-graph-'))
  writeFileSync(join(dir, 'PROJECT_MEMORY.md'), `# 项目记忆\n\n## 接手\n- 目标 验证关系图。\n\n${lines.join('\n\n')}\n`, 'utf8')
  return dir
}

test('关系图：排除接手区，输出显式替代边与词面相关边', () => {
  const dir = setupMemory([
    '## 缓存旧方案\n> 类型：决策｜替代：缓存新方案｜状态：已替代\n- Redis 缓存过期时间设为 60 秒，旧版刷新逻辑。',
    '## 缓存新方案\n> 类型：决策\n- Redis 缓存过期时间设为 300 秒，新版刷新逻辑。',
    '## 发布目录\n- 构建完成后把静态文件上传到发布目录 deploy。',
    '## 上传约定\n- 静态文件构建完成后上传到发布目录 deploy。',
    '## 周会\n- 周会固定在周四下午。',
    '## 首页索引\n- 缓存刷新说明见 [[缓存新方案]]。',
  ])
  try {
    const memory = readMemory(dir)
    const graph = buildMemoryGraph(memory)
    assert.equal(graph.ok, true)
    assert.equal(graph.nodes.length, 6)
    assert.equal(graph.nodes.some((node) => node.title === '接手'), false)
    const superseded = graph.edges.find((edge) => edge.type === 'superseded')
    assert.ok(superseded, '应存在替代边')
    assert.equal(superseded.source, '缓存旧方案')
    assert.equal(superseded.target, '缓存新方案')
    assert.equal(superseded.label, '已替代')
    const reference = graph.edges.find((edge) => edge.type === 'reference')
    assert.ok(reference, '[[标题]] 应生成引用边')
    assert.equal(reference.source, '首页索引')
    assert.equal(reference.target, '缓存新方案')
    assert.equal(reference.label, '引用')

    const related = graph.edges.find((edge) => edge.type === 'related' && ((edge.source === '发布目录' && edge.target === '上传约定') || (edge.source === '上传约定' && edge.target === '发布目录')))
    assert.ok(related, '相似条目应连相关边')
    assert.equal(Object.keys(graph.stats).includes('nodes'), true)
    assert.equal(graph.stats.superseded, 1)
    assert.equal(graph.stats.reference, 1)
    assert.ok(graph.nodes.every((node) => node.degree >= 0))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('关系图：空项目返回空图，maxNodes 截断并标记 truncated', () => {
  const dir = setupMemory([
    '## 条目一\n- 关于发布目录 deploy 的约定 A。',
    '## 条目二\n- 关于发布目录 deploy 的约定 B。',
    '## 条目三\n- 关于发布目录 deploy 的约定 C。',
  ])
  try {
    const memory = readMemory(dir)
    const full = buildMemoryGraph(memory)
    assert.equal(full.nodes.length, 3)
    const small = buildMemoryGraph(memory, { maxNodes: 2 })
    assert.equal(small.nodes.length, 2)
    assert.equal(small.stats.truncated, true)
    assert.equal(small.stats.total, 3)

    const empty = buildMemoryGraph({ revision: 'r', sections: [] })
    assert.deepEqual(empty.nodes, [])
    assert.deepEqual(empty.edges, [])
    const [status, payload] = queryRoutes({}, {})['/graph']({ root: dir })
    assert.equal(status, 200)
    assert.equal(payload.ok, true)
    assert.equal(payload.nodes.length, 3)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})