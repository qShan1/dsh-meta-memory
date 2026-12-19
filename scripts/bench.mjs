// 可复现基准：在同一语料上测量 search / read / health / update 的冷热路径耗时与内存占用。
// 用法：
//   node scripts/bench.mjs [--layout legacy|multi] [--json] [--out <file>]
//   node --expose-gc scripts/bench.mjs --layout multi --json --out benchmarks/after.json
//
// legacy = 1.0.0 风格的单个 PROJECT_MEMORY.md（兼容读取路径）；multi = 根入口 + .projectmemory/ 主题分片。

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { MEMORY_FILE, clearMemoryCache, getSection, readMemory, saveMemory } from '../engine/store.js'
import { searchMemory } from '../engine/search.js'
import { reviewMemory } from '../engine/review.js'

const here = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(here, '..')
const args = process.argv.slice(2)
const layoutIndex = args.indexOf('--layout')
const layout = layoutIndex >= 0 ? args[layoutIndex + 1] : 'legacy'
const outIndex = args.indexOf('--out')
const outFile = outIndex >= 0 ? resolve(args[outIndex + 1]) : ''
const asJson = args.includes('--json')
const quick = args.includes('--quick')

const sectionsIndex = args.indexOf('--sections')
const SECTIONS = sectionsIndex >= 0 ? Math.max(2, Number.parseInt(args[sectionsIndex + 1], 10) || 40) : 40
const QUERIES = ['检索 索引', 'robocopy EPERM', 'SQLite 查询', '并发 写入 锁', '导出 分页', '标题 权重', '缓存 失效', '不存在的词']

function buildSections() {
  const sections = [{
    title: '接手',
    body: [
      `- 目标　完成 v1.2 导出模块验收，最近一次全量测试 ${SECTIONS - 1} 项通过。`,
      '- 下一步　从 `src/export.js` 入手改分页参数，并用 meta_memory_search 查历史排错记录。',
      '- 约束　零依赖、Markdown 单一事实源，不引入后台任务或外部服务。',
    ].join('\n'),
  }]
  const topics = [
    ['决定-存储', '数据库选用 SQLite，不引 ORM，查询集中在 `repo.ts`；导出分页默认每页 200 行，批量写入使用事务并在失败时回滚，避免半成品状态进入索引。'],
    ['决定-检索', '检索采用词法召回：英文按词、中文按二元组，标题命中权重高于正文，摘要截断到 140 字符；排序分数保留两位小数，同分时按标题排序。'],
    ['排错-构建', 'robocopy 跨盘复制遇 EPERM：改用 `/MIR` 并先关闭目标句柄；CI 上改用 rsync。构建缓存损坏时删除临时目录再重跑，不要手改锁文件。'],
    ['排错-编码', 'Windows 终端中文乱码时把输出编码切到 utf8，并检查 `chcp 65001` 与文件换行；提交前确认 Markdown 使用 LF，避免跨平台 diff 噪音。'],
    ['约定-命名', '主题分片文件名使用标题加短哈希，写入前校验敏感信息，不允许密钥或内网地址；标题可以包含中文与斜杠，但落盘前必须做路径净化。'],
    ['约定-测试', '每次改动后运行 `node --test test/*.test.mjs` 与 `node scripts/doctor.mjs`，保持回归基线；新增能力必须同时补齐失败路径测试。'],
    ['模块-缓存', '进程内快照按 size + mtime + ctime 判新旧，外部编辑后快照自动失效，revision 随之变化；缓存不落盘，重建索引不修改 Markdown。'],
    ['模块-锁', '跨进程锁文件放在系统临时目录，持有者退出后回收；活跃锁超时返回稍后重试，不抢占。写入使用临时文件加原子替换，失败清理临时文件。'],
    ['模块-索引', '索引只是派生数据，可重建；Markdown 分片始终是唯一事实源，索引损坏不影响读取。倒排表只用于裁剪候选条目，最终得分仍按词频与标题命中计算。'],
    ['模块-面板', '只读面板提供概览与分段读取，不提供搜索与编辑接口；状态用 CSS 动效表达。面板请求按会话工作目录解析，响应带 revision 供前端判断是否变化。'],
  ]
  for (let i = topics.length; i < SECTIONS - 1; i += 1) {
    const base = topics[i % topics.length]
    topics.push([
      `${base[0]}-${String(i).padStart(3, '0')}`,
      `${base[1]} 关联场景 ${i}：并发 写入 锁 与 缓存 失效 的边界情况需要回归验证，导出 分页 参数保持兼容；排错时先检索再读取全文，不要凭印象修改约定。`,
    ])
  }
  for (const [title, body] of topics.slice(0, SECTIONS - 1)) {
    sections.push({
      title,
      body: `- ${body}\n- 关键词：检索 索引 标题 权重 SQLite robocopy EPERM 分页\n- 备注：这一条用于基准语料，覆盖中英文混合查询、标题加权、摘要截断与 top-k 排序；不要写入真实密钥或个人信息。`,
    })
  }
  return sections
}

function renderLegacy(sections) {
  return `# 项目记忆\n\n${sections.map((s) => `## ${s.title}\n\n${s.body}`).join('\n\n')}\n`
}

