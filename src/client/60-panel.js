    function Panel(props) {
      const sessionId = props?.sessionId
      const useSessionsHook = typeof props?.useSessions === 'function' ? props.useSessions : noSessions
      const sessionCwd = useSessionsHook((state) => {
        const row = state?.byId?.[sessionId]
        const value = row?.cwd ?? row?.projectionValues?.workingDirectory ?? row?.header?.cwd
        return typeof value === 'string' ? value : ''
      }) || ''
      const workspaceFromProps = typeof props?.workspace === 'string' ? props.workspace : ''
      const workspace = workspaceFromProps !== '' ? workspaceFromProps : sessionCwd
      const canUseSessionCache = workspaceFromProps === '' && typeof sessionId === 'string' && sessionId !== ''
      const onBack = typeof props?.onBack === 'function' ? props.onBack : null
      const [t, uiLocale] = usePluginT(props?.t)

      const [tab, setTab] = useState(() => TAB_IDS.includes(props?.initialTab) ? props.initialTab : readPrefs(workspace).defaultTab)
      const tabTouchedRef = useRef(false)
      const sessionCachedOverview = canUseSessionCache ? peekSessionOverview(sessionId) : null
      const [overview, setOverview] = useState(sessionCachedOverview)
      const overviewRef = useRef(null)
      overviewRef.current = overview
      const [loading, setLoading] = useState(sessionCachedOverview === null)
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
      const resolvedWorkspaceRef = useRef('')
      resolvedWorkspaceRef.current = resolvedWorkspace
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(resolvedWorkspace)
      const [catFilter, setCatFilter] = useState('all')
      const [dirQuery, setDirQuery] = useState('')
      const [collapsed, setCollapsed] = useState({})
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [projectSettingsBusy, setProjectSettingsBusy] = useState(false)
      const [initializeBusy, setInitializeBusy] = useState(false)
      const lastTabRef = useRef(readPrefs(workspace).defaultTab)
      useEffect(() => {
        const nonce = props?.navigationNonce
        if (nonce === undefined || nonce === null || nonce === 0) return
        if (TAB_IDS.includes(props?.initialTab)) {
          tabTouchedRef.current = true
          setTab(props.initialTab)
        }
        if (typeof props?.initialCategory === 'string' && props.initialCategory !== '') {
          setCatFilter(props.initialCategory === 'all' ? 'all' : props.initialCategory)
          setDirQuery('')
        }
      }, [props?.navigationNonce])
      const seq = useRef(0)
      const detailSeq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)
      const deleteBusyRef = useRef(false)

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
        const before = overviewRef.current?.status
        setSettingsBusy(true)
        setOverview((prev) => prev === null ? prev : { ...prev, status: { ...(prev.status ?? {}), ...patch } })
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
          setOverview((prev) => prev === null ? prev : { ...prev, status: before ?? prev.status })
          const message = failure?.code === 'SETTINGS_UNAVAILABLE'
            ? t('error.settingsUnavailable')
            : (failure?.message || t('error.network'))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const saveProjectSettings = useCallback(async (patch) => {
        if (projectSettingsBusy) return false
        const before = overviewRef.current?.projectSettings
        setProjectSettingsBusy(true)
        setOverview((prev) => prev === null
          ? prev
          : { ...prev, projectSettings: { ...(prev.projectSettings ?? {}), ...patch, exists: true } })
        try {
          const data = await request(`${API}/project-settings${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setOverview((prev) => prev === null
            ? prev
            : { ...prev, projectSettings: data.projectSettings ?? { ...(prev.projectSettings ?? {}), ...patch, exists: true } })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          setOverview((prev) => prev === null ? prev : { ...prev, projectSettings: before ?? prev.projectSettings })
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          setProjectSettingsBusy(false)
        }
      }, [projectSettingsBusy, showToast, t, withParams])

      const load = useCallback(async (silent = false, announce = false, quiet = false) => {
        const mine = ++seq.current
        const hasData = overviewRef.current !== null
        const startedAt = Date.now()
        if (silent && hasData) {
          if (!quiet) setRefreshing(true)
        } else setLoading(true)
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
            if (hasData && silent && !announce) {
              // 已有缓存内容时静默刷新失败不打断阅读，保留旧数据
            } else {
              setError(errorText(failure))
              if (announce) showToast(errorText(failure), true)
            }
          }
        } finally {
          if (announce) {
            const remain = MIN_REFRESH_FEEDBACK_MS - (Date.now() - startedAt)
            if (remain > 0) await new Promise((resolve) => setTimeout(resolve, remain))
          }
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [withParams, errorText, showToast, t])

      const initializeMemory = useCallback(async () => {
        if (initializeBusy) return false
        setInitializeBusy(true)
        try {
          await request(`${API}/initialize${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          showToast(t('toast.memoryInitialized'))
          await load(true, false)
          return true
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          setInitializeBusy(false)
        }
      }, [initializeBusy, load, showToast, t, withParams])

      const deleteProjectMemory = useCallback(async () => {
        if (deleteBusyRef.current) return false
        deleteBusyRef.current = true
        try {
          await request(`${API}/memory-delete${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          showToast(t('settings.deleteMemoryDone'))
          setDetail(null)
          setDetailLoading(null)
          await load(true, false)
          return true
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          deleteBusyRef.current = false
        }
      }, [load, showToast, t, withParams])

      useEffect(() => {
        if (tabTouchedRef.current) return
        const preferred = readPrefs(resolvedWorkspace).defaultTab
        lastTabRef.current = preferred
        setTab(preferred)
      }, [resolvedWorkspace])

      useEffect(() => {
        setDetail(null)
        setDetailLoading(null)
        const hasCached = overviewRef.current !== null
        load(hasCached, false, hasCached)
      }, [load])

      useEffect(() => {
        if (canUseSessionCache && overview !== null) {
          rememberSessionOverview(sessionId, overview)
        }
      }, [overview, sessionId, canUseSessionCache])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && overviewRef.current !== null) load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, prefs.autoRefresh])

      const refreshQuiet = useCallback(() => { load(true, false) }, [load])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied', toComposer = false) => {
        const mode = toComposer ? await deliverPrompt(text) : ((await copyText(text)) ? 'copied' : 'failed')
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
      const hasSections = Number.isFinite(tree.entries) ? tree.entries > 0 : (Array.isArray(tree.sections) && tree.sections.length > 0)
      const state = overview === null
        ? 'missing'
        : (overview.projectSettings?.enabled === false
          ? 'disabled'
          : (tree.unreadable ? 'error' : (!tree.exists ? 'missing' : (hasSections ? 'ready' : 'empty'))))
      const review = overview?.review && typeof overview.review === 'object' ? overview.review : { issues: [] }
      const reviewIssues = Array.isArray(review.issues) ? review.issues : []
      const healthCodes = reviewIssues.length > 0
        ? reviewIssues.map((issue) => issue?.code).filter(Boolean)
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

      function emptyPromptText() {
        const ps = overview?.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
        const scene = ps.scene === 'dev' || ps.scene === 'chat' || ps.scene === 'custom' ? ps.scene : 'general'
        if (scene === 'custom') {
          const guidance = typeof ps.customGuidance === 'string' ? ps.customGuidance.trim() : ''
          return guidance !== '' ? t('empty.promptTextCustom', { guidance }) : t('empty.promptText')
        }
        if (scene === 'dev') return t('empty.promptTextDev')
        if (scene === 'chat') return t('empty.promptTextChat')
        return t('empty.promptText')
      }

      function missingGuide() {
        const hasFiles = overview?.hasProjectFiles === true
        return h('div', { className: 'fm-card fm-anim' },
          emptyState('inbox', t('empty.noMemory'), t('empty.noMemoryHint')),
          h('div', { style: { display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap', paddingBottom: '6px' } },
            h('button', {
              type: 'button',
              className: 'fm-btn primary',
              disabled: initializeBusy,
              onClick: () => { if (!initializeBusy) initializeMemory() },
            }, h(Icon, { name: initializeBusy ? 'refresh' : 'book', size: 13 }),
            initializeBusy ? t('settings.initializing') : t('settings.initialize')),
            h('button', {
              type: 'button',
              className: `fm-btn${copiedKey === 'writePrompt' ? ' done' : ''}`,
              onClick: () => handleCopy(emptyPromptText(), 'writePrompt', 'toast.writePromptCopied', true),
            }, h(Icon, { name: copiedKey === 'writePrompt' ? 'check' : 'copy', size: 13 }),
            copiedKey === 'writePrompt' ? t('action.copied') : t('empty.copyPrompt')),
            hasFiles
              ? h('button', {
                type: 'button',
                className: `fm-btn${copiedKey === 'seedPrompt' ? ' done' : ''}`,
                onClick: () => handleCopy(t('empty.seedPrompt'), 'seedPrompt', 'empty.seedCopied'),
              }, h(Icon, { name: copiedKey === 'seedPrompt' ? 'check' : 'spark', size: 13 }),
              copiedKey === 'seedPrompt' ? t('action.copied') : t('empty.seedFromProject'))
              : null,
          ),
          hasFiles
            ? h('div', { style: { textAlign: 'center', color: 'var(--dsw-alias-label-tertiary,#8b949e)', fontSize: '11.5px', paddingBottom: '8px' } }, t('empty.seedHint'))
            : h('div', { style: { textAlign: 'center', color: 'var(--dsw-alias-label-tertiary,#8b949e)', fontSize: '11.5px', paddingBottom: '8px' } }, t('empty.copyHint')),
        )
      }

      function healthCard() {
        if (overview === null || healthCodes.length === 0) return null
        const labels = healthCodes.map((code) => {
          const item = reviewIssues.find((issue) => issue?.code === code)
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
        const flowAnimated = prefs.motion !== 'reduced'
        const wrapOverview = (...children) => h('div', { className: 'fm-main fm-anim' }, ...children)
        if (tree.unreadable) return wrapOverview(h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable'))))
        const updatedTitle = tree.updatedAt > 0 ? new Date(tree.updatedAt).toLocaleString() : undefined
        const projectDisabled = overview.projectSettings?.enabled === false
        const disabledNotice = projectDisabled
          ? h('div', { className: 'fm-card fm-anim fm-project-off', role: 'status' },
              h('div', { className: 'fm-card-head' },
                h('div', null,
                  h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('settings.projectDisabledHint')),
                ),
                h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => selectTab('settings') }, t('onboard.goSettings')),
              ),
            )
          : null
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
          return wrapOverview(statsBar, disabledNotice, missingGuide())
        }
        const healthBlock = healthCard()
        if (sections.length === 0) {
          return wrapOverview(
            statsBar,
            disabledNotice,
            healthBlock,
            h(InjectionPreviewCard, { key: 'inject', t, buildParams: withParams }),
            h('div', { className: 'fm-card fm-anim' }, emptyState('layers', t('overview.noSections'), t('outline.hint'))),
            h(RulesCard, { key: 'rules', t, scope: 'project', rules: overview.rules ?? {}, buildParams: withParams, onSaved: () => load(true, false) }),
          )
        }
        const ps = overview.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
        const decayEnabled = ps.decayEnabled !== false
        const tidyRaw = Number(ps.tidyReminderDays)
        const tidyDays = Number.isFinite(tidyRaw) && tidyRaw >= 0 ? tidyRaw : 10
        const fallbackUpdated = Number.isFinite(tree.updatedAt) ? tree.updatedAt : 0
        const now = Date.now()
        const decayItems = sections.map((section) => {
          const base = Number(section?.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
          const age = base > 0 ? Math.max(0, Math.floor((now - base) / 86400000)) : 0
          return { title: String(section?.title ?? '').trim() || '—', age }
        })
        const ages = decayItems.map((item) => item.age)
        const freshItems = decayItems.filter((item) => item.age < 14)
        const fadingItems = decayItems.filter((item) => item.age >= 14 && item.age < 45)
        const dormantItems = decayItems.filter((item) => item.age >= 45)
        const latestAge = ages.length > 0 ? Math.min(...ages) : 0
        const decayOverdue = tidyDays > 0 && ages.length > 0 && latestAge >= tidyDays
        const openDecayItem = (title) => {
          setCatFilter('all')
          setDirQuery('')
          selectTab('tree')
          openSection(title)
        }
        const decayBar = decayEnabled
          ? h(DecayBar, {
            key: 'decay',
            t,
            latestAge,
            overdue: decayOverdue,
            copied: copiedKey === 'decayPrompt',
            buckets: [
              { id: 'fresh', labelKey: 'overview.decayFresh', className: '', items: freshItems },
              { id: 'fading', labelKey: 'overview.decayFading', className: 'is-fading', items: fadingItems },
              { id: 'dormant', labelKey: 'overview.decayDormant', className: 'is-dormant', items: dormantItems },
            ],
            onOpenItem: openDecayItem,
            onCopy: () => handleCopy(
              tidyPrompt(t, overview.workspace ?? workspace, [t('overview.decayOverdue', { days: latestAge })]),
              'decayPrompt',
              'toast.promptCopied',
            ),
          })
          : null
        const openCategory = (id) => {
          setCatFilter(id)
          setDirQuery('')
          selectTab('tree')
        }
        const categoryFlow = h(OverviewCategories, {
          key: 'flow',
          t,
          groups,
          animated: flowAnimated,
          onOpenCategory: openCategory,
          buildParams: withParams,
          workspace: typeof resolvedWorkspaceRef.current === 'string' && resolvedWorkspaceRef.current !== ''
            ? resolvedWorkspaceRef.current
            : (typeof overview.workspace === 'string' ? overview.workspace : workspace),
          onWrite: refreshQuiet,
        })
        return wrapOverview(
          statsBar,
          disabledNotice,
          healthBlock,
          decayBar,
          h(InjectionPreviewCard, { key: 'inject', t, buildParams: withParams }),
          categoryFlow,
          h(RulesCard, { key: 'rules', t, scope: 'project', rules: overview.rules ?? {}, buildParams: withParams, onSaved: refreshQuiet }),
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
          const searchQ = (dirQuery ?? '').trim().toLowerCase()
          const decayOn = overview?.projectSettings?.decayEnabled !== false
          const fallbackUpdated = Number.isFinite(tree?.updatedAt) ? tree.updatedAt : 0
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
                      const titleHit = searchQ !== '' && String(section.title ?? '').toLowerCase().includes(searchQ)
                      const previewHit = searchQ !== '' && String(section.preview ?? '').toLowerCase().includes(searchQ)
                      const hitKey = titleHit && previewHit ? 'overview.hitBoth' : (titleHit ? 'overview.hitTitle' : (previewHit ? 'overview.hitPreview' : ''))
                      const ageBase = Number(section.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
                      const ageDays = decayOn && ageBase > 0 ? Math.max(0, Math.floor((Date.now() - ageBase) / 86400000)) : 0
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
                          hitKey !== '' ? h('span', { className: 'fm-hit-reason', title: t(hitKey) }, t(hitKey)) : null,
                          ageDays >= 14 ? h('span', { className: 'fm-item-age' }, t('overview.itemAge', { days: ageDays })) : null,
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
      const stateLabel = healthCodes.length > 0 && state === 'ready'
        ? t('state.attentionCount', { count: healthCodes.length })
        : t(STATES[state] ?? 'state.missing')
      const fileState = overview === null ? 'missing' : state
      const noteText = refreshMeta(t, refreshNote)
      const title = projectName(workspace || overview?.workspace || '') || t('panel.title')
      const displayPath = resolvedWorkspace || workspace || overview?.workspace || ''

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
            uiLocale,
            onChangeUiLocale: writeUiLocalePref,
            prefs,
            updatePrefs,
            status: overview?.status ?? {},
            habits: overview?.projectHabits ?? {},
            projectSettings: overview?.projectSettings ?? null,
            hasMemory: overview === null ? true : overview.tree?.exists === true,
            settingsBusy,
            projectSettingsBusy,
            initializeBusy,
            buildParams: withParams,
            onHabitsChanged: () => { load(true, false) },
            onSaveSettings: saveSettings,
            onSaveProjectSettings: saveProjectSettings,
            onInitialize: initializeMemory,
            onDeleteMemory: deleteProjectMemory,
            onBack: () => selectTab(lastTabRef.current === 'settings' ? 'overview' : lastTabRef.current),
            backLabel: t('settings.backToMemory'),
            workspace: workspace || overview?.workspace || '',
            file: overview?.file ?? 'PROJECT_MEMORY.md',
            rules: overview?.rules ?? null,
            copiedKey,
            onCopyPath: () => handleCopy(workspace || overview?.workspace || '', 'path', 'toast.pathCopied', false),
            onReset: () => {
              resetPrefs()
              showToast(t('toast.preferencesReset'))
            },
          }),
        )
      } else if (tab === 'history') {
        content = h(HistoryPanel, {
          t,
          uiLocale,
          buildParams: withParams,
          revision: overview?.revision ?? '',
          retentionDays: overview?.projectSettings?.historyRetentionDays ?? 0,
          onRetentionChange: (days) => saveProjectSettings({ historyRetentionDays: days }),
          onRestored: () => { load(true, false) },
        })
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
                displayPath !== ''
                  ? h('span', { className: 'fm-path-chip', title: displayPath },
                    h(Icon, { name: 'file', size: 11 }),
                    h('span', { className: 'fm-path-chip-text' }, displayPath),
                  )
                  : null,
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
          style: {
          '--fm-tab': tabIndex,
          '--fm-tab-width': `calc((100% - ${8 + (TAB_IDS.length - 1) * 3}px) / ${TAB_IDS.length})`,
        },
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
          name: id === 'overview' ? 'home' : id === 'handoff' ? 'book' : id === 'tree' ? 'layers' : id === 'history' ? 'clock' : 'settings',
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
      h(AnnouncementPopup, { t }),
      )
    }

