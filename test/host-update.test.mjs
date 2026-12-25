import test from 'node:test'
import assert from 'node:assert/strict'
import { CURRENT_VERSION, PACKAGE_NAME } from '../engine/updates.js'
import {
  installUpdateInHost,
  lookupHostPluginManager,
  resetHostUpdateStateForTests,
} from '../engine/host-update.js'

test('宿主插件管理器：查找服务并通过 updateBundle 原地更新', async () => {
  resetHostUpdateStateForTests()
  const calls = []
  const manager = {
    async updateBundle(name, version, options) {
      calls.push({ name, version, options })
      return {
        from: CURRENT_VERSION,
        to: '99.0.0',
        step: 'install',
        result: { application: 'applied', changed: true },
      }
    },
  }
  const ctx = { get: (key) => (key === 'pluginManager' ? manager : undefined) }
  assert.equal(lookupHostPluginManager(ctx), manager, '从 ctx.get 获取 pluginManager')
  const result = await installUpdateInHost(ctx, { version: '99.0.0' })
  assert.equal(result.ok, true)
  assert.equal(result.installedVersion, '99.0.0')
  assert.equal(result.liveSwap, true, 'applied 表示已热替换')
  assert.equal(result.refreshRequired, true, '热更新后提示刷新页面')
  assert.equal(result.restartRequired, false)
  assert.deepEqual(calls, [{ name: PACKAGE_NAME, version: '99.0.0', options: undefined }])
})

test('宿主插件管理器：restart-required 与 operation-error 的映射', async () => {
  resetHostUpdateStateForTests()
  const restartManager = {
    async updateBundle() {
      return { from: CURRENT_VERSION, to: '99.0.1', step: 'install', result: { application: 'restart-required', changed: true } }
    },
  }
  const restarted = await installUpdateInHost({ get: () => restartManager }, { version: '99.0.1' })
  assert.equal(restarted.ok, true)
  assert.equal(restarted.restartRequired, true)
  assert.equal(restarted.liveSwap, false)
  assert.equal(restarted.refreshRequired, false)

  resetHostUpdateStateForTests()
  const busyManager = {
    async updateBundle() {
      return {
        from: CURRENT_VERSION,
        to: '99.0.2',
        step: 'check',
        result: { application: 'failed', changed: false, error: { code: 'operation-error', diagnostic: 'another plugin operation is running' } },
      }
    },
  }
  const busy = await installUpdateInHost({ get: () => busyManager }, { version: '99.0.2' })
  assert.equal(busy.ok, false)
  assert.equal(busy.code, 'UPDATE_INSTALL_BUSY', '宿主正在执行其他操作时给出可读的忙碌状态')
})

test('宿主插件管理器：并发调用复用同一个更新任务，不返回重复安装错误', async () => {
  resetHostUpdateStateForTests()
  let release = null
  let invoked = 0
  const manager = {
    updateBundle() {
      invoked += 1
      return new Promise((resolve) => {
        release = () => resolve({ from: CURRENT_VERSION, to: '99.1.0', step: 'install', result: { application: 'applied', changed: true } })
      })
    },
  }
  const ctx = { get: () => manager }
  const first = installUpdateInHost(ctx, { version: '99.1.0' })
  const second = installUpdateInHost(ctx, { version: '99.1.0' })
  assert.equal(invoked, 1, '第二次点击复用进行中的任务，不再发起重复安装')
  release()
  const [a, b] = await Promise.all([first, second])
  assert.equal(a.ok, true)
  assert.deepEqual(b, a)
  assert.equal(invoked, 1)
})

test('宿主插件管理器：已是目标版本时直接返回无需重复安装；找不到宿主时回退', async () => {
  resetHostUpdateStateForTests()
  let invoked = 0
  const manager = {
    async updateBundle() {
      invoked += 1
      return { from: CURRENT_VERSION, to: '99.2.0', step: 'install', result: { application: 'applied', changed: true } }
    },
  }
  const same = await installUpdateInHost({ get: () => manager }, { version: CURRENT_VERSION })
  assert.equal(same.ok, true)
  assert.equal(same.alreadyInstalled, true)
  assert.equal(invoked, 0, '同一版本不调用宿主更新')

  const fallback = await installUpdateInHost({ get: () => undefined }, { version: '99.2.0' })
  assert.deepEqual(fallback, { fallback: true })
})