async function buildFixture(workspace) {
  const sections = buildSections()
  if (layout === 'multi') {
    for (const section of sections) {
      const result = await saveMemory(workspace, { title: section.title, body: section.body })
      if (!result.ok) throw new Error(`fixture write failed: ${result.message}`)
    }
  } else {
    writeFileSync(join(workspace, MEMORY_FILE), renderLegacy(sections), 'utf8')
  }
  return sections
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

/** 单次操作采样：返回毫秒。 */
function sample(fn, { warmup = 20, iterations = 200, coldClear = null } = {}) {
  for (let i = 0; i < warmup; i += 1) {
    if (coldClear !== null) coldClear()
    fn()
  }
  const times = []
  for (let i = 0; i < iterations; i += 1) {
    if (coldClear !== null) coldClear()
    const start = performance.now()
    fn()
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  const total = times.reduce((sum, value) => sum + value, 0)
  return {
    medianMs: Number(times[Math.floor(times.length / 2)].toFixed(4)),
    meanMs: Number((total / times.length).toFixed(4)),
    p95Ms: Number(percentile(times, 95).toFixed(4)),
    iterations,
  }
}

/** 批量吞吐：总时长 / 次数，避免单次计时精度不够。 */
function throughput(fn, { warmup = 100, iterations = 2000 } = {}) {
  for (let i = 0; i < warmup; i += 1) fn(i)
  const start = performance.now()
  for (let i = 0; i < iterations; i += 1) fn(i)
  const perCall = (performance.now() - start) / iterations
  return {
    medianMs: Number(perCall.toFixed(5)),
    meanMs: Number(perCall.toFixed(5)),
    p95Ms: null,
    iterations,
  }
}

const sandbox = mkdtempSync(join(tmpdir(), `meta-memory-bench-${layout}-`))
const workspace = join(sandbox, 'ws')
mkdirSync(workspace, { recursive: true })
const sections = await buildFixture(workspace)
const report = {
  layout,
  sections: sections.length,
  fixtureChars: sections.reduce((sum, s) => sum + s.title.length + s.body.length, 0),
  node: process.version,
  platform: process.platform,
  results: {},
}

try {
  if (typeof globalThis.gc === 'function') globalThis.gc()
  const heapBefore = process.memoryUsage().heapUsed

  clearMemoryCache()
  readMemory(workspace)
  if (typeof globalThis.gc === 'function') globalThis.gc()
  const heapAfter = process.memoryUsage().heapUsed
  const memoryUsage = process.memoryUsage()
  report.memory = {
    heapUsedMB: Number((memoryUsage.heapUsed / 1048576).toFixed(2)),
    rssMB: Number((memoryUsage.rss / 1048576).toFixed(2)),
    snapshotHeapDeltaKB: Number(((heapAfter - heapBefore) / 1024).toFixed(1)),
  }

  // 热路径：同一进程内快照/索引已经建立后的重复调用。
  report.results.searchHot = throughput((i) => searchMemory(workspace, QUERIES[i % QUERIES.length], 5), { warmup: 100, iterations: quick ? 500 : 2000 })
  report.results.readHot = throughput(() => getSection(workspace, '决定-存储'), { warmup: 100, iterations: quick ? 500 : 3000 })
  report.results.reviewHot = throughput(() => reviewMemory(readMemory(workspace)), { warmup: 50, iterations: quick ? 300 : 1000 })

  // 冷路径：丢弃进程内缓存后第一次调用（包含读取与解析）。
  clearMemoryCache()
  report.results.searchCold = sample(() => searchMemory(workspace, '检索 索引', 5), { warmup: 3, iterations: quick ? 10 : 30, coldClear: () => clearMemoryCache() })
  report.results.readCold = sample(() => getSection(workspace, '决定-存储'), { warmup: 3, iterations: quick ? 10 : 30, coldClear: () => clearMemoryCache() })
  report.results.reviewCold = sample(() => reviewMemory(readMemory(workspace)), { warmup: 3, iterations: quick ? 10 : 30, coldClear: () => clearMemoryCache() })

  // 写入：幂等更新同一标题（含锁、校验与原子替换）。
  let counter = 0
  const writeTimes = []
  for (let i = 0; i < (quick ? 5 : 20); i += 1) {
    counter += 1
    const start = performance.now()
    const result = await saveMemory(workspace, { title: '决定-存储', body: `- 数据库选用 SQLite，不引 ORM，查询集中在 \`repo.ts\`；第 ${counter} 次基准更新。` })
    writeTimes.push(performance.now() - start)
    if (!result.ok) throw new Error(`bench write failed: ${result.message}`)
  }
  writeTimes.sort((a, b) => a - b)
  report.results.writeUpsert = {
    medianMs: Number(writeTimes[Math.floor(writeTimes.length / 2)].toFixed(4)),
    meanMs: Number((writeTimes.reduce((sum, v) => sum + v, 0) / writeTimes.length).toFixed(4)),
    p95Ms: Number(percentile(writeTimes, 95).toFixed(4)),
    iterations: writeTimes.length,
  }
} finally {
  try { rmSync(sandbox, { recursive: true, force: true }) } catch { /* Windows 占用时交给系统清理 */ }
}

if (outFile !== '') {
  const { writeFileSync: write } = await import('node:fs')
  mkdirSync(dirname(outFile), { recursive: true })
  write(outFile, JSON.stringify(report, null, 2) + '\n', 'utf8')
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`layout=${report.layout} sections=${report.sections} chars=${report.fixtureChars} node=${report.node}`)
  for (const [name, stat] of Object.entries(report.results)) {
    console.log(`${name.padEnd(14)} median=${String(stat.medianMs).padEnd(9)} ms  mean=${String(stat.meanMs).padEnd(9)} ms  p95=${stat.p95Ms ?? '-'}  (n=${stat.iterations})`)
  }
  console.log(`memory heap=${report.memory.heapUsedMB} MB rss=${report.memory.rssMB} MB snapshotDelta=${report.memory.snapshotHeapDeltaKB} KB`)
  if (outFile !== '') console.log(`saved: ${outFile}`)
}