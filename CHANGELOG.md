# 更新记录

本项目采用里程碑式版本管理：只在有明确发布内容时更新版本号，不为每个小修复单独递增。

## 1.2.0

**破坏性变更**：移除公开工具 `meta_memory_health`、健康度评分与 `/dsh-meta-memory/api/health` 概念；`engine/health.js` 改为只读的 `engine/review.js`（`reviewMemory` 仅返回待整理 issues），`package.json` 导出从 `./engine/health` 改为 `./engine/review` 并新增 `./engine/events`、`./engine/updates`。概览与总控不再返回 `state/health` 字段，状态改由项目设置、条目树与待整理 issues 派生。

- **右上角菜单与状态圆点**：对话页右上角「元记忆」按钮改为轻微缩放平移的丝滑下拉菜单（130ms 退场、点击外部/ESC 关闭、窗口缩放或滚动自动重定位），状态行显示已启用条目数与更新时间；菜单内提供「打开元记忆面板」「沉淀本轮」「记住这条…」与待整理项提示和「复制整理提示词」按钮。主动沉淀入口复制对应提示词到剪贴板，不自动写入记忆；空白会话禁用「沉淀本轮」。
- **写入状态实时推送**：保存记忆时由 `engine/events.js` 发出 `write-start` / `write-end` 事件，宿主 HTTP 路由新增 `GET /dsh-meta-memory/api/events`（owner 鉴权、SSE、25 秒心跳、断开清理）；客户端用本地 `EventSource` 接收并按工作区过滤，写入中显示琥珀旋转环和「正在写入「标题」…」，成功后短暂显示蓝色对勾，失败显示低饱和红；SSE 不可用时关闭连接、不重连、不退化成轮询。
- **插件界面语言独立**：删除此前设置页调用 DSH 全局 `ctx.locale.setLocale()` 的桥接（修复切换插件语言会把整个 DSH 改成英文的问题）；新增本地偏好 `dsh-meta-memory:ui-locale`（跟随 DSH / 中文 / English），只作用于元记忆菜单、面板与设置页；界面语言、DSH 语言、记忆语言三者独立，中英词条键集合与 `locale/zh.json`、`locale/en.json` 保持一致。
- **待整理提示取代健康检查**：删除 `meta_memory_health` 工具、健康度状态与「记忆状态良好」卡片，不再展示可信度评分或健康检查闭环；保留内部只读 `reviewMemory` 供概览/总控提示待整理原因（重复标题、内容重复、缺少接手区、接手区偏长、汇报式内容、条目过大、整体偏长、疑似敏感信息）。概览页仅在有待整理项时渲染待整理卡片；设置页始终提供通用「复制整理提示词」入口；整理提示词改为让智能体使用 `meta_memory_list` / `meta_memory_read` / `meta_memory_update` 整理并复查，不自动执行、不改项目代码、保持现有记忆语言。
- **记忆个性化（项目级）**：`.projectmemory/settings.json` 新增 `memoryLanguage`（`auto` / `zh` / `en`）、`extraGuidance`（≤240 字，所有场景追加）与 `captureMode`（`standard` / `explicit`）；设置页「记忆个性化」分组可编辑并保存。`en` 新项目初始化与首次写入使用 `## Handoff` 接手区标题与英文模板，解析器兼容 `## 接手` / `## Handoff` 并沿用已有标题，避免重复接手区；已有记忆不自动翻译。
- **子智能体记忆策略**：全局配置新增 `subagentMode`（默认 `readonly`：子智能体注入只读提示并可用 list/search/read，拒绝 update/habit/settings；`off`：不注入且拒绝全部元记忆工具；`inherit`：继承主会话）；设置页与 `meta_memory_settings` 同步支持。子智能体识别兼容 `session.header.origin === 'subagent'` 等字段。
- **可选初始化初稿**：`hasProjectFiles` 忽略 `.projectmemory`、`.git`、`node_modules`、`.DS_Store` 与 `PROJECT_MEMORY.md`；项目已有普通文件时，概览缺记忆引导额外显示次要按钮「从项目内容生成初稿」（只复制提示词），空目录不显示。
- **全局设置：公告栏与检测更新**：侧栏总控的设置页顶部新增「公告栏」卡片，显示当前版本与随包 `announcements.json` 中的双语公告（随元记忆界面语言切换）；打开设置只读本地公告，不联网。点击「检测更新」调用 `GET /dsh-meta-memory/api/update`，由本机向 npm registry 查询最新版本并并行尝试刷新 GitHub raw 上的远端公告（失败保留本地公告）；展示检测中、已是最新、发现新版本（附版本页链接）或失败/超时文案，不自动下载安装。新增 `GET /dsh-meta-memory/api/announcements` 返回本地公告与当前版本、`GET /dsh-meta-memory/api/update` 更新接口；`scripts/doctor.mjs` 检查新增文件；README 移除公开的开发与赞赏码替换说明，改为只保留用户文档。
- **本地源码卸载残留修复**：`scripts/uninstall.mjs` 在 Windows 用 `rmdirSync` 只删除目录链接（Junction）本身，POSIX 用 `unlinkSync`，不进入或删除仓库源码；遇到非链接副本保留并提示。`scripts/install.mjs` 遇到指向不存在目录的失效旧链接时先安全清理再重建，避免 DSH 包管理器残留 `EPERM`；doctor 可继续检查临时 profile。补充失效链接安装/卸载回归测试。
- **测试与文档**：测试覆盖待整理提示、Handoff 兼容、SSE 事件流、子智能体三档策略、记忆个性化注入、`hasProjectFiles`、右上角菜单/圆点写入状态、失效链接清理、公告标准化与检测更新接口；README、CHANGELOG、`cordis.patch.yml`、locale 词条与包描述同步到 1.2.0。

