// 旧记忆扫描：二级标题切分、代码块保护、同名合并、纯文本兜底。

import test from 'node:test'
import assert from 'node:assert/strict'
import { scanLegacyMemory } from '../engine/import-scan.js'

test('旧记忆扫描：按二级标题切分，代码块里的标题不切分，同名合并', () => {
  const result = scanLegacyMemory([
    '# 旧项目记忆',
    '',
    '这是一段写在标题前的说明。',
    '',
    '## 项目背景',
    '- 做的是 VR 项目。',
    '',
    '## 命令',
    '```md',
    '## 这不是标题',
    'npm run dev',
    '```',
    '',
    '## 项目背景',
    '- 后来补充了验收标准。',
  ].join('\n'))
  assert.equal(result.ok, true)
  const titles = result.sections.map((s) => s.title)
  assert.deepEqual(titles, ['概述', '项目背景', '命令'])
  const bg = result.sections.find((s) => s.title === '项目背景')
  assert.match(bg.body, /VR 项目/)
  assert.match(bg.body, /验收标准/)
  const cmd = result.sections.find((s) => s.title === '命令')
  assert.match(cmd.body, /## 这不是标题/)
})

test('旧记忆扫描：波浪号代码围栏里的标题也不切分', () => {
  const result = scanLegacyMemory([
    '# 旧记忆',
    '',
    '## 决定',
    '',
    '~~~md',
    '## 代码示例',
    '~~~',
    '- 正文',
    '',
    '## 下一步',
    '- 继续',
  ].join('\n'))
  assert.equal(result.ok, true, result.message)
  assert.deepEqual(result.sections.map((section) => section.title), ['决定', '下一步'])
  assert.match(result.sections[0].body, /## 代码示例/)
})

test('旧记忆扫描：没有二级标题时整篇作为一个条目；空内容报错', () => {
  const plain = scanLegacyMemory('# 我的旧记忆\n\n- 一条记录\n- 第二条')
  assert.equal(plain.ok, true)
  assert.equal(plain.sections.length, 1)
  assert.equal(plain.sections[0].title, '我的旧记忆')
  assert.match(plain.sections[0].body, /一条记录/)

  const noTitle = scanLegacyMemory('- 只有正文的一段话')
  assert.equal(noTitle.ok, true)
  assert.equal(noTitle.sections[0].title, '导入内容')

  assert.equal(scanLegacyMemory('   ').ok, false)
})

test('旧记忆扫描：携带来源文件名与来源 id，并透传到 summary', () => {
  const result = scanLegacyMemory('## 背景\n- 旧内容。', { sourceName: 'old-a.md', sourceId: 'src-a' })
  assert.equal(result.ok, true)
  assert.equal(result.sections[0].source, 'old-a.md')
  assert.equal(result.sections[0].sourceId, 'src-a')
  assert.equal(result.summary[0].source, 'old-a.md')
  assert.equal(result.summary[0].sourceId, 'src-a')

  const anonymous = scanLegacyMemory('## 背景\n- 旧内容。')
  assert.equal(anonymous.sections[0].source, '')
  assert.equal(anonymous.sections[0].sourceId, '')
})

test('旧记忆扫描：同标题重复出现时打 duplicate 标记，唯一条目为 false', () => {
  const result = scanLegacyMemory([
    '## 背景',
    '- 第一次。',
    '',
    '## 背景',
    '- 第二次。',
    '',
    '## 命令',
    '- 仅一条。',
  ].join('\n'))
  assert.equal(result.ok, true)
  const byTitle = Object.fromEntries(result.sections.map((section) => [section.title, section.duplicate]))
  assert.equal(byTitle['背景'], true)
  assert.equal(byTitle['命令'], false)
  assert.equal(result.summary.find((item) => item.title === '背景').duplicate, true)
})
