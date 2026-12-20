# 元记忆（dsh-meta-memory）

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="元记忆 dsh-meta-memory：DeepSeek Harness 的项目记忆插件">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

为 DeepSeek Harness 提供项目级长期记忆。它把项目上下文写进可读的本地 Markdown，让新会话自动接手当前进度；完整内容可在面板里查看、整理和回滚，也可以由智能体通过工具按需检索。

## 界面预览

<p align="center">
  <img src="./assets/readme/overview-preview.png" width="100%" alt="元记忆单项目概览界面：记忆新鲜度与可展开明细、本地注入预览说明、内容分类流线和规则文件卡片">
</p>

<p align="center">单项目概览（示例数据）：记忆新鲜度按条目展开具体状态，本地注入预览说明与接手区的区别，内容分类节点以流线相连，规则文件可查看和编辑。</p>

## 安装

要求 DeepSeek Harness `0.3.0-rc.2+`、Node.js `20+`。

在 DSH 侧栏打开 **插件 → 添加插件**，输入 `dsh-meta-memory`，安装后启用并完全重启 DSH。命令行等价：

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

把 `desktop` 换成实际使用的 profile。升级可重新执行添加命令，或在插件页卸载后重装：

```sh
dsh plugin --profile desktop remove dsh-meta-memory
```

<details>
<summary>本地源码安装与卸载</summary>

从仓库目录安装到本机 profile：

```sh
node scripts/install.mjs
```

Windows 也可以运行 `install.ps1` 或双击 `install.bat`。安装或升级后需要完全重启 DSH；卸载执行：

```sh
node scripts/uninstall.mjs
```

本地安装使用目录链接（Windows 为 Junction）。`uninstall.mjs` 只删除链接本身，不会删除仓库源码；如果链接位置不是目录链接（例如包管理器安装的副本），它会保留并给出提示。在本地源码安装与 npm 包安装之间切换前，先执行一次卸载脚本，确认 profile 的 `node_modules/dsh-meta-memory` 链接已移除，再重新安装。
</details>

## 第一次使用

1. 重启 DSH，打开一个项目会话。
2. 点右上角「元记忆」，或从侧栏打开元记忆面板。
3. 新项目点击「初始化项目记忆」，写入一份最小 `PROJECT_MEMORY.md`；已有记忆不会被覆盖。项目里已有普通文件时，还可以复制一段「从项目内容生成初稿」的提示词，让智能体先读项目再起草。
4. 开一个新会话，智能体会在预算内看到接手区。需要细节时，它会用 `meta_memory_search`、`meta_memory_read` 或 `meta_memory_list` 按需查找。
5. 直接告诉智能体要记住什么，例如：

> 把「数据库使用 SQLite，查询集中在 `repo.ts`」记到「决定」里，合并同主题的旧条目。

面板里的「沉淀本轮」「记住这条…」以及设置页的整理提示词按钮会优先写入并聚焦当前对话输入框，已有草稿会保留并追加；输入框不可用时回退为复制，两种方式都会保留剪贴板副本。概览的记忆新鲜度、总控待整理清单里的「复制整理提示词」只复制到剪贴板，不写入输入框，避免打断当前草稿或触发编辑状态异常。

## 核心能力

