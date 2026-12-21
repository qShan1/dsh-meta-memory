    // 这里只做捕获与转发，不修改宿主状态，也不直接操作输入框内部实现。
    const composerBridge = {
      actions: null,
      sessionId: '',
      draft: '',
      hasDraft: false,
    }

    function ComposerBridge(props) {
      const useInput = props?.useInput
      let draftValue
      if (typeof useInput === 'function') {
        try { draftValue = useInput((state) => state?.draft) } catch { draftValue = undefined }
      }
      const actions = props?.inputActions ?? null
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      if (actions !== null && typeof actions === 'object' && typeof actions.setDraft === 'function') {
        composerBridge.actions = actions
        composerBridge.sessionId = sessionId
        if (typeof draftValue === 'string') {
          composerBridge.draft = draftValue
          composerBridge.hasDraft = true
        }
      }
      useEffect(() => () => {
        if (composerBridge.actions === actions) {
          composerBridge.actions = null
          composerBridge.sessionId = ''
          composerBridge.draft = ''
          composerBridge.hasDraft = false
        }
      }, [actions])
      return null
    }

    function isNodeVisible(node) {
      if (node === null || node === undefined) return false
      try {
        if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) return false
        if (typeof node.getBoundingClientRect === 'function') {
          const rect = node.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) return false
        }
        if (node.ownerDocument?.defaultView && typeof node.ownerDocument.defaultView.getComputedStyle === 'function') {
          const style = node.ownerDocument.defaultView.getComputedStyle(node)
          if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
        }
      } catch { return false }
      return true
    }

    function findComposerInput(sessionId) {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return null
      try {
        if (typeof document.querySelector === 'function' && typeof sessionId === 'string' && sessionId !== '') {
          const escaped = sessionId.replace(/["\\]/g, '\\$&')
          const scoped = document.querySelector(`[data-conversation-session="${escaped}"] [data-composer-input]`)
          if (scoped !== null) return scoped
        }
        const all = Array.from(document.querySelectorAll('[data-composer-input]'))
        const visible = all.find(isNodeVisible)
        return visible ?? all[0] ?? null
      } catch { return null }
    }

    function focusComposerInput(sessionId) {
      const editor = findComposerInput(sessionId)
      if (editor === null) return false
      try { if (typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' }) } catch { /* 滚动失败只影响视口定位 */ }
      try { if (typeof editor.focus === 'function') editor.focus({ preventScroll: true }) } catch {
        try { if (typeof editor.focus === 'function') editor.focus() } catch { /* 聚焦失败时保留草稿 */ }
      }
      return true
    }

    function scheduleComposerFocus(sessionId) {
      const run = () => { focusComposerInput(sessionId) }
      run()
      try {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
        else if (typeof setTimeout === 'function') setTimeout(run, 0)
      } catch { /* 没有帧调度时只保留立即聚焦 */ }
    }

    /**
     * 把提示词写进当前对话输入框并聚焦；已有草稿时追加而不是覆盖。
     * 返回 'filled' | 'appended' | 'exists' | false。
     */
    function insertPromptToComposer(value) {
      const clean = String(value ?? '')
      if (clean === '') return false
      const bridge = composerBridge
      const actions = bridge.actions
      if (actions === null || typeof actions !== 'object' || typeof actions.setDraft !== 'function') return false
      // 输入框已卸载或隐藏时不再写入宿主编辑器，避免对已销毁的编辑器更新导致空白页。
      const editor = findComposerInput(bridge.sessionId)
      if (editor === null || !isNodeVisible(editor)) return false
      const current = bridge.hasDraft && typeof bridge.draft === 'string' ? bridge.draft : ''
      let next = clean
      let mode = 'filled'
      if (current.trim() !== '') {
        if (current.includes(clean.trim())) {
          mode = 'exists'
          next = current
        } else {
          mode = 'appended'
          next = `${current.replace(/\s+$/, '')}\n\n${clean}`
        }
      }
      if (mode !== 'exists') {
        try { actions.setDraft(next) } catch { return false }
        bridge.draft = next
        bridge.hasDraft = true
      }
      scheduleComposerFocus(bridge.sessionId)
      return mode
    }

    /**
     * 提示词投放：优先填入并聚焦 DeepSeek 输入框，同时复制到剪贴板；输入框不可用时回退为单纯复制。
     * 返回 'filled' | 'appended' | 'exists' | 'copied' | 'failed'。
     */
    async function deliverPrompt(value) {
      const clean = String(value ?? '')
      if (clean === '') return 'failed'
      const inserted = insertPromptToComposer(clean)
      let copied = false
      try { copied = await copyText(clean) } catch { copied = false }
      if (inserted !== false) return inserted
      return copied ? 'copied' : 'failed'
    }

    function promptResultKey(t, mode, fallbackKey) {
      if (mode === 'filled') return t('toast.promptFilled')
      if (mode === 'appended') return t('toast.promptAppended')
      if (mode === 'exists') return t('toast.promptAlready')
      if (mode === 'copied') return t(fallbackKey)
      return t('toast.copyFailed')
    }

    function Icon(props) {
      const size = props?.size ?? 16
      const name = props?.name ?? 'file'
      let body
      switch (name) {
        case 'clock':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 7.5V12l3 2' })]
          break
        case 'refresh':
          body = [h('path', { key: 'a', d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('path', { key: 'b', d: 'M20 4v5h-5' })]
          break
        case 'close':
          body = [h('path', { key: 'a', d: 'M6 6l12 12M18 6L6 18' })]
          break
        case 'copy':
          body = [h('rect', { key: 'a', x: 9, y: 9, width: 11, height: 11, rx: 2 }), h('path', { key: 'b', d: 'M5 15V5a2 2 0 0 1 2-2h10' })]
          break
        case 'edit':
          body = [h('path', { key: 'a', d: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z' }), h('path', { key: 'b', d: 'M13.5 6.5l4 4' })]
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
        case 'globe':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('ellipse', { key: 'b', cx: 12, cy: 12, rx: 3.8, ry: 8.5 }), h('path', { key: 'c', d: 'M3.8 12h16.4' })]
          break
        case 'heart':
          body = [h('path', { key: 'a', d: 'M12 20.2s-7.2-4.4-7.2-9.6a4.1 4.1 0 0 1 7.2-2.7 4.1 4.1 0 0 1 7.2 2.7c0 5.2-7.2 9.6-7.2 9.6z' })]
          break
        case 'bell':
          body = [h('path', { key: 'a', d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z' }), h('path', { key: 'b', d: 'M10 20.5a2.2 2.2 0 0 0 4 0' })]
          break
        case 'spark':
          body = [h('path', { key: 'a', d: 'M12 3.5l1.7 4.8L18.5 10l-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7z' }), h('path', { key: 'b', d: 'M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z' })]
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

    function tidyProjectLabel(t, projectPath) {
      const name = projectName(projectPath)
      return name === '' ? '' : t('tidy.projectLabel', { project: name })
    }

    function tidyPresetPrompt(t, presetId, projectPath) {
      const project = tidyProjectLabel(t, projectPath)
      const key = presetId === 'slim'
        ? 'tidy.promptSlim'
        : presetId === 'conflict'
          ? 'tidy.promptConflict'
          : presetId === 'handoff'
            ? 'tidy.promptHandoff'
            : 'tidy.genericPrompt'
      return t(key, { project })
    }

    function createPrompt(t, projectPath) {
      const project = projectName(projectPath) || t('panel.title')
      return t('menu.createPrompt', { project })
    }

    function tidyPrompt(t, projectPath, labels) {
      const list = Array.isArray(labels) ? labels.filter(Boolean) : []
      const project = tidyProjectLabel(t, projectPath)
      if (list.length === 0) return t('tidy.genericPrompt', { project })
      const issues = list.join('、')
      return t('health.promptText', { project: projectName(projectPath) || t('panel.title'), count: list.length, issues })
    }

