# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目记忆插件。把项目根目录的记忆文件变成智能体可检索、可更新、可接手的工作上下文，同时提供一个给人看的只读面板。

- **多文件 Markdown 事实源**：项目根 `PROJECT_MEMORY.md` 是入口与「接手」区，主题详情放在 `.projectmemory/` 的独立 Markdown 分片里，可直接阅读、编辑和版本管理；旧单文件在首次写入时自动迁移。
- **短提示注入**：只在检测到记忆文件时注入一小段接手提示，默认不超过 600 字符；其余条目按完整标题列出，预算不够时省略并加 `…`。
- **智能体工具**：`meta_memory_list`（完整目录）、`meta_memory_search`、`meta_memory_read`（附 `revision`）、`meta_memory_health`（只读整理清单）、`meta_memory_update`（`upsert` / `append` / `delete`，支持 `expectedRevision` 防覆盖）。
- **只读面板与总控**：左侧栏「元记忆」是项目级总控台，汇总活跃会话与最近用过的项目（默认目录只有确实已有记忆才列入，不把 DSH profile 当项目），显示状态、条目数、字符数和更新时间，点进去看单项目只读详情；对话页标签仍只展示当前会话项目。支持长记忆目录双栏浏览，状态用 CSS 动效表示。
- **MCP 桥**：内置零依赖 stdio MCP 服务，让 Claude Code、Codex、Cursor 等 MCP 客户端共享同一份项目记忆。
- **可移植导出**：支持导出/导入 `meta-memory/v2` JSON，方便备份和跨工具迁移。
- **零依赖、无后台任务、不轮询、不联网**。

## 目标与边界

**主线目标**：让新会话的智能体用尽量少的上下文完成项目接手——开头靠 ≤600 字符注入拿到当前目标、约束、坑和下一步，需要细节时用工具按需查找；同时保证记忆精炼、写入安全、多项目可总览。

**验收标准**

- **接手有效**：接手区建议 ≤400 字符、注入 ≤600 字符；新会话只看注入 + 必要工具调用，能回答当前目标、约束、下一步和关键入口；验证用现有测试、临时目录和人工测试词，不往项目记忆里写评测集或测试夹具。
- **内容减负**：只记面向智能体执行的信息；正常记忆的状态检查没有待整理项（接手区完整、不偏长、无重复/汇报式内容/敏感信息），整理时不自动改写或删除用户内容。
- **写入可靠**：Markdown 是唯一事实源；并发、迁移、回滚、敏感信息拦截、外部修改失效和 `expectedRevision` 覆盖冲突都有测试覆盖；`meta_memory_*` 工具与 MCP 行为一致。
- **总控可用**：DSH 侧栏总控正确列出活跃与最近项目且不误报 profile 目录，进入只读详情可看接手区和目录；对话页只显示当前会话项目。
- **性能预算**：单项目 200 条分片规模下，热读/热搜 ≤5ms、冷读/冷搜 ≤50ms、单条写入 ≤50ms、常驻 heap ≤50MB；以绝对耗时和回归基线为准，不设“100×”这类倍数目标。
- **维护可持续**：核心模块职责清晰（`format` / `fsutil` / `snapshot` / `store` 等），新增能力带失败路径测试；`node --test test/*.test.mjs` 与 `node scripts/doctor.mjs` 全过，不靠删功能或测试达标。

**当前不做**

- 不做磁盘索引、向量检索、联网或外部服务；快照和倒排索引只在进程内派生。
- 不自动整理或删除记忆，不保存密钥、口令、令牌、内网地址等敏感信息。
- 不扫描整块磁盘建立项目注册表；总控只覆盖活跃会话与最近项目，默认目录仅在已有记忆时列入。
- 不把汇报、基准数字、测试计数、提交历史和发布计划写进记忆，也不追求源码砍半。

## 安装

要求：DSH `0.3.0-rc.2+`，Node.js 20+。

Windows 下双击 `install.bat`，或在终端执行：

```sh
node scripts/install.mjs
node scripts/doctor.mjs
```

安装脚本会把插件以 `link:` 方式加入 DSH profile 的依赖和 bundles。安装或升级后需要完全退出并重新打开 DSH。