- **短提示自动接手**：只注入不超过 `maxInjectChars`（默认 600 字符）的接手提示，并注明规则以 `AGENTS.md` 为准；长期细节留在主题分片里，按需检索。
- **多文件 Markdown 记忆**：`PROJECT_MEMORY.md` 保存入口和接手区，主题详情放在 `.projectmemory/` 的独立分片中，可直接阅读和纳入版本管理。中文使用 `## 接手`，英文新项目使用 `## Handoff`。
- **面板可查、可整理、可回滚**：侧栏总控汇总多个项目，支持搜索、筛选、排序，以及只隐藏列表项（不影响文件与 DSH 登记）和恢复隐藏项目；单项目提供概览、接手区、目录、历史和项目设置。概览把内容分类节点直接连成流线，并区分「本地注入预览」（新会话实际注入的预算内片段）、「接手区」（记忆文件里的完整原文）和「记忆新鲜度」（按条目更新时间给出新鲜 / 变淡 / 沉睡统计及整理提醒，只作提醒，不改记忆、不影响注入）；三档新鲜度可点击展开对应条目并跳转目录。历史支持快照、逐行差异、回滚、清空和自动清理。
- **智能体工具与整理提示词**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_update`，可选的 `meta_memory_habit`，以及需要用户确认的 `meta_memory_settings`。`meta_memory_update` 支持 `upsert`、`append`、`delete` 和 `expectedRevision`。发现缺少接手区、重复标题、重复内容、接手区偏长、疑似敏感信息等问题时提示，并提供全面整理、精简瘦身、冲突校对、重写接手区 4 种提示词；整理由智能体执行，不自动写入。
- **项目级用户习惯与自进化**：每个项目可独立开启用户习惯、自进化整理和记忆瘦身上限（默认关闭），用户习惯保存在 `.projectmemory/habits/USER_HABITS.md`；跨项目习惯保存在 `~/.dsh/meta-memory/USER_HABITS.md`，默认关闭，可在全局设置里管理。
- **规则文件与本地注入预览**：项目概览与全局总控内置「规则文件（AGENTS.md）」卡片，默认收起，可查看、编辑当前项目的 `AGENTS.md` 或全局 `AGENTS.md`，保存或取消后收起；本地注入预览只读展示当前配置下实际会注入的文本、字符数、预算和条目数，不记录、不发送。
- **右上角菜单、按钮与创建引导**：菜单提供打开面板、沉淀本轮、记住这条…；「沉淀本轮」在空白会话中不可用，「记住这条…」和整理提示词只生成内容，不会自动写入记忆。项目没有记忆文件时显示创建卡片，首次打开缺记忆的会话也会在按钮旁提示是否开启。按钮可显示为「元记忆」、动态颜文字或状态联动；状态圆点反馈未启用、空闲、写入中、成功或失败，写入状态通过本地 SSE 推送，不轮询。
- **扩展与迁移**：提供 MCP 桥、JSON 导入导出，以及跟随 DSH / 中文 / English 三档独立界面语言。

## 记忆长什么样

`PROJECT_MEMORY.md` 只保留入口与接手区，接手区建议不超过 400 字符：

```markdown
# 项目记忆

## 接手

- 目标　完成导出模块的分页与筛选。
- 下一步　补齐导出任务的空状态与错误提示。
```

主题写入 `.projectmemory/` 下的独立分片：

```markdown
# 决定

- 数据库使用 SQLite，查询集中在 `repo.ts`。
```

英文记忆项目使用 `## Handoff`。项目设置保存在 `.projectmemory/settings.json`，历史快照、项目级用户习惯也都位于 `.projectmemory/` 内，不按会话拆分。删除 DSH 会话不会删除项目记忆；删除工作目录时目录内的记忆文件随之消失。

## 配置

全局插件配置：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关（重载生效） |
| `inject` | `true` | 是否注入项目记忆提示 |
| `maxInjectChars` | `600` | 注入预算，200–4000 字符 |
| `tools` | `true` | 是否启用智能体工具 |
| `httpApi` | `true` | 是否注册面板接口与 SSE 事件流（重载生效） |
| `autoHabits` | `false` | 可选：自动累积跨项目全局用户习惯 |
| `autoEvolve` | `false` | 可选：全局默认的自进化整理，仅项目未保存自身设置时生效 |
| `memoryLimitChars` | `0` | 可选：全局默认的瘦身上限；`0` 表示不限制，项目级设置优先 |
| `subagentMode` | `readonly` | 子智能体策略：`readonly` 只读 / `off` 不注入且禁用工具 / `inherit` 与主会话一致 |

除 `enabled`、`httpApi` 外，其余选项可在面板设置或 DSH 设置中修改并实时生效。

<details>
<summary>项目设置字段（.projectmemory/settings.json）</summary>

