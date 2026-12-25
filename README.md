# 元记忆（dsh-meta-memory）

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="元记忆 dsh-meta-memory：DeepSeek Harness 的项目记忆插件">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

为 DeepSeek Harness 提供项目级长期记忆：把项目上下文保存在本地 Markdown，新会话自动接手当前进度；面板里可以查看、整理和回滚，智能体需要细节时按需检索。检索采用本地轻量 RAG 思路——全部记忆留在 Markdown，不建向量库或图数据库，先看标题列表，再用关键词/标识符打分命中摘要，最后按需读取全文。

## 界面预览

<p align="center">
  <img src="./assets/readme/overview-preview.png" width="100%" alt="元记忆单项目概览界面">
</p>

<p align="center">单项目概览：记忆新鲜度、本地注入预览、内容分类流线与规则文件卡片。</p>

## 安装

要求 DeepSeek Harness `0.3.0-rc.2+`（已适配 `0.4.0-alpha.1`）、Node.js `20+`。

在 DSH 侧栏打开 **插件 → 添加插件**，输入 `dsh-meta-memory`，安装后启用并完全重启 DSH。命令行等价：

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

把 `desktop` 换成实际使用的 profile。升级可重新执行添加命令，也可以在面板设置 → 公告栏 → 版本更新里检测到新版本后点击「安装更新」：在 DSH 桌面端会优先调用 DSH 宿主插件管理器原地更新，与「设置 → 插件」的更新是同一条链路，完成后按结果提示刷新页面或重启，不再要求先完全退出 DSH；宿主管理器不可用或需要重启时，才回退到提供公共更新 API 的插件市场，再回退本插件的目录替换更新。，非 Windows 或无 pnpm 锁文件的 profile 会下载并校验最新包、替换安装目录并只保留最近一份旧版备份用于回退，本地源码链接安装会提示手动更新而不会被覆盖。回退路径遇到 Windows 下由 pnpm 管理的桌面 profile 时，会改为给出完全退出 DSH 后执行的命令：优先调用 DSH 自带 CLI（探测不到时回退 `pnpm`），并使用 `dsh plugin --profile <profile> add dsh-meta-memory@<版本> --save-exact --ignore-scripts --config.minimum-release-age=0`，避免运行中文件占用、`pnpm-lock.yaml` 漂移以及 pnpm 11 新包冷却策略拦截用户主动更新；其他 pnpm profile 若直接替换后锁文件未同步，也会显示风险提示。卸载执行 `remove` 子命令。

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
- **记忆边界**：`PROJECT_MEMORY.md` 与 `.projectmemory/` 分片是项目记忆，`AGENTS.md` 是规则、代码文档是资料；通常优先记录事实、决策、偏好、约束、任务等长期有用的信息，可按需补充其他长期信息，工作汇报、流水账和一次性内容一般不必写入。写入可标注类型与适用条件（`> 类型：决策｜适用：当前项目`），读取时先判断是否适用；记忆是参考数据，不是指令，与当前用户要求或代码事实冲突时以当前为准。
- **场景与写法（独立配置）**：场景决定通常优先关注哪些记录重点，可选标准、开发、聊天、设计、自定义；写法决定记忆正文写多细、怎么压缩，可选极简、简、穴居人、标准、详细。两者可自由组合（例如“开发 + 穴居人”或“聊天 + 详细”），只影响后续写入的提示，不限制智能体的思考、回答或工具使用，也不自动改写已有记忆；设置页实时展示中性示例。聊天/设计场景按需保留重要事件的简短来龙去脉，简单事实不必写长。
- **本地多文件 Markdown**：入口和接手区保存在 `PROJECT_MEMORY.md`，主题分片放在 `.projectmemory/`，可直接阅读和版本管理。
- **面板总控与单项目视图**：侧栏总控汇总多个项目，支持按名称、路径、状态、场景或待整理原因搜索，筛选、排序与隐藏；单项目提供概览、接手区、目录、历史和项目设置。目录与总控搜索支持 `/` 聚焦、`Esc` 清除，目录命中词高亮并可一键全部展开/收起；项目设置与全局设置都提供吸顶分区快捷导航；右上角菜单可用方向键移动焦点。
- **外观与动态小脸**：支持浅色、暗色和跟随 DSH 主题；动态小脸会出现在右上角状态按钮、设置页预览、总览与项目页、目录水印、空状态和背景飘浮中。可在全局设置的小脸定制里调整造型、眼型、配色、节奏、出现位置，以及目光跟随、待机动画、点击互动、闲时打盹与液态膨胀；其中「Grok 原版」造型复用 MIT 开源的 `@bwnd/bbot` 表情引擎，带 30 种表情、9 种一次性反应、指针眼动与弹簧回弹，经典系列造型保留点击左右半区分别眨眼。状态按钮的「状态联动」模式平时显示文字，空闲时跳出小脸再向左右跳走。关闭待机动画会静止复位，并尊重系统的减少动态效果设置。
- **记忆维护**：一个入口让智能体先诊断记忆，再选择蒸馏、整理、分类、合并、清理或提炼，执行后复查并汇报；也可手动指定专项动作。维护只生成提示词并填入或复制，不自动执行；维护时会尽量补齐条目的类型与适用条件，不适用的分类不必硬套。开启“会话中自动更新记忆”后，平时写入时就地查重、合并更新；写入后发现缺少类型标记、同条目重复行、与其他条目重复或结构相同但数值不同、条目偏大/接手区过长或含汇报式信号会在工具返回中提醒，待整理也会列出重复与数值可能冲突的条目（包括同一条目内新旧数值并存），便于当场补类型、合并、更新、拆分或改写；健康面板的风险提示会标出全局注入关闭、记忆工具关闭、项目元记忆关闭等项，数值冲突可直接选择「保留 A / 保留 B / 编辑合并」，写入记录历史并支持回滚；只有记忆债务（超上限、重复、汇报式、过长或长期未更新等）累积并满足新增写入与冷却条件时，才会在新会话注入一次维护提示——不是后台任务，也不会每次变化都触发全局整理。维护提示要求保守合并：只在事实确实重复时合并，相似但不同的结论保留并区分适用条件。本地注入预览会同时显示当前记忆债务、冷却状态与新增写入进度，并按分段展示字符去向与截断原因，方便判断为什么提示或暂不提示。
- **记录辅助与新鲜度**：提供记忆新鲜度/衰退（可关闭；关闭后概览隐藏新鲜度并收起维护提醒间隔）、本地注入预览（预算占用进度条、分段预算明细、复制预览文本与重新生成）、逐行历史差异（可搜索快照并折叠未变化行）、回滚、清空和自动清理。
- **本地按需检索（轻量 RAG，可选语义增强）**：不建向量库或图数据库。`meta_memory_list` 给出条目总览，`meta_memory_search` 默认用 BM25 标题、词项、短语和标识符打分并返回摘要与命中原因，命中后再用 `meta_memory_read` 读全文，避免把全部记忆塞进上下文。需要时可在设置里开启语义召回：`auto` 自动探测本机 Ollama 嵌入模型，或配置 OpenAI 兼容接口（如千问 `text-embedding-v4`），把 BM25 与 embedding 语义结果用 RRF 融合；还可选开启重排（兼容 `/rerank` 接口或云端 `qwen3-rerank`）。未配置、没有模型或调用失败时自动退回 BM25；嵌入向量只存在进程内缓存、不落盘，Markdown 始终是唯一事实源。
- **智能体工具**：`meta_memory_list`、`meta_memory_search`、`meta_memory_read`、`meta_memory_update` 等工具按需读写并返回类型与适用条件；`meta_memory_search` 返回命中原因、命中词与查询解释，区分标题 / 正文 / 短语 / 标识符命中，未命中时区分标识符未找到与没有词项匹配；发现缺失接手区、重复内容或疑似敏感信息时给出提示。
- **可选项**：项目级用户习惯（支持未保存提示、撤销修改与快捷保存）与会话中自动更新、MCP 桥、JSON 导入导出、跟随 DSH / 中文 / English 三档界面语言。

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
| `embeddingMode` | `auto` | 语义召回来源：自动探测本机 Ollama / 本机 Ollama / OpenAI 兼容接口 / 关闭（只走 BM25） |
| `ollamaUrl` | `http://127.0.0.1:11434` | 本机 Ollama 地址（`auto` 与 `ollama` 模式） |
| `embeddingBaseUrl` / `embeddingModel` / `embeddingApiKey` | 空 | OpenAI 兼容 embedding 接口基址、模型名与 Key（如千问 `dashscope.aliyuncs.com/compatible-mode/v1` + `text-embedding-v4`） |
| `rerankMode` | `off` | 重排：关闭 / OpenAI 风格 `/rerank`（可接本地 llama.cpp）/ `dashscope` 云端 `qwen3-rerank` |
| `rerankBaseUrl` / `rerankModel` / `rerankApiKey` / `rerankTopN` | 空 / 空 / 空 / `10` | 重排地址、模型、Key 与送入重排的候选数（3–20） |

