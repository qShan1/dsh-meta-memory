// 规则文件（AGENTS.md）读取与记忆场景测试。

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAgentRules, rulesPaths, RULES_FILE } from '../engine/rules.js'
import { resolveConfig } from '../engine/config.js'
import { parseSettingsPatch, settingsView } from '../engine/settings.js'
import { Config } from '../engine/config-schema.js'
import { buildBlock } from '../plugins/inject.js'
import { INITIAL_HANDOFF_BODY, initializeProjectMemory, projectSettingsPath, readProjectSettings, updateProjectSettings } from '../engine/project-settings.js'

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

test('项目设置：全局配置不再含 scene；项目内 .projectmemory/settings.json 保存 general/dev/chat/custom 并影响注入', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-scene-'))
  try {
    const workspace = join(root, 'ws')
    mkdirSync(workspace, { recursive: true })
    writeFileSync(join(workspace, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n- 目标：验证场景。\n', 'utf8')
    assert.equal(resolveConfig({}).scene, undefined)
    assert.equal(resolveConfig({ scene: 'dev' }).scene, undefined)
    assert.equal('scene' in Config['~standard'].validate({}).value, false, '全局配置 schema 不再提供 scene')
    assert.equal(settingsView(resolveConfig({})).scene, undefined)
    assert.ok(parseSettingsPatch({ scene: 'dev' }).error.includes('scene'), '全局设置工具不再接受 scene')

    assert.deepEqual(readProjectSettings(workspace), { version: 1, enabled: true, scene: 'general', customGuidance: '', exists: false })
    assert.equal(existsSync(projectSettingsPath(workspace)), false, '读取默认项目设置不会创建文件')

    const general = buildBlock(workspace, { maxInjectChars: 1000, scene: 'general' })
    const dev = buildBlock(workspace, { maxInjectChars: 1000, scene: 'dev' })
    const chat = buildBlock(workspace, { maxInjectChars: 1000, scene: 'chat' })
    assert.ok(general.includes('规则以 AGENTS.md 为准'))
    assert.ok(dev.includes('接口/命令'))
    assert.ok(chat.includes('人物与关系'))
    assert.ok(!general.includes('接口/命令'))

    const saved = await updateProjectSettings(workspace, { scene: 'dev' })
    assert.equal(saved.ok, true)
    assert.equal(saved.projectSettings.exists, true)
    assert.equal(saved.projectSettings.scene, 'dev')
    assert.equal(existsSync(projectSettingsPath(workspace)), true)
    assert.equal(JSON.parse(readFileSync(projectSettingsPath(workspace), 'utf8')).scene, 'dev')
    assert.equal(readProjectSettings(workspace).scene, 'dev')

    const custom = await updateProjectSettings(workspace, { scene: 'custom', customGuidance: '  只记 实验参数\n和结论  ' })
    assert.equal(custom.ok, true)
    assert.equal(custom.projectSettings.scene, 'custom')
    assert.equal(custom.projectSettings.customGuidance, '只记 实验参数 和结论')
    assert.ok(buildBlock(workspace, { maxInjectChars: 1000, scene: 'custom', customGuidance: custom.projectSettings.customGuidance }).includes('只记 实验参数 和结论'))
    assert.ok(buildBlock(workspace, { maxInjectChars: 1000, scene: 'custom', customGuidance: '' }).includes('只记面向智能体的目标'))

    const badScene = await updateProjectSettings(workspace, { scene: 'design' })
    assert.equal(badScene.ok, false)
    assert.equal(badScene.code, 'INVALID_ARGUMENT')
    const badEnabled = await updateProjectSettings(workspace, { enabled: 'no' })
    assert.equal(badEnabled.ok, false)
    assert.equal(badEnabled.code, 'INVALID_ARGUMENT')
    const unknownKey = await updateProjectSettings(workspace, { theme: 'dark' })
    assert.equal(unknownKey.ok, false)
    assert.equal(unknownKey.code, 'INVALID_ARGUMENT')
    const tooLong = await updateProjectSettings(workspace, { customGuidance: '字'.repeat(241) })
    assert.equal(tooLong.ok, false)
    assert.ok(tooLong.message.includes('240'))
    assert.equal(readProjectSettings(workspace).scene, 'custom', '非法更新不改变已保存的项目设置')

    const off = await updateProjectSettings(workspace, { enabled: false })
    assert.equal(off.ok, true)
    assert.equal(off.projectSettings.enabled, false)
    assert.equal(readProjectSettings(workspace).enabled, false)
    assert.equal(buildBlock(workspace, { maxInjectChars: 1000, projectEnabled: false, autoHabits: true, habits: '习惯不应注入' }), '', '关闭项目后整段跳过，包括习惯')
    assert.ok(buildBlock(workspace, { maxInjectChars: 1000, projectEnabled: true }).includes('元记忆'), '重新开启后恢复注入')
    const backOn = await updateProjectSettings(workspace, { enabled: true })
    assert.equal(backOn.ok, true)
    assert.equal(readProjectSettings(workspace).enabled, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('初始化项目记忆：空项目写入最小接手模板，已有文件拒绝覆盖', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dfm-init-'))
  try {
    const workspace = join(root, 'empty')
    mkdirSync(workspace, { recursive: true })
    const first = await initializeProjectMemory(workspace)
    assert.equal(first.ok, true)
    const content = readFileSync(join(workspace, 'PROJECT_MEMORY.md'), 'utf8')
    assert.ok(content.includes('## 接手'))
    assert.ok(content.includes(INITIAL_HANDOFF_BODY.split('\n')[0]))

    writeFileSync(join(workspace, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n- 手写内容。\n', 'utf8')
    const again = await initializeProjectMemory(workspace)
    assert.equal(again.ok, false)
    assert.equal(again.code, 'ALREADY_EXISTS')
    assert.ok(readFileSync(join(workspace, 'PROJECT_MEMORY.md'), 'utf8').includes('手写内容'), '已有文件不被覆盖')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})