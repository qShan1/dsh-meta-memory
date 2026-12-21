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
      const [viewPrefs, setViewPrefs] = useState(null)
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(selected)
      const [hubView, setHubView] = useState('projects')
      const [openIntent, setOpenIntent] = useState(null)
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
        const mode = await deliverPrompt(text)
        const ok = mode !== 'failed'
        showToast(ok ? promptResultKey(t, mode, messageKey) : t('toast.copyFailed'), !ok)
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
          showToast(failure?.message || t('error.network'), true)
        }
      }, [load, showToast, t])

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
          showToast(failure?.message || t('error.network'), true)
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
          onBack: () => {
            setSelected('')
            setOpenIntent(null)
            load(true, false)
          },
        })
      }

      const projects = Array.isArray(catalog?.projects) ? catalog.projects : []
      const status = catalog?.status ?? {}
      const globalStatusDisplay = normalizeStatusDisplay(
        viewPrefs !== null && typeof viewPrefs === 'object' && typeof viewPrefs.statusDisplay === 'string'
          ? viewPrefs.statusDisplay
          : readGlobalUiPrefs().statusDisplay,
      )
      const globalNeuralFlow = viewPrefs !== null && typeof viewPrefs === 'object' && typeof viewPrefs.neuralFlow === 'boolean'
        ? viewPrefs.neuralFlow
        : readGlobalUiPrefs().neuralFlow !== false
      const prefsView = viewPrefs !== null && typeof viewPrefs === 'object'
        ? {
          query: typeof viewPrefs.query === 'string' ? viewPrefs.query : '',
          filter: typeof viewPrefs.filter === 'string' ? viewPrefs.filter : 'all',
          sort: typeof viewPrefs.sort === 'string' ? viewPrefs.sort : 'default',
          attentionOpen: viewPrefs.attentionOpen !== false,
          statusDisplay: globalStatusDisplay,
          neuralFlow: globalNeuralFlow,
        }
        : { query: '', filter: 'all', sort: 'default', attentionOpen: true, statusDisplay: globalStatusDisplay, neuralFlow: globalNeuralFlow }
      const updateViewPrefs = (patch) => setViewPrefs({ ...prefsView, ...patch })
      const updateGlobalStatusDisplay = (value) => {
        const next = normalizeStatusDisplay(value)
        writeGlobalUiPrefs({ ...readGlobalUiPrefs(), statusDisplay: next })
        setViewPrefs({ ...prefsView, statusDisplay: next })
      }
      const updateGlobalNeuralFlow = (value) => {
        const next = value === true
        writeGlobalUiPrefs({ ...readGlobalUiPrefs(), neuralFlow: next })
        setViewPrefs({ ...prefsView, neuralFlow: next })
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
        if (query !== '') {
          const path = String(project.workspace ?? '').toLowerCase()
          const name = projectName(project.workspace ?? '').toLowerCase()
          if (!path.includes(query) && !name.includes(query)) return false
        }
        const rowState = stateOf(project)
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
      const createdCount = projects.filter((project) => project.exists === true).length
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

      function pill(key, on, onText, offText) {
        return h('span', { className: `fm-pill${on ? ' live' : ''}`, key },
          h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
          on ? onText : offText,
        )
      }

      function statCard(opts) {
        const value = firstLoad ? null : opts.value
        return h('div', { className: 'fm-stat', 'data-tone': opts.tone || 'accent', style: { '--fm-i': opts.index }, title: opts.title },
          h('span', { className: 'fm-stat-icon' }, h(Icon, { name: opts.icon, size: 15 })),
          h('span', { className: 'fm-stat-body' },
            h('span', { className: 'fm-stat-top' }, h('span', null, opts.label)),
            firstLoad
              ? h('div', { className: 'fm-skel-lines', style: { marginTop: '6px' } }, h('span', { className: 'fm-skeleton', style: { width: '58%' } }))
              : h('div', { className: `n${opts.small ? ' small' : ''}` }, value),
          ),
        )
      }

      const queueProjects = sortedProjects.filter((project) => stateOf(project) === 'attention')

      function attentionQueue() {
        if (queueProjects.length === 0 || hubView !== 'projects') return null
        const attentionOpen = prefsView.attentionOpen !== false
        const toggleAttention = () => updateViewPrefs({ attentionOpen: !attentionOpen })
        return h('div', { className: `fm-card fm-queue fm-anim${attentionOpen ? '' : ' is-collapsed'}`, 'data-open': attentionOpen ? 'true' : 'false' },
          h('div', { className: 'fm-card-head fm-queue-head' },
            h('button', {
              type: 'button',
              className: 'fm-queue-toggle',
              'aria-expanded': attentionOpen ? 'true' : 'false',
              'aria-label': t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
              title: t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
              onClick: toggleAttention,
            },
              h('span', { className: 'fm-queue-head-text' },
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('hub.attentionTitle')),
                h('p', { className: 'fm-card-sub' }, t('hub.attentionHint')),
              ),
              h('span', { className: 'fm-queue-head-side' },
                h('span', { className: 'fm-badge fm-queue-badge' }, t('hub.attentionBadge', { count: queueProjects.length })),
                h('span', { className: 'fm-queue-caret', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
              ),
            ),
          ),
          h('div', {
            className: 'fm-queue-collapse',
            'data-open': attentionOpen ? 'true' : 'false',
            'aria-hidden': attentionOpen ? 'false' : 'true',
          },
            h('div', { className: 'fm-queue-collapse-inner' },
              ...queueProjects.map((project) => {
                const path = project.workspace ?? ''
                const codes = issueCodesOf(project)
                const labels = codes.map((code) => healthLabel(t, code)).filter(Boolean)
                const key = `hub-copy-${path}`
                const done = copiedKey === key
                return h('div', { className: 'fm-queue-row', key: path },
                  h('button', { type: 'button', className: 'fm-queue-main', title: path, onClick: () => { setOpenIntent(null); setSelected(path) } },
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
            ),
          ),
        )
      }

      function projectsCard() {
        const hiddenCount = Number.isFinite(catalog?.hiddenCount) ? catalog.hiddenCount : 0
        const head = h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('hub.projects')),
          h('div', { className: 'fm-hero-actions' },
            hiddenCount > 0
              ? h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-restore-hidden',
                onClick: restoreHidden,
              }, h(Icon, { name: 'refresh', size: 12 }), t('hub.restoreHidden', { count: hiddenCount }))
              : null,
            h('span', { className: 'fm-badge' }, hasActiveFilter
              ? t('hub.showingCount', { shown: sortedProjects.length, total: projects.length })
              : t('hub.projectCount', { count: projects.length })),
          ),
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
          ['all', t('hub.filterAll')],
          ['attention', t('hub.filterAttention')],
          ['ready', t('hub.filterReady')],
          ['missing', t('hub.filterMissing')],
          ['disabled', t('hub.filterDisabled')],
          ['other', t('hub.filterOther')],
        ]
        const sortOptions = [
          ['default', t('hub.sortDefault')],
          ['recent', t('hub.sortRecent')],
          ['attention', t('hub.sortAttention')],
          ['name', t('hub.sortName')],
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
            h(SelectMenu, {
              id: 'filter',
              label: t('hub.filterLabel'),
              value: prefsView.filter,
              options: stateOptions,
              onChange: (next) => updateViewPrefs({ filter: String(next ?? 'all') }),
            }),
            h(SelectMenu, {
              id: 'sort',
              label: t('hub.sortLabel'),
              value: prefsView.sort,
              options: sortOptions,
              onChange: (next) => updateViewPrefs({ sort: String(next ?? 'default') }),
            }),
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
          h('div', { className: 'fm-projects-grid' },
            ...sortedProjects.map((project, index) => {
              const path = project.workspace ?? ''
              const rowState = stateOf(project)
              const projectDisabled = project.projectSettings?.enabled === false
              const projectScene = project.projectSettings?.scene ?? 'general'
              const sceneLabel = projectScene === 'dev' ? t('settings.sceneDev')
                : projectScene === 'chat' ? t('settings.sceneChat')
                  : projectScene === 'custom' ? t('settings.sceneCustom')
                    : t('settings.sceneGeneral')
              const updated = project.updatedAt > 0 ? formatTime(project.updatedAt) : ''
              const issueCodes = issueCodesOf(project)
              const issueLabels = issueCodes.map((code) => healthLabel(t, code))
              const issueText = issueLabels.length > 0
                ? `${t('hub.issuePrefix')}${issueLabels.slice(0, 2).join('、')}${issueLabels.length > 2 ? '…' : ''}`
                : ''
              return h('div', {
                key: path || String(index),
                className: 'fm-project-shell',
                style: { '--fm-i': Math.min(index, 12) },
              },
              h('button', {
                type: 'button',
                className: 'fm-item fm-project',
                'data-state': rowState,
                title: path,
                onClick: () => { setOpenIntent(null); setSelected(path) },
              },
              h('span', { className: 'fm-item-row' },
                h('span', { className: 'fm-item-main' },
                  h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                  h('span', { className: 'fm-item-title' }, projectName(path) || path),
                  h('span', { className: 'fm-badge fm-badge-state' }, t(STATES[rowState] ?? 'state.missing')),
                  projectDisabled ? h('span', { className: 'fm-badge fm-badge-off' }, t('hub.disabledBadge')) : null,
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
                projectScene !== 'general' ? h('span', null, t('hub.projectScene', { scene: sceneLabel })) : null,
                updated === ''
                  ? null
                  : h('span', null, updated),
              ),
              ),
              h('button', {
                type: 'button',
                className: 'fm-project-remove',
                title: t('hub.removeHint'),
                'aria-label': `${t('hub.removeProject')} ${projectName(path) || path}`,
                onClick: (event) => {
                  event?.stopPropagation?.()
                  event?.preventDefault?.()
                  hideWorkspace(path)
                },
              }, h(Icon, { name: 'close', size: 12 })),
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
        'data-status-display': globalStatusDisplay,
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
              uiLocale,
              onChangeUiLocale: writeUiLocalePref,
              prefs,
              updatePrefs,
              status,
              globalStatusDisplay,
              onChangeGlobalStatusDisplay: updateGlobalStatusDisplay,
              globalNeuralFlow,
              onChangeGlobalNeuralFlow: updateGlobalNeuralFlow,
              habits: catalog?.habits ?? {},
              settingsBusy,
              globalMode: true,
              onSaveSettings: saveSettings,
              onHabitsChanged: () => { load(true, false) },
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
                statCard({ index: 0, icon: 'layers', label: t('hub.projects'), value: projects.length, tone: 'accent' }),
                statCard({ index: 1, icon: 'file', label: t('hub.statReady'), value: createdCount, tone: 'ready' }),
                statCard({ index: 2, icon: 'alert', label: t('hub.statAttention'), value: attentionCount, tone: 'attention' }),
                statCard({ index: 3, icon: 'inbox', label: t('hub.statMissing'), value: missingCount, tone: 'muted' }),
              )
              : null,
            firstLoad
              ? h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
                h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
              ))
              : catalog !== null
                ? h('div', null,
                  attentionQueue(),
                  projectsCard(),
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

        h('div', { className: 'fm-foot' }, t('hint.readonly')),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      h(AnnouncementPopup, { t }),
      )
    }

