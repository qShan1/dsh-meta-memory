import test from 'node:test'
import assert from 'node:assert/strict'
import { knownWorkspaces } from '../engine/host.js'
import { fakeHost } from './harness.mjs'

test('工作区登记：DSH 0.3 的 Workspace.path 继续可读', () => {
  const host = fakeHost({ workspaces: [{ path: '/old/project' }] })
  assert.deepEqual(knownWorkspaces(host.ctx), ['/old/project'])
})

test('工作区登记：DSH 0.4 的 Workspace 没有 path，通过 environments.mainDirectory 读取', () => {
  const host = fakeHost({ workspaces: [{ id: 'w1', title: '项目', defaultEnvironmentId: 'env-1' }] })
  const calls = []
  host.services.workspaceRegistry.environments = {
    mainDirectory(id) {
      calls.push(id)
      if (id === 'env-1') return '/new/project'
      throw new Error('unknown environment')
    },
  }
  assert.deepEqual(knownWorkspaces(host.ctx), ['/new/project'])
  assert.deepEqual(calls, ['env-1'])
})

test('工作区登记：单条工作区的环境损坏时跳过它，不影响其他工作区', () => {
  const host = fakeHost({
    workspaces: [
      { id: 'broken', defaultEnvironmentId: 'missing-env' },
      { id: 'ok', defaultEnvironmentId: 'env-ok' },
    ],
  })
  host.services.workspaceRegistry.environments = {
    mainDirectory(id) {
      if (id === 'env-ok') return '/still/here'
      throw new Error('environment missing')
    },
  }
  assert.deepEqual(knownWorkspaces(host.ctx), ['/still/here'])
})

test('工作区登记：DSH profile 目录仍被排除，避免把插件宿主配置当作项目', () => {
  const host = fakeHost({ workspaces: [{ id: 'profile', defaultEnvironmentId: 'env-profile' }] })
  host.services.workspaceRegistry.environments = {
    mainDirectory: () => 'C:\\Users\\alice\\.dsh\\profiles\\desktop',
  }
  assert.deepEqual(knownWorkspaces(host.ctx), [])
})