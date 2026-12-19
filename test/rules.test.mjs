// 规则文件（AGENTS.md）读取与记忆场景测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAgentRules, rulesPaths, RULES_FILE } from '../engine/rules.js'
import { resolveConfig } from '../engine/config.js'
import { parseSettingsPatch, settingsView } from '../engine/settings.js'
import { Config } from '../engine/config-schema.js'
import { buildBlock } from '../plugins/inject.js'

test('AGENTS.md：只读全局与项目级各一份，并按路径区分', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-rules-'))
  const dshHome = join(root, 'dsh')
  const workspace = join(root, 'ws')
  try {
    mkdirSync(dshHome, { recursive: true })
    mkdirSync(join(workspace, '.dsh', 'agents'), { recursive: true })
    writeFileSync(join(dshHome, RULES_FILE), '# 全局规则\n- 默认中文\n', 'utf8')
    writeFileSync(join(workspace, RULES_FILE), '# 项目规则\n- 用 pnpm\n', 'utf8')
    writeFileSync(join(workspace, '.dsh', 'agents', 'code-reviewer.md'), '# 不是规则文件\n', 'utf8')

    assert.deepEqual(rulesPaths(workspace, { dshHome }), {
      global: join(dshHome, RULES_FILE),
      project: join(workspace, RULES_FILE),
    })
    const rules = readAgentRules(workspace, { dshHome })
    assert.equal(rules.global.scope, 'global')
    assert.equal(rules.global.path, join(dshHome, RULES_FILE))
    assert.equal(rules.global.exists, true)
    assert.ok(rules.global.content.includes('全局规则'))
    assert.equal(rules.project.scope, 'project')
    assert.equal(rules.project.path, join(workspace, RULES_FILE))
    assert.equal(rules.project.exists, true)
    assert.ok(rules.project.content.includes('项目规则'))
    assert.equal(rules.project.chars, rules.project.content.length)
    assert.equal(rules.project.lines, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('AGENTS.md：文件缺失时保留路径并标记 exists:false', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-rules-missing-'))
  try {
    const workspace = join(root, 'ws')
    const rules = readAgentRules(workspace, { dshHome: join(root, 'missing-dsh') })
    assert.equal(rules.global.exists, false)
    assert.equal(rules.global.path, join(root, 'missing-dsh', RULES_FILE))
    assert.equal(rules.project.exists, false)
    assert.equal(rules.project.path, join(workspace, RULES_FILE))
    assert.equal(rules.global.content, '')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('记忆场景：默认 general，配置与设置校验只接受 general/dev/chat，注入提示随之变化', () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-scene-'))
  try {
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n- 目标：验证场景。\n', 'utf8')
    assert.equal(resolveConfig({}).scene, 'general')
    assert.equal(resolveConfig({ scene: 'dev' }).scene, 'dev')
    assert.equal(resolveConfig({ scene: 'unknown' }).scene, 'general')
    assert.equal(settingsView(resolveConfig({ scene: 'chat' })).scene, 'chat')
    const schema = Config['~standard'].validate({}).value
    assert.equal(schema.scene.get(), 'general')
    assert.equal(Config['~standard'].validate({ scene: 'dev' }).value.scene.get(), 'dev')
    assert.deepEqual(parseSettingsPatch({ scene: 'dev' }).patch, { scene: 'dev' })
    assert.ok(parseSettingsPatch({ scene: 'unknown' }).error.includes('scene'))

    const general = buildBlock(root, { maxInjectChars: 1000, scene: 'general' })
    const dev = buildBlock(root, { maxInjectChars: 1000, scene: 'dev' })
    const chat = buildBlock(root, { maxInjectChars: 1000, scene: 'chat' })
    assert.ok(general.includes('规则以 AGENTS.md 为准'))
    assert.ok(dev.includes('接口/命令'))
    assert.ok(chat.includes('人物与关系'))
    assert.ok(!general.includes('接口/命令'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})