import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finalizeAnnouncementsData, finalizeAnnouncementsFile } from '../scripts/finalize-announcements.mjs'

test('finalizeAnnouncementsData：当前版本公告标题从更新收敛为已发布，且可重复执行', () => {
  const data = {
    schema: 1,
    items: [
      { id: '9.9.9', version: '9.9.9', title: { zh: '元记忆 9.9.9 更新', en: 'Meta Memory 9.9.9 update' }, body: { zh: '正文', en: 'body' } },
      { id: '9.9.8', version: '9.9.8', title: { zh: '元记忆 9.9.8 更新', en: 'Meta Memory 9.9.8 updated' } },
    ],
  }
  const first = finalizeAnnouncementsData(data, '9.9.9')
  assert.deepEqual(first, { found: true, changed: true })
  assert.equal(data.items[0].title.zh, '元记忆 9.9.9 已发布')
  assert.equal(data.items[0].title.en, 'Meta Memory 9.9.9 released')
  assert.equal(data.items[0].body.zh, '正文', '只改标题，不动正文')
  assert.equal(data.items[1].title.zh, '元记忆 9.9.8 更新', '不改其他版本的公告')
  const second = finalizeAnnouncementsData(data, '9.9.9')
  assert.deepEqual(second, { found: true, changed: false })
})

test('finalizeAnnouncementsData：无公告条目（内部维护）与缺字段时不报错', () => {
  assert.deepEqual(finalizeAnnouncementsData({ items: [{ id: '9.9.8', title: { zh: '元记忆 9.9.8 已发布', en: 'released' } }] }, '9.9.9'), { found: false, changed: false })
  assert.deepEqual(finalizeAnnouncementsData({ items: [{ id: '9.9.9' }] }, '9.9.9'), { found: true, changed: false })
  assert.deepEqual(finalizeAnnouncementsData(null, '9.9.9'), { found: false, changed: false })
})

test('finalizeAnnouncementsFile：写入磁盘后保持 JSON 可读，已发布标题不再改写', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mm-announce-'))
  const file = join(dir, 'announcements.json')
  writeFileSync(file, JSON.stringify({ schema: 1, items: [{ id: '9.9.9', version: '9.9.9', title: { zh: '元记忆 9.9.9 更新', en: 'Meta Memory 9.9.9 update' } }] }, null, 2), 'utf8')
  assert.deepEqual(finalizeAnnouncementsFile(file, '9.9.9'), { found: true, changed: true })
  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(parsed.items[0].title.zh, '元记忆 9.9.9 已发布')
  assert.equal(parsed.items[0].title.en, 'Meta Memory 9.9.9 released')
  assert.deepEqual(finalizeAnnouncementsFile(file, '9.9.9'), { found: true, changed: false })
})
