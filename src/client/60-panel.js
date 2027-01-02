    function panelDetailView(data, fallbackTitle = '') {
      const source = data !== null && typeof data === 'object' ? data : {}
      const content = typeof source.content === 'string' ? source.content : ''
      return {
        title: source.title ?? fallbackTitle,
        file: source.file ?? '',
        content,
        lines: source.lines ?? 0,
        chars: source.chars ?? content.length,
        revision: source.revision ?? '',
        updatedAt: source.updatedAt ?? 0,
        kind: typeof source.kind === 'string' ? source.kind : '',
        appliesTo: typeof source.appliesTo === 'string' ? source.appliesTo : '',
        reviewAt: typeof source.reviewAt === 'string' ? source.reviewAt : '',
        reviewDue: source.reviewDue === true,
        occurredAt: typeof source.occurredAt === 'string' ? source.occurredAt : '',
        writtenAt: typeof source.writtenAt === 'string' ? source.writtenAt : '',
        supersededBy: typeof source.supersededBy === 'string' ? source.supersededBy : '',
        superseded: source.superseded === true,
        status: typeof source.status === 'string' && source.status !== '' ? source.status : (source.superseded === true ? 'superseded' : 'active'),
        provenance: source.provenance !== null && typeof source.provenance === 'object' ? source.provenance : null,
        related: Array.isArray(source.related) ? source.related : [],
      }
    }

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
      const workspaceCachedOverview = workspace !== '' ? peekWorkspaceOverview(workspace) : null
      const cachedOverview = sessionCachedOverview ?? workspaceCachedOverview
      const [overview, setOverview] = useState(cachedOverview)
      const overviewRef = useRef(null)
      overviewRef.current = overview
      const [loading, setLoading] = useState(cachedOverview === null)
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
      const [storedPrefs, updatePrefs, resetPrefs] = useUiPrefs(resolvedWorkspace)
      const [catFilter, setCatFilter] = useState('all')
      const [dirQuery, setDirQuery] = useState('')
      const [fullText, setFullText] = useState(false)
      const [scopeFilter, setScopeFilter] = useState('')
      const [searchPage, setSearchPage] = useState(null)
      useEffect(() => { setScopeFilter(''); setSearchPage(null); setTreeView('list') }, [resolvedWorkspace, sessionId])
      const [collapsed, setCollapsed] = useState({})
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [projectSettingsBusy, setProjectSettingsBusy] = useState(false)
      const [initializeBusy, setInitializeBusy] = useState(false)
      const [globalUi] = useGlobalUiPrefs()
      const prefs = withGlobalAppearancePrefs(storedPrefs, globalUi)
      const [scrollMode, setScrollMode] = useState('self')
      const [botFlash, setBotFlash] = useState('')
      const [trustBusy, setTrustBusy] = useState(false)
      const [metaBusy, setMetaBusy] = useState(false)
      const [treeView, setTreeView] = useState('list')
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
      const rootRef = useRef(null)
      const tabsRef = useRef(null)
      const tabsAnchorRef = useRef(null)
      const botFlashTimer = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
        if (botFlashTimer.current !== null) clearTimeout(botFlashTimer.current)
      }, [])

      // 关系图里点开条目时不再自动滚动整页：目录页右栏详情固定可见，避免点击节点时页面抽动。

      // 滚动责任按真实宿主结构决定：有会话滚动容器则交给宿主，否则（总览/设置进入项目）由根节点自己滚动。
      useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        const sync = () => {
          const next = shouldHandPanelScrollToHost(root) ? 'host' : 'self'
          setScrollMode((prev) => (prev === next ? prev : next))
        }
        sync()
        if (typeof window === 'undefined') return undefined
        let observer = null
        if (typeof window.ResizeObserver === 'function') {
          observer = new window.ResizeObserver(sync)
          observer.observe(root)
          if (root.parentElement) observer.observe(root.parentElement)
        }
        window.addEventListener('resize', sync)
        return () => {
          if (observer) observer.disconnect()
          window.removeEventListener('resize', sync)
        }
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
        if (botFlashTimer.current !== null) clearTimeout(botFlashTimer.current)
        setBotFlash(bad ? 'failed' : 'success')
        botFlashTimer.current = setTimeout(() => {
          botFlashTimer.current = null
          setBotFlash('')
        }, 1400)
        if (botFlashTimer.current !== null && typeof botFlashTimer.current === 'object' && typeof botFlashTimer.current.unref === 'function') botFlashTimer.current.unref()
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
            : (errorTextFor(t, failure))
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
          showToast(errorTextFor(t, failure), true)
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
          if (typeof data?.workspace === 'string' && data.workspace !== '') rememberWorkspaceOverview(data.workspace, data)
          if (silent && prev !== null) {
            setRefreshNote({ at: Date.now(), changed })
            if (announce) showToast(changed ? t('toast.refreshedChanged') : t('toast.refreshedSame'))
          }
          const openDetail = detailRef.current
          if (openDetail !== null) {
            try {
              const fresh = await request(`${API}/section${withParams({ title: openDetail.title })}`)
              if (mine === seq.current) setDetail(panelDetailView(fresh, openDetail.title))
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
          showToast(errorTextFor(t, failure), true)
          return false
        } finally {
          setInitializeBusy(false)
        }
      }, [initializeBusy, load, showToast, t, withParams])

      const setWorkspaceTrust = useCallback(async (trusted) => {
        if (trustBusy) return false
        setTrustBusy(true)
        try {
          await request(`${API}/workspace-trust${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ trusted }),
          })
          showToast(trusted ? t('trust.enabled') : t('trust.disabled'))
          await load(true, false)
          return true
        } catch (failure) {
          showToast(errorTextFor(t, failure), true)
          return false
        } finally {
          setTrustBusy(false)
        }
      }, [trustBusy, withParams, showToast, t, load])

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
          showToast(errorTextFor(t, failure), true)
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
        if (overview !== null) {
          const cacheWorkspace = typeof overview.workspace === 'string' && overview.workspace !== ''
            ? overview.workspace
            : (typeof workspace === 'string' ? workspace : '')
          if (cacheWorkspace !== '') rememberWorkspaceOverview(cacheWorkspace, overview)
        }
      }, [overview, sessionId, canUseSessionCache, workspace])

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
        if (ok && (key === 'healthPrompt' || key === 'decayPrompt')) {
          if (await markTidyBaselineRequest(resolvedWorkspaceRef.current)) refreshQuiet()
        }
        if (ok && key !== '') {
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          setCopiedKey(key)
          copyTimer.current = setTimeout(() => {
            copyTimer.current = null
            setCopiedKey('')
          }, 1800)
        }
      }, [showToast, t, refreshQuiet])

      const selectTab = useCallback((id, focus = false) => {
        tabTouchedRef.current = true
        if (id !== 'settings') lastTabRef.current = id
        const root = rootRef.current
        const anchor = tabsAnchorRef.current
        const scroller = findScrollContainer(root)
        if (root && anchor && scroller) {
          const scrollerRect = scroller.getBoundingClientRect()
          const anchorRect = anchor.getBoundingClientRect()
          const tabsStart = anchorRect.top - scrollerRect.top + scroller.scrollTop
          if (scroller.scrollTop > tabsStart + 2) {
            const behavior = prefs?.motion === 'reduced' || prefersReducedMotion() ? 'auto' : 'smooth'
            if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: tabsStart, behavior })
            else scroller.scrollTop = tabsStart
          }
        }
        setTab(id)
        if (focus && typeof document !== 'undefined') {
          setTimeout(() => {
            const node = document.getElementById(`fm-tab-${id}`)
            if (node && typeof node.focus === 'function') node.focus()
          }, 0)
        }
      }, [prefs?.motion])

      useEffect(() => {
        if (tab !== 'tree' || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          const editable = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true
          const key = String(event?.key ?? '').toLowerCase()
          if (key === 'k' && (event?.ctrlKey || event?.metaKey) && !event?.altKey && !editable) {
            const node = typeof document.getElementById === 'function' ? document.getElementById('fm-dir-search') : null
            if (!node || typeof node.focus !== 'function') return
            event.preventDefault()
            node.focus()
            if (typeof node.select === 'function') node.select()
            return
          }
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey || editable) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-dir-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [tab])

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
          setDetail(panelDetailView(data, title))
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

      const saveDetailMeta = useCallback(async (patch) => {
        const current = detailRef.current
        if (!current || metaBusy) return false
        setMetaBusy(true)
        try {
          const data = await request(`${API}/section-meta${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              title: current.title,
              expectedRevision: current.revision,
              ...patch,
            }),
          })
          if (!data?.ok) throw new Error(data?.message || t('detail.metaSaved'))
          showToast(t('detail.metaSaved'))
          await load(true, false, true)
          return true
        } catch (failure) {
          showToast(errorTextFor(t, failure), true)
          return false
        } finally {
          setMetaBusy(false)
        }
      }, [load, metaBusy, showToast, t, withParams])

      const setDetailAutoRecall = useCallback(async (enabled) => {
        const current = detailRef.current
        if (!current) return false
        const existing = Array.isArray(overviewRef.current?.projectSettings?.autoRecallMutedTitles)
          ? overviewRef.current.projectSettings.autoRecallMutedTitles
          : []
        const next = enabled
          ? existing.filter((name) => name !== current.title)
          : [...new Set([...existing, current.title])]
        const ok = await saveProjectSettings({ autoRecallMutedTitles: next })
        if (ok) showToast(t(enabled ? 'toast.recallUnmuted' : 'toast.recallMuted'))
        return ok
      }, [saveProjectSettings, showToast, t])

      // 从状态菜单“本轮参考”点击条目：切到目录并打开对应详情；面板未挂载时读取 pending 意图。
      useEffect(() => {
        const openFromIntent = (intent) => {
          const title = typeof intent?.title === 'string' ? intent.title.trim() : ''
          if (title === '') return
          const target = resolvedWorkspaceRef.current
          if (target !== '' && normalizedWorkspacePath(intent.workspace) !== normalizedWorkspacePath(target)) return
          tabTouchedRef.current = true
          lastTabRef.current = 'tree'
          setTab('tree')
          setCatFilter('all')
          setDirQuery('')
          setScopeFilter('')
          openSection(title)
        }
        const pending = typeof consumeOpenEntryIntent === 'function' ? consumeOpenEntryIntent(resolvedWorkspaceRef.current) : null
        if (pending) openFromIntent(pending)
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onOpen = (event) => {
          const intent = event?.detail
          if (!intent) return
          if (pendingEntryIntent === intent) pendingEntryIntent = null
          openFromIntent(intent)
        }
        window.addEventListener(OPEN_ENTRY_EVENT, onOpen)
        return () => window.removeEventListener(OPEN_ENTRY_EVENT, onOpen)
      }, [resolvedWorkspace, props?.navigationNonce, openSection])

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
      const searchText = String(dirQuery ?? '').trim()
      const query = searchText.toLowerCase()
      const scopes = [...new Set(sections.map((s) => s.appliesTo).filter(Boolean))].sort()
      const scope = scopes.includes(scopeFilter) ? scopeFilter : ''
      const searching = fullText && tab === 'tree' && query !== ''
      const searchKey = JSON.stringify([sessionId, resolvedWorkspace, overview?.revision, searchText, scope])
      useEffect(() => {
        if (!searching) return
        let active = true
        const timer = setTimeout(async () => {
          try {
            const result = await request(`${API}/search${withParams()}`, 8000, {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ query: searchText, appliesTo: scope, top: 20 }),
            })
            if (active) setSearchPage({ key: searchKey, result })
          } catch {
            if (active) setSearchPage({ key: searchKey, failed: true })
          }
        }, 220)
        return () => { active = false; clearTimeout(timer) }
      }, [searching, searchKey, withParams])
      const page = searching && searchPage?.key === searchKey ? searchPage : null
      const byTitle = new Map(sections.map((row) => [row.title, row]))
      const hits = (page?.result?.items ?? []).filter((hit) => byTitle.has(hit.title)).map((hit) => ({
        ...byTitle.get(hit.title), preview: hit.excerpt, score: hit.score, reason: hit.reason,
        chars: Number.isFinite(Number(hit.chars)) ? Number(hit.chars) : byTitle.get(hit.title).chars,
        tokens: Number.isFinite(Number(hit.tokens)) ? Number(hit.tokens) : 0,
        lines: Number.isFinite(Number(hit.lines)) ? Number(hit.lines) : byTitle.get(hit.title).lines,
        excerptOnly: true,
      }))
      const filteredGroups = searching
        ? (hits.length ? [{ id: 'ranked', icon: 'search', key: 'dir.ranked', sections: hits }] : [])
        : groups
        .filter((group) => activeCat === 'all' || group.id === activeCat)
        .map((group) => ({
          ...group,
          sections: group.sections.filter((section) => {
            if (scope && section.appliesTo !== scope) return false
            if (query === '') return true
            const haystack = `${section.title ?? ''} ${section.preview ?? ''}`.toLowerCase()
            return haystack.includes(query)
          }),
        }))
        .filter((group) => group.sections.length > 0)
      const hasDirFilter = scope !== '' || query !== '' || activeCat !== 'all'
      const matchedCount = filteredGroups.reduce((total, group) => total + group.sections.length, 0)
      const collapsedMap = collapsed !== null && typeof collapsed === 'object' ? collapsed : {}
      const panelContext = {
        overview, t, tree, status, prefs, copiedKey, workspace, resolvedWorkspaceRef, withParams,
        handleCopy, load, refreshQuiet, selectTab, openSection, setCatFilter, setDirQuery,
        openEntry: (title) => { openSection(title) },
        initializeBusy, initializeMemory, closeDetail, treeView, setTreeView,
        firstLoad, groups, sections, healthCodes, reviewIssues,
        fullText, setFullText, scopes, scope, setScopeFilter, searching, page,
        saveProjectSettings, projectSettingsBusy, metaBusy, saveDetailMeta, setDetailAutoRecall,
        setWorkspaceTrust, trustBusy,
        activeCat, dirQuery, filteredGroups, detail, collapsedMap, setCollapsed, hasDirFilter, matchedCount,
      }
      const hasDetail = detail !== null || detailLoading !== null
      const tabIndex = Math.max(0, TAB_IDS.indexOf(tab))
      const stateLabel = healthCodes.length > 0 && state === 'ready'
        ? t('state.attentionCount', { count: healthCodes.length })
        : t(STATES[state] ?? 'state.missing')
      const fileState = overview === null ? 'missing' : state
      let heroBotState = 'idle'
      if (overview === null && loading) heroBotState = 'loading'
      else if (state === 'error') heroBotState = 'error'
      else if (state === 'disabled') heroBotState = 'disabled'
      else if (state === 'missing') heroBotState = 'missing'
      else if (state === 'empty') heroBotState = 'empty'
      else if (settingsBusy || projectSettingsBusy || initializeBusy) heroBotState = 'saving'
      else if (refreshing) heroBotState = 'refreshing'
      else if (loading || detailLoading !== null) heroBotState = 'loading'
      else if (tab === 'tree' && hasDirFilter) heroBotState = matchedCount === 0 ? 'noResults' : 'searching'
      else if (botFlash !== '') heroBotState = botFlash
      else if (detail !== null) heroBotState = 'reading'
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
            workspaceTrusted: overview === null ? true : overview.workspaceTrusted !== false,
            onSetWorkspaceTrust: setWorkspaceTrust,
            trustBusy,
            hasMemory: overview === null ? true : overview.tree?.exists === true,
            settingsBusy,
            projectSettingsBusy,
            initializeBusy,
            buildParams: withParams,
            onHabitsChanged: () => { load(true, false) },
            onTidyBaseline: refreshQuiet,
            onSaveSettings: saveSettings,
            onSaveProjectSettings: saveProjectSettings,
            onNotify: showToast,
            onLearning: () => selectTab('learning'),
            onOpenGlobalAppearance: typeof props.onOpenGlobalAppearance === 'function' ? props.onOpenGlobalAppearance : undefined,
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
      } else if (tab === 'learning') {
        content = h(LearningPanel, {
          key: resolvedWorkspace || sessionId, t, uiLocale, buildParams: withParams, workspace: resolvedWorkspace,
          revision: overview?.revision, settings: overview?.projectSettings ?? {}, onChange: refreshQuiet,
          onSave: saveProjectSettings, saving: projectSettingsBusy, onSettings: () => selectTab('settings'), onHistory: () => selectTab('history'),
        })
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
      } else if (tab === 'tree') {
        const graphView = treeView === 'graph'
        const treePane = h('div', {
          key: tab,
          className: 'fm-tree-pane fm-anim',
          id: `fm-panel-${tab}`,
          role: 'tabpanel',
          'aria-labelledby': `fm-tab-${tab}`,
        },
          h('div', {
            className: 'fm-subtabs',
            role: 'tablist',
            'aria-label': t('dir.viewLabel'),
            style: { '--fm-sub-index': graphView ? 1 : 0 },
          },
            h('span', { className: 'fm-subtab-ind', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'fm-subtab-list',
              className: `fm-subtab${!graphView ? ' is-on' : ''}`,
              'aria-selected': !graphView ? 'true' : 'false',
              onClick: () => setTreeView('list'),
            }, t('dir.viewList')),
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'fm-subtab-graph',
              className: `fm-subtab${graphView ? ' is-on' : ''}`,
              'aria-selected': graphView ? 'true' : 'false',
              onClick: () => setTreeView('graph'),
            }, t('dir.viewGraph')),
          ),
          graphView
            ? h(MemoryGraphPanel, { c: panelContext, standalone: true, embedded: true })
            : panelOutlineTab(panelContext),
        )
        const sidePane = h('div', { className: 'fm-side' },
          detailLoading !== null
            ? panelSkeletonCard(6)
            : (detail !== null
              ? panelDetailCard(panelContext)
              : h('div', { className: 'fm-card fm-detail-empty' },
                h(Icon, { name: 'book', size: 22 }),
                h('div', { className: 'fm-detail-empty-text' }, t('outline.hint')),
              )),
        )
        content = h('div', { className: `fm-layout split is-directory${hasDetail ? ' has-detail' : ''}${graphView ? ' is-graph' : ''}` },
          treePane,
          sidePane,
        )
      } else {
        content = h('div', {
          key: tab,
          className: 'fm-main fm-anim',
          id: `fm-panel-${tab}`,
          role: 'tabpanel',
          'aria-labelledby': `fm-tab-${tab}`,
        }, panelOverviewTab(panelContext))
      }

      return h('div', {
        ref: rootRef,
        className: 'fm-root',
        'data-dsh-meta-memory': '1',
        'data-fm-scroll': scrollMode,
        'data-fm-tab': tab,
        'data-state': fileState,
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
        'data-bot-watermark': globalUi.bot?.inWatermark === false ? 'off' : 'on',
        'data-bot-empty': globalUi.bot?.inEmpty === false ? 'off' : 'on',
        style: { ...(accentStyleFor(prefs) || {}), ...(globalUiFontStyle(globalUi) || {}) },
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          globalUi.bot?.inHero !== false
            ? h('div', { className: 'fm-hero-icon fm-hero-bot' }, h(BotFace, { state: heroBotState, size: 60, variant: 'hero' }))
            : null,
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, title, fmHelpTip(t('panel.subtitle'))),
            overview !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' }, h('span', { className: 'fm-orb', 'aria-hidden': 'true' }), stateLabel),
                displayPath !== ''
                  ? h('button', {
                    type: 'button',
                    className: 'fm-path-chip',
                    'data-copied': copiedKey === 'path' ? 'true' : 'false',
                    title: copiedKey === 'path' ? t('toast.pathCopied') : `${t('panel.copyPath')} · ${displayPath}`,
                    'aria-label': copiedKey === 'path' ? t('toast.pathCopied') : `${t('panel.copyPath')} ${displayPath}`,
                    onClick: () => handleCopy(displayPath, 'path', 'toast.pathCopied'),
                  },
                    h(Icon, { name: copiedKey === 'path' ? 'check' : 'file', size: 11 }),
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

        h('span', { ref: tabsAnchorRef, className: 'fm-tabs-anchor', 'aria-hidden': 'true' }),

        h('div', {
          ref: tabsRef,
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
        h(ScrollProgressLine, { rootRef, anchorRef: tabsRef, sticky: tab !== 'settings' }),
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
          name: id === 'overview' ? 'home' : id === 'handoff' ? 'book' : id === 'tree' ? 'layers' : id === 'graph' ? 'flow' : id === 'history' ? 'clock' : id === 'learning' ? 'spark' : 'settings',
          size: 13,
        }),
        h('span', null, t(`tab.${id}`)))),
        ),

        content,

        h(PluginFoot, { rootRef, motion: prefs.motion, t }),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: toast.bad ? 'alert' : 'status', 'aria-live': toast.bad ? 'assertive' : 'polite', 'aria-atomic': 'true' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      h(AnnouncementPopup, { t }),
      )
    }

