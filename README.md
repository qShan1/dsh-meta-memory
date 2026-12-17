# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目长期记忆插件。把项目根目录的记忆文件变成智能体可检索、可更新、可交接的长期上下文，同时提供一个给人看的只读面板。

- **单文件事实源**：记忆保存在项目根 `PROJECT_MEMORY.md`，是可直接阅读、编辑和版本管理的 Markdown。
- **短提示注入**：只在检测到记忆文件时注入一小段接手提示，默认不超过 600 字符。
- **智能体工具**：`meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`。
- **只读面板**：侧栏入口、主面板、对话页标签和对话页头部入口；支持长记忆目录双栏浏览，状态用 CSS 动效表示。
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

`PROJECT_MEMORY.md` 使用 `## 标题` 分条：

```markdown
# 项目记忆

## 接手

- 目标　一句话说明当前进度。
- 下一步　从 `src/export.js` 入手改分页参数，预期导出 200 行不报错。

## 决定

- 数据库选 SQLite，不引 ORM，查询集中在 `repo.ts`。
```

「接手」是会话开头默认读取的条目，其余条目由智能体按需检索。建议只记录长期有用的结论、决定、约定和下一步，不写流水账。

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