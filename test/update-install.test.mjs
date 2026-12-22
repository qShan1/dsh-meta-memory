// 自动安装更新：下载 tarball、完整性校验、包结构校验与 profile 原子替换。

import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { buildPnpmUpdateCommand, installLatestUpdate, resolveInstallTarget } from '../engine/update-install.js'
import { REGISTRY_LATEST_URL } from '../engine/updates.js'

function makeTarGz(files) {
  const chunks = []
  for (const [rawName, content] of Object.entries(files)) {
    const data = Buffer.from(content)
    const header = Buffer.alloc(512, 0)
    header.write(rawName, 0, 100, 'utf8')
    header.write('0000644\0', 100, 8, 'ascii')
    header.write('0000000\0', 108, 8, 'ascii')
    header.write('0000000\0', 116, 8, 'ascii')
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii')
    header.write('00000000000\0', 136, 12, 'ascii')
    header.fill(0x20, 148, 156)
    header.write('0', 156, 1, 'ascii')
    header.write('ustar\0', 257, 6, 'ascii')
    header.write('00', 263, 2, 'ascii')
    let sum = 0
    for (const byte of header) sum += byte
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii')
    chunks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0))
  }
  chunks.push(Buffer.alloc(1024, 0))
  return gzipSync(Buffer.concat(chunks))
}

function baseFiles(version, extra = {}) {
  return {
    'package/package.json': JSON.stringify({ name: 'dsh-meta-memory', version }),
    'package/index.js': `// new index ${version}\n`,
    'package/client.js': `// new client ${version}\n`,
    'package/announcements.json': JSON.stringify({ items: [] }),
    'package/engine/updates.js': `// new updates ${version}\n`,
    'package/plugins/http.js': `// new http ${version}\n`,
    ...extra,
  }
}

function fakeFetch({ version, tarball, integrity, shasum }) {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(String(url))
    if (String(url) === REGISTRY_LATEST_URL) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            name: 'dsh-meta-memory',
            version,
            dist: {
              tarball: 'https://registry.npmjs.org/dsh-meta-memory/-/dsh-meta-memory-9.9.9.tgz',
              ...(integrity === undefined ? {} : { integrity }),
              ...(shasum === undefined ? {} : { shasum }),
            },
          }
        },
      }
    }
    if (String(url) === 'https://registry.npmjs.org/dsh-meta-memory/-/dsh-meta-memory-9.9.9.tgz') {
      return {
        ok: true,
        status: 200,
        headers: { get: (name) => (name === 'content-length' ? String(tarball.length) : null) },
        async arrayBuffer() {
          return tarball.buffer.slice(tarball.byteOffset, tarball.byteOffset + tarball.byteLength)
        },
      }
    }
    throw new Error(`unexpected url ${url}`)
  }
  return { fetchImpl, calls }
}

function setupProfile(version = '1.0.0', dependency = version) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-meta-memory-install-'))
  const profileDir = join(root, 'profile')
  const installDir = join(profileDir, 'node_modules', 'dsh-meta-memory')
  mkdirSync(join(installDir, 'engine'), { recursive: true })
  mkdirSync(join(installDir, 'plugins'), { recursive: true })
  writeFileSync(join(profileDir, 'package.json'), `{\n    "name": "desktop-profile",\n    "private": true,\n    "dependencies": {\n        "dsh-meta-memory":  "${dependency}",\n        "other-plugin": "1.0.0"\n    }\n}\n`, 'utf8')
  writeFileSync(join(installDir, 'package.json'), JSON.stringify({ name: 'dsh-meta-memory', version }), 'utf8')
  writeFileSync(join(installDir, 'index.js'), '// old index\n', 'utf8')
  writeFileSync(join(installDir, 'client.js'), '// old client\n', 'utf8')
  writeFileSync(join(installDir, 'announcements.json'), '{"items":[]}', 'utf8')
  writeFileSync(join(installDir, 'engine', 'updates.js'), '// old updates\n', 'utf8')
  writeFileSync(join(installDir, 'plugins', 'http.js'), '// old http\n', 'utf8')
  return { root, profileDir, installDir }
}