在「项目设置」标签页修改，只作用于当前项目；页面按卡片高度自适应分栏，窄屏自动回落单栏：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 是否为此项目启用元记忆；关闭后该项目跳过注入，不影响其他项目 |
| `scene` | `general` | `general` 通用 / `dev` 开发 / `chat` 聊天 / `custom` 自定义；`custom` 可填写最多 240 字的自定义记录重点 |
| `memoryLanguage` | `auto` | `auto` 跟随对话 / `zh` 中文 / `en` English；只影响之后写入的标题和正文，不自动翻译已有记忆 |
| `extraGuidance` | 空 | 补充记忆规则，最多 240 字，所有场景都会追加 |
| `captureMode` | `standard` | `standard` 标准 / `explicit` 只在明确要求时记录 |
| `autoHabits` | `false` | 自动累积当前项目的用户习惯，开启后注入项目习惯文件 |
| `autoEvolve` | `false` | 在本项目启用自进化整理提示：遇到被纠正或过时的结论时更新或删除，把零散结论合并进原条目，不要只追加不合并 |
| `memoryLimitChars` | `0` | 项目记忆瘦身上限；超过上限时先提示整理，优先精简长期未用或被替代的过时细节，不做后台压缩 |
| `historyRetentionDays` | `0` | 历史快照清理期限：`0` 只保留最近 20 份 / `3` / `7` / `30` 天 |
| `decayEnabled` | `true` | 按条目更新时间统计记忆新鲜度（新鲜 / 变淡 / 沉睡）；只作整理提醒，不改记忆、不影响注入；概览里点击分段可展开具体条目 |
| `tidyReminderDays` | `10` | 整理提醒间隔：`0` / `7` / `10` / `14` / `30` 天；超过间隔未更新时在概览显示「内容已 N 天未整理」并给出复制整理提示词入口，不自动修改文件 |

项目记忆可在项目设置底部二次确认后删除，只移除该项目的 `PROJECT_MEMORY.md` 与 `.projectmemory/`，不影响项目其他文件和 `AGENTS.md`。
</details>

<details>
<summary>MCP 与导入导出</summary>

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

加 `--read-only` 只开放读取与检索工具；也可以用环境变量 `META_MEMORY_WORKSPACE` 指定项目目录。

```sh
node scripts/export.mjs <项目目录> --out memory.json
node scripts/import.mjs <项目目录> memory.json
```

默认合并导入；`--replace` 整份替换（导入内容里 `接手` 与 `Handoff` 只能保留一个）。
</details>

<details>
<summary>界面偏好、公告与赞赏</summary>

- **外观与动效**：强调色、信息密度、默认页和动效开关按项目路径保存在浏览器本地存储，不同项目互不影响；全局设置可切换右上角按钮的三种显示方式，动态颜文字的字库内置、不可编辑。
- **界面语言**：跟随 DSH / 中文 / English 三档，只影响元记忆自己的菜单、面板和设置页，保存在本地，不会切换 DSH 全局语言。
- **更新公告**：更新后首次打开元记忆视图会弹出一次当前版本公告；公告栏默认折叠，始终保留「版本更新」说明与「检测更新」按钮。只有点击「检测更新」才会请求 npm registry 与 GitHub 公告，不会自动下载或安装。
- **赞赏支持**：设置页底部默认折叠，展开后显示微信和支付宝赞赏二维码；两张二维码已内联到前端，无需联网加载。
</details>

## 隐私与许可

- 记忆保存在项目本地；不运行后台任务或轮询，写入状态使用本地同源 SSE。打开公告栏只读取随包文件；只有手动点击「检测更新」时才会请求 npm registry 与 GitHub 获取版本号和公告，记忆内容不会上传。
- 写入拒绝密钥、令牌、私钥、URL 凭据、JWT 和内网地址；标题上限 200 字符，单条正文上限 8000 字符，规则文件上限 40000 字符，用户习惯上限 1800 字符。
- 用户习惯默认不写入，只有开启对应开关后才由智能体按规则记录。

细节与历史版本见 [CHANGELOG.md](./CHANGELOG.md)、[SECURITY.md](./SECURITY.md) 和 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。本项目采用 [MIT 许可](./LICENSE)。