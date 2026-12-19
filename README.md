# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目记忆插件。用 Markdown 保存项目上下文，让新会话的智能体快速接手，并在 DSH 侧栏提供可查看、可配置的面板。

## 功能

- **多文件 Markdown**：`PROJECT_MEMORY.md` 保存入口和「接手」区，主题详情放在 `.projectmemory/` 的独立分片中，可直接阅读和版本管理。
- **短提示注入**：默认注入不超过 600 字符的接手提示，提示里注明规则以 `AGENTS.md` 为准；可用记忆场景切换记录重点，其余内容由智能体按需检索。
- **规则文件只读展示**：面板设置页读取并展示全局 `~/.dsh/AGENTS.md`（或 `$DSH_HOME/AGENTS.md`）与当前项目 `<项目>/AGENTS.md` 的状态、路径和内容；只读，不修改规则文件，也不列出 `~/.dsh/agents/*.md` 子智能体定义。
- **智能体工具**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`，可选的 `meta_memory_habit`，以及需要用户审批的 `meta_memory_settings`（查看或修改插件设置、预览用户习惯）。
- **面板**：侧栏总控列出 DSH 工作区项目，支持概览、接手区、目录分类浏览和设置；可调整注入、工具、注入预算、记忆瘦身上限、记忆场景、动效，以及可选的「自动累积用户习惯」和「自进化」。外观与界面偏好按项目路径单独保存，不读写全局默认偏好。
- **其他**：MCP 桥、JSON 导入导出；零依赖、无后台任务、不轮询、不联网。

## 安装

要求 DSH `0.3.0-rc.2+`、Node.js 20+。

```sh
node scripts/install.mjs
node scripts/doctor.mjs
```

Windows 也可双击 `install.bat`。安装或升级后需要完全重启 DSH。卸载执行 `node scripts/uninstall.mjs`。

## 记忆格式

```markdown
# 项目记忆

## 接手

- 目标　一句话说明当前进度。
- 下一步　从 `src/export.js` 入手修改分页参数。
```

主题写入 `.projectmemory/<标题>-<短哈希>.md`：

```markdown
# 决定

- 数据库选 SQLite，不引 ORM，查询集中在 `repo.ts`。
```

「接手」区建议不超过 400 字符，只放当前目标、约束和下一步；长期细节写成主题分片。

## 使用

- 新会话会自动看到接手提示；需要细节时，智能体用 `meta_memory_search`、`meta_memory_read` 或 `meta_memory_list` 查找。
- `meta_memory_update` 支持 `upsert`、`append`、`delete`，可用 `expectedRevision` 避免覆盖别人的修改。
- `meta_memory_health` 只读检查接手区、重复内容、汇报式内容和敏感信息，不会自动改文件。
- `meta_memory_settings` 用于查看或修改插件设置和预览用户习惯。每次调用都会先通过 DSH 用户确认卡明确询问（选项为「允许一次」/「拒绝」），展示要操作的字段和修改前后值；只有选择「允许一次」才执行，拒绝、关闭、取消或没有确认界面时不会读取或修改设置。普通记忆工具不需要这层确认。
- 面板的记忆内容只读查看；设置页保存的插件配置实时生效。界面偏好（强调色、密度、默认页、动效开关）按当前项目路径保存到浏览器本地存储，不同项目互不影响。
- 「记忆场景」可选 `general`（通用）、`dev`（开发）、`chat`（聊天），默认 `general`；只调整注入提示里让智能体记录的重点，不改变记忆文件格式和工具。
- 接手区默认随注入提示显示，长度受 `maxInjectChars` 预算限制（默认 600 字符）；面板里的「接手区」标签页只是只读查看，不计入注入预算。
- 「自动累积用户习惯」开启后，智能体可把稳定的跨项目偏好记录到 `~/.dsh/meta-memory/USER_HABITS.md`；「自进化」开启后，注入会提示智能体在发现过时或矛盾内容时主动整理。两者默认关闭。
- 「记忆瘦身上限」默认 `0`（不限制/关闭）；设为正数后，项目记忆总字符超过该值时，注入和 `meta_memory_health` 会提示智能体在完成主任务后合并重复、删掉汇报与过时内容并复查，只改记忆文件，不做后台压缩。

## 配置

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关（重载生效） |
| `inject` | `true` | 是否注入项目记忆提示 |
| `maxInjectChars` | `600` | 注入预算，200–4000 字符 |
| `tools` | `true` | 是否启用智能体工具 |
| `httpApi` | `true` | 是否注册面板接口（重载生效） |
| `autoHabits` | `false` | 可选：自动累积跨项目用户习惯 |
| `autoEvolve` | `false` | 可选：提示智能体自行整理过时内容 |
| `memoryLimitChars` | `0` | 可选：记忆瘦身上限；超过时提示智能体整理，`0` 表示不限制（默认关闭） |
| `scene` | `general` | 记忆场景：`general` 通用 / `dev` 开发 / `chat` 聊天，只影响注入提示的记录重点 |

除 `enabled`、`httpApi` 外，其余选项可在面板设置或 DSH 设置中修改并实时生效。

## MCP 与导入导出

MCP 客户端配置：

```json
{
  "mcpServers": {
    "meta-memory": {
      "command": "node",
      "args": ["<插件目录>/bin/meta-memory-mcp.mjs", "--workspace", "<项目目录>"]
    }
  }
}
```

加 `--read-only` 只开放读取与检索工具。也可以用环境变量 `META_MEMORY_WORKSPACE` 指定项目目录。

```sh
node scripts/export.mjs <项目目录> --out memory.json
node scripts/import.mjs <项目目录> memory.json
```

默认合并导入；`--replace` 整份替换。

## 隐私

- 记忆保存在本地，插件不联网、不运行后台轮询。
- 写入拒绝密钥、令牌、私钥、URL 凭据、JWT 和内网地址；标题上限 200 字符，单条正文上限 8000 字符，用户习惯上限 1800 字符。
- 用户习惯默认不写入，只有开启「自动累积用户习惯」后才由智能体按规则记录。

## 开发

```sh
node --test test/*.test.mjs
node scripts/doctor.mjs
```

版本记录见 `CHANGELOG.md`。MIT 许可，第三方说明见 `THIRD_PARTY_NOTICES.md`。