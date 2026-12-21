import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { buildClient } from '../scripts/build-client.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

test('客户端构建：src/client 片段命名规范、顺序确定并与 client.js 完全一致', () => {
  const { files, content } = buildClient()
  assert.ok(files.length > 0, '片段不能为空')
  assert.equal(files[0], '00-head.js')
  assert.equal(files.at(-1), '80-plugin.js')
  assert.deepEqual(files, [...files].sort(), '片段应按文件名排序')
  for (const name of files) assert.match(name, /^\d{2}-[a-z0-9-]+\.js$/)
  assert.equal(readFileSync(join(root, 'client.js'), 'utf8'), content)
})

test('客户端构建：--check 在同步时返回 0', () => {
  const result = spawnSync(process.execPath, ['scripts/build-client.mjs', '--check'], {
    cwd: root,
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.ok(result.stdout.includes('client.js 已是最新'), result.stdout)
})