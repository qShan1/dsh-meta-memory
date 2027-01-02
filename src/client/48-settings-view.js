    /** 真·双栏自适应瀑布流：逐张按当前两栏高度把下一张放进较短的一栏，并按容器宽度重排。 */
    function BalancedSettingsMasonry({ cards, measureKey }) {
      const rootRef = useRef(null)
      const [sides, setSides] = useState(null)
      const items = Array.isArray(cards) ? cards.filter(Boolean) : []
      const itemsRef = useRef(items)
      itemsRef.current = items
      const sidesRef = useRef(sides)
      sidesRef.current = sides
      const computeRef = useRef(() => {})

      computeRef.current = () => {
        const root = rootRef.current
        if (!root || typeof root.getBoundingClientRect !== 'function') return
        const count = itemsRef.current.length
        let nodes = []
        if (sidesRef.current === null) {
          nodes = Array.from(root.children ?? []).filter((node) => node && node.classList && node.classList.contains('fm-masonry-item'))
        } else {
          const mapped = []
          for (const node of root.querySelectorAll('.fm-masonry-item')) {
            const index = Number(node.getAttribute('data-index'))
            if (Number.isInteger(index) && index >= 0 && index < count) mapped.push([index, node])
          }
          mapped.sort((a, b) => a[0] - b[0])
          nodes = mapped.map((pair) => pair[1])
        }
        if (count === 0 || nodes.length !== count) return
        const rect = root.getBoundingClientRect()
        const probeWidth = Number(rect.width) || 0
        const narrow = probeWidth > 0 && probeWidth < 640
        const heights = nodes.map((node) => {
          const box = typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null
          return box && Number.isFinite(box.height) ? box.height : 0
        })
        let left = []
        let right = []
        if (narrow || count < 2) {
          left = nodes.map((_, index) => index)
        } else {
          let leftHeight = 0
          let rightHeight = 0
          heights.forEach((height, index) => {
            if (leftHeight <= rightHeight) {
              left.push(index)
              leftHeight += height + 12
            } else {
              right.push(index)
              rightHeight += height + 12
            }
          })
        }
        const prev = sidesRef.current
        const same = prev !== null
          && prev.left.length === left.length
          && prev.right.length === right.length
          && prev.left.every((value, index) => value === left[index])
          && prev.right.every((value, index) => value === right[index])
        if (same) return
        sidesRef.current = { left, right }
        setSides({ left, right })
      }

      // 切换工作区或卡片数量变化时回到 probe 重新测量，避免沿用旧分栏。
      useEffect(() => {
        sidesRef.current = null
        setSides(null)
      }, [measureKey, items.length])

      // probe 渲染完成后测量一次；真正双栏渲染后由 ResizeObserver 接管。
      useEffect(() => {
        if (sides !== null) return undefined
        const run = () => computeRef.current()
        const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 0)
        return () => {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
          else clearTimeout(raf)
        }
      }, [sides, measureKey, items.length])

      useEffect(() => {
        if (sides === null) return undefined
        const root = rootRef.current
        if (!root) return undefined
        let lastWidth = 0
        try { lastWidth = root.getBoundingClientRect().width || 0 } catch (_) { lastWidth = 0 }
        let timer = null
        // 只在容器宽度变化（真正需要分栏/单栏切换）时重排；展开折叠、切换效率模式导致的高度变化不换栏，避免卡片跳动。
        const schedule = (delay = 120) => {
          if (timer !== null) clearTimeout(timer)
          timer = setTimeout(() => {
            timer = null
            const width = root.getBoundingClientRect().width || 0
            if (width > 0 && Math.abs(width - lastWidth) <= 2) return
            lastWidth = width
            computeRef.current()
          }, delay)
        }
        let observer = null
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(() => schedule())
          observer.observe(root)
        }
        const onResize = () => schedule(100)
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('resize', onResize)
        return () => {
          if (timer !== null) clearTimeout(timer)
          if (observer) observer.disconnect()
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('resize', onResize)
        }
      }, [sides, measureKey, items.length])

      if (sides === null) {
        return h('div', { className: 'fm-settings-masonry', 'data-probe': 'true', 'aria-hidden': 'true', ref: rootRef },
          ...items.map((card, index) => h('div', { key: `probe-${index}`, className: 'fm-masonry-item', 'data-index': index }, card)),
        )
      }
      const renderColumn = (key, indexes) => indexes.length === 0
        ? null
        : h('div', { key, className: 'fm-settings-masonry-col' },
          ...indexes.map((index) => h('div', {
            key: `item-${index}`,
            className: 'fm-masonry-item',
            'data-index': index,
          }, items[index])),
        )
      return h('div', { className: 'fm-settings-masonry', 'data-balanced': 'true', ref: rootRef },
        renderColumn('left', sides.left),
        renderColumn('right', sides.right),
      )
    }

    /** 顶部跳转条：内容超出时可横向滚动（鼠标滚轮纵向也能滚），并自动把当前分区滚到可见位置。 */
    function SettingsNavBar({ label, active, items }) {
      const links = Array.isArray(items) ? items : []
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (!el || typeof el.addEventListener !== 'function') return undefined
        const onWheel = (event) => {
          if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
          const before = el.scrollLeft
          el.scrollLeft += event.deltaY
          if (el.scrollLeft !== before) event.preventDefault()
        }
        el.addEventListener('wheel', onWheel, { passive: false })
        return () => el.removeEventListener('wheel', onWheel)
      }, [])
      useEffect(() => {
        const el = ref.current
        if (!el || !active || typeof el.querySelector !== 'function') return
        const link = el.querySelector(`[data-target="${active}"]`)
        if (!link) return
        if (typeof link.getBoundingClientRect === 'function' && typeof el.getBoundingClientRect === 'function') {
          const linkRect = link.getBoundingClientRect()
          const navRect = el.getBoundingClientRect()
          if (linkRect.width > 0 && navRect.width > 0) {
            const delta = (linkRect.left + linkRect.width / 2) - (navRect.left + navRect.width / 2)
            if (Math.abs(delta) > 4) el.scrollLeft += delta
            return
          }
        }
        if (typeof link.offsetLeft !== 'number') return
        const target = link.offsetLeft - (el.clientWidth - link.offsetWidth) / 2
        const max = Math.max(0, el.scrollWidth - el.clientWidth)
        const next = Math.max(0, Math.min(max, target))
        if (Math.abs(el.scrollLeft - next) > 4) el.scrollLeft = next
      }, [active])
      return h('nav', { className: 'fm-set-nav', 'aria-label': label, ref, 'data-scrollable': 'true' }, ...links)
    }

    /** 卡片折叠按钮：只显示旋转小角标，文案放在 aria-label/title。 */
    function foldToggleButton(t, id, open, onToggle, extraClass = '') {
      const label = t(open ? 'settings.botCollapse' : 'settings.botExpand')
      return h('button', {
        type: 'button',
        className: `fm-btn ghost fm-fold-toggle${extraClass ? ` ${extraClass}` : ''}`,
        'aria-expanded': open ? 'true' : 'false',
        'aria-controls': id,
        'aria-label': label,
        title: label,
        onClick: (event) => { event?.stopPropagation?.(); onToggle() },
      }, h(Icon, { name: 'chevron', size: 13 }))
    }

    /** 设置页成对双栏：只用于高度相近的短卡片；单张时自动占满整行。 */
    function SettingsPair({ cards, className = '' }) {
      const items = (Array.isArray(cards) ? cards : []).filter(Boolean)
      if (items.length === 0) return null
      return h('div', { className: `fm-set-pair${items.length === 1 ? ' is-single' : ''}${className ? ` ${className}` : ''}` },
        ...items.map((card, index) => h('div', { key: `pair-${index}`, className: 'fm-set-pair-col' }, card)),
      )
    }

    /** 设置页：全局与项目各自以单页分区展示，仅小元定制内部使用标签栏。 */
    /** 折叠状态本地持久化：同一界面重进时保留上次展开/收起选择。 */
    function useStoredOpen(key, initial = false) {
      const storageKey = `dsh-meta-memory:fm.fold.v2.${key}`
      const [open, setOpen] = useState(() => {
        try {
          if (typeof window === 'undefined' || !window.localStorage) return initial
          const raw = window.localStorage.getItem(storageKey)
          return raw === '1' ? true : raw === '0' ? false : initial
        } catch (_) { return initial }
      })
      useEffect(() => {
        try {
          if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(storageKey, open ? '1' : '0')
        } catch (_) {}
      }, [storageKey, open])
      return [open, setOpen]
    }

    /** 小元定制的可复用折叠分组：标题 + 当前值摘要 + 展开/收起按钮。 */
    function BotFoldGroup({ id, titleKey, hintKey, summary, defaultOpen = false, scope = '', t, helpTip, Icon, children }) {
      const [open, setOpen] = useStoredOpen(`bot:${scope ? `${scope}:` : ''}${id}`, defaultOpen)
      const bodyRef = useRef(null)
      const quickEdit = () => {
        setOpen(true)
        setTimeout(() => {
          const body = bodyRef.current
          if (!body || typeof body.querySelector !== 'function') return
          const target = body.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')
          if (target && typeof target.focus === 'function') target.focus()
        }, 30)
      }
      return h('div', { className: 'fm-bot-group fm-bot-fold-group', 'data-collapsed': open ? 'false' : 'true' },
        h('div', {
          className: 'fm-bot-group-head fm-fold-head',
          onClick: (event) => {
            const target = event?.target
            if (target && typeof target.closest === 'function' && target.closest('button,a,input,select,textarea,label,[role="switch"],[role="radio"],[role="checkbox"]')) return
            setOpen(value => !value)
          },
        },
          h('span', { className: 'fm-bot-group-title' },
            t(titleKey),
            summary ? h('button', {
              type: 'button',
              className: 'fm-bot-fold-summary',
              title: t('settings.botFoldQuickEdit'),
              'aria-label': `${t(titleKey)} · ${summary} · ${t('settings.botFoldQuickEdit')}`,
              onClick: (event) => { event.stopPropagation(); quickEdit() },
            }, summary) : null,
            hintKey ? helpTip(t(hintKey)) : null,
          ),
          foldToggleButton(t, id, open, () => setOpen(value => !value), 'fm-bot-fold-toggle'),
        ),
        h('div', { className: 'fm-fold-collapse fm-bot-fold-body', id, 'data-open': open ? 'true' : 'false' },
          h('div', { className: 'fm-fold-collapse-inner fm-bot-group-body', ref: bodyRef }, children),
        ),
      )
    }

    /** 卡片折叠体：用 grid 行高过渡，关闭时同时设为不可见，避免Tab焦点跑进折叠区。 */
    function FoldBody({ id, open, className = '', innerClass = '', children }) {
      return h('div', { className: `fm-fold-collapse ${className}`, id, 'data-open': open ? 'true' : 'false' },
        h('div', { className: `fm-fold-collapse-inner ${innerClass}` }, children),
      )
    }

    function SettingsView(props) {
      const t = props.t
      const globalMode = props.globalMode === true
      const prefs = normalizePrefs(props.prefs)
      const update = typeof props.updatePrefs === 'function' ? props.updatePrefs : () => {}
      const globalStatusDisplay = normalizeStatusDisplay(
        typeof props.globalStatusDisplay === 'string'
          ? props.globalStatusDisplay
          : readGlobalUiPrefs().statusDisplay,
      )
      const changeGlobalStatusDisplay = typeof props.onChangeGlobalStatusDisplay === 'function'
        ? props.onChangeGlobalStatusDisplay
        : () => {}
      const saveSettings = typeof props.onSaveSettings === 'function' ? props.onSaveSettings : () => {}
      const saveProjectSettings = typeof props.onSaveProjectSettings === 'function' ? props.onSaveProjectSettings : () => {}
      const initializeProject = typeof props.onInitialize === 'function' ? props.onInitialize : () => {}
      const deleteProjectMemory = typeof props.onDeleteMemory === 'function' ? props.onDeleteMemory : () => {}
      const busy = props.settingsBusy === true
      const projectBusy = props.projectSettingsBusy === true
      const initializeBusy = props.initializeBusy === true
      const status = props.status ?? {}
      const habits = props.habits ?? {}
      const projectSettings = props.projectSettings && typeof props.projectSettings === 'object'
        ? props.projectSettings
        : { enabled: true, scene: 'standard', customGuidance: '', memoryLanguage: 'auto', memoryStyle: 'standard', extraGuidance: '', captureMode: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, decayEnabled: true, tidyReminderDays: 10, postWriteCheck: false, exists: false }
      const savedCustom = typeof projectSettings.customGuidance === 'string' ? projectSettings.customGuidance : ''
      const [customDraftState, setCustomDraft] = useState(savedCustom)
      useEffect(() => { setCustomDraft(savedCustom) }, [savedCustom, props.workspace])
      const customDraft = typeof customDraftState === 'string' ? customDraftState : savedCustom
      const savedExtra = typeof projectSettings.extraGuidance === 'string' ? projectSettings.extraGuidance : ''
      const [extraDraftState, setExtraDraft] = useState(savedExtra)
      useEffect(() => { setExtraDraft(savedExtra) }, [savedExtra, props.workspace])
      const extraDraft = typeof extraDraftState === 'string' ? extraDraftState : savedExtra
      const [tidyCopied, setTidyCopied] = useState('')
      useEffect(() => {
        if (!tidyCopied) return undefined
        const timer = setTimeout(() => setTidyCopied(''), 1800)
        return () => clearTimeout(timer)
      }, [tidyCopied])
      const [themePresetNote, setThemePresetNote] = useState('')
      const [globalRulesState, setGlobalRules] = useState(null)
      useEffect(() => {
        if (props.globalMode !== true) return undefined
        let alive = true
        Promise.resolve().then(() => request(`${API}/overview`, 8000)).then((data) => {
          if (alive) setGlobalRules(data && typeof data.rules === 'object' && data.rules !== null ? data.rules : {})
        }).catch(() => { if (alive) setGlobalRules({}) })
        return () => { alive = false }
      }, [props.globalMode])
      useEffect(() => {
        if (!themePresetNote) return undefined
        const timer = setTimeout(() => setThemePresetNote(''), 2600)
        return () => clearTimeout(timer)
      }, [themePresetNote])
      const flashTimerRef = useRef(null)
      const flashTargetRef = useRef(null)
      const suppressSpyUntilRef = useRef(0)
      const themeImportInputRef = useRef(null)
      const settingsRef = useRef(null)
      const stageTimerRef = useRef(null)
      const [stageState, setStageState] = useState('idle')
      const [botStudioOpen, setBotStudioOpen] = useState(true)
      const [globalAppearanceOpen, setGlobalAppearanceOpen] = useStoredOpen('global:appearance', true)
      const [languageOpen, setLanguageOpen] = useStoredOpen('card:language', true)
      const [pluginOpen, setPluginOpen] = useStoredOpen('card:plugin', true)
      const [configOpen, setConfigOpen] = useStoredOpen('card:config', true)
      const [retrievalOpen, setRetrievalOpen] = useStoredOpen('card:retrieval', true)
      const [globalHabitsOpen, setGlobalHabitsOpen] = useStoredOpen('card:globalHabits', true)
      const trustBusy = props.trustBusy === true
      const workspaceTrusted = props.workspaceTrusted !== false
      const changeWorkspaceTrust = typeof props.onSetWorkspaceTrust === 'function' ? props.onSetWorkspaceTrust : () => {}
      const foldScope = typeof props.workspace === 'string' && props.workspace.trim() !== '' ? props.workspace.trim() : (globalMode ? 'global' : 'default')
      const [projectSettingsOpen, setProjectSettingsOpen] = useStoredOpen(`${foldScope}:project:settings`, true)
      const [projectHabitsOpen, setProjectHabitsOpen] = useStoredOpen(`${foldScope}:project:habits`, true)
      const [appearanceOpen, setAppearanceOpen] = useStoredOpen(`${foldScope}:project:appearance`, true)
      const [tidyOpen, setTidyOpen] = useStoredOpen(`${foldScope}:tidy:prompt`, true)
      // 全局/项目设置保持 1.2.26 的单页分区布局，只在「小元定制」内部使用标签栏。
      const [activeSection, setActiveSection] = useState(globalMode ? 'fm-set-appearance' : 'fm-set-project')
      const [botTab, setBotTab] = useState('appearance')
      const [botTabDir, setBotTabDir] = useState('right')
      const chooseBotTab = (nextId, order) => {
        const ids = Array.isArray(order) ? order : []
        const from = ids.indexOf(botTab)
        const to = ids.indexOf(nextId)
        setBotTabDir(to >= from ? 'right' : 'left')
        setBotTab(nextId)
      }
      const [globalUi, updateGlobalUi] = useGlobalUiPrefs()
      const [bubbleModels, setBubbleModels] = useState({ providers: [], current: null, available: false, loading: true })
      const [retrievalModels, setRetrievalModels] = useState({
        embedding: { loading: false, ok: true, models: [], message: '' },
        rerank: { loading: false, ok: true, models: [], message: '' },
      })
      const [retrievalTab, setRetrievalTab] = useState('embedding')
      useEffect(() => {
        if (!globalMode || botTab !== 'bubble' || !bubbleModels.loading) return undefined
        let cancelled = false
        if (typeof request !== 'function' || typeof API !== 'string') {
          setBubbleModels({ providers: [], current: null, available: false, loading: false })
          return undefined
        }
        request(`${API}/bubble-models`, 8000).then((data) => {
          if (cancelled) return
          setBubbleModels({
            providers: Array.isArray(data?.providers) ? data.providers : [],
            current: data?.current && typeof data.current === 'object' ? data.current : null,
            available: data?.available === true,
            loading: false,
          })
        }).catch(() => {
          if (!cancelled) setBubbleModels({ providers: [], current: null, available: false, loading: false })
        })
        return () => { cancelled = true }
      }, [globalMode, botTab, bubbleModels.loading])
      useEffect(() => {
        setActiveSection(globalMode ? 'fm-set-appearance' : 'fm-set-project')
        setBotTab('appearance')
      }, [globalMode, props.workspace])
      useEffect(() => {
        const targetId = typeof props.initialSection === 'string' ? props.initialSection : ''
        if (targetId === '') return undefined
        setActiveSection(targetId)
        let raf = 0
        const scroll = () => {
          const settings = settingsRef.current
          const root = settings && typeof settings.closest === 'function' ? settings.closest('.fm-root') : null
          const target = root && typeof root.querySelector === 'function' ? root.querySelector(`#${targetId}`) : null
          if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'auto', block: 'start' })
            if (target.classList && typeof target.classList.add === 'function') {
              target.classList.remove('fm-set-flash')
              void target.offsetWidth
              target.classList.add('fm-set-flash')
              flashTargetRef.current = target
              if (flashTimerRef.current !== null) clearTimeout(flashTimerRef.current)
              flashTimerRef.current = setTimeout(() => {
                flashTimerRef.current = null
                target.classList.remove('fm-set-flash')
                if (flashTargetRef.current === target) flashTargetRef.current = null
              }, 1250)
            }
          }
        }
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(() => { raf = requestAnimationFrame(scroll) })
        else scroll()
        return () => { if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf) }
      }, [props.initialSection, globalMode])
      useEffect(() => {
        const settings = settingsRef.current
        if (!settings || typeof settings.querySelector !== 'function') return undefined
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        let raf = 0
        const syncActive = () => {
          raf = 0
          if (Date.now() < suppressSpyUntilRef.current) return
          const links = Array.from(settings.querySelectorAll('.fm-set-nav-link[data-target]'))
          const ids = links.map((link) => link.getAttribute('data-target')).filter(Boolean)
          if (ids.length === 0) return
          let scroller = null
          let parent = settings.parentElement
          while (parent && parent !== document.body && parent !== document.documentElement) {
            try {
              const style = window.getComputedStyle(parent)
              if (/(auto|scroll|overlay)/.test(String(style?.overflowY ?? '')) && parent.scrollHeight > parent.clientHeight + 4) {
                scroller = parent
                break
              }
            } catch { /* 读不到样式时继续向上查找 */ }
            parent = parent.parentElement
          }
          const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0
          const scrollerBottom = scroller ? scroller.getBoundingClientRect().bottom : (window.innerHeight || 800)
          const threshold = scrollerTop + 88
          const visibleSections = ids.map((id) => {
            const section = settings.querySelector(`#${id}`)
            if (!section || typeof section.getBoundingClientRect !== 'function') return null
            const rect = section.getBoundingClientRect()
            if (rect.height <= 1) return null
            return { id, top: rect.top, bottom: rect.bottom }
          }).filter(Boolean).sort((a, b) => a.top - b.top)
          if (visibleSections.length === 0) return
          let current = visibleSections[0].id
          for (const item of visibleSections) {
            if (item.top <= threshold) current = item.id
          }
          const atBottom = scroller
            ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 6
            : (window.scrollY || 0) + scrollerBottom >= (document.documentElement?.scrollHeight ?? document.body?.scrollHeight ?? 0) - 6
          if (atBottom) {
            const last = visibleSections[visibleSections.length - 1]
            if (last && last.bottom >= scrollerTop + 1) current = last.id
          }
          setActiveSection((prev) => (prev === current ? prev : current))
        }
        const onScroll = () => {
          if (raf !== 0) return
          raf = typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame(syncActive)
            : setTimeout(syncActive, 24)
        }
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onScroll)
        onScroll()
        return () => {
          if (raf !== 0) {
            if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf)
            else clearTimeout(raf)
          }
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onScroll)
        }
      }, [globalMode, props.workspace])
      useEffect(() => () => {
        if (flashTimerRef.current !== null) {
          clearTimeout(flashTimerRef.current)
          flashTimerRef.current = null
        }
        if (flashTargetRef.current?.classList) flashTargetRef.current.classList.remove('fm-set-flash')
        flashTargetRef.current = null
        if (stageTimerRef.current !== null) {
          clearTimeout(stageTimerRef.current)
          stageTimerRef.current = null
        }
      }, [])
      const previewStageState = (next) => {
        setStageState(next === 'writing' || next === 'success' ? next : 'idle')
        if (stageTimerRef.current !== null) {
          clearTimeout(stageTimerRef.current)
          stageTimerRef.current = null
        }
        if (typeof setTimeout !== 'function') return
        stageTimerRef.current = setTimeout(() => {
          stageTimerRef.current = null
          setStageState('idle')
        }, 3200)
        if (stageTimerRef.current !== null && typeof stageTimerRef.current === 'object' && typeof stageTimerRef.current.unref === 'function') {
          stageTimerRef.current.unref()
        }
      }
      const uiLocale = props.uiLocale === 'zh' || props.uiLocale === 'en' ? props.uiLocale : 'auto'
      const changeUiLocale = typeof props.onChangeUiLocale === 'function' ? props.onChangeUiLocale : () => {}
      const memoryStylePresets = [
        ['minimal', 'settings.memoryStyleMinimal', 'settings.memoryStyleMinimalDesc', 'settings.memoryStyleExampleMinimal'],
        ['brief', 'settings.memoryStyleBrief', 'settings.memoryStyleBriefDesc', 'settings.memoryStyleExampleBrief'],
        ['caveman', 'settings.memoryStyleCaveman', 'settings.memoryStyleCavemanDesc', 'settings.memoryStyleExampleCaveman'],
        ['standard', 'settings.memoryStyleStandard', 'settings.memoryStyleStandardDesc', 'settings.memoryStyleExampleStandard'],
        ['detailed', 'settings.memoryStyleDetailed', 'settings.memoryStyleDetailedDesc', 'settings.memoryStyleExampleDetailed'],
      ]
      const legacyMemoryStyles = { compact: 'brief', structured: 'standard', narrative: 'detailed', action: 'standard', classical: 'minimal' }
      const styleValue = legacyMemoryStyles[projectSettings.memoryStyle] ?? projectSettings.memoryStyle
      const memoryStyle = memoryStylePresets.some(([value]) => value === styleValue) ? styleValue : 'standard'
      const currentStylePreset = memoryStylePresets.find(([value]) => value === memoryStyle) ?? memoryStylePresets[3]
      const memoryLanguage = ['auto', 'zh', 'en'].includes(projectSettings.memoryLanguage) ? projectSettings.memoryLanguage : 'auto'
      const captureMode = projectSettings.captureMode === 'explicit' ? 'explicit' : 'standard'
      const decayEnabled = projectSettings.decayEnabled !== false
      const tidyReminderDays = [0, 7, 10, 14, 30].includes(Number(projectSettings.tidyReminderDays))
        ? Number(projectSettings.tidyReminderDays)
        : 10
      const subagentMode = ['readonly', 'off', 'inherit'].includes(status.subagentMode) ? status.subagentMode : 'readonly'
      const on = (value) => value === true
      const helpTip = fmHelpTip
      function row(key, label, hint, control) {
        return h('div', { className: 'fm-set-row', key },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, label, hint ? helpTip(hint) : null),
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
      function globalToggleRow(key, label, hint, checked, onChange) {
        return row(key, label, hint, h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          onClick: () => onChange(!checked),
        }))
      }
      const themeRow = () => row('theme', t('settings.theme'), t('settings.themeHint'),
        h(SettingSegmented, {
          label: t('settings.theme'),
          value: globalUi.theme,
          options: [
            { value: 'auto', label: t('settings.themeAuto') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ],
          onChange: (value) => { if (globalUi.theme !== value) updateGlobalUi({ theme: value }) },
        }),
      )
      const glowRow = () => globalToggleRow('glow', t('settings.glow'), t('settings.glowHint'), globalUi.glow !== false, (value) => updateGlobalUi({ glow: value }))
      const bgLayerRow = () => globalToggleRow('bgLayer', t('settings.bgLayer'), t('settings.bgLayerHint'), globalUi.bgLayer !== false, (value) => updateGlobalUi({ bgLayer: value }))
      const fontPrefsValue = normalizeFontPrefs(globalUi.fonts)
      const fontPreviewStack = (role, id) => {
        const stack = FONT_STACKS[role] && FONT_STACKS[role][id]
        return stack ? stack : undefined
      }
      const fontRow = (role, labelKey, hintKey) => row(`font-${role}`, t(labelKey), t(hintKey),
        h('div', { className: 'fm-font-control' },
          h('span', {
            className: `fm-font-preview is-${role}`,
            'aria-hidden': 'true',
            style: { fontFamily: fontPreviewStack(role, fontPrefsValue[role]) },
          },
          h('b', null, 'A'),
          h('i', null, 'a'),
          h('span', { className: 'fm-font-preview-num' }, '123'),
          h('span', { className: 'fm-font-preview-sample' }, role === 'code' ? 'const' : t('tab.memory')),
          ),
          h(SettingSegmented, {
            label: t(labelKey),
            value: fontPrefsValue[role],
            options: FONT_ROLE_OPTIONS[role].map((id) => ({ value: id, label: t(`settings.fontOption.${id}`) })),
            onChange: (value) => {
              const latest = normalizeFontPrefs(readGlobalUiPrefs().fonts)
              if (value !== latest[role]) updateGlobalUi({ fonts: { ...latest, [role]: value } })
            },
          }),
        ),
      )
      const soundRow = () => globalToggleRow('sound', t('settings.sound'), t('settings.soundHint'), globalUi.sound === true, (value) => updateGlobalUi({ sound: value }))
      const storedBot = globalUi.bot && typeof globalUi.bot === 'object' ? globalUi.bot : null
      const botSoundLegacy = storedBot !== null && storedBot.soundRev !== BOT_FACE_SOUND_REV
      const botPrefs = { ...botFaceDefaultPrefs(), ...(storedBot || {}), ...(botSoundLegacy ? { fxEnabled: true } : {}) }
      const botDetailReady = storedBot === null || storedBot.detailRev === BOT_FACE_DETAIL_REV
      const botDetailOn = botDetailReady && botPrefs.detail === true
      const globalBotColor = typeof botPrefs?.color === 'string' && botPrefs.color !== '' ? botPrefs.color : 'auto'
      const setBotPrefs = (patch) => {
        const stored = readGlobalUiPrefs().bot
        const base = stored && typeof stored === 'object' ? stored : {}
        // 旧版偏好没有 detailRev：首次保存时按新的默认值把细节表情归零，之后以用户手动开关为准。
        const legacy = stored && typeof stored === 'object' && stored.detailRev !== BOT_FACE_DETAIL_REV
          ? { detail: false, detailMode: 'none' }
          : {}
        updateGlobalUi({ bot: { ...botFaceDefaultPrefs(), ...base, ...legacy, ...(patch ?? {}), detailRev: BOT_FACE_DETAIL_REV, soundRev: BOT_FACE_SOUND_REV } })
      }
      const botAiOn = status.xiaoyuanTool === true && botPrefs.aiCall === true
      const botAiOutfitOn = botAiOn && status.xiaoyuanOutfit === true && botPrefs.aiOutfit === true
      const allowBotAi = async (enabled, outfit = false) => {
        if (await saveSettings({ xiaoyuanTool: enabled, xiaoyuanOutfit: enabled && outfit })) {
          setBotPrefs({ aiCall: enabled, aiOutfit: enabled && outfit })
        }
      }
      const botColorOptions = [
        ['auto', 'settings.botColorAuto'],
        ['blue', 'settings.botColorBlue'],
        ['violet', 'settings.botColorViolet'],
        ['teal', 'settings.botColorTeal'],
        ['amber', 'settings.botColorAmber'],
        ['rose', 'settings.botColorRose'],
        ['ink', 'settings.botColorInk'],
        ['obsidian', 'settings.botColorObsidian'],
        ['emerald', 'settings.botColorEmerald'],
        ['indigo', 'settings.botColorIndigo'],
        ['crimson', 'settings.botColorCrimson'],
        ['lime', 'settings.botColorLime'],
        ['plum', 'settings.botColorPlum'],
      ]
      const visibleBotColorValues = ['auto', 'blue', 'violet', 'teal', 'amber']
      const visibleBotColorOptions = botColorOptions.filter(([value]) => visibleBotColorValues.includes(value))
      const moreBotColorOptions = botColorOptions.filter(([value]) => !visibleBotColorValues.includes(value))
      const botBehaviorOptions = [
        ['follow', 'settings.botFollow', 'settings.botFollowHint'],
        ['react', 'settings.botReact', 'settings.botReactHint'],
        ['animate', 'settings.botAnimate', 'settings.botAnimateHint'],
        ['poke', 'settings.botPoke', 'settings.botPokeHint'],
        ['drag', 'settings.botDrag', 'settings.botDragHint'],
        ['nap', 'settings.botNap', 'settings.botNapHint'],
      ]
      const botPlacementOptions = [
        ['inHero', 'settings.botInHero'],
        ['inWatermark', 'settings.botInWatermark'],
        ['inEmpty', 'settings.botInEmpty'],
      ]
      const botMoodOptions = [
        ['warm', 'settings.botMoodWarm'],
        ['gentle', 'settings.botMoodGentle'],
        ['lively', 'settings.botMoodLively'],
        ['cool', 'settings.botMoodCool'],
        ['tsundere', 'settings.botMoodTsundere'],
        ['shy', 'settings.botMoodShy'],
        ['sassy', 'settings.botMoodSassy'],
        ['chuuni', 'settings.botMoodChuuni'],
        ['zen', 'settings.botMoodZen'],
        ['silent', 'settings.botMoodSilent'],
      ]
      const botDetailModeOptions = [
        ['full', 'settings.botDetailModeFull'],
        ['eyes', 'settings.botDetailModeEyes'],
        ['mouth', 'settings.botDetailModeMouth'],
        ['none', 'settings.botDetailModeNone'],
      ]
      const botInkOptions = [
        ['white', 'settings.botInkWhite'],
        ['ink', 'settings.botInkInk'],
        ['navy', 'settings.botInkNavy'],
        ['cocoa', 'settings.botInkCocoa'],
        ['plum', 'settings.botInkPlum'],
      ]
      const botMorphOptions = [
        ['off', 'settings.botMorphOff'],
        ['soft', 'settings.botMorphSoft'],
        ['lively', 'settings.botMorphLively'],
      ]
      const botPupilOptions = [
        ['dot', 'settings.botPupilDot'],
        ['star', 'settings.botPupilStar'],
        ['heart', 'settings.botPupilHeart'],
        ['sparkle', 'settings.botPupilSparkle'],
        ['cross', 'settings.botPupilCross'],
        ['cat', 'settings.botPupilCat'],
      ]
      const botPupilColorOptions = [
        ['follow', 'settings.botPupilColorFollow'],
        ['candy', 'settings.botPupilColorCandy'],
      ]
      const botFaceActOptions = [
        ['calm', 'settings.botFaceActCalm'],
        ['standard', 'settings.botFaceActStandard'],
        ['playful', 'settings.botFaceActPlayful'],
      ]
      const botBubbleStyleOptions = [
        ['classic', 'settings.botBubbleStyleClassic'],
        ['minimal', 'settings.botBubbleStyleMinimal'],
        ['glass', 'settings.botBubbleStyleGlass'],
        ['terminal', 'settings.botBubbleStyleTerminal'],
        ['pixel', 'settings.botBubbleStylePixel'],
      ]
      const botBubblePosOptions = [
        ['auto', 'settings.botBubblePosAuto'],
        ['left', 'settings.botBubblePosLeft'],
        ['right', 'settings.botBubblePosRight'],
        ['top', 'settings.botBubblePosTop'],
        ['bottom', 'settings.botBubblePosBottom'],
      ]
      const botBubbleSizeOptions = [
        ['compact', 'settings.botBubbleSizeCompact'],
        ['normal', 'settings.botBubbleSizeNormal'],
        ['roomy', 'settings.botBubbleSizeRoomy'],
      ]
      const botBubbleTempoOptions = [
        ['chatty', 'settings.botBubbleTempoChatty'],
        ['normal', 'settings.botBubbleTempoNormal'],
        ['quiet', 'settings.botBubbleTempoQuiet'],
      ]
      const funColorValues = BOT_FACE_FUN_COLORS.map(([hex]) => hex)
      const isFunColor = funColorValues.includes(globalBotColor)
      const isCustomHex = globalBotColor.startsWith('#') && !isFunColor
      const isMoreBotColor = moreBotColorOptions.some(([value]) => value === globalBotColor)
      const moreColorSelectValue = isFunColor || isMoreBotColor || isCustomHex ? globalBotColor : ''
      const botMoreColorOptions = [
        ['', t('settings.botColorMore')],
        ...moreBotColorOptions.map(([value, labelKey]) => [value, t(labelKey), botFaceSkinHex(value, 'idle') || value]),
        ...BOT_FACE_FUN_COLORS.map(([hex, labelKey]) => [hex, t(labelKey), hex]),
        ...(isCustomHex ? [[globalBotColor, `${t('settings.botColorCustom')} ${globalBotColor}`, globalBotColor]] : []),
      ]
      const botDetailModeValue = botDetailOn ? botFaceNormalizeDetailMode(botPrefs.detailMode, true) : 'none'
      const botInkValue = botFaceNormalizeInk(botPrefs.ink)
      const botMorphValue = botFaceNormalizeMorph(botPrefs.morph)
      const botPupilValue = botFaceNormalizePupil(botPrefs.pupil)
      const botPupilColorValue = botFaceNormalizePupilColor(botPrefs.pupilColor)
      const botFaceActValue = botFaceNormalizeFaceAct(botPrefs.faceAct)
      const botOutfitValue = botFaceNormalizeOutfit(botPrefs.outfit)
      const botShapeValue = botFaceNormalizeShape(botPrefs.shape)
      const botShapeOptions = [
        ['round', 'settings.botShapeRound', 'settings.botShapeRoundDesc'],
        ['cloud', 'settings.botShapeCloud', 'settings.botShapeCloudDesc'],
        ['drop', 'settings.botShapeDrop', 'settings.botShapeDropDesc'],
        ['hex', 'settings.botShapeHex', 'settings.botShapeHexDesc'],
        ['heart', 'settings.botShapeHeart', 'settings.botShapeHeartDesc'],
        ['flower', 'settings.botShapeFlower', 'settings.botShapeFlowerDesc'],
        ['square', 'settings.botShapeSquare', 'settings.botShapeSquareDesc'],
        ['clover', 'settings.botShapeClover', 'settings.botShapeCloverDesc'],
        ['sparkle', 'settings.botShapeSparkle', 'settings.botShapeSparkleDesc'],
        ['tablet', 'settings.botShapeTablet', 'settings.botShapeTabletDesc'],
        ['wedge', 'settings.botShapeWedge', 'settings.botShapeWedgeDesc'],
        ['house', 'settings.botShapeHouse', 'settings.botShapeHouseDesc'],
      ]
      const botOutfitOptions = [
        ['none', 'settings.botOutfitNone', 'settings.botOutfitNoneDesc', '#8b96a8'],
        ['santa', 'settings.botOutfitSanta', 'settings.botOutfitSantaDesc', '#e0564f'],
        ['starlight', 'settings.botOutfitStarlight', 'settings.botOutfitStarlightDesc', '#e0a52e'],
        ['angel', 'settings.botOutfitAngel', 'settings.botOutfitAngelDesc', '#7ea6e8'],
        ['cat', 'settings.botOutfitCat', 'settings.botOutfitCatDesc', '#d98d4b'],
        ['crown', 'settings.botOutfitCrown', 'settings.botOutfitCrownDesc', '#d4a017'],
        ['devil', 'settings.botOutfitDevil', 'settings.botOutfitDevilDesc', '#8a5cf6'],
        ['bow', 'settings.botOutfitBow', 'settings.botOutfitBowDesc', '#e85d92'],
      ]
      const selectInlineOptions = (options) => options.map(([value, labelKey]) => [value, t(labelKey)])
      const optionLabel = (options, value) => {
        const hit = options.find(([itemValue]) => itemValue === value)
        return hit ? t(hit[1]) : ''
      }
      const botShapeSummary = optionLabel(botShapeOptions, botShapeValue)
      const botColorSummary = `${isCustomHex ? `${t('settings.botColorCustom')} ${globalBotColor}` : (optionLabel(botColorOptions, botPrefs.color) || optionLabel(visibleBotColorOptions, botPrefs.color) || t('settings.botColorCustom'))} · ${optionLabel(botInkOptions, botInkValue)}`
      const botOutfitSummary = optionLabel(botOutfitOptions, botOutfitValue)
      const botDetailSummary = optionLabel(botDetailModeOptions, botDetailModeValue)
      const botBehaviorSummary = `${botBehaviorOptions.filter(([key]) => botPrefs[key] !== false).length}/${botBehaviorOptions.length}`
      const botPlacementSummary = `${botPlacementOptions.filter(([key]) => botPrefs[key] !== false).length}/${botPlacementOptions.length}`
      const botAiSummary = `${botAiOn ? t('settings.on') : t('settings.off')}${botAiOn ? ` · ${t('settings.botAiOutfit')} ${botAiOutfitOn ? t('settings.on') : t('settings.off')}` : ''}`
      const bubbleOn = botPrefs.bubble !== false
      const bubbleAutoOn = botPrefs.bubbleAuto !== false
      const bubbleDodgeOn = botPrefs.bubbleDodge !== false
      const bubbleMoodValue = botFaceNormalizeMood(botPrefs.bubbleMood)
      const bubbleStyleValue = botFaceNormalizeBubbleStyle(botPrefs.bubbleStyle)
      const bubblePosValue = botFaceNormalizeBubblePos(botPrefs.bubblePos)
      const bubbleSizeValue = botFaceNormalizeBubbleSize(botPrefs.bubbleSize)
      const bubbleTempoValue = botFaceNormalizeBubbleTempo(botPrefs.bubbleTempo)
      const bubbleModelValue = botFaceNormalizeBubbleModel(botPrefs.bubbleModel)
      const bubbleStyleSummary = optionLabel(botBubbleStyleOptions, bubbleStyleValue)
      const bubbleDisplaySummary = `${optionLabel(botBubblePosOptions, bubblePosValue)} · ${optionLabel(botBubbleSizeOptions, bubbleSizeValue)} · ${optionLabel(botBubbleTempoOptions, bubbleTempoValue)}`
      const bubbleMoodSummary = optionLabel(botMoodOptions, bubbleMoodValue)
      const bubbleModelProviders = Array.isArray(bubbleModels.providers) ? bubbleModels.providers : []
      const bubbleModelListed = bubbleModelValue === 'follow' || bubbleModelValue === 'preset' || bubbleModelProviders.some((provider) => Array.isArray(provider?.models) && provider.models.some((model) => `${provider.id}|${model.id}` === bubbleModelValue))
      const bubbleModelCurrent = bubbleModels.current && bubbleModels.current.provider && bubbleModels.current.model
        ? `${bubbleModels.current.provider} / ${bubbleModels.current.model}`
        : ''
      const bubbleModelStatus = bubbleModelValue === 'preset'
        ? t('settings.botBubbleModelPresetStatus')
        : (bubbleModels.loading
          ? t('settings.botBubbleModelLoading')
          : (bubbleModels.available || bubbleModelProviders.length > 0
            ? (bubbleModelCurrent !== '' ? t('settings.botBubbleModelCurrent', { model: bubbleModelCurrent }) : t('settings.botBubbleModelReady'))
            : t('settings.botBubbleModelUnavailable')))
      const bubbleModelOptions = [
        ['preset', t('settings.botBubbleModelPreset')],
        ['follow', t('settings.botBubbleModelFollow')],
        ...bubbleModelProviders.flatMap((provider) => (Array.isArray(provider?.models) ? provider.models : []).map((model) => [
          `${provider.id}|${model.id}`,
          `${model.name || model.id} · ${provider.name || provider.id}`,
        ])),
        ...(!bubbleModelListed ? [[bubbleModelValue, bubbleModelValue]] : []),
      ]
      const bubbleModelSummary = (bubbleModelOptions.find(([value]) => value === bubbleModelValue) || ['', ''])[1] || ''
      const botField = (labelKey, hintKey, control, wide = false) => h('div', { className: `fm-bot-field${wide ? ' is-wide' : ''}` },
        h('div', { className: 'fm-bot-field-head' },
          h('span', { className: 'fm-bot-field-label' }, t(labelKey), hintKey ? helpTip(t(hintKey)) : null),
        ),
        control,
      )
      // 小脸定制内部按 tab 分组；三段都渲染在 DOM 里，用 hidden 切换以保留控件状态与可测性。
      const botSection = (children, extra = {}) => h('section', {
        className: 'fm-bot-section',
        ...extra,
      },
      ...(Array.isArray(children) ? children : [children]),
      )
      const cardFoldToggle = (id, open, setOpen, extraClass = '') => foldToggleButton(t, id, open, () => setOpen(value => !value), `fm-card-fold-toggle${extraClass ? ` ${extraClass}` : ''}`)
      const foldHeadClick = (setOpen) => (event) => {
        const target = event?.target
        if (target && typeof target.closest === 'function' && target.closest('button,a,input,select,textarea,label,[role="switch"],[role="radio"],[role="checkbox"]')) return
        setOpen(value => !value)
      }
      const botGroup = (titleKey, hintKey, children) => h('div', { className: 'fm-bot-group' },
        h('div', { className: 'fm-bot-group-head' },
          h('span', { className: 'fm-bot-group-title' }, t(titleKey), hintKey ? helpTip(t(hintKey)) : null),
        ),
        h('div', { className: 'fm-bot-group-body' }, ...(Array.isArray(children) ? children : [children])),
      )
      const botToggleRow = (labelKey, hintKey, checked, onToggle, disabled = false, extraClass = '') => h('div', {
        className: `fm-bot-toggle-row${extraClass ? ` ${extraClass}` : ''}`,
        'data-disabled': disabled ? 'true' : 'false',
      },
      h('div', { className: 'fm-bot-toggle-info' },
        h('div', { className: 'fm-bot-toggle-label' }, t(labelKey), hintKey ? helpTip(t(hintKey)) : null),
      ),
      h('div', { className: 'fm-bot-toggle-side' },
        h('span', { className: 'fm-bot-bubble-state' }, t(checked ? `${labelKey}On` : `${labelKey}Off`)),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': t(labelKey),
          disabled: disabled || undefined,
          onClick: () => { if (!disabled) onToggle() },
        }),
      ),
      )
      const pupilEnabled = botDetailModeValue === 'full' || botDetailModeValue === 'eyes'
      const tabKeyDown = (ids, currentId, setActive) => (event) => {
        const key = event?.key
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return
        const index = Math.max(0, ids.indexOf(currentId))
        const nextIndex = key === 'Home'
          ? 0
          : (key === 'End' ? ids.length - 1 : (key === 'ArrowLeft' ? (index - 1 + ids.length) % ids.length : (index + 1) % ids.length))
        if (nextIndex < 0 || nextIndex >= ids.length) return
        event.preventDefault?.()
        const nextId = ids[nextIndex]
        setActive(nextId)
        const list = event?.currentTarget?.parentElement
        const nextButton = list && typeof list.querySelector === 'function' ? list.querySelector(`[data-tab-key="${nextId}"]`) : null
        if (nextButton && typeof nextButton.focus === 'function') nextButton.focus()
      }
      const botTabs = [
        ['appearance', 'spark', 'settings.botSectionAppearance', 'settings.botSectionAppearanceHint'],
        ['behavior', 'sliders', 'settings.botSectionBehavior', 'settings.botSectionBehaviorHint'],
        ['bubble', 'send', 'settings.botSectionBubble', 'settings.botSectionBubbleHint'],
      ]
      const currentBotTab = botTabs.some(([id]) => id === botTab) ? botTab : 'appearance'
      const currentBotTabIndex = Math.max(0, botTabs.findIndex(([id]) => id === currentBotTab))
      const accentOptions = [
        ['theme', 'settings.accentTheme'],
        ['mist', 'settings.accentMist'],
        ['violet', 'settings.accentViolet'],
        ['amber', 'settings.accentAmber'],
        ['teal', 'settings.accentTeal'],
        ['rose', 'settings.accentRose'],
      ]
      const accentCustomHex = normalizeAccentCustom(globalUi.accentCustom) || '#4f6bed'
      const contrastTheme = currentContrastTheme(globalUi.theme)
      const accentContrastColor = accentHexForContrast(globalUi.accent, accentCustomHex, contrastTheme)
      const accentContrast = contrastRatio(accentContrastColor, contrastTheme === 'dark' ? '#151922' : '#ffffff')
      const accentContrastPass = accentContrast >= 4.5
      const motionDetail = globalUi.motion === 'full'
      const motionRows = [
        ['motionCards', 'settings.motionCards'],
        ['motionTabs', 'settings.motionTabs'],
        ['motionButtons', 'settings.motionButtons'],
        ['motionLoading', 'settings.motionLoading'],
        ['motionToast', 'settings.motionToast'],
      ]
      const budget = Number.isFinite(status.maxInjectChars) ? status.maxInjectChars : 1000
      const budgetPresets = [400, 800, 1000, 1500, 2000]
      const projectMemoryLimit = Number.isFinite(projectSettings.memoryLimitChars) ? projectSettings.memoryLimitChars : 0
      const memoryLimitPresets = [0, 4000, 8000, 16000]
      const scenePresets = [
        ['standard', 'settings.sceneStandard', 'settings.sceneDescStandard'],
        ['dev', 'settings.sceneDev', 'settings.sceneDescDev'],
        ['chat', 'settings.sceneChat', 'settings.sceneDescChat'],
        ['design', 'settings.sceneDesign', 'settings.sceneDescDesign'],
        ['study', 'settings.sceneStudy', 'settings.sceneDescStudy'],
        ['daily', 'settings.sceneDaily', 'settings.sceneDescDaily'],
        ['custom', 'settings.sceneCustom', 'settings.sceneDescCustom'],
      ]
      const scene = scenePresets.some(([value]) => value === projectSettings.scene) ? projectSettings.scene : 'standard'
      const currentSceneDesc = scenePresets.find(([value]) => value === scene)?.[2] ?? 'settings.sceneDescStandard'
      const hasWorkspace = typeof props.workspace === 'string' && props.workspace !== ''
      const habitState = on(status.autoHabits)
        ? (habits.exists === true && habits.chars > 0
          ? t('settings.habitsStoreOn', { chars: habits.chars })
          : t('settings.habitsStoreEmpty'))
        : t('settings.habitsStoreOff')
      const projectAutoHabits = projectSettings.autoHabits === true
      const projectAutoEvolve = projectSettings.autoEvolve === true
      const projectHabitState = projectAutoHabits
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
      const budgetRow = h('div', { className: 'fm-set-row', key: 'budget' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.budget'), helpTip(t('settings.budgetHint'))),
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
          h('div', { className: 'fm-set-label' }, t('settings.scene'), helpTip(t('settings.sceneHint'))),
          h('div', { className: 'fm-preset-row' },
            ...scenePresets.map(([value, labelKey]) => h('button', {
              key: value,
              type: 'button',
              className: `fm-preset${scene === value ? ' on' : ''}`,
              disabled: busy || projectBusy,
              onClick: () => { if (!busy && !projectBusy && scene !== value) saveProjectSettings({ scene: value }) },
            }, t(labelKey))),
          ),
          h('div', { className: 'fm-scene-desc' }, t(currentSceneDesc)),
        ),
      )
      const customDraftClean = customDraft.replace(/\s+/g, ' ').trim()
      const customChanged = customDraftClean !== savedCustom
      const customRow = scene === 'custom'
        ? h('div', { className: 'fm-set-row fm-set-row-col', key: 'customGuidance' },
            h('div', { className: 'fm-set-info' },
              h('div', { className: 'fm-set-label' }, t('settings.sceneCustomLabel'), helpTip(t('settings.sceneDescCustom'))),
            ),
            h('textarea', {
              className: 'fm-input fm-textarea',
              rows: 2,
              maxLength: 240,
              value: customDraft,
              placeholder: t('settings.sceneCustomPlaceholder'),
              disabled: busy || projectBusy,
              'aria-label': t('settings.sceneCustomLabel'),
              onChange: (event) => { if (event?.target) setCustomDraft(String(event.target.value)) },
              onKeyDown: (event) => {
                if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey) && customChanged && !busy && !projectBusy) {
                  event.preventDefault()
                  saveProjectSettings({ customGuidance: customDraft })
                }
              },
            }),
            h('div', { className: 'fm-scene-custom-foot' },
              h('span', { className: 'fm-set-hint' }, `${Array.from(customDraftClean).length}/240`),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: busy || projectBusy || !customChanged,
                onClick: () => { if (!busy && !projectBusy && customChanged) saveProjectSettings({ customGuidance: customDraft }) },
              }, t('action.save')),
            ),
          )
        : null
      const projectEnabled = projectSettings.enabled !== false
      const enabledRow = h('div', { className: 'fm-set-row', key: 'projectEnabled' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.projectEnabled'), helpTip(t('settings.projectEnabledHint'))),
          projectEnabled ? null : h('div', { className: 'fm-set-hint fm-set-warn' }, t('settings.projectDisabledHint')),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': projectEnabled ? 'true' : 'false',
          'aria-label': t('settings.projectEnabled'),
          disabled: busy || projectBusy,
          onClick: () => { if (!busy && !projectBusy) saveProjectSettings({ enabled: !projectEnabled }) },
        }),
      )
      const initializeRow = props.hasMemory === false
        ? h('div', { className: 'fm-set-row', key: 'initialize' },
            h('div', { className: 'fm-set-info' },
              h('div', { className: 'fm-set-label' }, t('settings.initialize'), helpTip(t('settings.initializeHint'))),
            ),
            h('button', {
              type: 'button',
              className: 'fm-btn',
              disabled: busy || projectBusy || initializeBusy,
              onClick: () => { if (!busy && !projectBusy && !initializeBusy) initializeProject() },
            }, initializeBusy ? t('settings.initializing') : t('settings.initialize')),
          )
        : null
      const extensionTrustRow = hasWorkspace
        ? toggleRow('workspaceTrusted', t('settings.workspaceTrust'), t('settings.workspaceTrustHint'), workspaceTrusted,
          (value) => { if (!trustBusy) changeWorkspaceTrust(value) }, trustBusy)
        : null
      const extraDraftClean = extraDraft.replace(/\s+/g, ' ').trim()
      const extraChanged = extraDraftClean !== savedExtra
      const hasUnsavedDraft = customChanged || extraChanged
      useEffect(() => {
        if (!hasUnsavedDraft || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const warn = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
      }, [hasUnsavedDraft])
      const memoryLanguageRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'memoryLanguage' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.memoryLanguage'), helpTip(t('settings.memoryLanguageHint'))),
        ),
        h(SettingSegmented, {
          label: t('settings.memoryLanguage'),
          value: memoryLanguage,
          options: [
            { value: 'auto', label: t('settings.memoryLanguageAuto') },
            { value: 'zh', label: t('settings.memoryLanguageZh') },
            { value: 'en', label: t('settings.memoryLanguageEn') },
          ],
          onChange: (value) => { if (!busy && !projectBusy && memoryLanguage !== value) saveProjectSettings({ memoryLanguage: value }) },
        }),
      )
      const memoryStyleRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'memoryStyle' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.memoryStyle'), helpTip(t('settings.memoryStyleHint'))),
        ),
        h('div', { className: 'fm-style-chips', role: 'radiogroup', 'aria-label': t('settings.memoryStyle') },
          ...memoryStylePresets.map(([value, labelKey]) => {
            const selected = memoryStyle === value
            return h('button', {
              key: value,
              type: 'button',
              role: 'radio',
              'aria-checked': selected ? 'true' : 'false',
              className: `fm-style-chip${selected ? ' on' : ''}`,
              disabled: busy || projectBusy,
              onClick: () => { if (!busy && !projectBusy && !selected) saveProjectSettings({ memoryStyle: value }) },
            },
              h('span', { className: 'fm-style-dot', 'aria-hidden': 'true' }),
              h('span', { className: 'fm-style-chip-name' }, t(labelKey)),
            )
          }),
        ),
        h('div', { className: 'fm-style-detail', 'aria-live': 'polite' },
          h('div', { className: 'fm-style-detail-desc', key: `desc-${memoryStyle}` }, t(currentStylePreset[2])),
          h('div', { className: 'fm-style-example' },
            h('span', { className: 'fm-style-example-label' }, t('settings.memoryStyleExampleLabel')),
            h('span', { className: 'fm-style-example-text' }, t(currentStylePreset[3])),
          ),
        ),
      )
      const extraGuidanceRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'extraGuidance' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.extraGuidance'), helpTip(t('settings.extraGuidanceHint'))),
        ),
        h('textarea', {
          className: 'fm-input fm-textarea',
          rows: 2,
          maxLength: 240,
          value: extraDraft,
          placeholder: t('settings.extraGuidancePlaceholder'),
          disabled: busy || projectBusy,
          'aria-label': t('settings.extraGuidance'),
          onChange: (event) => { if (event?.target) setExtraDraft(String(event.target.value)) },
          onKeyDown: (event) => {
            if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey) && extraChanged && !busy && !projectBusy) {
              event.preventDefault()
              saveProjectSettings({ extraGuidance: extraDraft })
            }
          },
        }),
        h('div', { className: 'fm-scene-custom-foot' },
          h('span', { className: 'fm-set-hint' }, `${Array.from(extraDraftClean).length}/240`),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            disabled: busy || projectBusy || !extraChanged,
            onClick: () => { if (!busy && !projectBusy && extraChanged) saveProjectSettings({ extraGuidance: extraDraft }) },
          }, t('action.save')),
        ),
      )
      const captureModeRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'captureMode' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.captureMode'), helpTip(t('settings.captureModeHint'))),
        ),
        h(SettingSegmented, {
          label: t('settings.captureMode'),
          value: captureMode,
          options: [
            { value: 'standard', label: t('settings.captureStandard') },
            { value: 'explicit', label: t('settings.captureExplicit') },
          ],
          onChange: (value) => { if (!busy && !projectBusy && captureMode !== value) saveProjectSettings({ captureMode: value }) },
        }),
      )
      const subagentModeRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'subagentMode' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.subagent'), helpTip(`${t('settings.subagentHint')} ${t(subagentMode === 'off'
            ? 'settings.subagentDescOff'
            : (subagentMode === 'inherit' ? 'settings.subagentDescInherit' : 'settings.subagentDescReadonly'))}`)),
        ),
        h(SettingSegmented, {
          label: t('settings.subagent'),
          value: subagentMode,
          options: [
            { value: 'readonly', label: t('settings.subagentReadonly') },
            { value: 'off', label: t('settings.subagentOff') },
            { value: 'inherit', label: t('settings.subagentInherit') },
          ],
          onChange: (value) => { if (!busy && subagentMode !== value) saveSettings({ subagentMode: value }) },
        }),
      )
      const tidyPresets = [
        { id: 'standard', icon: 'wrench', title: t('settings.tidyPresetStandard'), hint: t('settings.tidyPresetStandardHint') },
        { id: 'distill', icon: 'flow', title: t('settings.tidyPresetDistill'), hint: t('settings.tidyPresetDistillHint') },
        { id: 'slim', icon: 'flow', title: t('settings.tidyPresetSlim'), hint: t('settings.tidyPresetSlimHint') },
        { id: 'conflict', icon: 'alert', title: t('settings.tidyPresetConflict'), hint: t('settings.tidyPresetConflictHint') },
        { id: 'handoff', icon: 'book', title: t('settings.tidyPresetHandoff'), hint: t('settings.tidyPresetHandoffHint') },
      ]
      const tidyWorkspace = props.workspace || ''
      const smartCopied = tidyCopied === 'smart'
      const tidyFlowSteps = [
        ['judge', 'settings.tidyFlowJudge'],
        ['maintain', 'settings.tidyFlowMaintain'],
        ['verify', 'settings.tidyFlowVerify'],
        ['report', 'settings.tidyFlowReport'],
      ]
      const tidyEnabled = globalMode ? status.autoEvolve === true : projectAutoEvolve
      const tidySwitchDisabled = globalMode ? false : (!hasWorkspace || projectBusy)
      const tidyCopyCard = h('div', { className: 'fm-card fm-anim fm-tidy-card', id: 'fm-set-tidy', 'data-collapsed': tidyOpen ? 'false' : 'true' },
        h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setTidyOpen) },
          h('div', { className: 'fm-grow' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'wrench', size: 14 }), t('settings.tidyPrompt'), helpTip(t('settings.tidyPromptHint'))),
          ),
          h('span', {
            className: 'fm-badge fm-tidy-badge',
            'data-on': tidyEnabled ? 'true' : 'false',
          }, tidyEnabled ? t('settings.tidyStateOn') : t('settings.tidyStateOff')),
          cardFoldToggle('fm-set-tidy-body', tidyOpen, setTidyOpen),
        ),
        h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-tidy-body', open: tidyOpen, innerClass: 'fm-card-fold-inner' },
        toggleRow('tidyAutoEvolve',
          globalMode ? t('settings.tidySwitchGlobal') : t('settings.tidySwitchProject'),
          globalMode ? t('settings.tidySwitchHintGlobal') : t('settings.tidySwitchHintProject'),
          tidyEnabled,
          (value) => {
            if (globalMode) saveSettings({ autoEvolve: value })
            else if (hasWorkspace) saveProjectSettings({ autoEvolve: value })
          },
          tidySwitchDisabled,
        ),
        h('div', { className: 'fm-tidy-flow', 'aria-hidden': 'true' },
          ...tidyFlowSteps.map(([id, key], index) => [
            h('span', { key: id }, t(key)),
            index < tidyFlowSteps.length - 1 ? h('i', { key: `${id}-sep` }, '→') : null,
          ]).flat().filter(Boolean),
        ),
        h('div', { className: 'fm-tidy-primary' },
          h('div', { className: 'fm-tidy-info' },
            h('div', { className: 'fm-tidy-primary-title' },
              h(Icon, { name: 'spark', size: 13 }),
              h('span', null, t('settings.tidySmartTitle')),
              helpTip(t('settings.tidySmartHint')),
              h('span', { className: 'fm-tidy-recommend' }, t('settings.tidyRecommend')),
            ),
          ),
          h('button', {
            type: 'button',
            className: `fm-btn primary fm-tidy-btn fm-tidy-smart-btn${smartCopied ? ' done' : ''}`,
            'aria-label': `${t('settings.tidySmartTitle')} · ${smartCopied ? t('action.copied') : t('settings.tidySmartCopy')}`,
            onClick: async () => {
              const mode = await deliverPrompt(tidyPrompt(t, tidyWorkspace, [], memoryStyle))
              if (mode !== 'failed') {
                setTidyCopied('smart')
                if (await markTidyBaselineRequest(tidyWorkspace)) props.onTidyBaseline?.()
              }
            },
          }, h(Icon, { name: smartCopied ? 'check' : 'copy', size: 12 }), smartCopied ? t('action.copied') : t('settings.tidySmartCopy')),
        ),
        h('details', { className: 'fm-tidy-manual' },
          h('summary', { className: 'fm-tidy-manual-sum' },
            h(Icon, { name: 'down', size: 12 }),
            h('span', { className: 'fm-tidy-manual-title' }, t('settings.tidyManualTitle')),
            h('span', { className: 'fm-tidy-manual-count' }, t('settings.tidyPresetCount', { count: tidyPresets.length })),
            helpTip(t('settings.tidyManualHint')),
          ),
          h('div', { className: 'fm-tidy-list' },
            ...tidyPresets.map((preset) => {
              const copied = tidyCopied === preset.id
              return h('div', { className: 'fm-tidy-row', key: preset.id },
                h('div', { className: 'fm-tidy-info' },
                  h('div', { className: 'fm-tidy-title' }, h(Icon, { name: preset.icon, size: 12 }), preset.title, helpTip(preset.hint)),
                ),
                h('button', {
                  type: 'button',
                  className: `fm-btn ghost fm-tidy-btn${copied ? ' done' : ''}`,
                  'aria-label': `${preset.title} · ${copied ? t('action.copied') : t('action.copy')}`,
                  onClick: async () => {
                    const mode = await deliverPrompt(tidyPresetPrompt(t, preset.id, tidyWorkspace, memoryStyle))
                    if (mode !== 'failed') {
                      setTidyCopied(preset.id)
                      if (await markTidyBaselineRequest(tidyWorkspace)) props.onTidyBaseline?.()
                    }
                  },
                }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }), copied ? t('action.copied') : t('action.copy')),
              )
            }),
          ),
        ),
        ),
      )
      const projectSettingsCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim fm-project-settings', id: 'fm-set-project', 'data-collapsed': projectSettingsOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setProjectSettingsOpen) },
              h('div', { className: 'fm-grow' },
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), t('settings.projectSettings'), helpTip(t('settings.projectSettingsHint')), h('span', { className: 'fm-card-fold-summary' }, t(projectSettings.enabled === false ? 'settings.off' : 'settings.on'))),
              ),
              cardFoldToggle('fm-set-project-body', projectSettingsOpen, setProjectSettingsOpen),
            ),
            h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-project-body', open: projectSettingsOpen, innerClass: 'fm-card-fold-inner' },
            enabledRow,
            initializeRow,
            extensionTrustRow,
            sceneRow,
            customRow,
            typeof props.onLearning === 'function' && h('div', { className: 'fm-set-row' },
              h('div', { className: 'fm-grow' },
                h('div', { className: 'fm-set-label' }, t('learn.title'), helpTip(t('learn.linkHint'))),
              ),
              h('button', { type: 'button', className: 'fm-btn', onClick: props.onLearning },
                h(Icon, { name: 'spark', size: 14 }), t('learn.link'))),
            h('div', { className: 'fm-set-group', key: 'memory-personalization' }, t('settings.memoryPersonalization'), helpTip(t('settings.memoryPersonalizationHint'))),
            memoryLanguageRow,
            memoryStyleRow,
            extraGuidanceRow,
            captureModeRow,
            toggleRow('autoRecall', t('recall.title'), t('recall.hint'), projectSettings.autoRecall === true,
              (value) => saveProjectSettings({ autoRecall: value }), projectBusy),
            h(RecallPreview, { key: 'recall-' + props.workspace, t, buildParams: props.buildParams,
              aliases: projectSettings.recallAliases || '', save: saveProjectSettings, busy: projectBusy,
              active: projectSettings.enabled !== false && projectSettings.autoRecall === true && status.inject !== false }),
            h('div', { className: 'fm-set-group', key: 'decay' }, t('settings.decayGroup')),
            toggleRow('decayEnabled', t('settings.decayEnabled'), t('settings.decayHint'),
              decayEnabled,
              (value) => saveProjectSettings({ decayEnabled: value }),
              projectBusy,
            ),
            decayEnabled
              ? row('tidyReminderDays', t('settings.tidyReminderDays'), t('settings.tidyReminderDaysHint'),
                h(SettingSegmented, {
                  label: t('settings.tidyReminderDays'),
                  value: String(tidyReminderDays),
                  options: [0, 7, 10, 14, 30].map((value) => ({ value: String(value), label: t(`settings.tidyReminder.${value}`) })),
                  onChange: (value) => {
                    const next = Number(value)
                    if (!projectBusy && Number.isFinite(next) && next !== tidyReminderDays) saveProjectSettings({ tidyReminderDays: next })
                  },
                }),
              )
              : null,
            h('div', { className: 'fm-set-group', key: 'post-write-check' }, t('settings.postWriteGroup')),
            toggleRow('postWriteCheck', t('settings.postWriteCheck'), t('settings.postWriteCheckHint'),
              projectSettings.postWriteCheck === true,
              (value) => saveProjectSettings({ postWriteCheck: value }),
              projectBusy,
            ),
            h('div', { className: 'fm-set-group', key: 'danger' }, t('settings.dangerZone')),
            h(DeleteMemoryRow, { key: 'deleteMemory', t, onDelete: deleteProjectMemory }),
            ),
          )
        : h('div', { className: 'fm-card fm-anim fm-project-settings', id: 'fm-set-project' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), t('settings.projectSettings'), helpTip(t('settings.projectSettingsHint'))),
              ),
            ),
            h('p', { className: 'fm-card-sub' }, t('settings.projectSettingsNoProject')),
          )
      const projectHabitsCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim fm-project-habits', key: 'projectHabits', id: 'fm-set-project-habits', 'data-collapsed': projectHabitsOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setProjectHabitsOpen) },
              h('div', { className: 'fm-grow' },
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('settings.projectHabits'), helpTip(`${t('settings.projectHabitsHint')} ${t('settings.projectEvolveMovedHint')}`)),
              ),
              h('span', { className: 'fm-badge' }, projectHabitState),
              cardFoldToggle('fm-set-project-habits-body', projectHabitsOpen, setProjectHabitsOpen),
            ),
            h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-project-habits-body', open: projectHabitsOpen, innerClass: 'fm-card-fold-inner' },
            toggleRow('projectAutoHabits', t('settings.projectAutoHabits'), t('settings.projectAutoHabitsHint'),
              projectAutoHabits,
              (value) => saveProjectSettings({ autoHabits: value }),
              projectBusy,
            ),
            h('div', { className: 'fm-set-row', key: 'projectMemoryLimit' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.projectMemoryLimit'), helpTip(t('settings.projectMemoryLimitHint'))),
                h('div', { className: 'fm-preset-row' },
                  ...memoryLimitPresets.map((value) => h('button', {
                    key: value,
                    type: 'button',
                    className: `fm-preset${projectMemoryLimit === value ? ' on' : ''}`,
                    disabled: busy || projectBusy,
                    onClick: () => { if (!busy && !projectBusy && projectMemoryLimit !== value) saveProjectSettings({ memoryLimitChars: value }) },
                  }, value === 0 ? t('settings.unlimited') : String(value))),
                ),
              ),
              h('div', { className: 'fm-budget' },
                h('input', {
                  key: `project-memory-limit-${projectMemoryLimit}`,
                  type: 'number',
                  className: 'fm-input fm-num',
                  min: 0,
                  max: 100000,
                  step: 1000,
                  defaultValue: String(projectMemoryLimit),
                  disabled: busy || projectBusy,
                  'aria-label': t('settings.projectMemoryLimit'),
                  onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
                  onBlur: (event) => {
                    if (busy || projectBusy) return
                    const raw = Number(event?.target?.value)
                    const next = Number.isFinite(raw) ? Math.max(0, Math.min(100000, Math.round(raw))) : projectMemoryLimit
                    if (next !== projectMemoryLimit) saveProjectSettings({ memoryLimitChars: next })
                    else if (event?.target) event.target.value = String(next)
                  },
                }),
                h('span', { className: 'fm-budget-unit' }, t('settings.charsUnit')),
              ),
            ),
            h('div', { className: 'fm-habit-line' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, t('settings.projectHabitsPathHint')),
            ),
            h(HabitsManager, {
              t,
              scope: 'project',
              buildParams: props.buildParams,
              onChanged: props.onHabitsChanged,
            }),
            ),
          )
        : null
      const appearanceCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim', id: 'fm-set-project-appearance', key: 'appearance', 'data-collapsed': appearanceOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setAppearanceOpen) },
              h('div', { className: 'fm-grow' },
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance'), helpTip(props.subtitle || t('settings.subtitle')), h('span', { className: 'fm-card-fold-summary' }, `${t(globalUi.theme === 'light' ? 'settings.themeLight' : globalUi.theme === 'dark' ? 'settings.themeDark' : 'settings.themeAuto')} · ${t(globalUi.density === 'compact' ? 'settings.densityCompact' : 'settings.densityComfortable')}`)),
                h('div', { className: 'fm-prefs-scope', title: props.workspace }, t('settings.prefsScope'), h('span', { className: 'fm-prefs-path' }, props.workspace)),
              ),
              cardFoldToggle('fm-set-project-appearance-body', appearanceOpen, setAppearanceOpen),
            ),
            h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-project-appearance-body', open: appearanceOpen, innerClass: 'fm-card-fold-inner' },
            row('defaultTab', t('settings.defaultTab'), t('settings.defaultTabHint'),
              h(SettingSegmented, {
                label: t('settings.defaultTab'),
                value: prefs.defaultTab,
                options: [
                  { value: 'overview', label: t('tab.overview') },
                  { value: 'tree', label: t('tab.tree') },
                ],
                onChange: (value) => update({ defaultTab: value }),
              }),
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
            h('div', { className: 'fm-theme-jump-row' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.themeGlobalJump'), helpTip(t('settings.themeGlobalJumpHint'))),
                h('div', { className: 'fm-set-hint' }, t('settings.themeGlobalJumpHint')),
              ),
              typeof props.onOpenGlobalAppearance === 'function' ? h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-theme-jump-btn',
                onClick: () => props.onOpenGlobalAppearance(),
              }, h(Icon, { name: 'spark', size: 12 }), t('settings.themeGlobalJumpAction'), h(Icon, { name: 'chevron', size: 12 })) : null,
            ),
            ),
          )
        : h('div', { className: 'fm-card fm-anim', id: 'fm-set-project-appearance', key: 'appearance' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance'), helpTip(props.subtitle || t('settings.subtitle'))),
              ),
            ),
            h('p', { className: 'fm-card-sub' }, t('settings.prefsNoProject')),
          )
      const languageCard = h('div', { className: 'fm-card fm-anim fm-lang-card', id: 'fm-set-language', 'data-collapsed': languageOpen ? 'false' : 'true' },
        h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setLanguageOpen) },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'globe', size: 14 }), t('settings.language'), helpTip(t('settings.languageHint'))),
          ),
          cardFoldToggle('fm-set-language-body', languageOpen, setLanguageOpen),
        ),
        h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-language-body', open: languageOpen, innerClass: 'fm-card-fold-inner' },
        row('language', t('settings.languageLabel'), '',
          h(SettingSegmented, {
            label: t('settings.languageLabel'),
            value: uiLocale,
            options: [
              { value: 'auto', label: t('settings.languageAuto') },
              { value: 'zh', label: t('settings.languageZh') },
              { value: 'en', label: t('settings.languageEn') },
            ],
            onChange: (value) => changeUiLocale(value),
          }),
        ),
        ),
      )
      const lastStatusModeRef = useRef('text')
      const statusMinimal = globalStatusDisplay === 'minimal' || globalStatusDisplay === 'none'
      if (globalStatusDisplay !== 'status' && !statusMinimal) {
        lastStatusModeRef.current = globalStatusDisplay === 'both' || globalStatusDisplay === 'kaomoji' ? globalStatusDisplay : 'text'
      }
      const statusLinked = globalStatusDisplay === 'status'
      const statusTextOn = !statusLinked && !statusMinimal && (globalStatusDisplay === 'text' || globalStatusDisplay === 'both')
      const statusFaceOn = !statusLinked && !statusMinimal && (globalStatusDisplay === 'kaomoji' || globalStatusDisplay === 'both')
      const statusDisplayKey = statusMinimal
        ? 'settings.statusDisplayMinimal'
        : (globalStatusDisplay === 'kaomoji'
          ? 'settings.statusDisplayKaomoji'
          : (globalStatusDisplay === 'status'
            ? 'settings.statusDisplayStatus'
            : (globalStatusDisplay === 'both'
              ? 'settings.statusDisplayBoth'
              : 'settings.statusDisplayText')))
      const statusDescKey = statusMinimal
        ? 'settings.statusDisplayDescMinimal'
        : (globalStatusDisplay === 'kaomoji'
          ? 'settings.statusDisplayDescKaomoji'
          : (globalStatusDisplay === 'status'
            ? 'settings.statusDisplayDescStatus'
            : (globalStatusDisplay === 'both'
              ? 'settings.statusDisplayDescBoth'
              : 'settings.statusDisplayDescText')))
      const statusFromToggles = (textOn, faceOn) => (textOn && faceOn ? 'both' : (textOn ? 'text' : (faceOn ? 'kaomoji' : 'text')))
      const toggleStatusSwitch = (key) => {
        if (key === 'linked') {
          changeGlobalStatusDisplay(statusLinked ? (lastStatusModeRef.current || 'text') : 'status')
          return
        }
        if (key === 'minimal') {
          changeGlobalStatusDisplay(statusMinimal ? (lastStatusModeRef.current || 'text') : 'minimal')
          return
        }
        if (statusLinked || statusMinimal) return
        if (key === 'text') {
          if (statusTextOn && !statusFaceOn) return
          changeGlobalStatusDisplay(statusFromToggles(!statusTextOn, statusFaceOn))
        } else {
          if (statusFaceOn && !statusTextOn) return
          changeGlobalStatusDisplay(statusFromToggles(statusTextOn, !statusFaceOn))
        }
      }
      const statusSwitchItems = [
        ['text', 'settings.statusDisplayText', 'settings.statusSwitchTextHint', statusTextOn, statusLinked || statusMinimal],
        ['face', 'settings.statusDisplayKaomoji', 'settings.statusSwitchFaceHint', statusFaceOn, statusLinked || statusMinimal],
        ['linked', 'settings.statusDisplayStatus', 'settings.statusSwitchLinkedHint', statusLinked, false],
        ['minimal', 'settings.statusDisplayMinimal', 'settings.statusSwitchMinimalHint', statusMinimal, false],
      ]
      // 状态联动默认只显示文字，与右上角按钮一致；小脸是演示循环里偶尔跳出、再跳走。
      const statusPreviewCopies = ['text', 'kaomoji', 'both', 'status', 'minimal'].map((mode) => ({
        mode,
        text: t(mode === 'kaomoji'
          ? 'settings.statusDisplayDescKaomoji'
          : (mode === 'status'
            ? 'settings.statusDisplayDescStatus'
            : (mode === 'both'
              ? 'settings.statusDisplayDescBoth'
              : (mode === 'minimal' ? 'settings.statusDisplayDescMinimal' : 'settings.statusDisplayDescText')))),
      }))
      const statusDotLegendItems = [
        ['ready', 'settings.statusLegendReady'],
        ['writing', 'settings.statusLegendWriting'],
        ['success', 'settings.statusLegendSuccess'],
        ['failed', 'settings.statusLegendFailed'],
        ['missing', 'settings.statusLegendMissing'],
        ['empty', 'settings.statusLegendEmpty'],
        ['disabled', 'settings.statusLegendDisabled'],
      ]
      const statusButtonWidthValue = normalizeStatusButtonWidth(globalUi.statusButtonWidth)
      const statusPreviewStyle = {
        '--fm-hbtn-width': `${statusButtonWidthValue}px`,
        ...((globalStatusDisplay === 'status' || globalStatusDisplay === 'both') && /^#[0-9a-f]{6}$/i.test(globalBotColor)
          ? { '--fm-face-color': globalBotColor, '--fm-hbtn-accent': globalBotColor }
          : {}),
      }
      // 效率模式入口已移除；旧快照的恢复清理放在 readGlobalUiPrefs 中执行。
      const handleThemePresetExport = () => {
        const ok = downloadThemePreset(globalUi, prefs)
        setThemePresetNote(t(ok ? 'settings.themeExportDone' : 'settings.themeExportFailed'))
      }
      const handleThemePresetImport = async (event) => {
        const input = event?.target ?? null
        const file = input?.files?.[0] ?? null
        if (!file) return
        if (Number(file.size) > 64 * 1024) {
          setThemePresetNote(t('settings.themeImportTooLarge'))
          if (input) input.value = ''
          return
        }
        try {
          const parsed = parseThemePreset(await file.text())
          if (!parsed.ok) {
            setThemePresetNote(t('settings.themeImportInvalid'))
            return
          }
          const globalPatch = { ...parsed.globalPatch }
          if (globalPatch.fonts !== undefined) globalPatch.fonts = normalizeFontPrefs({ ...normalizeFontPrefs(globalUi.fonts), ...globalPatch.fonts })
          if (Object.keys(globalPatch).length > 0) updateGlobalUi(globalPatch)
          if (Object.keys(parsed.prefsPatch).length > 0) update(parsed.prefsPatch)
          setThemePresetNote(t('settings.themeImportDone'))
        } catch {
          setThemePresetNote(t('settings.themeImportInvalid'))
        } finally {
          if (input) input.value = ''
        }
      }
      const themePresetBox = h('div', { className: 'fm-theme-preset-row', key: 'themePreset' },
        h('div', { className: 'fm-theme-preset-actions' },
          h('button', {
            type: 'button',
            className: 'fm-btn ghost fm-theme-export-btn',
            onClick: handleThemePresetExport,
          }, h(Icon, { name: 'file', size: 12 }), t('settings.themeExport')),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost fm-theme-import-btn',
            title: t('settings.themePresetHint'),
            onClick: () => { const input = themeImportInputRef.current; if (input && typeof input.click === 'function') input.click() },
          }, h(Icon, { name: 'refresh', size: 12 }), h('span', null, t('settings.themeImport'))),
          h('span', { className: 'fm-theme-preset-note', role: 'status' }, themePresetNote),
        ),
        h('input', {
          ref: themeImportInputRef,
          type: 'file',
          accept: 'application/json,.json',
          className: 'fm-theme-import-input',
          tabIndex: -1,
          'aria-hidden': 'true',
          onChange: handleThemePresetImport,
        }),
      )
      const globalAppearanceCard = props.globalMode === true
        ? h('div', { className: 'fm-card fm-anim fm-status-card', id: 'fm-set-appearance', key: 'globalAppearance', 'data-collapsed': globalAppearanceOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setGlobalAppearanceOpen) },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'spark', size: 14 }), t('settings.globalAppearance'), helpTip(`${t('settings.globalAppearanceHint')} ${t('settings.prefsNoProject')}`)),
              ),
              h('span', { className: 'fm-badge' }, t(statusDisplayKey)),
              cardFoldToggle('fm-set-appearance-body', globalAppearanceOpen, setGlobalAppearanceOpen),
            ),
            h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-appearance-body', open: globalAppearanceOpen, innerClass: 'fm-card-fold-inner' },
            themePresetBox,
            themeRow(),
            glowRow(),
            bgLayerRow(),
            row('density', t('settings.density'), '',
              h(SettingSegmented, {
                label: t('settings.density'),
                value: globalUi.density,
                options: [
                  { value: 'comfortable', label: t('settings.densityComfortable') },
                  { value: 'compact', label: t('settings.densityCompact') },
                ],
                onChange: (value) => updateGlobalUi({ density: value }),
              }),
            ),
            h('div', { className: 'fm-set-row fm-set-row-col fm-accent-row', key: 'accent' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.accent')),
              ),
              h('div', { className: 'fm-accent-settings' },
                h('div', { className: 'fm-swatches', role: 'radiogroup', 'aria-label': t('settings.accent') },
                  ...accentOptions.map(([value, key]) => h('button', {
                    key: value,
                    type: 'button',
                    role: 'radio',
                    'aria-checked': globalUi.accent === value ? 'true' : 'false',
                    'data-swatch': value,
                    className: `fm-swatch${globalUi.accent === value ? ' on' : ''}`,
                    onClick: () => updateGlobalUi({ accent: value }),
                  }, h('span', { className: 'fm-swatch-dot', 'aria-hidden': 'true' }), t(key))),
                  h('label', {
                    className: `fm-swatch fm-swatch-custom${globalUi.accent === 'custom' ? ' on' : ''}`,
                    title: t('settings.accentCustom'),
                  },
                    h('input', {
                      type: 'color',
                      value: accentCustomHex,
                      'aria-label': t('settings.accentCustom'),
                      onChange: (event) => updateGlobalUi({ accent: 'custom', accentCustom: normalizeAccentCustom(event?.target?.value) || accentCustomHex }),
                    }),
                    h('span', { className: 'fm-swatch-dot', 'aria-hidden': 'true', style: { background: accentCustomHex } }),
                    t('settings.accentCustom'),
                  ),
                ),
                h('div', {
                  className: `fm-contrast-readout${accentContrastPass ? ' is-pass' : ' is-warn'}`,
                  role: 'status',
                  title: t('settings.accentContrastHint'),
                }, h(Icon, { name: accentContrastPass ? 'check' : 'alert', size: 12 }),
                t('settings.accentContrast', { ratio: accentContrast.toFixed(1), theme: t(contrastTheme === 'dark' ? 'settings.themeDark' : 'settings.themeLight') })),
              ),
            ),
            h('div', { className: 'fm-motion-section', key: 'motionSection' },
              h('div', { className: 'fm-motion-head' },
                h('div', { className: 'fm-set-label' }, t('settings.motion'), helpTip(t('settings.motionHint'))),
                h(SettingSegmented, {
                  label: t('settings.motion'),
                  value: globalUi.motion,
                  options: [
                    { value: 'full', label: t('settings.motionFull') },
                    { value: 'reduced', label: t('settings.motionReduced') },
                  ],
                  onChange: (value) => updateGlobalUi({ motion: value }),
                }),
              ),
              h('div', { className: 'fm-motion-grid' },
                ...motionRows.map(([key, labelKey]) => h('div', {
                  key,
                  className: `fm-motion-item${motionDetail ? '' : ' is-disabled'}`,
                },
                  h('span', { className: 'fm-motion-item-label' }, t(labelKey)),
                  h('button', {
                    type: 'button',
                    role: 'switch',
                    className: 'fm-switch',
                    'aria-checked': globalUi[key] ? 'true' : 'false',
                    'aria-label': t(labelKey),
                    disabled: !motionDetail || busy,
                    onClick: () => { if (motionDetail && !busy) updateGlobalUi({ [key]: !globalUi[key] }) },
                  }),
                )),
              ),
              motionDetail ? null : h('div', { className: 'fm-set-hint fm-motion-disabled-hint' }, t('settings.motionDisabledHint')),
            ),
            fontRow('ui', 'settings.fontUi', 'settings.fontUiHint'),
            fontRow('body', 'settings.fontBody', 'settings.fontBodyHint'),
            fontRow('code', 'settings.fontCode', 'settings.fontCodeHint'),
            soundRow(),
            h('div', { className: 'fm-status-block', key: 'statusDisplay', 'data-mode': statusMinimal ? 'minimal' : globalStatusDisplay },
              h('div', { className: 'fm-set-label fm-status-title' }, t('settings.statusDisplay'), helpTip(t('settings.statusDisplayHint'))),
              h(SettingSegmented, {
                label: t('settings.statusDisplay'),
                value: statusMinimal ? 'minimal' : globalStatusDisplay,
                options: [
                  { value: 'text', label: t('settings.statusDisplayText') },
                  { value: 'kaomoji', label: t('settings.statusDisplayKaomoji') },
                  { value: 'both', label: t('settings.statusDisplayBoth') },
                  { value: 'status', label: t('settings.statusDisplayStatus') },
                  { value: 'minimal', label: t('settings.statusDisplayMinimal') },
                ],
                onChange: (value) => changeGlobalStatusDisplay(value),
              }),
            h('div', { className: 'fm-status-showcase', 'data-mode': statusMinimal ? 'minimal' : globalStatusDisplay },
              h('span', {
                className: 'fm-status-preview-pill fm-hbtn-liquid-host',
                'data-liquid-fill': 'false',
                'data-botcolor': (globalStatusDisplay === 'status' || globalStatusDisplay === 'both') ? globalBotColor : undefined,
                style: statusPreviewStyle,
              },
                h('span', { className: 'fm-hbtn-dot', 'data-state': 'ready', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-status-preview-label' },
                  globalStatusDisplay === 'text'
                    ? h('span', { key: 'preview-text', className: 'fm-status-preview-label-in' }, t('tab.memory'))
                    : (globalStatusDisplay === 'both'
                      ? [
                        h('span', { key: 'preview-both-text', className: 'fm-status-preview-label-in fm-status-preview-both-text' }, t('tab.memory')),
                        h('span', { key: 'preview-both-face', className: 'fm-status-preview-face' },
                          h(BotFace, {
                            state: 'idle',
                            size: 22,
                            variant: 'header',
                            follow: false,
                            appearance: { animate: false, color: globalBotColor },
                            bubble: false,
                          }),
                        ),
                      ]
                      : (globalStatusDisplay === 'kaomoji'
                        ? h(BotFace, {
                          key: 'preview-face',
                          state: 'idle',
                          size: 22,
                          variant: 'header',
                          follow: false,
                          appearance: { animate: false, color: globalBotColor },
                          bubble: false,
                        })
                        : (globalStatusDisplay === 'status'
                          ? [
                            h('span', { key: 'preview-demo-face', className: 'fm-status-demo-face', 'aria-hidden': 'true' },
                              h(BotFace, {
                                state: 'idle',
                                size: 22,
                                variant: 'header-bar',
                                follow: false,
                                appearance: { animate: false, color: globalBotColor },
                                bubble: false,
                              }),
                            ),
                            h('span', { key: 'preview-demo-text', className: 'fm-status-preview-label-in' }, t('tab.memory')),
                          ]
                          : null))),
                ),
                statusMinimal ? null : h(Icon, { name: 'down', size: 11 }),
              ),
              h('div', { className: 'fm-status-preview-copy' },
                h('div', { className: 'fm-status-preview-title' }, t('settings.statusPreview'), helpTip(statusPreviewCopies.find((item) => item.mode === globalStatusDisplay)?.text || '')),
              ),
            ),
            h('div', { className: `fm-status-width-wrap${statusMinimal ? ' is-collapsed' : ''}`, 'aria-hidden': statusMinimal ? 'true' : undefined },
              h('div', { className: 'fm-status-width-row' },
                h('label', { className: 'fm-set-label', htmlFor: 'fm-status-width' }, t('settings.statusButtonWidth')),
                h('input', {
                  id: 'fm-status-width',
                  type: 'range',
                  className: 'fm-status-width-slider',
                  min: STATUS_BUTTON_WIDTH.min,
                  max: STATUS_BUTTON_WIDTH.max,
                  step: STATUS_BUTTON_WIDTH.step,
                  value: statusButtonWidthValue,
                  tabIndex: statusMinimal ? -1 : undefined,
                  'aria-label': t('settings.statusButtonWidth'),
                  onChange: (event) => updateGlobalUi({ statusButtonWidth: normalizeStatusButtonWidth(event.target.value) }),
                }),
                h('span', { className: 'fm-status-width-val' }, `${statusButtonWidthValue}px`),
              ),
            ),
            h('div', { className: 'fm-status-dot-legend', role: 'list', 'aria-label': t('settings.statusDotLegend') },
              ...statusDotLegendItems.map(([state, labelKey]) => h('span', { className: 'fm-dot-legend-item', role: 'listitem', key: state },
                h('span', { className: 'fm-hbtn-dot', 'data-state': state, 'aria-hidden': 'true' }),
                t(labelKey),
              )),
            ),
            ),
            ),
          )
        : null
      const botStudioCard = props.globalMode === true
        ? h('div', { className: 'fm-card fm-anim fm-bot-studio-card', id: 'fm-set-bot', key: 'botStudio', 'data-collapsed': botStudioOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setBotStudioOpen) },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'face', size: 14 }), t('settings.botStudio'), helpTip(t('settings.botStudioHint'))),
              ),
              h('div', { className: 'fm-bot-card-actions' },
                foldToggleButton(t, 'fm-bot-studio-body', botStudioOpen, () => setBotStudioOpen(open => !open), 'fm-bot-collapse'),
                h('button', {
                  type: 'button',
                  className: 'fm-btn ghost fm-bot-reset',
                  disabled: busy,
                  onClick: async () => {
                    if (status.xiaoyuanTool && !await saveSettings({ xiaoyuanTool: false, xiaoyuanOutfit: false })) return
                    closeYuanAudio()
                    updateGlobalUi({ bot: botFaceDefaultPrefs() })
                  },
                }, h(Icon, { name: 'refresh', size: 12 }), t('settings.botReset')),
              ),
            ),
            h(FoldBody, { className: 'fm-bot-studio-fold', id: 'fm-bot-studio-body', open: botStudioOpen, innerClass: 'fm-bot-studio' },
              h('div', { className: 'fm-bot-stage' },
                h('button', {
                  type: 'button',
                  className: 'fm-bot-stage-face',
                  'aria-label': t('settings.botStagePoke'),
                  disabled: botPrefs.poke === false,
                  onClick: event => {
                    const target = event.currentTarget
                    if (event.target === target) target.querySelector?.('.fm-bot-face')?.click()
                  },
                },
                  h(BotFace, { state: stageState, size: 42, variant: 'preview' }),
                ),
                h('div', { className: 'fm-bot-stage-info' },
                  h('div', { className: 'fm-bot-stage-copy' },
                    h('div', { className: 'fm-bot-stage-name' }, t('settings.botStageName'), helpTip(t('settings.botStageHint'))),
                  ),
                  h('div', { className: 'fm-bot-stage-states' },
                    ...[['idle', 'state.ready'], ['writing', 'state.writing'], ['success', 'state.success']].map(([state, labelKey]) => h('button', {
                      key: `stage-${state}`,
                      type: 'button',
                      className: `fm-bot-stage-state${stageState === state ? ' is-active' : ''}`,
                      'aria-pressed': stageState === state ? 'true' : 'false',
                      'aria-label': t('settings.botStagePreviewState', { state: t(labelKey) }),
                      title: t(labelKey),
                      onClick: () => previewStageState(state),
                    }, h(BotFace, { state, size: 19, variant: 'inline', follow: false, appearance: { animate: false } }))),
                  ),
                ),
              ),
              h('div', { className: 'fm-bot-controls' },
                h('div', { className: 'fm-bot-tabs-row' },
                  h('div', {
                    className: 'fm-bot-tabs',
                    role: 'tablist',
                    'aria-label': t('settings.botStudio'),
                    style: { '--fm-bot-tab-index': currentBotTabIndex },
                  },
                    botTabs.length > 1
                      ? h('span', { className: 'fm-bot-tab-ind', 'aria-hidden': 'true' })
                      : null,
                    ...botTabs.map(([id, icon, titleKey]) => h('button', {
                      key: `bot-tab-${id}`,
                      type: 'button',
                      role: 'tab',
                      id: `fm-bot-tab-${id}`,
                      className: 'fm-bot-tab',
                      'data-tab-key': `bot:${id}`,
                      'data-bot-tab': id,
                      'aria-selected': currentBotTab === id ? 'true' : 'false',
                      'aria-controls': `fm-bot-panel-${id}`,
                      tabIndex: currentBotTab === id ? 0 : -1,
                      onClick: () => chooseBotTab(id, botTabs.map(([itemId]) => itemId)),
                      onKeyDown: tabKeyDown(botTabs.map(([itemId]) => `bot:${itemId}`), `bot:${currentBotTab}`, (nextKey) => chooseBotTab(nextKey.slice(4), botTabs.map(([itemId]) => itemId))),
                    }, h(Icon, { name: icon, size: 12 }), h('span', null, t(titleKey)))),
                  ),
                  helpTip(t((botTabs.find(([id]) => id === currentBotTab) || botTabs[0])[3])),
                ),
                botSection([
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-shapes', titleKey: 'settings.botGroupShapes', hintKey: 'settings.botGroupShapesHint', summary: botShapeSummary, t, helpTip, Icon }, [
                  h('div', { className: 'fm-bot-shapes', role: 'radiogroup', 'aria-label': t('settings.botGroupShapes') },
                    ...botShapeOptions.map(([value, labelKey, descKey]) => {
                      const selected = botShapeValue === value
                      return h('button', {
                        key: `shape-${value}`,
                        type: 'button',
                        role: 'radio',
                        className: `fm-bot-shape-option${selected ? ' on' : ''}`,
                        'aria-checked': selected ? 'true' : 'false',
                        'aria-label': t(labelKey),
                        title: `${t(labelKey)} · ${t(descKey)}`,
                        onClick: () => { if (!selected) setBotPrefs({ shape: value }) },
                      },
                        h('span', { className: 'fm-bot-shape-preview', 'data-shape': value },
                          h(BotFace, {
                            state: 'idle',
                            size: 32,
                            variant: 'inline',
                            follow: false,
                            smart: false,
                            bubble: false,
                            appearance: { animate: false, shape: value, color: globalBotColor, ink: botInkValue, outfit: 'none', bubble: false },
                          }),
                        ),
                        h('span', { className: 'fm-bot-shape-name' }, t(labelKey)),
                      )
                    }),
                  ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-colors', titleKey: 'settings.botGroupColors', summary: botColorSummary, t, helpTip, Icon }, [
                botField('settings.botColor', 'settings.botColorHint',
                  h('div', { className: 'fm-bot-color-row' },
                    h('div', { className: 'fm-bot-colors', role: 'radiogroup', 'aria-label': t('settings.botColor') },
                      ...visibleBotColorOptions.map(([value, labelKey]) => h('button', {
                        key: `color-${value}`,
                        type: 'button',
                        role: 'radio',
                        className: 'fm-bot-color',
                        title: t(labelKey),
                        'aria-checked': botPrefs.color === value ? 'true' : 'false',
                        'aria-label': t(labelKey),
                        onClick: () => { if (botPrefs.color !== value) setBotPrefs({ color: value }) },
                      },
                        h('span', { className: 'fm-bot-color-dot', 'data-botcolor': value, 'aria-hidden': 'true' }),
                      )),
                      h('label', {
                        className: `fm-bot-color fm-bot-color-picker${isCustomHex ? ' is-active' : ''}`,
                        title: t('settings.botColorCustom'),
                        'aria-label': t('settings.botColorCustom'),
                      },
                        h('input', {
                          type: 'color',
                          value: globalBotColor.startsWith('#') ? globalBotColor : '#5574f2',
                          'aria-label': t('settings.botColorCustom'),
                          onChange: (event) => {
                            const value = String(event?.target?.value || '')
                            if (/^#[0-9a-f]{6}$/i.test(value) && botPrefs.color !== value) setBotPrefs({ color: value })
                          },
                        }),
                        h('span', { className: 'fm-bot-color-dot fm-bot-color-dot-custom', 'aria-hidden': 'true', style: { background: globalBotColor.startsWith('#') ? globalBotColor : 'conic-gradient(#ff4d6d,#ffb703,#4cd964,#4d9bff,#b26bff,#ff4d6d)' } }),
                      ),
                    ),
                    h('div', { className: 'fm-bot-more-colors' },
                      h(SelectMenu, { t,
                        id: 'bot-more-colors',
                        label: t('settings.botColorMore'),
                        value: moreColorSelectValue,
                        options: botMoreColorOptions,
                        onChange: (next) => {
                          if (typeof next === 'string' && next !== '' && botPrefs.color !== next) setBotPrefs({ color: next })
                        },
                      }),
                    ),
                  ),
                ),
                botField('settings.botInk', 'settings.botInkHint',
                  h('div', { className: 'fm-bot-select-box' },
                    h(SelectMenu, { t,
                      id: 'bot-ink',
                      label: t('settings.botInk'),
                      value: botInkValue,
                      options: selectInlineOptions(botInkOptions),
                      onChange: (next) => setBotPrefs({ ink: botFaceNormalizeInk(next) }),
                    }),
                  ),
                ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-outfit-body', titleKey: 'settings.botGroupOutfit', hintKey: 'settings.botGroupOutfitHint', summary: botOutfitSummary, t, helpTip, Icon }, [
                  h('div', { className: 'fm-bot-outfits', role: 'radiogroup', 'aria-label': t('settings.botGroupOutfit') },
                    ...botOutfitOptions.map(([value, labelKey, descKey, tint]) => {
                      const selected = botOutfitValue === value
                      return h('button', {
                        key: `outfit-${value}`,
                        type: 'button',
                        role: 'radio',
                        className: `fm-bot-outfit-option${selected ? ' on' : ''}`,
                        'aria-checked': selected ? 'true' : 'false',
                        'aria-label': t(labelKey),
                        title: `${t(labelKey)} · ${t(descKey)}`,
                        'data-outfit': value,
                        onClick: () => { if (!selected) setBotPrefs({ outfit: botFaceNormalizeOutfit(value) }) },
                      },
                        h('span', { className: 'fm-bot-outfit-preview', 'data-outfit': value, style: { '--fm-outfit-tint': tint } },
                          h(BotFace, {
                            state: 'idle',
                            size: 36,
                            variant: 'inline',
                            follow: false,
                            smart: false,
                            bubble: false,
                            appearance: { animate: false, outfit: value, shape: botShapeValue, color: globalBotColor, ink: botInkValue, bubble: false },
                          }),
                        ),
                        h('span', { className: 'fm-bot-outfit-copy' },
                          h('span', { className: 'fm-bot-outfit-name' }, t(labelKey)),
                          h('span', { className: 'fm-bot-outfit-desc' }, t(descKey)),
                        ),
                      )
                    }),
                  ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-features', titleKey: 'settings.botGroupFeatures', summary: botDetailSummary, t, helpTip, Icon }, [
                h('div', { className: 'fm-bot-features-layout' },
                  h('div', { className: 'fm-bot-features-left' },
                    botField('settings.botDetailMode', 'settings.botDetailModeHint',
                      h('div', { className: 'fm-bot-detail-modes', role: 'radiogroup', 'aria-label': t('settings.botDetailMode') },
                        ...botDetailModeOptions.map(([value, labelKey]) => {
                          const selected = botDetailModeValue === value
                          const detailOn = value !== 'none'
                          return h('button', {
                            key: `detail-${value}`,
                            type: 'button',
                            role: 'radio',
                            className: `fm-bot-detail-option${selected ? ' on' : ''}`,
                            'aria-checked': selected ? 'true' : 'false',
                            'aria-label': t(labelKey),
                            title: t(labelKey),
                            onClick: () => {
                              if (!selected) setBotPrefs({ detailMode: botFaceNormalizeDetailMode(value, true), detail: detailOn, detailRev: BOT_FACE_DETAIL_REV })
                            },
                          },
                            h('span', { className: 'fm-bot-detail-preview', 'aria-hidden': 'true' },
                              h(BotFace, {
                                state: 'idle',
                                size: 34,
                                variant: 'inline',
                                follow: false,
                                smart: false,
                                bubble: false,
                                appearance: { animate: false, bubble: false, detail: detailOn, detailMode: value, detailRev: BOT_FACE_DETAIL_REV },
                              }),
                            ),
                            h('span', { className: 'fm-bot-detail-name' }, t(labelKey)),
                          )
                        }),
                      ),
                    ),
                  ),
                  h('div', { className: 'fm-bot-features-right' },
                    botField('settings.botMorph', 'settings.botMorphHint',
                      h(SettingSegmented, {
                        label: t('settings.botMorph'),
                        value: botMorphValue,
                        options: botMorphOptions.map(([value, labelKey]) => ({ value, label: t(labelKey) })),
                        onChange: (next) => setBotPrefs({ morph: botFaceNormalizeMorph(next) }),
                      }),
                    ),
                    botField('settings.botFaceAct', 'settings.botFaceActHint',
                      h(SettingSegmented, {
                        label: t('settings.botFaceAct'),
                        value: botFaceActValue,
                        options: botFaceActOptions.map(([value, labelKey]) => ({ value, label: t(labelKey) })),
                        onChange: (next) => setBotPrefs({ faceAct: botFaceNormalizeFaceAct(next) }),
                      }),
                    ),
                  ),
                  h('div', { className: 'fm-bot-features-bottom' },
                    botField('settings.botPupil', 'settings.botPupilHint',
                      h('div', { className: 'fm-bot-select-box' },
                        h(SelectMenu, { t,
                          id: 'bot-pupil',
                          label: t('settings.botPupil'),
                          value: botPupilValue,
                          options: selectInlineOptions(botPupilOptions),
                          disabled: !pupilEnabled,
                          onChange: (next) => setBotPrefs({ pupil: botFaceNormalizePupil(next) }),
                        }),
                      ),
                    ),
                    botField('settings.botPupilColor', 'settings.botPupilColorHint',
                      h('div', { className: 'fm-bot-select-box' },
                        h(SelectMenu, { t,
                          id: 'bot-pupil-color',
                          label: t('settings.botPupilColor'),
                          value: botPupilColorValue,
                          options: selectInlineOptions(botPupilColorOptions),
                          disabled: !pupilEnabled,
                          onChange: (next) => setBotPrefs({ pupilColor: botFaceNormalizePupilColor(next) }),
                        }),
                      ),
                    ),
                  ),
                ),
                ]),
                ], { className: 'fm-bot-section fm-bot-section-pair', hidden: currentBotTab !== 'appearance', 'data-dir': botTabDir, id: 'fm-bot-panel-appearance', role: 'tabpanel', 'aria-labelledby': 'fm-bot-tab-appearance' }),
                botSection([
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-behavior', titleKey: 'settings.botGroupBehavior', hintKey: 'settings.botBehaviorHint', summary: botBehaviorSummary, t, helpTip, Icon }, [
                  h('div', { className: 'fm-bot-behavior-grid' },
                    ...botBehaviorOptions.map(([key, labelKey, hintKey]) => {
                      const checked = botPrefs[key] !== false
                      const disabled = key !== 'animate' && key !== 'poke' && botPrefs.animate === false
                      return h('div', {
                        key: `behavior-${key}`,
                        className: 'fm-bot-behavior-item',
                        'data-disabled': disabled ? 'true' : 'false',
                      },
                      h('div', { className: 'fm-bot-field-head' },
                        h('span', { className: 'fm-bot-field-label' }, t(labelKey), helpTip(t(hintKey))),
                        h('button', {
                          type: 'button',
                          role: 'switch',
                          className: 'fm-switch',
                          'aria-checked': checked ? 'true' : 'false',
                          'aria-label': t(labelKey),
                          disabled: disabled || undefined,
                          onClick: () => { if (!disabled) setBotPrefs({ [key]: !checked }) },
                        }),
                      ),
                      )
                    }),
                  ),
                ]),
                h(YuanSoundControls, { prefs: botPrefs, t, save: setBotPrefs }),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-placements', titleKey: 'settings.botPlacements', hintKey: 'settings.botPlacementsHint', summary: botPlacementSummary, t, helpTip, Icon }, [
                  h('div', { className: 'fm-bot-placement-grid' },
                    ...botPlacementOptions.map(([key, labelKey]) => {
                      const checked = botPrefs[key] !== false
                      return h('button', {
                        key: `placement-${key}`,
                        type: 'button',
                        role: 'switch',
                        className: 'fm-bot-placement',
                        'aria-checked': checked ? 'true' : 'false',
                        'aria-label': t(labelKey),
                        onClick: () => setBotPrefs({ [key]: !checked }),
                      },
                      h('span', null, t(labelKey)),
                      h('span', { className: 'fm-bot-placement-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'check', size: 11 })),
                      )
                    }),
                  ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-ai', titleKey: 'settings.botGroupAiCall', hintKey: 'settings.botGroupAiCallHint', summary: botAiSummary, t, helpTip, Icon }, [
                  botToggleRow('settings.botAiCall', 'settings.botAiCallHint', botAiOn, () => allowBotAi(!botAiOn), busy || (!botAiOn && (!status.tools || status.readOnlyTools)), 'fm-bot-toggle-ai'),
                  botToggleRow('settings.botAiOutfit', 'settings.botAiOutfitHint', botAiOutfitOn, () => allowBotAi(true, !botAiOutfitOn), busy || !botAiOn || !status.tools || status.readOnlyTools),
                ]),
                ], { hidden: currentBotTab !== 'behavior', 'data-dir': botTabDir, id: 'fm-bot-panel-behavior', role: 'tabpanel', 'aria-labelledby': 'fm-bot-tab-behavior' }),
                botSection([
                botToggleRow('settings.botBubble', 'settings.botBubbleHint', bubbleOn, () => setBotPrefs({ bubble: !bubbleOn }), false, 'fm-bot-toggle-master'),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-bubble-style', titleKey: 'settings.botGroupStyleLink', hintKey: 'settings.botBubbleStyleHint', summary: bubbleStyleSummary, t, helpTip, Icon }, [
                botField('settings.botBubbleStyle', null,
                  h('div', { className: 'fm-bubble-style-grid', role: 'radiogroup', 'aria-label': t('settings.botBubbleStyle') },
                    ...botBubbleStyleOptions.map(([value, labelKey]) => {
                      const active = bubbleStyleValue === value
                      return h('button', {
                        key: value,
                        type: 'button',
                        role: 'radio',
                        'aria-checked': active ? 'true' : 'false',
                        className: `fm-bubble-style-card${active ? ' is-active' : ''}`,
                        onClick: () => setBotPrefs({ bubbleStyle: botFaceNormalizeBubbleStyle(value) }),
                      },
                        h('span', { className: 'fm-bubble-style-stage', 'aria-hidden': 'true' },
                          h('span', {
                            className: `fm-bot-bubble fm-bubble-style-sample${value === 'minimal' ? ' is-tag' : ''}`,
                            'data-bubble-style': value,
                            'data-bubble-pos': 'top',
                            'data-bubble-size': 'medium',
                            'data-mood': 'lively',
                          }, h('span', { className: 'fm-bot-bubble-text' }, t(labelKey))),
                        ),
                        h('span', { className: 'fm-bubble-style-name' }, t(labelKey)),
                      )
                    }),
                  ),
                  true,
                ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-bubble-display', titleKey: 'settings.botGroupBubbleDisplay', summary: bubbleDisplaySummary, t, helpTip, Icon }, [
                  botField('settings.botBubbleAuto', 'settings.botBubbleAutoHint',
                  h('button', {
                    type: 'button',
                    role: 'switch',
                    className: `fm-lit-toggle${bubbleAutoOn ? ' is-on' : ''}`,
                    'aria-checked': bubbleAutoOn ? 'true' : 'false',
                    'aria-label': t('settings.botBubbleAuto'),
                    disabled: !bubbleOn || undefined,
                    onClick: () => { if (bubbleOn) setBotPrefs({ bubbleAuto: !bubbleAutoOn }) },
                  }, h('span', { className: 'fm-lit-dot', 'aria-hidden': 'true' }), t(bubbleAutoOn ? 'settings.on' : 'settings.off')),
                ),
                botToggleRow('settings.botBubbleDodge', 'settings.botBubbleDodgeHint', bubbleDodgeOn, () => setBotPrefs({ bubbleDodge: !bubbleDodgeOn }), !bubbleOn),
                  botField('settings.botBubblePos', 'settings.botBubblePosHint',
                    h('div', { className: 'fm-bot-select-box' },
                      h(SelectMenu, { t,
                        id: 'bot-bubble-pos',
                        label: t('settings.botBubblePos'),
                        value: bubblePosValue,
                        options: selectInlineOptions(botBubblePosOptions),
                        disabled: !bubbleOn,
                        onChange: (next) => setBotPrefs({ bubblePos: botFaceNormalizeBubblePos(next) }),
                      }),
                    ),
                  ),
                  botField('settings.botBubbleSize', 'settings.botBubbleSizeHint',
                    h('div', { className: 'fm-bot-select-box' },
                      h(SelectMenu, { t,
                        id: 'bot-bubble-size',
                        label: t('settings.botBubbleSize'),
                        value: bubbleSizeValue,
                        options: selectInlineOptions(botBubbleSizeOptions),
                        disabled: !bubbleOn,
                        onChange: (next) => setBotPrefs({ bubbleSize: botFaceNormalizeBubbleSize(next) }),
                      }),
                    ),
                  ),
                  botField('settings.botBubbleTempo', 'settings.botBubbleTempoHint',
                    h('div', {
                      className: 'fm-lit-options',
                      role: 'radiogroup',
                      'aria-label': t('settings.botBubbleTempo'),
                      style: {
                        '--fm-lit-index': Math.max(0, botBubbleTempoOptions.findIndex(([value]) => value === bubbleTempoValue)),
                        '--fm-lit-count': Math.max(1, botBubbleTempoOptions.length),
                      },
                    },
                      h('span', { className: 'fm-lit-ind', 'aria-hidden': 'true' }),
                      ...botBubbleTempoOptions.map(([value, labelKey]) => h('button', {
                        key: `tempo-${value}`,
                        type: 'button',
                        role: 'radio',
                        className: `fm-lit-btn${bubbleTempoValue === value ? ' is-on' : ''}`,
                        'aria-checked': bubbleTempoValue === value ? 'true' : 'false',
                        disabled: !bubbleOn || undefined,
                        onClick: () => { if (bubbleOn && bubbleTempoValue !== value) setBotPrefs({ bubbleTempo: botFaceNormalizeBubbleTempo(value) }) },
                      }, t(labelKey))),
                    ),
                    true,
                  ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-mood', titleKey: 'settings.botBubbleMood', hintKey: 'settings.botBubbleMoodHint', summary: bubbleMoodSummary, t, helpTip, Icon }, [
                  h('div', {
                    className: 'fm-bot-mood-grid',
                    role: 'radiogroup',
                    'aria-label': t('settings.botBubbleMood'),
                    'data-disabled': bubbleOn ? 'false' : 'true',
                  },
                  ...botMoodOptions.map(([value, labelKey]) => h('button', {
                    key: `mood-${value}`,
                    type: 'button',
                    role: 'radio',
                    className: 'fm-bot-mood',
                    'aria-checked': bubbleMoodValue === value ? 'true' : 'false',
                    'aria-label': t(labelKey),
                    disabled: !bubbleOn || undefined,
                    onClick: () => { if (bubbleOn && bubbleMoodValue !== value) setBotPrefs({ bubbleMood: value }) },
                  },
                  h('span', { className: 'fm-bot-mood-dot', 'data-mood': value, 'aria-hidden': 'true' }),
                  h('span', null, t(labelKey)),
                  )),
                  ),
                ]),
                h(BotFoldGroup, { scope: foldScope, id: 'fm-bot-fold-model', titleKey: 'settings.botBubbleModel', hintKey: 'settings.botBubbleModelHint', summary: bubbleModelSummary, t, helpTip, Icon }, [
                  h('div', { className: 'fm-bot-model-box' },
                    h(SelectMenu, { t,
                      id: 'bot-bubble-model',
                      label: t('settings.botBubbleModel'),
                      value: bubbleModelValue,
                      options: bubbleModelOptions,
                      disabled: !bubbleOn,
                      onChange: (next) => setBotPrefs({ bubbleModel: botFaceNormalizeBubbleModel(next) }),
                    }),
                    h('span', { className: 'fm-bot-model-status', 'data-ok': bubbleModelValue === 'preset' ? 'true' : (bubbleModels.available ? 'true' : 'false') }, bubbleModelStatus),
                  ),
                ]),
                ], {
                  hidden: currentBotTab !== 'bubble',
                  'data-dir': botTabDir,
                  id: 'fm-bot-panel-bubble',
                  role: 'tabpanel',
                  'aria-labelledby': 'fm-bot-tab-bubble',
                  'data-disabled': bubbleOn ? 'false' : 'true',
                }),
              ),
            ),
          )
        : null
      const supportQrs = [
        { key: 'wechat', src: REWARD_QR_WECHAT_DATA_URL, label: t('settings.supportWechat'), alt: t('settings.supportWechatAlt') },
        { key: 'alipay', src: REWARD_QR_ALIPAY_DATA_URL, label: t('settings.supportAlipay'), alt: t('settings.supportAlipayAlt') },
      ]
      const supportCard = h('details', { className: 'fm-support', key: 'support' },
        h('summary', { className: 'fm-support-summary' },
          h('span', { className: 'fm-support-heart', 'aria-hidden': 'true' }, h(Icon, { name: 'heart', size: 13 })),
          h('span', { className: 'fm-support-label' }, t('settings.support')),
          h('span', { className: 'fm-support-arrow', 'aria-hidden': 'true' }, h(Icon, { name: 'chevron', size: 12 })),
        ),
        h('div', { className: 'fm-support-panel' },
          h('div', { className: 'fm-support-glow', 'aria-hidden': 'true' }),
          h('div', { className: 'fm-support-text' },
            h('div', { className: 'fm-support-title' }, t('settings.supportTitle')),
            h('div', { className: 'fm-support-desc' }, t('settings.supportDesc')),
          ),
          h('div', { className: 'fm-support-qrs' }, supportQrs.map((item) => h('div', { className: 'fm-support-qr-box', key: item.key },
            typeof item.src === 'string' && item.src !== ''
              ? h('img', { className: 'fm-support-qr', src: item.src, alt: item.alt, width: 112, height: 112, loading: 'lazy' })
              : h('div', { className: 'fm-support-qr fm-support-qr-empty', role: 'img', 'aria-label': item.alt }, item.alt),
            h('div', { className: 'fm-support-qr-cap' },
              h('span', { className: `fm-support-qr-dot fm-support-qr-dot-${item.key}`, 'aria-hidden': 'true' }),
              item.label,
            ),
          ))),
        ),
      )
      const updatesCard = globalMode ? h(UpdatesCard, { t, uiLocale }) : null
      const starCard = h('div', { className: 'fm-card fm-anim fm-star-card', key: 'star' },
            h('div', { className: 'fm-star-main' },
              h('span', { className: 'fm-star-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'star', size: 15 })),
              h('div', { className: 'fm-star-copy' },
                h('div', { className: 'fm-star-title' }, t('settings.starTitle')),
                h('div', { className: 'fm-star-desc' }, t('settings.starDesc')),
              ),
            ),
            h('a', {
              className: 'fm-btn primary fm-star-btn',
              href: GITHUB_REPO_URL,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
              h(Icon, { name: 'star', size: 12 }),
              h('span', null, t('settings.starAction')),
            ),
          )
      // 全局用户习惯独立成整块卡片；插件基础、检索增强与习惯分成各自完整、可继续扩展的区块。
      const globalRulesCard = globalMode && globalRulesState !== null
        ? h(RulesCard, {
          key: 'globalRules',
          t,
          scope: 'global',
          rules: globalRulesState,
          onSaved: () => request(`${API}/overview`, 8000).then((data) => { if (data && data.rules) setGlobalRules(data.rules) }).catch(() => {}),
        })
        : null
      const globalHabitsCard = globalMode
        ? h('div', { className: 'fm-card fm-anim fm-global-habits-card', id: 'fm-set-habits', key: 'globalHabits', 'data-collapsed': globalHabitsOpen ? 'false' : 'true' },
            h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setGlobalHabitsOpen) },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('settings.habits'), helpTip(t('settings.habitsHint'))),
              ),
              h('span', { className: 'fm-badge' }, habitState),
              cardFoldToggle('fm-set-habits-body', globalHabitsOpen, setGlobalHabitsOpen),
            ),
            h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-habits-body', open: globalHabitsOpen, innerClass: 'fm-card-fold-inner' },
            toggleRow('autoHabits', t('settings.autoHabits'), t('settings.autoHabitsHint'),
              on(status.autoHabits),
              (value) => saveSettings({ autoHabits: value }),
            ),
            h('div', { className: 'fm-habit-line' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, t('settings.habitsPathHint')),
            ),
            h(HabitsManager, { t, scope: 'global', onChanged: props.onHabitsChanged }),
            ),
          )
        : null
      const rawEmbeddingMode = ['local', 'openai', 'off', 'auto', 'ollama'].includes(status.embeddingMode) ? status.embeddingMode : 'local'
      const embeddingMode = rawEmbeddingMode === 'auto' || rawEmbeddingMode === 'ollama' ? 'local' : rawEmbeddingMode
      const rerankMode = ['off', 'openai', 'dashscope'].includes(status.rerankMode) ? status.rerankMode : 'off'
      const retrievalLinks = {
        embedDocs: 'https://help.aliyun.com/zh/model-studio/embedding-interfaces-compatible-with-openai',
        apiKeyDocs: 'https://help.aliyun.com/zh/model-studio/get-api-key',
        rerankDocs: 'https://help.aliyun.com/zh/model-studio/text-rerank-api',
        qwenEmbedUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        qwenRerankUrl: 'https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank',
      }
      const readDomInput = (id) => {
        try {
          const el = typeof document !== 'undefined' ? document.getElementById(id) : null
          return el && typeof el.value === 'string' ? el.value.trim() : ''
        } catch { return '' }
      }
      const fillOfficialUrl = (key, inputId, value) => {
        if (busy) return
        try {
          const el = typeof document !== 'undefined' ? document.getElementById(inputId) : null
          if (el) el.value = value
        } catch { /* DOM 不可用时仍保存配置 */ }
        saveSettings({ [key]: value })
      }
      const setupLocalModel = async () => {
        if (typeof request !== 'function' || typeof API !== 'string' || busy) return
        const currentUrl = readDomInput('fm-retrieval-ollama-url') || status.ollamaUrl || 'http://127.0.0.1:11434'
        const model = 'qwen3-embedding:0.6b'
        setRetrievalModels((prev) => ({ ...prev, localSetup: { loading: true, ok: true, models: [], message: t('settings.retrievalDeploying') } }))
        try {
          const data = await request(`${API}/retrieval-models`, 500000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ target: 'embedding', source: 'local', action: 'localSetup', baseUrl: currentUrl, model }),
          })
          const ok = data?.ok !== false
          setRetrievalModels((prev) => ({
            ...prev,
            localSetup: { loading: false, ok, models: [], message: typeof data?.message === 'string' ? data.message : (ok ? t('settings.retrievalDeployDone') : t('error.network')) },
            ...(ok ? { embedding: { loading: false, ok: true, models: Array.isArray(data?.models) && data.models.length > 0 ? data.models : [model], message: t('settings.retrievalDeployDone') } } : {}),
          }))
          if (ok) saveSettings({ embeddingMode: 'local', ollamaUrl: currentUrl, embeddingModel: typeof data?.model === 'string' && data.model !== '' ? data.model : model })
        } catch (error) {
          setRetrievalModels((prev) => ({
            ...prev,
            localSetup: { loading: false, ok: false, models: [], message: error?.message || t('error.network') },
          }))
        }
      }
      const fetchRetrievalModels = async (target) => {
        if (typeof request !== 'function' || typeof API !== 'string') return
        const state = retrievalModels[target]
        if (state?.loading) return
        const source = target === 'rerank' ? rerankMode : embeddingMode
        const baseId = target === 'rerank'
          ? 'fm-retrieval-rerank-base'
          : (embeddingMode === 'local' ? 'fm-retrieval-ollama-url' : (embeddingMode === 'openai' ? 'fm-retrieval-embedding-base' : ''))
        const keyId = target === 'rerank' ? 'fm-retrieval-rerank-key' : 'fm-retrieval-embedding-key'
        setRetrievalModels((prev) => ({ ...prev, [target]: { loading: true, ok: true, models: [], message: '' } }))
        try {
          const data = await request(`${API}/retrieval-models`, 12000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              target,
              source,
              baseUrl: baseId === '' ? '' : readDomInput(baseId),
              apiKey: keyId === '' ? '' : readDomInput(keyId),
            }),
          })
          const models = Array.isArray(data?.models) ? data.models.filter((name) => typeof name === 'string' && name.trim() !== '') : []
          setRetrievalModels((prev) => ({
            ...prev,
            [target]: {
              loading: false,
              ok: data?.ok !== false,
              models,
              message: typeof data?.message === 'string' ? data.message : (data?.ok === false ? t('error.network') : ''),
            },
          }))
        } catch (error) {
          setRetrievalModels((prev) => ({
            ...prev,
            [target]: { loading: false, ok: false, models: [], message: error?.message || t('error.network') },
          }))
        }
      }
      const fieldSettingRow = (key, label, hint, control) => h('div', { className: 'fm-set-row fm-set-row-col fm-set-field-row', key },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, label, hint ? helpTip(hint) : null),
        ),
        control,
      )
      const textSettingRow = (key, label, hint, value, placeholder, type = 'text', extra = null, inputId = '') => {
        const input = h('input', {
          id: inputId || undefined,
          key: `${key}-${value ?? ''}`,
          type,
          className: 'fm-input fm-retrieval-input',
          defaultValue: typeof value === 'string' ? value : '',
          placeholder: placeholder || '',
          disabled: busy,
          'aria-label': label,
          onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
          onBlur: (event) => {
            if (busy) return
            const next = String(event?.target?.value ?? '').trim()
            if (next !== (value ?? '')) saveSettings({ [key]: next })
          },
        })
        return fieldSettingRow(key, label, hint, extra
          ? h('div', { className: 'fm-retrieval-control' }, input, h('div', { className: 'fm-retrieval-extra' }, ...(Array.isArray(extra) ? extra : [extra])))
          : input)
      }
      const secretSettingRow = (key, isSet, label, hint, placeholder, extra = null, inputId = '') => {
        const input = h('input', {
          id: inputId || undefined,
          key: `${key}-${isSet ? 'set' : 'empty'}`,
          type: 'password',
          autoComplete: 'off',
          className: 'fm-input fm-retrieval-input',
          defaultValue: '',
          placeholder: isSet ? t('settings.keySaved') : placeholder,
          disabled: busy,
          'aria-label': label,
          onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
          onBlur: (event) => {
            if (busy) return
            const next = String(event?.target?.value ?? '').trim()
            if (next !== '') saveSettings({ [key]: next })
          },
        })
        return fieldSettingRow(key, label, hint, extra
          ? h('div', { className: 'fm-retrieval-control' }, input, h('div', { className: 'fm-retrieval-extra' }, ...(Array.isArray(extra) ? extra : [extra])))
          : input)
      }
      const modelSettingRow = (target, key, label, hint, value, placeholder) => {
        const state = retrievalModels[target] ?? { loading: false, ok: true, models: [], message: '' }
        const current = typeof value === 'string' ? value : ''
        const models = Array.isArray(state.models) ? state.models : []
        const modelOptions = [
          ['', t('settings.retrievalPickPlaceholder')],
          ...models.map((name) => [name, name]),
          ...(current !== '' && !models.includes(current) ? [[current, current]] : []),
        ]
        return fieldSettingRow(key, label, hint, h('div', { className: 'fm-retrieval-control' },
          h('div', { className: 'fm-retrieval-model-row' },
            h('input', {
              id: `fm-retrieval-${target}-model`,
              key: `${key}-${value ?? ''}`,
              type: 'text',
              className: 'fm-input fm-retrieval-input',
              defaultValue: current,
              placeholder: placeholder || '',
              disabled: busy,
              'aria-label': label,
              onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
              onBlur: (event) => {
                if (busy) return
                const next = String(event?.target?.value ?? '').trim()
                if (next !== current) saveSettings({ [key]: next })
              },
            }),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-retrieval-fetch',
              disabled: state.loading === true,
              onMouseDown: (event) => { event?.preventDefault?.() }, // 保留输入框焦点，避免失焦保存阻塞点击
              onClick: () => { void fetchRetrievalModels(target) },
            }, state.loading === true ? t('settings.retrievalFetching') : t('settings.retrievalFetchModels')),
          ),
          models.length > 0
            ? h('div', { className: 'fm-retrieval-picked' },
                h('span', { className: 'fm-retrieval-picked-label' }, `${t('settings.retrievalPickModel')} · ${models.length}`),
                h('div', { className: 'fm-retrieval-select' },
                  h(SelectMenu, { t,
                    id: `retrieval-${target}-model-picker`,
                    label: t('settings.retrievalPickModel'),
                    value: current,
                    options: modelOptions,
                    searchable: true,
                    searchPlaceholder: t('settings.retrievalSearchModel'),
                    emptyText: t('settings.retrievalNoModel'),
                    onChange: (next) => { if (!busy && typeof next === 'string' && next !== '' && next !== current) saveSettings({ [key]: next }) },
                  }),
                ),
              )
            : null,
          state.message !== ''
            ? h('div', { className: `fm-retrieval-fetch-msg${state.ok === false ? ' is-error' : ''}`, 'aria-live': 'polite' }, state.message)
            : null,
        ))
      }
      const externalLink = (href, label, key) => h('a', {
        key,
        className: 'fm-retrieval-link',
        href,
        target: '_blank',
        rel: 'noopener noreferrer',
      }, label)
      // 总开关独立持久化：「语义召回来源」切到关闭时不应连带关掉整个检索增强设置页。
      const ragEnabled = typeof status.ragEnabled === 'boolean'
        ? status.ragEnabled
        : (embeddingMode !== 'off' || rerankMode !== 'off')
      const retrievalCard = h('div', { className: 'fm-card fm-anim fm-retrieval-card', key: 'retrieval', id: 'fm-set-retrieval', 'data-collapsed': retrievalOpen ? 'false' : 'true' },
        h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setRetrievalOpen) },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('settings.retrieval'), helpTip(t('settings.retrievalHint'))),
          ),
          cardFoldToggle('fm-set-retrieval-body', retrievalOpen, setRetrievalOpen),
        ),
        h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-retrieval-body', open: retrievalOpen, innerClass: 'fm-card-fold-inner' },
        toggleRow('ragEnabled', t('settings.ragEnabled'), t('settings.ragEnabledHint'), ragEnabled, (value) => {
          if (value) {
            const patch = { ragEnabled: true }
            if (embeddingMode === 'off' && rerankMode === 'off') patch.embeddingMode = 'local'
            saveSettings(patch)
          } else {
            saveSettings({ ragEnabled: false })
          }
        }),
        !ragEnabled
          ? h('p', { className: 'fm-retrieval-note' }, t('settings.retrievalOffDesc'))
          : h('div', { className: 'fm-retrieval-tabs' },
          h(SettingSegmented, {
            label: t('settings.retrieval'),
            value: retrievalTab,
            options: [
              { value: 'embedding', label: t('settings.embeddingTitle') },
              { value: 'rerank', label: t('settings.rerankTitle') },
            ],
            onChange: (value) => { if (value === 'embedding' || value === 'rerank') setRetrievalTab(value) },
          }),
        ),
        !ragEnabled ? null : h('div', { className: 'fm-retrieval-groups', 'data-tab': retrievalTab },
          retrievalTab === 'embedding'
            ? h('section', { className: 'fm-retrieval-group', key: 'embedding' },
            h('div', { className: 'fm-retrieval-group-head' },
              h('div', { className: 'fm-retrieval-group-title' }, h(Icon, { name: 'flow', size: 13 }), t('settings.embeddingTitle'), helpTip(t('settings.embeddingDesc'))),
              h('span', { className: 'fm-badge' }, embeddingMode === 'off' ? t('settings.embeddingOff') : t('settings.retrievalHybrid')),
            ),
            h('div', { className: 'fm-set-row fm-set-row-col', key: 'embeddingMode' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.embeddingMode'), helpTip(t('settings.embeddingModeHint'))),
              ),
              h(SettingSegmented, {
                label: t('settings.embeddingMode'),
                value: embeddingMode,
                options: [
                  { value: 'local', label: t('settings.embeddingLocal') },
                  { value: 'openai', label: t('settings.embeddingOpenai') },
                  { value: 'off', label: t('settings.embeddingOff') },
                ],
                onChange: (value) => {
                  if (busy || embeddingMode === value) return
                  setRetrievalModels((prev) => ({ ...prev, embedding: { loading: false, ok: true, models: [], message: '' } }))
                  saveSettings({ embeddingMode: value })
                },
              }),
            ),
            embeddingMode === 'local'
              ? h('div', { className: 'fm-retrieval-local', key: 'localSetup' },
                textSettingRow('ollamaUrl', t('settings.ollamaUrl'), t('settings.ollamaUrlHint'), status.ollamaUrl ?? 'http://127.0.0.1:11434', 'http://127.0.0.1:11434', 'url', null, 'fm-retrieval-ollama-url'),
                h('div', { className: 'fm-retrieval-local-actions' },
                  h('button', {
                    type: 'button',
                    className: 'fm-btn ghost fm-retrieval-fetch',
                    disabled: busy || retrievalModels.localSetup?.loading === true,
                    onMouseDown: (event) => { event?.preventDefault?.() },
                    onClick: () => { void setupLocalModel() },
                  }, retrievalModels.localSetup?.loading === true ? t('settings.retrievalDeploying') : t('settings.retrievalDeploy')),
                  helpTip(t('settings.retrievalDeployHint')),
                ),
                typeof retrievalModels.localSetup?.message === 'string' && retrievalModels.localSetup.message !== ''
                  ? h('div', { className: `fm-retrieval-fetch-msg${retrievalModels.localSetup.ok === false ? ' is-error' : ''}`, 'aria-live': 'polite' }, retrievalModels.localSetup.message)
                  : null,
              )
              : null,
            embeddingMode === 'openai'
              ? textSettingRow('embeddingBaseUrl', t('settings.embeddingBaseUrl'), t('settings.embeddingBaseUrlHint'), status.embeddingBaseUrl ?? '', retrievalLinks.qwenEmbedUrl, 'url', [
                  h('button', {
                    key: 'fill-embed',
                    type: 'button',
                    className: 'fm-retrieval-link-btn',
                    onMouseDown: (event) => { event?.preventDefault?.() },
                    onClick: () => fillOfficialUrl('embeddingBaseUrl', 'fm-retrieval-embedding-base', retrievalLinks.qwenEmbedUrl),
                  }, t('settings.retrievalFillQwen')),
                  externalLink(retrievalLinks.embedDocs, t('settings.retrievalDocsEmbedding'), 'embed-docs'),
                ], 'fm-retrieval-embedding-base')
              : null,
            embeddingMode !== 'off'
              ? modelSettingRow('embedding', 'embeddingModel', t('settings.embeddingModel'), t('settings.embeddingModelHint'), status.embeddingModel ?? '', embeddingMode === 'openai' ? 'text-embedding-v4' : t('settings.modelAutoPlaceholder'))
              : null,
            embeddingMode === 'openai'
              ? secretSettingRow('embeddingApiKey', status.embeddingApiKeySet === true, t('settings.embeddingApiKey'), t('settings.retrievalKeyHint'), 'sk-...', [externalLink(retrievalLinks.apiKeyDocs, t('settings.retrievalDocsApiKey'), 'embed-key-docs')], 'fm-retrieval-embedding-key')
              : null,
            embeddingMode === 'off'
              ? h('p', { className: 'fm-retrieval-note' }, t('settings.retrievalOffDesc'))
              : null,
          )
          : h('section', { className: 'fm-retrieval-group', key: 'rerank' },
            h('div', { className: 'fm-retrieval-group-head' },
              h('div', { className: 'fm-retrieval-group-title' }, h(Icon, { name: 'sliders', size: 13 }), t('settings.rerankTitle'), helpTip(t('settings.rerankDesc'))),
              h('span', { className: 'fm-badge' }, rerankMode === 'off' ? t('settings.embeddingOff') : (rerankMode === 'dashscope' ? t('settings.rerankDashscope') : t('settings.rerankOpenai'))),
            ),
            h('div', { className: 'fm-set-row fm-set-row-col', key: 'rerankMode' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.rerankMode'), helpTip(`${t('settings.rerankModeHint')} ${rerankMode === 'dashscope' ? t('settings.rerankDashscopeDesc') : (rerankMode === 'openai' ? t('settings.rerankOpenaiDesc') : '')}`)),
              ),
              h(SettingSegmented, {
                label: t('settings.rerankMode'),
                value: rerankMode,
                options: [
                  { value: 'off', label: t('settings.embeddingOff') },
                  { value: 'dashscope', label: t('settings.rerankDashscope') },
                  { value: 'openai', label: t('settings.rerankOpenai') },
                ],
                onChange: (value) => {
                  if (busy || rerankMode === value) return
                  setRetrievalModels((prev) => ({ ...prev, rerank: { loading: false, ok: true, models: [], message: '' } }))
                  saveSettings({ rerankMode: value })
                },
              }),
            ),
                        rerankMode !== 'off'
              ? textSettingRow('rerankBaseUrl', t('settings.rerankBaseUrl'), t('settings.rerankBaseUrlHint'), status.rerankBaseUrl ?? '', rerankMode === 'dashscope' ? retrievalLinks.qwenRerankUrl : 'http://127.0.0.1:8012/v1/rerank', 'url', rerankMode === 'dashscope' ? [
                  h('button', {
                    key: 'fill-rerank',
                    type: 'button',
                    className: 'fm-retrieval-link-btn',
                    onMouseDown: (event) => { event?.preventDefault?.() },
                    onClick: () => fillOfficialUrl('rerankBaseUrl', 'fm-retrieval-rerank-base', retrievalLinks.qwenRerankUrl),
                  }, t('settings.retrievalFillQwen')),
                  externalLink(retrievalLinks.rerankDocs, t('settings.retrievalDocsRerank'), 'rerank-docs'),
                ] : [externalLink(retrievalLinks.rerankDocs, t('settings.retrievalDocsRerank'), 'rerank-docs-compatible')], 'fm-retrieval-rerank-base')
              : null,
            rerankMode !== 'off'
              ? modelSettingRow('rerank', 'rerankModel', t('settings.rerankModel'), t('settings.rerankModelHint'), status.rerankModel ?? '', rerankMode === 'dashscope' ? 'qwen3-rerank' : 'Qwen3-Reranker-0.6B')
              : null,
            rerankMode !== 'off'
              ? secretSettingRow('rerankApiKey', status.rerankApiKeySet === true, t('settings.rerankApiKey'), t('settings.retrievalKeyHint'), rerankMode === 'dashscope' ? 'sk-...' : t('settings.keyOptionalPlaceholder'), [externalLink(retrievalLinks.apiKeyDocs, t('settings.retrievalDocsApiKey'), 'rerank-key-docs')], 'fm-retrieval-rerank-key')
              : null,
          ),
        ),
        ),
      )
      const pluginCard = h('div', { className: 'fm-card fm-anim', key: 'plugin', id: 'fm-set-plugin', 'data-collapsed': pluginOpen ? 'false' : 'true' },
        h('div', { className: 'fm-card-head fm-fold-head', onClick: foldHeadClick(setPluginOpen) },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('settings.plugin'), helpTip(t('settings.pluginHint'))),
          ),
          cardFoldToggle('fm-set-plugin-body', pluginOpen, setPluginOpen),
        ),
        h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-plugin-body', open: pluginOpen, innerClass: 'fm-card-fold-inner' },
        toggleRow('inject', t('settings.inject'), t('settings.injectHint'),
          on(status.inject),
          (value) => saveSettings({ inject: value }),
        ),
        toggleRow('tools', t('settings.tools'), t('settings.toolsHint'),
          on(status.tools),
          (value) => saveSettings({ tools: value }),
        ),
        toggleRow('readOnlyTools', t('settings.readOnlyTools'), t('settings.readOnlyToolsHint'),
          on(status.readOnlyTools), value => saveSettings({ readOnlyTools: value }), !status.tools),
        toggleRow('settingsTool', t('settings.settingsTool'), t('settings.settingsToolHint'),
          on(status.settingsTool), value => saveSettings({ settingsTool: value }), !status.tools || status.readOnlyTools),
        budgetRow,
        subagentModeRow,
        h('div', { className: 'fm-setting-msg' }, t('settings.enabledHint')),
        ),
      )
      const configBackupCard = globalMode
        ? h(ConfigBackupCard, { t, status, saveSettings, busy, notify: typeof props.onNotify === 'function' ? props.onNotify : null,
          open: configOpen, onToggle: () => setConfigOpen(value => !value), foldToggle: foldToggleButton })
        : null
      const scrollToSettingsSection = (id, event) => {
        event?.preventDefault?.()
        setActiveSection(id)
        suppressSpyUntilRef.current = Date.now() + 760
        const root = event?.currentTarget?.closest?.('.fm-root')
        const target = root && typeof root.querySelector === 'function' ? root.querySelector(`#${id}`) : null
        if (!target || typeof target.scrollIntoView !== 'function') return
        let reduced = false
        try {
          reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        } catch { /* 无法读取媒体查询时使用平滑滚动 */ }
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
        if (flashTimerRef.current !== null) {
          clearTimeout(flashTimerRef.current)
          flashTimerRef.current = null
        }
        if (flashTargetRef.current && flashTargetRef.current !== target && flashTargetRef.current.classList) {
          flashTargetRef.current.classList.remove('fm-set-flash')
        }
        if (target.classList && typeof target.classList.add === 'function') {
          target.classList.remove('fm-set-flash')
          void target.offsetWidth
          target.classList.add('fm-set-flash')
          flashTargetRef.current = target
          flashTimerRef.current = setTimeout(() => {
            flashTimerRef.current = null
            target.classList.remove('fm-set-flash')
            if (flashTargetRef.current === target) flashTargetRef.current = null
          }, 1250)
        }
      }
      const renderSettingsNav = (items) => h(SettingsNavBar, {
        label: t('settings.sectionNav'),
        active: activeSection,
        items: items.map(([id, icon, labelKey]) => h('button', {
          key: id,
          type: 'button',
          className: 'fm-set-nav-link',
          'data-target': id,
          'data-active': activeSection === id ? 'true' : 'false',
          'aria-current': activeSection === id ? 'true' : undefined,
          onClick: (event) => scrollToSettingsSection(id, event),
        }, h(Icon, { name: icon, size: 12 }), h('span', null, t(labelKey)))),
      })
      const globalSectionNav = globalMode
        ? renderSettingsNav([
          ['fm-set-appearance', 'spark', 'settings.globalAppearance'],
          ['fm-set-bot', 'face', 'settings.botStudio'],
          ['fm-set-language', 'globe', 'settings.language'],
          ['fm-set-plugin', 'shield', 'settings.plugin'],
          ['fm-set-config', 'file', 'config.nav'],
          ['fm-set-retrieval', 'flow', 'settings.retrieval'],
          ['fm-set-habits', 'flow', 'settings.habits'],
          ['fm-set-tidy', 'wrench', 'settings.tidyPrompt'],
        ])
        : null
      const settingsNav = globalMode
        ? globalSectionNav
        : (hasWorkspace
          ? renderSettingsNav([
            ['fm-set-project', 'book', 'settings.projectSettings'],
            ['fm-set-project-habits', 'flow', 'settings.projectHabits'],
            ['fm-set-language', 'globe', 'settings.language'],
            ['fm-set-project-appearance', 'sliders', 'settings.appearance'],
            ['fm-set-tidy', 'wrench', 'settings.tidyPrompt'],
            ['fm-set-plugin', 'shield', 'settings.plugin'],
            ['fm-set-retrieval', 'flow', 'settings.retrieval'],
          ])
          : null)
      const projectSettingsCards = globalMode
        ? []
        : [projectSettingsCard, projectHabitsCard, languageCard, appearanceCard, tidyCopyCard, projectCard].filter(Boolean)
      const settingsActions = h('div', { className: 'fm-set-actions', key: 'actions' },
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
      )
      return h('div', { className: 'fm-settings', ref: settingsRef },
        updatesCard,
        settingsNav,
        globalMode
          ? [
            globalAppearanceCard,
            botStudioCard,
            h('div', { className: 'fm-set-section', key: 'globalGeneral' },
              h('div', { className: 'fm-set-section-label' }, t('settings.groupGeneral')),
              h(SettingsPair, { cards: [languageCard, configBackupCard] }),
              pluginCard,
            ),
            h('div', { className: 'fm-set-section', key: 'globalMemory' },
              h('div', { className: 'fm-set-section-label' }, t('settings.groupMemory')),
              retrievalCard,
              h(SettingsPair, { cards: [globalHabitsCard, tidyCopyCard] }),
              globalRulesCard,
            ),
          ]
          : [
            h('div', { className: 'fm-set-section', key: 'projectCore' },
              h('div', { className: 'fm-set-section-label' }, t('settings.groupProject')),
              h(BalancedSettingsMasonry, {
                key: 'projectMasonry',
                cards: [projectSettingsCard, projectHabitsCard, appearanceCard, languageCard, tidyCopyCard, projectCard].filter(Boolean),
                measureKey: `${props.workspace ?? ''}:${projectSettingsCards.length}`,
              }),
            ),
            h('div', { className: 'fm-set-section', key: 'projectExtensions' },
              h('div', { className: 'fm-set-section-label' }, t('settings.groupExtensions')),
              h('div', { className: 'fm-settings-stack' }, pluginCard, retrievalCard),
            ),
          ],
        settingsActions,
        starCard,
        supportCard,
      )
    }


    function RecallPreview({ t, buildParams, active, aliases, save, busy }) {
      const [draft, setDraft] = useState(aliases)
      const dirty = draft.trim() !== aliases
      const [question, setQuestion] = useState('')
      const [data, setData] = useState(null)
      const [pending, setPending] = useState(false)
      const seq = useRef(0)
      useEffect(() => {
        if (!busy) setDraft(aliases)
        seq.current++
        setPending(false)
        setData(null)
      }, [aliases])
      useEffect(() => () => { seq.current++ }, [])
      const run = async (event) => {
        event.preventDefault()
        if (busy || dirty || pending || !question.trim()) return
        const id = ++seq.current
        setPending(true)
        setData(null)
        try {
          const result = await request(API + '/search' + buildParams(), 8000, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ previewRecall: true, query: question }),
          })
          if (id === seq.current) setData(result)
        } catch {
          if (id === seq.current) setData({ failed: true })
        } finally {
          if (id === seq.current) setPending(false)
        }
      }
      const [aliasOpen, setAliasOpen] = useStoredOpen('recall:aliases', false)
      return h('form', { onSubmit: run, className: 'fm-recall-preview' },
        h('div', { className: 'fm-recall-fold', 'data-collapsed': aliasOpen ? 'false' : 'true' },
          h('button', {
            type: 'button',
            className: 'fm-recall-fold-head',
            'aria-expanded': aliasOpen ? 'true' : 'false',
            onClick: () => setAliasOpen((value) => !value),
          },
            h('span', { className: 'fm-recall-fold-title' }, t('recall.aliases'), fmHelpTip(t('recall.aliasHint'))),
            h(Icon, { name: 'down', size: 12, className: `fm-recall-fold-arrow${aliasOpen ? ' is-open' : ''}` }),
          ),
          h(FoldBody, { className: 'fm-recall-fold-body', open: aliasOpen, innerClass: 'fm-recall-fold-inner' },
            h('textarea', { className: 'fm-input fm-textarea', rows: 3, maxLength: 2000, value: draft,
              disabled: busy, 'aria-label': t('recall.aliases'), placeholder: t('recall.aliasExample'),
              onChange: (e) => { setDraft(e.target.value); setData(null); seq.current++; setPending(false) } }),
            h('div', { className: 'fm-recall-fold-actions' },
              h('button', { type: 'button', className: 'fm-btn', disabled: busy || !dirty,
                onClick: async () => { if (await save({ recallAliases: draft.trim() })) setDraft(draft.trim()) } }, t('recall.save')),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy || !dirty,
                onClick: () => setDraft(aliases) }, t('action.cancel')),
            ),
          ),
        ),
        h('div', { className: 'fm-recall-controls' },
          h('input', { type: 'text', className: 'fm-input', value: question, maxLength: 1200, autoComplete: 'off',
            placeholder: t('recall.placeholder'), 'aria-label': t('recall.placeholder'),
            onChange: (e) => { seq.current++; setQuestion(e.target.value); setPending(false); setData(null) } }),
          h('button', { className: 'fm-btn', type: 'submit', disabled: busy || dirty || pending || !question.trim() }, t('recall.preview')),
        ),
        data ? h('div', { className: 'fm-recall-report', role: 'status' },
          !active ? h('div', { className: 'fm-set-hint' }, t('recall.off')) : null,
          h('strong', null, data.failed ? t('dir.failed') : t('recall.' + data.reason, {
            count: data.items?.length ?? 0, used: data.used, limit: data.limit,
          })),
          data.aliases?.length ? h('div', { className: 'fm-set-hint' }, data.aliases.join(' · ')) : null,
          data.skipped > 0 ? h('div', { className: 'fm-set-hint' }, t('recall.skip', { count: data.skipped })) : null,
          ...(data.items ?? []).map((row) => h('div', { className: 'fm-recall-result', key: row.title },
            h('strong', null, [row.title, row.appliesTo].filter(Boolean).join(' · ')),
            h('div', null, row.excerpt),
            h('div', { className: 'fm-set-hint' }, row.file + '  /  ' + row.matched.join(' · ')),
          )),
          data.text ? h('details', null,
            h('summary', null, t('recall.show')), h('pre', null, data.text)) : null,
        ) : null,
      )
    }

