// 安装/卸载/doctor 脚本回归：只在临时 profile 里操作，不碰真实 DSH profile 与项目记忆。

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function runScript(name, args = []) {
  return spawnSync(process.execPath, [join(root, 'scripts', name), ...args], {
    encoding: 'utf8',
    timeout: 30000,
  })
}

function cleanup(sandbox) {
  const link = join(sandbox, 'profile', 'node_modules', 'dsh-meta-memory')
  try {
    if (lstatSync(link).isSymbolicLink()) rmSync(link)
  } catch { /* 链接不存在 */ }
  rmSync(sandbox, { recursive: true, force: true })
}

function copyTree(source, target) {
  mkdirSync(target, { recursive: true })
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(target, entry.name)
    if (entry.isDirectory()) copyTree(from, to)
    else if (entry.isFile()) copyFileSync(from, to)
  }
}

test('工具 token 评估：当前动态 schema 已有官方 tokenizer 基准，严格模式通过', () => {
  const strict = runScript('evaluate-tools.mjs', ['--strict'])
  assert.equal(strict.status, 0, strict.stdout + strict.stderr)
  const report = JSON.parse(strict.stdout)
  assert.ok(Object.keys(report).length > 0, '应生成当前工具组合的 token 报告')
  for (const [sample, tokens] of Object.entries(report)) {
    assert.ok(Number.isSafeInteger(tokens) && tokens > 0, `${sample} 应命中有效的官方 token 基准`)
  }
  assert.doesNotMatch(strict.stderr, /未测量的动态工具输入/)
})

test('命令行参数：导入导出缺少必填路径时直接显示用法并失败', () => {
  const exportMissing = runScript('export.mjs', ['--out'])
  assert.notEqual(exportMissing.status, 0)
  assert.match(`${exportMissing.stdout}${exportMissing.stderr}`, /用法：node scripts\/export\.mjs/)

  const importMissing = runScript('import.mjs')
  assert.notEqual(importMissing.status, 0)
  assert.match(`${importMissing.stdout}${importMissing.stderr}`, /用法：node scripts\/import\.mjs/)
})

test('安装/卸载/doctor：临时 profile 可安装、自检并卸载，保留其它配置与项目记忆', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-scripts-'))
  const profile = join(sandbox, 'profile')
  const memory = join(sandbox, 'workspace', 'PROJECT_MEMORY.md')
  mkdirSync(profile, { recursive: true })
  mkdirSync(dirname(memory), { recursive: true })
  const profileFile = join(profile, 'package.json')
  const original = {
    name: 'temp-dsh-profile',
    dependencies: { keep: 'link:../keep' },
    dsh: { profile: { bundles: ['keep'] } },
  }
  writeFileSync(profileFile, JSON.stringify(original, null, 2) + '\n', 'utf8')
  writeFileSync(memory, '# 项目记忆\n\n## 接手\n- 目标 不被卸载脚本影响\n', 'utf8')
  const memoryBefore = readFileSync(memory, 'utf8')
  try {
    const dry = runScript('install.mjs', ['--profile', profile, '--dry-run'])
    assert.equal(dry.status, 0, dry.stderr + dry.stdout)
    assert.equal(readFileSync(profileFile, 'utf8'), JSON.stringify(original, null, 2) + '\n', 'dry-run 不应改动 profile')
    assert.equal(existsSync(join(profile, 'node_modules', 'dsh-meta-memory')), false)

    const install = runScript('install.mjs', ['--profile', profile])
    assert.equal(install.status, 0, install.stderr + install.stdout)
    const installed = JSON.parse(readFileSync(profileFile, 'utf8'))
    assert.equal(installed.dependencies.keep, 'link:../keep')
    assert.equal(installed.dependencies['dsh-meta-memory'], `link:${root.replace(/\\/g, '/')}`)
    assert.deepEqual(installed.dsh.profile.bundles, ['keep', 'dsh-meta-memory'])
    assert.ok(existsSync(join(profile, 'node_modules', 'dsh-meta-memory', 'package.json')))
    const backups = readdirSync(profile).filter((name) => name.startsWith('package.json.bak-'))
    assert.equal(backups.length, 1)

    const again = runScript('install.mjs', ['--profile', profile])
    assert.equal(again.status, 0, again.stderr + again.stdout)
    assert.equal(readdirSync(profile).filter((name) => name.startsWith('package.json.bak-')).length, backups.length, '重复安装应幂等')
    const afterAgain = JSON.parse(readFileSync(profileFile, 'utf8'))
    assert.deepEqual(afterAgain.dsh.profile.bundles, ['keep', 'dsh-meta-memory'])

    const doctor = runScript('doctor.mjs', ['--profile', profile])
    assert.equal(doctor.status, 0, doctor.stdout + doctor.stderr)
    assert.ok(doctor.stdout.includes('全部通过'))

    const uninstall = runScript('uninstall.mjs', ['--profile', profile])
    assert.equal(uninstall.status, 0, uninstall.stderr + uninstall.stdout)
    const removed = JSON.parse(readFileSync(profileFile, 'utf8'))
    assert.equal(removed.dependencies.keep, 'link:../keep')
    assert.equal(removed.dependencies['dsh-meta-memory'], undefined)
    assert.deepEqual(removed.dsh.profile.bundles, ['keep'])
    assert.equal(existsSync(join(profile, 'node_modules', 'dsh-meta-memory')), false)
    assert.equal(readFileSync(memory, 'utf8'), memoryBefore, '卸载不应碰任何项目记忆')
  } finally {
    cleanup(sandbox)
  }
})