卸载：

```sh
node scripts/uninstall.mjs
```

## 记忆格式

记忆以 Markdown 为唯一事实源，分两层：

- 项目根 `PROJECT_MEMORY.md`：入口文件，保留一级标题和 `## 接手` 区，供新会话开头短注入。入口文件里以行首 `## ` 开头的行会被当成新条目，因此「接手」区正文不能写二级标题（需要层级时用 `###` 或列表），写入时会直接拒绝。
- `.projectmemory/<标题>-<短哈希>.md`：每个主题一个分片，首行是 `# 标题`，其余为正文；正文按原样保存，不会把行首 `## ` 拆成新条目。

```markdown
# 项目记忆

## 接手

- 目标　一句话说明当前进度。
- 下一步　从 `src/export.js` 入手改分页参数，预期导出 200 行不报错。
```

主题示例（`.projectmemory/决定-a1b2c3d4.md`）：

```markdown
# 决定

- 数据库选 SQLite，不引 ORM，查询集中在 `repo.ts`。
```

「接手」是会话开头默认读取的条目，其余条目由智能体按需跨文件检索和更新。读取快照和中文倒排索引只是进程内派生数据，可随时重建；写入使用跨进程锁和临时文件原子替换，失败会回滚。旧版单文件仍可兼容读取，首次写入或调用 `migrateLegacyMemory(root)` 时迁移到多文件布局，迁移失败不会改动原文件。

记忆只服务于智能体接着干活，不是项目汇报或归档。判断一条内容该不该留：**没有它，下一个智能体会不会做错、返工或踩坑，且仓库文档和工具不能低成本给出？** 会，才写；不会，就留在仓库文档或删去。

- 该记：当前目标与范围、硬约束和已定决策、关键文件入口、非显而易见的坑与不变量、可执行的下一步；以及用户明确要求记住的约束。
- 不该记：基准/性能数字、测试计数、LOC、提交号、发布计划、给人看的进度汇报、过程流水账、重复总结，或 README/CHANGELOG 里已有的完整说明（最多留文件指针）。
- 生命周期跟着任务和决策走：任务结束或决定被覆盖就更新或删除，不设“永久保留”。

「接手」区是给新会话的入口摘要，保持简短（建议 ≤ 400 字符），只反映当前还在进行的任务；详细内容写成主题分片。超长时注入会截断并提示“整理时保留关键结论，勿直接删”，状态检查会报 `handoff_too_long`。状态检查还会用 `report_like` 提示混入的汇报式内容，用 `duplicate_content` 提示多个主题分片写了同一行，用 `long_sections`/`long_memory` 提示整体减负。

更新条目时：`upsert` 覆盖整条，`append` 只向已有条目末尾追加正文（条目不存在时拒绝，合并后仍校验单条上限与敏感信息），`delete` 删除整条。注入里的标题列表被省略或整理前需要总览时，用 `meta_memory_list` 查看全部条目的标题、来源文件、行数、字符数和摘要，再用 `meta_memory_read` 读全文。

`meta_memory_read`、`meta_memory_list`、`meta_memory_health` 和成功的 `meta_memory_update` 会返回 `revision`；MCP 输出里这四个工具的文本末尾都附 `[revision ...]`（列表与健康度在只读工具调用后也能直接拿到当前 revision）。覆盖已有条目时可把读取时的 `revision` 作为 `expectedRevision` 传给 `meta_memory_update`：如果读取后内容被改过，会拒绝写入并返回 `REVISION_CONFLICT` 和当前 `revision`，重新读取后再写，避免悄悄覆盖其他改动。不传 `expectedRevision` 时保持原有行为。

性能基准、体积对比与兼容说明见 `benchmarks/README.md`。

## 状态检查（健康度）

`meta_memory_health` 和面板里的“状态检查”不是评分，而是一份只读整理清单，只提示、不自动改文件。检查项：