## 1.1.0

- 设置页新增「界面语言」设置项：提供中文与 English 两个选项，切换后调用 DSH 全局语言服务并立即生效（同步整个 DSH 界面语言）；中英文词条包均已注册并保持键集合、占位符一致。
- 设置页最底部新增默认折叠的「赞赏支持」入口：折叠时是一行低存在感的胶囊按钮，展开后显示低饱和暖色卡片、简短说明与微信、支付宝赞赏二维码；两张二维码内联进 `client.js`，离线可用，窄栏自动排版。
- 面板界面偏好改为按项目路径保存（强调色、密度、默认页、动效开关），不再读取、写入或依赖全局默认偏好键；显示当前偏好所属项目路径。
- 设置页新增「规则文件（AGENTS.md）」只读卡片：读取全局 `$DSH_HOME/AGENTS.md`（默认 `~/.dsh/AGENTS.md`）与当前项目 `<项目>/AGENTS.md`，按路径区分并显示状态、字符数、行数及可展开内容；不列出 `~/.dsh/agents/*.md`，不修改规则文件。
- 记忆场景改为项目级设置：保存在 `<项目>/.projectmemory/settings.json`，支持 `general` / `dev` / `chat` / `custom` 四档，`custom` 可填写最多 240 字的自定义记录重点（留空回退通用场景）；调整注入提示与空项目复制提示。全局 `scene` 配置、`meta_memory_settings` 的 `scene` 字段和旧 HTTP 全局设置入口已移除，改为 `POST /dsh-meta-memory/api/project-settings`。
- 新增首次新会话引导弹窗：空白新会话且项目缺 `PROJECT_MEMORY.md` 时，在右上角「元记忆」按钮旁提示是否为该项目开启元记忆，提供「去项目设置」直接打开该项目的设置页与「暂不」；每个项目只提示一次，按项目路径保存在浏览器本地存储。
- 注入提示首句改为「规则以 AGENTS.md 为准」。
- 项目级元记忆开关：`<项目>/.projectmemory/settings.json` 新增 `enabled`（默认 `true`），关闭后该项目注入整段跳过（含可选的用户习惯段），不影响其他项目；设置页项目和概览页提供开关与关闭提示。
- 空项目初始化入口：项目尚未创建 `PROJECT_MEMORY.md` 时，设置页显示「初始化项目记忆」按钮，调用 `POST /dsh-meta-memory/api/initialize` 写入最小接手模板（`## 接手` 下的目标与下一步占位）；已有记忆时返回 409 且不覆盖。
- 首次新会话引导仅在项目未关闭元记忆时弹出，关闭的项目不写「已看过」标记。
- 总控项目列表展示项目级状态：`/overview?scope=hub` 返回每个项目的 `projectSettings`；项目条目显示「元记忆已关闭」徽标和非通用场景标签，筛选新增「已关闭元记忆」。
- 空项目概览页的缺记忆引导新增「初始化项目记忆」主按钮，与设置页共用 `/initialize`，可直接创建最小接手模板。
- 发布检查：修正 README「记忆格式」示例中把主题分片与项目级设置混写的问题，补充界面语言、赞赏支持与项目级状态说明；按 DSH 插件展示约定把 `locale/zh.json`、`locale/en.json` 的标题与描述改为嵌套 `meta` 对象，并补齐 package.json 的作者、仓库、主页、问题反馈与 npm 发布配置；README 安装章节补充 DSH 插件页按包名添加与 `dsh plugin --profile desktop add dsh-meta-memory` 用法；同步更新包描述与版本号至 `1.1.0`。

