import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildBlockDetailed, previewProjectInjection } from '../plugins/inject.js'
import { readUntrustedWorkspaces, isWorkspaceTrusted, setWorkspaceTrusted } from '../engine/workspace-trust.js'
import { habitsRoot } from '../engine/habits.js'

test('工作区信任登记保存在用户目录：默认信任，可显式取消信任并恢复', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-trust-'))
  const workspace = join(base, 'checkout')
  const home = join(base, 'home')
  try {
    mkdirSync(workspace, { recursive: true })
    writeFileSync(join(workspace, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n\n- 私有结论\n', 'utf8')
    assert.equal(isWorkspaceTrusted(workspace, home), true, '新工作区默认信任')
    assert.deepEqual(readUntrustedWorkspaces(home), [])
    assert.equal(setWorkspaceTrusted(workspace, false, home).ok, true)
    assert.equal(isWorkspaceTrusted(workspace, home), false)
    assert.equal(readUntrustedWorkspaces(home).length, 1)
    assert.equal(setWorkspaceTrusted(workspace, true, home).ok, true)
    assert.equal(isWorkspaceTrusted(workspace, home), true)
    assert.equal(readUntrustedWorkspaces(home).length, 0)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('未信任工作区不构建项目记忆注入块，显式信任后恢复', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-trust-inject-'))
  const workspace = join(base, 'checkout')
  try {
    mkdirSync(workspace, { recursive: true })
    writeFileSync(join(workspace, 'PROJECT_MEMORY.md'), '# 项目记忆\n\n## 接手\n\n- 私有结论\n', 'utf8')
    const blocked = buildBlockDetailed(workspace, { maxInjectChars: 500, workspaceTrusted: false })
    assert.equal(blocked.text, '')
    const enabled = buildBlockDetailed(workspace, { maxInjectChars: 500, workspaceTrusted: true })
    assert.match(enabled.text, /私有结论/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('未信任工作区即使带旧学习模式也不显示学习捕获说明', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-trust-learning-'))
  const workspace = join(base, 'checkout')
  try {
    mkdirSync(workspace, { recursive: true })
    const blocked = buildBlockDetailed(workspace, {
      maxInjectChars: 500,
      workspaceTrusted: false,
      globalHabits: true,
      globalHabitBody: '- 用户偏好：使用简体中文',
      learningMode: 'smart',
    })
    assert.match(blocked.text, /用户偏好：使用简体中文/)
    assert.doesNotMatch(blocked.text, /回合后处理候选/)
    const preview = previewProjectInjection(workspace, {
      enabled: true,
      inject: true,
      tools: true,
      autoHabits: true,
      workspaceTrusted: false,
      maxInjectChars: 500,
    })
    assert.doesNotMatch(preview.text, /回合后处理候选/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('信任文件使用 DSH_META_MEMORY_HOME 目录，不落入项目', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-trust-home-'))
  const previous = process.env.DSH_META_MEMORY_HOME
  const home = join(base, 'private')
  try {
    process.env.DSH_META_MEMORY_HOME = home
    assert.equal(habitsRoot(), home)
  } finally {
    if (previous === undefined) delete process.env.DSH_META_MEMORY_HOME
    else process.env.DSH_META_MEMORY_HOME = previous
    rmSync(base, { recursive: true, force: true })
  }
})