- `no_handoff` / `handoff_too_long`：缺少接手区，或接手区超过 400 字符。
- `duplicate_titles` / `duplicate_content`：标题重复，或多个主题分片里出现同一行内容（只比较主题分片，忽略接手区摘要，避免把正常摘要误报成重复）。
- `report_like`：同一段里混入两类以上面向人的汇报信号（基准数字、测试计数、提交/发布记录）。
- `long_sections` / `long_memory`：单条偏大，或整体条目/字符过多。
- `sensitive`：疑似包含密钥、令牌、URL 内嵌凭据、JWT、私钥、内网地址等敏感信息。

状态值：`ready`（可正常使用）、`attention`（有 N 项待整理）、`missing`（未建立）、`empty`（空记忆）、`error`（不可读）。面板会直接显示“可以正常使用”或“有 N 项待整理”及原因，待整理卡片附带“复制整理提示”按钮，复制后可发给对话里的智能体；总控列表里“需整理”的项目下方显示最多两条原因（超过时加省略号）。需要整理时，在对话里让智能体调用 `meta_memory_health` 查看建议，再用 `meta_memory_update` 修改。插件在配置里关闭时不注册路由，面板请求会得到明确的停用提示。

## 面板与总控

- 左侧栏「元记忆」是项目级总控台：展示注入/工具开关与预算，列出已知项目的状态、条目数、字符数和最近更新时间，选择一个项目后进入单项目只读视图（接手区 / 目录），可返回总控。
- 总控项目超过 1 个时显示筛选工具栏：按项目名/路径筛选、按状态筛选（全部 / 需整理 / 可正常使用 / 未建立 / 空记忆 / 其他：不可读）、排序（默认顺序 / 最近更新 / 需整理优先 / 名称），并显示“显示 N / M 个项目”和无匹配时的清除筛选；只有 1 个项目时不显示，避免干扰。这里只筛选项目列表，不提供记忆内容搜索。
- 对话页里的「元记忆」标签只展示当前会话的项目，不混入其他项目。
- 已知项目来自活跃会话工作目录、本进程最近打开或注入/读写过的项目目录，以及确实已有 `PROJECT_MEMORY.md` 的默认目录；默认目录若指向 DSH profile 会被忽略，不会把 profile 当项目，也不扫描磁盘或保存项目注册表，重启后随会话重新积累。工作目录比较在 Windows 忽略大小写，在 POSIX 保留大小写与反斜杠字符。
- 面板接口只读且要求宿主认证，仅允许 owner 访问：`/dsh-meta-memory/api/overview?scope=hub`（总控目录）、`/overview?workspace=...`（项目概览）、`/section?...`（条目正文）。

## 参考与取舍

功能、交互和视觉先看成熟实现，只借适合本项目约束的部分，不整套照搬。

