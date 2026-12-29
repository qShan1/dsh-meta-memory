// 工具调优：标题归一/相近匹配、零命中候选、目录置顶标记与渲染。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { toolList, toolRead, toolSearch } from '../engine/actions.js'
import { modelOutput } from '../engine/model-output.js'
import { MEMORY_FILE, readMemory } from '../engine/store.js'
import { updateProjectSettings } from '../engine/project-settings.js'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'dfm-tools-'))
  const workspace = join(root, 'ws')
  mkdirSync(workspace, { recursive: true })
  writeFileSync(join(workspace, MEMORY_FILE), [
    '# 项目记忆', '',
    '## 接手', '- 目标　整理发布流程。', '',
    '## 发布规则', '- 发布前先跑完整测试。', '',
    '## 项目架构决策', '- 前端由片段构建成 client.js。', '',
    '## deployment checklist', '- Run the full suite before release.', '',
  ].join('\n'), 'utf8')
  return { root, workspace, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('read 支持标题归一化与唯一相近匹配，找不到时按相似度给出候选', () => {
  const s = setup()
  try {
    const exact = toolRead(s.workspace, { title: '# 项目架构决策 ' })
    assert.equal(exact.ok, true)
    assert.equal(exact.title, '项目架构决策')
    assert.equal(exact.resolvedFrom, '# 项目架构决策')

    const partial = toolRead(s.workspace, { title: '架构决策' })
    assert.equal(partial.ok, true)
    assert.equal(partial.title, '项目架构决策')

    const missing = toolRead(s.workspace, { title: '项目架构决筭' })
    assert.equal(missing.ok, false)
    assert.match(missing.message, /相近/)
    assert.match(missing.message, /项目架构决策/)
    assert.ok(modelOutput('read', {}, missing).length < 240)
  } finally { s.cleanup() }
})

test('search 零命中时按标题相似度给出候选，并在渲染消息中保留', () => {
  const s = setup()
  try {
    const result = toolSearch(s.workspace, { query: 'deploymnet checklst' })
    assert.equal(result.ok, true)
    assert.equal(result.items.length, 0)
    assert.deepEqual(result.suggestions, ['deployment checklist'])
    assert.match(result.message, /可能相关/)
    assert.match(result.message, /deployment checklist/)
    const rendered = modelOutput('search', {}, result)
    assert.match(rendered, /deployment checklist/)
  } finally { s.cleanup() }
})

test('目录与读取结果标记置顶条目，渲染为置顶分组', async () => {
  const s = setup()
  try {
    const revision = readMemory(s.workspace).revision
    const pinned = await updateProjectSettings(s.workspace, { entryPin: { title: '发布规则', revision, pinned: true } })
    assert.equal(pinned.ok, true)
    const list = toolList(s.workspace)
    assert.equal(list.items.find((item) => item.title === '发布规则').pinned, true)
    assert.equal(list.items.find((item) => item.title === '项目架构决策').pinned, undefined)
    assert.match(modelOutput('list', {}, list), /置顶·约束】发布规则|置顶】发布规则/)
    const read = toolRead(s.workspace, { title: '发布规则' })
    assert.equal(read.pinned, true)
    assert.equal(toolRead(s.workspace, { title: '项目架构决策' }).pinned, undefined)
  } finally { s.cleanup() }
})