## 1.0.6

- 新增可选「记忆瘦身上限」`memoryLimitChars`（默认 `0`，表示不限制/关闭；可设 `0–100000` 整数，面板提供 `不限 / 4000 / 8000 / 16000` 预设和数字输入）：项目记忆总字符超过上限时，注入与 `meta_memory_health` 会提示智能体在完成主任务后合并重复、删掉汇报/流水账/过时内容、拆分大条目并复查；只通过注入指令与现有工具工作，不运行后台任务，不自动删改记忆。设置工具与 HTTP 设置接口同步支持修改和校验。

## 1.0.5

- `meta_memory_settings` 的失败文本末尾附带错误码（如 `USER_CONSENT_DENIED`、`INVALID_ARGUMENT`、`CONSENT_UNAVAILABLE`），方便模型和用户直接看到失败原因分类；成功提示不变。

## 1.0.4

- 修复设置工具在「完全权限」（`approval=never`）会话下被自动拒绝的问题：确认环节从 DSH 系统审批（`tools/pre-execute → ask`）改为元记忆自己的用户确认卡片（`userQuestions.ask`，`intent.kind = "approval"`，选项为“允许一次”/“拒绝”）。现在无论会话权限预设是「完全权限」还是「工作区内修改」，每次调用 `meta_memory_settings` 都会先询问用户；只有选择“允许一次”才读取或修改设置，拒绝、关闭、取消、超时、无确认界面或子智能体调用都不会执行，且不记住授权。
- 非法参数（越界预算、修改只读字段 `enabled`/`httpApi`、未知 action）在发起确认前直接返回 `INVALID_ARGUMENT`，不弹确认卡、不读不写；工具关闭时直接返回停用提示。

## 1.0.3

- 新增智能体设置工具 `meta_memory_settings`：`action:"get"` 读取当前插件设置（含只读 `enabled`、`httpApi`）与跨项目用户习惯预览；`action:"update"` 修改 `inject`、`tools`、`maxInjectChars`（200–4000）、`autoHabits`、`autoEvolve`。仅 `autoHabits`、`autoEvolve` 和预算等可改字段写入 DSH 设置服务，非法参数直接返回校验错误。
- 设置工具接入 DSH 宿主审批：每次调用（查看或修改）都通过 `tools/pre-execute` 返回 `ask`，由审批界面明确询问用户并展示修改前后值；用户拒绝、取消或审批不可用时工具不会执行，修改仍需重新批准。审批监听注册失败时不注册该工具。普通记忆工具不经过审批，按原方式调用。
- 设置校验与写入逻辑抽到 `engine/settings.js`，面板 `POST /settings` 与 `meta_memory_settings` 共用白名单和 `ctx.settings.update` 写入逻辑。

## 1.0.2