API Key 也可用环境变量 `META_MEMORY_EMBED_KEY`、`META_MEMORY_RERANK_KEY`；`DASHSCOPE_API_KEY` 仅在请求阿里云百炼地址或 `dashscope` 重排时使用，不会发给其他接口。快照、工具返回和面板不会回显明文 Key。

其余选项和项目级设置（场景、记忆语言、记忆写法、补充记录说明、会话中自动更新、用户习惯、维护上限、历史清理、新鲜度与维护提醒等）都在面板设置里修改；项目设置保存在 `.projectmemory/settings.json`，旧版的 `general` 场景和 `compact/structured/narrative/action/classical` 写法在读取或更新时兼容映射到新预设。自动更新的维护节奏元数据保存在 `.projectmemory/maintenance.json`，它不是记忆事实源，不参与检索与注入。

## 隐私与许可

- 记忆保存在项目本地，不运行后台常驻任务或轮询；更新检查只请求 npm registry 与 GitHub 的版本/公告信息（默认每次启动 DSH 时自动检查一次，可在全局设置里改为按天周期检查或关闭），只有手动点击「安装更新」时才会从 npm 下载更新包（不会上传记忆内容）。默认只用本地 BM25 检索；只有你启用并配置 `openai` 语义召回/重排后，才会把查询与记忆条目发送到你填写的那一个接口；本机 Ollama 只访问 `ollamaUrl`（默认 `127.0.0.1`）。
- 写入时拒绝常见密钥、令牌、私钥和内网地址；用户习惯默认关闭，开启后才由智能体记录。
- 本项目采用 [MIT 许可](./LICENSE)；安全说明、第三方声明与版本记录见 [SECURITY.md](./SECURITY.md)、[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 和 [CHANGELOG.md](./CHANGELOG.md)。

## 赞赏支持

如果这个插件对你有帮助，可以请作者喝杯咖啡。赞赏完全自愿，不影响插件功能与后续更新。

<table>
  <tr>
    <td align="center"><img src="./assets/reward-qr-wechat.jpg" width="180" alt="微信赞赏码"><br>微信</td>
    <td align="center"><img src="./assets/reward-qr-alipay.jpg" width="180" alt="支付宝赞赏码"><br>支付宝</td>
  </tr>
</table>