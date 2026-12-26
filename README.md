# 元记忆（dsh-meta-memory）

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="元记忆 dsh-meta-memory：DeepSeek Harness 的项目记忆插件">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

元记忆为 DSH 提供项目级长期记忆：把接手摘要和稳定结论保存在本地 Markdown，按需检索、按请求写入，也可以单独启用回合结束后的记忆学习。

## 界面预览

<p align="center">
  <img src="./assets/readme/overview-preview.png" width="100%" alt="元记忆单项目概览界面">
</p>

<p align="center">单项目概览：记忆新鲜度、本地注入预览、内容分类流线与规则文件卡片。</p>

## 快速开始

1. 重启 DSH，打开一个项目会话，从右上角「元记忆」或侧栏进入面板。
2. 新项目点击「初始化项目记忆」，生成一份最小 `PROJECT_MEMORY.md`；已有记忆不会被覆盖。
3. 开新会话后，智能体会在预算内看到接手区；需要细节时再按需检索。
4. 也可以直接告诉智能体要记住什么：

> 把「周会固定在周四下午，地点在三楼会议室」记到「决定」里，合并同主题的旧条目。

## 主要功能

- **项目记忆**：`PROJECT_MEMORY.md` 保存接手区，其余主题可以拆分到 `.projectmemory/`；支持分类、适用条件、保护、历史差异和单条恢复。
- **检索与召回**：默认本地词面检索，可选语义向量与重排；项目设置里可按当前问题自动召回（默认关闭），并支持输入框试算。
- **本轮参考**：右上角状态菜单显示本轮自动召回实际用到的条目，点击跳到详情，也可以对单条关闭自动召回。
- **复查与替代**：在条目详情设置复查日期或被哪条替代；到期待复查、已被替代的条目会弱化并跳过自动召回，但不会被删除。
- **相关条目**：条目详情底部列出最多 3 条相关条目，只使用本地检索。
- **学习与维护**：学习场景只决定关注内容，不会自动开启学习；自动提取、后台蒸馏、长期质量评估均默认关闭。
- **面板**：侧栏总览管理多个项目，单项目包含概览、接手区、目录、历史、学习、项目设置。
- **小元**：保留原外观、表情、双语气泡与装扮；音效默认静音，可在全局设置中开启。
- **跨项目习惯**：项目习惯与全局习惯独立开启；两者同时启用时优先使用项目范围。

## 安装

要求 DeepSeek Harness `0.3.0-rc.2+`、Node.js `20+`。

在 DSH 侧栏打开 **插件 → 添加插件**，输入 `dsh-meta-memory`，安装后启用并完全重启 DSH：

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

把 `desktop` 换成实际使用的 profile。升级可重新执行添加命令，或在面板设置 → 公告栏 → 版本更新中点击「安装更新」。卸载执行 `remove` 子命令。

<details>
<summary>更新方式说明</summary>

- 桌面端优先调用 DSH 宿主插件管理器原地更新，与「设置 → 插件」的更新走同一链路；完成后按提示刷新页面或重启，不要求先完全退出 DSH。
- 宿主管理器不可用或需要重启时，依次回退到提供公共更新 API 的插件市场、插件目录替换更新，并只保留最近一份旧版备份用于回退。
- 回退路径遇到 Windows 下由 pnpm 管理的桌面 profile 时，会提示完全退出 DSH 后执行 `dsh plugin --profile <profile> add dsh-meta-memory@<版本> --save-exact --ignore-scripts --config.minimum-release-age=0`，避免运行中文件占用、锁文件漂移和 pnpm 新包冷却策略拦截。
- 本地源码链接安装不会被自动覆盖，需要手动更新。

</details>

<details>
<summary>本地源码安装</summary>

在仓库目录运行 `node scripts/install.mjs`（Windows 也可运行 `install.ps1` 或 `install.bat`），安装或升级后完全重启 DSH；卸载运行 `node scripts/uninstall.mjs`。安装使用目录链接，卸载只移除链接，不删除仓库源码。

</details>

## 隐私与许可

