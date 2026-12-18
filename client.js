/**
 * 元记忆（dsh-meta-memory）— 浏览器侧只读面板。
 *
 * 加载契约：window.__ModuleLoader__.load({ id, factory })；exports = { name, inject, apply }。
 * 展示：接手区 + 长记忆目录（左侧大纲 + 右侧正文）；状态用 CSS 动效表示，不用绿黄红状态色。
 * 定位：人只读；写入、检索、健康度检查都由智能体通过工具完成，面板不提供记忆内容搜索与编辑入口（总控可按项目名/路径筛选、按状态筛选和排序）。
 * 数据来自 /dsh-meta-memory/api/*，只读、不轮询、不驻留后台任务。
 *
 * 座位：
 *   - plugins.bundle.config（插件详情）
 *   - sidebar.panellist + main（侧栏入口与主面板：项目级总控台）
 *   - conversation.view（当前对话页标签页：单项目只读视图）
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
    // 宿主命名空间路径：/api/* 是 DSH 宿主网关保留前缀，插件接口必须挂在自己的 /<插件名>/ 下。
    const API = '/dsh-meta-memory/api'
    const TAB_IDS = ['handoff', 'tree']
    const STATES = {
      missing: 'state.missing',
      empty: 'state.empty',
      ready: 'state.ready',
      attention: 'state.attention',
      error: 'state.error',
    }

    const DICT_ZH = {
      'meta.title': '元记忆',
      'meta.description': '把项目根的 PROJECT_MEMORY.md 入口与 .projectmemory/ 主题分片变成智能体工作记忆：接手区注入、智能体读写与健康检查、只读面板。',
      'tab.memory': '元记忆',
      'tab.handoff': '接手区',
      'tab.tree': '目录',
      'tab.listLabel': '元记忆视图',
      'panel.title': '元记忆',
      'panel.subtitle': '当前项目的 PROJECT_MEMORY.md 入口与 .projectmemory/ 主题分片；智能体读写的同一份 Markdown。',
      'hub.title': '元记忆总控',
      'hub.subtitle': '查看所有已知项目的元记忆状态；选一个项目打开只读详情。',
      'hub.projects': '项目',
      'hub.projectCount': '{count} 个项目',
      'hub.statReady': '已建立',
      'hub.statAttention': '需整理',
      'hub.statBudget': '注入预算',
      'hub.issuePrefix': '待整理：',
      'hub.projectEntries': '{count} 条',
      'hub.projectChars': '{count} 字符',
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
      'hub.emptyHint': '在对话里打开一个项目会话，智能体读一次元记忆后，这个项目就会出现在这里。',
      'action.refresh': '刷新',
      'action.retry': '重试',
      'action.copy': '复制',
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
      'health.ready': '可以正常使用',
      'health.readyHint': '接手区在，未发现偏长、重复、汇报式内容或敏感信息。',
      'health.attention': '有 {count} 项待整理',
      'health.attentionHint': '只是整理提示，不影响读取；在对话里让智能体调用 meta_memory_health 查看，或说“帮我整理项目记忆”。',
      'health.copyPrompt': '复制整理提示',
      'health.promptText': '请用元记忆检查当前项目记忆：先调用 meta_memory_health 看整理清单，再按提示整理待整理项；只删汇报、流水账、重复和无效内容，保留有效结论，整理后复查 meta_memory_health。',
      'health.code.duplicate_titles': '有重复标题',
      'health.code.duplicate_content': '有重复内容',
      'health.code.no_handoff': '缺少接手区',
      'health.code.handoff_too_long': '接手区偏长',
      'health.code.report_like': '混入汇报式内容',
      'health.code.long_sections': '有条目偏大',
      'health.code.long_memory': '整体偏长',
      'health.code.sensitive': '疑似敏感信息',
      'outline.count': '共 {count} 条',
      'outline.hint': '从左侧目录选择一条查看全文。',
      'detail.lines': '{count} 行',
      'detail.chars': '{count} 字符',
      'detail.close': '收起',
      'detail.copy': '复制',
      'detail.file': '文件',
      'error.load': '加载失败：{message}',
      'error.auth': '登录状态已失效（{status}）：重新打开 DSH 或刷新页面。',
      'error.route': '接口未加载（404）：确认插件已启用并完全重启 DSH。',
      'error.disabled': '元记忆插件已停用：在 DSH 插件设置里开启后重试。',
      'error.forbidden': '没有权限访问这个项目的元记忆（仅限本人会话）。',
      'error.unreadable': '记忆文件存在，但当前读不出来：检查文件权限、占用情况后重试。',
      'error.network': '网络请求失败：确认 DSH 仍在运行后重试。',
      'error.timeout': '请求超时：稍后重试。',
      'loading': '加载中…',
      'empty.noMemory': '这个项目还没有 PROJECT_MEMORY.md。',
      'empty.noMemoryHint': '在对话里告诉智能体要记住的内容，它会通过 meta_memory_update 写入；面板只读。',
      'empty.copyPrompt': '复制写入提示',
      'empty.promptText': '请用元记忆把当前项目面向智能体执行的约定、关键决策和下一步记到 PROJECT_MEMORY.md，不写汇报和流水账。',
      'hint.readonly': '只读面板：写入、检索和健康检查都由智能体通过工具完成。',
      'toast.copied': '已复制到剪贴板',
      'toast.copyFailed': '复制失败，请手动选择文本复制',
      'time.never': '还没有',
    }

    const DICT_EN = {
      'meta.title': 'Meta Memory',
      'meta.description': 'Turns the PROJECT_MEMORY.md entry and .projectmemory/ topic shards in the project into agent working memory: handoff injection, agent tools and health checks, read-only panel.',
      'tab.memory': 'Meta Memory',
      'tab.handoff': 'Handoff',
      'tab.tree': 'Outline',
      'tab.listLabel': 'Meta Memory views',
      'panel.title': 'Meta Memory',
      'panel.subtitle': 'PROJECT_MEMORY.md entry and .projectmemory/ topic shards of this project; the same Markdown the agent reads and writes.',
      'hub.title': 'Meta Memory Hub',
      'hub.subtitle': 'See memory status across known projects; open a project for read-only details.',
      'hub.projects': 'Projects',
      'hub.projectCount': '{count} projects',
      'hub.statReady': 'Created',
      'hub.statAttention': 'Needs tidy',
      'hub.statBudget': 'Inject budget',
      'hub.issuePrefix': 'To tidy: ',
      'hub.projectEntries': '{count} entries',
      'hub.projectChars': '{count} chars',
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
      'hub.emptyHint': 'Open a project conversation and let the agent read Meta Memory once; the project will show up here.',
      'action.refresh': 'Refresh',
      'action.retry': 'Retry',
      'action.copy': 'Copy',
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
      'health.ready': 'Ready to use',
      'health.readyHint': 'Handoff exists and no length, duplicate, report-like or sensitive-content issues were found.',
      'health.attention': '{count} item(s) to tidy',
      'health.attentionHint': 'These are tidy-up hints only and do not block reading. Ask the agent to run meta_memory_health or say “tidy this project memory”.',
      'health.copyPrompt': 'Copy tidy prompt',
      'health.promptText': 'Use Meta Memory to check this project: call meta_memory_health first, then tidy the listed items; remove only reports, activity logs, duplicates and stale content, keep valid conclusions, and run meta_memory_health again afterwards.',
      'health.code.duplicate_titles': 'Duplicate titles',
      'health.code.duplicate_content': 'Duplicate content',
      'health.code.no_handoff': 'Missing handoff',
      'health.code.handoff_too_long': 'Handoff too long',
      'health.code.report_like': 'Report-like content',
      'health.code.long_sections': 'Oversized entry',
      'health.code.long_memory': 'Memory overall too long',
      'health.code.sensitive': 'Possible sensitive data',
      'outline.count': '{count} entries',
      'outline.hint': 'Pick an entry on the left to read it here.',
      'detail.lines': '{count} lines',
      'detail.chars': '{count} chars',
      'detail.close': 'Close',
      'detail.copy': 'Copy',
      'detail.file': 'File',
      'error.load': 'Failed to load: {message}',
      'error.auth': 'Session expired ({status}): reopen DSH or refresh the page.',
      'error.route': 'API not loaded (404): make sure the plugin is enabled and DSH was fully restarted.',
      'error.disabled': 'Meta Memory is disabled: enable the plugin in DSH settings and try again.',
      'error.forbidden': 'You do not have access to this project\'s Meta Memory (owner session only).',
      'error.unreadable': 'The memory file exists but cannot be read: check file permissions or locks and try again.',
      'error.network': 'Network request failed: make sure DSH is still running and try again.',
      'error.timeout': 'Request timed out: try again later.',
      'loading': 'Loading…',
      'empty.noMemory': 'This project has no PROJECT_MEMORY.md yet.',
      'empty.noMemoryHint': 'Tell the agent what to remember in chat; it writes via meta_memory_update. This panel is read-only.',
      'empty.copyPrompt': 'Copy write prompt',
      'empty.promptText': "Use Meta Memory to save this project's agent-facing conventions, key decisions and next steps to PROJECT_MEMORY.md; no reports or activity logs.",
      'hint.readonly': 'Read-only panel: writing, search and health checks are done by the agent via tools.',
      'toast.copied': 'Copied to clipboard',
      'toast.copyFailed': 'Copy failed; select the text and copy manually',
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

    // 样式只用 --dsw-alias-* / --dsh-* 主题令牌（带回退值），不写死主题色。
    // 状态不靠绿/黄/红底色：用 orb 呼吸、虚线旋转、流动线等动效区分。
    const CSS = `
.fm-root{--fm-radius:12px;--fm-ease:cubic-bezier(.2,.7,.2,1);height:100%;overflow:auto;box-sizing:border-box;position:relative;
  container:fm / inline-size;
  background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  padding:var(--dsh-frame-top-clearance,20px) 0 32px;font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit);
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.fm-wrap{max-width:980px;margin:0 auto;padding:0 24px}
.fm-hero{position:relative;overflow:hidden;display:flex;align-items:center;gap:13px;padding:15px 17px;border-radius:16px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(135deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f6f8fa));
  margin-bottom:12px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 10px 28px -22px rgba(0,0,0,.25);
  animation:fm-rise .28s var(--fm-ease) backwards}
.fm-hero-icon{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;
  color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-shadow:0 1px 2px rgba(0,0,0,.04);
  transition:border-color .2s var(--fm-ease)}
.fm-flow{position:absolute;left:0;right:0;bottom:0;height:2px;overflow:hidden;border-radius:2px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-flow::after{content:'';position:absolute;top:0;bottom:0;left:0;width:38%;
  background:linear-gradient(90deg,transparent,var(--dsw-alias-state-business-primary,#4f6bed),transparent);
  animation:fm-flow 2.2s linear infinite;opacity:.55}
[data-state="ready"] .fm-flow::after{animation-duration:4.6s;opacity:.32}
[data-state="missing"] .fm-flow::after{animation:none;opacity:0}
[data-state="empty"] .fm-flow::after{animation-duration:3.2s;opacity:.4}
[data-state="attention"] .fm-flow::after{animation-duration:1.5s;opacity:.65}
[data-state="error"] .fm-flow::after{background:linear-gradient(90deg,transparent,var(--dsw-alias-state-error-primary,#cf222e),transparent);animation-duration:1.1s}
.fm-grow{flex:1;min-width:0}
.fm-hero-actions{display:flex;align-items:center;gap:6px;flex:none}
.fm-title{margin:0;font-size:17px;font-weight:650;letter-spacing:.2px;line-height:1.35}
.fm-sub{margin:2px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.55;word-break:break-word}
.fm-status-chips{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:8px}
.fm-pill{display:inline-flex;align-items:center;gap:6px;height:22px;max-width:100%;padding:0 8px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font-size:11px;white-space:nowrap;box-sizing:border-box}
.fm-pill-path{padding:0 8px;cursor:pointer;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11px;overflow:hidden;text-overflow:ellipsis;transition:color .16s ease,border-color .16s ease,background-color .16s ease}
.fm-pill-path:hover{color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));
  background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.fm-pill-path span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:min(420px,52vw)}
.fm-orb{position:relative;width:8px;height:8px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed);box-sizing:border-box}
.fm-pill .fm-orb{width:6px;height:6px;background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e)}
.fm-pill.live .fm-orb{background:var(--dsw-alias-label-secondary,#57606a);border-color:transparent;animation:fm-breathe 2.6s ease-in-out infinite}
.fm-state-pill{color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-state-pill .fm-orb{background:var(--dsw-alias-label-primary,#1f2328);border-color:transparent}
[data-state="ready"] .fm-orb{animation:fm-breathe 2.6s ease-in-out infinite}
[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-secondary,#57606a);animation:fm-orbit 4s linear infinite}
[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-secondary,#57606a);animation:fm-blink 1.8s ease-in-out infinite}
[data-state="attention"] .fm-orb{animation:fm-pulse 1.5s ease-in-out infinite}
[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);animation:fm-shake .9s ease-in-out infinite}
.fm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;box-sizing:border-box;
  padding:5px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12.5px;line-height:18px;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease),box-shadow .16s ease,opacity .16s ease}
.fm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));transform:translateY(-1px);box-shadow:0 2px 8px rgba(0,0,0,.07)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97);box-shadow:none}
.fm-btn:disabled{opacity:.5;cursor:default}
.fm-btn.primary{border-color:transparent;background:var(--dsw-alias-state-business-primary,#4f6bed);
  color:var(--dsw-alias-label-primary-foreground,#fff)}
.fm-btn.primary:hover:not(:disabled){background:var(--dsw-alias-state-business-primary,#4f6bed);opacity:.9}
.fm-btn.ghost{border-color:transparent;background:transparent;min-height:26px;padding:2px 7px;font-size:12px;
  color:var(--dsw-alias-label-secondary,#57606a)}
.fm-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  color:var(--dsw-alias-label-primary,#1f2328);box-shadow:none}
.fm-icon{display:inline-flex;align-items:center;justify-content:center;flex:none}
.fm-icon-btn{display:inline-flex;align-items:center;justify-content:center;transition:transform .2s var(--fm-ease)}
.fm-btn:hover:not(:disabled) .fm-icon-btn{transform:rotate(90deg)}
.fm-spinning .fm-icon-btn,.fm-spinning .fm-icon{animation:fm-spin .9s linear infinite;transition:none}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:12px;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(0,0,0,.02)}
.fm-stat{border:0;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:0;
  padding:10px 14px;background:transparent;min-width:0;box-sizing:border-box;
  animation:fm-rise .26s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 45ms)}
.fm-stat:first-child{border-left:0}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-stat-top .fm-icon{opacity:.7}
.fm-stat .n{margin-top:3px;font-size:20px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:-.2px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12.5px;font-weight:600;padding-top:5px;letter-spacing:0}
.fm-health{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px;padding:10px 13px;border-radius:12px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box}
.fm-health[data-tone="attention"]{border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}
.fm-health-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-health-body{min-width:0;flex:1}
.fm-health-title{font-size:12.5px;font-weight:600;line-height:1.5}
.fm-health-list{margin:4px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.65}
.fm-health-hint{margin-top:3px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.55}
.fm-health .fm-btn{min-height:26px;margin-top:7px;padding:0 9px;font-size:11.5px}
.fm-tabs{position:relative;display:flex;gap:4px;margin:0 0 12px;padding:4px;border-radius:13px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-tab-ind{position:absolute;left:4px;top:4px;bottom:4px;width:calc((100% - 12px) / 2);box-sizing:border-box;border-radius:9px;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 1px 3px rgba(0,0,0,.07);pointer-events:none;
  transform:translateX(calc(var(--fm-tab,0) * (100% + 4px)));transition:transform .26s var(--fm-ease)}
.fm-tab{position:relative;z-index:1;flex:1;min-height:30px;padding:6px 10px;border:0;border-radius:9px;background:transparent;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12.5px;cursor:pointer;
  transition:color .18s ease,transform .14s var(--fm-ease)}
.fm-tab .fm-icon{opacity:.72;transition:opacity .18s ease}
.fm-tab.on .fm-icon{opacity:1}
.fm-tab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tab:active{transform:scale(.98)}
.fm-tab.on{color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.fm-layout.split{grid-template-columns:minmax(240px,.72fr) minmax(0,1.28fr)}
.fm-main{min-width:0}
.fm-side{min-width:0;position:sticky;top:12px;max-height:min(70vh,720px);overflow:auto;box-sizing:border-box}
.fm-card{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;padding:14px 16px;
  margin-bottom:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  box-shadow:0 1px 2px rgba(0,0,0,.02);
  transition:border-color .18s ease,box-shadow .18s ease}
.fm-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.fm-card-title{display:flex;align-items:center;gap:7px;margin:0;font-size:13px;font-weight:650;min-width:0}
.fm-detail-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-badge{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;box-sizing:border-box;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);
  font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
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
.fm-input:focus,.fm-select:focus{border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));
  box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f6bed) 14%,transparent)}
.fm-empty .fm-btn{margin-top:10px}
.fm-meta{display:flex;flex-wrap:wrap;gap:6px 10px;margin-bottom:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-pre{margin:0;padding:13px 14px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);white-space:pre-wrap;word-break:break-word;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.68;max-height:min(60vh,620px);overflow:auto}
.fm-list{display:flex;flex-direction:column;gap:5px}
.fm-outline-list{max-height:min(60vh,620px);overflow:auto;padding-right:3px;overscroll-behavior:contain}
.fm-item{position:relative;display:flex;flex-direction:column;gap:4px;width:100%;padding:9px 10px;
  border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;
  animation:fm-rise .24s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 20ms);
  transition:background-color .16s ease,border-color .16s ease,transform .16s var(--fm-ease)}
.fm-item:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,#f6f8fa));transform:translateX(2px)}
.fm-item:active{transform:translateX(2px) scale(.995)}
.fm-item.on{background:var(--dsw-alias-interactive-bg-hover-accent,var(--dsw-alias-bg-layer-2,#f6f8fa));
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}
.fm-item.on::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:2px;
  background:var(--dsw-alias-label-primary,#1f2328);opacity:.65}
.fm-item-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.fm-item-main{display:flex;align-items:center;gap:9px;min-width:0;flex:1}
.fm-item-index{flex:none;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-item-title{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-item-side{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-item-arrow{display:inline-flex;transition:transform .18s var(--fm-ease)}
.fm-item:hover .fm-item-arrow{transform:translateX(2px)}
.fm-excerpt{color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:28px}
.fm-project .fm-item-main{gap:8px;min-width:0}
.fm-project .fm-item-title{flex:1;font-weight:600}
.fm-project .fm-item-side{gap:2px}
.fm-project .fm-orb{width:8px;height:8px;margin:0}
.fm-badge-state{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-project-path{padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px}
.fm-project-meta{display:flex;flex-wrap:wrap;gap:2px 8px;padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-project-meta>span{position:relative}
.fm-project-meta>span+span::before{content:'·';position:absolute;left:-5px;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.6}
.fm-project-issue{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-empty{display:flex;flex-direction:column;align-items:center;gap:7px;padding:30px 16px;text-align:center;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-empty-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;margin-bottom:2px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-empty-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-empty-hint{max-width:420px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}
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
.fm-toast{position:fixed;left:50%;bottom:28px;z-index:30;transform:translateX(-50%);padding:7px 14px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);
  animation:fm-pop .2s var(--fm-ease) backwards}
.fm-toast.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-detail.fm-anim{animation:fm-pop .22s var(--fm-ease) backwards}
.fm-btn:focus-visible,.fm-tab:focus-visible,.fm-item:focus-visible,.fm-pill-path:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f6bed);outline-offset:2px}
.fm-hbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:8px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease)}
.fm-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.16));transform:translateY(-1px)}
.fm-hbtn:active{transform:scale(.97)}
.fm-hbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f6bed);outline-offset:2px}
.fm-hbtn-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed);animation:fm-breathe 2.6s ease-in-out infinite}
@keyframes fm-rise{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
@keyframes fm-pop{from{opacity:0;transform:scale(.96) translateY(2px)}to{opacity:1;transform:none}}
@keyframes fm-spin{to{transform:rotate(360deg)}}
@keyframes fm-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
@keyframes fm-flow{from{transform:translateX(-110%)}to{transform:translateX(280%)}}
@keyframes fm-breathe{0%,100%{opacity:.45;transform:scale(.88)}50%{opacity:1;transform:scale(1.08)}}
@keyframes fm-pulse{0%,100%{opacity:.4;transform:scale(.9)}50%{opacity:1;transform:scale(1)}}
@keyframes fm-blink{0%,100%{opacity:.35}50%{opacity:.95}}
@keyframes fm-orbit{to{transform:rotate(360deg)}}
@keyframes fm-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.5px)}75%{transform:translateX(1.5px)}}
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
  .fm-hero{flex-wrap:wrap;padding:14px;gap:10px}
  .fm-hero-actions{width:auto;justify-content:flex-end;margin-left:auto}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-pill-path span{max-width:70vw}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
}
@container fm (max-width:420px){
  .fm-wrap{padding:0 12px}
  .fm-status-chips{gap:4px}
  .fm-pill{height:21px;padding:0 7px;font-size:10.5px}
  .fm-pill-path span{max-width:62vw}
  .fm-stat{padding:9px 11px}
  .fm-stat .n{font-size:19px}
  .fm-stat .n.small{font-size:12px}
  .fm-hero-icon{width:36px;height:36px;border-radius:11px}
  .fm-title{font-size:16px}
  .fm-sub{font-size:11.5px}
  .fm-toolbar .fm-sel{flex:1 1 calc(50% - 4px)}
  .fm-card{padding:12px 12px}
  .fm-hub .fm-stats{grid-template-columns:repeat(4,minmax(0,1fr))}
  .fm-hub .fm-stat{padding:9px 9px}
  .fm-hub .fm-stat:nth-child(odd){border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-hub .fm-stat:first-child{border-left:0}
  .fm-hub .fm-stat:nth-child(n+3){border-top:0}
  .fm-hub .fm-stat-top{font-size:10px;gap:3px}
  .fm-hub .fm-stat-top .fm-icon{display:none}
  .fm-hub .fm-stat .n{font-size:18px}
  .fm-hub .fm-stat .n.small{font-size:11.5px;padding-top:4px}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:0}
  .fm-stat:nth-child(n+3){border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-layout.split{grid-template-columns:minmax(0,1fr)}
  .fm-side{position:static;max-height:none}
  .fm-layout.split.has-detail .fm-main{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-hero{flex-wrap:wrap;padding:14px;gap:10px}
  .fm-hero-actions{width:auto;justify-content:flex-end;margin-left:auto}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-pill-path span{max-width:70vw}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
}
`

    async function request(url, timeout = 15000) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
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
        case 'back':
          body = [h('path', { key: 'a', d: 'M15 6l-6 6 6 6' })]
          break
        case 'inbox':
          body = [h('path', { key: 'a', d: 'M4 13l2.5-7h11L20 13v6H4z' }), h('path', { key: 'b', d: 'M4 13h5l1 2h4l1-2h5' })]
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

    function Panel(props) {
      const sessionId = props?.sessionId
      const workspace = typeof props?.workspace === 'string' ? props.workspace : ''
      const onBack = typeof props?.onBack === 'function' ? props.onBack : null
      // 用 ref 固定 t：宿主每次渲染可能传入新的 props.t，直接进依赖会让 load 反复重建并无限请求。
      const tRef = useRef(fallbackT)
      tRef.current = typeof props?.t === 'function' ? props.t : fallbackT
      const t = useCallback((key, params) => tRef.current(key, params), [])

      const [tab, setTab] = useState('handoff')
      const [overview, setOverview] = useState(null)
      const overviewRef = useRef(null)
      overviewRef.current = overview
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [detail, setDetail] = useState(null)
      const [detailLoading, setDetailLoading] = useState(null)
      const [toast, setToast] = useState(null)
      const seq = useRef(0)
      const detailSeq = useRef(0)
      const toastTimer = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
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
        setToast({ text, bad })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 1600)
      }, [])

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const load = useCallback(async (silent = false) => {
        const mine = ++seq.current
        const hasData = overviewRef.current !== null
        if (silent && hasData) setRefreshing(true)
        else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview${withParams()}`)
          if (mine !== seq.current) return
          setOverview(data)
        } catch (failure) {
          if (mine === seq.current) setError(errorText(failure))
        } finally {
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [withParams, errorText])

      // 会话切换或首次挂载：重置选择并拉取概览。
      useEffect(() => {
        setDetail(null)
        setDetailLoading(null)
        load()
      }, [load])

      // 回到页面时静默刷新一次，不轮询、不挂后台定时器。
      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && overviewRef.current !== null) load(true)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load])

      const handleCopy = useCallback(async (text) => {
        const ok = await copyText(text)
        showToast(ok ? t('toast.copied') : t('toast.copyFailed'), !ok)
      }, [showToast, t])

      const selectTab = useCallback((id, focus = false) => {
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

      function emptyCard(icon, title, hint, extra) {
        return h('div', { className: 'fm-card' },
          emptyState(icon, title, hint),
          extra ?? null,
        )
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

      function missingGuide() {
        return emptyCard('inbox', t('empty.noMemory'), t('empty.noMemoryHint'),
          h('div', { style: { display: 'flex', justifyContent: 'center', paddingBottom: '12px' } },
            h('button', { type: 'button', className: 'fm-btn', onClick: () => handleCopy(t('empty.promptText')) },
              h(Icon, { name: 'copy', size: 13 }), t('empty.copyPrompt')),
          ),
        )
      }

      function handoffTab() {
        if (overview === null) return null
        if (tree.unreadable) return emptyCard('alert', t('state.error'), t('error.unreadable'))
        const handoff = overview.handoff ?? ''
        if (handoff.trim() === '') {
          return tree.entries > 0
            ? emptyCard('inbox', t('tab.handoff'), t('outline.hint'))
            : missingGuide()
        }
        return h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), (overview.file ?? 'PROJECT_MEMORY.md') + ' · ' + t('tab.handoff')),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => handleCopy(handoff) },
              h(Icon, { name: 'copy', size: 13 }), t('detail.copy')),
          ),
          h('pre', { className: 'fm-pre' }, handoff),
        )
      }

      function outlineTab() {
        const sections = tree.sections ?? []
        if (tree.unreadable) return emptyCard('alert', t('state.error'), t('error.unreadable'))
        if (sections.length === 0) return missingGuide()
        return h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('tab.tree')),
            h('span', { className: 'fm-badge' }, t('outline.count', { count: sections.length })),
          ),
          h('div', { className: 'fm-list fm-outline-list' },
            ...sections.map((section, index) => h('button', {
              key: `${section.title}-${index}`,
              type: 'button',
              className: `fm-item${detail?.title === section.title ? ' on' : ''}`,
              style: { '--fm-i': Math.min(index, 12) },
              onClick: () => openSection(section.title),
            },
            h('span', { className: 'fm-item-row' },
              h('span', { className: 'fm-item-main' },
                h('span', { className: 'fm-item-index' }, String(index + 1).padStart(2, '0')),
                h('span', { className: 'fm-item-title' }, section.title),
              ),
              h('span', { className: 'fm-item-side' },
                h('span', { className: 'fm-badge' }, t('detail.lines', { count: section.lines })),
                h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
              ),
            ),
            section.preview ? h('span', { className: 'fm-excerpt' }, section.preview) : null,
            )),
          ),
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
              h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => handleCopy(detail.content) },
                h(Icon, { name: 'copy', size: 13 }), t('detail.copy')),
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

      function healthCard() {
        if (overview === null) return null
        if (state === 'ready') {
          return h('div', { className: 'fm-health', 'data-tone': 'ready' },
            h('span', { className: 'fm-health-icon' }, h(Icon, { name: 'book', size: 14 })),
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
          h('span', { className: 'fm-health-icon' }, h(Icon, { name: 'alert', size: 14 })),
          h('div', { className: 'fm-health-body' },
            h('div', { className: 'fm-health-title' }, t('health.attention', { count: labels.length })),
            h('ul', { className: 'fm-health-list' }, ...labels.map((label, index) => h('li', { key: `${label}-${index}` }, label))),
            h('div', { className: 'fm-health-hint' }, t('health.attentionHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => handleCopy(t('health.promptText')),
            }, h(Icon, { name: 'copy', size: 12 }), t('health.copyPrompt')),
          ),
        )
      }

      const split = tab === 'tree'
      const tabIndex = TAB_IDS.indexOf(tab)
      const updatedTitle = tree.updatedAt > 0 ? new Date(tree.updatedAt).toLocaleString() : undefined
      const stateLabel = state === 'attention' && healthCodes.length > 0
        ? t('state.attentionCount', { count: healthCodes.length })
        : t(STATES[state] ?? 'state.missing')
      const fileState = overview === null ? 'missing' : state

      return h('div', { className: 'fm-root', 'data-dsh-meta-memory': '1', 'data-state': fileState },
        h('div', { className: 'fm-wrap' },
          h('div', { className: 'fm-hero' },
            h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
            h('div', { className: 'fm-grow' },
              h('h2', { className: 'fm-title' }, t('panel.title')),
              h('p', { className: 'fm-sub' }, t('panel.subtitle')),
              overview !== null
                ? h('div', { className: 'fm-status-chips' },
                  overview.workspace
                    ? h('button', {
                      type: 'button',
                      className: 'fm-pill fm-pill-path',
                      title: `${t('status.project')} · ${t('action.copy')} · ${overview.workspace}`,
                      onClick: () => handleCopy(overview.workspace),
                    }, h('span', null, overview.workspace))
                    : null,
                  h('span', { className: 'fm-pill fm-state-pill' },
                    h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                    stateLabel,
                  ),
                  pill('inject', status.inject, t('status.injectOn'), t('status.injectOff')),
                  pill('tools', status.tools, t('status.toolsOn'), t('status.toolsOff')),
                  status.maxInjectChars !== undefined
                    ? h('span', { className: 'fm-pill' }, t('status.budget', { count: status.maxInjectChars }))
                    : null,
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
                className: `fm-btn${busy ? ' fm-spinning' : ''}`,
                disabled: busy,
                'aria-busy': busy ? 'true' : 'false',
                'aria-label': t('action.refresh'),
                title: t('action.refresh'),
                onClick: () => load(true),
              }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })), h('span', { className: 'fm-btn-label' }, t('action.refresh'))),
            ),
            h('span', { className: 'fm-flow', 'aria-hidden': 'true' }),
          ),

          error !== ''
            ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
              h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
              h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(overviewRef.current !== null) }, t('action.retry')),
            )
            : null,

          h('div', { className: 'fm-stats' },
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
          ),

          healthCard(),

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
          }, h(Icon, { name: id === 'handoff' ? 'book' : 'layers', size: 13 }), t(`tab.${id}`))),
          ),

          firstLoad
            ? h('div', null,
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
            : h('div', { className: `fm-layout${split ? ' split' : ''}${split && (detail !== null || detailLoading !== null) ? ' has-detail' : ''}` },
              h('div', {
                key: tab,
                className: 'fm-main fm-anim',
                id: `fm-panel-${tab}`,
                role: 'tabpanel',
                'aria-labelledby': `fm-tab-${tab}`,
              },
              tab === 'handoff' ? handoffTab() : null,
              tab === 'tree' ? outlineTab() : null,
              ),
              split
                ? h('div', { className: 'fm-side' },
                  detailLoading !== null
                    ? skeletonCard(6)
                    : detailCard(),
                )
                : null,
            ),

          h('div', { className: 'fm-foot' }, t('hint.readonly')),
          toast !== null
            ? h('div', { className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' }, toast.text)
            : null,
        ),
      )
    }

    function projectName(path) {
      const parts = String(path ?? '').split(/[\\/]+/).filter((part) => part !== '')
      return parts.length > 0 ? parts[parts.length - 1] : String(path ?? '')
    }

    /** 左侧栏主面板：项目级总控台（不是某一个会话的单项目视图）。 */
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
      const seq = useRef(0)

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const load = useCallback(async (silent = false) => {
        const mine = ++seq.current
        const hasData = catalogRef.current !== null
        if (silent && hasData) setRefreshing(true)
        else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview?scope=hub`)
          if (mine !== seq.current) return
          setCatalog(data)
        } catch (failure) {
          if (mine === seq.current) setError(errorText(failure))
        } finally {
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [errorText])

      useEffect(() => { load() }, [load])

      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && catalogRef.current !== null && selected === '') load(true)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, selected])

      if (selected !== '') {
        return h(Panel, {
          ...(props ?? {}),
          workspace: selected,
          onBack: () => {
            setSelected('')
            load(true)
          },
        })
      }

      const projects = Array.isArray(catalog?.projects) ? catalog.projects : []
      const status = catalog?.status ?? {}
      const prefs = viewPrefs !== null && typeof viewPrefs === 'object'
        ? {
          query: typeof viewPrefs.query === 'string' ? viewPrefs.query : '',
          filter: typeof viewPrefs.filter === 'string' ? viewPrefs.filter : 'all',
          sort: typeof viewPrefs.sort === 'string' ? viewPrefs.sort : 'default',
        }
        : { query: '', filter: 'all', sort: 'default' }
      const updatePrefs = (patch) => setViewPrefs({ ...prefs, ...patch })
      const query = prefs.query.trim().toLowerCase()
      const filteredProjects = projects.filter((project) => {
        if (query !== '') {
          const path = String(project.workspace ?? '').toLowerCase()
          const name = projectName(project.workspace ?? '').toLowerCase()
          if (!path.includes(query) && !name.includes(query)) return false
        }
        const rowState = project.state ?? 'missing'
        if (prefs.filter === 'attention') return rowState === 'attention'
        if (prefs.filter === 'ready') return rowState === 'ready'
        if (prefs.filter === 'missing') return rowState === 'missing' || rowState === 'empty'
        if (prefs.filter === 'other') return !['attention', 'ready', 'missing', 'empty'].includes(rowState)
        return true
      })
      const stateRank = { attention: 0, error: 1, missing: 2, empty: 3, ready: 4 }
      const sortedProjects = [...filteredProjects].sort((a, b) => {
        if (prefs.sort === 'recent') return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        if (prefs.sort === 'name') {
          const an = projectName(a.workspace ?? '') || a.workspace || ''
          const bn = projectName(b.workspace ?? '') || b.workspace || ''
          return an.localeCompare(bn, 'zh-Hans-CN')
        }
        if (prefs.sort === 'attention') {
          const ar = stateRank[a.state ?? 'missing'] ?? 9
          const br = stateRank[b.state ?? 'missing'] ?? 9
          return ar - br || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        }
        return 0
      })
      const hasActiveFilter = query !== '' || prefs.filter !== 'all'
      const busy = loading || refreshing
      const firstLoad = loading && catalog === null
      const attentionCount = projects.filter((project) => project.state === 'attention').length
      const createdCount = projects.filter((project) => project.exists === true).length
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
                value: prefs.query,
                placeholder: t('hub.filterPlaceholder'),
                'aria-label': t('hub.filterPlaceholder'),
                onChange: (event) => updatePrefs({ query: String(event?.target?.value ?? '') }),
              }),
              prefs.query !== ''
                ? h('button', {
                  type: 'button',
                  className: 'fm-filter-clear',
                  title: t('hub.clearFilters'),
                  'aria-label': t('hub.clearFilters'),
                  onClick: () => updatePrefs({ query: '' }),
                }, h(Icon, { name: 'close', size: 12 }))
                : null,
            ),
            h('select', {
              className: 'fm-select fm-sel',
              'aria-label': t('hub.filterLabel'),
              title: t('hub.filterLabel'),
              value: prefs.filter,
              onChange: (event) => updatePrefs({ filter: String(event?.target?.value ?? 'all') }),
            }, ...stateOptions.map(([value, key]) => h('option', { key: value, value }, t(key)))),
            h('select', {
              className: 'fm-select fm-sel',
              'aria-label': t('hub.sortLabel'),
              title: t('hub.sortLabel'),
              value: prefs.sort,
              onChange: (event) => updatePrefs({ sort: String(event?.target?.value ?? 'default') }),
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
                onClick: () => updatePrefs({ query: '', filter: 'all' }),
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
                  h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
                ),
              ),
              h('span', { className: 'fm-excerpt fm-project-path', title: path }, path),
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

      return h('div', {
        className: 'fm-root fm-hub',
        'data-dsh-meta-memory': '1',
        'data-view': 'hub',
        'data-state': hubState,
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, t('hub.title')),
            h('p', { className: 'fm-sub' }, t('hub.subtitle')),
            catalog !== null
              ? h('div', { className: 'fm-status-chips' },
                h('span', { className: 'fm-pill' }, t('hub.projectCount', { count: projects.length })),
                pill('inject', status.inject, t('status.injectOn'), t('status.injectOff')),
                pill('tools', status.tools, t('status.toolsOn'), t('status.toolsOff')),
                status.maxInjectChars !== undefined
                  ? h('span', { className: 'fm-pill' }, t('status.budget', { count: status.maxInjectChars }))
                  : null,
              )
              : null,
          ),
          h('div', { className: 'fm-hero-actions' },
            h('button', {
              type: 'button',
              className: `fm-btn${busy ? ' fm-spinning' : ''}`,
              disabled: busy,
              'aria-busy': busy ? 'true' : 'false',
              'aria-label': t('action.refresh'),
              title: t('action.refresh'),
              onClick: () => load(true),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })), h('span', { className: 'fm-btn-label' }, t('action.refresh'))),
          ),
          h('span', { className: 'fm-flow', 'aria-hidden': 'true' }),
        ),

        error !== ''
          ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
            h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(catalogRef.current !== null) }, t('action.retry')),
          )
          : null,

        catalog !== null || firstLoad
          ? h('div', { className: 'fm-stats' },
            statCard({ index: 0, icon: 'layers', label: t('hub.projects'), value: projects.length }),
            statCard({ index: 1, icon: 'file', label: t('hub.statReady'), value: createdCount }),
            statCard({ index: 2, icon: 'alert', label: t('hub.statAttention'), value: attentionCount }),
            statCard({
              index: 3,
              icon: 'text',
              label: t('hub.statBudget'),
              value: status.maxInjectChars !== undefined ? `≤ ${status.maxInjectChars}` : '—',
              small: true,
            }),
          )
          : null,

        firstLoad
          ? h('div', null,
            h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
              h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
              h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
            )),
          )
          : catalog !== null
            ? h('div', { className: 'fm-main fm-anim' }, projectsCard())
            : null,

        h('div', { className: 'fm-foot' }, t('hint.readonly')),
      ))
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
      // 当前对话页头部工具区：一个轻量「元记忆」按钮，点开主面板（layout.selectPanel 是侧栏同款公开入口）。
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