test('doctor：npm 包安装模式应识别 profile 内的同版本真实包目录，版本不一致时给出提示', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-doctor-npm-'))
  const profile = join(sandbox, 'profile')
  const installedDir = join(profile, 'node_modules', 'dsh-meta-memory')
  mkdirSync(installedDir, { recursive: true })
  for (const name of ['assets', 'bin', 'engine', 'locale', 'plugins', 'scripts']) {
    copyTree(join(root, name), join(installedDir, name))
  }
  for (const name of ['index.js', 'client.js', 'cordis.patch.yml', 'announcements.json', 'icon.svg', 'README.md', 'LICENSE', 'CHANGELOG.md', 'THIRD_PARTY_NOTICES.md', 'install.bat', 'install.ps1']) {
    copyFileSync(join(root, name), join(installedDir, name))
  }
  const sourcePkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(profile, 'package.json'), JSON.stringify({
    name: 'temp-dsh-profile',
    dependencies: { 'dsh-meta-memory': sourcePkg.version },
    dsh: { profile: { bundles: ['dsh-meta-memory'] } },
  }, null, 2) + '\n', 'utf8')
  const writeInstalledPkg = (version) => writeFileSync(join(installedDir, 'package.json'), JSON.stringify({
    name: 'dsh-meta-memory',
    version,
  }, null, 2) + '\n', 'utf8')
  try {
    writeInstalledPkg(sourcePkg.version)
    const ok = runScript('doctor.mjs', ['--profile', profile])
    assert.equal(ok.status, 0, ok.stdout + ok.stderr)
    assert.ok(ok.stdout.includes('全部通过'), ok.stdout)
    assert.ok(ok.stdout.includes('npm 包'), ok.stdout)

    rmSync(join(installedDir, 'engine', 'maintenance.js'))
    const incomplete = runScript('doctor.mjs', ['--profile', profile])
    assert.notEqual(incomplete.status, 0, incomplete.stdout + incomplete.stderr)
    assert.ok(incomplete.stdout.includes('安装副本核心文件完整') && incomplete.stdout.includes('engine/maintenance.js'), incomplete.stdout)
    copyFileSync(join(root, 'engine', 'maintenance.js'), join(installedDir, 'engine', 'maintenance.js'))

    rmSync(join(installedDir, 'engine', 'import-scan.js'))
    const missingImportScanner = runScript('doctor.mjs', ['--profile', profile])
    assert.notEqual(missingImportScanner.status, 0, missingImportScanner.stdout + missingImportScanner.stderr)
    assert.ok(missingImportScanner.stdout.includes('安装副本核心文件完整') && missingImportScanner.stdout.includes('engine/import-scan.js'), missingImportScanner.stdout)
    copyFileSync(join(root, 'engine', 'import-scan.js'), join(installedDir, 'engine', 'import-scan.js'))

    writeInstalledPkg('0.0.0-mismatch')
    const mismatch = runScript('doctor.mjs', ['--profile', profile])
    assert.notEqual(mismatch.status, 0, mismatch.stdout + mismatch.stderr)
    assert.ok(mismatch.stdout.includes('版本不一致'), mismatch.stdout)
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('安装/卸载：profile JSON 损坏时返回可读错误，不改动原文件', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-scripts-bad-'))
  const profile = join(sandbox, 'profile')
  mkdirSync(profile, { recursive: true })
  const profileFile = join(profile, 'package.json')
  writeFileSync(profileFile, '{ broken json\n', 'utf8')
  try {
    for (const name of ['install.mjs', 'uninstall.mjs']) {
      const result = runScript(name, ['--profile', profile])
      assert.notEqual(result.status, 0, `${name} 应失败`)
      assert.ok(`${result.stdout}${result.stderr}`.includes('不是合法 JSON'), `${name} 应给出可读错误`)
      assert.equal(readFileSync(profileFile, 'utf8'), '{ broken json\n')
    }
    assert.deepEqual(readdirSync(profile), ['package.json'], '解析失败时不应留下备份或目录')
  } finally {
    cleanup(sandbox)
  }
})
test('本地源码卸载残留：失效目录链接可自动清理重建，卸载只删链接不删源码', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'meta-memory-stale-link-'))
  const profile = join(sandbox, 'profile')
  const nodeModules = join(profile, 'node_modules')
  const link = join(nodeModules, 'dsh-meta-memory')
  const staleTarget = join(sandbox, 'old-source')
  mkdirSync(nodeModules, { recursive: true })
  mkdirSync(staleTarget, { recursive: true })
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'temp-dsh-profile', dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n', 'utf8')
  symlinkSync(staleTarget, link, process.platform === 'win32' ? 'junction' : 'dir')
  rmSync(staleTarget, { recursive: true, force: true })
  try {
    assert.equal(existsSync(join(link, 'package.json')), false, '旧链接已指向不存在的目录')
    assert.equal(lstatSync(link).isSymbolicLink(), true, '残留链接本体仍存在')
    const install = runScript('install.mjs', ['--profile', profile])
    assert.equal(install.status, 0, install.stderr + install.stdout)
    assert.ok(install.stdout.includes('已清理失效的旧链接'), '安装时清理失效链接')
    assert.ok(existsSync(join(link, 'package.json')), '重新链接到当前源码目录')
    const doctor = runScript('doctor.mjs', ['--profile', profile])
    assert.equal(doctor.status, 0, doctor.stdout + doctor.stderr)
    const uninstall = runScript('uninstall.mjs', ['--profile', profile])
    assert.equal(uninstall.status, 0, uninstall.stderr + uninstall.stdout)
    assert.equal(existsSync(link), false, '卸载后目录链接被移除')
    assert.ok(existsSync(join(root, 'package.json')), '源码目录不受影响')
  } finally {
    try { if (lstatSync(link).isSymbolicLink()) rmSync(link) } catch { /* 已移除 */ }
    rmSync(sandbox, { recursive: true, force: true })
  }
})
