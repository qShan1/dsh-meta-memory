/**
 * 元记忆（dsh-meta-memory）— 浏览器侧只读面板。
 *
 * 加载契约：window.__ModuleLoader__.load({ id, factory })；exports = { name, inject, apply }。
 * 展示：项目总控 + 单项目概览 / 接手区 / 分类目录 / 设置；状态用静态符号与文字表示，不用红绿状态色。
 * 定位：记忆写入、检索、健康检查由智能体通过工具完成；面板负责查看、分类浏览、复制指令与界面偏好。
 * 数据来自 /dsh-meta-memory/api/*，不轮询、不驻留后台任务。
 *
 * 座位：
 *   - plugins.bundle.config（插件详情）
 *   - sidebar.panellist + main（侧栏入口与主面板：项目级总控台）
 *   - conversation.view（当前对话页标签页：单项目视图）
 *   - conversation.session.header.utilities（当前对话页右上角「元记忆」按钮，点开主面板）
 */

window.__ModuleLoader__.load({
  id: 'dsh-meta-memory',
  factory(require) {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const NS = 'metaMemory'
    const PACKAGE = 'dsh-meta-memory'
    const PANEL = 'meta-memory'
    const API = '/dsh-meta-memory/api'
    const PREFS_KEY_PREFIX = 'dsh-meta-memory:ui-prefs:'
    const TAB_IDS = ['overview', 'handoff', 'tree', 'settings']
    const STATES = {
      missing: 'state.missing',
      empty: 'state.empty',
      ready: 'state.ready',
      attention: 'state.attention',
      error: 'state.error',
    }
    const UI_DEFAULTS = Object.freeze({
      defaultTab: 'overview',
      density: 'comfortable',
      motion: 'full',
      accent: 'theme',
      autoRefresh: true,
      motionCards: true,
      motionTabs: true,
      motionButtons: true,
      motionLoading: true,
      motionToast: true,
    })

    // 目录自动分类：按标题关键词归到固定主题，未命中的进「其他」。
    const CATEGORIES = [
      { id: 'progress', icon: 'inbox', key: 'cat.progress', re: /接手|当前|进展|下一步|待办|计划|目标/ },
      { id: 'design', icon: 'layers', key: 'cat.design', re: /方案|架构|决策|设计|实现|要点|选型|评估|思路/ },
      { id: 'rules', icon: 'shield', key: 'cat.rules', re: /规则|约定|约束|规范|边界|禁止|权限|要求/ },
      { id: 'workflow', icon: 'flow', key: 'cat.workflow', re: /流程|步骤|操作|安装|部署|使用|用法|命令|入口|导出|导入|指南/ },
      { id: 'troubleshoot', icon: 'wrench', key: 'cat.troubleshoot', re: /排错|故障|问题|坑|修复|错误|兼容|排查|注意/ },
      { id: 'reference', icon: 'file', key: 'cat.reference', re: /参考|资料|说明|记录|清单|索引|附录/ },
      { id: 'other', icon: 'tag', key: 'cat.other', re: /.*/ },
    ]

    const DICT_ZH = {
      'meta.title': '元记忆',
      'meta.description': '把项目根的 PROJECT_MEMORY.md 入口与 .projectmemory/ 主题分片变成智能体工作记忆：接手区注入、智能体读写与健康检查、只读面板。',
      'tab.memory': '元记忆',
      'tab.overview': '概览',
      'tab.handoff': '接手区',
      'tab.tree': '目录',
      'tab.settings': '设置',
      'tab.listLabel': '元记忆视图',
      'panel.title': '元记忆',
      'panel.subtitle': '项目记忆的接手区、分类目录与整理状态。',
      'hub.title': '元记忆',
      'hub.subtitle': '跨项目查看记忆状态、处理待整理项与界面设置。',
      'hub.projects': '项目',
      'hub.projectCount': '{count} 个项目',
      'hub.statReady': '正常',
      'hub.statAttention': '需整理',
      'hub.statMissing': '未建立',
      'hub.statBudget': '注入预算',
      'hub.issuePrefix': '待整理：',
      'hub.projectEntries': '{count} 条',
      'hub.projectChars': '{count} 字符',
      'hub.attentionTitle': '待整理清单',
      'hub.attentionBadge': '{count} 项',
      'hub.attentionHint': '发给谁：对应项目的对话智能体。点「复制整理指令」后，粘贴到该项目的对话窗口发送。',
      'hub.attentionUnlabeled': '有待整理项',
      'hub.filterLabel': '筛选项目',
      'hub.filterPlaceholder': '按项目名或路径筛选',
      'hub.filterAll': '全部状态',
      'hub.filterAttention': '需整理',
      'hub.filterReady': '可正常使用',
      'hub.filterMissing': '未建立 / 空记忆',
      'hub.filterOther': '其他（不可读）',
      'hub.sortLabel': '排序',
      'hub.sortDefault': '默认顺序',
      'hub.sortRecent': '最近更新',
      'hub.sortAttention': '需整理优先',
      'hub.sortName': '名称排序',
      'hub.showingCount': '显示 {shown} / {total} 个项目',
      'hub.noMatch': '没有匹配的项目',
      'hub.noMatchHint': '换个关键词或筛选条件，或清除后查看全部项目。',
      'hub.clearFilters': '清除筛选',
      'hub.back': '返回总控',
      'hub.empty': '还没有已知项目。',
      'hub.emptyHint': 'DSH 侧栏里的工作区会自动列在这里，重启后仍然保留；还没有工作区时，在 DSH 中添加或打开一个项目即可。',
      'action.refresh': '刷新',
      'action.retry': '重试',
      'action.copy': '复制',
      'action.copied': '已复制',
      'action.open': '打开',
      'action.settings': '设置',
      'status.project': '项目',
      'status.entries': '条目',
      'status.chars': '字符',
      'status.lines': '正文行数',
      'status.updatedAt': '最近更新',
      'status.injectOn': '注入已开',
      'status.injectOff': '注入已关',
      'status.toolsOn': '工具已开',
      'status.toolsOff': '工具已关',
      'status.budget': '注入预算 ≤ {count} 字符',
      'state.missing': '未建立',
      'state.empty': '空记忆',
      'state.ready': '可正常使用',
      'state.attention': '需整理',
      'state.attentionCount': '需整理 · {count} 项',
      'state.error': '不可读',
      'health.ready': '记忆状态良好',
      'health.readyHint': '接手区已就绪，没有发现偏长、重复、汇报式或敏感内容。',
      'health.attention': '有 {count} 项需要整理',
      'health.attentionHint': '只是整理提示，不影响读取；整理操作由智能体执行。',
      'health.recipient': '发给谁：当前项目对话里的智能体',
      'health.copyHint': '复制整理指令，粘贴到当前项目的对话窗口发送。',
      'health.copyPrompt': '复制整理指令',
      'health.promptText': '请整理当前项目「{project}」的元记忆：先调用 meta_memory_health 查看完整清单，当前已知 {count} 项待整理（{issues}）。按提示逐项处理，只删汇报式内容、流水账、重复和无效条目，保留仍有效的结论和约束；整理后再调用 meta_memory_health 复查。',
      'health.code.duplicate_titles': '有重复标题',
      'health.code.duplicate_content': '有重复内容',
      'health.code.no_handoff': '缺少接手区',
      'health.code.handoff_too_long': '接手区偏长',
      'health.code.report_like': '混入汇报式内容',
      'health.code.long_sections': '有条目偏大',
      'health.code.long_memory': '整体偏长',
      'health.code.sensitive': '疑似敏感信息',
      'overview.categories': '内容分类',
      'overview.categoriesHint': '按主题自动归类，点一个分类直接进入目录。',
      'overview.viewAll': '查看全部条目',
      'overview.viewHandoff': '查看接手区',
      'overview.noSections': '还没有可分类的条目。',
      'handoff.injectNote': '新会话会自动注入这段接手区（预算 ≤ {count} 字符）。',
      'cat.all': '全部',
      'cat.progress': '进展与接手',
      'cat.design': '方案与决策',
      'cat.rules': '约定与规则',
      'cat.workflow': '流程与操作',
      'cat.troubleshoot': '排错与经验',
      'cat.reference': '资料与记录',
      'cat.other': '其他',
      'dir.filterPlaceholder': '筛选条目名称或摘要',
      'dir.clear': '清除筛选',
      'dir.noMatch': '没有匹配的条目',
      'dir.noMatchHint': '换个关键词或分类试试。',
      'dir.groupCount': '{count} 条',
      'dir.showingCount': '显示 {shown} / {total} 条',
      'outline.count': '共 {count} 条',
      'outline.hint': '从目录选择一条查看全文。',
      'detail.lines': '{count} 行',
      'detail.chars': '{count} 字符',
      'detail.close': '收起',
      'detail.copy': '复制',
      'detail.file': '文件',
      'refresh.refreshing': '刷新中…',
      'refresh.noteChanged': '已刷新 · 有更新',
      'refresh.noteSame': '已刷新 · 暂无变化',
      'refresh.at': '{time}',
      'toast.copied': '已复制到剪贴板',
      'toast.copyFailed': '复制失败，请手动选择文本复制',
      'toast.promptCopied': '已复制整理指令，去当前对话粘贴发送给智能体',
      'toast.writePromptCopied': '已复制写入指令，去当前对话粘贴发送给智能体',
      'toast.detailCopied': '已复制条目正文',
      'toast.pathCopied': '已复制项目路径',
      'toast.refreshedChanged': '已刷新：发现内容更新',
      'toast.refreshedSame': '已刷新：暂无变化',
      'toast.preferencesSaved': '界面偏好已保存',
      'toast.preferencesReset': '已恢复默认设置',
      'toast.settingsSaved': '插件设置已保存并立即生效',
      'settings.title': '设置',
      'settings.subtitle': '界面偏好仅按当前项目保存（不读写全局默认）；插件开关与注入预算会保存到 DSH 配置。',
      'settings.appearance': '界面与交互',
      'settings.defaultTab': '默认打开页',
      'settings.defaultTabHint': '打开项目记忆时先显示哪一页。',
      'settings.density': '界面密度',
      'settings.densityComfortable': '舒适',
      'settings.densityCompact': '紧凑',
      'settings.motion': '动效',
      'settings.motionFull': '标准',
      'settings.motionReduced': '减弱',
      'settings.motionHint': '选「减弱」会暂停全部过渡与动画；选「标准」后按下面的细项生效。',
      'settings.motionDisabledHint': '总动效为「减弱」时此项暂停。',
      'settings.motionCards': '页面与卡片入场',
      'settings.motionTabs': '标签切换滑动',
      'settings.motionButtons': '悬停与按下反馈',
      'settings.motionLoading': '刷新旋转与骨架加载',
      'settings.motionToast': '提示条弹出',
      'settings.accent': '强调色',
      'settings.accentTheme': '主题蓝',
      'settings.accentViolet': '靛紫',
      'settings.accentAmber': '暖橙',
      'settings.autoRefresh': '回到页面时自动刷新',
      'settings.autoRefreshHint': '切回 DSH 时静默检查记忆变化，不轮询。',
      'settings.plugin': '插件设置',
      'settings.pluginHint': '以下开关和预算写入 DSH 插件配置并立即生效；插件总开关仍在 DSH 插件设置里修改。',
      'settings.saving': '保存中…',
      'settings.enabled': '插件总开关',
      'settings.enabledHint': '插件总开关只能在 DSH 插件设置中修改；其余项修改后无需重载。',
      'settings.inject': '记忆注入',
      'settings.injectHint': '向新会话注入接手区和元记忆用法提示；关闭后不占上下文。',
      'settings.tools': '智能体工具',
      'settings.toolsHint': '允许智能体检索、读写和检查项目记忆；关闭后工具调用会返回停用提示。',
      'settings.budget': '注入预算',
      'settings.budgetHint': '200–4000 字符；越大注入越完整，建议 400–800。回车或失焦保存。',
      'settings.charsUnit': '字符',
      'settings.on': '已开启',
      'settings.off': '已关闭',
      'settings.habits': '习惯与自进化',
      'settings.habitsHint': '可选能力，默认关闭；只通过注入指令与工具工作，不运行后台任务。',
      'settings.autoHabits': '自动累积用户习惯',
      'settings.autoHabitsHint': '开启后，每次注入会附上跨项目的用户习惯，并提示智能体用 meta_memory_habit 记录稳定偏好和明确纠正；不记一次性要求、项目细节、密钥或隐私。',
      'settings.autoEvolve': '自进化整理记忆',
      'settings.autoEvolveHint': '开启后，提示智能体在发现过时结论、矛盾或健康整理项时，主动更新、合并或清理记忆并复查；只改记忆文件。',
      'settings.memoryLimit': '记忆瘦身上限',
      'settings.memoryLimitHint': '记忆总字符超过此值时，注入会提示智能体在完成主任务后压缩整理；0 或不限表示不限制（默认关闭）。',
      'settings.unlimited': '不限',
      'settings.prefsScope': '界面偏好按当前项目保存：',
      'settings.prefsNoProject': '界面偏好按项目保存；请进入具体项目后在设置页修改（这里不读写全局默认）。',
      'settings.scene': '记忆场景',
      'settings.sceneHint': '只调整注入提示的记录重点；记忆文件格式与工具不变。',
      'settings.sceneGeneral': '通用',
      'settings.sceneDev': '开发',
      'settings.sceneChat': '聊天',
      'settings.rules': '规则文件（AGENTS.md）',
      'settings.rulesHint': 'DSH 自动读取的全局与项目级规则；这里只读展示，不修改文件。',
      'settings.rulesGlobal': '全局',
      'settings.rulesProject': '项目级',
      'settings.rulesPresent': '已读取',
      'settings.rulesMissing': '未创建',
      'settings.rulesChars': '{chars} 字符 · {lines} 行',
      'settings.rulesShow': '查看内容',
      'settings.habitsStore': '用户习惯库',
      'settings.habitsStoreOn': '已开启 · {chars} 字符',
      'settings.habitsStoreEmpty': '已开启 · 暂无记录',
      'settings.habitsStoreOff': '未开启',
      'settings.habitsPathHint': '用户习惯单独保存在 ~/.dsh/meta-memory/USER_HABITS.md，与项目记忆分开。',
      'settings.project': '当前项目',
      'settings.projectFile': '记忆入口',
      'settings.projectDir': '项目目录',
      'settings.reset': '恢复默认设置',
      'settings.back': '返回',
      'settings.backToMemory': '返回记忆',
      'settings.backToProjects': '返回项目',
      'empty.noMemory': '这个项目还没有 PROJECT_MEMORY.md。',
      'empty.noMemoryHint': '在对话里告诉智能体要记住的内容，它会通过 meta_memory_update 写入；面板只读。',
      'empty.copyPrompt': '复制写入指令',
      'empty.copyHint': '复制后粘贴到当前对话，发送给智能体。',
      'empty.promptText': '请用元记忆把当前项目面向智能体执行的约定、关键决策和下一步记到 PROJECT_MEMORY.md，不写汇报和流水账。',
      'error.load': '加载失败：{message}',
      'error.auth': '登录状态已失效（{status}）：重新打开 DSH 或刷新页面。',
      'error.route': '接口未加载（404）：确认插件已启用并完全重启 DSH。',
      'error.disabled': '元记忆插件已停用：在 DSH 插件设置里开启后重试。',
      'error.settingsUnavailable': '无法保存设置：当前 DSH 环境没有开放插件设置写入服务。',
      'error.forbidden': '没有权限访问这个项目的元记忆（仅限本人会话）。',
      'error.unreadable': '记忆文件存在，但当前读不出来：检查文件权限、占用情况后重试。',
      'error.network': '网络请求失败：确认 DSH 仍在运行后重试。',
      'error.timeout': '请求超时：稍后重试。',
      'loading': '加载中…',
      'hint.readonly': '面板只读查看记忆；写入、检索和健康检查由智能体通过工具完成；插件设置可在本页调整。',
      'time.never': '还没有',
    }

    const DICT_EN = {
      'meta.title': 'Meta Memory',
      'meta.description': 'Turns the PROJECT_MEMORY.md entry and .projectmemory/ topic shards in the project into agent working memory: handoff injection, agent tools and health checks, read-only panel.',
      'tab.memory': 'Meta Memory',
      'tab.overview': 'Overview',
      'tab.handoff': 'Handoff',
      'tab.tree': 'Outline',
      'tab.settings': 'Settings',
      'tab.listLabel': 'Meta Memory views',
      'panel.title': 'Meta Memory',
      'panel.subtitle': 'Handoff, categorized outline and tidy status for this project.',
      'hub.title': 'Meta Memory',
      'hub.subtitle': 'Project memory status, tidy queue and interface settings.',
      'hub.projects': 'Projects',
      'hub.projectCount': '{count} projects',
      'hub.statReady': 'Ready',
      'hub.statAttention': 'Needs tidy',
      'hub.statMissing': 'Not created',
      'hub.statBudget': 'Inject budget',
      'hub.issuePrefix': 'To tidy: ',
      'hub.projectEntries': '{count} entries',
      'hub.projectChars': '{count} chars',
      'hub.attentionTitle': 'Tidy queue',
      'hub.attentionBadge': '{count} items',
      'hub.attentionHint': 'Recipient: the agent in that project\'s conversation. Copy a tidy prompt, then paste it into that project\'s chat.',
      'hub.attentionUnlabeled': 'Needs tidy',
      'hub.filterLabel': 'Filter projects',
      'hub.filterPlaceholder': 'Filter by project name or path',
      'hub.filterAll': 'All states',
      'hub.filterAttention': 'Needs tidy',
      'hub.filterReady': 'Ready to use',
      'hub.filterMissing': 'Not created / empty',
      'hub.filterOther': 'Other (unreadable)',
      'hub.sortLabel': 'Sort',
      'hub.sortDefault': 'Default order',
      'hub.sortRecent': 'Recently updated',
      'hub.sortAttention': 'Needs tidy first',
      'hub.sortName': 'Name',
      'hub.showingCount': 'Showing {shown} / {total} projects',
      'hub.noMatch': 'No matching projects',
      'hub.noMatchHint': 'Try another keyword or filter, or clear filters to see all projects.',
      'hub.clearFilters': 'Clear filters',
      'hub.back': 'Back to hub',
      'hub.empty': 'No known projects yet.',
      'hub.emptyHint': 'Workspaces in the DSH sidebar are listed here automatically and stay after restart; add or open a project in DSH to get started.',
      'action.refresh': 'Refresh',
      'action.retry': 'Retry',
      'action.copy': 'Copy',
      'action.copied': 'Copied',
      'action.open': 'Open',
      'action.settings': 'Settings',
      'status.project': 'Project',
      'status.entries': 'Entries',
      'status.chars': 'Chars',
      'status.lines': 'Body lines',
      'status.updatedAt': 'Updated',
      'status.injectOn': 'Injection on',
      'status.injectOff': 'Injection off',
      'status.toolsOn': 'Tools on',
      'status.toolsOff': 'Tools off',
      'status.budget': 'Inject ≤ {count} chars',
      'state.missing': 'Not created',
      'state.empty': 'Empty',
      'state.ready': 'Ready to use',
      'state.attention': 'Needs tidy',
      'state.attentionCount': 'Needs tidy · {count}',
      'state.error': 'Unreadable',
      'health.ready': 'Memory looks good',
      'health.readyHint': 'Handoff is present; no length, duplicate, report-like or sensitive-content issues found.',
      'health.attention': '{count} item(s) need tidying',
      'health.attentionHint': 'These are tidy-up hints only and do not block reading; tidying is done by the agent.',
      'health.recipient': 'Recipient: the agent in this project\'s conversation',
      'health.copyHint': 'Copy the tidy prompt and paste it into this project\'s conversation.',
      'health.copyPrompt': 'Copy tidy prompt',
      'health.promptText': 'Please tidy the Meta Memory of this project "{project}": call meta_memory_health for the full list first; {count} item(s) are known now ({issues}). Handle them one by one: remove only reports, activity logs, duplicates and stale content, keep valid conclusions and constraints, then call meta_memory_health again to verify.',
      'health.code.duplicate_titles': 'Duplicate titles',
      'health.code.duplicate_content': 'Duplicate content',
      'health.code.no_handoff': 'Missing handoff',
      'health.code.handoff_too_long': 'Handoff too long',
      'health.code.report_like': 'Report-like content',
      'health.code.long_sections': 'Oversized entry',
      'health.code.long_memory': 'Memory overall too long',
      'health.code.sensitive': 'Possible sensitive data',
      'overview.categories': 'Categories',
      'overview.categoriesHint': 'Grouped by topic; open a category to browse the outline.',
      'overview.viewAll': 'Browse all entries',
      'overview.viewHandoff': 'Open handoff',
      'overview.noSections': 'No entries to categorize yet.',
      'handoff.injectNote': 'New conversations inject this handoff automatically (budget ≤ {count} chars).',
      'cat.all': 'All',
      'cat.progress': 'Progress & handoff',
      'cat.design': 'Design & decisions',
      'cat.rules': 'Rules & conventions',
      'cat.workflow': 'Workflow & how-to',
      'cat.troubleshoot': 'Troubleshooting',
      'cat.reference': 'Reference & notes',
      'cat.other': 'Other',
      'dir.filterPlaceholder': 'Filter entry titles or summaries',
      'dir.clear': 'Clear filter',
      'dir.noMatch': 'No matching entries',
      'dir.noMatchHint': 'Try another keyword or category.',
      'dir.groupCount': '{count} entries',
      'dir.showingCount': 'Showing {shown} / {total} entries',
      'outline.count': '{count} entries',
      'outline.hint': 'Pick an entry to read it here.',
      'detail.lines': '{count} lines',
      'detail.chars': '{count} chars',
      'detail.close': 'Close',
      'detail.copy': 'Copy',
      'detail.file': 'File',
      'refresh.refreshing': 'Refreshing…',
      'refresh.noteChanged': 'Refreshed · updated',
      'refresh.noteSame': 'Refreshed · no changes',
      'refresh.at': '{time}',
      'toast.copied': 'Copied to clipboard',
      'toast.copyFailed': 'Copy failed; select the text and copy manually',
      'toast.promptCopied': 'Tidy prompt copied; paste it into the project chat for the agent',
      'toast.writePromptCopied': 'Write prompt copied; paste it into the chat for the agent',
      'toast.detailCopied': 'Entry copied',
      'toast.pathCopied': 'Project path copied',
      'toast.refreshedChanged': 'Refreshed: content updated',
      'toast.refreshedSame': 'Refreshed: no changes',
      'toast.preferencesSaved': 'Interface preferences saved',
      'toast.preferencesReset': 'Preferences reset',
      'toast.settingsSaved': 'Plugin settings saved and applied',
      'settings.title': 'Settings',
      'settings.subtitle': 'Interface preferences are saved per current project (no global defaults are read or written); plugin switches and budget are saved to DSH config.',
      'settings.appearance': 'Appearance & interaction',
      'settings.defaultTab': 'Default tab',
      'settings.defaultTabHint': 'Which tab opens first for a project.',
      'settings.density': 'Density',
      'settings.densityComfortable': 'Comfortable',
      'settings.densityCompact': 'Compact',
      'settings.motion': 'Motion',
      'settings.motionFull': 'Standard',
      'settings.motionReduced': 'Reduced',
      'settings.motionHint': 'Reduced pauses all transitions and animations; Standard applies the detail toggles below.',
      'settings.motionDisabledHint': 'Paused while motion is set to Reduced.',
      'settings.motionCards': 'Page and card entrance',
      'settings.motionTabs': 'Tab indicator slide',
      'settings.motionButtons': 'Hover and press feedback',
      'settings.motionLoading': 'Refresh spin and skeleton loading',
      'settings.motionToast': 'Toast pop-in',
      'settings.accent': 'Accent color',
      'settings.accentTheme': 'Theme blue',
      'settings.accentViolet': 'Indigo',
      'settings.accentAmber': 'Amber',
      'settings.autoRefresh': 'Refresh when returning to the page',
      'settings.autoRefreshHint': 'Silently check for changes when returning to DSH; no polling.',
      'settings.plugin': 'Plugin settings',
      'settings.pluginHint': 'These switches and the budget are written to DSH plugin config and apply immediately; the master switch stays in DSH plugin settings.',
      'settings.saving': 'Saving…',
      'settings.enabled': 'Master switch',
      'settings.enabledHint': 'The master switch only lives in DSH plugin settings; everything else applies without reloading.',
      'settings.inject': 'Memory injection',
      'settings.injectHint': 'Injects the handoff and Meta Memory usage hints into new conversations; off uses no context.',
      'settings.tools': 'Agent tools',
      'settings.toolsHint': 'Lets the agent search, read/write and check project memory; when off, tool calls return a disabled notice.',
      'settings.budget': 'Injection budget',
      'settings.budgetHint': '200–4000 chars; larger injects more, recommended 400–800. Press Enter or blur to save.',
      'settings.charsUnit': 'chars',
      'settings.on': 'On',
      'settings.off': 'Off',
      'settings.habits': 'Habits & self-evolution',
      'settings.habitsHint': 'Optional, off by default; uses injected instructions and tools only, with no background tasks.',
      'settings.autoHabits': 'Auto-accumulate user habits',
      'settings.autoHabitsHint': 'When on, injection includes cross-project user habits and asks the agent to record stable preferences and explicit corrections via meta_memory_habit; skips one-off requests, project details, secrets and private data.',
      'settings.autoEvolve': 'Self-evolving memory tidy-up',
      'settings.autoEvolveHint': 'When on, the agent is prompted to update, merge or prune stale/conflicting memory after a health check and re-verify; memory files only.',
      'settings.memoryLimit': 'Memory slimming limit',
      'settings.memoryLimitHint': 'When total memory chars exceed this value, injection prompts the agent to compact memory after the current task; 0 or Unlimited means no limit (off by default).',
      'settings.unlimited': 'Unlimited',
      'settings.prefsScope': 'UI preferences are saved for this project:',
      'settings.prefsNoProject': 'UI preferences are saved per project; open a project and change them in its settings (no global defaults are read or written here).',
      'settings.scene': 'Memory scene',
      'settings.sceneHint': 'Only adjusts what the injection prompt emphasizes; memory files and tools stay the same.',
      'settings.sceneGeneral': 'General',
      'settings.sceneDev': 'Dev',
      'settings.sceneChat': 'Chat',
      'settings.rules': 'Rule files (AGENTS.md)',
      'settings.rulesHint': 'Global and project-level rules loaded by DSH; shown read-only here, never edited.',
      'settings.rulesGlobal': 'Global',
      'settings.rulesProject': 'Project',
      'settings.rulesPresent': 'Loaded',
      'settings.rulesMissing': 'Not created',
      'settings.rulesChars': '{chars} chars · {lines} lines',
      'settings.rulesShow': 'View content',
      'settings.habitsStore': 'Habit store',
      'settings.habitsStoreOn': 'On · {chars} chars',
      'settings.habitsStoreEmpty': 'On · no entries yet',
      'settings.habitsStoreOff': 'Off',
      'settings.habitsPathHint': 'User habits live separately in ~/.dsh/meta-memory/USER_HABITS.md.',
      'settings.project': 'Current project',
      'settings.projectFile': 'Memory entry',
      'settings.projectDir': 'Project directory',
      'settings.reset': 'Reset preferences',
      'settings.back': 'Back',
      'settings.backToMemory': 'Back to memory',
      'settings.backToProjects': 'Back to projects',
      'empty.noMemory': 'This project has no PROJECT_MEMORY.md yet.',
      'empty.noMemoryHint': 'Tell the agent what to remember in chat; it writes via meta_memory_update. This panel is read-only.',
      'empty.copyPrompt': 'Copy write prompt',
      'empty.copyHint': 'Copy, then paste into the current conversation for the agent.',
      'empty.promptText': "Use Meta Memory to save this project's agent-facing conventions, key decisions and next steps to PROJECT_MEMORY.md; no reports or activity logs.",
      'error.load': 'Failed to load: {message}',
      'error.auth': 'Session expired ({status}): reopen DSH or refresh the page.',
      'error.route': 'API not loaded (404): make sure the plugin is enabled and DSH was fully restarted.',
      'error.disabled': 'Meta Memory is disabled: enable the plugin in DSH settings and try again.',
      'error.settingsUnavailable': 'Cannot save settings: this DSH environment has no plugin settings write service.',
      'error.forbidden': 'You do not have access to this project\'s Meta Memory (owner session only).',
      'error.unreadable': 'The memory file exists but cannot be read: check file permissions or locks and try again.',
      'error.network': 'Network request failed: make sure DSH is still running and try again.',
      'error.timeout': 'Request timed out: try again later.',
      'loading': 'Loading…',
      'hint.readonly': 'Read-only memory view: writing, search and health checks are done by the agent via tools; plugin settings can be changed on this page.',
      'time.never': 'Never',
    }

    function fallbackT(key, params) {
      const template = DICT_ZH[key] ?? key
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? `${params[name]}` : match))
    }

    const HEALTH_CODES = new Set([
      'duplicate_titles', 'duplicate_content', 'no_handoff', 'handoff_too_long',
      'report_like', 'long_sections', 'long_memory', 'sensitive',
    ])

    function healthLabel(t, code, fallback = '') {
      return HEALTH_CODES.has(code) ? t(`health.code.${code}`) : (fallback || code || '')
    }

    function normalizePrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const defaultTab = ['overview', 'handoff', 'tree'].includes(value.defaultTab) ? value.defaultTab : UI_DEFAULTS.defaultTab
      const density = value.density === 'compact' ? 'compact' : 'comfortable'
      const motion = value.motion === 'reduced' ? 'reduced' : 'full'
      const accent = ['theme', 'violet', 'amber'].includes(value.accent) ? value.accent : UI_DEFAULTS.accent
      const autoRefresh = value.autoRefresh !== false
      const motionCards = value.motionCards !== false
      const motionTabs = value.motionTabs !== false
      const motionButtons = value.motionButtons !== false
      const motionLoading = value.motionLoading !== false
      const motionToast = value.motionToast !== false
      return { defaultTab, density, motion, accent, autoRefresh, motionCards, motionTabs, motionButtons, motionLoading, motionToast }
    }

    /** 按项目路径生成偏好存储键；没有项目路径时返回空串，只用内存默认值，不读写全局键。 */
    function prefsStorageKey(workspace) {
      let path = typeof workspace === 'string' ? workspace.trim().replace(/\\/g, '/') : ''
      if (path === '') return ''
      if (path.length > 1) path = path.replace(/\/+$/, '')
      if (/^[A-Za-z]:\//.test(path)) path = path.toLowerCase()
      return PREFS_KEY_PREFIX + path
    }

    function readPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key === '' || typeof localStorage === 'undefined') return { ...UI_DEFAULTS }
        const raw = localStorage.getItem(key)
        if (!raw) return { ...UI_DEFAULTS }
        return normalizePrefs(JSON.parse(raw))
      } catch {
        return { ...UI_DEFAULTS }
      }
    }

    function writePrefs(workspace, prefs) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(prefs))
      } catch { /* 存储不可用时只在当前会话生效 */ }
    }

    function clearPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.removeItem(key)
      } catch { /* 存储不可用时忽略 */ }
    }

    function useUiPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      const [state, setState] = useState(() => ({ key, prefs: readPrefs(workspace) }))
      const current = state !== null && typeof state === 'object' && state.key === key ? state.prefs : readPrefs(workspace)
      useEffect(() => {
        setState((prev) => (prev !== null && typeof prev === 'object' && prev.key === key ? prev : { key, prefs: readPrefs(workspace) }))
      }, [key, workspace])
      const prefs = normalizePrefs(current)
      const updatePrefs = useCallback((patch) => {
        setState((prev) => {
          const base = prev !== null && typeof prev === 'object' && prev.key === key ? prev.prefs : readPrefs(workspace)
          const next = normalizePrefs({ ...normalizePrefs(base), ...(patch ?? {}) })
          writePrefs(workspace, next)
          return { key, prefs: next }
        })
      }, [key, workspace])
      const resetPrefs = useCallback(() => {
        clearPrefs(workspace)
        setState({ key, prefs: { ...UI_DEFAULTS } })
      }, [key, workspace])
      return [prefs, updatePrefs, resetPrefs]
    }

    function categoryOf(section) {
      const title = String(section?.title ?? '')
      for (const category of CATEGORIES) {
        if (category.re.test(title)) return category.id
      }
      return 'other'
    }

    function groupedSections(sections) {
      const buckets = new Map(CATEGORIES.map((category) => [category.id, []]))
      for (const section of Array.isArray(sections) ? sections : []) {
        const id = categoryOf(section)
        buckets.get(id).push(section)
      }
      return CATEGORIES
        .map((category) => ({ ...category, sections: buckets.get(category.id) }))
        .filter((group) => group.sections.length > 0)
    }

    function clockOf(ms) {
      try {
        const date = new Date(ms)
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      } catch {
        return ''
      }
    }

    function formatTime(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      try {
        return new Intl.DateTimeFormat(undefined, {
          year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(new Date(ms))
      } catch {
        try { return new Date(ms).toLocaleString() } catch { return '' }
      }
    }

    // 样式只用 --dsw-alias-* / --dsh-* 主题令牌（带主题回退值）；强调色可在设置里切换。
    // 动效只跟随交互与状态变化，不保留任何持续循环的装饰动画。
    const CSS = `
.fm-root{--fm-radius:14px;--fm-ease:cubic-bezier(.22,.8,.26,1);
  --fm-accent:var(--dsw-alias-state-business-primary,#4f6bed);
  --fm-accent-soft:rgba(79,107,237,.10);
  --fm-accent-soft:color-mix(in srgb,var(--fm-accent) 11%,transparent);
  --fm-accent-line:rgba(79,107,237,.38);
  --fm-accent-line:color-mix(in srgb,var(--fm-accent) 42%,var(--dsw-alias-border-l2,rgba(0,0,0,.14)));
  height:100%;width:100%;min-width:0;overflow:auto;box-sizing:border-box;position:relative;container:fm / inline-size;
  background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  padding:var(--dsh-frame-top-clearance,20px) 0 36px;font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit);
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.fm-root[data-accent="violet"]{--fm-accent:#6558d9;--fm-accent-soft:rgba(101,88,217,.11);--fm-accent-line:rgba(101,88,217,.42)}
.fm-root[data-accent="amber"]{--fm-accent:#c07a12;--fm-accent-soft:rgba(192,122,18,.12);--fm-accent-line:rgba(192,122,18,.42)}
.fm-root[data-density="compact"]{font-size:12.5px}
.fm-root[data-density="compact"] .fm-card{padding:11px 13px;margin-bottom:9px}
.fm-root[data-density="compact"] .fm-hero{padding:12px 15px;margin-bottom:10px}
.fm-root[data-density="compact"] .fm-item{padding:7px 9px}
.fm-root[data-density="compact"] .fm-pre{padding:10px 11px;line-height:1.58}
.fm-wrap{max-width:1020px;margin:0 auto;padding:0 24px}
.fm-hero{position:relative;display:flex;align-items:center;gap:13px;padding:16px 18px;border-radius:18px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 48%,var(--dsw-alias-bg-layer-2,#f6f8fa));
  margin-bottom:14px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 12px 30px -24px rgba(0,0,0,.28);
  animation:fm-rise .26s var(--fm-ease) backwards}
.fm-hero-icon{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;
  color:var(--fm-accent);background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--fm-accent-line);box-shadow:0 2px 8px rgba(0,0,0,.04);
  transition:transform .22s var(--fm-ease),border-color .2s ease}
.fm-hero:hover .fm-hero-icon{transform:translateY(-1px)}
.fm-grow{flex:1;min-width:0}
.fm-hero-actions{display:flex;align-items:center;gap:6px;flex:none}
.fm-title{margin:0;font-size:17px;font-weight:650;letter-spacing:.2px;line-height:1.35}
.fm-sub{margin:2px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.5;word-break:break-word}
.fm-hero-meta{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;margin-top:7px;min-height:22px;min-width:0}
.fm-refresh-note{display:inline-flex;align-items:center;gap:4px;min-width:0;flex:0 1 auto;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-refresh-note .fm-icon{color:var(--fm-accent);flex:none}
.fm-refresh-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-chip-status{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;font-weight:600;white-space:nowrap}
.fm-orb{position:relative;width:8px;height:8px;flex:none;border-radius:50%;box-sizing:border-box;
  background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft)}
[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="attention"] .fm-orb{background:var(--dsw-alias-label-primary,#1f2328);box-shadow:0 0 0 2px var(--dsw-alias-border-l2,rgba(0,0,0,.16))}
[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14)}
.fm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;box-sizing:border-box;
  padding:5px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12.5px;line-height:18px;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease),box-shadow .16s ease,opacity .16s ease}
.fm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));transform:translateY(-1px);box-shadow:0 2px 8px rgba(0,0,0,.07)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97);box-shadow:none}
.fm-btn:disabled{opacity:.58;cursor:default}
.fm-btn.fm-refresh{transform:none;transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.fm-btn.fm-refresh:hover:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:none;box-shadow:none}
.fm-btn.fm-refresh:hover:not(:disabled) .fm-icon-btn{transform:none}
.fm-btn.fm-refresh:disabled{opacity:1;cursor:progress}
.fm-btn-stack{display:inline-grid;align-items:center;justify-items:center;min-width:0}
.fm-btn-stack>span{grid-area:1/1;white-space:nowrap}
.fm-btn-stack>span.off{visibility:hidden}
.fm-btn.primary{border-color:transparent;background:var(--fm-accent);color:var(--dsw-alias-label-primary-foreground,#fff)}
.fm-btn.primary:hover:not(:disabled){background:var(--fm-accent);opacity:.9;border-color:transparent}
.fm-btn.ghost{border-color:transparent;background:transparent;min-height:26px;padding:2px 7px;font-size:12px;
  color:var(--dsw-alias-label-secondary,#57606a)}
.fm-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  color:var(--dsw-alias-label-primary,#1f2328);box-shadow:none}
.fm-btn.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-btn.done{color:var(--fm-accent);border-color:var(--fm-accent-line)}
.fm-btn.subtle{background:transparent}
.fm-icon{display:inline-flex;align-items:center;justify-content:center;flex:none}
.fm-icon-btn{display:inline-flex;align-items:center;justify-content:center;transition:transform .22s var(--fm-ease)}
.fm-btn:hover:not(:disabled) .fm-icon-btn{transform:rotate(45deg)}
.fm-btn.done:hover:not(:disabled) .fm-icon-btn,.fm-btn.ghost:hover:not(:disabled) .fm-icon-btn{transform:none}
.fm-spinning .fm-icon-btn{animation:fm-spin .8s linear infinite;transition:none}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:12px;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(0,0,0,.02)}
.fm-stat{border:0;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:0;
  padding:10px 14px;background:transparent;min-width:0;box-sizing:border-box;
  animation:fm-rise .24s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 35ms)}
.fm-stat:first-child{border-left:0}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-stat-top .fm-icon{opacity:.65}
.fm-stat .n{margin-top:3px;font-size:20px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:-.2px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12.5px;font-weight:600;padding-top:5px;letter-spacing:0}
.fm-health{display:flex;align-items:flex-start;gap:11px;margin-bottom:12px;padding:12px 14px;border-radius:14px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box}
.fm-health[data-tone="attention"]{border-color:var(--fm-accent-line)}
.fm-health-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-health[data-tone="ready"] .fm-health-icon{background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-health-body{min-width:0;flex:1}
.fm-health-title{font-size:13px;font-weight:650;line-height:1.45}
.fm-health-list{margin:5px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.65}
.fm-health-hint{margin-top:4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.55}
.fm-recipient{display:flex;align-items:center;gap:6px;margin-top:8px;padding:6px 9px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;line-height:1.45}
.fm-recipient .fm-icon{color:var(--fm-accent)}
.fm-health-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.fm-health-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
.fm-note{display:flex;align-items:center;gap:7px;margin-bottom:10px;padding:8px 11px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px}
.fm-tabs{position:relative;display:flex;gap:4px;margin:0 0 12px;padding:4px;border-radius:13px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-tab-ind{position:absolute;left:4px;top:4px;bottom:4px;width:calc((100% - 16px) / 4);box-sizing:border-box;border-radius:9px;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 1px 4px rgba(0,0,0,.08);pointer-events:none;
  transform:translateX(calc(var(--fm-tab,0) * (100% + 4px)));transition:transform .28s var(--fm-ease)}
.fm-tab{position:relative;z-index:1;flex:1;min-width:0;min-height:31px;padding:6px 8px;border:0;border-radius:9px;background:transparent;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;
  transition:color .18s ease,transform .14s var(--fm-ease)}
.fm-tab .fm-icon{opacity:.7;transition:opacity .18s ease,color .18s ease}
.fm-tab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tab:active{transform:scale(.98)}
.fm-tab.on{color:var(--fm-accent);font-weight:650}
.fm-tab.on .fm-icon{opacity:1}
.fm-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.fm-layout.split{grid-template-columns:minmax(250px,.76fr) minmax(0,1.24fr)}
.fm-main{min-width:0}
.fm-side{min-width:0;position:sticky;top:12px;max-height:min(72vh,740px);overflow:auto;box-sizing:border-box}
.fm-card{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;padding:14px 16px;
  margin-bottom:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  box-shadow:0 1px 2px rgba(0,0,0,.02);transition:border-color .18s ease,box-shadow .18s ease}
.fm-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.fm-card-title{display:flex;align-items:center;gap:7px;margin:0;font-size:13px;font-weight:650;min-width:0}
.fm-card-title .fm-icon{color:var(--fm-accent)}
.fm-card-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-detail-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-badge{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;box-sizing:border-box;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);
  font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-badge-state{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 11px}
.fm-filter{position:relative;flex:1 1 170px;min-width:120px}
.fm-filter>.fm-icon{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary,#8b949e);pointer-events:none}
.fm-filter .fm-input{padding-left:28px;padding-right:28px}
.fm-filter-clear{position:absolute;right:4px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;
  width:22px;height:22px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer}
.fm-filter-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-sel{flex:0 1 auto;max-width:100%}
.fm-input,.fm-select{height:31px;box-sizing:border-box;border-radius:9px;padding:0 9px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12px;outline:none;transition:border-color .16s ease,box-shadow .16s ease}
.fm-input{width:100%}
.fm-select{max-width:190px;padding-right:6px;cursor:pointer}
.fm-input::placeholder{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-input:focus,.fm-select:focus{border-color:var(--fm-accent-line);box-shadow:0 0 0 2px var(--fm-accent-soft)}
.fm-chips{display:flex;gap:6px;overflow-x:auto;padding:1px 0 3px;margin-bottom:9px;scrollbar-width:none}
.fm-chips::-webkit-scrollbar{display:none}
.fm-chip{display:inline-flex;align-items:center;gap:5px;flex:none;height:26px;padding:0 9px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-chip:hover{color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}
.fm-chip:active{transform:scale(.97)}
.fm-chip.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-chip-n{font-variant-numeric:tabular-nums;opacity:.72}
.fm-meta{display:flex;flex-wrap:wrap;gap:6px 10px;margin-bottom:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-pre{margin:0;padding:13px 14px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);white-space:pre-wrap;word-break:break-word;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.68;max-height:min(60vh,620px);overflow:auto}
.fm-list{display:flex;flex-direction:column;gap:4px}
.fm-outline-list{max-height:min(62vh,650px);overflow:auto;padding-right:3px;overscroll-behavior:contain}
.fm-item{position:relative;display:flex;flex-direction:column;gap:4px;width:100%;padding:9px 10px;box-sizing:border-box;
  border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;
  animation:fm-rise .22s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 16ms);
  transition:background-color .16s ease,border-color .16s ease,transform .16s var(--fm-ease)}
.fm-item:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,#f6f8fa));transform:translateX(2px)}
.fm-item:active{transform:translateX(2px) scale(.995)}
.fm-item.on{background:var(--fm-accent-soft);border-color:var(--fm-accent-line)}
.fm-item.on::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:2px;background:var(--fm-accent)}
.fm-item-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.fm-item-main{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.fm-item-title{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-item-side{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-item-arrow{display:inline-flex;transition:transform .18s var(--fm-ease)}
.fm-item:hover .fm-item-arrow{transform:translateX(2px)}
.fm-excerpt{color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:16px}
.fm-group{padding:3px 0}
.fm-group+.fm-group{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));margin-top:4px;padding-top:7px}
.fm-group-head{display:flex;align-items:center;gap:7px;width:100%;padding:5px 6px;border:0;border-radius:8px;background:transparent;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-align:left;
  transition:background-color .16s ease,color .16s ease}
.fm-group-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-group-head .fm-icon:first-child{color:var(--fm-accent)}
.fm-group-name{flex:1;min-width:0}
.fm-group-chevron{display:inline-flex;transition:transform .2s var(--fm-ease)}
.fm-group.collapsed .fm-group-chevron{transform:rotate(-90deg)}
.fm-group-items{display:flex;flex-direction:column;gap:3px;padding-top:2px}
.fm-cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px}
.fm-cat{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-radius:12px;box-sizing:border-box;text-align:left;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:inherit;font:inherit;cursor:pointer;
  transition:border-color .18s ease,transform .16s var(--fm-ease),box-shadow .18s ease,background-color .18s ease}
.fm-cat:hover{border-color:var(--fm-accent-line);transform:translateY(-2px);box-shadow:0 6px 16px -12px rgba(0,0,0,.35);background:var(--fm-accent-soft)}
.fm-cat:active{transform:translateY(0) scale(.99)}
.fm-cat-icon{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-cat-body{min-width:0;flex:1}
.fm-cat-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-cat-name{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-cat-count{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;font-variant-numeric:tabular-nums}
.fm-cat-titles{margin-top:2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.fm-project .fm-item-main{gap:8px;min-width:0}
.fm-project .fm-item-title{flex:1;font-weight:650}
.fm-project .fm-item-side{gap:4px}
.fm-project-path{padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-project-meta{display:flex;flex-wrap:wrap;gap:2px 8px;padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-project-meta>span{position:relative}
.fm-project-meta>span+span::before{content:'·';position:absolute;left:-5px;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.6}
.fm-project-issue{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-project-open{color:var(--fm-accent);font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:2px}
.fm-prefs-scope{margin-top:5px;display:flex;flex-wrap:wrap;gap:3px 5px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-prefs-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.fm-rule-group{padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-rule-group:first-of-type{border-top:0;padding-top:2px}
.fm-rule-head{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.fm-rule-scope{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-rule-state{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:5px;padding:0 5px;line-height:16px}
.fm-rule-state.off{opacity:.72}
.fm-rule-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-rule-body{margin-top:5px}
.fm-rule-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-rule-details{margin-top:5px}
.fm-rule-details>summary{cursor:pointer;font-size:11.5px;color:var(--fm-accent);font-weight:600;width:max-content}
.fm-rule-pre{margin:6px 0 0;padding:8px 9px;max-height:180px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-l2,transparent);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-queue{border-color:var(--fm-accent-line)}
.fm-queue-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-queue-row:first-of-type{border-top:0;padding-top:2px}
.fm-queue-main{min-width:0;flex:1;background:transparent;border:0;padding:0;text-align:left;color:inherit;font:inherit;cursor:pointer}
.fm-queue-name{font-size:12.5px;font-weight:650;display:flex;align-items:center;gap:6px}
.fm-queue-name .fm-icon{color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .16s var(--fm-ease)}
.fm-queue-main:hover .fm-queue-name .fm-icon{transform:translateX(2px)}
.fm-queue-issues{margin-top:2px;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px}
.fm-empty{display:flex;flex-direction:column;align-items:center;gap:7px;padding:30px 16px;text-align:center;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-empty-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;margin-bottom:2px;
  background:var(--fm-accent-soft);border:1px solid var(--fm-accent-line);color:var(--fm-accent)}
.fm-empty-title{font-size:13px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-empty-hint{max-width:440px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-empty .fm-btn{margin-top:6px}
.fm-empty-guide{display:flex;flex-direction:column;align-items:center;gap:5px;padding:0 16px 16px;text-align:center}
.fm-empty-guide-hint{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-error{display:flex;align-items:center;justify-content:space-between;gap:10px;
  border-color:var(--dsw-alias-state-error-primary,#cf222e);color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-error-text{display:inline-flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere}
.fm-detail-actions{display:flex;align-items:center;gap:4px;flex:none}
.fm-detail-back{display:none}
.fm-skeleton{display:block;width:100%;height:12px;border-radius:6px;
  background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#f6f8fa) 25%,var(--dsw-alias-bg-layer-1,#fff) 37%,var(--dsw-alias-bg-layer-2,#f6f8fa) 63%);
  background-size:400% 100%;animation:fm-shimmer 1.3s ease infinite}
.fm-skeleton.block{height:76px;border-radius:12px;margin-bottom:12px}
.fm-skel-lines{display:flex;flex-direction:column;gap:8px}
.fm-foot{padding:8px 0 0;text-align:center;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-toast{position:fixed;left:50%;bottom:28px;z-index:30;transform:translateX(-50%);display:inline-flex;align-items:center;gap:7px;
  max-width:min(86vw,520px);padding:7px 14px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);
  animation:fm-pop .2s var(--fm-ease) backwards}
.fm-toast .fm-icon{color:var(--fm-accent)}
.fm-toast.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-toast.bad .fm-icon{color:currentColor}
.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-detail.fm-anim{animation:fm-pop .22s var(--fm-ease) backwards}
.fm-settings .fm-card-head{margin-bottom:4px}
.fm-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-set-row:first-of-type{border-top:0}
.fm-set-info{min-width:0;flex:1}
.fm-set-label{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-set-hint{margin-top:1px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-seg{display:inline-flex;flex:none;padding:3px;gap:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-seg button{min-height:25px;padding:3px 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-seg button:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-seg button:active{transform:scale(.97)}
.fm-seg button.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.fm-switch{position:relative;flex:none;width:38px;height:22px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);cursor:pointer;transition:background-color .18s ease,border-color .18s ease}
.fm-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  box-shadow:0 1px 2px rgba(0,0,0,.12);transition:transform .2s var(--fm-ease),background-color .18s ease}
.fm-switch[aria-checked="true"]{background:var(--fm-accent);border-color:var(--fm-accent)}
.fm-switch[aria-checked="true"]::after{transform:translateX(16px);border-color:transparent}
.fm-switch:disabled{opacity:.45;cursor:not-allowed}
.fm-switch:disabled::after{opacity:.8}
.fm-budget{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px}
.fm-num{width:84px;text-align:right;font-variant-numeric:tabular-nums}
.fm-budget-unit{color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-preset-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}
.fm-preset{height:24px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;cursor:pointer;
  font-variant-numeric:tabular-nums;transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-preset:hover:not(:disabled){color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--fm-accent-line)}
.fm-preset.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-preset:disabled,.fm-num:disabled{opacity:.55;cursor:not-allowed}
.fm-set-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:2px 0 6px}
.fm-setting-msg{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.5;margin-top:4px}
.fm-setting-msg.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-habit-line{display:flex;align-items:center;gap:7px;margin-top:8px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.5}
.fm-habit-line .fm-icon{color:var(--fm-accent);flex:none}
.fm-swatches{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.fm-swatch{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:9px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-swatch:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-swatch.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-swatch-dot{width:10px;height:10px;border-radius:50%;background:var(--sw,var(--dsw-alias-state-business-primary,#4f6bed));box-shadow:0 0 0 1px rgba(0,0,0,.08) inset}
.fm-swatch[data-swatch="violet"] .fm-swatch-dot{--sw:#6558d9}
.fm-swatch[data-swatch="amber"] .fm-swatch-dot{--sw:#c07a12}
.fm-status-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.fm-status-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-size:12px}
.fm-status-value{display:inline-flex;align-items:center;gap:5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-status-value .fm-icon{color:var(--fm-accent)}
.fm-status-value.off{color:var(--dsw-alias-label-tertiary,#8b949e);font-weight:500}
.fm-status-value.off .fm-icon{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-path-box{display:flex;align-items:center;gap:8px;margin-top:7px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-path-text{min-width:0;flex:1;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.fm-settings-foot{display:flex;justify-content:flex-end;padding:2px 0 6px}
.fm-btn:focus-visible,.fm-tab:focus-visible,.fm-item:focus-visible,.fm-chip:focus-visible,.fm-cat:focus-visible,
.fm-group-head:focus-visible,.fm-seg button:focus-visible,.fm-switch:focus-visible,.fm-swatch:focus-visible,.fm-queue-main:focus-visible{
  outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:8px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease)}
.fm-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.16));transform:translateY(-1px)}
.fm-hbtn:active{transform:scale(.97)}
.fm-hbtn:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed)}
@keyframes fm-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes fm-pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}
@keyframes fm-spin{to{transform:rotate(360deg)}}
@keyframes fm-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
.fm-root[data-motion="reduced"] *,.fm-root[data-motion="reduced"] *::before,.fm-root[data-motion="reduced"] *::after{animation:none!important;transition:none!important}
.fm-root[data-motion-cards="off"] .fm-anim,.fm-root[data-motion-cards="off"] .fm-hero,.fm-root[data-motion-cards="off"] .fm-stat{animation:none!important}
.fm-root[data-motion-tabs="off"] .fm-tab-ind{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn,.fm-root[data-motion-buttons="off"] .fm-tab,.fm-root[data-motion-buttons="off"] .fm-item,
.fm-root[data-motion-buttons="off"] .fm-chip,.fm-root[data-motion-buttons="off"] .fm-cat,.fm-root[data-motion-buttons="off"] .fm-seg button,
.fm-root[data-motion-buttons="off"] .fm-switch,.fm-root[data-motion-buttons="off"] .fm-switch::after,.fm-root[data-motion-buttons="off"] .fm-swatch,
.fm-root[data-motion-buttons="off"] .fm-icon-btn,.fm-root[data-motion-buttons="off"] .fm-item-arrow,.fm-root[data-motion-buttons="off"] .fm-group-chevron{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn:hover:not(:disabled),.fm-root[data-motion-buttons="off"] .fm-item:hover,
.fm-root[data-motion-buttons="off"] .fm-cat:hover,.fm-root[data-motion-buttons="off"] .fm-btn:active:not(:disabled){transform:none!important}
.fm-root[data-motion-loading="off"] .fm-spinning .fm-icon-btn,.fm-root[data-motion-loading="off"] .fm-skeleton{animation:none!important}
.fm-root[data-motion-toast="off"] .fm-toast{animation:none!important}
@media (prefers-reduced-motion:reduce){.fm-root *,.fm-hbtn,.fm-hbtn *{animation:none!important;transition:none!important}}
@container fm (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:0}
  .fm-stat:nth-child(n+3){border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-layout.split{grid-template-columns:minmax(0,1fr)}
  .fm-side{position:static;max-height:none}
  .fm-layout.split.has-detail .fm-main{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;justify-content:flex-end;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-seg,.fm-swatches{align-self:stretch}
  .fm-seg{width:100%}
  .fm-seg button{flex:1}
  .fm-swatches{justify-content:flex-start}
  .fm-status-grid{grid-template-columns:minmax(0,1fr)}
  .fm-budget{justify-content:flex-start;align-self:stretch}
  .fm-num{flex:1;min-width:0;width:auto}
  .fm-set-actions{justify-content:flex-start}
}
@container fm (max-width:420px){
  .fm-wrap{padding:0 12px}
  .fm-stat{padding:9px 11px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11.5px;padding-top:4px}
  .fm-hero-icon{width:36px;height:36px;border-radius:11px}
  .fm-title{font-size:16px}
  .fm-sub{font-size:11.5px}
  .fm-card{padding:12px 12px}
  .fm-tab{font-size:12px;padding:6px 4px;gap:4px}
  .fm-cat-grid{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-detail-back{display:inline-flex}
}
`

    async function request(url, timeout = 15000, init = {}) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          ...init,
          headers: { accept: 'application/json', ...(init.headers ?? {}) },
          signal: controller.signal,
        })
        let data = null
        try { data = await response.json() } catch { data = null }
        if (!response?.ok || data?.ok === false || data === null) {
          const reason = (data && data.message) || (response ? `HTTP ${response.status}` : 'network')
          const error = new Error(reason)
          error.status = response ? response.status : 0
          error.code = data?.code ?? ''
          throw error
        }
        return data
      } catch (error) {
        if (error instanceof Error && error.status !== undefined) throw error
        const wrapped = new Error(error instanceof Error ? error.message : String(error))
        wrapped.status = 0
        wrapped.code = error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK'
        throw wrapped
      } finally {
        clearTimeout(timer)
      }
    }

    function errorTextFor(t, failure) {
      const status = Number(failure?.status ?? 0)
      if (failure?.code === 'DISABLED') return t('error.disabled')
      if (failure?.code === 'FORBIDDEN') return t('error.forbidden')
      if (failure?.code === 'SETTINGS_UNAVAILABLE') return t('error.settingsUnavailable')
      if (failure?.code === 'TIMEOUT') return t('error.timeout')
      if (failure?.code === 'NETWORK') return t('error.network')
      if (status === 401 || status === 403) return t('error.auth', { status })
      if (status === 404 && !failure?.code) return t('error.route')
      return t('error.load', { message: failure?.message ?? String(failure) })
    }

    async function copyText(value) {
      const text = String(value ?? '')
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch { /* 回退到选择复制 */ }
      try {
        if (typeof document === 'undefined' || !document.body) return false
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    function Icon(props) {
      const size = props?.size ?? 16
      const name = props?.name ?? 'file'
      let body
      switch (name) {
        case 'refresh':
          body = [h('path', { key: 'a', d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('path', { key: 'b', d: 'M20 4v5h-5' })]
          break
        case 'close':
          body = [h('path', { key: 'a', d: 'M6 6l12 12M18 6L6 18' })]
          break
        case 'copy':
          body = [h('rect', { key: 'a', x: 9, y: 9, width: 11, height: 11, rx: 2 }), h('path', { key: 'b', d: 'M5 15V5a2 2 0 0 1 2-2h10' })]
          break
        case 'check':
          body = [h('path', { key: 'a', d: 'M5 12.5l4.5 4.5L19 6.5' })]
          break
        case 'home':
          body = [h('path', { key: 'a', d: 'M4 10.5L12 4l8 6.5' }), h('path', { key: 'b', d: 'M6.5 9.5V20h11V9.5' }), h('path', { key: 'c', d: 'M10 20v-5h4v5' })]
          break
        case 'settings':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 3 }), h('path', { key: 'b', d: 'M12 2.8v2.4M12 18.8v2.4M4.2 7.2l2 1.2M17.8 15.6l2 1.2M4.2 16.8l2-1.2M17.8 8.4l2-1.2' })]
          break
        case 'sliders':
          body = [h('path', { key: 'a', d: 'M5 7h14M5 12h14M5 17h14' }), h('circle', { key: 'b', cx: 9, cy: 7, r: 1.8 }), h('circle', { key: 'c', cx: 15, cy: 12, r: 1.8 }), h('circle', { key: 'd', cx: 10, cy: 17, r: 1.8 })]
          break
        case 'shield':
          body = [h('path', { key: 'a', d: 'M12 3.5l7 2.8v5.4c0 4.1-2.9 7.5-7 8.8-4.1-1.3-7-4.7-7-8.8V6.3z' }), h('path', { key: 'b', d: 'M9 12l2.2 2.2L15.2 10' })]
          break
        case 'flow':
          body = [h('rect', { key: 'a', x: 3.5, y: 4.5, width: 6, height: 5, rx: 1.5 }), h('rect', { key: 'b', x: 14.5, y: 14.5, width: 6, height: 5, rx: 1.5 }), h('path', { key: 'c', d: 'M9.5 7h3a2 2 0 0 1 2 2v5.5' })]
          break
        case 'wrench':
          body = [h('path', { key: 'a', d: 'M14.5 6.5a4 4 0 0 0 4.8 4.8l-8 8a2 2 0 0 1-2.8-2.8l8-8a4 4 0 0 0-2-2z' })]
          break
        case 'tag':
          body = [h('path', { key: 'a', d: 'M4 5.5h7.5L20 14l-6 6-8.5-8.5z' }), h('circle', { key: 'b', cx: 8.5, cy: 9.5, r: 1.2 })]
          break
        case 'layers':
          body = [h('path', { key: 'a', d: 'M12 3l9 5-9 5-9-5z' }), h('path', { key: 'b', d: 'M3 12l9 5 9-5' }), h('path', { key: 'c', d: 'M3 16l9 5 9-5' })]
          break
        case 'text':
          body = [h('path', { key: 'a', d: 'M5 7h14M5 12h10M5 17h7' })]
          break
        case 'list':
          body = [h('path', { key: 'a', d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' })]
          break
        case 'clock':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 7.5V12l3 2' })]
          break
        case 'chevron':
          body = [h('path', { key: 'a', d: 'M9 6l6 6-6 6' })]
          break
        case 'down':
          body = [h('path', { key: 'a', d: 'M6 9l6 6 6-6' })]
          break
        case 'back':
          body = [h('path', { key: 'a', d: 'M15 6l-6 6 6 6' })]
          break
        case 'inbox':
          body = [h('path', { key: 'a', d: 'M4 13l2.5-7h11L20 13v6H4z' }), h('path', { key: 'b', d: 'M4 13h5l1 2h4l1-2h5' })]
          break
        case 'send':
          body = [h('path', { key: 'a', d: 'M20 4L3.5 10.5l6.2 2.4L12 19l3-5.2z' }), h('path', { key: 'b', d: 'M9.7 12.9L20 4' })]
          break
        case 'alert':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 8v5M12 16.5h.01' })]
          break
        case 'search':
          body = [h('circle', { key: 'a', cx: 11, cy: 11, r: 6.5 }), h('path', { key: 'b', d: 'M16 16l4 4' })]
          break
        case 'book':
        case 'file':
        default:
          body = [h('path', { key: 'a', d: 'M6 3.5h9.5L19 7v13.5H6z' }), h('path', { key: 'b', d: 'M15 3.5V7h4' }), h('path', { key: 'c', d: 'M9 12h7M9 15.5h7M9 18h4' })]
      }
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        className: `fm-icon fm-icon-${name}`,
      }, ...body)
    }

    function projectName(path) {
      const parts = String(path ?? '').split(/[\\/]+/).filter((part) => part !== '')
      return parts.length > 0 ? parts[parts.length - 1] : String(path ?? '')
    }

    function projectLabel(t, path) {
      return projectName(path) || t('panel.title')
    }

    function refreshMeta(t, note) {
      if (note === null || typeof note !== 'object') return ''
      const time = clockOf(note.at)
      const text = note.changed ? t('refresh.noteChanged') : t('refresh.noteSame')
      return time === '' ? text : `${text} · ${t('refresh.at', { time })}`
    }

    function tidyPrompt(t, projectPath, labels) {
      const list = Array.isArray(labels) ? labels.filter(Boolean) : []
      const issues = list.length > 0 ? list.join('、') : t('hub.attentionUnlabeled')
      return t('health.promptText', {
        project: projectName(projectPath) || t('panel.title'),
        count: list.length,
        issues,
      })
    }

    function SettingSegmented(props) {
      const options = Array.isArray(props.options) ? props.options : []
      return h('div', { className: 'fm-seg', role: 'radiogroup', 'aria-label': props.label },
        ...options.map((option) => h('button', {
          key: option.value,
          type: 'button',
          role: 'radio',
          'aria-checked': props.value === option.value ? 'true' : 'false',
          className: props.value === option.value ? 'on' : '',
          onClick: () => { if (typeof props.onChange === 'function') props.onChange(option.value) },
        }, option.label)),
      )
    }

    function SettingsView(props) {
      const t = props.t
      const prefs = normalizePrefs(props.prefs)
      const update = typeof props.updatePrefs === 'function' ? props.updatePrefs : () => {}
      const saveSettings = typeof props.onSaveSettings === 'function' ? props.onSaveSettings : () => {}
      const busy = props.settingsBusy === true
      const status = props.status ?? {}
      const habits = props.habits ?? {}
      const on = (value) => value === true
      function row(key, label, hint, control) {
        return h('div', { className: 'fm-set-row', key },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, label),
            hint ? h('div', { className: 'fm-set-hint' }, hint) : null,
          ),
          control,
        )
      }
      function toggleRow(key, label, hint, checked, onChange, disabled = false) {
        return row(key, label, hint, h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          disabled: disabled || busy,
          onClick: () => { if (!disabled && !busy) onChange(!checked) },
        }))
      }
      function statusItem(key, label, enabled, textOn, textOff) {
        return h('div', { className: 'fm-status-item', key },
          h('span', null, label),
          h('span', { className: `fm-status-value${enabled ? '' : ' off'}` },
            h(Icon, { name: enabled ? 'check' : 'close', size: 12 }),
            enabled ? textOn : textOff,
          ),
        )
      }
      const accentOptions = [
        ['theme', 'settings.accentTheme'],
        ['violet', 'settings.accentViolet'],
        ['amber', 'settings.accentAmber'],
      ]
      const motionDetail = prefs.motion === 'full'
      const motionRows = [
        ['motionCards', 'settings.motionCards'],
        ['motionTabs', 'settings.motionTabs'],
        ['motionButtons', 'settings.motionButtons'],
        ['motionLoading', 'settings.motionLoading'],
        ['motionToast', 'settings.motionToast'],
      ]
      const budget = Number.isFinite(status.maxInjectChars) ? status.maxInjectChars : 600
      const budgetPresets = [400, 600, 800, 1200, 2000]
      const memoryLimit = Number.isFinite(status.memoryLimitChars) ? status.memoryLimitChars : 0
      const memoryLimitPresets = [0, 4000, 8000, 16000]
      const scenePresets = [
        ['general', 'settings.sceneGeneral'],
        ['dev', 'settings.sceneDev'],
        ['chat', 'settings.sceneChat'],
      ]
      const scene = scenePresets.some(([value]) => value === status.scene) ? status.scene : 'general'
      const habitState = on(status.autoHabits)
        ? (habits.exists === true && habits.chars > 0
          ? t('settings.habitsStoreOn', { chars: habits.chars })
          : t('settings.habitsStoreEmpty'))
        : t('settings.habitsStoreOff')
      const projectCard = typeof props.workspace === 'string' && props.workspace !== ''
        ? h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), t('settings.project')),
          ),
          h('div', { className: 'fm-meta' },
            h('span', null, `${t('settings.projectFile')} ${props.file || 'PROJECT_MEMORY.md'}`),
          ),
          h('div', { className: 'fm-path-box' },
            h('span', { className: 'fm-path-text', title: props.workspace }, props.workspace),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${props.copiedKey === 'path' ? ' done' : ''}`,
              onClick: () => { if (typeof props.onCopyPath === 'function') props.onCopyPath() },
            }, h(Icon, { name: props.copiedKey === 'path' ? 'check' : 'copy', size: 12 }),
            props.copiedKey === 'path' ? t('action.copied') : t('action.copy')),
          ),
        )
        : null
      const rules = props.rules && typeof props.rules === 'object' ? props.rules : null
      function ruleRow(scope, labelKey, item) {
        const data = item && typeof item === 'object' ? item : {}
        const path = typeof data.path === 'string' ? data.path : ''
        const exists = data.exists === true
        return h('div', { className: 'fm-rule-group', key: scope },
          h('div', { className: 'fm-rule-head' },
            h('span', { className: 'fm-rule-scope' }, t(labelKey)),
            h('span', { className: `fm-rule-state${exists ? '' : ' off'}` }, exists ? t('settings.rulesPresent') : t('settings.rulesMissing')),
          ),
          path !== '' ? h('div', { className: 'fm-rule-path', title: path }, path) : null,
          exists
            ? h('div', { className: 'fm-rule-body' },
              h('div', { className: 'fm-rule-meta' }, t('settings.rulesChars', { chars: data.chars ?? 0, lines: data.lines ?? 0 })),
              h('details', { className: 'fm-rule-details' },
                h('summary', null, t('settings.rulesShow')),
                h('pre', { className: 'fm-rule-pre' }, typeof data.content === 'string' ? data.content : ''),
              ),
            )
            : null,
        )
      }
      const rulesCard = rules !== null
        ? h('div', { className: 'fm-card fm-anim fm-rules' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('settings.rules')),
              h('p', { className: 'fm-card-sub' }, t('settings.rulesHint')),
            ),
          ),
          ruleRow('global', 'settings.rulesGlobal', rules.global),
          ruleRow('project', 'settings.rulesProject', rules.project),
        )
        : null
      const budgetRow = h('div', { className: 'fm-set-row', key: 'budget' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.budget')),
          h('div', { className: 'fm-set-hint' }, t('settings.budgetHint')),
          h('div', { className: 'fm-preset-row' },
            ...budgetPresets.map((value) => h('button', {
              key: value,
              type: 'button',
              className: `fm-preset${budget === value ? ' on' : ''}`,
              disabled: busy,
              onClick: () => { if (!busy && budget !== value) saveSettings({ maxInjectChars: value }) },
            }, String(value))),
          ),
        ),
        h('div', { className: 'fm-budget' },
          h('input', {
            key: `budget-${budget}`,
            type: 'number',
            className: 'fm-input fm-num',
            min: 200,
            max: 4000,
            step: 50,
            defaultValue: String(budget),
            disabled: busy,
            'aria-label': t('settings.budget'),
            onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
            onBlur: (event) => {
              if (busy) return
              const raw = Number(event?.target?.value)
              const next = Number.isFinite(raw) ? Math.max(200, Math.min(4000, Math.round(raw))) : budget
              if (next !== budget) saveSettings({ maxInjectChars: next })
              else if (event?.target) event.target.value = String(next)
            },
          }),
          h('span', { className: 'fm-budget-unit' }, t('settings.charsUnit')),
        ),
      )
      const sceneRow = h('div', { className: 'fm-set-row', key: 'scene' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.scene')),
          h('div', { className: 'fm-set-hint' }, t('settings.sceneHint')),
          h('div', { className: 'fm-preset-row' },
            ...scenePresets.map(([value, labelKey]) => h('button', {
              key: value,
              type: 'button',
              className: `fm-preset${scene === value ? ' on' : ''}`,
              disabled: busy,
              onClick: () => { if (!busy && scene !== value) saveSettings({ scene: value }) },
            }, t(labelKey))),
          ),
        ),
      )
      const hasWorkspace = typeof props.workspace === 'string' && props.workspace !== ''
      const appearanceCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance')),
                h('p', { className: 'fm-card-sub' }, props.subtitle || t('settings.subtitle')),
                h('div', { className: 'fm-prefs-scope', title: props.workspace }, t('settings.prefsScope'), h('span', { className: 'fm-prefs-path' }, props.workspace)),
              ),
            ),
            row('defaultTab', t('settings.defaultTab'), t('settings.defaultTabHint'),
              h(SettingSegmented, {
                label: t('settings.defaultTab'),
                value: prefs.defaultTab,
                options: [
                  { value: 'overview', label: t('tab.overview') },
                  { value: 'handoff', label: t('tab.handoff') },
                  { value: 'tree', label: t('tab.tree') },
                ],
                onChange: (value) => update({ defaultTab: value }),
              }),
            ),
            row('density', t('settings.density'), '',
              h(SettingSegmented, {
                label: t('settings.density'),
                value: prefs.density,
                options: [
                  { value: 'comfortable', label: t('settings.densityComfortable') },
                  { value: 'compact', label: t('settings.densityCompact') },
                ],
                onChange: (value) => update({ density: value }),
              }),
            ),
            row('motion', t('settings.motion'), t('settings.motionHint'),
              h(SettingSegmented, {
                label: t('settings.motion'),
                value: prefs.motion,
                options: [
                  { value: 'full', label: t('settings.motionFull') },
                  { value: 'reduced', label: t('settings.motionReduced') },
                ],
                onChange: (value) => update({ motion: value }),
              }),
            ),
            ...motionRows.map(([key, labelKey]) => toggleRow(
              key,
              t(labelKey),
              motionDetail ? '' : t('settings.motionDisabledHint'),
              prefs[key],
              (value) => update({ [key]: value }),
              !motionDetail,
            )),
            row('accent', t('settings.accent'), '',
              h('div', { className: 'fm-swatches', role: 'radiogroup', 'aria-label': t('settings.accent') },
                ...accentOptions.map(([value, key]) => h('button', {
                  key: value,
                  type: 'button',
                  role: 'radio',
                  'aria-checked': prefs.accent === value ? 'true' : 'false',
                  'data-swatch': value,
                  className: `fm-swatch${prefs.accent === value ? ' on' : ''}`,
                  onClick: () => update({ accent: value }),
                }, h('span', { className: 'fm-swatch-dot', 'aria-hidden': 'true' }), t(key))),
              ),
            ),
            row('autoRefresh', t('settings.autoRefresh'), t('settings.autoRefreshHint'),
              h('button', {
                type: 'button',
                role: 'switch',
                className: 'fm-switch',
                'aria-checked': prefs.autoRefresh ? 'true' : 'false',
                'aria-label': t('settings.autoRefresh'),
                onClick: () => update({ autoRefresh: !prefs.autoRefresh }),
              }),
            ),
          )
        : h('div', { className: 'fm-card fm-anim' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance')),
                h('p', { className: 'fm-card-sub' }, props.subtitle || t('settings.subtitle')),
              ),
            ),
            h('p', { className: 'fm-card-sub' }, t('settings.prefsNoProject')),
          )
      return h('div', { className: 'fm-settings' },
        appearanceCard,
        h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('settings.plugin')),
              h('p', { className: 'fm-card-sub' }, t('settings.pluginHint')),
            ),
            busy ? h('span', { className: 'fm-badge' }, t('settings.saving')) : null,
          ),
          toggleRow('inject', t('settings.inject'), t('settings.injectHint'),
            on(status.inject),
            (value) => saveSettings({ inject: value }),
          ),
          toggleRow('tools', t('settings.tools'), t('settings.toolsHint'),
            on(status.tools),
            (value) => saveSettings({ tools: value }),
          ),
          budgetRow,
          sceneRow,
          h('div', { className: 'fm-setting-msg' }, t('settings.enabledHint')),
        ),
        h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('settings.habits')),
              h('p', { className: 'fm-card-sub' }, t('settings.habitsHint')),
            ),
            h('span', { className: 'fm-badge' }, habitState),
          ),
          toggleRow('autoHabits', t('settings.autoHabits'), t('settings.autoHabitsHint'),
            on(status.autoHabits),
            (value) => saveSettings({ autoHabits: value }),
          ),
          toggleRow('autoEvolve', t('settings.autoEvolve'), t('settings.autoEvolveHint'),
            on(status.autoEvolve),
            (value) => saveSettings({ autoEvolve: value }),
          ),
          h('div', { className: 'fm-set-row', key: 'memoryLimit' },
            h('div', { className: 'fm-set-info' },
              h('div', { className: 'fm-set-label' }, t('settings.memoryLimit')),
              h('div', { className: 'fm-set-hint' }, t('settings.memoryLimitHint')),
              h('div', { className: 'fm-preset-row' },
                ...memoryLimitPresets.map((value) => h('button', {
                  key: value,
                  type: 'button',
                  className: `fm-preset${memoryLimit === value ? ' on' : ''}`,
                  disabled: busy,
                  onClick: () => { if (!busy && memoryLimit !== value) saveSettings({ memoryLimitChars: value }) },
                }, value === 0 ? t('settings.unlimited') : String(value))),
              ),
            ),
            h('div', { className: 'fm-budget' },
              h('input', {
                key: `memory-limit-${memoryLimit}`,
                type: 'number',
                className: 'fm-input fm-num',
                min: 0,
                max: 100000,
                step: 1000,
                defaultValue: String(memoryLimit),
                disabled: busy,
                'aria-label': t('settings.memoryLimit'),
                onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
                onBlur: (event) => {
                  if (busy) return
                  const raw = Number(event?.target?.value)
                  const next = Number.isFinite(raw) ? Math.max(0, Math.min(100000, Math.round(raw))) : memoryLimit
                  if (next !== memoryLimit) saveSettings({ memoryLimitChars: next })
                  else if (event?.target) event.target.value = String(next)
                },
              }),
              h('span', { className: 'fm-budget-unit' }, t('settings.charsUnit')),
            ),
          ),
          h('div', { className: 'fm-habit-line' },
            h(Icon, { name: 'book', size: 13 }),
            h('span', null, t('settings.habitsPathHint')),
          ),
        ),
        projectCard,
        rulesCard,
        h('div', { className: 'fm-set-actions' },
          typeof props.onBack === 'function'
            ? h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: props.onBack,
            }, h(Icon, { name: 'back', size: 12 }), props.backLabel || t('settings.back'))
            : null,
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: () => { if (typeof props.onReset === 'function') props.onReset() },
          }, h(Icon, { name: 'refresh', size: 12 }), t('settings.reset')),
        ),
      )
    }

    function Panel(props) {
      const sessionId = props?.sessionId
      const workspace = typeof props?.workspace === 'string' ? props.workspace : ''
      const onBack = typeof props?.onBack === 'function' ? props.onBack : null
      const tRef = useRef(fallbackT)
      tRef.current = typeof props?.t === 'function' ? props.t : fallbackT
      const t = useCallback((key, params) => tRef.current(key, params), [])

      const [tab, setTab] = useState(() => readPrefs(workspace).defaultTab)
      const tabTouchedRef = useRef(false)
      const [overview, setOverview] = useState(null)
      const overviewRef = useRef(null)
      overviewRef.current = overview
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [detail, setDetail] = useState(null)
      const detailRef = useRef(null)
      detailRef.current = detail
      const [detailLoading, setDetailLoading] = useState(null)
      const [toast, setToast] = useState(null)
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const resolvedWorkspace = workspace || (typeof overview?.workspace === 'string' ? overview.workspace : '')
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(resolvedWorkspace)
      const [catFilter, setCatFilter] = useState('all')
      const [dirQuery, setDirQuery] = useState('')
      const [collapsed, setCollapsed] = useState({})
      const [settingsBusy, setSettingsBusy] = useState(false)
      const lastTabRef = useRef(readPrefs(workspace).defaultTab)
      const seq = useRef(0)
      const detailSeq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])

      const withParams = useCallback((extra = {}) => {
        const params = new URLSearchParams()
        if (typeof sessionId === 'string' && sessionId !== '') params.set('session', sessionId)
        else if (workspace !== '') params.set('workspace', workspace)
        for (const [key, value] of Object.entries(extra)) {
          if (value !== undefined && value !== null && value !== '') params.set(key, value)
        }
        const text = params.toString()
        return text === '' ? '' : `?${text}`
      }, [sessionId, workspace])

      const showToast = useCallback((text, bad = false) => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        setToast({ text, bad, id: Date.now() })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 2200)
      }, [])

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const saveSettings = useCallback(async (patch) => {
        if (settingsBusy) return false
        setSettingsBusy(true)
        try {
          const data = await request(`${API}/settings`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setOverview((prev) => prev === null
            ? prev
            : { ...prev, status: { ...(prev.status ?? {}), ...(data.status ?? patch) }, habits: data.habits ?? prev.habits })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          const message = failure?.code === 'SETTINGS_UNAVAILABLE'
            ? t('error.settingsUnavailable')
            : (failure?.message || t('error.network'))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const load = useCallback(async (silent = false, announce = false) => {
        const mine = ++seq.current
        const hasData = overviewRef.current !== null
        if (silent && hasData) setRefreshing(true)
        else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview${withParams()}`)
          if (mine !== seq.current) return
          const prev = overviewRef.current
          const changed = prev !== null && JSON.stringify(prev) !== JSON.stringify(data)
          setOverview(data)
          if (silent && prev !== null) {
            setRefreshNote({ at: Date.now(), changed })
            if (announce) showToast(changed ? t('toast.refreshedChanged') : t('toast.refreshedSame'))
          }
          const openDetail = detailRef.current
          if (openDetail !== null) {
            try {
              const fresh = await request(`${API}/section${withParams({ title: openDetail.title })}`)
              if (mine === seq.current) setDetail({
                title: fresh.title ?? openDetail.title,
                file: fresh.file ?? '',
                content: fresh.content ?? '',
                lines: fresh.lines ?? 0,
                chars: fresh.chars ?? (fresh.content ?? '').length,
                revision: fresh.revision ?? '',
                updatedAt: fresh.updatedAt ?? 0,
              })
            } catch { /* 条目可能已被整理删除，保留旧内容直到用户返回目录 */ }
          }
        } catch (failure) {
          if (mine === seq.current) {
            setError(errorText(failure))
            if (announce) showToast(errorText(failure), true)
          }
        } finally {
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [withParams, errorText, showToast, t])

      useEffect(() => {
        if (tabTouchedRef.current) return
        const preferred = readPrefs(resolvedWorkspace).defaultTab
        lastTabRef.current = preferred
        setTab(preferred)
      }, [resolvedWorkspace])

      useEffect(() => {
        setDetail(null)
        setDetailLoading(null)
        load()
      }, [load])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && overviewRef.current !== null) load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, prefs.autoRefresh])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied') => {
        const ok = await copyText(text)
        showToast(ok ? t(messageKey) : t('toast.copyFailed'), !ok)
        if (ok && key !== '') {
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          setCopiedKey(key)
          copyTimer.current = setTimeout(() => {
            copyTimer.current = null
            setCopiedKey('')
          }, 1800)
        }
      }, [showToast, t])

      const selectTab = useCallback((id, focus = false) => {
        tabTouchedRef.current = true
        if (id !== 'settings') lastTabRef.current = id
        setTab(id)
        if (focus && typeof document !== 'undefined') {
          setTimeout(() => {
            const node = document.getElementById(`fm-tab-${id}`)
            if (node && typeof node.focus === 'function') node.focus()
          }, 0)
        }
      }, [])

      const onTabKeyDown = useCallback((event) => {
        const current = TAB_IDS.indexOf(tab)
        let next = -1
        if (event.key === 'ArrowRight') next = (current + 1) % TAB_IDS.length
        else if (event.key === 'ArrowLeft') next = (current + TAB_IDS.length - 1) % TAB_IDS.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = TAB_IDS.length - 1
        if (next < 0) return
        event.preventDefault()
        selectTab(TAB_IDS[next], true)
      }, [tab, selectTab])

      const openSection = useCallback(async (title) => {
        const mine = ++detailSeq.current
        setDetailLoading(title)
        setError('')
        try {
          const data = await request(`${API}/section${withParams({ title })}`)
          if (mine !== detailSeq.current) return
          setDetail({
            title: data.title ?? title,
            file: data.file ?? '',
            content: data.content ?? '',
            lines: data.lines ?? 0,
            chars: data.chars ?? (data.content ?? '').length,
            revision: data.revision ?? '',
            updatedAt: data.updatedAt ?? 0,
          })
        } catch (failure) {
          if (mine === detailSeq.current) setError(errorText(failure))
        } finally {
          if (mine === detailSeq.current) setDetailLoading(null)
        }
      }, [withParams, errorText])

      const closeDetail = useCallback(() => {
        detailSeq.current += 1
        setDetail(null)
        setDetailLoading(null)
      }, [])

      const tree = overview?.tree ?? { exists: false, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] }
      const status = overview?.status ?? {}
      const state = overview?.state ?? (overview === null ? 'missing' : 'ready')
      const health = overview?.health ?? null
      const healthCodes = Array.isArray(health?.issues)
        ? health.issues.map((issue) => issue?.code).filter(Boolean)
        : (Array.isArray(overview?.issues) ? overview.issues : [])
      const busy = loading || refreshing
      const firstLoad = loading && overview === null
      const sections = Array.isArray(tree.sections) ? tree.sections : []
      const groups = groupedSections(sections)
      const activeCat = CATEGORIES.some((category) => category.id === catFilter) ? catFilter : 'all'
      const query = String(dirQuery ?? '').trim().toLowerCase()
      const filteredGroups = groups
        .filter((group) => activeCat === 'all' || group.id === activeCat)
        .map((group) => ({
          ...group,
          sections: group.sections.filter((section) => {
            if (query === '') return true
            const haystack = `${section.title ?? ''} ${section.preview ?? ''}`.toLowerCase()
            return haystack.includes(query)
          }),
        }))
        .filter((group) => group.sections.length > 0)
      const hasDirFilter = query !== '' || activeCat !== 'all'
      const matchedCount = filteredGroups.reduce((total, group) => total + group.sections.length, 0)
      const collapsedMap = collapsed !== null && typeof collapsed === 'object' ? collapsed : {}

      function pill(key, on, onText, offText) {
        return h('span', { className: `fm-pill${on ? ' live' : ''}`, key },
          h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
          on ? onText : offText,
        )
      }

      function statCard(opts) {
        const value = firstLoad ? null : opts.value
        return h('div', { className: 'fm-stat', style: { '--fm-i': opts.index }, title: opts.title },
          h('div', { className: 'fm-stat-top' },
            h('span', null, opts.label),
            h(Icon, { name: opts.icon, size: 14 }),
          ),
          firstLoad
            ? h('div', { className: 'fm-skel-lines', style: { marginTop: '6px' } }, h('span', { className: 'fm-skeleton', style: { width: '58%' } }))
            : h('div', { className: `n${opts.small ? ' small' : ''}` }, value),
        )
      }

      function emptyState(icon, title, hint) {
        return h('div', { className: 'fm-empty' },
          h('div', { className: 'fm-empty-icon' }, h(Icon, { name: icon, size: 18 })),
          h('div', { className: 'fm-empty-title' }, title),
          hint ? h('div', { className: 'fm-empty-hint' }, hint) : null,
        )
      }

      function copyButton(key, label, promptKey, onClick, extraClass = '') {
        const done = copiedKey === key
        return h('button', {
          type: 'button',
          key,
          className: `fm-btn${extraClass ? ` ${extraClass}` : ''}${done ? ' done' : ''}`,
          onClick,
        }, h(Icon, { name: done ? 'check' : 'copy', size: done ? 13 : 13 }), done ? t('action.copied') : label)
      }

      function missingGuide() {
        return h('div', { className: 'fm-card fm-anim' },
          emptyState('inbox', t('empty.noMemory'), t('empty.noMemoryHint')),
          h('div', { style: { display: 'flex', justifyContent: 'center', paddingBottom: '6px' } },
            h('button', {
              type: 'button',
              className: `fm-btn${copiedKey === 'writePrompt' ? ' done' : ''}`,
              onClick: () => handleCopy(t('empty.promptText'), 'writePrompt', 'toast.writePromptCopied'),
            }, h(Icon, { name: copiedKey === 'writePrompt' ? 'check' : 'copy', size: 13 }),
            copiedKey === 'writePrompt' ? t('action.copied') : t('empty.copyPrompt')),
          ),
          h('div', { style: { textAlign: 'center', color: 'var(--dsw-alias-label-tertiary,#8b949e)', fontSize: '11.5px', paddingBottom: '8px' } }, t('empty.copyHint')),
        )
      }

      function healthCard() {
        if (overview === null) return null
        if (state === 'ready') {
          return h('div', { className: 'fm-health', 'data-tone': 'ready' },
            h('span', { className: 'fm-health-icon' }, h(Icon, { name: 'check', size: 15 })),
            h('div', { className: 'fm-health-body' },
              h('div', { className: 'fm-health-title' }, t('health.ready')),
              h('div', { className: 'fm-health-hint' }, t('health.readyHint')),
            ),
          )
        }
        if (state !== 'attention' || healthCodes.length === 0) return null
        const labels = healthCodes.map((code) => {
          const item = Array.isArray(health?.issues) ? health.issues.find((issue) => issue?.code === code) : null
          return healthLabel(t, code, item?.label ?? '')
        })
        return h('div', { className: 'fm-health', 'data-tone': 'attention' },
          h('span', { className: 'fm-health-icon' }, h(Icon, { name: 'alert', size: 15 })),
          h('div', { className: 'fm-health-body' },
            h('div', { className: 'fm-health-title' }, t('health.attention', { count: labels.length })),
            h('ul', { className: 'fm-health-list' }, ...labels.map((label, index) => h('li', { key: `${label}-${index}` }, label))),
            h('div', { className: 'fm-health-hint' }, t('health.attentionHint')),
            h('div', { className: 'fm-recipient' },
              h(Icon, { name: 'send', size: 13 }),
              h('span', null, t('health.recipient')),
            ),
            h('div', { className: 'fm-health-actions' },
              copyButton('healthPrompt', t('health.copyPrompt'), '', () => handleCopy(
                tidyPrompt(t, overview.workspace ?? workspace, labels), 'healthPrompt', 'toast.promptCopied',
              ), 'primary'),
            ),
            h('div', { className: 'fm-health-hint' }, t('health.copyHint')),
          ),
        )
      }

      function overviewTab() {
        if (overview === null) return null
        if (tree.unreadable) return h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
        const updatedTitle = tree.updatedAt > 0 ? new Date(tree.updatedAt).toLocaleString() : undefined
        const statsBar = h('div', { className: 'fm-stats' },
          statCard({ index: 0, icon: 'layers', label: t('status.entries'), value: tree.entries }),
          statCard({ index: 1, icon: 'text', label: t('status.chars'), value: tree.chars }),
          statCard({ index: 2, icon: 'list', label: t('status.lines'), value: tree.totalLines }),
          statCard({
            index: 3,
            icon: 'clock',
            label: t('status.updatedAt'),
            value: tree.exists ? (formatTime(tree.updatedAt) || t('time.never')) : t('time.never'),
            small: true,
            title: updatedTitle,
          }),
        )
        if (!tree.exists && sections.length === 0) {
          return h('div', { className: 'fm-main fm-anim' }, statsBar, missingGuide())
        }
        const healthBlock = healthCard()
        if (sections.length === 0) {
          return h('div', { className: 'fm-main fm-anim' },
            statsBar,
            healthBlock,
            h('div', { className: 'fm-card fm-anim' }, emptyState('layers', t('overview.noSections'), t('outline.hint'))),
          )
        }
        return h('div', { className: 'fm-main fm-anim' },
          statsBar,
          healthBlock,
          h('div', { className: 'fm-card fm-anim' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('overview.categories')),
                h('p', { className: 'fm-card-sub' }, t('overview.categoriesHint')),
              ),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                onClick: () => {
                  setCatFilter('all')
                  setDirQuery('')
                  selectTab('tree')
                },
              }, t('overview.viewAll'), h(Icon, { name: 'chevron', size: 12 })),
            ),
            h('div', { className: 'fm-cat-grid' },
              ...groups.map((group) => h('button', {
                key: group.id,
                type: 'button',
                className: 'fm-cat',
                onClick: () => {
                  setCatFilter(group.id)
                  setDirQuery('')
                  selectTab('tree')
                },
              },
              h('span', { className: 'fm-cat-icon' }, h(Icon, { name: group.icon, size: 15 })),
              h('span', { className: 'fm-cat-body' },
                h('span', { className: 'fm-cat-top' },
                  h('span', { className: 'fm-cat-name' }, t(group.key)),
                  h('span', { className: 'fm-cat-count' }, t('dir.groupCount', { count: group.sections.length })),
                ),
                h('span', { className: 'fm-cat-titles' }, group.sections.slice(0, 3).map((section) => section.title).join(' · ')),
              ),
              )),
            ),
          ),
        )
      }

      function handoffTab() {
        if (overview === null) return null
        if (tree.unreadable) return h('div', { className: 'fm-main fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
        const handoff = overview.handoff ?? ''
        if (handoff.trim() === '') {
          return tree.entries > 0
            ? h('div', { className: 'fm-main fm-anim' }, h('div', { className: 'fm-card' }, emptyState('inbox', t('tab.handoff'), t('outline.hint'))))
            : h('div', { className: 'fm-main fm-anim' }, missingGuide())
        }
        const note = status.maxInjectChars !== undefined
          ? h('div', { className: 'fm-note' }, h(Icon, { name: 'send', size: 13 }), t('handoff.injectNote', { count: status.maxInjectChars }))
          : null
        return h('div', { className: 'fm-main fm-anim' },
          note,
          h('div', { className: 'fm-card' },
            h('div', { className: 'fm-card-head' },
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), (overview.file ?? 'PROJECT_MEMORY.md') + ' · ' + t('tab.handoff')),
              copyButton('handoff', t('detail.copy'), '', () => handleCopy(handoff, 'handoff', 'toast.detailCopied'), 'ghost'),
            ),
            h('pre', { className: 'fm-pre' }, handoff),
          ),
        )
      }

      function outlineTab() {
        if (tree.unreadable) return h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
        if (sections.length === 0) return missingGuide()
        const chips = [
          { id: 'all', name: t('cat.all'), count: sections.length },
          ...groups.map((group) => ({ id: group.id, name: t(group.key), count: group.sections.length })),
        ]
        const filterBar = h('div', null,
          h('div', { className: 'fm-filter', style: { marginBottom: '8px' } },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              type: 'text',
              className: 'fm-input',
              value: dirQuery ?? '',
              placeholder: t('dir.filterPlaceholder'),
              'aria-label': t('dir.filterPlaceholder'),
              onChange: (event) => setDirQuery(String(event?.target?.value ?? '')),
            }),
            (dirQuery ?? '') !== ''
              ? h('button', {
                type: 'button',
                className: 'fm-filter-clear',
                title: t('dir.clear'),
                'aria-label': t('dir.clear'),
                onClick: () => setDirQuery(''),
              }, h(Icon, { name: 'close', size: 12 }))
              : null,
          ),
          h('div', { className: 'fm-chips', role: 'tablist', 'aria-label': t('tab.tree') },
            ...chips.map((chip) => h('button', {
              key: chip.id,
              type: 'button',
              role: 'tab',
              'aria-selected': activeCat === chip.id ? 'true' : 'false',
              className: `fm-chip${activeCat === chip.id ? ' on' : ''}`,
              onClick: () => setCatFilter(chip.id),
            }, chip.name, h('span', { className: 'fm-chip-n' }, chip.count))),
          ),
        )
        let body
        if (filteredGroups.length === 0) {
          body = h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'search', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('dir.noMatch')),
            h('div', { className: 'fm-empty-hint' }, t('dir.noMatchHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => { setCatFilter('all'); setDirQuery('') },
            }, t('dir.clear')),
          )
        } else {
          let counter = 0
          body = h('div', { className: 'fm-outline-list' },
            ...filteredGroups.map((group) => {
              const isCollapsed = collapsedMap[group.id] === true
              return h('div', { key: group.id, className: `fm-group${isCollapsed ? ' collapsed' : ''}` },
                h('button', {
                  type: 'button',
                  className: 'fm-group-head',
                  'aria-expanded': isCollapsed ? 'false' : 'true',
                  onClick: () => setCollapsed((prev) => ({ ...(prev !== null && typeof prev === 'object' ? prev : {}), [group.id]: !(prev?.[group.id] === true) })),
                },
                h(Icon, { name: group.icon, size: 13 }),
                h('span', { className: 'fm-group-name' }, t(group.key)),
                h('span', { className: 'fm-badge' }, t('dir.groupCount', { count: group.sections.length })),
                h('span', { className: 'fm-group-chevron' }, h(Icon, { name: 'down', size: 12 })),
                ),
                isCollapsed
                  ? null
                  : h('div', { className: 'fm-group-items' },
                    ...group.sections.map((section) => {
                      const index = counter
                      counter += 1
                      return h('button', {
                        key: `${section.title}-${index}`,
                        type: 'button',
                        className: `fm-item${detail?.title === section.title ? ' on' : ''}`,
                        style: { '--fm-i': Math.min(index, 12) },
                        onClick: () => openSection(section.title),
                      },
                      h('span', { className: 'fm-item-row' },
                        h('span', { className: 'fm-item-main' },
                          h('span', { className: 'fm-item-title' }, section.title),
                        ),
                        h('span', { className: 'fm-item-side' },
                          h('span', { className: 'fm-badge' }, t('detail.lines', { count: section.lines })),
                          h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
                        ),
                      ),
                      section.preview ? h('span', { className: 'fm-excerpt' }, section.preview) : null,
                      )
                    }),
                  ),
              )
            }),
          )
        }
        return h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('tab.tree')),
            h('span', { className: 'fm-badge' }, hasDirFilter
              ? t('dir.showingCount', { shown: matchedCount, total: sections.length })
              : t('outline.count', { count: sections.length })),
          ),
          filterBar,
          body,
        )
      }

      function detailCard() {
        if (detail === null) {
          return h('div', { className: 'fm-card' }, emptyState('list', t('tab.tree'), t('outline.hint')))
        }
        return h('div', { className: 'fm-card fm-detail fm-anim', key: `detail-${detail.title}` },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), h('span', { className: 'fm-detail-title' }, detail.title)),
            h('div', { className: 'fm-detail-actions' },
              h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-detail-back',
                title: t('detail.close'),
                onClick: closeDetail,
              }, h(Icon, { name: 'back', size: 13 }), t('tab.tree')),
              copyButton(`detail-${detail.title}`, t('detail.copy'), '', () => handleCopy(detail.content, `detail-${detail.title}`, 'toast.detailCopied'), 'ghost'),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                title: t('detail.close'),
                'aria-label': t('detail.close'),
                onClick: closeDetail,
              }, h(Icon, { name: 'close', size: 13 })),
            ),
          ),
          h('div', { className: 'fm-meta' },
            h('span', null, t('detail.file') + ' ' + (detail.file || overview?.file || 'PROJECT_MEMORY.md')),
            h('span', null, t('detail.lines', { count: detail.lines })),
            h('span', null, t('detail.chars', { count: detail.chars })),
          ),
          h('pre', { className: 'fm-pre' }, detail.content),
        )
      }

      const split = tab === 'tree'
      const tabIndex = Math.max(0, TAB_IDS.indexOf(tab))
      const stateLabel = state === 'attention' && healthCodes.length > 0
        ? t('state.attentionCount', { count: healthCodes.length })
        : t(STATES[state] ?? 'state.missing')
      const fileState = overview === null ? 'missing' : state
      const noteText = refreshMeta(t, refreshNote)
      const title = projectName(workspace || overview?.workspace || '') || t('panel.title')

      let content
      if (firstLoad) {
        content = h('div', null,
          h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
            h('span', { className: 'fm-skeleton', style: { width: '84%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '66%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '74%' } }),
          )),
          h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skel-lines' },
            h('span', { className: 'fm-skeleton', style: { width: '52%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '88%' } }),
          )),
        )
      } else if (tab === 'settings') {
        content = h('div', { className: 'fm-main fm-anim' },
          h(SettingsView, {
            t,
            prefs,
            updatePrefs,
            status: overview?.status ?? {},
            habits: overview?.habits ?? {},
            settingsBusy,
            onSaveSettings: saveSettings,
            onBack: () => selectTab(lastTabRef.current === 'settings' ? 'overview' : lastTabRef.current),
            backLabel: t('settings.backToMemory'),
            workspace: workspace || overview?.workspace || '',
            file: overview?.file ?? 'PROJECT_MEMORY.md',
            rules: overview?.rules ?? null,
            copiedKey,
            onCopyPath: () => handleCopy(workspace || overview?.workspace || '', 'path', 'toast.pathCopied'),
            onReset: () => {
              resetPrefs()
              showToast(t('toast.preferencesReset'))
            },
          }),
        )
      } else if (split) {
        content = h('div', { className: `fm-layout split${detail !== null || detailLoading !== null ? ' has-detail' : ''}` },
          h('div', {
            key: tab,
            className: 'fm-main fm-anim',
            id: `fm-panel-${tab}`,
            role: 'tabpanel',
            'aria-labelledby': `fm-tab-${tab}`,
          }, outlineTab()),
          h('div', { className: 'fm-side' },
            detailLoading !== null ? skeletonCard(6) : detailCard(),
          ),
        )
      } else {
        content = h('div', {
          key: tab,
          className: 'fm-main fm-anim',
          id: `fm-panel-${tab}`,
          role: 'tabpanel',
          'aria-labelledby': `fm-tab-${tab}`,
        }, tab === 'overview' ? overviewTab() : handoffTab())
      }

      function skeletonCard(lines) {
        return h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-skeleton', style: { width: '38%', marginBottom: '14px', height: '14px' } }),
          h('div', { className: 'fm-skel-lines' },
            Array.from({ length: lines }, (_, index) => h('span', {
              key: index,
              className: 'fm-skeleton',
              style: { width: `${92 - (index % 3) * 14}%` },
            })),
          ),
        )
      }

      return h('div', {
        className: 'fm-root',
        'data-dsh-meta-memory': '1',
        'data-state': fileState,
        'data-density': prefs.density,
        'data-motion': prefs.motion,
        'data-motion-cards': prefs.motionCards ? 'on' : 'off',
        'data-motion-tabs': prefs.motionTabs ? 'on' : 'off',
        'data-motion-buttons': prefs.motionButtons ? 'on' : 'off',
        'data-motion-loading': prefs.motionLoading ? 'on' : 'off',
        'data-motion-toast': prefs.motionToast ? 'on' : 'off',
        'data-accent': prefs.accent,
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, title),
            h('p', { className: 'fm-sub' }, t('panel.subtitle')),
            overview !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' }, h('span', { className: 'fm-orb', 'aria-hidden': 'true' }), stateLabel),
                noteText !== '' ? h('span', { className: 'fm-refresh-note' }, h(Icon, { name: 'check', size: 12 }), h('span', { className: 'fm-refresh-text' }, noteText)) : null,
              )
              : null,
          ),
          h('div', { className: 'fm-hero-actions' },
            onBack !== null
              ? h('button', {
                type: 'button',
                className: 'fm-btn',
                title: t('hub.back'),
                'aria-label': t('hub.back'),
                onClick: onBack,
              }, h(Icon, { name: 'back', size: 14 }), h('span', { className: 'fm-btn-label' }, t('hub.back')))
              : null,
            h('button', {
              type: 'button',
              className: `fm-btn${tab === 'settings' ? ' on' : ''}`,
              title: tab === 'settings' ? t('settings.backToMemory') : t('action.settings'),
              'aria-label': tab === 'settings' ? t('settings.backToMemory') : t('action.settings'),
              'aria-pressed': tab === 'settings' ? 'true' : 'false',
              onClick: () => {
                if (tab === 'settings') selectTab(lastTabRef.current === 'settings' ? 'overview' : lastTabRef.current)
                else selectTab('settings')
              },
            }, h(Icon, { name: 'settings', size: 14 }), h('span', { className: 'fm-btn-label' }, t('action.settings'))),
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh${busy ? ' fm-spinning' : ''}`,
              disabled: busy,
              'aria-busy': busy ? 'true' : 'false',
              'aria-label': t('action.refresh'),
              title: t('action.refresh'),
              onClick: () => load(true, true),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })),
            h('span', { className: 'fm-btn-label fm-btn-stack' },
              h('span', { className: busy && refreshing ? 'on' : 'off' }, t('refresh.refreshing')),
              h('span', { className: busy && refreshing ? 'off' : 'on' }, t('action.refresh')),
            )),
          ),
        ),

        error !== ''
          ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
            h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(overviewRef.current !== null, false) }, t('action.retry')),
          )
          : null,

        h('div', {
          className: 'fm-tabs',
          role: 'tablist',
          'aria-label': t('tab.listLabel'),
          style: { '--fm-tab': tabIndex },
          onKeyDown: onTabKeyDown,
        },
        h('span', { className: 'fm-tab-ind', 'aria-hidden': 'true' }),
        ...TAB_IDS.map((id) => h('button', {
          key: id,
          id: `fm-tab-${id}`,
          type: 'button',
          role: 'tab',
          className: `fm-tab${tab === id ? ' on' : ''}`,
          'aria-selected': tab === id ? 'true' : 'false',
          'aria-controls': `fm-panel-${id}`,
          tabIndex: tab === id ? 0 : -1,
          onClick: () => selectTab(id),
        },
        h(Icon, {
          name: id === 'overview' ? 'home' : id === 'handoff' ? 'book' : id === 'tree' ? 'layers' : 'settings',
          size: 13,
        }),
        h('span', null, t(`tab.${id}`)))),
        ),

        content,

        h('div', { className: 'fm-foot' }, t('hint.readonly')),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      )
    }

    /** 左侧栏主面板：项目级总控台 + 设置。 */
    function HubPanel(props) {
      const tRef = useRef(fallbackT)
      tRef.current = typeof props?.t === 'function' ? props.t : fallbackT
      const t = useCallback((key, params) => tRef.current(key, params), [])

      const [catalog, setCatalog] = useState(null)
      const catalogRef = useRef(null)
      catalogRef.current = catalog
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [selected, setSelected] = useState('')
      const [viewPrefs, setViewPrefs] = useState(null)
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(selected)
      const [hubView, setHubView] = useState('projects')
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [toast, setToast] = useState(null)
      const seq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const showToast = useCallback((text, bad = false) => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        setToast({ text, bad, id: Date.now() })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 2200)
      }, [])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied') => {
        const ok = await copyText(text)
        showToast(ok ? t(messageKey) : t('toast.copyFailed'), !ok)
        if (ok && key !== '') {
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          setCopiedKey(key)
          copyTimer.current = setTimeout(() => {
            copyTimer.current = null
            setCopiedKey('')
          }, 1800)
        }
      }, [showToast, t])

      const saveSettings = useCallback(async (patch) => {
        if (settingsBusy) return false
        setSettingsBusy(true)
        try {
          const data = await request(`${API}/settings`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setCatalog((prev) => prev === null
            ? prev
            : { ...prev, status: { ...(prev.status ?? {}), ...(data.status ?? patch) }, habits: data.habits ?? prev.habits })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          const message = failure?.code === 'SETTINGS_UNAVAILABLE'
            ? t('error.settingsUnavailable')
            : (failure?.message || t('error.network'))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const load = useCallback(async (silent = false, announce = false) => {
        const mine = ++seq.current
        const hasData = catalogRef.current !== null
        if (silent && hasData) setRefreshing(true)
        else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview?scope=hub`)
          if (mine !== seq.current) return
          const prev = catalogRef.current
          const changed = prev !== null && JSON.stringify(prev) !== JSON.stringify(data)
          setCatalog(data)
          if (silent && prev !== null) {
            setRefreshNote({ at: Date.now(), changed })
            if (announce) showToast(changed ? t('toast.refreshedChanged') : t('toast.refreshedSame'))
          }
        } catch (failure) {
          if (mine === seq.current) {
            setError(errorText(failure))
            if (announce) showToast(errorText(failure), true)
          }
        } finally {
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [errorText, showToast, t])

      useEffect(() => { load() }, [load])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && catalogRef.current !== null && selected === '' && hubView === 'projects') load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, selected, prefs.autoRefresh, hubView])

      if (selected !== '') {
        return h(Panel, {
          ...(props ?? {}),
          workspace: selected,
          onBack: () => {
            setSelected('')
            load(true, false)
          },
        })
      }

      const projects = Array.isArray(catalog?.projects) ? catalog.projects : []
      const status = catalog?.status ?? {}
      const prefsView = viewPrefs !== null && typeof viewPrefs === 'object'
        ? {
          query: typeof viewPrefs.query === 'string' ? viewPrefs.query : '',
          filter: typeof viewPrefs.filter === 'string' ? viewPrefs.filter : 'all',
          sort: typeof viewPrefs.sort === 'string' ? viewPrefs.sort : 'default',
        }
        : { query: '', filter: 'all', sort: 'default' }
      const updateViewPrefs = (patch) => setViewPrefs({ ...prefsView, ...patch })
      const query = prefsView.query.trim().toLowerCase()
      const filteredProjects = projects.filter((project) => {
        if (query !== '') {
          const path = String(project.workspace ?? '').toLowerCase()
          const name = projectName(project.workspace ?? '').toLowerCase()
          if (!path.includes(query) && !name.includes(query)) return false
        }
        const rowState = project.state ?? 'missing'
        if (prefsView.filter === 'attention') return rowState === 'attention'
        if (prefsView.filter === 'ready') return rowState === 'ready'
        if (prefsView.filter === 'missing') return rowState === 'missing' || rowState === 'empty'
        if (prefsView.filter === 'other') return !['attention', 'ready', 'missing', 'empty'].includes(rowState)
        return true
      })
      const stateRank = { attention: 0, error: 1, missing: 2, empty: 3, ready: 4 }
      const sortedProjects = [...filteredProjects].sort((a, b) => {
        if (prefsView.sort === 'recent') return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        if (prefsView.sort === 'name') {
          const an = projectName(a.workspace ?? '') || a.workspace || ''
          const bn = projectName(b.workspace ?? '') || b.workspace || ''
          return an.localeCompare(bn, 'zh-Hans-CN')
        }
        if (prefsView.sort === 'attention') {
          const ar = stateRank[a.state ?? 'missing'] ?? 9
          const br = stateRank[b.state ?? 'missing'] ?? 9
          return ar - br || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        }
        return 0
      })
      const hasActiveFilter = query !== '' || prefsView.filter !== 'all'
      const busy = loading || refreshing
      const firstLoad = loading && catalog === null
      const attentionProjects = projects.filter((project) => project.state === 'attention')
      const attentionCount = projects.filter((project) => project.state === 'attention').length
      const createdCount = projects.filter((project) => project.exists === true).length
      const missingCount = projects.filter((project) => project.state === 'missing' || project.state === 'empty').length
      const hubState = catalog === null || projects.length === 0
        ? 'missing'
        : attentionCount > 0
          ? 'attention'
          : projects.some((project) => project.state === 'error')
            ? 'error'
            : projects.some((project) => project.state === 'ready')
              ? 'ready'
              : projects.some((project) => project.state === 'empty')
                ? 'empty'
                : (projects[0].state ?? 'missing')

      function pill(key, on, onText, offText) {
        return h('span', { className: `fm-pill${on ? ' live' : ''}`, key },
          h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
          on ? onText : offText,
        )
      }

      function statCard(opts) {
        const value = firstLoad ? null : opts.value
        return h('div', { className: 'fm-stat', style: { '--fm-i': opts.index }, title: opts.title },
          h('div', { className: 'fm-stat-top' },
            h('span', null, opts.label),
            h(Icon, { name: opts.icon, size: 14 }),
          ),
          firstLoad
            ? h('div', { className: 'fm-skel-lines', style: { marginTop: '6px' } }, h('span', { className: 'fm-skeleton', style: { width: '58%' } }))
            : h('div', { className: `n${opts.small ? ' small' : ''}` }, value),
        )
      }

      function attentionQueue() {
        if (attentionProjects.length === 0 || hubView !== 'projects') return null
        return h('div', { className: 'fm-card fm-queue fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('hub.attentionTitle')),
              h('p', { className: 'fm-card-sub' }, t('hub.attentionHint')),
            ),
            h('span', { className: 'fm-badge' }, t('hub.attentionBadge', { count: attentionProjects.length })),
          ),
          ...attentionProjects.map((project) => {
            const path = project.workspace ?? ''
            const codes = Array.isArray(project.issues) ? project.issues : []
            const labels = codes.map((code) => healthLabel(t, code)).filter(Boolean)
            const key = `hub-copy-${path}`
            const done = copiedKey === key
            return h('div', { className: 'fm-queue-row', key: path },
              h('button', { type: 'button', className: 'fm-queue-main', title: path, onClick: () => setSelected(path) },
                h('span', { className: 'fm-queue-name' }, projectName(path) || path, h(Icon, { name: 'chevron', size: 12 })),
                h('span', { className: 'fm-queue-issues' }, labels.length > 0 ? labels.join(' · ') : t('hub.attentionUnlabeled')),
              ),
              h('button', {
                type: 'button',
                className: `fm-btn${done ? ' done' : ''}`,
                onClick: () => handleCopy(tidyPrompt(t, path, labels), key, 'toast.promptCopied'),
              }, h(Icon, { name: done ? 'check' : 'copy', size: 13 }), done ? t('action.copied') : t('health.copyPrompt')),
            )
          }),
        )
      }

      function projectsCard() {
        const head = h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('hub.projects')),
          h('span', { className: 'fm-badge' }, hasActiveFilter
            ? t('hub.showingCount', { shown: sortedProjects.length, total: projects.length })
            : t('hub.projectCount', { count: projects.length })),
        )
        if (projects.length === 0) {
          return h('div', { className: 'fm-card fm-anim' }, head,
            h('div', { className: 'fm-empty' },
              h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'inbox', size: 18 })),
              h('div', { className: 'fm-empty-title' }, t('hub.empty')),
              h('div', { className: 'fm-empty-hint' }, t('hub.emptyHint')),
            ),
          )
        }
        const stateOptions = [
          ['all', 'hub.filterAll'],
          ['attention', 'hub.filterAttention'],
          ['ready', 'hub.filterReady'],
          ['missing', 'hub.filterMissing'],
          ['other', 'hub.filterOther'],
        ]
        const sortOptions = [
          ['default', 'hub.sortDefault'],
          ['recent', 'hub.sortRecent'],
          ['attention', 'hub.sortAttention'],
          ['name', 'hub.sortName'],
        ]
        const toolbar = projects.length > 1 || hasActiveFilter
          ? h('div', { className: 'fm-toolbar' },
            h('div', { className: 'fm-filter' },
              h(Icon, { name: 'search', size: 13 }),
              h('input', {
                type: 'text',
                className: 'fm-input',
                value: prefsView.query,
                placeholder: t('hub.filterPlaceholder'),
                'aria-label': t('hub.filterPlaceholder'),
                onChange: (event) => updateViewPrefs({ query: String(event?.target?.value ?? '') }),
              }),
              prefsView.query !== ''
                ? h('button', {
                  type: 'button',
                  className: 'fm-filter-clear',
                  title: t('hub.clearFilters'),
                  'aria-label': t('hub.clearFilters'),
                  onClick: () => updateViewPrefs({ query: '' }),
                }, h(Icon, { name: 'close', size: 12 }))
                : null,
            ),
            h('select', {
              className: 'fm-select fm-sel',
              'aria-label': t('hub.filterLabel'),
              title: t('hub.filterLabel'),
              value: prefsView.filter,
              onChange: (event) => updateViewPrefs({ filter: String(event?.target?.value ?? 'all') }),
            }, ...stateOptions.map(([value, key]) => h('option', { key: value, value }, t(key)))),
            h('select', {
              className: 'fm-select fm-sel',
              'aria-label': t('hub.sortLabel'),
              title: t('hub.sortLabel'),
              value: prefsView.sort,
              onChange: (event) => updateViewPrefs({ sort: String(event?.target?.value ?? 'default') }),
            }, ...sortOptions.map(([value, key]) => h('option', { key: value, value }, t(key)))),
          )
          : null
        if (sortedProjects.length === 0) {
          return h('div', { className: 'fm-card fm-anim' }, head, toolbar,
            h('div', { className: 'fm-empty' },
              h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'search', size: 18 })),
              h('div', { className: 'fm-empty-title' }, t('hub.noMatch')),
              h('div', { className: 'fm-empty-hint' }, t('hub.noMatchHint')),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
              }, t('hub.clearFilters')),
            ),
          )
        }
        return h('div', { className: 'fm-card fm-anim' }, head, toolbar,
          h('div', { className: 'fm-list fm-outline-list' },
            ...sortedProjects.map((project, index) => {
              const path = project.workspace ?? ''
              const rowState = project.state ?? 'missing'
              const updated = project.updatedAt > 0 ? formatTime(project.updatedAt) : ''
              const issueCodes = Array.isArray(project.issues) ? project.issues : []
              const issueLabels = issueCodes.map((code) => healthLabel(t, code))
              const issueText = rowState === 'attention' && issueLabels.length > 0
                ? `${t('hub.issuePrefix')}${issueLabels.slice(0, 2).join('、')}${issueLabels.length > 2 ? '…' : ''}`
                : ''
              return h('button', {
                key: path || String(index),
                type: 'button',
                className: 'fm-item fm-project',
                'data-state': rowState,
                style: { '--fm-i': Math.min(index, 12) },
                title: path,
                onClick: () => setSelected(path),
              },
              h('span', { className: 'fm-item-row' },
                h('span', { className: 'fm-item-main' },
                  h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                  h('span', { className: 'fm-item-title' }, projectName(path) || path),
                  h('span', { className: 'fm-badge fm-badge-state' }, t(STATES[rowState] ?? 'state.missing')),
                ),
                h('span', { className: 'fm-item-side' },
                  rowState === 'attention' ? h('span', { className: 'fm-project-open' }, t('action.open')) : null,
                  h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
                ),
              ),
              h('span', { className: 'fm-project-path', title: path }, path),
              h('span', { className: 'fm-project-meta' },
                issueText !== ''
                  ? h('span', { className: 'fm-project-issue' }, issueText)
                  : null,
                h('span', null, t('hub.projectEntries', { count: project.entries ?? 0 })),
                h('span', null, t('hub.projectChars', { count: project.chars ?? 0 })),
                updated === ''
                  ? null
                  : h('span', null, updated),
              ),
              )
            }),
          ),
        )
      }

      const noteText = refreshMeta(t, refreshNote)
      const noteNode = noteText !== ''
        ? h('span', { className: 'fm-refresh-note' }, h(Icon, { name: 'check', size: 12 }), h('span', { className: 'fm-refresh-text' }, noteText))
        : null

      return h('div', {
        className: 'fm-root fm-hub',
        'data-dsh-meta-memory': '1',
        'data-view': 'hub',
        'data-state': hubState,
        'data-density': prefs.density,
        'data-motion': prefs.motion,
        'data-motion-cards': prefs.motionCards ? 'on' : 'off',
        'data-motion-tabs': prefs.motionTabs ? 'on' : 'off',
        'data-motion-buttons': prefs.motionButtons ? 'on' : 'off',
        'data-motion-loading': prefs.motionLoading ? 'on' : 'off',
        'data-motion-toast': prefs.motionToast ? 'on' : 'off',
        'data-accent': prefs.accent,
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, t('hub.title')),
            h('p', { className: 'fm-sub' }, t('hub.subtitle')),
            catalog !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' },
                  h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                  t('hub.projectCount', { count: projects.length })),
                noteNode,
              )
              : (noteNode !== null ? h('div', { className: 'fm-hero-meta' }, noteNode) : null),
          ),
          h('div', { className: 'fm-hero-actions' },
            h('button', {
              type: 'button',
              className: `fm-btn${hubView === 'settings' ? ' on' : ''}`,
              title: t('action.settings'),
              'aria-label': t('action.settings'),
              'aria-pressed': hubView === 'settings' ? 'true' : 'false',
              onClick: () => setHubView(hubView === 'settings' ? 'projects' : 'settings'),
            }, h(Icon, { name: 'settings', size: 14 }), h('span', { className: 'fm-btn-label' }, t('action.settings'))),
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh${busy ? ' fm-spinning' : ''}`,
              disabled: busy,
              'aria-busy': busy ? 'true' : 'false',
              'aria-label': t('action.refresh'),
              title: t('action.refresh'),
              onClick: () => load(true, true),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })),
            h('span', { className: 'fm-btn-label fm-btn-stack' },
              h('span', { className: busy && refreshing ? 'on' : 'off' }, t('refresh.refreshing')),
              h('span', { className: busy && refreshing ? 'off' : 'on' }, t('action.refresh')),
            )),
          ),
        ),

        error !== ''
          ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
            h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(catalogRef.current !== null, false) }, t('action.retry')),
          )
          : null,

        hubView === 'settings'
          ? h('div', { className: 'fm-main fm-anim' },
            h(SettingsView, {
              t,
              prefs,
              updatePrefs,
              status,
              habits: catalog?.habits ?? {},
              settingsBusy,
              onSaveSettings: saveSettings,
              onBack: () => setHubView('projects'),
              backLabel: t('settings.backToProjects'),
              copiedKey,
              onReset: () => {
                resetPrefs()
                showToast(t('toast.preferencesReset'))
              },
            }),
          )
          : h('div', { key: 'projects', className: 'fm-main fm-anim' },
            catalog !== null || firstLoad
              ? h('div', { className: 'fm-stats' },
                statCard({ index: 0, icon: 'layers', label: t('hub.projects'), value: projects.length }),
                statCard({ index: 1, icon: 'file', label: t('hub.statReady'), value: createdCount }),
                statCard({ index: 2, icon: 'alert', label: t('hub.statAttention'), value: attentionCount }),
                statCard({ index: 3, icon: 'inbox', label: t('hub.statMissing'), value: missingCount }),
              )
              : null,
            firstLoad
              ? h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
                h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
              ))
              : catalog !== null
                ? h('div', null, attentionQueue(), projectsCard())
                : null,
          ),

        h('div', { className: 'fm-foot' }, t('hint.readonly')),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      )
    }

    function MemoryView(props) {
      const sessionId = props?.sessionId
      if (typeof sessionId === 'string' && sessionId !== '') return h(Panel, props ?? {})
      return h(HubPanel, props ?? {})
    }

    /** 当前对话页右上角的「元记忆」按钮：点击切到主面板。 */
    function MemoryHeaderButton(props) {
      const tr = typeof props?.t === 'function' ? props.t : fallbackT
      const open = props?.open
      return h('button', {
        type: 'button',
        className: 'fm-hbtn',
        title: tr('panel.title'),
        'aria-label': tr('panel.title'),
        onClick: () => { if (typeof open === 'function') open() },
      },
      h('span', { className: 'fm-hbtn-dot', 'aria-hidden': 'true' }),
      h('span', null, tr('tab.memory')),
      )
    }

    /** 侧栏入口图标：书签式记忆图标，跟随主题前景色。 */
    function MemoryIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M6 3.5h9.5L19 7v13.5H6z' }),
      h('path', { d: 'M15 3.5V7h4' }),
      h('path', { d: 'M9 12h7M9 15.5h7M9 18h4' }),
      )
    }

    const inject = ['slots', 'locale', 'layout']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT_ZH, en: DICT_EN }), 'dsh-meta-memory: dictionaries')
      ctx.effect(() => {
        const tag = document.createElement('style')
        tag.dataset.plugin = 'dsh-meta-memory'
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => tag.remove()
      }, 'dsh-meta-memory: styles')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE,
        locale: NS,
      }, MemoryView))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL,
        order: 20,
        locale: NS,
        label: () => t('tab.memory'),
      }, MemoryIcon))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL,
        locale: NS,
      }, MemoryView))
      ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: PANEL,
        order: 45,
        locale: NS,
        label: () => t('tab.memory'),
        inject: (sessionId) => ({ sessionId }),
      }, MemoryView))
      ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'meta-memory',
        order: -4,
        locale: NS,
        inject: () => ({
          open: () => {
            try {
              if (typeof ctx.layout?.selectPanel === 'function') ctx.layout.selectPanel(PANEL)
            } catch { /* 面板不可用时保持安静，不打断对话 */ }
          },
        }),
      }, MemoryHeaderButton))
    }

    module.exports.name = 'dsh-meta-memory'
    module.exports.inject = inject
    module.exports.apply = apply
    return module.exports
  },
})