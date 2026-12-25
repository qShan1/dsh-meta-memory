    // 单项目面板的纯展示辅助函数：不持有状态，由 Panel 传入当前渲染数据。

    function panelStatCard(opts, firstLoad) {
      const value = firstLoad ? null : opts.value
      const interactive = !firstLoad && typeof opts.onClick === 'function'
      const tag = interactive ? 'button' : 'div'
      const attrs = {
        className: 'fm-stat',
        'data-tone': opts.tone || 'accent',
        style: { '--fm-i': opts.index },
        title: opts.title,
      }
      if (interactive) {
        attrs.type = 'button'
        attrs.onClick = opts.onClick
        attrs['data-interactive'] = 'true'
        attrs['aria-pressed'] = opts.active === true ? 'true' : 'false'
      }
      if (interactive || opts.active === true) attrs['data-active'] = opts.active === true ? 'true' : 'false'
      return h(tag, attrs,
        h('span', { className: 'fm-stat-icon' }, h(Icon, { name: opts.icon, size: 15 })),
        h('span', { className: 'fm-stat-body' },
          h('span', { className: 'fm-stat-top' }, h('span', null, opts.label)),
          firstLoad
            ? h('span', { className: 'fm-skel-lines', style: { marginTop: '6px' } }, h('span', { className: 'fm-skeleton', style: { width: '58%' } }))
            : h('span', { className: `n${opts.small ? ' small' : ''}` }, value),
          !firstLoad && opts.sub ? h('span', { className: 'fm-stat-sub' }, opts.sub) : null,
        ),
      )
    }

    function panelEmptyVisual(icon, botState) {
      const state = typeof botState === 'string' && botState !== ''
        ? botState
        : (icon === 'alert' ? 'error' : (icon === 'search' ? 'missing' : 'empty'))
      return [
        h('div', { key: 'empty-bot', className: 'fm-empty-bot', 'aria-hidden': 'true' },
          h(BotFace, { state, size: 54, variant: 'empty', follow: false }),
        ),
        h('div', { key: 'empty-icon', className: 'fm-empty-icon fm-empty-icon-fallback' },
          h(Icon, { name: icon, size: 18 }),
        ),
      ]
    }

    function panelEmptyState(icon, title, hint, botState) {
      return h('div', { className: 'fm-empty' },
        ...panelEmptyVisual(icon, botState),
        h('div', { className: 'fm-empty-title' }, title),
        hint ? h('div', { className: 'fm-empty-hint' }, hint) : null,
      )
    }

    function panelCopyButton(c, key, label, onClick, extraClass = '') {
      const { copiedKey, t } = c
      const done = copiedKey === key
      return h('button', {
        type: 'button',
        key,
        className: `fm-btn${extraClass ? ` ${extraClass}` : ''}${done ? ' done' : ''}`,
        onClick,
      }, h(Icon, { name: done ? 'check' : 'copy', size: done ? 13 : 13 }), done ? t('action.copied') : label)
    }

    function panelEmptyPromptText(overview, t) {
      const ps = overview?.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
      const scene = ps.scene === 'dev' || ps.scene === 'chat' || ps.scene === 'design' || ps.scene === 'custom' ? ps.scene : 'standard'
      if (scene === 'custom') {
        const guidance = typeof ps.customGuidance === 'string' ? ps.customGuidance.trim() : ''
        return guidance !== '' ? t('empty.promptTextCustom', { guidance }) : t('empty.promptText')
      }
      if (scene === 'dev') return t('empty.promptTextDev')
      if (scene === 'chat') return t('empty.promptTextChat')
      if (scene === 'design') return t('empty.promptTextDesign')
      return t('empty.promptText')
    }

    function panelSkeletonCard(lines) {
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
