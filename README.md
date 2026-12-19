# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目记忆插件。用 Markdown 保存项目上下文，让新会话的智能体快速接手，并在 DSH 侧栏提供可查看、可配置的面板。

已发布到 npm：[`dsh-meta-memory`](https://www.npmjs.com/package/dsh-meta-memory)。

## 功能

- **多文件 Markdown**：`PROJECT_MEMORY.md` 保存入口和「接手」区，主题详情放在 `.projectmemory/` 的独立分片中，可直接阅读和版本管理。
- **短提示注入**：默认注入不超过 600 字符的接手提示，提示里注明规则以 `AGENTS.md` 为准；项目级记忆场景可调整记录重点，其余内容由智能体按需检索。
- **规则文件只读展示**：面板设置页读取并展示全局 `~/.dsh/AGENTS.md`（或 `$DSH_HOME/AGENTS.md`）与当前项目 `<项目>/AGENTS.md` 的状态、路径和内容；只读，不修改规则文件，也不列出 `~/.dsh/agents/*.md` 子智能体定义。
- **智能体工具**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`，可选的 `meta_memory_habit`，以及需要用户审批的 `meta_memory_settings`（查看或修改插件设置、预览用户习惯）。
- **面板**：侧栏总控列出 DSH 工作区项目，支持概览、接手区、目录分类浏览和设置；可调整注入、工具、注入预算、记忆瘦身上限、项目记忆开关与场景、界面语言、动效，以及可选的「自动累积用户习惯」和「自进化」。外观与界面偏好按项目路径保存在浏览器，项目设置保存在项目内 `.projectmemory/settings.json`，都不读写全局默认偏好；界面语言与 DSH 全局语言设置同步（设置页提供中文 / English 切换）。
- **赞赏支持**：设置页最底部有一行默认折叠的「赞赏支持」，展开后显示低饱和暖色卡片与微信、支付宝赞赏二维码，不打扰主要设置项。
- **项目开关与初始化**：每个项目可单独启用或关闭元记忆；关闭后该项目不再注入记忆提示，也不影响其他项目。空项目可在概览页或设置页一键写入最小 `PROJECT_MEMORY.md` 接手模板，已有记忆不会被覆盖。
- **新会话引导**：首次打开缺记忆且未关闭元记忆的项目的空白新会话时，在右上角「元记忆」按钮旁提示是否为该项目开启元记忆，可直接跳转到项目设置页；每个项目的提示记录按项目路径记在本地浏览器。
- **其他**：MCP 桥、JSON 导入导出；零依赖、无后台任务、不轮询、不联网。

## 安装

要求 DSH `0.3.0-rc.2+`、Node.js 20+。插件包名为 `dsh-meta-memory`。

### 在 DSH 中安装（推荐）

侧栏打开 **插件 → 添加插件**，输入 `dsh-meta-memory`，安装后按提示启用并完全重启 DSH。命令行等价：

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

将 `desktop` 换成你正在使用的 profile。升级时在插件页卸载后重新安装，或重新执行添加命令；卸载可执行 `dsh plugin --profile desktop remove dsh-meta-memory`。

### 本地源码安装

从仓库目录安装到本机 profile：

```sh
node scripts/install.mjs
node scripts/doctor.mjs
```

Windows 也可双击 `install.bat`。安装或升级后需要完全重启 DSH。本地源码卸载执行 `node scripts/uninstall.mjs`。

> 从本地源码切换到 npm 包：先执行 `node scripts/uninstall.mjs`，并确认 profile 的 `node_modules\dsh-meta-memory` 链接已移除，再到 DSH 插件页按包名安装。如果安装时报 `EPERM ... dsh-meta-memory_tmp_...`，通常就是旧的本地 Junction 残留，删除这个链接（不要删仓库源码）后点重试即可。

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

项目级设置写入 `.projectmemory/settings.json`，可选字段与默认值：

```json
{
  "version": 1,
  "enabled": true,
  "scene": "general",
  "customGuidance": ""
}
```

「接手」区建议不超过 400 字符，只放当前目标、约束和下一步；长期细节写成主题分片。

## 使用

- 新会话会自动看到接手提示；需要细节时，智能体用 `meta_memory_search`、`meta_memory_read` 或 `meta_memory_list` 查找。
- `meta_memory_update` 支持 `upsert`、`append`、`delete`，可用 `expectedRevision` 避免覆盖别人的修改。
- `meta_memory_health` 只读检查接手区、重复内容、汇报式内容和敏感信息，不会自动改文件。
- `meta_memory_settings` 用于查看或修改插件设置和预览用户习惯。每次调用都会先通过 DSH 用户确认卡明确询问（选项为「允许一次」/「拒绝」），展示要操作的字段和修改前后值；只有选择「允许一次」才执行，拒绝、关闭、取消或没有确认界面时不会读取或修改设置。普通记忆工具不需要这层确认。
- 面板的记忆内容只读查看；设置页保存的插件配置实时生效。界面偏好（强调色、密度、默认页、动效开关）按当前项目路径保存到浏览器本地存储，不同项目互不影响。界面语言在设置页切换后会同步 DSH 全局语言设置并立即生效。
- 设置页底部默认折叠「赞赏支持」，展开后可查看微信与支付宝赞赏二维码；两张二维码已内联到前端文件，无需联网加载。
- 项目设置保存在项目内 `.projectmemory/settings.json`，包含 `enabled`（是否为此项目启用元记忆，默认 `true`）、`scene` 与 `customGuidance`，跟随项目文件一起管理，不参与记忆检索或快照；`enabled` 关闭后该项目注入整段跳过，不影响其他项目。
- 「记忆场景」可选 `general`（通用）、`dev`（开发）、`chat`（聊天）、`custom`（自定义），默认 `general`；`custom` 可填写最多 240 字的自定义记录重点，留空时回退通用场景。场景只调整注入提示里让智能体记录的重点以及空项目的复制提示，不改变记忆文件格式和工具。
- 空项目（尚无 `PROJECT_MEMORY.md`）可在概览页缺记忆引导或设置页点击「初始化项目记忆」创建最小接手模板（`- 目标` 与 `- 下一步` 占位）；已有记忆时接口返回 409，不会覆盖。
- 侧栏总控的项目列表显示「元记忆已关闭」徽标与非通用场景标签，并可按「已关闭元记忆」筛选；点进项目可查看或修改该项目的项目设置。
- 首次在缺 `PROJECT_MEMORY.md` 且未关闭元记忆的项目里新建空白会话时，右上角「元记忆」按钮旁会弹出引导，可点击「去项目设置」直接进入该项目的设置页，或点「暂不」关闭；每个项目只提示一次，提示记录按项目路径保存在本地浏览器。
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

除 `enabled`、`httpApi` 外，其余选项可在面板设置或 DSH 设置中修改并实时生效。记忆场景与自定义记录重点是项目级设置，保存在 `<项目>/.projectmemory/settings.json`，不通过全局插件配置或 `meta_memory_settings` 修改。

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

替换赞赏码：把微信、支付宝二维码图片放到 `assets/reward-qr-wechat.jpg` 与 `assets/reward-qr-alipay.jpg` 后运行 `node scripts/embed-support-qr.mjs`（也可按顺序传入两张图片路径，支持 png/jpg/webp/svg），脚本会把图片内联进 `client.js`。

版本记录见 `CHANGELOG.md`。MIT 许可，第三方说明见 `THIRD_PARTY_NOTICES.md`。