- 设置面板可编辑：新增 `POST /dsh-meta-memory/api/settings` 与零依赖 `Config` schema（兼容 DSH 设置服务的 Schemastery JSON 协议），可实时修改 `inject`、`tools`、`maxInjectChars`（200–4000，预设与数字输入）以及可选的 `autoHabits`、`autoEvolve`；`ctx.settings.update` 写入 DSH 插件配置并立即生效，环境缺少设置服务时返回 `SETTINGS_UNAVAILABLE`；`enabled`/`httpApi` 仍只在 DSH 插件设置中重载生效。
- 新增可选跨项目用户习惯与自进化：`autoHabits` 开启后注入会附上跨项目用户习惯并提示智能体用新工具 `meta_memory_habit` 记录稳定偏好与明确纠正，习惯单独保存在 `~/.dsh/meta-memory/USER_HABITS.md`（可用 `DSH_META_MEMORY_HOME` 改目录，上限 1800 字符）；`autoEvolve` 开启后，注入会提示智能体在出现整理项、过时或矛盾结论时主动整理并复查。两者默认关闭，只通过注入指令与现有工具工作，不运行后台任务或额外模型调用。
- 项目列表持久化：总控读取 DSH `workspaceRegistry` 持久工作区登记表，并与活跃会话、最近项目合并；重启 DSH 后无需先点开项目也能看到全部工作区（仍过滤 DSH profile）。新增用户习惯存储状态与插件设置保存反馈。
- 刷新抖动修复：刷新按钮改为固定宽度文字堆叠，刷新中保持不透明且取消悬停旋转/按下缩放；刷新备注与状态 chip 同一行且不换行，不再导致页头或内容跳动。
- 动效细项设置：在标准/减弱总动效之外新增页面与卡片入场、标签切换滑动、悬停与按下反馈、刷新旋转与骨架加载、提示条弹出 5 个独立开关；根节点通过 `data-motion-*` 驱动 CSS，减弱动效或 `prefers-reduced-motion` 时全部暂停。分类卡片标题改为两行截断，不再裁掉半行。
- 其他设置体验：单项目设置按钮支持再次点击返回上次标签，设置页提供“返回记忆 / 返回项目”按钮；设置页更新了插件总开关、注入、工具、预算与习惯/自进化的说明，并保留当前项目路径复制。

- 检索升级：复用 `@chenhw7/dsh-memory`（Cairn）的零依赖 BM25 模块 `engine/bm25.js`（MIT），加入中文单字/二元组与英文词形分词、非负 IDF、词频饱和和长度归一，长条目不再压过短条目；同时参考 `@jipika/dsh-memory`（MIT）补上技术标识符完整边界匹配（`foo_bar` 不误命中 `foo_bar_v2`）和按稀有词选择命中最多的片段。原有 Markdown 事实源、进程内派生索引、查询缓存与工具接口不变，第三方声明已补入 `THIRD_PARTY_NOTICES.md`。
- 前端面板交互与信息架构重做：去掉持续循环的状态流光、呼吸点和旋转虚线，状态改用静态符号与文字，动效只跟随交互（入场、滑轨 tab、悬停/按下、刷新旋转、toast、复制完成）；单项目视图改为「概览 / 接手区 / 目录 / 设置」四页，默认落在概览，展示统计、整理状态和自动分类卡片；目录按主题归类并支持分类筛选、条目筛选和分组折叠；窄栏下自动单栏、选中条目直接看详情并提供返回目录；总控新增待整理清单、逐项复制整理指令、项目筛选排序和更清晰的统计；刷新按钮显示“刷新中…”，完成后 toast 提示“有更新 / 暂无变化”并记录时间；待整理卡片和总控队列都写明“发给谁、复制后粘贴到哪”，复制按钮显示“已复制”；新增设置页（默认打开页、界面密度、动效、强调色、回到页面自动刷新，偏好保存到浏览器 localStorage），并展示插件状态与当前项目路径（1.0.2 起插件设置可在面板内直接修改并实时生效）。
- 默认工作目录若指向 DSH profile（`.dsh/profiles/<name>`）不再作为项目兜底：工具会提示无法确定项目目录，面板返回 `WORKSPACE_UNRESOLVED`，总控不把 profile 列为项目；活跃会话显式指定的目录仍照常工作。
- 工作目录键与锁路径口径统一：Windows 忽略大小写并归一化斜杠，POSIX 保留大小写与反斜杠字符；总控去重、面板 `workspace` 匹配与 HTTP 校验共用同一 `workspaceKey`。

