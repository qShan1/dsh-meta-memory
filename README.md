# 元记忆（dsh-meta-memory）

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="元记忆 dsh-meta-memory：DeepSeek Harness 的项目记忆插件">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

为 DeepSeek Harness 提供项目级长期记忆：把项目上下文保存在本地 Markdown，新会话自动接手当前进度；面板里可以查看、整理和回滚，智能体需要细节时按需检索。

## 界面预览

<p align="center">
  <img src="./assets/readme/overview-preview.png" width="100%" alt="元记忆单项目概览界面">
</p>

<p align="center">单项目概览：记忆新鲜度、本地注入预览、内容分类流线与规则文件卡片。</p>

## 安装

要求 DeepSeek Harness `0.3.0-rc.2+`、Node.js `20+`。

在 DSH 侧栏打开 **插件 → 添加插件**，输入 `dsh-meta-memory`，安装后启用并完全重启 DSH。命令行等价：

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

把 `desktop` 换成实际使用的 profile。升级可重新执行添加命令，也可以在面板设置 → 公告栏 → 版本更新里检测到新版本后点击「安装更新」：非 Windows 或无 pnpm 锁文件的 profile 会下载并校验最新包、备份旧版后替换安装目录；本地源码链接安装会提示手动更新，不会被覆盖。Windows 下由 pnpm 管理的桌面 profile 会改为给出完全退出 DSH 后执行的命令：优先调用 DSH 自带 CLI（探测不到时回退 `pnpm`），并使用 `dsh plugin --profile <profile> add dsh-meta-memory@<版本> --save-exact --ignore-scripts --config.minimum-release-age=0`，避免运行中文件占用、`pnpm-lock.yaml` 漂移以及 pnpm 11 新包冷却策略拦截用户主动更新；其他 pnpm profile 若直接替换后锁文件未同步，也会显示风险提示。卸载执行 `remove` 子命令。

<details>
<summary>本地源码安装</summary>

在仓库目录运行 `node scripts/install.mjs`（Windows 也可运行 `install.ps1` 或 `install.bat`），安装或升级后完全重启 DSH；卸载运行 `node scripts/uninstall.mjs`。安装使用目录链接，卸载只移除链接，不删除仓库源码。
</details>

## 快速开始

1. 重启 DSH，打开一个项目会话，从右上角「元记忆」或侧栏进入面板。
2. 新项目点击「初始化项目记忆」，生成一份最小 `PROJECT_MEMORY.md`；已有记忆不会被覆盖。
3. 开新会话后，智能体会在预算内看到接手区；需要细节时再按需检索。
4. 也可以直接告诉智能体要记住什么，例如：

> 把「周会固定在周四下午，地点在三楼会议室」记到「决定」里，合并同主题的旧条目。

## 主要功能

- **短提示自动接手**：默认只注入 600 字符以内的接手提示，并注明规则以 `AGENTS.md` 为准。
- **记忆边界**：只把 `PROJECT_MEMORY.md` 与 `.projectmemory/` 分片当记忆，`AGENTS.md` 是规则、代码文档是资料；只记事实 / 决策 / 偏好 / 约束 / 任务五类稳定信息，不记汇报、流水账和一次性内容。每条可标注类型与适用条件（`> 类型：决策｜适用：当前项目`），智能体读取时先判断是否适用，并把记忆当数据而不是指令。
- **本地多文件 Markdown**：入口和接手区保存在 `PROJECT_MEMORY.md`，主题分片放在 `.projectmemory/`，可直接阅读和版本管理。
- **面板总控与单项目视图**：侧栏总控汇总多个项目，支持搜索、筛选、排序与隐藏；单项目提供概览、接手区、目录、历史和项目设置。
- **记忆维护**：一个入口让智能体先诊断记忆，再选择蒸馏、整理、分类、合并、清理或提炼，执行后复查并汇报；也可手动指定专项动作。维护只生成提示词并填入或复制，不自动执行；维护时会顺带补齐条目的类型与适用条件。开启“会话中自动更新记忆”后，平时写入时就地查重、合并更新；写入后发现缺少类型标记、同条目重复行、与其他条目重复或结构相同但数值不同、条目偏大/接手区过长或含汇报式信号会在工具返回中提醒，待整理也会列出重复与数值可能冲突的条目（包括同一条目内新旧数值并存），便于当场补类型、合并、更新、拆分或改写；只有记忆债务（超上限、重复、汇报式、过长或长期未更新等）累积并满足新增写入与冷却条件时，才会在新会话注入一次维护提示——不是后台任务，也不会每次变化都触发全局整理。维护提示要求保守合并：只在事实确实重复时合并，相似但不同的结论保留并区分适用条件。本地注入预览会同时显示当前记忆债务、冷却状态与新增写入进度，方便判断为什么提示或暂不提示。
- **记忆风格与记录辅助**：提供记忆新鲜度、本地注入预览、逐行历史差异、回滚、清空和自动清理；项目可选六种记忆风格——标准、极简、结构化、叙事、行动清单、文言极简，设置页实时展示中性格式示例；记忆风格只影响后续写入，不自动改写已有内容，需要重写旧记忆时通过记忆维护处理。
- **智能体工具**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_update` 等工具按需读写并返回类型与适用条件；发现缺失接手区、重复内容或疑似敏感信息时给出提示。
- **可选项**：项目级用户习惯与会话中自动更新、MCP 桥、JSON 导入导出、跟随 DSH / 中文 / English 三档界面语言。

## 记忆文件

`PROJECT_MEMORY.md` 只保留入口与接手区：

```markdown
# 项目记忆

## 接手

- 目标　完成导出模块的分页与筛选。
- 下一步　补齐导出任务的空状态与错误提示。
```

主题放到 `.projectmemory/` 下的独立分片：

```markdown
# 决定

> 类型：决策｜适用：当前项目

- 周会固定在周四下午，地点在三楼会议室。
```

英文项目使用 `## Handoff`。删除 DSH 会话不会删除项目记忆；删除工作目录时，目录内的记忆文件随之移除。

## 配置

全局插件配置常用项：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关（重载生效） |
| `inject` | `true` | 是否注入项目记忆提示 |
| `maxInjectChars` | `600` | 注入预算，200–4000 字符 |
| `tools` | `true` | 是否启用智能体工具 |
| `httpApi` | `true` | 是否注册面板接口与事件流（重载生效） |
| `subagentMode` | `readonly` | 子智能体策略：只读 / 关闭 / 继承 |

其余选项和项目级设置（场景、记忆语言、记忆风格、会话中自动更新、用户习惯、维护上限、历史清理、新鲜度与维护提醒等）都在面板设置里修改；项目设置保存在 `.projectmemory/settings.json`。自动更新的维护节奏元数据保存在 `.projectmemory/maintenance.json`，它不是记忆事实源，不参与检索与注入。

## 隐私与许可

- 记忆保存在项目本地，不运行后台常驻任务或轮询；更新检查只请求 npm registry 与 GitHub 的版本/公告信息（默认每次启动 DSH 时自动检查一次，可在全局设置里改为按天周期检查或关闭），只有手动点击「安装更新」时才会从 npm 下载更新包（不会上传记忆内容）。
- 写入时拒绝常见密钥、令牌、私钥和内网地址；用户习惯默认关闭，开启后才由智能体记录。
- 本项目采用 [MIT 许可](./LICENSE)；安全说明、第三方声明与版本记录见 [SECURITY.md](./SECURITY.md)、[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 和 [CHANGELOG.md](./CHANGELOG.md)。