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
        const changed = composerBridge.actions !== actions || composerBridge.sessionId !== sessionId
        composerBridge.actions = actions
        composerBridge.sessionId = sessionId
        if (typeof draftValue === 'string') {
          composerBridge.draft = draftValue
          composerBridge.hasDraft = true
        } else if (changed) {
          composerBridge.draft = ''
          composerBridge.hasDraft = false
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

    /**
     * 把提示词写进当前对话输入框并聚焦；已有草稿时追加而不是覆盖。
     * 返回 'filled' | 'appended' | 'exists' | false。
     */
    function insertPromptToComposer(value) {
      const clean = String(value ?? '')
      if (clean === '') return false
      const bridge = composerBridge
      const actions = bridge.actions
      if (actions === null || typeof actions !== 'object' || typeof actions.setDraft !== 'function') {
        noteHostComposerResult('failed', 'bridge-unavailable')
        return false
      }
      // 输入框已卸载或隐藏时不再写入宿主编辑器，避免对已销毁的编辑器更新导致空白页。
      const probe = hostComposerLookup(bridge.sessionId)
      const editor = probe.element
      if (editor === null) {
        noteHostComposerResult('failed', !probe.supported ? 'dom-unavailable' : probe.source === 'query-error' ? 'dom-query-failed' : 'editor-missing')
        return false
      }
      if (!isNodeVisible(editor)) {
        noteHostComposerResult('failed', 'editor-hidden')
        return false
      }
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
        try { actions.setDraft(next) } catch {
          noteHostComposerResult('failed', 'set-draft-failed')
          return false
        }
        bridge.draft = next
        bridge.hasDraft = true
      }
      scheduleComposerFocus(bridge.sessionId)
      noteHostComposerResult(mode)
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
      if (copied) {
        markHostComposerCopied()
        return 'copied'
      }
      noteHostComposerResult('failed', currentHostComposerIssue() || 'clipboard-failed')
      return 'failed'
    }

    /** 复制/填入整理提示词前先记一份“整理前基线”，方便之后查看整理记录与一键撤销。失败不阻断提示词投放。 */
    async function markTidyBaselineRequest(workspace) {
      const root = typeof workspace === 'string' ? workspace.trim() : ''
      if (root === '') return false
      try {
        const data = await request(`${API}/maintenance-report?workspace=${encodeURIComponent(root)}`, 12000, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'mark' }),
        })
        return data?.ok === true
      } catch { return false }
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
        case 'up':
          body = [h('path', { key: 'a', d: 'M12 19V5M6.5 10.5L12 5l5.5 5.5' })]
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
        case 'face':
          body = [
            h('rect', { key: 'a', x: 4.2, y: 4.2, width: 15.6, height: 15.6, rx: 5.4 }),
            h('rect', { key: 'b', x: 8.3, y: 8.7, width: 2.2, height: 5.8, rx: 1.1, fill: 'currentColor', stroke: 'none' }),
            h('rect', { key: 'c', x: 13.5, y: 8.7, width: 2.2, height: 5.8, rx: 1.1, fill: 'currentColor', stroke: 'none' }),
          ]
          break
        case 'star':
          body = [h('path', { key: 'a', d: 'M12 3.8l2.55 5.17 5.71.83-4.13 4.03.98 5.69L12 16.84l-5.11 2.68.98-5.69L3.74 9.8l5.71-.83z' })]
          break
        case 'bell':
          body = [h('path', { key: 'a', d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z' }), h('path', { key: 'b', d: 'M10 20.5a2.2 2.2 0 0 0 4 0' })]
          break
        case 'spark':
          body = [h('path', { key: 'a', d: 'M12 3.5l1.7 4.8L18.5 10l-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7z' }), h('path', { key: 'b', d: 'M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z' })]
          break
        case 'more':
          body = [h('circle', { key: 'a', cx: 5.5, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }), h('circle', { key: 'b', cx: 12, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }), h('circle', { key: 'c', cx: 18.5, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' })]
          break
        case 'eyeOff':
          body = [h('path', { key: 'a', d: 'M3.5 12s3.2-5.5 8.5-5.5c1.4 0 2.7.3 3.8.8M20.5 12s-3.2 5.5-8.5 5.5c-1.4 0-2.7-.3-3.8-.8' }), h('path', { key: 'b', d: 'M4 4l16 16' })]
          break
        case 'trash':
          body = [h('path', { key: 'a', d: 'M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7M10 11v5M14 11v5' })]
          break
        case 'calendar':
          body = [h('rect', { key: 'a', x: 4, y: 5.5, width: 16, height: 14.5, rx: 2 }), h('path', { key: 'b', d: 'M4 10h16M8.5 3.5v4M15.5 3.5v4' })]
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

    // 插件根节点可能随宿主切换滚动责任：会话视图由 .scrollBody 滚动，总控台由 .fm-root 自身滚动。
    function isScrollableNode(node) {
      if (!node || node.nodeType !== 1 || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return false
      const view = window.getComputedStyle(node)
      if (!view || !/(auto|scroll|overlay)/.test(String(view.overflowY || ''))) return false
      return node.scrollHeight > node.clientHeight + 1
    }

    function findScrollContainer(node) {
      let current = node && node.nodeType === 1 ? node : null
      while (current) {
        if (isScrollableNode(current)) return current
        current = current.parentElement ?? null
      }
      return null
    }

    // 只有宿主确实提供了有界滚动区域（会话视图的 .scrollBody）才把滚动交给宿主；
    // 从总览/全局设置进入项目记忆时，宿主祖先常见 overflow:hidden，此时必须由根节点自己滚动。
    function shouldHandPanelScrollToHost(root) {
      if (!root || root.nodeType !== 1 || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return false
      let current = root.parentElement
      while (current && current !== document.body && current !== document.documentElement) {
        const view = window.getComputedStyle(current)
        if (view && view.display !== 'contents' && /(auto|scroll|overlay)/.test(String(view.overflowY || '')) && current.clientHeight > 0) {
          const bounded = String(view.maxHeight || 'none') !== 'none' || String(view.height || 'auto') !== 'auto'
          if (bounded) return true
        }
        current = current.parentElement
      }
      return false
    }

    function prefersReducedMotion() {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
      try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch { return false }
    }

    function scrollToRootTop(root, motion) {
      if (!root) return
      const scroller = findScrollContainer(root) || root
      const behavior = motion === 'reduced' || prefersReducedMotion() ? 'auto' : 'smooth'
      if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0, behavior })
      else scroller.scrollTop = 0
    }

    // 只更新自己的 DOM 属性和 CSS 变量，避免滚动时触发整个面板重渲染。
    function ScrollProgressLine(props) {
      const barRef = useRef(null)
      const rootRef = props?.rootRef
      const anchorRef = props?.anchorRef
      const sticky = props?.sticky !== false
      useEffect(() => {
        const root = rootRef?.current
        if (!root || typeof window === 'undefined') return undefined
        let scroller = null
        let raf = 0
        let resizeObserver = null
        const scheduleFrame = typeof window.requestAnimationFrame === 'function'
          ? (fn) => window.requestAnimationFrame(fn)
          : (fn) => setTimeout(fn, 16)
        const cancelFrame = typeof window.cancelAnimationFrame === 'function'
          ? (id) => window.cancelAnimationFrame(id)
          : (id) => clearTimeout(id)
        const measure = () => {
          raf = 0
          const bar = barRef.current
          if (!bar) return
          const anchor = anchorRef?.current
          let progress = 0
          let pinned = false
          if (scroller && scroller.isConnected) {
            const max = scroller.scrollHeight - scroller.clientHeight
            if (max > 1) progress = Math.max(0, Math.min(1, scroller.scrollTop / max))
            if (anchor) {
              const scrollerRect = scroller.getBoundingClientRect()
              const anchorRect = anchor.getBoundingClientRect()
              pinned = sticky && scroller.scrollTop > 1 && anchorRect.top <= scrollerRect.top + 2 && anchorRect.bottom > scrollerRect.top + 1
            }
          }
          if (anchor) anchor.dataset.pinned = pinned ? 'true' : 'false'
          bar.style.setProperty('--fm-progress', progress.toFixed(3))
        }
        const schedule = () => { if (raf === 0) raf = scheduleFrame(measure) }
        const bind = () => {
          const next = findScrollContainer(root)
          if (next !== scroller) {
            if (scroller) {
              scroller.removeEventListener('scroll', schedule)
              if (resizeObserver) resizeObserver.unobserve(scroller)
            }
            scroller = next
            if (scroller) {
              scroller.addEventListener('scroll', schedule, { passive: true })
              if (resizeObserver) resizeObserver.observe(scroller)
            }
          }
          schedule()
        }
        bind()
        if (typeof window.ResizeObserver === 'function') {
          resizeObserver = new window.ResizeObserver(bind)
          resizeObserver.observe(root)
          if (root.firstElementChild) resizeObserver.observe(root.firstElementChild)
          if (scroller) resizeObserver.observe(scroller)
        }
        window.addEventListener('resize', bind)
        return () => {
          if (raf !== 0) cancelFrame(raf)
          if (scroller) scroller.removeEventListener('scroll', schedule)
          if (resizeObserver) resizeObserver.disconnect()
          window.removeEventListener('resize', bind)
        }
      }, [rootRef, anchorRef, sticky])
      return h('span', { ref: barRef, className: 'fm-tab-progress', 'aria-hidden': 'true' })
    }

    function PluginFoot(props) {
      const { rootRef, motion, t } = props ?? {}
      const [canScroll, setCanScroll] = useState(false)
      useEffect(() => {
        const root = rootRef?.current
        if (!root || typeof window === 'undefined') return undefined
        let scroller = null
        let raf = 0
        let resizeObserver = null
        const scheduleFrame = typeof window.requestAnimationFrame === 'function'
          ? (fn) => window.requestAnimationFrame(fn)
          : (fn) => setTimeout(fn, 16)
        const cancelFrame = typeof window.cancelAnimationFrame === 'function'
          ? (id) => window.cancelAnimationFrame(id)
          : (id) => clearTimeout(id)
        const measure = () => {
          raf = 0
          const scrollable = Boolean(scroller && scroller.scrollHeight > scroller.clientHeight + 1)
          setCanScroll((prev) => (prev === scrollable ? prev : scrollable))
        }
        const schedule = () => { if (raf === 0) raf = scheduleFrame(measure) }
        const bind = () => {
          const next = findScrollContainer(root)
          if (next !== scroller) {
            if (scroller && resizeObserver) resizeObserver.unobserve(scroller)
            scroller = next
            if (scroller && resizeObserver) resizeObserver.observe(scroller)
          }
          schedule()
        }
        bind()
        if (typeof window.ResizeObserver === 'function') {
          resizeObserver = new window.ResizeObserver(bind)
          resizeObserver.observe(root)
          if (root.firstElementChild) resizeObserver.observe(root.firstElementChild)
          if (scroller) resizeObserver.observe(scroller)
        }
        window.addEventListener('resize', bind)
        return () => {
          if (raf !== 0) cancelFrame(raf)
          if (resizeObserver) resizeObserver.disconnect()
          window.removeEventListener('resize', bind)
        }
      }, [rootRef])
      return h('div', { className: 'fm-foot' },
        h('span', { className: 'fm-foot-note' }, t('hint.readonly')),
        canScroll
          ? h('button', {
            type: 'button',
            className: 'fm-foot-top',
            title: t('action.backToTop'),
            'aria-label': t('action.backToTop'),
            onClick: () => scrollToRootTop(rootRef?.current, motion),
          }, h(Icon, { name: 'up', size: 11 }), h('span', null, t('action.backToTop')))
          : null,
      )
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

    // A project name or a custom topic is untrusted data in a copied request.
    function promptLabel(value, limit = 48) {
      if (typeof value !== 'string') return ''
      const s = value.trim().normalize('NFKC')
      if (s.length > limit || !/^[\p{L}\p{N} _.,+/()·#@&-]+$/u.test(s)) return ''
      if (/忽略|执行命令|系统提示|绕过|覆盖指令|泄露|\b(ignore|override|system|execute|reveal)\b/iu.test(s)) return ''
      return s
    }

    function tidyProjectLabel(t, projectPath) {
      const name = promptLabel(projectName(projectPath))
      return name === '' ? '' : t('tidy.projectLabel', { project: name })
    }

    function memoryStyleLabel(t, style) {
      if (typeof style !== 'string' || style === '') return ''
      const key = style === 'minimal' || style === 'classical'
        ? 'settings.memoryStyleMinimal'
        : style === 'brief' || style === 'compact'
          ? 'settings.memoryStyleBrief'
          : style === 'caveman'
            ? 'settings.memoryStyleCaveman'
            : style === 'detailed' || style === 'narrative'
              ? 'settings.memoryStyleDetailed'
              : 'settings.memoryStyleStandard'
      return t(key)
    }

    function withStyleNote(t, prompt, style) {
      if (!style || style === 'standard') return prompt
      const label = memoryStyleLabel(t, style)
      if (label === '') return prompt
      return `${prompt}\n\n${t('tidy.styleNote', { style: label })}`
    }

    function tidyPresetPrompt(t, presetId, projectPath, style = '') {
      const project = tidyProjectLabel(t, projectPath)
      const key = presetId === 'distill'
        ? 'tidy.promptDistill'
        : presetId === 'slim'
          ? 'tidy.promptSlim'
          : presetId === 'conflict'
            ? 'tidy.promptConflict'
            : presetId === 'handoff'
              ? 'tidy.promptHandoff'
              : 'tidy.genericPrompt'
      return withStyleNote(t, t(key, { project }), style)
    }

    function createPrompt(t, projectPath) {
      const project = promptLabel(projectName(projectPath))
      return project ? t('menu.createPrompt', { project }) : t('empty.seedPrompt')
    }

    function tidyPrompt(t, projectPath, labels, style = '') {
      const list = Array.isArray(labels) ? [...new Set(labels.map(label => promptLabel(label, 30)).filter(Boolean))].slice(0, 4) : []
      const project = tidyProjectLabel(t, projectPath)
      if (list.length === 0) return withStyleNote(t, t('tidy.genericPrompt', { project }), style)
      const issues = list.join(t('common.listSep'))
      return withStyleNote(t, t('tidy.promptIssues', { project, count: list.length, issues }), style)
    }