## 1.0.1

- 存储内核改为多文件 Markdown：根 `PROJECT_MEMORY.md` 保留入口与「接手」区，主题写入 `.projectmemory/<标题>-<短哈希>.md`；旧单文件兼容读取，首次写入自动迁移，迁移失败不改原数据。
- 写入路径加入跨进程锁、临时文件原子替换、幂等 upsert、失败回滚与写后增量快照刷新。
- 检索加入进程内派生中文二元组倒排索引、查询结果缓存与延迟摘要；健康度按快照缓存；索引可随时重建、不落盘。
- 抽出 `engine/actions.js` 统一工具与 MCP 的实现；面板新增 `layout`、`shardDir` 与条目来源文件展示；显示名与工具接口保持不变。
- 注入提示的其余条目标题按完整标题截断并加省略号，不再从标题中间切断。
- 接手区超过 400 字符时健康度新增 `handoff_too_long` 告警；注入遇到超长接手区会截断并提示“整理时保留关键结论，勿直接删”，健康度提示删掉汇报式数据、流水账和历史记录，保留有效技术结论。
- 记忆减负：注入、工具说明和健康度统一“面向智能体”的内容标准，只记目标、约束/决策、入口、坑和下一步；不写汇报、基准数字、测试计数、提交历史、发布计划和流水账。健康度新增 `report_like`，识别同一段里混入两类以上汇报信号（基准/测试计数/提交或发布记录），不把版本号、阈值等普通技术数字误判为汇报；`long_sections`、`long_memory` 文案同步给出减负方向。
- 面板工作区修复：无 `session` 参数时优先活跃会话工作目录，不再把 DSH profile 的 `defaultDirectory` 误显示为当前项目。
- 侧栏「元记忆」主面板改为项目级总控台：`/dsh-meta-memory/api/overview?scope=hub` 汇总活跃与最近项目（按健康度显示状态、条目数、字符数、更新时间，默认目录仅已有记忆时列入），支持进入单项目只读详情并返回总控；对话内标签保持当前会话的单项目视图。工作区来源增加进程内最近项目记忆（注入、工具、面板入口都会记录），避免默认 profile 目录误占项目列表。
- 新增 `meta_memory_list`（宿主工具与 MCP 只读工具）：返回全部条目标题、来源文件、行数、字符数和摘要，用于注入标题被省略或整理前总览。
- `meta_memory_update` 新增 `mode: "append"`：向已有条目末尾追加正文并保留原内容，条目不存在时拒绝、合并后重新校验单条上限与敏感信息；同时修正入口区段正文解析去掉首尾空行的不一致。
- 拆分 `engine/store.js`：格式/校验迁到 `engine/format.js`，锁与原子写迁到 `engine/fsutil.js`，快照与读取迁到 `engine/snapshot.js`；`store.js` 保留迁移、写入与全部兼容导出，行为不变。
- 重新定义项目目标与验收（README「目标与边界」）：主线改为新会话接手质量，按接手有效、内容减负、写入可靠、总控可用、绝对性能预算、维护可持续评估；`100×` 与 `源码砍半` 改为早期理想值/结构记录，不再作为验收指标。
- 借鉴现有记忆实现：`meta_memory_update` 说明加入先查重、只补实质变化、合并零散条目、临时约束不覆盖长期决策的整理规则（参考 Mem0 memory-triage）；README 新增「参考与取舍」，记录 Letta、Mem0、Basic Memory、Claude-Mem、Cline Memory Bank 及 Linear 界面模式的采用与不采用；总控去掉不可点击统计卡的悬停位移/阴影和图标旋转等假交互。
- 写入冲突保护：`meta_memory_update` 支持可选 `expectedRevision`，`meta_memory_read/list/health` 与成功的更新返回 `revision`；读取后记忆被改过时返回 `REVISION_CONFLICT` 和当前 `revision`，拒绝覆盖；MCP 读取与写入输出末尾附 `[revision ...]`。
- 状态检查更易懂：健康摘要不再输出内部 code，改用“有 N 项待整理：接手区偏长”这类可读标签；新增 `duplicate_content` 检测多个主题分片里的重复行（忽略接手区摘要）；面板项目详情显示“可以正常使用”或“有 N 项待整理”及原因，总控列表行显示待整理原因，工具说明写明这是只读整理清单不是打分。
- 总控筛选与排序：项目超过 1 个时显示按项目名/路径筛选、状态筛选、排序（默认顺序 / 最近更新 / 需整理优先 / 名称）、结果计数和无匹配清除；只有 1 个项目时自动隐藏，只筛项目列表，不提供记忆内容搜索。
- 待整理卡片增加“复制整理提示”按钮：复制一段让智能体先调用 `meta_memory_health`、按清单整理并复查的话术，不写入记忆、不增加注入；空态原有的“复制写入提示”保持不变。
- 修复锁残留：持有者退出或崩溃留下的空锁/损坏锁超过宽限期后可回收，不再永久卡住写入；写入时顺手清理崩溃残留的 `.tmp` / `.stale` 文件。
- 修复重复标题写入：迁移产生的同名 `-2.md` 在后续 `upsert` / `append` 时合并到规范分片并清理多余文件，避免旧正文残留和追加读错。
- 修复快照校验：每次读取都核对已知分片 stat，外部原地改写分片或新建 `.projectmemory/` 下一次读取立即生效。
- 修复分片解析：剥离 UTF-8 BOM，缺 H1 时文件名兜底去掉哈希后缀；条目校验按字符（码点）计数，标题上限 200 字符；注入截断不产生孤立代理字符。
- 补全敏感信息拦截：URL 内嵌凭据、大小写前缀令牌与裸 JWT；敏感信息与内网地址拦截策略保持严格。
- 面板与文案修正：不可读状态使用单独说明，不再误报 404；总控“需整理”统计、筛选、徽标统一（不可读单列）；项目行补字符数徽标；403 区分停用/无权限；网络错误与超时转为可读文案；清理未使用词条与不可达的 `disabled` 状态。
- MCP 与安全加固：`--read-only=true` 生效、写入成功回报 revision、错误消息抹掉本机绝对路径；导入合并拒绝同批重复标题；HTTP/工具/宿主错误统一脱敏；`top` 非整数明确报错。
- 维护与文档：doctor 补齐全部核心文件/脚本校验并在 CI 跑 doctor 冒烟；安装写 profile 失败回滚新建链接，卸载 JSON 解析错误给可读提示；主题分片按自然数字排序；同步 README 状态枚举/原因条数/字符数展示与基准记录。
- 写入边界加固：标题拒绝回车；「接手」区正文拒绝行首 `## `（防止被拆成新条目），主题分片正文仍原样保存；分片文件名按码点截断，不会截断 emoji；跨进程锁按规范化目录路径隔离（兼容尾斜杠、相对路径与 Windows 大小写），EPERM 仍视为进程存活。
- 工具与脚本：MCP 的 `meta_memory_list` / `meta_memory_health` 文本输出补 `[revision ...]`；安装脚本与 doctor 在非 Windows 平台比较链接目标时不再忽略大小写；新增安装/卸载/doctor 临时 profile 回归测试。
- 面板权限：无 peer 身份或缺少 principal 的请求默认拒绝，只允许宿主已认证的 owner 访问只读接口（与宿主 `PeerScope.principal` 契约一致）。
- 新增迁移、跨文件一致性、并发写、失败回滚、边界/敏感信息测试与可复现基准脚本。

## 1.0.0

首个公开版本。

- 包名统一为 `dsh-meta-memory`，工具统一为 `meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`。
- 新增零依赖 stdio MCP 桥，可让 Claude Code、Codex、Cursor 等客户端共享项目记忆，支持 `--read-only`。
- 新增可移植导出/导入命令与 `meta-memory/v2` JSON 格式。
- 加强写入安全：补充私钥、Bearer 令牌、npm/glpat 令牌检测；跨进程锁超时不再抢占活跃锁。
- 精简公开文档，补充版本策略、MCP 用法与隐私说明。