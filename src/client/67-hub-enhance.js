    // 总控台增强层：把高频动作集中到一个轻量的命令栏，保持首屏信息密度与可操作性。
    function hubCommandBar(c) {
      const { t, catalog, projects, prefsView, attentionCount, readyCount, missingCount, hubView, setHubView, updateViewPrefs, load, busy } = c
      if (hubView !== 'projects' || catalog === null) return null
      const total = Array.isArray(projects) ? projects.length : 0
      const summary = total === 0
        ? t('hub.commandEmpty')
        : attentionCount > 0
          ? t('hub.commandAttention', { count: attentionCount })
          : missingCount > 0
            ? t('hub.commandMissing', { count: missingCount })
            : t('hub.commandReady', { count: readyCount })
      const focusSearch = () => {
        const input = typeof document !== 'undefined' ? document.getElementById('fm-hub-search') : null
        if (input && typeof input.focus === 'function') { input.focus(); input.select?.() }
      }
      return h('div', { className: 'fm-command-bar fm-anim', role: 'toolbar', 'aria-label': t('hub.commandTitle') },
        h('div', { className: 'fm-command-summary' },
          h('span', { className: 'fm-command-pulse', 'aria-hidden': 'true' }),
          h('div', { className: 'fm-command-copy' },
            h('strong', null, t('hub.commandTitle')),
            h('span', null, summary),
          ),
        ),
        h('div', { className: 'fm-command-metrics', 'aria-label': t('hub.commandMetrics') },
          h('span', { className: 'fm-command-metric is-ready', 'aria-label': `${t('hub.statReady')}: ${readyCount}` }, h(Icon, { name: 'check', size: 12 }), readyCount),
          h('span', { className: `fm-command-metric${attentionCount > 0 ? ' is-attention' : ''}`, 'aria-label': `${t('hub.statAttention')}: ${attentionCount}` }, h(Icon, { name: 'alert', size: 12 }), attentionCount),
          h('span', { className: `fm-command-metric${missingCount > 0 ? ' is-muted' : ''}`, 'aria-label': `${t('hub.statMissing')}: ${missingCount}` }, h(Icon, { name: 'inbox', size: 12 }), missingCount),
        ),
        h('div', { className: 'fm-command-actions' },
          h('button', { type: 'button', className: 'fm-btn ghost fm-command-btn', onClick: focusSearch, title: t('hub.commandSearch'), 'aria-label': t('hub.commandSearch'), 'aria-controls': 'fm-hub-search', 'aria-keyshortcuts': 'Control+K Meta+K' }, h(Icon, { name: 'search', size: 13 }), h('span', null, t('hub.commandSearch'))),
          attentionCount > 0
            ? h('button', { type: 'button', className: 'fm-btn on fm-command-btn', onClick: () => updateViewPrefs({ query: '', filter: 'attention' }), title: t('hub.statAttention'), 'aria-label': t('hub.statAttention'), 'aria-pressed': prefsView?.filter === 'attention' ? 'true' : 'false' }, h(Icon, { name: 'alert', size: 13 }), h('span', null, t('hub.statAttention')))
            : null,
          h('button', { type: 'button', className: 'fm-btn ghost fm-command-btn', disabled: busy, onClick: () => load(true, true), title: t('action.refresh'), 'aria-label': t('action.refresh') }, h(Icon, { name: 'refresh', size: 13 }), h('span', null, t('action.refresh'))),
          h('button', { type: 'button', className: 'fm-btn ghost fm-command-btn', onClick: () => setHubView('settings'), title: t('action.settings'), 'aria-label': t('action.settings') }, h(Icon, { name: 'settings', size: 13 }), h('span', null, t('action.settings'))),
        ),
      )
    }
