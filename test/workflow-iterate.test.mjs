import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  hashGroup,
  listToolNames,
  checkVersionSync,
  checkSkillContracts,
  detectDrift,
} from '../scripts/workflow-iterate.mjs'

function tempDir(prefix = 'mm-workflow-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

test('workflow-iterate：hashGroup 能随文件内容变化，缺失目录返回空串', () => {
  const dir = tempDir()
  writeFileSync(join(dir, 'a.txt'), 'one', 'utf8')
  const first = hashGroup(dir, ['a.txt', 'missing'])
  assert.match(first, /^[0-9a-f]{64}$/u)
  writeFileSync(join(dir, 'a.txt'), 'two', 'utf8')
  assert.notEqual(hashGroup(dir, ['a.txt']), first)
  assert.equal(hashGroup(dir, ['missing']), '')
})

test('workflow-iterate：版本同步与工具名解析', () => {
  const dir = tempDir()
  mkdirSync(join(dir, 'src', 'client'), { recursive: true })
  mkdirSync(join(dir, 'plugins'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '9.9.9' }), 'utf8')
  writeFileSync(join(dir, 'src', 'client', '00-head.js'), "const PLUGIN_VERSION = '9.9.9'\n", 'utf8')
  writeFileSync(join(dir, 'plugins', 'tool-policy.js'), "const names = ['search', 'read']\nexport const TOOL_NAMES = names.map(n => 'meta_memory_' + n)\n", 'utf8')
  assert.deepEqual(checkVersionSync(dir), { ok: true, version: '9.9.9', headVersion: '9.9.9' })
  assert.deepEqual(listToolNames(dir), ['meta_memory_search', 'meta_memory_read'])
  writeFileSync(join(dir, 'src', 'client', '00-head.js'), "const PLUGIN_VERSION = '9.9.8'\n", 'utf8')
  assert.equal(checkVersionSync(dir).ok, false)
})

test('workflow-iterate：项目 skill 契约检查与漂移检测', () => {
  const skillRoot = tempDir()
  const owned = [
    'dsh-meta-memory-architecture',
    'dsh-meta-memory-design-rules',
    'dsh-meta-memory-product-map',
    'dsh-meta-memory-workflow-iterate',
    'feature-review',
    'release-policy',
  ]
  for (const name of owned) {
    mkdirSync(join(skillRoot, name), { recursive: true })
    writeFileSync(join(skillRoot, name, 'SKILL.md'), `---\nname: ${name}\ndescription: test\n---\n`, 'utf8')
  }
  writeFileSync(join(skillRoot, 'dsh-meta-memory-product-map', 'SKILL.md'), `---\nname: dsh-meta-memory-product-map\ndescription: test\n---\n- **当前工具清单**：\`meta_memory_search\` 检索；\`meta_memory_read\` 读取。\n`, 'utf8')
  writeFileSync(join(skillRoot, 'ROUTER.md'), "| 任务 | `feature-review` | | 产出 |\n", 'utf8')
  const tools = ['meta_memory_search', 'meta_memory_read']
  assert.deepEqual(checkSkillContracts(skillRoot, tools), [])

  writeFileSync(join(skillRoot, 'dsh-meta-memory-product-map', 'SKILL.md'), `---\nname: dsh-meta-memory-product-map\ndescription: test\n---\n- **当前工具清单**：\`meta_memory_search\` 检索。\n`, 'utf8')
  assert.ok(checkSkillContracts(skillRoot, tools).some((issue) => issue.code === 'tool-list-mismatch'))
  writeFileSync(join(skillRoot, 'ROUTER.md'), "| 任务 | \`missing-skill\` | | 产出 |\n", 'utf8')
  assert.ok(checkSkillContracts(skillRoot, tools).some((issue) => issue.code === 'router-missing-skill'))
  writeFileSync(join(skillRoot, 'dsh-meta-memory-architecture', 'SKILL.md'), '---\nname: x\ndescription: y\n---\n3 个测试通过\n', 'utf8')
  assert.ok(checkSkillContracts(skillRoot, tools).some((issue) => issue.code === 'architecture-snapshot'))

  const base = {
    groups: { ui: 'u1', tools: 't1', releaseWorkflow: 'r1' },
    skills: { productMap: 'p1', designRules: 'd1', releasePolicy: 'l1' },
  }
  assert.deepEqual(detectDrift(base, { groups: { ui: 'u2', tools: 't1', releaseWorkflow: 'r1' }, skills: { productMap: 'p1', designRules: 'd1', releasePolicy: 'l1' } }).map((x) => x.code), ['product-map-drift'])
  assert.deepEqual(detectDrift(base, { groups: { ui: 'u2', tools: 't2', releaseWorkflow: 'r2' }, skills: { productMap: 'p1', designRules: 'd1', releasePolicy: 'l1' } }).map((x) => x.code), ['product-map-drift', 'product-map-tools-drift', 'release-policy-drift'])
  assert.deepEqual(detectDrift(base, { groups: { ui: 'u2', tools: 't2', releaseWorkflow: 'r2' }, skills: { productMap: 'p2', designRules: 'd1', releasePolicy: 'l2' } }).map((x) => x.code), [])
})
