# 元记忆（dsh-meta-memory）

DeepSeek Harness 的项目记忆插件。用 Markdown 保存项目上下文，让新会话的智能体快速接手，并在 DSH 右上角与侧栏提供可查看、可配置的面板。

当前版本：`1.2.0`。已发布到 npm：[`dsh-meta-memory`](https://www.npmjs.com/package/dsh-meta-memory)。

## 功能

- **多文件 Markdown**：`PROJECT_MEMORY.md` 保存入口和「接手」区，主题详情放在 `.projectmemory/` 的独立分片中，可直接阅读和版本管理。英文记忆语言的新项目使用 `## Handoff` 作为接手区标题，读取逻辑同时兼容 `## 接手` 与 `## Handoff`。
- **短提示注入**：默认注入不超过 600 字符的接手提示，提示里注明规则以 `AGENTS.md` 为准；项目级记忆场景、记忆语言、补充规则与记录倾向会一并影响注入，其余内容由智能体按需检索。
- **右上角菜单与状态圆点**：会话右上角「元记忆」按钮改为丝滑下拉菜单，显示当前项目状态，并提供「打开元记忆面板」「沉淀本轮」「记住这条…」等主动沉淀入口（复制对应提示词到剪贴板，粘贴给当前会话的智能体即可）。圆点状态：灰色空心＝未初始化或已关闭，蓝色＝已启用空闲，琥珀旋转环＝正在写入，蓝色对勾短暂显示＝写入成功，低饱和红＝写入失败；写入状态通过本地 SSE `/dsh-meta-memory/api/events` 推送，不轮询。有待整理项时菜单显示数量与「复制整理提示词」按钮。
- **待整理提示**：不再提供健康检查工具、可信度评分或「记忆状态良好」卡片。概览页和总控只在发现待整理项时提示（如缺少接手区、重复标题、内容重复、接手区偏长、汇报式内容、条目过大、整体偏长、疑似敏感信息），并提供「复制整理提示词」；整理提示词让智能体用 `meta_memory_list` / `meta_memory_read` / `meta_memory_update` 逐项整理并复查，不自动执行、不改项目代码，并保持现有记忆语言不变。
- **智能体工具**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_update`，可选的 `meta_memory_habit`，以及需要用户审批的 `meta_memory_settings`（查看或修改插件设置、预览用户习惯）。1.2.0 起移除公开工具 `meta_memory_health`（不兼容变更）。
- **规则文件只读展示**：面板设置页读取并展示全局 `~/.dsh/AGENTS.md`（或 `$DSH_HOME/AGENTS.md`）与当前项目 `<项目>/AGENTS.md` 的状态、路径和内容；只读，不修改规则文件，也不列出 `~/.dsh/agents/*.md` 子智能体定义。
- **插件独立界面语言**：设置页提供「跟随 DSH / 中文 / English」三档，只影响元记忆自己的菜单、面板和设置页，不再调用 DSH 全局语言服务，不会把整个软件切成英文。界面语言、DSH 语言、记忆语言三者互相独立；插件界面语言偏好保存在浏览器本地存储 `dsh-meta-memory:ui-locale`。
- **记忆个性化（项目级）**：设置页可配置记忆语言（跟随对话 / 中文 / English）、补充记忆规则（最多 240 字，所有场景追加）与记录倾向（标准 / 只在明确要求时）。English 只影响之后写入的标题和正文，不自动翻译已有记忆。
- **子智能体记忆策略**：`subagentMode` 可选 `readonly`（默认，只读注入与只读工具，禁止 update / habit / settings）、`off`（不注入且禁用全部元记忆工具）或 `inherit`（和主会话一致，仅在了解并发写入风险时使用）。
- **面板**：侧栏总控列出 DSH 工作区项目，支持按状态/待整理/名称/路径筛选排序、待整理队列、概览、接手区、目录分类浏览和设置；外观与界面偏好按项目路径保存在浏览器，项目设置保存在项目内 `.projectmemory/settings.json`，都不读写全局默认偏好。
- **赞赏支持**：设置页最底部有一行默认折叠的「赞赏支持」，展开后显示低饱和暖色卡片与微信、支付宝赞赏二维码，不打扰主要设置项。
- **项目开关与初始化**：每个项目可单独启用或关闭元记忆；关闭后该项目不再注入记忆提示，也不影响其他项目。空项目可在概览页或设置页一键写入最小 `PROJECT_MEMORY.md` 接手模板，已有记忆不会被覆盖；如果项目里已有其他文件，还提供次要按钮「从项目内容生成初稿」（复制一段让智能体先读项目再写初稿的提示词，不会自动创建或覆盖记忆）。
- **新会话引导**：首次打开缺记忆且未关闭元记忆的项目的空白新会话时，在右上角「元记忆」按钮旁提示是否为该项目开启元记忆，可直接跳转到项目设置页；每个项目的提示记录按项目路径记在本地浏览器，打开右上角菜单也会视为已看。
- **全局设置：公告栏与检测更新**：从侧栏总控进入设置（全局设置）时顶部显示公告栏与当前版本；公告默认读取随包携带的 `announcements.json`，打开设置不联网。只有点击「检测更新」才会调用本机 `/update` 接口，向 npm registry 查询最新版本并尝试刷新 GitHub 上的远端公告（失败时保留本地公告）；有新版本时显示「查看版本页」链接，不自动下载或安装。
- **其他**：MCP 桥、JSON 导入导出；零依赖、无后台任务、不轮询。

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
```

Windows 也可双击 `install.bat`。安装或升级后需要完全重启 DSH。本地源码卸载执行 `node scripts/uninstall.mjs`。

本地源码安装使用目录链接（Windows 为 Junction）。1.2.0 起：

- `uninstall.mjs` 只删除链接本身，不进入、不删除仓库源码；如果链接位置不是目录链接（例如包管理器安装的副本），会保留并给出提示。
- `install.mjs` 遇到指向已不存在旧源码目录的失效旧链接时，会安全清理并重建，不再让 DSH 的包管理器因残留链接报 `EPERM ... dsh-meta-memory_tmp_...`。
- DSH 插件页里的「卸载」不会执行本仓库的 `node scripts/uninstall.mjs`；如果曾在本地源码与包名安装之间切换，先手动执行一次卸载脚本，确认 profile 的 `node_modules/dsh-meta-memory` 链接已不存在，再按包名安装。

## 记忆格式

中文或跟随对话的项目：

```markdown
# 项目记忆

## 接手

- 目标　一句话说明当前进度。
- 下一步　从 `src/export.js` 入手修改分页参数。
```

英文记忆语言的新项目（旧项目保留原有 `## 接手`，可用中文标题更新，不会产生第二个接手区）：

```markdown
# 项目记忆

## Handoff

- Goal: describe the current progress in one line.
- Next: start from `src/export.js` and adjust pagination.
```

主题写入 `.projectmemory/<标题>-<短哈希>.md`：

```markdown
# 决定

- 数据库选 SQLite，不引 ORM，查询集中在 `repo.ts`。
```

项目级设置写入 `.projectmemory/settings.json`，字段与默认值：

```json
{
  "version": 1,
  "enabled": true,
  "scene": "general",
  "customGuidance": "",
  "memoryLanguage": "auto",
  "extraGuidance": "",
  "captureMode": "standard"
}
```

「接手」区建议不超过 400 字符，只放当前目标、约束和下一步；长期细节写成主题分片。

## 使用

- 新会话会自动看到接手提示；需要细节时，智能体用 `meta_memory_search`、`meta_memory_read` 或 `meta_memory_list` 查找。
- `meta_memory_update` 支持 `upsert`、`append`、`delete`，可用 `expectedRevision` 避免覆盖别人的修改。
- 概览页和总控只在有待整理项时提示原因；点击「复制整理提示词」后粘贴到当前项目的对话窗口发送即可。整理由智能体用 `meta_memory_list` / `meta_memory_read` / `meta_memory_update` 完成并复查，不自动写入记忆、不增加注入，也不会改变现有记忆语言。
- 右上角菜单提供「打开元记忆面板」「沉淀本轮」「记住这条…」：
  - 「沉淀本轮」在空白会话里不可用；非空会话点击后复制一段沉淀本轮结论的提示词。
  - 「记住这条…」展开单行输入框，输入要记住的内容后生成并复制一条写入指示，不自动写入记忆。
  - 有待整理项时菜单内出现待整理提示与复制整理提示词按钮。
- `meta_memory_settings` 用于查看或修改插件设置和预览用户习惯。每次调用都会先通过 DSH 用户确认卡明确询问（选项为「允许一次」/「拒绝」），展示要操作的字段和修改前后值；只有选择「允许一次」才执行，拒绝、关闭、取消或没有确认界面时不会读取或修改设置。普通记忆工具不需要这层确认。
- 面板的记忆内容只读查看；设置页保存的插件配置实时生效。界面偏好（强调色、密度、默认页、动效开关）按当前项目路径保存到浏览器本地存储，不同项目互不影响。插件界面语言（跟随 DSH / 中文 / English）同样只保存在本地，不修改 DSH 全局语言。
- 设置页底部默认折叠「赞赏支持」，展开后可查看微信与支付宝赞赏二维码；两张二维码已内联到前端文件，无需联网加载。
- 项目设置保存在项目内 `.projectmemory/settings.json`：
  - `enabled`：是否为此项目启用元记忆，默认 `true`；关闭后该项目注入整段跳过，不影响其他项目。
  - `scene`：`general`（通用）、`dev`（开发）、`chat`（聊天）、`custom`（自定义），默认 `general`；`custom` 可填写最多 240 字的自定义记录重点，留空时回退通用场景。
  - `memoryLanguage`：`auto`（跟随对话）、`zh`（中文）、`en`（English），默认 `auto`；只影响之后写入的标题和正文，不自动翻译已有记忆。
  - `extraGuidance`：补充记忆规则，最多 240 字，所有场景都会追加；例如“只记接口变更，不记 UI 细节”。
  - `captureMode`：`standard`（标准）或 `explicit`（只在明确要求时），默认 `standard`。
- 空项目（尚无 `PROJECT_MEMORY.md`）可在概览页缺记忆引导或设置页点击「初始化项目记忆」创建最小接手模板（`- 目标` 与 `- 下一步` 占位，英文记忆语言使用 `## Handoff` 与英文占位）；已有记忆时接口返回 409，不会覆盖。项目里已有普通文件时，概览页还会显示次要按钮「从项目内容生成初稿」，只复制提示词，不自动写入。
- 侧栏总控的项目列表按项目待整理 issues 与开关派生状态，显示「元记忆已关闭」徽标与非通用场景标签，并可按「已关闭元记忆」筛选；点进项目可查看或修改该项目的项目设置。
- 首次在缺 `PROJECT_MEMORY.md` 且未关闭元记忆的项目里新建空白会话时，右上角「元记忆」按钮旁会弹出引导，可点击「去项目设置」直接进入该项目的设置页，或点「暂不」关闭；每个项目只提示一次，提示记录按项目路径保存在本地浏览器。
- 接手区默认随注入提示显示，长度受 `maxInjectChars` 预算限制（默认 600 字符）；面板里的「接手区」标签页只是只读查看，不计入注入预算。
- 「自动累积用户习惯」开启后，智能体可把稳定的跨项目偏好记录到 `~/.dsh/meta-memory/USER_HABITS.md`；「自进化」开启后，注入会提示智能体在发现过时或矛盾内容时主动用 `meta_memory_list` / `meta_memory_read` 复查并整理。两者默认关闭。
- 「记忆瘦身上限」默认 `0`（不限制/关闭）；设为正数后，项目记忆总字符超过该值时，注入会提示智能体在完成主任务后合并重复、删掉汇报与过时内容并复查，只改记忆文件，不做后台压缩。
- 全局设置的公告栏显示双语文案（跟随元记忆界面语言），列出当前版本、日期与公告正文；点「检测更新」后显示检测中／已是最新版本／发现新版本／检测超时或失败，不自动更新插件。

## 配置

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关（重载生效） |
| `inject` | `true` | 是否注入项目记忆提示 |
| `maxInjectChars` | `600` | 注入预算，200–4000 字符 |
| `tools` | `true` | 是否启用智能体工具 |
| `httpApi` | `true` | 是否注册面板接口与 SSE 事件流（重载生效） |
| `autoHabits` | `false` | 可选：自动累积跨项目用户习惯 |
| `autoEvolve` | `false` | 可选：提示智能体自行整理过时内容 |
| `memoryLimitChars` | `0` | 可选：记忆瘦身上限；超过时提示智能体整理，`0` 表示不限制（默认关闭） |
| `subagentMode` | `readonly` | 子智能体记忆策略：`readonly` 只读 / `off` 不注入且禁工具 / `inherit` 与主会话一致 |

除 `enabled`、`httpApi` 外，其余选项可在面板设置或 DSH 设置中修改并实时生效。记忆场景、记忆语言、补充规则与记录倾向是项目级设置，保存在 `<项目>/.projectmemory/settings.json`，不通过全局插件配置或 `meta_memory_settings` 修改。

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

默认合并导入；`--replace` 整份替换（导入内容里 `接手` 与 `Handoff` 只能保留一个）。

## 隐私

- 记忆保存在本地，不运行后台任务或轮询；右上角写入状态使用本地同源 SSE 长连接，宿主不支持时直接关闭连接，不退化成轮询。打开全局设置公告栏时只读取随包公告文件；只有手动点击「检测更新」时，本机才会请求 npm registry 与 GitHub raw 获取版本号和远端公告，记忆内容不会上传。
- 写入拒绝密钥、令牌、私钥、URL 凭据、JWT 和内网地址；标题上限 200 字符，单条正文上限 8000 字符，用户习惯上限 1800 字符。
- 用户习惯默认不写入，只有开启「自动累积用户习惯」后才由智能体按规则记录。

版本记录见 `CHANGELOG.md`。MIT 许可，第三方说明见 `THIRD_PARTY_NOTICES.md`。