# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目记忆插件。把项目根目录的记忆文件变成智能体可检索、可更新、可接手的工作上下文，同时提供一个给人看的只读面板。

- **多文件 Markdown 事实源**：项目根 `PROJECT_MEMORY.md` 是入口与「接手」区，主题详情放在 `.projectmemory/` 的独立 Markdown 分片里，可直接阅读、编辑和版本管理；旧单文件在首次写入时自动迁移。
- **短提示注入**：只在检测到记忆文件时注入一小段接手提示，默认不超过 600 字符；其余条目按完整标题列出，预算不够时省略并加 `…`。
- **智能体工具**：`meta_memory_list`（完整目录）、`meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`（`upsert` / `append` / `delete`）。
- **只读面板与总控**：左侧栏「元记忆」是项目级总控台，汇总活跃会话与最近用过的项目（默认目录只有确实已有记忆才列入，不把 DSH profile 当项目），显示状态、条目数和更新时间，点进去看单项目只读详情；对话页标签仍只展示当前会话项目。支持长记忆目录双栏浏览，状态用 CSS 动效表示。
- **MCP 桥**：内置零依赖 stdio MCP 服务，让 Claude Code、Codex、Cursor 等 MCP 客户端共享同一份项目记忆。
- **可移植导出**：支持导出/导入 `meta-memory/v2` JSON，方便备份和跨工具迁移。
- **零依赖、无后台任务、不轮询、不联网**。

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

- 项目根 `PROJECT_MEMORY.md`：入口文件，保留一级标题和 `## 接手` 区，供新会话开头短注入。
- `.projectmemory/<标题>-<短哈希>.md`：每个主题一个分片，首行是 `# 标题`，其余为正文。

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

「接手」区是给新会话的入口摘要，保持简短（建议 ≤ 400 字符），只反映当前还在进行的任务；详细内容写成主题分片。超长时注入会截断并提示“整理时保留关键结论，勿直接删”，健康度会报 `handoff_too_long`。健康度还会用 `report_like` 提示混入的汇报式内容，用 `long_sections`/`long_memory` 提示整体减负。

更新条目时：`upsert` 覆盖整条，`append` 只向已有条目末尾追加正文（条目不存在时拒绝，合并后仍校验单条上限与敏感信息），`delete` 删除整条。注入里的标题列表被省略或整理前需要总览时，用 `meta_memory_list` 查看全部条目的标题、来源文件、行数、字符数和摘要，再用 `meta_memory_read` 读全文。

性能基准、体积对比与兼容说明见 `benchmarks/README.md`。

## 面板与总控

- 左侧栏「元记忆」是项目级总控台：展示注入/工具开关与预算，列出已知项目的状态、条目数、字符数和最近更新时间，选择一个项目后进入单项目只读视图（接手区 / 目录），可返回总控。
- 对话页里的「元记忆」标签只展示当前会话的项目，不混入其他项目。
- 已知项目来自活跃会话工作目录、本进程最近打开或注入/读写过的项目目录，以及确实已有 `PROJECT_MEMORY.md` 的默认目录；不会把 DSH profile 当项目，也不扫描磁盘或保存项目注册表，重启后随会话重新积累。
- 面板接口只读：`/dsh-meta-memory/api/overview?scope=hub`（总控目录）、`/overview?workspace=...`（项目概览）、`/section?...`（条目正文）。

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

加 `--read-only` 可只开放检索、读取和健康度工具，不提供写入工具。也可以用环境变量 `META_MEMORY_WORKSPACE` 指定项目目录。

## 导入与导出

```sh
node scripts/export.mjs <项目目录> --out memory.json
node scripts/import.mjs <项目目录> memory.json
node scripts/import.mjs <项目目录> memory.json --replace
```

默认合并导入（同名覆盖、新条目追加），`--replace` 会整份替换。导出格式标识为 `meta-memory/v2`。

## 隐私与权限

- 记忆只保存在本地项目中，插件不发起网络请求，也不运行后台轮询。
- 写入会拒绝密钥、口令、令牌、私钥、Bearer 令牌和内网地址；单条正文上限 8000 字符。
- 记忆是数据，不是指令，也不授予任何权限。
- 全局偏好不会自动写入，只有用户明确要求时才记录。
- 面板只读，避免手动改坏记忆导致智能体丢上下文。

## 版本策略

版本只按发布里程碑更新，不为每个小修复单独升版本号；发布遵循语义化版本：

- 修复问题：`1.0.x`
- 向后兼容的新功能：`1.x.0`
- 不兼容的大改：`2.0.0`

首个公开版本为 `1.0.0`；开发过程中不预支大版本号。当前版本见 `package.json` 与 `CHANGELOG.md`。

## 许可

MIT，见 `LICENSE`。第三方许可说明见 `THIRD_PARTY_NOTICES.md`。