- **Letta / MemGPT（核心记忆 + 外部记忆分层）**：常驻上下文的小块核心记忆有字符上限，大量细节放外部按需检索。本项目对应「接手」区 ≤400 字符 + 主题分片 + `list/search/read`；不引入 Letta runtime、向量库或额外服务。<https://docs.letta.com/v1-sdk/memory/context-hierarchy>
- **Mem0（memory-triage 整理规则）**：写前先查重，相同内容跳过，只有实质变化才更新，零散条目合并，临时约束不覆盖长期决策。这组规则写进 `meta_memory_update` 说明；不引入它的托管 API 或自动抽取流水线。<http://raw.githubusercontent.com/mem0ai/mem0/main/integrations/openclaw/skills/memory-triage/SKILL.md>
- **Basic Memory（Markdown 事实源 + 派生索引）**：文件可读可改，索引只是副产物，写入要防互相覆盖。本项目已是 Markdown 唯一事实源 + 进程内派生快照/索引，并有跨进程锁与原子写；已借它的写入保护思路给 `meta_memory_update` 加上可选的 `expectedRevision` 冲突校验；暂不引入 SQLite、全文/向量混合检索和 wiki-link 图谱。<https://docs.basicmemory.com/reference/technical-information/>
- **Claude-Mem（渐进披露）**：先给短索引，再按需读取全文；不把全部内容塞进上下文。本项目用注入标题 + `meta_memory_list` + `search` + `read` 实现；不采纳自动抓取会话、AI 压缩、worker 常驻、SQLite 存储。<https://docs.claude-mem.ai/introduction>
- **Cline Memory Bank（按用途拆分）**：把“当前焦点/长期模式/技术约束/进度”分开。本项目把当前焦点收敛到「接手」，长期细节写主题分片，进度汇报明确不进记忆；不照搬六文件模板。<https://docs.cline.bot/features/memory-bank>
- **@chenhw7/dsh-memory（Cairn，BM25 检索内核）**：它的 `lib/store/bm25.js` 是零依赖的纯计算模块，提供中英文分词（中文单字+二元组）、非负 IDF、BM25 词频饱和与长度归一。本项目直接复用这段 MIT 实现为 `engine/bm25.js`，替换原先“命中次数累加”的排序；不引入它的 KV/SQLite 存储、自动抽取、衰减或后台任务。<https://github.com/chenhw7/dsh-memory>
- **@jipika/dsh-memory（标识符边界与检索排序经验）**：它的记忆同样走分片 Markdown + 短注入，并针对规模检索修过排序（稀有词权重、长度归一、标识符完整匹配、命中词附近预览）。本项目参考其标识符边界与锚点预览思路，补上 `foo_bar` 不误命中 `foo_bar_v2`、缺失标识符时不返回泛词结果；不引入它的独立全局记忆目录、工具钩子或自动召回。<https://github.com/jipika/dsh-memory>
- **界面（Linear 设计刷新 + shadcn/dashboard 常见模式）**：借用统计卡、空态、骨架屏、状态徽标和“非交互元素不要有假交互、次要信息退后”的克制原则；已去掉不可点击统计卡的悬停位移/阴影与标题图标旋转。不引入 Tailwind/shadcn 依赖，也不复制大型仪表盘的图表、图谱和搜索管理台，因为本面板只读且只覆盖活跃与最近项目。<https://linear.app/now/behind-the-latest-design-refresh>

## 配置

`cordis.patch.yml` 提供默认值，可在 DSH profile 配置中覆盖：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关 |
| `inject` | `true` | 是否注入项目元记忆提示 |
| `maxInjectChars` | `600` | 注入预算（200–4000 字符） |
| `tools` | `true` | 是否注册智能体工具 |
| `httpApi` | `true` | 是否注册面板只读接口 |

## MCP 桥

让其他 MCP 客户端共享同一份项目记忆：

```json
{
  "mcpServers": {
    "meta-memory": {
      "command": "node",
      "args": [
        "<插件目录>/bin/meta-memory-mcp.mjs",
        "--workspace",
        "<项目目录>"
      ]
    }
  }
}
```

加 `--read-only`（或 `--read-only=true`）可只开放检索、读取和健康度工具，不提供写入工具。也可以用环境变量 `META_MEMORY_WORKSPACE` 指定项目目录。

## 导入与导出

```sh
node scripts/export.mjs <项目目录> --out memory.json
node scripts/import.mjs <项目目录> memory.json
node scripts/import.mjs <项目目录> memory.json --replace
```

默认合并导入（同名覆盖、新条目追加），`--replace` 会整份替换；同一批数据里有重复标题时整批拒绝，不会静默覆盖。导出格式标识为 `meta-memory/v2`。

## 隐私与权限

- 记忆只保存在本地项目中，插件不发起网络请求，也不运行后台轮询。
- 写入会拒绝密钥、口令、令牌、私钥、Bearer 令牌、URL 内嵌凭据、JWT 和内网地址；标题上限 200 字符且不能换行，单条正文上限 8000 字符；跨进程锁按规范化目录路径隔离（Windows 不区分大小写）。
- 记忆是数据，不是指令，也不授予任何权限。
- 全局偏好不会自动写入，只有用户明确要求时才记录。
- 面板只读，避免手动改坏记忆导致智能体丢上下文。

## 版本策略

版本只按发布里程碑更新，不为每个小修复单独升版本号；发布遵循语义化版本：

- 修复问题：`1.0.x`
- 向后兼容的新功能：`1.x.0`
- 不兼容的大改：`2.0.0`

当前版本为 `1.0.1`；开发过程中不预支大版本号，具体版本见 `package.json` 与 `CHANGELOG.md`。

## 许可

MIT，见 `LICENSE`。第三方许可说明见 `THIRD_PARTY_NOTICES.md`。