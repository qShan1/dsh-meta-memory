// agents 只读读取测试：全局/项目级分组、同名覆盖、无效文件跳过与排序。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listAgents, agentsRoots } from '../engine/agents.js'
import { fakeHost } from './harness.mjs'
import * as plugin from '../index.js'
import { MEMORY_FILE } from '../engine/store.js'

function agentFile({ name, description = '示例说明。', body = '你是一个测试智能体。', extra = '' }) {
  return `---\nname: ${name}\ndescription: "${description}"\n${extra}---\n\n${body}\n`
}

test('agents：区分全局与项目级，同名项目级覆盖全局，坏文件与隐藏项跳过', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-agents-'))
  const dshHome = join(root, 'dsh')
  const workspace = join(root, 'ws')
  const globalDir = join(dshHome, 'agents')
  const projectDir = join(workspace, '.dsh', 'agents')
  try {
    mkdirSync(globalDir, { recursive: true })
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(join(globalDir, 'alpha.md'), agentFile({ name: 'alpha', extra: 'order: 20\n' }))
    writeFileSync(join(globalDir, 'beta.markdown'), agentFile({ name: 'beta', extra: 'order: 10\n' }))
    writeFileSync(join(globalDir, 'gamma.md'), agentFile({ name: 'gamma', extra: 'enabled: false\norder: 5\n' }))
    writeFileSync(join(globalDir, 'dup.md'), agentFile({ name: 'dup' }))
    writeFileSync(join(globalDir, 'dup.markdown'), agentFile({ name: 'dup' }))
    writeFileSync(join(globalDir, 'bad-name.md'), agentFile({ name: 'other' }))
    writeFileSync(join(globalDir, '.hidden.md'), agentFile({ name: 'hidden' }))
    writeFileSync(join(globalDir, 'broken.md'), 'no frontmatter\n')
    mkdirSync(join(globalDir, 'nested'))
    writeFileSync(join(globalDir, 'nested', 'inner.md'), agentFile({ name: 'inner' }))

    writeFileSync(join(projectDir, 'beta.md'), agentFile({
      name: 'beta',
      description: '项目级覆盖版本。',
      extra: 'order: 1\ncontext: fork\nagentsMd: true\n',
    }))
    writeFileSync(join(projectDir, 'local.md'), agentFile({ name: 'local', extra: 'order: 30\n' }))
    writeFileSync(join(projectDir, 'fork-bad.md'), agentFile({ name: 'fork-bad', extra: 'context: fork\nagentsMd: false\n' }))

    assert.deepEqual(agentsRoots(workspace, { dshHome }), { global: globalDir, project: projectDir })
    const result = listAgents(workspace, { dshHome })
    assert.deepEqual(result.global.agents.map((a) => a.name), ['gamma', 'beta', 'alpha'])
    assert.deepEqual(result.project.agents.map((a) => a.name), ['beta', 'local'])
    assert.equal(result.global.agents.find((a) => a.name === 'gamma').enabled, false)
    assert.equal(result.global.agents.find((a) => a.name === 'beta').overriddenByProject, true)
    assert.equal(result.global.agents.find((a) => a.name === 'alpha').overriddenByProject, false)
    const beta = result.project.agents.find((a) => a.name === 'beta')
    assert.equal(beta.overridesGlobal, true)
    assert.equal(beta.description, '项目级覆盖版本。')
    assert.equal(beta.context, 'fork')
    assert.equal(result.project.agents.find((a) => a.name === 'local').overridesGlobal, false)
    assert.equal(result.project.dir, projectDir)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('agents：目录不存在时按空列表降级', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-agents-empty-'))
  try {
    const result = listAgents(join(root, 'ws'), { dshHome: join(root, 'missing') })
    assert.deepEqual(result.global.agents, [])
    assert.deepEqual(result.project.agents, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('注入提示：子智能体会话跳过，主会话与 side 会话正常注入', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-agents-inject-'))
  const workspace = join(root, 'ws')
  try {
    mkdirSync(workspace, { recursive: true })
    writeFileSync(join(workspace, MEMORY_FILE), '# 项目记忆\n\n## 接手\n- 目标：验证注入范围。\n', 'utf8')
    const host = fakeHost({ cwd: workspace, defaultDirectory: workspace })
    plugin.apply(host.ctx, {})
    const section = host.sections[0]
    assert.ok(section.text({ session: { id: 'main', header: { cwd: workspace } } }).includes('元记忆'))
    assert.equal(section.text({ session: { id: 'sub', header: { cwd: workspace, origin: 'subagent' } } }), '')
    assert.ok(section.text({ session: { id: 'side-1', header: { cwd: workspace, origin: 'side' } } }).includes('元记忆'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})