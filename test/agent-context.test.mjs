import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TOOL_NAMES } from '../plugins/tool-policy.js'

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const skillRoot = resolve(repoRoot, '..', 'skill')
const packageJson = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))

function walk(dir, extensions) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, extensions))
    else if (extensions.has(entry.name.slice(entry.name.lastIndexOf('.')))) out.push(full)
  }
  return out
}

test('package contract keeps the documented runtime boundary', () => {
  assert.equal(packageJson.type, 'module')
  assert.deepEqual(Object.keys(packageJson.dependencies ?? {}), [])
  assert.deepEqual(Object.keys(packageJson.devDependencies ?? {}), [])
  assert.match(packageJson.engines?.node ?? '', />=\s*20/)
  assert.match(packageJson.engines?.dsh ?? '', /\^?0\.3\.0-rc\.2/)
  assert.match(packageJson.engines?.dsh ?? '', />=\s*0\.3\.0-rc\.2/)
  assert.doesNotMatch(packageJson.engines?.dsh ?? '', /<\s*\d/, '不限制 DSH 最高版本，避免小版本升级后被误判不兼容')
  assert.equal(packageJson.dsh?.compatibility?.dshReleases?.['0.3.0-rc.2+'], 'compatible')
  assert.equal(packageJson.scripts?.test, 'node --test --test-concurrency=1 test/*.test.mjs')
  assert.equal(packageJson.scripts?.doctor, 'node scripts/doctor.mjs')
  assert.equal(packageJson.scripts?.['build:client'], 'node scripts/build-client.mjs')
  for (const forbidden of ['src', 'test', 'skill', '.dsh']) {
    assert.equal(
      packageJson.files.some((entry) => entry === forbidden || entry.startsWith(`${forbidden}/`)),
      false,
      `package.json#files must not ship ${forbidden}`,
    )
  }
})

test('runtime code imports only Node built-ins or relative modules', () => {
  const sourceRoots = ['index.js', 'engine', 'plugins', 'bin', 'scripts']
  const files = []
  for (const name of sourceRoots) {
    const full = join(repoRoot, name)
    if (statSync(full).isDirectory()) files.push(...walk(full, new Set(['.js', '.mjs'])))
    else files.push(full)
  }
  const specifierPattern = /(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(specifierPattern)) {
      const specifier = match[1]
      assert.ok(
        specifier.startsWith('node:') || specifier.startsWith('./') || specifier.startsWith('../'),
        `${relative(repoRoot, file)} imports non-built-in package: ${specifier}`,
      )
    }
  }
})

test('server code has no polling timer outside the SSE heartbeat', () => {
  const allowed = new Set([join('plugins', 'http-routes.js')])
  for (const dir of ['engine', 'plugins']) {
    for (const file of walk(join(repoRoot, dir), new Set(['.js', '.mjs']))) {
      if (!readFileSync(file, 'utf8').includes('setInterval(')) continue
      assert.ok(
        allowed.has(relative(repoRoot, file)),
        `${relative(repoRoot, file)} contains setInterval outside the SSE heartbeat`,
      )
    }
  }
})

test('project skill router references existing skills only', { skip: !existsSync(skillRoot) }, () => {
  const skillDirs = new Set()
  for (const entry of readdirSync(skillRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const skillFile = join(skillRoot, entry.name, 'SKILL.md')
    if (!existsSync(skillFile)) continue
    skillDirs.add(entry.name)
    const text = readFileSync(skillFile, 'utf8')
    assert.match(text, /^---\s*\n[\s\S]*?^name:\s*\S+/m, `${entry.name}/SKILL.md missing name`)
    assert.match(text, /^---\s*\n[\s\S]*?^description:\s*\S+/m, `${entry.name}/SKILL.md missing description`)
  }
  const routerFile = join(skillRoot, 'ROUTER.md')
  if (!existsSync(routerFile)) return
  for (const line of readFileSync(routerFile, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('|') || /^\|\s*-{3}/.test(line)) continue
    const cells = line.split('|').map((cell) => cell.trim())
    for (const cell of cells.slice(1, 4)) {
      for (const match of cell.matchAll(/`([a-z0-9][a-z0-9-]+)`/g)) {
        const name = match[1]
        assert.ok(skillDirs.has(name), `ROUTER.md references missing skill: ${name}`)
      }
    }
  }
})

test('architecture skill does not snapshot volatile source counts', { skip: !existsSync(skillRoot) }, () => {
  const archFile = join(skillRoot, 'dsh-meta-memory-architecture', 'SKILL.md')
  if (!existsSync(archFile)) return
  const text = readFileSync(archFile, 'utf8')
  assert.doesNotMatch(text, /PLUGIN_VERSION\s*=\s*['"]\d+\.\d+\.\d+/)
  assert.doesNotMatch(text, /\d+\s*(条路由|个测试|个片段|个文件|个模块)/)
})

test('项目产品地图列出当前 DSH 工具清单', { skip: !existsSync(skillRoot) }, () => {
  const productMap = join(skillRoot, 'dsh-meta-memory-product-map', 'SKILL.md')
  if (!existsSync(productMap)) return
  const line = readFileSync(productMap, 'utf8').split(/\r?\n/).find((row) => row.startsWith('- **当前工具清单**：'))
  assert.ok(line, '产品地图应记录当前工具目录')
  const listed = [...line.matchAll(/`(meta_memory_[a-z_]+)`/g)].map((match) => match[1]).sort()
  assert.deepEqual(listed, [...TOOL_NAMES].sort())
})
