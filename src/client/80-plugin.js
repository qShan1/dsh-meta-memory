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
      // 仅用于捕获当前会话的 inputActions/useInput，不渲染可见 DOM。
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'meta-memory-composer-bridge',
        order: 90,
        locale: NS,
      }, ComposerBridge))
    }

    module.exports.name = 'dsh-meta-memory'
    module.exports.inject = inject
    module.exports.apply = apply
    return module.exports
  },
})