test('自动安装：校验 Https tarball、sha512、包结构并替换安装目录，保留 profile 格式与旧版备份', async () => {
  const s = setupProfile('1.0.0')
  try {
    const tarball = makeTarGz(baseFiles('9.9.9'))
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
    const { fetchImpl, calls } = fakeFetch({ version: '9.9.9', tarball, integrity })
    const result = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl })
    assert.equal(result.ok, true)
    assert.equal(result.alreadyInstalled, false)
    assert.equal(result.previousVersion, '1.0.0')
    assert.equal(result.installedVersion, '9.9.9')
    assert.equal(result.restartRequired, true)
    assert.deepEqual(calls.sort(), [REGISTRY_LATEST_URL, 'https://registry.npmjs.org/dsh-meta-memory/-/dsh-meta-memory-9.9.9.tgz'].sort())

    const installed = JSON.parse(readFileSync(join(s.installDir, 'package.json'), 'utf8'))
    assert.equal(installed.version, '9.9.9')
    assert.equal(readFileSync(join(s.installDir, 'index.js'), 'utf8'), '// new index 9.9.9\n')
    assert.equal(readFileSync(join(s.installDir, 'engine', 'updates.js'), 'utf8'), '// new updates 9.9.9\n')
    assert.equal(existsSync(join(s.installDir, 'plugins', 'http.js')), true)

    assert.ok(existsSync(join(result.backupPath, 'package.json')))
    assert.equal(JSON.parse(readFileSync(join(result.backupPath, 'package.json'), 'utf8')).version, '1.0.0')
    assert.equal(readFileSync(join(result.backupPath, 'index.js'), 'utf8'), '// old index\n')

    const profileText = readFileSync(join(s.profileDir, 'package.json'), 'utf8')
    assert.ok(profileText.includes('"dsh-meta-memory":  "9.9.9"'), '保留原缩进格式并更新依赖版本')
    assert.ok(profileText.includes('"other-plugin": "1.0.0"'))
    assert.deepEqual(readdirSync(s.profileDir).filter((name) => name.startsWith('.dsh-meta-memory-update-')), [], '临时目录应清理')
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})

test('自动安装：更新成功后只保留最近一份旧版备份，清理更早的版本备份', async () => {
  const s = setupProfile('1.0.0')
  try {
    const backupRoot = join(s.profileDir, '.backups')
    const older = join(backupRoot, 'dsh-meta-memory-0.8.0-20250101000000000')
    const previous = join(backupRoot, 'dsh-meta-memory-0.9.0-20260101000000000')
    const unrelated = join(backupRoot, 'other-plugin-1.0.0')
    for (const dir of [older, previous, unrelated]) mkdirSync(dir, { recursive: true })
    const tarball = makeTarGz(baseFiles('9.9.9'))
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
    const { fetchImpl } = fakeFetch({ version: '9.9.9', tarball, integrity })
    const result = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl })
    assert.equal(result.ok, true)
    assert.ok(existsSync(result.backupPath), '本次更新前的旧版备份应保留')
    assert.equal(existsSync(older), false, '更早的版本备份应被清理')
    assert.equal(existsSync(previous), false, '上一份旧版备份应被本次备份替换')
    assert.equal(existsSync(unrelated), true, '不相关的备份目录不应被删除')
    const kept = readdirSync(backupRoot).filter((name) => name.startsWith('dsh-meta-memory-'))
    assert.deepEqual(kept, [result.backupPath.split(/[\\/]/).pop()])
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})

test('自动安装：检测到未同步的 pnpm-lock.yaml 时返回非阻断警告', async () => {
  const s = setupProfile('1.0.0')
  try {
    writeFileSync(join(s.profileDir, 'pnpm-lock.yaml'), [
      'lockfileVersion: \'9.0\'',
      'packages:',
      '  dsh-meta-memory@1.0.0:',
      '    resolution: {integrity: sha512-old}',
      '',
    ].join('\n'), 'utf8')
    const tarball = makeTarGz(baseFiles('9.9.9'))
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
    const { fetchImpl } = fakeFetch({ version: '9.9.9', tarball, integrity })
    const result = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl, platform: 'linux' })
    assert.equal(result.ok, true)
    assert.equal(result.warningCode, 'PNPM_LOCKFILE_STALE')
    assert.match(result.warning, /pnpm-lock/)
    assert.match(readFileSync(join(s.profileDir, 'pnpm-lock.yaml'), 'utf8'), /dsh-meta-memory@1\.0\.0/)
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})

test('自动安装：Windows pnpm profile 要求退出 DSH 后用 pnpm 更新，不在运行中替换文件', async () => {
  const s = setupProfile('1.0.0')
  try {
    writeFileSync(join(s.profileDir, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n", 'utf8')
    const { fetchImpl, calls } = fakeFetch({ version: '9.9.9', tarball: Buffer.alloc(0) })
    const result = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl, platform: 'win32' })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'PNPM_RESTART_REQUIRED')
    assert.equal(result.latest, '9.9.9')
    assert.match(result.command, /^Set-Location -LiteralPath '.*'; pnpm add dsh-meta-memory@9\.9\.9 --save-exact --ignore-scripts --config\.minimum-release-age=0$/)
    assert.deepEqual(calls, [REGISTRY_LATEST_URL], '只查询版本元数据，不下载或替换 tarball')
    assert.equal(JSON.parse(readFileSync(join(s.installDir, 'package.json'), 'utf8')).version, '1.0.0')
    assert.equal(readFileSync(join(s.installDir, 'index.js'), 'utf8'), '// old index\n')
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})

