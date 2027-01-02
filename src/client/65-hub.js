    /** 左侧栏主面板：项目级总控台 + 设置。 */
    function HubPanel(props) {
      const [t, uiLocale] = usePluginT(props?.t)

      const [catalog, setCatalog] = useState(null)
      const catalogRef = useRef(null)
      catalogRef.current = catalog
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [selected, setSelected] = useState('')
      const [viewPrefs, setViewPrefs] = useState(() => ({
        ...readHubViewPrefs(),
        query: '',
        filter: 'all',
        sort: 'default',
      }))
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const [storedPrefs, updatePrefs, resetPrefs] = useUiPrefs(selected)
      const [hubView, setHubView] = useState('projects')
      const [openIntent, setOpenIntent] = useState(null)
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [toast, setToast] = useState(null)
      const [globalUi, updateGlobalUi] = useGlobalUiPrefs()
      const prefs = withGlobalAppearancePrefs(storedPrefs, globalUi)
      const [botFlash, setBotFlash] = useState('')
      const [projectMenu, setProjectMenu] = useState(null)
      const [projectBusy, setProjectBusy] = useState(false)
      const [settingsInitial, setSettingsInitial] = useState('')
      const [lastOpenedProject, setLastOpenedProject] = useState(() => {
        try {
          if (typeof localStorage === 'undefined') return ''
          return String(localStorage.getItem('dsh-meta-memory:hub.last-project') || '')
        } catch { return '' }
      })
      const [flashProject, setFlashProject] = useState('')
      const seq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)
      const rootRef = useRef(null)
      const botFlashTimer = useRef(null)
      const projectFlashTimer = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
        if (botFlashTimer.current !== null) clearTimeout(botFlashTimer.current)
        if (projectFlashTimer.current !== null) clearTimeout(projectFlashTimer.current)
      }, [])
      const openProject = useCallback((path) => {
        if (typeof path !== 'string' || path === '') return
        const current = path === lastOpenedProject || path === props?.workspace || path === catalogRef.current?.status?.workspace
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem('dsh-meta-memory:hub.last-project', path)
        } catch { /* 本地记录失败不影响打开 */ }
        setLastOpenedProject(path)
        if (current) {
          if (projectFlashTimer.current !== null) clearTimeout(projectFlashTimer.current)
          setFlashProject('')
          setFlashProject(path)
          projectFlashTimer.current = setTimeout(() => {
            projectFlashTimer.current = null
            setFlashProject('')
            setOpenIntent(null)
            setSelected(path)
          }, 280)
          return
        }
        setOpenIntent(null)
        setSelected(path)
      }, [lastOpenedProject, props?.workspace])
      const openGlobalAppearance = useCallback(() => {
        setSelected('')
        setHubView('settings')
        setSettingsInitial('fm-set-appearance')
      }, [])
      useEffect(() => installUiSoundDelegation(), [])
      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const showToast = useCallback((text, bad = false) => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        setToast({ text, bad, id: Date.now() })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 2200)
        if (botFlashTimer.current !== null) clearTimeout(botFlashTimer.current)
        setBotFlash(bad ? 'failed' : 'success')
        botFlashTimer.current = setTimeout(() => {
          botFlashTimer.current = null
          setBotFlash('')
        }, 1400)
        if (botFlashTimer.current !== null && typeof botFlashTimer.current === 'object' && typeof botFlashTimer.current.unref === 'function') botFlashTimer.current.unref()
      }, [])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied', targetWorkspace = '') => {
        const mode = await deliverPrompt(text)
        const ok = mode !== 'failed'
        showToast(ok ? promptResultKey(t, mode, messageKey) : t('toast.copyFailed'), !ok)
        if (ok && key !== '') {
          if (key.startsWith('hub-copy-') && targetWorkspace !== '') {
            try { await markTidyBaselineRequest(targetWorkspace) } catch { /* 基线记录失败不阻断提示词交付 */ }
          }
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
            : (errorTextFor(t, failure))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const load = useCallback(async (silent = false, announce = false) => {
        const mine = ++seq.current
        const hasData = catalogRef.current !== null
        const startedAt = Date.now()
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
          if (announce) {
            const remain = MIN_REFRESH_FEEDBACK_MS - (Date.now() - startedAt)
            if (remain > 0) await new Promise((resolve) => setTimeout(resolve, remain))
          }
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [errorText, showToast, t])
      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onShortcut = (event) => {
          if (event?.ctrlKey || event?.metaKey || event?.altKey) return
          const target = event?.target
          const tag = String(target?.tagName ?? '').toLowerCase()
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          if (event?.key === 'r' && hubView === 'projects' && !loading && !refreshing) { event.preventDefault(); load(true, true) }
          else if (event?.key === 's') { event.preventDefault(); setHubView(hubView === 'settings' ? 'projects' : 'settings') }
          else if (event?.key === 'Escape' && hubView === 'settings') { event.preventDefault(); setHubView('projects') }
        }
        document.addEventListener('keydown', onShortcut)
        return () => document.removeEventListener('keydown', onShortcut)
      }, [hubView, loading, refreshing, load])

      const hideWorkspace = useCallback(async (path) => {
        if (typeof path !== 'string' || path === '') return
        try {
          await request(`${API}/workspace-hide`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ workspace: path, hidden: true }),
          })
          showToast(t('hub.removeDone'))
          load(true, false)
        } catch (failure) {
          showToast(errorTextFor(t, failure), true)
        }
      }, [load, showToast, t])

      const deleteWorkspace = useCallback(async (path) => {
        if (typeof path !== 'string' || path === '' || projectBusy) return
        setProjectBusy(true)
        try {
          await request(`${API}/memory-delete?workspace=${encodeURIComponent(path)}`, 15000, { method: 'POST' })
          setProjectMenu(null)
          showToast(t('hub.deleteDone'))
          load(true, false)
        } catch (failure) {
          showToast(errorTextFor(t, failure), true)
        } finally {
          setProjectBusy(false)
        }
      }, [load, projectBusy, showToast, t])

      useEffect(() => {
        if (!projectMenu || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onDown = (event) => {
          const target = event?.target
          if (target && typeof target.closest === 'function' && target.closest('.fm-project-actions')) return
          setProjectMenu(null)
        }
        const onKey = (event) => { if (event?.key === 'Escape') setProjectMenu(null) }
        document.addEventListener('pointerdown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('pointerdown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [projectMenu])

      const restoreHidden = useCallback(async () => {
        try {
          await request(`${API}/workspace-hide`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ restoreAll: true }),
          })
          showToast(t('hub.restored'))
          load(true, false)
        } catch (failure) {
          showToast(errorTextFor(t, failure), true)
        }
      }, [load, showToast, t])

      useEffect(() => { load() }, [load])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && catalogRef.current !== null && selected === '' && hubView === 'projects') load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, selected, prefs.autoRefresh, hubView])

      useEffect(() => {
        if (selected !== '' || hubView !== 'projects' || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          const editable = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true
          const key = String(event?.key ?? '').toLowerCase()
          if (key === 'k' && (event?.ctrlKey || event?.metaKey) && !event?.altKey && !editable) {
            const node = typeof document.getElementById === 'function' ? document.getElementById('fm-hub-search') : null
            if (!node || typeof node.focus !== 'function') return
            event.preventDefault()
            node.focus()
            if (typeof node.select === 'function') node.select()
            return
          }
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey || editable) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-hub-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [hubView, selected])

      useEffect(() => {
        const applyIntent = (intent) => {
          if (!intent || typeof intent !== 'object' || typeof intent.workspace !== 'string' || intent.workspace.trim() === '') return
          const path = intent.workspace.trim()
          setHubView('projects')
          setOpenIntent({
            workspace: path,
            tab: intent.tab === 'settings' ? 'settings' : (intent.tab === 'overview' ? 'overview' : (intent.tab === 'tree' ? 'tree' : '')),
            category: typeof intent.category === 'string' ? intent.category : '',
            nonce: intent.nonce || `${Date.now()}-${Math.random()}`,
          })
          setSelected(path)
        }
        const pending = pendingProjectIntent
        if (pending) {
          pendingProjectIntent = null
          applyIntent(pending)
        }
        const onOpen = (event) => {
          const detail = event?.detail
          if (detail && detail === pendingProjectIntent) pendingProjectIntent = null
          applyIntent(detail)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener(OPEN_SETTINGS_EVENT, onOpen)
          return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen)
        }
        return undefined
      }, [])

      if (selected !== '') {
        const intentForSelected = openIntent !== null && openIntent.workspace === selected ? openIntent : null
        return h(Panel, {
          ...(props ?? {}),
          workspace: selected,
          initialTab: intentForSelected !== null ? intentForSelected.tab : '',
          initialCategory: intentForSelected !== null ? (intentForSelected.category || 'all') : 'all',
          navigationNonce: intentForSelected !== null ? intentForSelected.nonce : 0,
          onOpenGlobalAppearance: openGlobalAppearance,
          onBack: () => {
            setSelected('')
            setOpenIntent(null)
            load(true, false)
          },
        })
      }

      const projects = Array.isArray(catalog?.projects) ? catalog.projects : []
      const status = catalog?.status ?? {}
      const globalStatusDisplay = normalizeStatusDisplay(globalUi.statusDisplay)
      const globalNeuralFlow = globalUi.neuralFlow !== false
      const hubPrefs = normalizeHubViewPrefs(viewPrefs)
      const prefsView = {
        query: typeof viewPrefs?.query === 'string' ? viewPrefs.query : '',
        filter: typeof viewPrefs?.filter === 'string' ? viewPrefs.filter : 'all',
        sort: typeof viewPrefs?.sort === 'string' ? viewPrefs.sort : 'default',
        attentionOpen: hubPrefs.attentionOpen,
        attentionRest: hubPrefs.attentionRest,
        attentionSnoozeUntil: hubPrefs.attentionSnoozeUntil,
        projectsOpen: hubPrefs.projectsOpen,
      }
      const updateViewPrefs = (patch) => setViewPrefs((prev) => {
        const base = prev !== null && typeof prev === 'object'
          ? prev
          : { ...normalizeHubViewPrefs(null), query: '', filter: 'all', sort: 'default' }
        const next = { ...base, ...(patch ?? {}) }
        writeHubViewPrefs({
          attentionOpen: next.attentionOpen === true,
          attentionRest: normalizeAttentionRest(next.attentionRest),
          attentionSnoozeUntil: Number(next.attentionSnoozeUntil) > 0 ? Number(next.attentionSnoozeUntil) : 0,
          projectsOpen: next.projectsOpen !== false,
        })
        return next
      })
      const updateGlobalStatusDisplay = (value) => {
        updateGlobalUi({ statusDisplay: normalizeStatusDisplay(value) })
      }
      const updateGlobalNeuralFlow = (value) => {
        updateGlobalUi({ neuralFlow: value === true })
      }
      const openFromNeural = (path) => {
        setOpenIntent({ workspace: path, tab: 'overview', category: '', nonce: `neural-${Date.now()}-${Math.random()}` })
        setSelected(path)
      }
      const openCategoryFromNeural = (path, category) => {
        setOpenIntent({ workspace: path, tab: 'tree', category, nonce: `neural-${Date.now()}-${Math.random()}` })
        setSelected(path)
      }
      const issueCodesOf = (project) => {
        const reviewItems = Array.isArray(project?.review?.issues) ? project.review.issues : null
        if (reviewItems !== null) return reviewItems.map((item) => (typeof item === 'string' ? item : item?.code)).filter(Boolean)
        return Array.isArray(project?.issues) ? project.issues.filter(Boolean) : []
      }
      const stateOf = (project) => {
        if (project?.projectSettings?.enabled === false) return 'disabled'
        const codes = issueCodesOf(project)
        if (codes.length > 0 && project?.exists === true) return 'attention'
        return project?.state ?? 'missing'
      }
      const query = prefsView.query.trim().toLowerCase()
      const filteredProjects = projects.filter((project) => {
        const rowState = stateOf(project)
        if (query !== '') {
          const path = String(project.workspace ?? '').toLowerCase()
          const name = projectName(project.workspace ?? '').toLowerCase()
          const sceneValue = project?.projectSettings?.scene ?? 'standard'
          const sceneLabel = sceneValue === 'dev' ? t('settings.sceneDev')
            : sceneValue === 'chat' ? t('settings.sceneChat')
              : sceneValue === 'design' ? t('settings.sceneDesign')
                : sceneValue === 'custom' ? t('settings.sceneCustom')
                  : t('settings.sceneStandard')
          const issueLabels = issueCodesOf(project).map((code) => healthLabel(t, code)).filter(Boolean)
          const haystack = [path, name, t(STATES[rowState] ?? 'state.missing'), sceneLabel, ...issueLabels].join(' ').toLowerCase()
          if (!haystack.includes(query)) return false
        }
        if (prefsView.filter === 'attention') return rowState === 'attention'
        if (prefsView.filter === 'ready') return rowState === 'ready'
        if (prefsView.filter === 'missing') return rowState === 'missing' || rowState === 'empty'
        if (prefsView.filter === 'disabled') return rowState === 'disabled'
        if (prefsView.filter === 'other') return !['attention', 'ready', 'missing', 'empty', 'disabled'].includes(rowState)
        return true
      })
      const stateRank = { attention: 0, error: 1, missing: 2, empty: 3, ready: 4, disabled: 5 }
      const sortedProjects = [...filteredProjects].sort((a, b) => {
        if (prefsView.sort === 'recent') return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        if (prefsView.sort === 'name') {
          const an = projectName(a.workspace ?? '') || a.workspace || ''
          const bn = projectName(b.workspace ?? '') || b.workspace || ''
          return an.localeCompare(bn, 'zh-Hans-CN')
        }
        if (prefsView.sort === 'attention') {
          const ar = stateRank[stateOf(a)] ?? 9
          const br = stateRank[stateOf(b)] ?? 9
          return ar - br || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        }
        return 0
      })
      const hasActiveFilter = query !== '' || prefsView.filter !== 'all'
      const busy = loading || refreshing
      const firstLoad = loading && catalog === null
      const attentionProjects = projects.filter((project) => stateOf(project) === 'attention')
      const attentionCount = attentionProjects.length
      const readyCount = projects.filter((project) => stateOf(project) === 'ready').length
      const missingCount = projects.filter((project) => {
        const value = stateOf(project)
        return value === 'missing' || value === 'empty'
      }).length
      const hubState = catalog === null || projects.length === 0
        ? 'missing'
        : attentionCount > 0
          ? 'attention'
          : projects.some((project) => stateOf(project) === 'error')
            ? 'error'
            : projects.some((project) => stateOf(project) === 'ready')
              ? 'ready'
              : projects.some((project) => stateOf(project) === 'empty')
                ? 'empty'
                : stateOf(projects[0])

      const queueProjects = sortedProjects.filter((project) => stateOf(project) === 'attention')
      const statCard = (opts) => panelStatCard(opts, firstLoad)
      const hubContext = {
        t, prefsView, updateViewPrefs, hubView, catalog, projects, sortedProjects, queueProjects,
        hasActiveFilter, stateOf, issueCodesOf, restoreHidden, hideWorkspace, setOpenIntent, setSelected,
        openProject, flashProject, lastOpenedProject,
        copiedKey, handleCopy, projectMenu, setProjectMenu, deleteWorkspace, projectBusy,
        attentionCount, readyCount, missingCount, setHubView, load, busy,
      }

      const noteText = refreshMeta(t, refreshNote)
      const noteNode = noteText !== ''
        ? h('span', { className: 'fm-refresh-note' }, h(Icon, { name: 'check', size: 12 }), h('span', { className: 'fm-refresh-text' }, noteText))
        : null
      const toggleStatFilter = (value) => updateViewPrefs({ filter: prefsView.filter === value ? 'all' : value })
      const allStatActive = prefsView.filter === 'all' && String(prefsView.query ?? '').trim() === ''
      let hubHeroState = 'idle'
      if (error !== '') hubHeroState = 'error'
      else if (loading) hubHeroState = catalog === null ? 'loading' : 'refreshing'
      else if (refreshing) hubHeroState = 'refreshing'
      else if (settingsBusy) hubHeroState = 'saving'
      else if (hasActiveFilter) hubHeroState = sortedProjects.length === 0 ? 'noResults' : 'searching'
      else if (botFlash !== '') hubHeroState = botFlash
      else if (attentionCount > 0 && hubView === 'projects') hubHeroState = 'attention'

      return h('div', {
        ref: rootRef,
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
        'data-theme': globalUi.theme,
        'data-glow': globalUi.glow === false ? 'off' : 'on',
        'data-bg-layer': globalUi.bgLayer === false ? 'off' : 'on',
        'data-status-display': globalStatusDisplay,
        'data-bot-watermark': globalUi.bot?.inWatermark === false ? 'off' : 'on',
        'data-bot-empty': globalUi.bot?.inEmpty === false ? 'off' : 'on',
        style: { ...(accentStyleFor(prefs) || {}), ...(globalUiFontStyle(globalUi) || {}) },
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          globalUi.bot?.inHero !== false
            ? h('div', { className: 'fm-hero-icon fm-hero-bot' }, h(BotFace, { state: hubHeroState, size: 60, variant: 'hero' }))
            : null,
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, t('hub.title'), fmHelpTip(t('hub.subtitle'))),
            catalog !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' },
                  h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                  t('hub.projectCount', { count: projects.length })),
                attentionCount > 0
                  ? h('span', { className: 'fm-chip-tone attention' },
                    h(Icon, { name: 'alert', size: 11 }),
                    t('hub.statAttention'),
                    h('span', { className: 'fm-chip-tone-n' }, attentionCount))
                  : null,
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
              onClick: () => {
                const next = hubView === 'settings' ? 'projects' : 'settings'
                setSettingsInitial('')
                setHubView(next)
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
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(catalogRef.current !== null, false) }, t('action.retry')),
          )
          : null,

        hubView === 'settings'
          ? h('div', { className: 'fm-main fm-anim' },
            h(SettingsView, {
              t,
              uiLocale,
              onChangeUiLocale: writeUiLocalePref,
              prefs,
              updatePrefs,
              status,
              globalStatusDisplay,
              onChangeGlobalStatusDisplay: updateGlobalStatusDisplay,
              globalNeuralFlow,
              onChangeGlobalNeuralFlow: updateGlobalNeuralFlow,
              globalUi,
              onGlobalUiChange: updateGlobalUi,
              onNotify: showToast,
              habits: catalog?.habits ?? {},
              projects: sortedProjects,
              onOpenProject: (path) => {
                if (typeof path !== 'string' || path === '') return
                setOpenIntent({ workspace: path, tab: 'settings', category: '', nonce: `global-project-${Date.now()}-${Math.random()}` })
                setSelected(path)
              },
              settingsBusy,
              globalMode: true,
              onSaveSettings: saveSettings,
              onHabitsChanged: () => { load(true, false) },
              initialSection: settingsInitial || undefined,
              onBack: () => { setHubView('projects'); setSettingsInitial('') },
              backLabel: t('settings.backToProjects'),
              copiedKey,
              onReset: () => {
                resetPrefs()
                updateGlobalUi({
                  theme: 'auto', glow: true, bgLayer: true,
                  fonts: { ui: 'default', body: 'default', code: 'default' },
                  density: 'comfortable', accent: 'theme', accentCustom: '',
                  motion: 'full', motionCards: true, motionTabs: true, motionButtons: true, motionLoading: true, motionToast: true,
                })
                showToast(t('toast.preferencesReset'))
              },
            }),
          )
          : h('div', { key: 'projects', className: 'fm-main fm-anim' },
            catalog !== null || firstLoad
              ? h('div', { className: 'fm-stats' },
                statCard({
                  index: 0, icon: 'layers', label: t('hub.projects'), value: projects.length, tone: 'accent',
                  active: allStatActive,
                  title: `${t('hub.projects')} · ${t('hub.statFilterAll')}`,
                  onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
                }),
                statCard({
                  index: 1, icon: 'file', label: t('hub.statReady'), value: readyCount, tone: 'ready',
                  active: prefsView.filter === 'ready',
                  title: `${t('hub.statReady')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('ready'),
                }),
                statCard({
                  index: 2, icon: 'alert', label: t('hub.statAttention'), value: attentionCount, tone: 'attention',
                  active: prefsView.filter === 'attention',
                  title: `${t('hub.statAttention')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('attention'),
                }),
                statCard({
                  index: 3, icon: 'inbox', label: t('hub.statMissing'), value: missingCount, tone: 'muted',
                  active: prefsView.filter === 'missing',
                  title: `${t('hub.statMissing')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('missing'),
                }),
              )
              : null,
            firstLoad
              ? h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
                h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
              ))
              : catalog !== null
                ? h('div', null,
                  hubProjectsCard(hubContext),
                  h(RulesCard, {
                    key: 'hubRules',
                    t,
                    rules: catalog?.rules ?? {},
                    scope: 'global',
                    onSaved: () => load(true, false),
                  }),
                )
                : null,
          ),

        h(PluginFoot, { rootRef, motion: prefs.motion, t }),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: toast.bad ? 'alert' : 'status', 'aria-live': toast.bad ? 'assertive' : 'polite', 'aria-atomic': 'true' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      h(AnnouncementPopup, { t }),
      )
    }

