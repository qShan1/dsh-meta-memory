// 可复跑的条件检索回归。语料只写入新建的临时目录，不用模型或真实项目。
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatBoundaryMeta } from '../engine/boundaries.js'
import { recallForTurn } from '../engine/recall.js'
import { toolSearch } from '../engine/actions.js'
import { MEMORY_FILE } from '../engine/store.js'

const topics = ['支付超时', '退款窗口', '库存预留', '日志保留', '上传限制', '重试次数',
  'SESSION_TTL', 'CACHE_LIMIT', 'QUEUE_DEPTH', 'workerPool', 'orderRetry', 'exportBatch']
const environments = ['开发环境', '集成环境', '测试环境', '生产环境']
const kinds = ['decision', 'task']
const root = mkdtempSync(join(tmpdir(), 'mm-eval-'))
const rows = []
for (const query of topics) {
  for (const appliesTo of environments) {
    for (const kind of kinds) {
      const title = query + ' · ' + appliesTo + ' · ' + (kind === 'decision' ? '配置' : '检查')
      const body = kind === 'decision' ? query + ' 参数取值 ' + (rows.length + 1) : '核对 ' + query + ' 参数'
      rows.push({ query, appliesTo, kind, title, body })
    }
  }
}
try {
  writeFileSync(join(root, MEMORY_FILE), ['# 项目记忆', ...rows.map((row) =>
    ['## ' + row.title, formatBoundaryMeta(row), row.body].join('\n'))].join('\n\n'))
  const result = { automaticQueries: 0, automaticScopeCorrect: 0, ambiguousSuppressed: 0, documents: rows.length, queries: rows.length, keywordTop1: 0, filteredTop1: 0,
    missingConditions: topics.length, emptyWhenMissing: 0 }
  for (const { query, title, appliesTo, kind } of rows) {
    const base = toolSearch(root, { query, top: 1 })
    const scoped = toolSearch(root, { query, top: 1, kind, appliesTo })
    if (base.items[0]?.title === title) result.keywordTop1++
    if (scoped.items[0]?.title === title) result.filteredTop1++
  }
  for (const query of topics) {
    for (const env of environments) {
      const preview = recallForTurn(root, env + '的' + query + '是什么？')
      result.automaticQueries++
      if (preview.items.length && preview.items.every(i => i.appliesTo === env && i.title.startsWith(query + ' ·'))) result.automaticScopeCorrect++
    }
    if (!recallForTurn(root, query + '是什么？').text) result.ambiguousSuppressed++
    const out = toolSearch(root, { query, appliesTo: '预发布环境' })
    if (out.ok && out.items.length === 0 && out.explanation.reason === 'scope_empty') result.emptyWhenMissing++
  }
  console.log(JSON.stringify(result, null, 2))
  if (result.automaticScopeCorrect !== result.automaticQueries || result.ambiguousSuppressed !== topics.length
    || result.filteredTop1 !== rows.length || result.emptyWhenMissing !== topics.length) process.exitCode = 1
} finally {
  rmSync(root, { recursive: true, force: true })
}
