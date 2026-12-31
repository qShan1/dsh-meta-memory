// 导入来源：分组、同名跳过标记、指纹登记 / 重复登记 / 撤销与回溯。

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  entryFingerprint,
  sourceFingerprint,
  computeSourceId,
  groupBySource,
  markDuplicateTitles,
  flagSkippable,
  registerOrigins,
  revokeOrigin,
  lookupEntry,
  isEntryImported,
  listOrigins,
  readOrigins,
} from '../engine/import-origin.js'

function setupDir() {
  return mkdtempSync(join(tmpdir(), 'dfm-origin-'))
}

test('来源分组：按 sourceId 优先、source 兜底分组，保持首次出现顺序', () => {
  const sections = [
    { title: '甲-1', body: 'a', source: 'old-a.md', sourceId: 'src-a' },
    { title: '乙-1', body: 'b', source: 'old-b.md', sourceId: 'src-b' },
    { title: '甲-2', body: 'c', source: 'old-a.md', sourceId: 'src-a' },
    { title: '丙-1', body: 'd', source: 'old-c.md' },
  ]
  const groups = groupBySource(sections)
  assert.equal(groups.length, 3)
  assert.deepEqual(groups.map((group) => group.sourceId), ['src-a', 'src-b', 'old-c.md'])
  assert.equal(groups[0].sourceName, 'old-a.md')
  assert.deepEqual(groups[0].sections.map((item) => item.title), ['甲-1', '甲-2'])
  assert.deepEqual(groups[1].sections.map((item) => item.title), ['乙-1'])
  assert.deepEqual(groups[2].sections.map((item) => item.title), ['丙-1'])
})

test('同名标记：列表内重复标题打 duplicate；已存在或重复后续条目标 skip', () => {
  const sections = [
    { title: '背景', body: '第一条' },
    { title: '命令', body: '仅一条' },
    { title: '背景', body: '第二条' },
  ]
  const marked = markDuplicateTitles(sections)
  assert.deepEqual(marked.map((item) => item.duplicate), [true, false, true])

  const flagged = flagSkippable(sections, ['命令'])
  assert.equal(flagged[0].skip, false, '首次出现的重复条目不跳过')
  assert.equal(flagged[1].skip, true, '目标记忆已存在的标题跳过')
  assert.equal(flagged[2].skip, true, '重复出现的后续条目跳过')
  assert.deepEqual(flagged.map((item) => item.duplicate), [true, false, true])
})

test('指纹确定性：同标题同正文指纹一致，正文不同指纹不同；来源 id 可复现', () => {
  const fp1 = entryFingerprint('背景', '做的是 VR 项目。')
  const fp2 = entryFingerprint('背景', '做的是 VR 项目。')
  const fp3 = entryFingerprint('背景', '另一段正文。')
  assert.equal(fp1, fp2)
  assert.notEqual(fp1, fp3)

  const entries = [{ title: '背景', fingerprint: fp1 }, { title: '命令', fingerprint: fp3 }]
  const sfp1 = sourceFingerprint('old.md', entries)
  const sfp2 = sourceFingerprint('old.md', [...entries].reverse())
  assert.equal(sfp1, sfp2, '来源指纹与条目顺序无关')
  assert.equal(computeSourceId('old.md', sfp1), computeSourceId('old.md', sfp1))
})

test('指纹登记：登记后条目可识别为已导入，回溯到对应来源', () => {
  const dir = setupDir()
  try {
    const result = registerOrigins(dir, [
      {
        sourceName: 'old-a.md',
        sections: [
          { title: '项目背景', body: 'VR 项目。' },
          { title: '命令', body: 'npm run dev' },
        ],
      },
      {
        sourceName: 'old-b.md',
        sections: [{ title: '下一步', body: '继续迭代。' }],
      },
    ])
    assert.equal(result.ok, true)
    assert.equal(result.registered, 3)
    assert.equal(listOrigins(dir).length, 2)

    const fp = entryFingerprint('项目背景', 'VR 项目。')
    assert.equal(isEntryImported(dir, '项目背景', fp), true)
    const hit = lookupEntry(dir, '项目背景', fp)
    assert.equal(hit.sourceName, 'old-a.md')
    assert.equal(hit.revoked, false)
    assert.equal(hit.entry.fingerprint, fp)

    const missing = lookupEntry(dir, '不存在', entryFingerprint('不存在', 'x'))
    assert.equal(missing, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重复登记：同批内容再登记不堆积条目，新增数为 0', () => {
  const dir = setupDir()
  try {
    const batch = [
      {
        sourceName: 'old-a.md',
        sections: [
          { title: '项目背景', body: 'VR 项目。' },
          { title: '命令', body: 'npm run dev' },
        ],
      },
    ]
    const first = registerOrigins(dir, batch)
    assert.equal(first.registered, 2)
    const second = registerOrigins(dir, batch)
    assert.equal(second.registered, 0)
    assert.equal(listOrigins(dir).length, 1)
    assert.equal(listOrigins(dir)[0].entries.length, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('撤销来源：撤销后不再算已导入，但条目仍可回溯；重新登记恢复有效', () => {
  const dir = setupDir()
  try {
    const registered = registerOrigins(dir, [
      { sourceName: 'old-a.md', sections: [{ title: '项目背景', body: 'VR 项目。' }] },
    ])
    const sourceId = registered.sources[0].sourceId
    const fp = entryFingerprint('项目背景', 'VR 项目。')

    const revoked = revokeOrigin(dir, sourceId)
    assert.equal(revoked.ok, true)
    assert.equal(revoked.source.revoked, true)
    assert.equal(isEntryImported(dir, '项目背景', fp), false, '撤销后条目不算已导入')

    const traced = lookupEntry(dir, '项目背景', fp)
    assert.equal(traced.sourceName, 'old-a.md', '撤销后仍能识别回该来源')
    assert.equal(traced.revoked, true)
    assert.equal(listOrigins(dir).length, 0, '默认列表不含已撤销来源')
    assert.equal(listOrigins(dir, { includeRevoked: true }).length, 1)

    const again = registerOrigins(dir, [
      { sourceName: 'old-a.md', sections: [{ title: '项目背景', body: 'VR 项目。' }] },
    ])
    assert.equal(again.registered, 0)
    assert.equal(isEntryImported(dir, '项目背景', fp), true, '重新登记后恢复有效')

    const notFound = revokeOrigin(dir, 'no-such-id')
    assert.equal(notFound.ok, false)
    assert.equal(notFound.code, 'NOT_FOUND')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('登记文件损坏时按空列表处理；主文件损坏回退 .bak', () => {
  const dir = setupDir()
  try {
    registerOrigins(dir, [
      { sourceName: 'old-a.md', sections: [{ title: '背景', body: '内容。' }] },
    ])
    // 第二次正常写入会把主文件备份为 .bak。
    registerOrigins(dir, [
      { sourceName: 'old-b.md', sections: [{ title: '下一步', body: '继续。' }] },
    ])

    writeFileSync(join(dir, '.projectmemory', 'import-origins.json'), '{ broken primary', 'utf8')
    const recovered = readOrigins(dir)
    assert.equal(recovered.ok, true)
    assert.equal(recovered.recovered, true)
    assert.equal(recovered.sources.length, 1)
    assert.equal(recovered.sources[0].sourceName, 'old-a.md')

    // 主文件与备份都损坏时，按空列表处理。
    writeFileSync(join(dir, '.projectmemory', 'import-origins.json.bak'), '{ bad backup', 'utf8')
    const broken = readOrigins(dir)
    assert.equal(broken.ok, false)
    assert.deepEqual(broken.sources, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