- 记忆文件保存在项目内。接手摘要、召回摘录和工具结果可能进入 DSH 会话记录和所选模型；使用外部模型、向量检索或重排前，请检查提供方与数据范围。
- 学习状态默认位于 `~/.dsh/meta-memory/learning/`，可用 `DSH_META_MEMORY_HOME` 改变根目录。停用会保留已有数据；学习页的本机数据重置只清除学习状态，已写入项目的内容需另行恢复或删除。
- 敏感信息和提示注入识别是启发式检查。请勿将密钥、登录凭证或其他私密资料写入记忆；分享仓库前检查记忆文件、历史快照和项目习惯。
- 版本检查可能连接 npm 与 GitHub，可在全局设置关闭。更多说明见 [安全说明](./SECURITY.md)、[变更记录](./CHANGELOG.md)、[第三方声明](./THIRD_PARTY_NOTICES.md) 与 [MIT 许可](./LICENSE)。

## 赞赏支持

如果这个插件对你有帮助，可以请作者喝杯咖啡。赞赏完全自愿，不影响插件功能与后续更新。

<table>
  <tr>
    <td align="center"><img src="./assets/reward-qr-wechat.jpg" width="180" alt="微信赞赏码"><br>微信</td>
    <td align="center"><img src="./assets/reward-qr-alipay.jpg" width="180" alt="支付宝赞赏码"><br>支付宝</td>
  </tr>
</table>

<details>
<summary>进阶说明</summary>

### 学习与自动提取

进入项目的 **学习** 页。标准、开发、聊天、设计、自定义五种场景只调整关注内容，切换场景不会开启学习；希望只在明确要求时记录，可在项目设置把**写入时机**设为**仅明确要求**。

| 可选功能 | 默认 | 开启后的行为 |
| --- | --- | --- |
| 自动记忆提取 | 关 | 主会话完成后筛选用户原句，跳过临时任务、转述、拒绝记录和可识别的敏感内容 |
| 后台知识蒸馏 | 关 | 回合完成后按需检查已有资料，识别冲突、同主题证据和重复内容；只自动压缩确切重复行，不整条删除 |
| 长期质量评估 | 关 | 最多保存 40 道正反例，跟踪命中、误召回和历史回归 |
| 由 DSH 模型判断 | 关 | 提取开启后另行授权；只判断筛选后的原句，不能自拟正文或执行写入 |
| 按当前问题召回 | 关 | 按项目规则从本地挑选摘录，在本轮请求中提供给主会话 |

首次启用自动提取时默认自动处理，也可以切换到逐条审核；自动处理的候选最长保留约 30 天。模型辅助每批最多 4 句、合计 480 个 UTF-16 单位，输出上限 192 token；每项目每个本地自然日最多 12 次尝试。本地筛选、后台检查、回放和小元预设动作不主动请求生成模型。

### 召回与条目保护

- **按当前问题召回**：在 **项目设置 → 按当前问题召回** 开启，默认关闭。主会话收到新用户消息时，最多附加 3 条摘录，合计不超过 480 个 UTF-16 代码单元。召回本身不使用远端模型。
- **项目召回别名**：在召回设置中逐行填写项目惯用语，例如 `线上 = 生产环境`，只用于本地召回与试算，不改动用户原消息。
- **本轮参考**：点击右上角状态菜单查看本轮自动召回用到的条目；点击条目可直达详情，点击「下次不再自动召回」只排除自动召回，手动搜索仍可见。
- **复查与替代**：在 **目录 → 条目详情 → 条目信息** 设置复查日期（`YYYY-MM-DD`，到期含当天）和被哪条替代；信息保存在条目首行，不删除原条目。
- **保护条目**：在 **目录 → 选中条目 → 保护此条，禁止工具改写** 开启。手工编辑、通用文件工具、整库导入、冲突处理和历史恢复仍能改变文件。
- **自动召回跳过规则**：跳过子智能体、纯工具步骤、多用户消息批次、超过 1200 字符的请求和部分疑似敏感内容；条件需在问题中明确出现。
- **工具范围**：普通工作只提供检索和阅读，写入、整理、设置等工具按请求和开关开放；只读模式限制为检索、阅读和按需目录。
- **分页与覆盖**：工具目录每页 10 条，阅读每页约 1600 个 UTF-16 单位；正文读到末页后得到 `revision`，覆盖长条目必须携带 `expectedRevision`。

### 记忆文件

