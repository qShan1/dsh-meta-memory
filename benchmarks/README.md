# 重构基准与兼容记录（1.0.0 → 1.0.1 多文件内核）

所有数据均为本机实测（Windows，Node v22.23.2），可由 `scripts/bench.mjs` 复现：

```sh
node --expose-gc scripts/bench.mjs --layout legacy --sections 40
node --expose-gc scripts/bench.mjs --layout multi  --sections 40
node --expose-gc scripts/bench.mjs --layout legacy --sections 200
node --expose-gc scripts/bench.mjs --layout multi  --sections 200
```

fixture 40 条 = 9673 字符，200 条 = 52173 字符。基线文件 `baseline-1.0.0*.json` 由重构前旧内核（提交 `ff965d5`，单文件）生成；旧内核没有多文件布局，因此 `multi` 的对照是同样内容规模下的旧单文件基线。

## 耗时与内存

单位 ms（中位数）；写入 `writeUpsert` 为单次 upsert 完成耗时。

| 指标 | 40 条 旧单文件 | 40 条 新 legacy | 40 条 新 multi | 200 条 旧单文件 | 200 条 新 legacy | 200 条 新 multi |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| searchHot | 0.09430 | 0.00950 | 0.01442 | 0.45014 | 0.01262 | 0.01547 |
| readHot | 0.00646 | 0.00743 | 0.01136 | 0.00586 | 0.00837 | 0.01488 |
| reviewHot（原 healthHot） | 0.01623 | 0.00624 | 0.01060 | 0.06996 | 0.00785 | 0.01452 |
| searchCold | 0.3720 | 0.3039 | 2.4519 | 1.6397 | 1.2640 | 10.7973 |
| readCold | 0.1912 | 0.1433 | 0.0892 | 0.6634 | 0.6818 | 0.0854 |
| reviewCold（原 healthCold） | 0.1895 | 0.2236 | 2.4890 | 0.7596 | 0.8805 | 10.4067 |
| writeUpsert | 1.4757 | 1.3920 | 1.3436 | 2.0833 | 1.9626 | 1.5616 |
| heap (MB) | 4.63 | 4.69 | 4.98 | 4.86 | 4.92 | 5.47 |
| rss (MB) | 37.71 | 38.01 | 45.80 | 38.69 | 38.55 | 53.90 |
| snapshotDelta | 63.8 KB | 72.4 KB | 7.3 KB | 254.3 KB | 268.8 KB | 17.6 KB |

结论（诚实版）：

- 热路径：200 条旧单文件兼容布局检索从 0.450 ms 降到 0.0126 ms，约 **35.7×**（不同轮次在 0.0098–0.0126 ms，即 36–46× 间波动）；待整理检查约 8.9×（1.2.0 起 `healthHot` 更名为 `reviewHot`，代码为 `engine/review.js`）；新多文件布局热检索 0.0155 ms，约 **29.1×**（优化前 0.0335 ms / 13.4×）。100× 只是早期探索性理想值，不作为验收目标：Windows 单次 `statSync` 约 3.6–3.8 µs，每次读取都必须验证入口/目录防止读到旧数据，光验证下限就占掉 4–7 µs；多文件还要额外验证分片目录。性能改按绝对预算验收（200 条分片热读/热搜 ≤5 ms、冷读/冷搜 ≤50 ms、写入 ≤50 ms、heap ≤50 MB），当前实测均在预算内。评审加固后每次读取都会逐个核对已知分片 stat（不再每 256 次才扫一次），200 条 multi 实测 searchHot 1.08 / readHot 1.08 / reviewHot 1.01 ms，仍在 ≤5 ms 预算内；上表保留拆分当时的历史数据（旧列名与 1.2.0 前一致）。
- 冷路径：单条读取 `readCold` 走“只读入口 + 目标分片”的快速定位，多文件 200 条从 12.77 ms 降到 **0.085 ms**（比旧单文件基线 0.663 ms 还快约 7.8×）；legacy 冷检索 200 条 1.64 ms → 1.26 ms。多文件全量 `searchCold`/`reviewCold` 必须读全部 200 个分片，仍约 **10.4–10.8 ms**，比旧单文件冷路径慢，是有意的文件布局代价；未加磁盘索引以免写路径回退和引入派生状态，后续可评估带校验的持久化派生缓存。评审加固后实测 searchCold 9.84 / readCold 0.080 / reviewCold 10.53 ms，仍在 ≤50 ms 预算内。
- 写入：单条 upsert 保持 1.34–1.96 ms（跨进程锁 + 原子替换 + 增量刷新快照），写 40/200 条 multi 不再重读全部分片；评审加固后实测 2.90 ms，仍在 ≤50 ms 预算内。
- 内存：常驻 heap 约 4.7–5.5 MB，RSS 多文件多约 8–15 MB（Node 读取多个文件的缓冲峰值），未引入索引文件或外部依赖；评审加固后实测 heap 5.63 MB，仍在 ≤50 MB 预算内。

## 体积（服务端核心，不含 client.js）

统计方式：UTF-8 字节数；raw 行数为文件换行行数（不含末尾空行）；有效代码行再排除空行与 `//`、`/* */` 注释。