test('更新命令：优先使用 DSH 自带 CLI 并显式放行本次新包冷却检查', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-update-command-'))
  try {
    const cli = join(root, 'dsh.cmd')
    const profileDir = join(root, 'profiles', 'desktop')
    writeFileSync(cli, '', 'utf8')
    const command = buildPnpmUpdateCommand(profileDir, '9.9.9', { dshCli: cli })
    assert.match(command, /^Set-Location -LiteralPath '.*profiles[\\/]desktop'; & '.*dsh\.cmd' plugin --profile desktop add dsh-meta-memory@9\.9\.9 --save-exact --ignore-scripts --config\.minimum-release-age=0$/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('自动安装：完整性不符、包名不符、路径穿越与缺少依赖声明时拒绝安装且不破坏旧版', async () => {
  const s = setupProfile('1.0.0')
  try {
    const goodTar = makeTarGz(baseFiles('9.9.9'))
    const badIntegrity = fakeFetch({ version: '9.9.9', tarball: goodTar, integrity: 'sha512-AAAA' })
    const integrityResult = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl: badIntegrity.fetchImpl })
    assert.equal(integrityResult.ok, false)
    assert.equal(integrityResult.code, 'UPDATE_INTEGRITY_FAILED')
    assert.equal(JSON.parse(readFileSync(join(s.installDir, 'package.json'), 'utf8')).version, '1.0.0')

    const wrongNameTar = makeTarGz({
      ...baseFiles('9.9.9'),
      'package/package.json': JSON.stringify({ name: 'not-the-plugin', version: '9.9.9' }),
    })
    const wrongName = fakeFetch({
      version: '9.9.9',
      tarball: wrongNameTar,
      integrity: `sha512-${createHash('sha512').update(wrongNameTar).digest('base64')}`,
    })
    const wrongNameResult = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl: wrongName.fetchImpl })
    assert.equal(wrongNameResult.ok, false)
    assert.equal(wrongNameResult.code, 'UPDATE_PACKAGE_INVALID')
    assert.match(wrongNameResult.message, /包名/)
    assert.equal(JSON.parse(readFileSync(join(s.installDir, 'package.json'), 'utf8')).version, '1.0.0')

    const traversalTar = makeTarGz(baseFiles('9.9.9', { 'package/../evil.txt': 'nope' }))
    const traversal = fakeFetch({
      version: '9.9.9',
      tarball: traversalTar,
      integrity: `sha512-${createHash('sha512').update(traversalTar).digest('base64')}`,
    })
    const traversalResult = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl: traversal.fetchImpl })
    assert.equal(traversalResult.ok, false)
    assert.equal(traversalResult.code, 'UPDATE_PACKAGE_INVALID')
    assert.match(traversalResult.message, /越界/)
    assert.equal(existsSync(join(s.profileDir, 'evil.txt')), false)

    const rawProfile = readFileSync(join(s.profileDir, 'package.json'), 'utf8')
    writeFileSync(join(s.profileDir, 'package.json'), rawProfile.replace(/\s*"dsh-meta-memory"\s*:\s*"[^"]*",?/, ''), 'utf8')
    const missingDep = fakeFetch({
      version: '9.9.9',
      tarball: goodTar,
      integrity: `sha512-${createHash('sha512').update(goodTar).digest('base64')}`,
    })
    const missingResult = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl: missingDep.fetchImpl })
    assert.equal(missingResult.ok, false)
    assert.equal(missingResult.code, 'PROFILE_UNEXPECTED')
    assert.equal(JSON.parse(readFileSync(join(s.installDir, 'package.json'), 'utf8')).version, '1.0.0')
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})

test('自动安装：已是最新版本不下载 tarball；源码 link、路径不一致与已装版本直接拒绝', async () => {
  const s = setupProfile('1.0.0')
  try {
    const same = fakeFetch({ version: '1.0.0', tarball: Buffer.alloc(0), integrity: 'sha512-AAAA' })
    const sameResult = await installLatestUpdate({ profileDir: s.profileDir, pluginRoot: s.installDir, fetchImpl: same.fetchImpl })
    assert.equal(sameResult.ok, true)
    assert.equal(sameResult.alreadyInstalled, true)
    assert.equal(sameResult.installedVersion, '1.0.0')
    assert.deepEqual(same.calls, [REGISTRY_LATEST_URL])

    const linked = setupProfile('1.0.0', 'link:../source')
    try {
      const target = resolveInstallTarget({ profileDir: linked.profileDir, pluginRoot: linked.installDir })
      assert.equal(target.ok, false)
      assert.equal(target.code, 'LINKED_INSTALL')
    } finally { rmSync(linked.root, { recursive: true, force: true }) }

    const other = setupProfile('1.0.0')
    try {
      const target = resolveInstallTarget({ profileDir: other.profileDir, pluginRoot: s.installDir })
      assert.equal(target.ok, false)
      assert.equal(target.code, 'INSTALL_PATH_MISMATCH')
    } finally { rmSync(other.root, { recursive: true, force: true }) }
  } finally { rmSync(s.root, { recursive: true, force: true }) }
})