`PROJECT_MEMORY.md` 只保留入口与接手区：

```markdown
# 项目记忆

## 接手

- 目标　完成导出模块的分页与筛选。
- 下一步　补齐导出任务的空状态与错误提示。
```

其他主题放在 `.projectmemory/` 的独立分片：

```markdown
# 决定

> 类型：决策｜适用：当前项目

- 周会固定在周四下午，地点在三楼会议室。
```

英文项目使用 `## Handoff`。删除 DSH 会话不会删除项目记忆；移除项目目录后，本机学习状态和全局习惯仍可能保留。

### 配置

全局插件配置常用项：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关（重载生效） |
| `inject` | `true` | 是否注入项目记忆提示 |
| `maxInjectChars` | `1000` | 记忆内容预算，200–4000 字符；工具、说明和逐轮召回另计 |
| `tools` | `true` | 按当前请求提供工具 |
| `readOnlyTools` | `false` | 工具限制为阅读、检索和目录 |
| `settingsTool` | `false` | 明确请求设置时才提供，每次需单独确认 |
| `xiaoyuanTool` | `false` | 小元临时互动工具，仍受界面开关约束 |
| `xiaoyuanOutfit` | `false` | 允许临时换装，需要先启用小元互动工具 |
| `autoHabits` | `false` | 跨项目习惯摘要及习惯工具 |
| `autoEvolve` | `false` | 写入与整理提示，与后台蒸馏分开设置 |
| `memoryLimitChars` | `0` | 整理提醒阈值，0 关闭 |
| `httpApi` | `true` | 是否注册面板接口与事件流（重载生效） |
| `subagentMode` | `readonly` | 子智能体策略：只读 / 关闭 / 继承 |
| `ragEnabled` | `true` | 检索增强总开关；关闭后退回纯关键词，保留语义与重排配置 |
| `embeddingMode` | `local` | 语义来源：`local` 本机 / `openai` 兼容云端 / `off` 关闭 |
| `ollamaUrl` | `http://127.0.0.1:11434` | 本机部署服务地址，兼容 Ollama 与 OpenAI 风格本地服务 |
| `embeddingBaseUrl` / `embeddingModel` / `embeddingApiKey` | 空 | OpenAI 兼容 embedding 接口地址、模型与 Key |
| `rerankMode` | `off` | 重排：关闭 / OpenAI 风格 `/rerank` / 百炼 `qwen3-rerank`；可独立于语义召回使用 |
| `rerankBaseUrl` / `rerankModel` / `rerankApiKey` / `rerankTopN` | 空 / 空 / 空 / `10` | 重排地址、模型、Key 与候选数（3–20） |

API Key 也可用环境变量 `META_MEMORY_EMBED_KEY`、`META_MEMORY_RERANK_KEY`；`DASHSCOPE_API_KEY` 仅在请求阿里云百炼地址或 `dashscope` 重排时使用，不会发给其他接口。快照、工具返回和面板不会回显明文 Key。其余项目设置在面板修改，场景、召回别名、保护等保存在 `.projectmemory/settings.json`；学习授权与候选单独保存在本机用户目录，项目文件无法自行开启学习。

### 小元扩展与开发

在 `src/client/03-yuan-behavior.js` 中用 `registerYuanPack(id, rules)` 注册行为规则，返回值用于移除这一组。规则按权重选择，支持 `poke`、`idle`，可配置 `when`、`reaction`、`sound` 和中英短句数组。音符包络与音色位于 `04-yuan-sound.js`，控件位于 `05-yuan-controls.js`。

```js
registerYuanPack('morning-hello', [{
  id: 'early', event: 'poke', weight: 45,
  when: c => c.count === 1 && c.hour < 9,
  reaction: 'nod', sound: 'tap',
  zh: ['早呀，伸个懒腰。'], en: ['Morning! Tiny stretch.'],
}])
```

修改源码后执行 `npm run build:client`、`npm test`。可选检查：`npm run evaluate:learning`（合成提取、隐私边界、回归拦截与模拟时间）、`node test/sdk-runtime.mjs`（官方 DSH 工具服务的 9 回合联测，不连接模型）。若 SDK 在其他项目，将 `DSH_SDK_ROOT` 指向含 `node_modules` 的目录。

</details>