| 指标 | 首次重构前 | 首次重构后（含新增 engine/actions.js） | 变化 |
| --- | ---: | ---: | ---: |
| raw 行 | 1382 | 1780 | +28.8% |
| 非空行 | 1294 | 1658 | +28.1% |
| 有效代码行 | 1175 | 1534 | +30.6% |
| 字节 | 57,271 | 76,738 | +34.0% |

上表是首次多文件重构时的记录。后续 `store.js` 已拆分为 `engine/format.js`（格式/校验/敏感信息）、`engine/fsutil.js`（锁与原子写）、`engine/snapshot.js`（快照与读取）和 `engine/store.js`（迁移与写入），`store.js` 从 689 行降到 317 行（后续加固增至 362 行）；叠加总控目录、`meta_memory_list`、`append` 模式后，当前服务端核心 17 个文件（`index.js`、`engine/` 12 个模块、`plugins/` 3 个模块、`bin/meta-memory-mcp.mjs`，不含 `client.js` 与脚本）合计 raw 2540 行 / 113,661 字节。检索升级 BM25 后实测（200 条 multi）：searchHot 1.07ms、readHot 1.06ms、reviewHot 1.07ms、searchCold 19.79ms、readCold 0.084ms、reviewCold 12.19ms、writeUpsert 3.20ms、heap 5.68MB；热快照下新查询（不复用查询缓存）中位数约 1.37ms，均在绝对预算内。项目不设“核心源码砍半”指标，体积只作结构记录；验收看职责边界、失败路径测试和行为不回退。

多文件存储、迁移日志与回滚、跨进程锁、快照校验、增量刷新、中文倒排索引都是新增代码。本轮完成 `format`/`fsutil`/`snapshot`/`store` 拆分，保留原导出与全部功能/测试；后续整理代码应合并重复辅助逻辑，而不是删功能、错误处理或测试来凑数。

## 兼容性说明

- 工具：`meta_memory_list`（完整目录）/ `meta_memory_search` / `meta_memory_read` / `meta_memory_update`（`upsert` / `append` / `delete`）；`plugins/tools.js` 与 `bin/meta-memory-mcp.mjs` 共用 `engine/actions.js`。1.2.0 起移除 `meta_memory_health`。
- 宿主：DSH Cordis 插件 `apply` 生命周期、注入（接手优先、默认 ≤600 字符）、只读面板路由 `/dsh-meta-memory/api/overview|section` 保持；面板额外返回 `layout`、`shardDir` 与条目的 `file` 字段，供前端显示来源文件。`overview?scope=hub` 返回项目级总控目录（活跃会话与进程内最近项目，默认目录仅已有记忆时列入），`overview?workspace=...` / `section?workspace=...` 进入单项目详情；1.2.0 新增 `/dsh-meta-memory/api/events`（SSE 写入状态）、`/announcements`（本地公告与当前版本）、`/update`（手动检测 npm 版本并尝试刷新远端公告），overview 返回 `review`、`handoffTitle`、`hasProjectFiles`，不再返回 `state/health`；不扫描磁盘。注入的其余条目标题按完整标题截断；接手区超过 400 字符时 `reviewMemory` 报 `handoff_too_long`，注入会截断并提示“整理时保留关键结论，勿直接删”，同时注入与工具说明要求只记面向智能体的执行信息，不写汇报式数据或流水账。混入基准数字、测试计数、提交记录等汇报式内容时 `reviewMemory` 报 `report_like`。`reviewMemory` 只返回待整理 issues，不评分、不注册为模型工具。
- 存储：Markdown 是唯一事实源。根 `PROJECT_MEMORY.md` 保留入口与「接手」区；其余主题在 `.projectmemory/<标题>-<hash>.md`。旧单文件仍可读（`layout: 'legacy'`），首次写入自动迁移，也可调用 `migrateLegacyMemory(root)`；迁移中目标分片冲突或 journal 写入失败会中止且不改原文件。索引与快照只在进程内，可随时重建（`rebuildIndex(root)` / `clearMemoryCache()`），不落盘。
- 敏感信息拦截、单条 8000 字符上限、跨进程锁超时文案、导出/导入 `meta-memory/v2` 格式保持。
- 测试：`node --test test/*.test.mjs` 共 119 项全过，`node scripts/doctor.mjs` 全 PASS；覆盖多文件迁移与重复标题合并、BOM/标题兜底、敏感信息、expectedRevision、快照外部改动即时失效、锁残留回收、临时文件清理、自然排序、导入查重、MCP 只读参数与 revision/错误脱敏、客户端失败路径与错误口径、DSH profile 默认目录隔离与跨平台工作目录键、临时 profile 安装/卸载/doctor 与失效目录链接清理回归、待整理提示与 Handoff 兼容、SSE 事件流、子智能体三档策略、记忆个性化注入、右上角菜单与状态圆点、公告栏与检测更新接口，以及 CI 中的 doctor 冒烟。
- 版本：`1.2.0`。1.2.0 起健康度模块 `engine/health.js` 改为只读待整理模块 `engine/review.js`；基准脚本中的 `healthHot/healthCold` 同步更名为 `reviewHot/reviewCold`。