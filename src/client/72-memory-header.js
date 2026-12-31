    /** 当前对话页右上角的「元记忆」按钮：点击展开丝滑菜单，圆点显示状态，带主动沉淀入口。 */
    function MemoryHeaderButton(props) {
      useAutoUpdateCheck()
      const [tr, uiLocale] = usePluginT(props?.t)
      const [globalUi] = useGlobalUiPrefs()
      const headerBotColor = typeof globalUi?.bot?.color === 'string' && globalUi.bot.color !== '' ? globalUi.bot.color : 'auto'
      const open = props?.open
      const selectConversationView = typeof props?.selectView === 'function' ? props.selectView : null
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      const useSessionsHook = typeof props?.useSessions === 'function' ? props.useSessions : noSessions
      const sessionBlank = useSessionsHook((state) => state?.byId?.[sessionId]?.blank === true) === true
      const sessionCwd = useSessionsHook((state) => {
        const row = state?.byId?.[sessionId]
        const value = row?.cwd ?? row?.projectionValues?.workingDirectory
        return typeof value === 'string' ? value : ''
      }) || ''
      const usePortalHook = typeof props?.useDocumentPortal === 'function' ? props.useDocumentPortal : noPortal
      const Portal = usePortalHook()
      const anchorRef = useRef(null)
      const menuRef = useRef(null)
      const popupRef = useRef(null)
      const inputRef = useRef(null)
      const menuTimer = useRef(null)
      const writeTimer = useRef(null)
      const copiedTimer = useRef(null)
      const [guideOpen, setGuideOpen] = useState(false)
      const [dismissed, setDismissed] = useState(false)
      const [portalPos, setPortalPos] = useState(null)
      const [menuPhase, setMenuPhase] = useState('closed')
      const [menuPos, setMenuPos] = useState(null)
      const [status, setStatus] = useState({ phase: 'loading', enabled: true, projectEnabled: true, exists: false, entries: 0, updatedAt: 0, reviewCodes: [], workspace: '', memoryStyle: 'standard' })
      const statusRef = useRef(status)
      statusRef.current = status
      const [write, setWrite] = useState(null)
      const [recallTrace, setRecallTrace] = useState(null)
      const [turnWrites, setTurnWrites] = useState([])
      const [undoWriteId, setUndoWriteId] = useState('')
      const [undoWriteBusy, setUndoWriteBusy] = useState(false)
      const [writeNote, setWriteNote] = useState('')
      const [mutedTitles, setMutedTitles] = useState([])
      const mutedTitlesRef = useRef([])
      mutedTitlesRef.current = mutedTitles
      const [mutingTitle, setMutingTitle] = useState('')
      const [recallNote, setRecallNote] = useState('')
      const [feedbackBusy, setFeedbackBusy] = useState('')
      const [feedbackState, setFeedbackState] = useState({})
      const [scoreOpen, setScoreOpen] = useState({})
      const [sessionRecallPaused, setSessionRecallPaused] = useState(false)
      const [sessionRecallBusy, setSessionRecallBusy] = useState(false)
      const recallSeq = useRef(0)
      const [rememberOpen, setRememberOpen] = useState(false)
      const [rememberText, setRememberText] = useState('')
      const [rememberError, setRememberError] = useState('')
      const [copiedHint, setCopiedHint] = useState('')
      const [linkFace, setLinkFace] = useState(null)
      const [aiFace, setAiFace] = useState(null)
      const aiTimerRef = useRef(null)
      const aiPrefsRef = useRef({ aiCall: globalUi?.bot?.aiCall === true, aiOutfit: globalUi?.bot?.aiOutfit === true })
      aiPrefsRef.current = { aiCall: globalUi?.bot?.aiCall === true, aiOutfit: globalUi?.bot?.aiOutfit === true }
      const linkSeqRef = useRef(0)
      const prevWritePhaseRef = useRef('')

      const placeMenu = useCallback(() => {
        try {
          const rect = anchorRef.current?.getBoundingClientRect?.()
          if (!rect) return
          const width = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : rect.right
          setMenuPos({
            top: Math.max(8, Math.round(rect.bottom + 8)),
            right: Math.max(8, Math.round(width - rect.right)),
          })
        } catch { /* 位置算不出来时使用默认 fixed 坐标 */ }
      }, [])

      const refreshStatus = useCallback(async () => {
        if (sessionId === '') return
        const params = new URLSearchParams({ session: sessionId })
        if (sessionCwd !== '') params.set('workspace', sessionCwd)
        try {
          const data = await request(`${API}/overview?${params.toString()}`)
          const issues = Array.isArray(data?.review?.issues) ? data.review.issues : []
          setStatus({
            phase: 'ready',
            enabled: data?.projectSettings?.enabled !== false,
            projectEnabled: data?.projectSettings?.enabled !== false,
            exists: data?.tree?.exists === true,
            entries: Number.isFinite(data?.tree?.entries) ? data.tree.entries : 0,
            updatedAt: Number.isFinite(data?.tree?.updatedAt) ? data.tree.updatedAt : 0,
            reviewCodes: issues.map((item) => (typeof item === 'string' ? item : item?.code)).filter(Boolean),
            workspace: typeof data?.workspace === 'string' ? data.workspace : sessionCwd,
            memoryStyle: typeof data?.projectSettings?.memoryStyle === 'string' ? data.projectSettings.memoryStyle : 'standard',
          })
          const muted = Array.isArray(data?.projectSettings?.autoRecallMutedTitles)
            ? data.projectSettings.autoRecallMutedTitles.filter((item) => typeof item === 'string' && item.trim() !== '')
            : []
          setMutedTitles(muted)
          const mineRecall = ++recallSeq.current
          const latestParams = new URLSearchParams({ session: sessionId })
          if (sessionCwd !== '') latestParams.set('workspace', sessionCwd)
          try {
            const latest = await request(`${API}/recall-latest?${latestParams.toString()}`)
            if (mineRecall === recallSeq.current && latest?.ok === true) {
              setRecallTrace(latest.trace !== null && typeof latest.trace === 'object' ? latest.trace : null)
              setTurnWrites(Array.isArray(latest.writes) ? latest.writes.filter((item) => item !== null && typeof item === 'object' && typeof item.title === 'string' && item.title !== '') : [])
            }
          } catch { /* 本轮参考暂不可用时不阻塞状态显示 */ }
        } catch {
          setStatus((prev) => prev.phase === 'ready' ? prev : { ...prev, phase: 'error' })
        }
      }, [sessionId, sessionCwd])

      useEffect(() => {
        if (sessionId === '') return undefined
        let cancelled = false
        refreshStatus().then(() => { if (cancelled) return })
        return () => { cancelled = true }
      }, [sessionId, sessionCwd, refreshStatus])

      useEffect(() => {
        recallSeq.current += 1
        setRecallTrace(null)
        setTurnWrites([])
        setUndoWriteId('')
        setWriteNote('')
        setMutedTitles([])
        setMutingTitle('')
        setRecallNote('')
      }, [sessionId, sessionCwd])

      const activeWorkspace = status.workspace || sessionCwd

      // 写入状态事件：本地 SSE 推送，不轮询；SSE 不可用时保持普通状态刷新。
      useEffect(() => {
        if (sessionId === '' || typeof EventSource === 'undefined') return undefined
        let source = null
        let timer = null
        let retry = 0
        let disposed = false
        const schedule = () => {
          if (disposed || timer !== null) return
          const delay = Math.min(15000, 1000 * (2 ** Math.min(retry, 3)))
          retry += 1
          timer = setTimeout(() => { timer = null; connect() }, delay)
        }
        const connect = () => {
          if (disposed) return
          try { const next = new EventSource(`${API}/events?session=${encodeURIComponent(sessionId)}`); attach(next) } catch { schedule(); return }
        }
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible' && source === null) {
            if (timer !== null) { clearTimeout(timer); timer = null }
            connect()
          }
        }
        const matches = (workspace) => {
          const current = statusRef.current.workspace || sessionCwd
          if (current === '') return true
          return normalizedWorkspacePath(String(workspace ?? '')) === normalizedWorkspacePath(current)
        }
        const clearWriteTimer = () => {
          if (writeTimer.current !== null) {
            clearTimeout(writeTimer.current)
            writeTimer.current = null
          }
        }
        const onMessage = (event) => {
          let payload = null
          try { payload = JSON.parse(String(event?.data ?? '')) } catch { return }
          if (payload === null || typeof payload !== 'object' || !matches(payload.workspace)) return
          if (payload.type === 'xiaoyuan') {
            const prefs = aiPrefsRef.current
            if (prefs.aiCall !== true) return
            const action = payload.action === 'emote' ? 'emote' : (payload.action === 'outfit' ? 'outfit' : (payload.action === 'say' ? 'say' : ''))
            if (action === '') return
            if (action === 'outfit' && prefs.aiOutfit !== true) return
            const line = typeof payload.line === 'string' ? payload.line.trim().slice(0, 40) : ''
            if (action === 'say' && line === '') return
            const expression = typeof payload.expression === 'string' ? payload.expression.slice(0, 24) : ''
            if (action === 'emote' && expression === '') return
            const outfit = typeof payload.outfit === 'string' ? payload.outfit.slice(0, 24) : ''
            if (action === 'outfit' && outfit === '') return
            const raw = Number(payload.duration)
            const duration = Number.isFinite(raw) ? Math.max(1500, Math.min(15000, Math.round(raw))) : (action === 'outfit' ? 8000 : (action === 'emote' ? 3200 : 3600))
            const id = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
            setAiFace({ id, action, line, expression, outfit, duration })
            if (aiTimerRef.current !== null) clearTimeout(aiTimerRef.current)
            aiTimerRef.current = setTimeout(() => {
              aiTimerRef.current = null
              setAiFace((prev) => (prev !== null && prev.id === id ? null : prev))
            }, duration + 260)
            return
          }
          if (payload.type === 'recall') {
            if (typeof payload.sessionId === 'string' && payload.sessionId !== '' && sessionId !== '' && payload.sessionId !== sessionId) return
            const trace = payload.trace !== null && typeof payload.trace === 'object' ? payload.trace : null
            recallSeq.current += 1
            setRecallTrace(trace)
            return
          }
          if (payload.type === 'learning-end') {
            if (payload.changed) refreshStatus()
            return
          }
          if (payload.type === 'write-start') {
            clearWriteTimer()
            setWrite({ phase: 'writing', title: typeof payload.title === 'string' ? payload.title : '' })
          } else if (payload.type === 'write-end') {
            clearWriteTimer()
            if (payload.ok === true || payload.ok === false) {
              playYuanSound(payload.ok ? 'success' : 'failed', readGlobalUiPrefs()?.bot)
            }
            const title = typeof payload.title === 'string' ? payload.title : ''
            if (payload.ok === true) {
              setWrite({ phase: 'success', title })
              writeTimer.current = setTimeout(() => { writeTimer.current = null; setWrite(null) }, 2600)
            } else {
              setWrite({ phase: 'failed', title })
              writeTimer.current = setTimeout(() => { writeTimer.current = null; setWrite(null) }, 3600)
            }
            refreshStatus()
          }
        }
        const attach = (src) => {
          source = src
          src.onopen = () => { retry = 0 }
          src.onmessage = onMessage
          src.onerror = () => {
            try { source?.close?.() } catch { /* 忽略 */ }
            source = null
            schedule()
          }
        }
        if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', onVisible)
        connect()
        return () => {
          disposed = true
          if (timer !== null) clearTimeout(timer)
          if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', onVisible)
          clearWriteTimer()
          try { source?.close?.() } catch { /* 忽略 */ }
        }
      }, [sessionId, sessionCwd, refreshStatus])

      useEffect(() => () => {
        if (menuTimer.current !== null) clearTimeout(menuTimer.current)
        if (writeTimer.current !== null) clearTimeout(writeTimer.current)
        if (aiTimerRef.current !== null) clearTimeout(aiTimerRef.current)
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current)
      }, [])

      const closeMenu = useCallback(() => {
        setRememberOpen(false)
        setRememberError('')
        setMenuPhase((prev) => {
          if (prev === 'closed' || prev === 'closing') return prev
          if (menuTimer.current !== null) clearTimeout(menuTimer.current)
          menuTimer.current = setTimeout(() => {
            menuTimer.current = null
            setMenuPhase('closed')
          }, 130)
          return 'closing'
        })
      }, [])

      const toggleMenu = useCallback(() => {
        if (menuPhase === 'open' || menuPhase === 'opening') {
          closeMenu()
          return
        }
        if (menuTimer.current !== null) { clearTimeout(menuTimer.current); menuTimer.current = null }
        placeMenu()
        setRecallNote('')
        refreshStatus()
        setGuideOpen(false)
        setDismissed(true)
        if (sessionCwd !== '') markOnboardingSeen(sessionCwd)
        setMenuPhase('opening')
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(() => setMenuPhase('open')))
        } else {
          setTimeout(() => setMenuPhase('open'), 0)
        }
      }, [menuPhase, closeMenu, placeMenu, refreshStatus, sessionCwd])

      useEffect(() => {
        if (menuPhase === 'closed' || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          const target = event?.target
          if (anchorRef.current?.contains?.(target) || menuRef.current?.contains?.(target)) return
          closeMenu()
        }
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            event.preventDefault()
            closeMenu()
            if (anchorRef.current?.querySelector?.('button')) anchorRef.current.querySelector('button').focus()
          }
        }
        const onLayout = () => placeMenu()
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('resize', onLayout)
        window.addEventListener('scroll', onLayout, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('resize', onLayout)
          window.removeEventListener('scroll', onLayout, true)
        }
      }, [menuPhase, closeMenu, placeMenu])

      useEffect(() => {
        if (rememberOpen && menuPhase === 'open' && inputRef.current && typeof inputRef.current.focus === 'function') {
          inputRef.current.focus()
        }
      }, [rememberOpen, menuPhase])

      useEffect(() => {
        if (copiedHint === '') return undefined
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current)
        copiedTimer.current = setTimeout(() => { copiedTimer.current = null; setCopiedHint('') }, 2600)
        return () => { if (copiedTimer.current !== null) clearTimeout(copiedTimer.current) }
      }, [copiedHint])

      function flashCopied(key) {
        setCopiedHint(key)
      }

      const copyAndFlash = useCallback(async (text, messageKey) => {
        const mode = await deliverPrompt(text)
        if (mode !== 'failed') {
          const hintKey = mode === 'copied'
            ? messageKey
            : (mode === 'appended' ? 'toast.promptAppended' : (mode === 'exists' ? 'toast.promptAlready' : 'toast.promptFilled'))
          if (menuPhase !== 'open' && menuPhase !== 'opening') {
            const prev = copiedHint
            setCopiedHint(hintKey)
            if (prev === hintKey && copiedTimer.current !== null) clearTimeout(copiedTimer.current)
          } else {
            flashCopied(hintKey)
          }
        }
        return mode !== 'failed'
      }, [menuPhase, copiedHint])

      const placePopup = () => {
        try {
          const rect = anchorRef.current?.getBoundingClientRect?.()
          if (!rect) return
          const width = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : rect.right
          setPortalPos({
            top: Math.max(8, Math.round(rect.bottom + 8)),
            right: Math.max(8, Math.round(width - rect.right)),
          })
        } catch { /* 位置算不出来时使用默认 fixed 坐标 */ }
      }

      useEffect(() => {
        if (sessionId === '' || sessionCwd === '' || dismissed || onboardingSeen(sessionCwd)) {
          setGuideOpen(false)
          return undefined
        }
        if (status.phase === 'loading') return undefined
        if (status.phase === 'ready' && status.exists !== true && status.projectEnabled !== false) {
          placePopup()
          setGuideOpen(true)
        } else {
          setGuideOpen(false)
        }
        return undefined
      }, [sessionId, sessionCwd, dismissed, status.phase, status.exists, status.projectEnabled, status.workspace])
      useEffect(() => {
        if (!guideOpen || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onResize = () => placePopup()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [guideOpen])

      const statusDisplay = useGlobalStatusDisplay()
      const writePhase = write !== null && typeof write.phase === 'string' ? write.phase : ''
      const statusMood = status.phase === 'loading' ? 'loading'
        : status.phase === 'error' ? 'error'
          : !status.enabled ? 'disabled'
            : !status.exists ? 'missing'
              : status.entries === 0 ? 'empty'
                : ''
      const menuActive = menuPhase === 'open' || menuPhase === 'opening'

      // 「状态联动」：默认显示文字；写入或空闲时小脸跳出，离开时向左侧/右侧跳走，文字再渐显回来。
      useEffect(() => {
        if (statusDisplay !== 'status') {
          prevWritePhaseRef.current = writePhase
          setLinkFace((prev) => prev === null ? prev : null)
          return undefined
        }
        if (writePhase !== '') {
          prevWritePhaseRef.current = writePhase
          linkSeqRef.current += 1
          setLinkFace({ state: writePhase, side: 1, exiting: false, id: linkSeqRef.current })
          return undefined
        }
        if (prevWritePhaseRef.current !== '') {
          prevWritePhaseRef.current = ''
          setLinkFace((prev) => (prev === null ? prev : { ...prev, exiting: true }))
          const timer = setTimeout(() => setLinkFace(null), 650)
          return () => clearTimeout(timer)
        }
        return undefined
      }, [statusDisplay, writePhase])

      useEffect(() => {
        if (statusDisplay !== 'status' || writePhase !== '' || menuActive) {
          if (statusDisplay === 'status' && menuActive && writePhase === '') {
            setLinkFace((prev) => (prev === null ? prev : null))
          }
          return undefined
        }
        // 只在真实浏览器里排定时器；SSR/测试渲染不启动周期调度，避免留下悬空定时器。
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        let cancelled = false
        let scheduleTimer = null
        let showTimer = null
        let exitTimer = null
        let side = 1
        // 测试或非浏览器宿主里即使没触发 effect 清理，也不让空闲定时器拖住进程退出。
        const armTimer = (fn, ms) => {
          const timer = setTimeout(fn, ms)
          if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
          return timer
        }
        const schedule = (delay) => {
          scheduleTimer = armTimer(tick, delay)
        }
        const tick = () => {
          if (cancelled) return
          if (typeof document !== 'undefined' && document.hidden) {
            schedule(1600)
            return
          }
          linkSeqRef.current += 1
          const id = linkSeqRef.current
          setLinkFace({ state: statusMood || 'idle', side, exiting: false, id })
          side *= -1
          showTimer = armTimer(() => {
            if (cancelled) return
            setLinkFace((prev) => (prev !== null && prev.id === id ? { ...prev, exiting: true } : prev))
            exitTimer = armTimer(() => {
              if (cancelled) return
              setLinkFace((prev) => (prev !== null && prev.id === id ? null : prev))
              schedule(5200 + Math.random() * 3000)
            }, 650)
          }, 3200)
        }
        schedule(3200 + Math.random() * 1800)
        return () => {
          cancelled = true
          clearTimeout(scheduleTimer)
          clearTimeout(showTimer)
          clearTimeout(exitTimer)
        }
      }, [statusDisplay, writePhase, menuActive, statusMood])

      // 写入开始当帧就渲染对应小脸，不等 effect 回写，避免按钮先闪回文字。
      const writeFace = statusDisplay === 'status' && writePhase !== ''
        ? { state: writePhase, side: 1, exiting: false, id: `write-${writePhase}` }
        : null
      const activeLinkFace = writeFace !== null ? writeFace : linkFace
      const linkActive = statusDisplay === 'status' && activeLinkFace !== null
      const linkExiting = linkActive && activeLinkFace.exiting === true
      const linkSide = activeLinkFace?.side === -1 ? 'left' : 'right'
      const aiActive = aiFace !== null
      const alwaysFace = statusDisplay === 'kaomoji' || statusDisplay === 'both'
      const noneMode = statusDisplay === 'none' || statusDisplay === 'minimal'
      const aiOnly = aiActive && !alwaysFace && !linkActive && !noneMode
      const hasBotFace = alwaysFace || (!noneMode && (linkActive || aiActive))
      let botState = 'idle'
      if (alwaysFace) {
        if (writePhase !== '') botState = writePhase
        else if (menuActive) botState = 'open'
        else if (statusMood !== '') botState = statusMood
        else botState = 'idle'
      } else if (linkActive) {
        botState = activeLinkFace.state
      } else if (aiOnly) {
        botState = 'idle'
      }
      const buttonPhase = hasBotFace ? (aiOnly ? 'text' : botState) : 'text'
      const buttonLabel = hasBotFace ? (aiOnly || statusDisplay === 'both' ? tr('tab.memory') : botState) : tr('tab.memory')
      const faceKey = alwaysFace ? `${statusDisplay}-face` : (linkActive ? `link-face-${activeLinkFace.id}` : 'ai-face')
      const coloredFace = statusDisplay === 'status' || statusDisplay === 'both'
      const buttonFace = hasBotFace
        ? h('span', {
          key: faceKey,
          className: `fm-hbtn-face${linkActive ? (linkExiting ? ` is-exit is-exit-${linkSide}` : ' is-in') : ''}`,
          'data-state': botState,
        }, h(BotFace, {
          state: botState,
          size: 24,
          variant: statusDisplay === 'status' ? 'header-bar' : 'header',
          bubblePortal: Portal || undefined,
          appearance: coloredFace ? { color: headerBotColor } : undefined,
          aiAction: aiFace || undefined,
        }))
        : null
      const buttonLabelKey = linkActive ? `face:${activeLinkFace.id}` : (aiActive ? `ai-face:${aiFace.id}` : `${statusDisplay}:text`)

      const dismiss = () => {
        setDismissed(true)
        setGuideOpen(false)
        markOnboardingSeen(sessionCwd)
      }
      const goSettings = () => {
        setDismissed(true)
        setGuideOpen(false)
        markOnboardingSeen(sessionCwd)
        requestProjectIntent(sessionCwd, 'settings')
        if (typeof open === 'function') open()
      }
      // 引导气泡：点击外部或按 Esc 也关闭；按钮在 pointerdown 就立即关闭，避免宿主拦截 click 导致“关不掉”。
      useEffect(() => {
        if (!guideOpen || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onDown = (event) => {
          const target = event?.target
          if (anchorRef.current?.contains?.(target) || popupRef.current?.contains?.(target)) return
          dismiss()
        }
        const onKey = (event) => {
          if (event?.key !== 'Escape') return
          event.preventDefault?.()
          dismiss()
        }
        document.addEventListener('pointerdown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('pointerdown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [guideOpen, sessionCwd])

      let dotState = 'empty'
      if (status.phase === 'ready') {
        if (!status.enabled) dotState = 'disabled'
        else if (!status.exists) dotState = 'missing'
        else if (status.entries > 0) dotState = 'ready'
        else dotState = 'empty'
      }
      if (write !== null && typeof write.phase === 'string') dotState = write.phase
      const canCreate = status.phase === 'ready' && status.enabled !== false && status.projectEnabled !== false && status.exists !== true

      const reviewLabels = (status.reviewCodes ?? []).map((code) => healthLabel(tr, code)).filter(Boolean)
      let statusText = tr('menu.statusEmpty')
      if (write?.phase === 'writing') statusText = tr('menu.statusWriting', { title: write.title || '…' })
      else if (write?.phase === 'success') statusText = tr('menu.statusSuccess', { title: write.title || '…' })
      else if (write?.phase === 'failed') statusText = tr('menu.statusFailed')
      else if (status.phase === 'loading') statusText = tr('loading')
      else if (status.phase === 'error') statusText = tr('menu.statusFailed')
      else if (status.enabled === false) statusText = tr('menu.statusDisabled')
      else if (!status.exists) statusText = tr('menu.statusMissing')
      else if (status.entries === 0) statusText = tr('menu.statusEmpty')
      else {
        const time = formatTime(status.updatedAt)
        statusText = time === ''
          ? tr('menu.statusReadyNoTime', { count: status.entries })
          : tr('menu.statusReady', { count: status.entries, time })
      }

      const submitRemember = async () => {
        const value = rememberText.replace(/\s+/g, ' ').trim()
        if (value === '') {
          setRememberError(tr('menu.rememberEmpty'))
          return
        }
        setRememberError('')
        const ok = await copyAndFlash(tr('menu.rememberPrompt', { text: JSON.stringify(value) }), 'menu.copiedRemember')
        if (ok) {
          setRememberText('')
          setRememberOpen(false)
        }
      }

      const closeThenOpen = () => {
        closeMenu()
        if (typeof open === 'function') open()
      }
      const switchToMemoryPanel = (fallbackTab = 'overview') => {
        // 优先直接切到当前对话里的「元记忆」项目视图，而不是绕到全局总控再进项目。
        if (selectConversationView !== null) {
          selectConversationView(PANEL)
          return
        }
        if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
          const tabs = document.querySelectorAll('[data-conversation-tabs] button[role="tab"]')
          const label = tr('tab.memory')
          for (const tab of Array.from(tabs)) {
            if (String(tab?.textContent ?? '').trim() === label && typeof tab.click === 'function') {
              tab.click()
              return
            }
          }
        }
        if (typeof requestProjectIntent === 'function' && activeWorkspace !== '') requestProjectIntent(activeWorkspace, fallbackTab)
        if (typeof open === 'function') open()
      }
      const closeThenOpenProject = () => {
        closeMenu()
        switchToMemoryPanel('overview')
      }
      const openRecallEntry = (title) => {
        const name = typeof title === 'string' ? title.trim() : ''
        if (name === '') return
        closeMenu()
        const target = activeWorkspace || sessionCwd
        if (target !== '' && typeof requestOpenEntry === 'function') requestOpenEntry(target, name)
        switchToMemoryPanel('tree')
      }
      const muteRecallTitle = async (title) => {
        const name = typeof title === 'string' ? title.trim() : ''
        if (name === '' || mutingTitle !== '') return
        setMutingTitle(name)
        setRecallNote('')
        const existing = Array.isArray(mutedTitlesRef.current) ? mutedTitlesRef.current : []
        const next = [...new Set([...existing, name])].slice(-200)
        try {
          const params = new URLSearchParams({ session: sessionId })
          if (activeWorkspace !== '') params.set('workspace', activeWorkspace)
          const data = await request(`${API}/project-settings?${params.toString()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ autoRecallMutedTitles: next }),
          })
          const saved = Array.isArray(data?.projectSettings?.autoRecallMutedTitles)
            ? data.projectSettings.autoRecallMutedTitles
            : next
          mutedTitlesRef.current = saved
          setMutedTitles(saved)
          setRecallTrace((prev) => {
            if (prev === null || typeof prev !== 'object') return prev
            const items = Array.isArray(prev.items) ? prev.items : []
            return { ...prev, items: items.filter((item) => item?.title !== name) }
          })
          setRecallNote(tr('menu.recallMuted'))
        } catch {
          setRecallNote(tr('menu.recallMuteFailed'))
        } finally {
          setMutingTitle('')
        }
      }

      const sendRecallFeedback = async (title, outcome) => {
        const name = typeof title === 'string' ? title.trim() : ''
        if (name === '' || feedbackBusy !== '') return
        if (outcome !== 'adopted' && outcome !== 'rejected') return
        setFeedbackBusy(`${name}:${outcome}`)
        setRecallNote('')
        try {
          const params = new URLSearchParams({ session: sessionId })
          if (activeWorkspace !== '') params.set('workspace', activeWorkspace)
          const data = await request(`${API}/usage-feedback?${params.toString()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: name, outcome }),
          })
          if (data?.ok === false) throw new Error(data.message || '')
          setFeedbackState((prev) => ({ ...prev, [name]: outcome }))
          setRecallNote(tr(outcome === 'adopted' ? 'menu.feedbackAdopted' : 'menu.feedbackRejected'))
        } catch {
          setRecallNote(tr('menu.feedbackFailed'))
        } finally {
          setFeedbackBusy('')
        }
      }

      const toggleSessionRecall = async () => {
        if (sessionRecallBusy || sessionId === '') return
        setSessionRecallBusy(true)
        try {
          const params = new URLSearchParams({ session: sessionId })
          if (activeWorkspace !== '') params.set('workspace', activeWorkspace)
          const next = !sessionRecallPaused
          await request(`${API}/session-override?${params.toString()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ autoRecall: !next }),
          })
          setSessionRecallPaused(next)
          setRecallNote(tr(next ? 'menu.sessionRecallPaused' : 'menu.sessionRecallResumed'))
        } catch {
          setRecallNote(tr('menu.sessionRecallFailed'))
        } finally {
          setSessionRecallBusy(false)
        }
      }

      const undoLatestWrite = async (entry) => {
        const id = entry !== null && typeof entry === 'object' && typeof entry.backupId === 'string' ? entry.backupId : ''
        if (id === '' || undoWriteBusy) return
        if (undoWriteId !== id) { setUndoWriteId(id); setWriteNote(''); return }
        setUndoWriteBusy(true)
        setWriteNote('')
        try {
          const params = new URLSearchParams({ session: sessionId })
          if (activeWorkspace !== '') params.set('workspace', activeWorkspace)
          const data = await request(`${API}/history-restore?${params.toString()}`, 20000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
          })
          if (data?.ok === false) throw new Error(data.message || tr('menu.undoWriteFailed'))
          setTurnWrites((list) => (Array.isArray(list) ? list.slice(0, -1) : []))
          setUndoWriteId('')
          setWriteNote(tr('menu.undoWriteDone'))
          await refreshStatus()
        } catch {
          setUndoWriteId('')
          setWriteNote(tr('menu.undoWriteFailed'))
        } finally {
          setUndoWriteBusy(false)
        }
      }

      const recallItems = Array.isArray(recallTrace?.items) ? recallTrace.items : []
      const recallSkips = recallTrace?.skips && typeof recallTrace.skips === 'object' ? recallTrace.skips : {}
      const recallSkipEntries = Object.entries(recallSkips).filter(([, count]) => Number(count) > 0)
      const recallSkipDetail = recallSkipEntries.map(([key, count]) => tr(`menu.recallSkip.${key}`, { count: Number(count) })).join(' · ')
      // 本轮真实召回通道（来自 engine/search.js 的 retrieval 摘要）；缺省按词面处理。
      const recallRetrieval = recallTrace?.retrieval !== null && typeof recallTrace?.retrieval === 'object' ? recallTrace.retrieval : null
      const recallMode = ['lexical', 'hybrid', 'lexical+rerank'].includes(recallRetrieval?.mode) ? recallRetrieval.mode : 'lexical'
      const recallModeKey = recallMode === 'hybrid' ? 'menu.scoreModeHybrid' : (recallMode === 'lexical+rerank' ? 'menu.scoreModeRerank' : 'menu.scoreModeLexical')
      const recallRrfK = Number.isFinite(recallRetrieval?.rrfK) ? recallRetrieval.rrfK : 60
      const scoreNum = (value) => (Number.isFinite(value) ? (Math.round(Number(value) * 100) / 100).toFixed(2).replace(/\.?0+$/, '') : '')
      const writes = Array.isArray(turnWrites) ? turnWrites : []
      const lastWriteIndex = writes.length - 1
      const menuNode = menuPhase === 'closed'
        ? null
        : h('div', {
          ref: menuRef,
          className: 'fm-hmenu',
          role: 'menu',
          'aria-label': tr('menu.label'),
          'data-open': menuPhase === 'open' ? 'true' : (menuPhase === 'closing' ? 'closing' : 'false'),
          style: menuPos !== null
            ? { position: 'fixed', top: `${menuPos.top}px`, right: `${menuPos.right}px`, zIndex: 1200 }
            : undefined,
          onKeyDown: (event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event?.key)) return
            const root = menuRef.current
            const items = root && typeof root.querySelectorAll === 'function'
              ? Array.from(root.querySelectorAll('button:not(:disabled), input'))
              : []
            if (items.length === 0) return
            event.preventDefault()
            const currentIndex = items.indexOf(event.target)
            let nextIndex = 0
            if (event.key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length
            else if (event.key === 'ArrowUp') nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1
            else if (event.key === 'End') nextIndex = items.length - 1
            if (typeof items[nextIndex]?.focus === 'function') items[nextIndex].focus()
          },
        },
        h('div', { className: 'fm-hmenu-status', role: 'status', 'aria-live': 'polite' },
          h('span', { className: `fm-hmenu-status-dot`, 'data-state': dotState, 'aria-hidden': 'true' }),
          h('span', { className: 'fm-hmenu-status-text' }, statusText),
        ),
        recallItems.length > 0
          ? h('div', { className: 'fm-hmenu-recall' },
            h('div', { className: 'fm-hmenu-recall-head' },
              h(Icon, { name: 'search', size: 13 }),
              h('span', null, tr('menu.recallTitle', { count: recallItems.length })),
            ),
            h('div', { className: 'fm-hmenu-recall-list' },
              ...recallItems.map((item, index) => {
                const title = String(item?.title ?? '').trim()
                if (title === '') return null
                const matched = Array.isArray(item.matched) ? item.matched.filter(Boolean).map(String) : []
                const mutedNow = mutedTitles.includes(title)
                const excerpt = typeof item.excerpt === 'string' ? item.excerpt : ''
                const scoreKey = `recall-${index}-${title}`
                const scoreExpanded = scoreOpen[scoreKey] === true
                const scorePanelId = `fm-recall-score-${index}`
                const itemMode = ['lexical', 'both', 'semantic'].includes(item.retrieval) ? item.retrieval : ''
                const itemTotal = Number.isFinite(item.score) ? scoreNum(item.score) : ''
                const itemLexical = Number.isFinite(item.lexicalScore)
                  ? scoreNum(item.lexicalScore)
                  : ((recallMode === 'lexical' || recallMode === 'lexical+rerank') && itemMode !== 'semantic' && Number.isFinite(item.score) ? scoreNum(item.score) : '')
                const itemSemantic = Number.isFinite(item.semanticScore) ? scoreNum(item.semanticScore) : ''
                const itemRerank = Number.isFinite(item.rerankScore) ? scoreNum(item.rerankScore) : ''
                const semanticOff = recallRetrieval !== null && typeof recallRetrieval.semantic === 'string' && recallRetrieval.semantic !== 'used'
                const scoreRows = [
                  itemTotal !== '' ? [tr('menu.scoreTotal'), recallMode === 'hybrid' ? itemTotal : tr('menu.scoreTotalValue', { score: itemTotal })] : null,
                  itemLexical !== '' ? [tr('menu.scoreLexical'), itemLexical] : null,
                  itemSemantic !== '' ? [tr('menu.scoreSemantic'), itemSemantic] : null,
                  itemRerank !== '' ? [tr('menu.scoreRerank'), itemRerank] : null,
                ].filter(Boolean)
                return h('div', { key: `recall-${index}-${title}`, className: `fm-hmenu-recall-item${scoreExpanded ? ' is-score-open' : ''}` },
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    className: 'fm-hmenu-recall-open',
                    title,
                    onClick: () => openRecallEntry(title),
                  },
                    h('span', { className: 'fm-hmenu-recall-title' }, title),
                    excerpt !== '' ? h('span', { className: 'fm-hmenu-recall-excerpt' }, excerpt) : null,
                    matched.length > 0 ? h('span', { className: 'fm-hmenu-recall-why' }, tr('menu.recallWhy', { terms: matched.join(' · ') })) : null,
                    typeof item.reason === 'string' && item.reason !== '' ? h('span', { className: 'fm-hmenu-recall-reason' }, item.reason) : null,
                  ),
                  h('div', { className: 'fm-hmenu-recall-side' },
                    h('button', {
                      type: 'button',
                      className: `fm-hmenu-recall-score-toggle${scoreExpanded ? ' is-on' : ''}`,
                      'aria-expanded': scoreExpanded ? 'true' : 'false',
                      'aria-controls': scorePanelId,
                      title: tr('menu.scoreToggle'),
                      onClick: (event) => {
                        event?.stopPropagation?.()
                        setScoreOpen((prev) => ({ ...(prev !== null && typeof prev === 'object' ? prev : {}), [scoreKey]: !(prev?.[scoreKey] === true) }))
                      },
                    }, tr('menu.scoreToggle')),
                    h('div', { className: 'fm-hmenu-recall-feedback' },
                      h('button', {
                        type: 'button',
                        className: `fm-hmenu-recall-fb${feedbackState[title] === 'adopted' ? ' is-on' : ''}`,
                        disabled: feedbackBusy !== '',
                        'aria-pressed': feedbackState[title] === 'adopted' ? 'true' : 'false',
                        title: tr('menu.feedbackAdoptHint'),
                        onClick: (event) => { event?.stopPropagation?.(); sendRecallFeedback(title, 'adopted') },
                      }, tr('menu.feedbackAdopt')),
                      h('button', {
                        type: 'button',
                        className: `fm-hmenu-recall-fb${feedbackState[title] === 'rejected' ? ' is-on' : ''}`,
                        disabled: feedbackBusy !== '',
                        'aria-pressed': feedbackState[title] === 'rejected' ? 'true' : 'false',
                        title: tr('menu.feedbackRejectHint'),
                        onClick: (event) => { event?.stopPropagation?.(); sendRecallFeedback(title, 'rejected') },
                      }, tr('menu.feedbackReject')),
                    ),
                    mutedNow
                      ? h('span', { className: 'fm-hmenu-recall-muted' }, tr('menu.recallMuted'))
                      : h('button', {
                        type: 'button',
                        className: 'fm-hmenu-recall-mute',
                        disabled: mutingTitle !== '',
                        title: tr('menu.recallMute'),
                        onClick: (event) => { event?.stopPropagation?.(); muteRecallTitle(title) },
                      }, mutingTitle === title ? tr('menu.recallMuting') : tr('menu.recallMute')),
                  ),
                  scoreExpanded
                    ? h('div', { className: 'fm-hmenu-recall-scores', id: scorePanelId, role: 'group', 'aria-label': tr('menu.scorePanelLabel') },
                      h('div', { className: 'fm-score-path' }, tr('menu.scorePath', { mode: tr(recallModeKey) })),
                      ...scoreRows.map(([label, value]) => h('div', { key: label, className: 'fm-score-row' },
                        h('span', { className: 'fm-score-label' }, label),
                        h('span', { className: 'fm-score-value' }, value),
                      )),
                      itemSemantic === '' ? h('div', { className: 'fm-score-row is-muted' },
                        h('span', { className: 'fm-score-label' }, tr('menu.scoreSemantic')),
                        h('span', { className: 'fm-score-value' }, semanticOff ? tr('menu.scoreSemanticOff') : tr('menu.scoreNone')),
                      ) : null,
                      h('div', { className: 'fm-score-row is-muted' },
                        h('span', { className: 'fm-score-label' }, tr('menu.scoreFreshnessLabel')),
                        h('span', { className: 'fm-score-value' }, tr('menu.scoreFreshness')),
                      ),
                      h('div', { className: 'fm-score-row is-muted' },
                        h('span', { className: 'fm-score-label' }, tr('menu.scoreLinkLabel')),
                        h('span', { className: 'fm-score-value' }, tr('menu.scoreLink')),
                      ),
                      h('div', { className: 'fm-score-note' }, recallMode === 'hybrid' ? tr('menu.scoreRrfNote', { k: recallRrfK }) : tr('menu.scoreRrfOff')),
                    )
                    : null,
                )
              }),
            ),
            recallSkipDetail !== '' ? h('div', { className: 'fm-hmenu-recall-skipped' }, tr('menu.recallSkipped', { detail: recallSkipDetail })) : null,
            recallNote !== '' ? h('div', { className: 'fm-hmenu-recall-note', role: 'status', 'aria-live': 'polite' }, recallNote) : null,
          )
          : null,
        writes.length > 0 || writeNote !== ''
          ? h('div', { className: 'fm-hmenu-recall fm-hmenu-writes' },
            writes.length > 0
              ? h('div', { className: 'fm-hmenu-recall-head' },
                h(Icon, { name: 'copy', size: 13 }),
                h('span', null, tr('menu.writesTitle', { count: writes.length })),
              )
              : null,
            writes.length > 0
              ? h('div', { className: 'fm-hmenu-recall-list' },
                ...writes.map((entry, index) => {
                  const title = String(entry?.title ?? '').trim()
                  if (title === '') return null
                  const action = ['add', 'update', 'delete'].includes(entry?.action) ? entry.action : 'update'
                  const isLatest = index === lastWriteIndex
                  const backupId = typeof entry?.backupId === 'string' ? entry.backupId : ''
                  return h('div', { key: `write-${index}-${title}`, className: 'fm-hmenu-recall-item fm-hmenu-write-item' },
                    action === 'delete'
                      ? h('span', { className: 'fm-hmenu-write-title' }, title)
                      : h('button', {
                        type: 'button',
                        role: 'menuitem',
                        className: 'fm-hmenu-recall-open',
                        title,
                        onClick: () => openRecallEntry(title),
                      }, h('span', { className: 'fm-hmenu-recall-title' }, title)),
                    h('span', { className: `fm-hmenu-write-action is-${action}` }, tr(`menu.writeAction.${action}`)),
                    isLatest && backupId !== ''
                      ? h('button', {
                        type: 'button',
                        className: 'fm-hmenu-recall-mute fm-hmenu-write-undo',
                        disabled: undoWriteBusy,
                        title: tr('menu.undoWriteHint'),
                        onClick: (event) => { event?.stopPropagation?.(); undoLatestWrite(entry) },
                      }, undoWriteBusy ? tr('conflict.busy') : tr(undoWriteId === backupId ? 'menu.undoWriteConfirm' : 'menu.undoWrite'))
                      : null,
                  )
                }),
              )
              : null,
            writeNote !== '' ? h('div', { className: 'fm-hmenu-recall-note', role: 'status', 'aria-live': 'polite' }, writeNote) : null,
          )
          : null,
        h('button', {
          type: 'button', role: 'menuitem', className: 'fm-hmenu-item',
          disabled: sessionRecallBusy || sessionId === '',
          onClick: toggleSessionRecall,
        },
          h(Icon, { name: 'clock', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr(sessionRecallPaused ? 'menu.sessionRecallResume' : 'menu.sessionRecallPause')),
        ),
        h('div', { className: 'fm-hmenu-sep', role: 'separator' }),
        h('button', { type: 'button', role: 'menuitem', className: 'fm-hmenu-item', onClick: closeThenOpen },
          h(Icon, { name: 'layers', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr('menu.open')),
        ),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'fm-hmenu-item',
          disabled: activeWorkspace === '',
          title: activeWorkspace === '' ? tr('menu.openProjectUnavailable') : undefined,
          onClick: closeThenOpenProject,
        },
          h(Icon, { name: 'book', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr('menu.openProject')),
        ),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'fm-hmenu-item',
          disabled: sessionBlank,
          title: sessionBlank ? tr('menu.sedimentBlank') : undefined,
          onClick: async () => {
            if (sessionBlank) return
            await copyAndFlash(tr('menu.sedimentPrompt'), 'menu.copiedSediment')
          },
        },
          h(Icon, { name: 'send', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' },
            tr('menu.sediment'),
            sessionBlank ? h('span', { className: 'fm-hmenu-item-sub' }, tr('menu.sedimentBlank')) : null,
          ),
        ),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'fm-hmenu-item',
          'aria-expanded': rememberOpen ? 'true' : 'false',
          onClick: () => { setRememberOpen((value) => !value); setRememberError('') },
        },
          h(Icon, { name: 'copy', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr('menu.remember')),
        ),
        rememberOpen
          ? h('div', { className: 'fm-hmenu-form' },
            h('input', {
              ref: inputRef,
              type: 'text',
              className: 'fm-hmenu-input',
              value: rememberText,
              placeholder: tr('menu.rememberPlaceholder'),
              'aria-label': tr('menu.rememberPlaceholder'),
              onChange: (event) => { setRememberText(String(event?.target?.value ?? '')); if (rememberError !== '') setRememberError('') },
              onKeyDown: (event) => {
                if (event?.key === 'Enter') {
                  event.preventDefault()
                  submitRemember()
                }
              },
            }),
            h('button', { type: 'button', className: 'fm-hmenu-submit', onClick: submitRemember }, tr('menu.rememberSubmit')),
          )
          : null,
        rememberOpen && rememberError !== ''
          ? h('div', { className: 'fm-hmenu-copied', style: { color: 'var(--dsw-alias-state-error-primary,#cf222e)' }, role: 'alert' }, rememberError)
          : null,
        canCreate
          ? h('div', { className: 'fm-hmenu-create' },
            h('div', { className: 'fm-hmenu-create-row' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, tr('menu.statusMissing')),
            ),
            h('div', { className: 'fm-hmenu-create-hint' }, tr('menu.createHint')),
            h('div', { className: 'fm-hmenu-create-actions' },
              h('button', {
                type: 'button',
                className: 'fm-btn primary fm-hmenu-create-btn',
                onClick: closeThenOpen,
              }, h(Icon, { name: 'book', size: 12 }), tr('menu.createOpen')),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-hmenu-create-btn',
                onClick: async () => {
                  await copyAndFlash(createPrompt(tr, activeWorkspace), 'menu.createCopied')
                },
              }, h(Icon, { name: 'copy', size: 12 }), tr('menu.createCopy')),
            ),
          )
          : null,
        status.reviewCodes.length > 0
          ? h('div', { className: 'fm-hmenu-tidy' },
            h('div', { className: 'fm-hmenu-tidy-row' },
              h(Icon, { name: 'alert', size: 13 }),
              h('span', null, tr('menu.statusTidy', { count: status.reviewCodes.length })),
            ),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-hmenu-tidy-btn',
              onClick: async () => {
                await copyAndFlash(tidyPrompt(tr, activeWorkspace, reviewLabels, status.memoryStyle), 'tidy.copied')
              },
            }, h(Icon, { name: 'copy', size: 12 }), tr('menu.tidy')),
          )
          : null,
        copiedHint !== ''
          ? h('div', { className: 'fm-hmenu-copied', role: 'status', 'aria-live': 'polite' }, tr(copiedHint))
          : null,
        )

      const popup = guideOpen
        ? h('div', {
          ref: popupRef,
          className: 'fm-onboard',
          role: 'dialog',
          'aria-label': tr('onboard.title'),
          style: Portal !== null ? { position: 'fixed', top: `${portalPos?.top ?? 64}px`, right: `${portalPos?.right ?? 24}px`, zIndex: 1200 } : undefined,
          onPointerDown: (event) => { event?.stopPropagation?.() },
        },
        h('div', { className: 'fm-onboard-head' },
          h('div', { className: 'fm-onboard-title' }, tr('onboard.title')),
          h('button', {
            type: 'button',
            className: 'fm-onboard-close',
            'aria-label': tr('onboard.dismiss'),
            title: tr('onboard.dismiss'),
            onPointerDown: (event) => { event?.stopPropagation?.(); dismiss() },
            onClick: dismiss,
          }, h(Icon, { name: 'close', size: 12 })),
        ),
        h('div', { className: 'fm-onboard-text' }, tr('onboard.text')),
        h('div', { className: 'fm-onboard-actions' },
          h('button', { type: 'button', className: 'fm-btn', onClick: goSettings }, tr('onboard.goSettings')),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onPointerDown: (event) => { event?.stopPropagation?.(); dismiss() },
            onClick: dismiss,
          }, tr('onboard.dismiss')),
        ),
        )
        : null
      const headerCustomColor = (statusDisplay === 'status' || statusDisplay === 'both') && /^#[0-9a-f]{6}$/i.test(headerBotColor) ? headerBotColor : ''
      const headerButtonWidth = normalizeStatusButtonWidth(globalUi?.statusButtonWidth)
      const headerColorStyle = {
        '--fm-hbtn-width': `${headerButtonWidth}px`,
        width: `${headerButtonWidth}px`,
        minWidth: `${headerButtonWidth}px`,
        maxWidth: `${headerButtonWidth}px`,
        ...(headerCustomColor ? { '--fm-face-color': headerCustomColor, '--fm-hbtn-accent': headerCustomColor } : {}),
      }
      return h('span', { className: 'fm-hbtn-wrap', ref: anchorRef },
        h('button', {
          type: 'button',
          className: 'fm-hbtn',
          title: tr('menu.label'),
          'aria-label': tr('menu.label'),
          'aria-haspopup': 'menu',
          'aria-expanded': menuPhase === 'open' || menuPhase === 'opening' ? 'true' : 'false',
          'data-display': statusDisplay,
          'data-phase': buttonPhase,
          'data-label': buttonLabel,
          'data-face-on': hasBotFace ? 'true' : 'false',
          'data-link-exit': linkExiting ? linkSide : 'none',
          'data-botcolor': (statusDisplay === 'status' || statusDisplay === 'both') ? headerBotColor : undefined,
          style: headerColorStyle,
          onClick: () => {
            toggleMenu()
          },
        },
        h('span', { className: 'fm-hbtn-dot', 'data-state': dotState, 'aria-hidden': 'true' }),
        h('span', { className: 'fm-hbtn-label' },
          statusDisplay === 'status'
            ? [
              h('span', {
                key: 'status-text',
                className: 'fm-hbtn-label-in fm-hbtn-label-text',
                'data-on': hasBotFace ? 'false' : 'true',
                'aria-hidden': hasBotFace ? 'true' : undefined,
              }, tr('tab.memory')),
              h('span', {
                key: 'status-face-slot',
                className: 'fm-hbtn-face-slot',
                'data-on': hasBotFace ? 'true' : 'false',
              }, buttonFace),
            ]
            : (statusDisplay === 'both'
              ? [
                h('span', {
                  key: 'both-text',
                  className: 'fm-hbtn-label-in fm-hbtn-label-text is-both',
                  'data-on': 'true',
                }, tr('tab.memory')),
                h('span', {
                  key: 'both-face-slot',
                  className: 'fm-hbtn-face-slot',
                  'data-on': hasBotFace ? 'true' : 'false',
                }, buttonFace),
              ]
              : (statusDisplay === 'kaomoji'
                ? h('span', {
                  key: 'kaomoji-face-slot',
                  className: 'fm-hbtn-face-slot',
                  'data-on': hasBotFace ? 'true' : 'false',
                }, buttonFace)
                : (noneMode
                  ? null
                  : (buttonFace !== null
                    ? buttonFace
                    : h('span', { key: buttonLabelKey, className: 'fm-hbtn-label-in' }, buttonLabel))))),
        ),
        noneMode ? null : h('span', { className: 'fm-hbtn-chevron', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
        ),
        Portal !== null && popup !== null ? h(Portal, null, popup) : popup,
        menuNode !== null ? (Portal !== null ? h(Portal, null, menuNode) : menuNode) : null,
      )
    }
