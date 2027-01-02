// 更新检测与公告：版本比较、公告标准化、npm 查询失败/超时回退。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CURRENT_VERSION, PACKAGE_URL, GITHUB_REPO_URL, RELEASES_URL, REGISTRY_LATEST_URL, ANNOUNCEMENTS_URL,
  compareVersions, normalizeAnnouncements, readBundledAnnouncements,
  releaseUrlFor, checkForUpdate, fetchRemoteAnnouncements,
} from '../engine/updates.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

test('版本：CURRENT_VERSION 读取 package.json；semver 比较含预发布版本', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(CURRENT_VERSION, pkg.version)
  assert.equal(compareVersions('1.2.0', '1.2.0'), 0)
  assert.equal(compareVersions('v1.2.1', '1.2.0'), 1)
  assert.equal(compareVersions('1.2.0', '1.10.0'), -1)
  assert.equal(compareVersions('1.2.0-beta.1', '1.2.0'), -1)
  assert.equal(compareVersions('1.2.0', '1.2.0-rc.1'), 1)
  assert.equal(compareVersions('1.2.0-beta.2', '1.2.0-beta.10'), -1)
  assert.equal(compareVersions('not-a-version', '1.2.0'), null)
  assert.equal(compareVersions('1.2.0', null), null)
})

test('公告：随包 announce 文件可读，支持双语对象与字符串并截断超长内容', () => {
  const bundled = readBundledAnnouncements()
  assert.ok(bundled.length >= 1)
  assert.ok(bundled.some((item) => item.id === CURRENT_VERSION))
  const item = bundled.find((entry) => entry.id === CURRENT_VERSION)
  assert.ok(item.title.zh.includes('元记忆'))
  assert.ok(item.title.en.includes('Meta Memory'))
  assert.ok(item.body.zh.length > 0 && item.body.en.length > 0)
  assert.equal(item.version, CURRENT_VERSION)

  assert.equal(normalizeAnnouncements(null), null)
  assert.equal(normalizeAnnouncements({ items: 'bad' }), null)
  const normalized = normalizeAnnouncements({
    items: [
      { id: 'a', title: '纯字符串标题', body: { zh: '中文正文' }, date: '2026-12-19', version: '1.2.0' },
      { title: { en: 'English only' } },
      null,
      { title: '' },
      { title: 'x'.repeat(200), body: 'y'.repeat(2000) },
    ],
  })
  assert.equal(normalized.length, 3)
  assert.deepEqual(normalized[0].title, { zh: '纯字符串标题', en: '纯字符串标题' })
  assert.deepEqual(normalized[0].body, { zh: '中文正文', en: '中文正文' })
  assert.deepEqual(normalized[1].title, { zh: 'English only', en: 'English only' })
  assert.equal(normalized[2].title.zh.length, 120)
  assert.equal(normalized[2].body.zh.length, 1200)
  const many = normalizeAnnouncements({ items: Array.from({ length: 30 }, (_, index) => ({ id: `i${index}`, title: `t${index}` })) })
  assert.equal(many.length, 20)
})

test('检测更新：请求 npm latest，返回最新版本/是否有更新；异常与超时不抛错', async () => {
  const calls = []
  const okFetch = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, async json() { return { name: 'dsh-meta-memory', version: '9.9.9' } } }
  }
  const update = await checkForUpdate({ fetchImpl: okFetch })
  assert.equal(update.ok, true)
  assert.equal(update.current, CURRENT_VERSION)
  assert.equal(update.latest, '9.9.9')
  assert.equal(update.hasUpdate, true)
  assert.equal(update.url, `${RELEASES_URL}/tag/v9.9.9`)
  assert.notEqual(update.url, PACKAGE_URL)
  assert.equal(GITHUB_REPO_URL, 'https://github.com/qShan1/dsh-meta-memory')
  assert.equal(releaseUrlFor('1.2.10'), `${RELEASES_URL}/tag/v1.2.10`)
  assert.equal(releaseUrlFor('v1.2.10'), `${RELEASES_URL}/tag/v1.2.10`)
  assert.equal(releaseUrlFor('bad/version'), `${RELEASES_URL}/latest`)
  assert.equal(releaseUrlFor(''), `${RELEASES_URL}/latest`)
  assert.ok(update.checkedAt > 0)
  assert.equal(calls[0].url, REGISTRY_LATEST_URL)
  assert.equal(calls[0].init.headers['user-agent'], `dsh-meta-memory/${CURRENT_VERSION}`)

  const same = await checkForUpdate({ fetchImpl: async () => ({ ok: true, status: 200, async json() { return { version: CURRENT_VERSION } } }) })
  assert.equal(same.ok, true)
  assert.equal(same.hasUpdate, false)

  const bad = await checkForUpdate({ fetchImpl: async () => ({ ok: true, status: 200, async json() { return { version: 'banana' } } }) })
  assert.equal(bad.ok, false)
  assert.equal(bad.code, 'UPDATE_BAD_RESPONSE')

  const refused = await checkForUpdate({ fetchImpl: async () => { throw new Error('offline') } })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'UPDATE_FETCH_FAILED')

  const httpError = await checkForUpdate({ fetchImpl: async () => ({ ok: false, status: 503, async json() { return {} } }) })
  assert.equal(httpError.ok, false)
  assert.equal(httpError.code, 'UPDATE_FETCH_FAILED')

  const keepAlive = setTimeout(() => {}, 120)
  try {
    const timeout = await checkForUpdate({
      timeoutMs: 25,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      }),
    })
    assert.equal(timeout.ok, false)
    assert.equal(timeout.code, 'UPDATE_TIMEOUT')
  } finally {
    clearTimeout(keepAlive)
  }
})

test('远端公告：合法数据返回标准化列表，失败或非法数据返回 null 交由调用方回退本地公告', async () => {
  const calls = []
  const good = await fetchRemoteAnnouncements({
    fetchImpl: async (url) => {
      calls.push(url)
      return { ok: true, status: 200, async json() { return { items: [{ id: 'remote', title: { zh: '远端公告', en: 'Remote' } }] } } }
    },
  })
  assert.equal(calls[0], ANNOUNCEMENTS_URL)
  assert.equal(good.length, 1)
  assert.equal(good[0].id, 'remote')

  const failed = await fetchRemoteAnnouncements({ fetchImpl: async () => { throw new Error('offline') } })
  assert.equal(failed, null)
  const invalid = await fetchRemoteAnnouncements({ fetchImpl: async () => ({ ok: true, status: 200, async json() { return { nope: true } } }) })
  assert.equal(invalid, null)
})

test('发布工作流：npm 同版本已发布时跳过重复发布，仍继续创建 GitHub Release', () => {
  const workflow = readFileSync(join(root, '.github', 'workflows', 'publish.yml'), 'utf8')
  assert.ok(workflow.includes('Check whether this version is already on npm'))
  assert.ok(workflow.includes("steps.npm-version.outputs.published != 'true'"))
  assert.ok(workflow.includes('Create GitHub release'))
  assert.ok(workflow.includes('gh release view'), 'Release 创建保持幂等')
  assert.ok(workflow.includes('git diff --quiet origin/main -- announcements.json'), '重跑发布工作流时 main 已收口则跳过，避免重复提交冲突')
  assert.ok(workflow.includes('git rebase --abort'), 'rebase 失败后清理状态再重试')
})