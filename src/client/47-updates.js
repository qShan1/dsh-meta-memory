    function pickAnnouncementText(value, english) {
      const item = value !== null && typeof value === 'object' ? value : { zh: typeof value === 'string' ? value : '', en: '' }
      const zh = typeof item.zh === 'string' ? item.zh : ''
      const en = typeof item.en === 'string' ? item.en : ''
      return english ? (en || zh) : (zh || en)
    }

    const MARKET_UPDATE_API = '/dsh-market/api/v1'
    const MARKET_UPDATE_SCHEMA = 'dsh-market/update-api/v1'
    const MARKET_UPDATE_TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'rolled-back'])
    const MARKET_UPDATE_POLL_MS = 650
    const ANNOUNCEMENT_PREVIEW_COUNT = 1
    const ANNOUNCEMENT_POPUP_BATCH = 4

    function wait(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms))
    }

    /** 仅比较数字主版本，用于识别本地源码版本高于 npm 最新发布版本的情况。 */
    function versionAhead(current, latest) {
      const parse = (value) => {
        const core = String(value ?? '').trim().replace(/^v/i, '').split('-')[0]
        return core === '' ? [] : core.split('.').map(Number)
      }
      const a = parse(current)
      const b = parse(latest)
      if (a.length === 0 || b.length === 0 || a.some((part) => !Number.isFinite(part)) || b.some((part) => !Number.isFinite(part))) return false
      for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
        const left = a[index] ?? 0
        const right = b[index] ?? 0
        if (left !== right) return left > right
      }
      return false
    }

    /** 优先使用 DSH 插件市场提供的公共更新 API，让更新在当前宿主内完成，不再要求用户先完全退出 DSH。 */
    async function detectMarketUpdateApi() {
      try {
        const caps = await request(`${MARKET_UPDATE_API}/capabilities`, 4000)
        if (caps?.schema !== MARKET_UPDATE_SCHEMA || caps.features?.update !== true) return null
        return {
          updates: typeof caps.endpoints?.updates === 'string' && caps.endpoints.updates !== '' ? caps.endpoints.updates : `${MARKET_UPDATE_API}/updates`,
          operations: typeof caps.endpoints?.operations === 'string' && caps.endpoints.operations !== '' ? caps.endpoints.operations : `${MARKET_UPDATE_API}/operations`,
        }
      } catch {
        return null
      }
    }

    function normalizeMarketProgress(operation) {
      const progress = operation !== null && typeof operation === 'object' && operation.progress !== null && typeof operation.progress === 'object'
        ? operation.progress
        : null
      const rawPercent = progress === null ? NaN : Number(progress.percent)
      return {
        state: operation !== null && typeof operation === 'object' && typeof operation.state === 'string' ? operation.state : '',
        percent: Number.isFinite(rawPercent) ? Math.max(0, Math.min(100, Math.round(rawPercent))) : null,
        phase: progress !== null && typeof progress.phase === 'string' ? progress.phase : '',
        detail: progress !== null && typeof progress.detail === 'string' ? progress.detail.trim().slice(0, 120) : '',
      }
    }

    async function runMarketUpdate(api, force, onProgress) {
      let accepted
      try {
        accepted = await request(api.updates, 20000, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(force === true ? { packageName: PACKAGE, force: true } : { packageName: PACKAGE }),
        })
      } catch (failure) {
        if (failure?.status === 404 || failure?.status === 405) return { fallback: true }
        return {
          ok: false,
          code: typeof failure?.code === 'string' && failure.code !== '' ? failure.code : 'UPDATE_FAILED',
          message: typeof failure?.message === 'string' ? failure.message : '',
        }
      }
      let operation = accepted?.operation
      if (!operation || typeof operation !== 'object' || typeof operation.operationId !== 'string') return { fallback: true }
      if (typeof onProgress === 'function') onProgress(normalizeMarketProgress(operation))
      const deadline = Date.now() + 180000
      const maxPolls = Math.ceil(180000 / MARKET_UPDATE_POLL_MS) + 1
      for (let poll = 0; poll < maxPolls; poll += 1) {
        const state = typeof operation.state === 'string' ? operation.state : ''
        if (MARKET_UPDATE_TERMINAL.has(state)) {
          if (state === 'succeeded') {
            return {
              ok: true,
              installedVersion: typeof operation.installedVersion === 'string' ? operation.installedVersion : '',
              outcome: operation.outcome !== null && typeof operation.outcome === 'object' ? operation.outcome : {},
            }
          }
          const failure = operation.failure !== null && typeof operation.failure === 'object' ? operation.failure : {}
          const code = typeof failure.code === 'string' && failure.code !== '' ? failure.code : state === 'cancelled' ? 'UPDATE_CANCELLED' : 'UPDATE_FAILED'
          return {
            ok: false,
            code,
            message: typeof failure.message === 'string' ? failure.message : '',
            canForce: code === 'RELEASE_TOO_FRESH' || code === 'VERSION_UNCHANGED',
          }
        }
        if (Date.now() >= deadline) return { ok: false, code: 'UPDATE_TIMEOUT', message: '' }
        await wait(MARKET_UPDATE_POLL_MS)
        try {
          const polled = await request(`${api.operations}?operationId=${encodeURIComponent(operation.operationId)}`, 10000)
          operation = polled?.operation
          if (!operation || typeof operation !== 'object') return { ok: false, code: 'UPDATE_BAD_RESPONSE', message: '' }
          if (typeof onProgress === 'function') onProgress(normalizeMarketProgress(operation))
        } catch (failure) {
          return {
            ok: false,
            code: typeof failure?.code === 'string' && failure.code !== '' ? failure.code : 'UPDATE_FAILED',
            message: typeof failure?.message === 'string' ? failure.message : '',
          }
        }
      }
      return { ok: false, code: 'UPDATE_TIMEOUT', message: '' }
    }

    const INSTALL_ERROR_KEYS = {
      UPDATE_INSTALL_BUSY: 'settings.updateErrBusy',
      LINKED_INSTALL: 'settings.updateErrLinked',
      INSTALL_PATH_MISMATCH: 'settings.updateErrPathMismatch',
      INSTALL_NOT_FOUND: 'settings.updateErrInstallNotFound',
      PROFILE_NOT_FOUND: 'settings.updateErrProfileNotFound',
      PROFILE_UNEXPECTED: 'settings.updateErrProfileInvalid',
      UPDATE_FETCH_FAILED: 'settings.updateErrFetch',
      NETWORK: 'settings.updateErrFetch',
      UPDATE_TIMEOUT: 'settings.updateErrTimeout',
      TIMEOUT: 'settings.updateErrTimeout',
      UPDATE_BAD_RESPONSE: 'settings.updateErrBadResponse',
      UPDATE_INTEGRITY_FAILED: 'settings.updateErrIntegrity',
      UPDATE_PACKAGE_INVALID: 'settings.updateErrPackageInvalid',
      PNPM_RESTART_REQUIRED: 'settings.updateErrPnpmRestart',
      OPERATION_BUSY: 'settings.updateErrMarketBusy',
      HOST_MANAGER_UNAVAILABLE: 'settings.updateErrHostUnavailable',
      UPDATE_APPROVAL_REQUIRED: 'settings.updateInstallFailed',
      AGENTS_RUNNING: 'settings.updateErrAgentsRunning',
      RELEASE_TOO_FRESH: 'settings.updateErrReleaseTooFresh',
      VERSION_UNCHANGED: 'settings.updateErrReleaseTooFresh',
      UPDATE_CANCELLED: 'settings.updateErrCancelled',
    }

    /** 把公告正文拆成段落与要点列表：兼容原有纯文本，同时支持以 - / * / • / 1. 开头的行更易扫读。 */
    function announcementBlocks(value) {
      const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let paragraph = []
      let list = []
      const flushParagraph = () => {
        if (paragraph.length > 0) {
          blocks.push({ type: 'p', text: paragraph.join('\n') })
          paragraph = []
        }
      }
      const flushList = () => {
        if (list.length > 0) {
          blocks.push({ type: 'list', items: list })
          list = []
        }
      }
      for (const raw of lines) {
        const line = raw.trim()
        if (line === '') {
          flushParagraph()
          flushList()
          continue
        }
        const bullet = /^(?:[-*•·]\s+|\d+[.、)]\s+)(.+)$/.exec(line)
        if (bullet !== null) {
          flushParagraph()
          list.push(bullet[1].trim())
          continue
        }
        flushList()
        paragraph.push(line)
      }
      flushParagraph()
      flushList()
      return blocks
    }

    /** 要点开头的“小标题：正文”加粗，提升公告与更新说明的可扫读性。 */
    function announcementBullet(item) {
      const text = String(item ?? '')
      const separator = /^([^：:\n]{1,18})[：:]\s*([\s\S]+)$/.exec(text)
      if (separator === null) return [text]
      return [h('strong', { className: 'fm-announce-lead' }, separator[1]), ` ${separator[2]}`]
    }

    function AnnouncementBody(props) {
      const blocks = announcementBlocks(props.text)
      return h('div', { className: 'fm-announce-body' },
        ...blocks.map((block, index) => block.type === 'list'
          ? h('ul', { className: 'fm-announce-points', key: `list-${index}` },
              ...block.items.map((item, itemIndex) => h('li', { key: `item-${itemIndex}` }, ...announcementBullet(item))),
            )
          : h('p', { className: 'fm-announce-para', key: `p-${index}` }, block.text)),
      )
    }

    /** 全局设置里的公告栏与版本更新：公告默认读取本地文件；更新可按周期自动检测，也可手动检测。 */
    function UpdatesCard(props) {
      const t = props.t
      const [annState, setAnnState] = useState(() => {
        const saved = readUpdateCheckPrefs()
        if (saved.lastAnnouncements.length > 0) {
          return {
            current: saved.lastResult?.ok === true && saved.lastResult.current !== '' ? saved.lastResult.current : PLUGIN_VERSION,
            items: saved.lastAnnouncements,
          }
        }
        return null
      })
      const [updating, setUpdating] = useState(() => updateCheckRunning)
      const [result, setResult] = useState(() => readUpdateCheckPrefs().lastResult)
      const installState = result !== null && typeof result === 'object' && result.install !== null && typeof result.install === 'object'
        ? result.install
        : { phase: 'idle', message: '', version: '' }
      // 公告默认收起，仅保留“版本更新 / 检测更新”一行；展开后才显示完整公告列表。
      const [annOpen, setAnnOpen] = useState(props.annOpen === true)
      const [commandCopied, setCommandCopied] = useState(false)
      const [autoCheck, setAutoCheck] = useState(() => readUpdateCheckPrefs())
      const [annVisibleCount, setAnnVisibleCount] = useState(ANNOUNCEMENT_PREVIEW_COUNT)
      const [installConfirm, setInstallConfirm] = useState(false)
      const installConfirmRef = useRef(false)
      const annExpanded = annOpen === true
      useEffect(() => {
        if (!commandCopied) return undefined
        const timer = setTimeout(() => setCommandCopied(false), 1800)
        return () => clearTimeout(timer)
      }, [commandCopied])
      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            if (readUpdateCheckPrefs().lastAnnouncements.length > 0) return
            const data = await request(`${API}/announcements`, 10000)
            if (alive) setAnnState({ current: typeof data?.current === 'string' && data.current !== '' ? data.current : PLUGIN_VERSION, items: Array.isArray(data?.items) ? data.items : [] })
          } catch {
            if (alive && readUpdateCheckPrefs().lastAnnouncements.length === 0) setAnnState({ current: PLUGIN_VERSION, items: [], failed: true })
          }
        })()
        return () => { alive = false }
      }, [])
      useEffect(() => {
        const apply = (snapshot) => {
          if (snapshot === null || typeof snapshot !== 'object') return
          setAutoCheck(snapshot)
          setUpdating(snapshot.running === true)
          setResult((previous) => {
            const next = snapshot.lastResult ?? null
            const install = previous !== null && typeof previous === 'object' ? previous.install : null
            if (next !== null && typeof next === 'object' && install !== null && typeof install === 'object'
              && typeof install.version === 'string' && install.version !== ''
              && (install.phase === 'installing' || install.phase === 'installed' || install.phase === 'failed')
              && next.latest === install.version) {
              return { ...next, install }
            }
            return next
          })
          if (Array.isArray(snapshot.lastAnnouncements) && snapshot.lastAnnouncements.length > 0) {
            const currentVersion = snapshot.lastResult?.ok === true && typeof snapshot.lastResult.current === 'string' && snapshot.lastResult.current !== ''
              ? snapshot.lastResult.current
              : PLUGIN_VERSION
            setAnnState((prev) => ({
              current: currentVersion || (prev !== null && typeof prev === 'object' ? prev.current : PLUGIN_VERSION),
              items: snapshot.lastAnnouncements,
            }))
          }
        }
        const unsubscribe = subscribeUpdateCheck(apply)
        apply(updateCheckSnapshot())
        return unsubscribe
      }, [])
      const checkUpdate = useCallback(async () => {
        if (updating) return
        await runUpdateCheck()
      }, [updating])
      const installBusyRef = useRef(false)
      const installUpdate = useCallback(async (force = false) => {
        if (installBusyRef.current) return
        if (installState.phase === 'installing') return
        installBusyRef.current = true
        const version = result !== null && result.ok === true && typeof result.latest === 'string' ? result.latest : ''
        const withInstall = (next) => setResult((prev) => (prev !== null && typeof prev === 'object' ? { ...prev, install: next } : prev))
        const reportInstall = (next) => withInstall({
          phase: 'installing',
          message: '',
          code: '',
          warningCode: '',
          command: '',
          version,
          canForce: false,
          refreshRequired: false,
          restartRequired: null,
          progress: { state: 'queued', percent: null, phase: '', detail: '' },
          ...next,
        })
        const reportProgress = (progress) => reportInstall({ progress })
        const reportInstalled = (installedVersion, extra = {}) => withInstall({
          phase: 'installed',
          message: '',
          code: '',
          warningCode: '',
          command: '',
          version: installedVersion,
          refreshRequired: false,
          restartRequired: false,
          canForce: false,
          progress: null,
          ...extra,
        })
        const reportFailed = (failure, extra = {}) => withInstall({
          phase: 'failed',
          message: typeof failure?.message === 'string' ? failure.message : '',
          code: typeof failure?.code === 'string' ? failure.code : '',
          warningCode: '',
          command: typeof failure?.command === 'string' ? failure.command : '',
          version,
          canForce: false,
          progress: null,
          ...extra,
        })
        // 插件市场公共更新 API 仅作为宿主插件管理器不可用时的后备路径。
        const tryMarketFallback = async () => {
          const market = await detectMarketUpdateApi()
          if (market === null) return false
          let marketResult = await runMarketUpdate(market, force, reportProgress)
          if (marketResult.fallback) return false
          if (!marketResult.ok && marketResult.canForce === true && force !== true) {
            marketResult = await runMarketUpdate(market, true, reportProgress)
            if (marketResult.fallback) return false
          }
          if (marketResult.ok) {
            const installed = typeof marketResult.installedVersion === 'string' && marketResult.installedVersion !== '' ? marketResult.installedVersion : version
            reportInstalled(installed, {
              refreshRequired: marketResult.outcome?.refreshRequired === true,
              restartRequired: marketResult.outcome?.restartRequired === true,
            })
          } else {
            reportFailed(marketResult, { canForce: marketResult.canForce === true })
          }
          return true
        }
        try {
          reportInstall({})
          setCommandCopied(false)
          try {
            const data = await request(`${API}/update-install`, 180000, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(version === '' ? {} : { version }),
            })
            const installed = typeof data?.installedVersion === 'string' && data.installedVersion !== '' ? data.installedVersion : version
            reportInstalled(installed, {
              warningCode: typeof data?.warningCode === 'string' ? data.warningCode : '',
              refreshRequired: data?.refreshRequired === true,
              restartRequired: data?.restartRequired === true,
            })
            return
          } catch (failure) {
            const code = typeof failure?.code === 'string' ? failure.code : ''
            // 宿主没有插件管理器（例如纯 web 环境）或在 pnpm profile 上只能退出后更新时，才退回市场公共 API。
            if (code === 'HOST_MANAGER_UNAVAILABLE' || code === 'PNPM_RESTART_REQUIRED' || code === 'FALLBACK') {
              if (await tryMarketFallback()) return
            }
            reportFailed(failure)
          }
        } finally {
          installBusyRef.current = false
        }
      }, [installState.phase, result])
      const autoPrefs = normalizeUpdateCheckPrefs(autoCheck !== null && typeof autoCheck === 'object' ? autoCheck : readUpdateCheckPrefs())
      const lastCheckedTime = formatUpdateCheckTime(autoPrefs.lastCheckedAt)
      const lastCheckedText = lastCheckedTime === ''
        ? t('settings.autoCheckNever')
        : t('settings.autoCheckLast', { time: lastCheckedTime })
      const ann = annState !== null && typeof annState === 'object' ? annState : {}
      const updateResult = result !== null && typeof result === 'object' ? result : null
      const annLoading = annState === null
      const annFailed = ann.failed === true
      const items = Array.isArray(ann.items) ? ann.items : []
      const current = updateResult !== null && updateResult.ok === true && typeof updateResult.current === 'string' && updateResult.current !== ''
        ? updateResult.current
        : (typeof ann.current === 'string' && ann.current !== '' ? ann.current : PLUGIN_VERSION)
      const english = props.uiLocale === 'en' || (props.uiLocale !== 'zh' && t('meta.title') === 'Meta Memory')
      let statusText = t('settings.updateIdle')
      if (updating) statusText = t('settings.checkingUpdate')
      else if (updateResult !== null && updateResult.ok === true) {
        statusText = updateResult.hasUpdate
          ? t('settings.updateAvailable', { version: updateResult.latest || '', current: updateResult.current || current || '' })
          : (versionAhead(updateResult.current || current, updateResult.latest)
            ? t('settings.updateAhead', { current: updateResult.current || current || '', latest: updateResult.latest || '' })
            : t('settings.updateLatest', { version: updateResult.latest || current || '' }))
      } else if (updateResult !== null && updateResult.ok === false) {
        const code = updateResult.code
        statusText = code === 'UPDATE_TIMEOUT' || code === 'TIMEOUT'
          ? t('settings.updateTimeout')
          : (code === 'NOT_FOUND' || code === 'METHOD_NOT_ALLOWED' || updateResult.status === 404
            ? t('settings.updateRouteMissing')
            : t('settings.updateCheckFailed'))
      }
      const versionText = `${t('settings.currentVersion')} v${current}`
      const installPhase = installState !== null && typeof installState === 'object' ? installState.phase : 'idle'
      const installVersion = installState !== null && typeof installState === 'object' && typeof installState.version === 'string' && installState.version !== ''
        ? installState.version
        : (updateResult?.ok === true && typeof updateResult.latest === 'string' ? updateResult.latest : '')
      const installProgress = installPhase === 'installing' && installState.progress !== null && typeof installState.progress === 'object'
        ? installState.progress
        : null
      const progressPercent = installProgress !== null && Number.isFinite(Number(installProgress.percent))
        ? Math.max(0, Math.min(100, Math.round(Number(installProgress.percent))))
        : null
      const progressDetail = installProgress !== null && typeof installProgress.detail === 'string' ? installProgress.detail : ''
      let installText = ''
      let installWarning = ''
      if (installPhase === 'installing') installText = installVersion !== ''
        ? t('settings.updateInstalling', { version: installVersion })
        : t('settings.updateInstallingShort')
      else if (installPhase === 'installed') {
        const installedKey = installState.refreshRequired === true
          ? 'settings.updateInstalledRefresh'
          : (installState.restartRequired === false ? 'settings.updateInstalledLive' : 'settings.updateInstalled')
        installText = t(installedKey, { version: installVersion })
        if (installState.warningCode === 'PNPM_LOCKFILE_STALE') installWarning = t('settings.updatePnpmWarn')
      } else if (installPhase === 'failed') {
        const errorKey = INSTALL_ERROR_KEYS[installState.code]
        const message = errorKey !== undefined
          ? t(errorKey)
          : t('settings.updateInstallFailed', { message: installState.message || t('settings.updateCheckFailed') })
        installText = message
      }
      const installCommand = installPhase === 'failed' && typeof installState.command === 'string' && installState.command !== ''
        ? installState.command
        : ''
      const showRefreshAction = installPhase === 'installed' && installState.refreshRequired === true
      const forceUpdate = installPhase === 'failed' && installState.canForce === true
      const updateUrl = updateResult !== null && updateResult.ok === true && typeof updateResult.url === 'string' && /^https?:\/\//i.test(updateResult.url) ? updateResult.url : ''
      const updateAvailable = updateUrl !== '' && updateResult.hasUpdate === true
      const currentNorm = String(current).replace(/^v/i, '')
      let announceContent
      if (annLoading) announceContent = h('div', { className: 'fm-announce-empty' }, t('settings.announcementsLoading'))
      else if (annFailed) announceContent = h('div', { className: 'fm-announce-empty bad' }, t('settings.announcementsFailed'))
      else if (items.length === 0) announceContent = h('div', { className: 'fm-announce-empty' }, t('settings.announcementsEmpty'))
      else {
        const visibleItems = items.slice(0, Math.max(ANNOUNCEMENT_PREVIEW_COUNT, annVisibleCount))
        const remainingItems = Math.max(0, items.length - visibleItems.length)
        const showingAll = remainingItems === 0
        announceContent = [
          ...visibleItems.map((item, index) => {
          const key = item && typeof item.id === 'string' && item.id !== '' ? item.id : String(index)
          const title = pickAnnouncementText(item?.title, english)
          const body = pickAnnouncementText(item?.body, english)
          const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
          const isCurrent = itemVersion !== '' && itemVersion === currentNorm
          const meta = [
            itemVersion !== '' ? `v${itemVersion}` : '',
            typeof item?.date === 'string' ? item.date : '',
          ].filter(Boolean).join(' · ')
          return h('article', { className: 'fm-announce-item', key, 'data-current': isCurrent ? 'true' : 'false' },
            h('div', { className: 'fm-announce-top' },
              h('div', { className: 'fm-announce-title-wrap' },
                h('div', { className: 'fm-announce-title' }, title),
                isCurrent ? h('span', { className: 'fm-announce-latest' }, t('announce.latestTag')) : null,
              ),
              meta !== '' ? h('span', { className: 'fm-announce-meta' }, meta) : null,
            ),
            body !== '' ? h(AnnouncementBody, { text: body }) : null,
          )
          }),
          items.length > ANNOUNCEMENT_PREVIEW_COUNT
            ? h('button', {
              type: 'button',
              className: 'fm-announce-more',
              'aria-expanded': showingAll ? 'true' : 'false',
              onClick: () => setAnnVisibleCount((count) => showingAll
                ? ANNOUNCEMENT_PREVIEW_COUNT
                : Math.min(items.length, Math.max(ANNOUNCEMENT_PREVIEW_COUNT, count) + ANNOUNCEMENT_PREVIEW_COUNT)),
            },
            h(Icon, { name: showingAll ? 'up' : 'down', size: 12 }),
            h('span', null, showingAll
              ? t('settings.announcementsLess')
              : t('settings.announcementsMore', { count: remainingItems })),
            )
            : null,
        ]
      }
      return h('div', { className: 'fm-card fm-anim fm-updates', 'data-open': annExpanded ? 'true' : 'false' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'bell', size: 14 }), t('settings.updates'), fmHelpTip(t('settings.updatesHint'))),
          ),
          h('div', { className: 'fm-updates-head-side' },
            h('span', { className: 'fm-badge fm-update-version' }, versionText),
            h('button', {
              type: 'button',
              className: 'fm-announce-toggle',
              'aria-expanded': annExpanded ? 'true' : 'false',
              'aria-controls': 'fm-announce-list',
              'aria-label': t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow'),
              title: t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow'),
              onClick: () => {
                const next = !annExpanded
                setAnnOpen(next)
                setAnnVisibleCount(ANNOUNCEMENT_PREVIEW_COUNT)
              },
            },
              h('span', { className: 'fm-announce-toggle-text' }, t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow')),
              items.length > 0 ? h('span', { className: 'fm-announce-count', 'aria-hidden': 'true' }, String(items.length)) : null,
              h('span', { className: 'fm-announce-caret', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 11 })),
            ),
          ),
        ),
        h('div', { className: 'fm-update-row' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('settings.versionUpdate')),
            h('div', {
              className: `fm-set-hint fm-update-state${updateResult?.ok === true ? ' ok' : ''}${updateResult?.ok === false ? ' bad' : ''}`,
              role: 'status',
              'aria-live': 'polite',
            }, statusText),
            installText !== ''
              ? h('div', {
                className: `fm-set-hint fm-update-install-state${installPhase === 'installed' ? ' ok' : ''}${installPhase === 'failed' ? ' bad' : ''}`,
                role: 'status',
                'aria-live': 'polite',
              }, installText)
              : null,
            installPhase === 'installing'
              ? h('div', {
                className: `fm-update-progress${progressPercent === null ? ' is-indeterminate' : ''}`,
                role: 'progressbar',
                'aria-label': t('settings.updateProgressLabel'),
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                ...(progressPercent === null ? {} : { 'aria-valuenow': progressPercent }),
              }, h('span', {
                className: 'fm-update-progress-bar',
                style: progressPercent === null ? undefined : { width: `${progressPercent}%` },
              }))
              : null,
            progressDetail !== ''
              ? h('div', { className: 'fm-set-hint fm-update-progress-detail', role: 'status' }, progressDetail)
              : null,
            installWarning !== ''
              ? h('div', {
                className: 'fm-set-hint fm-update-install-state warn',
                role: 'status',
              }, installWarning)
              : null,
            installCommand !== ''
              ? h('div', { className: 'fm-update-command-wrap' },
                  h('pre', { className: 'fm-update-command', 'aria-label': t('settings.updatePnpmCommandLabel') }, installCommand),
                  h('button', {
                    type: 'button',
                    className: `fm-btn ghost fm-update-command-copy${commandCopied ? ' done' : ''}`,
                    'aria-label': commandCopied ? t('action.copied') : t('settings.updateCopyCommand'),
                    onClick: async () => {
                      const ok = await copyText(installCommand)
                      if (ok) setCommandCopied(true)
                    },
                  }, h(Icon, { name: commandCopied ? 'check' : 'copy', size: 12 }),
                  commandCopied ? t('action.copied') : t('settings.updateCopyCommand')),
                )
              : null,
            h('div', { className: 'fm-set-hint fm-update-last' }, lastCheckedText),
          ),
          h('div', { className: 'fm-update-actions' },
            updateAvailable
              ? h('a', {
                className: 'fm-btn ghost fm-update-link',
                href: updateUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              }, t('settings.updateView'))
              : null,
            updateAvailable && installPhase !== 'installed'
              ? h('button', {
                type: 'button',
                className: 'fm-btn primary fm-update-install',
                disabled: updating || installPhase === 'installing',
                'aria-busy': installPhase === 'installing' ? 'true' : 'false',
                onClick: () => {
                  if (!installConfirmRef.current) { installConfirmRef.current = true; setInstallConfirm(true); return }
                  installConfirmRef.current = false
                  setInstallConfirm(false)
                  return installUpdate(forceUpdate)
                },
              }, installConfirm ? t('settings.updateInstallConfirm') : (forceUpdate ? t('settings.updateInstallForce') : (installPhase === 'installing' ? t('settings.updateInstallingShort') : t('settings.updateInstall'))))
              : null,
            showRefreshAction
              ? h('button', {
                type: 'button',
                className: 'fm-btn primary fm-update-refresh-now',
                onClick: () => {
                  try {
                    if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') window.location.reload()
                  } catch { /* 无法自动刷新时由上方提示引导用户手动刷新 */ }
                },
              }, h(Icon, { name: 'refresh', size: 12 }), t('settings.updateRefreshNow'))
              : null,
            h('div', { className: 'fm-update-auto-inline' },
              h(SelectMenu, { t,
                id: 'update-check-interval',
                label: t('settings.autoCheckLabel'),
                value: autoPrefs.mode,
                options: [
                  ['startup', t('settings.autoCheckStartup')],
                  ['1', t('settings.autoCheckEvery1')],
                  ['3', t('settings.autoCheckEvery3')],
                  ['7', t('settings.autoCheckEvery7')],
                  ['14', t('settings.autoCheckEvery14')],
                  ['30', t('settings.autoCheckEvery30')],
                  ['off', t('settings.autoCheckOff')],
                ],
                onChange: (next) => setAutoCheck(setUpdateCheckMode(next)),
              }),
            ),
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh fm-update-btn${updating ? ' fm-spinning' : ''}`,
              disabled: updating,
              'aria-busy': updating ? 'true' : 'false',
              onClick: checkUpdate,
            },
            h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 12 })),
            h('span', null, updating ? t('settings.checkingUpdate') : t('settings.checkUpdate')),
            ),
          ),
        ),
        h('div', {
          id: 'fm-announce-list',
          className: 'fm-announce-collapse',
          'data-open': annExpanded ? 'true' : 'false',
          'aria-hidden': annExpanded ? 'false' : 'true',
        },
          h('div', { className: 'fm-announce-collapse-inner' },
            h('div', { className: 'fm-announce-list', 'aria-label': t('settings.announcements') }, announceContent),
          ),
        ),
      )
    }

    /** 更新后首次打开插件视图时弹出的更新公告；每个版本只弹一次，关闭后可在全局设置公告栏查看。 */
    function AnnouncementPopup(props) {
      const [tr, uiLocale] = usePluginT(props?.t)
      const [popup, setPopup] = useState(null)
      const [activeRail, setActiveRail] = useState(-1)
      const [visibleCount, setVisibleCount] = useState(ANNOUNCEMENT_POPUP_BATCH)
      const dialogRef = useRef(null)
      const bodyRef = useRef(null)
      useEffect(() => {
        if (typeof localStorage === 'undefined') return undefined
        if (announcementPopupClaimed) return undefined
        if (readAnnouncementSeen() === PLUGIN_VERSION) return undefined
        announcementPopupClaimed = true
        let alive = true
        let settled = false
        ;(async () => {
          try {
            const data = await request(`${API}/announcements`, 10000)
            if (!alive) return
            const current = typeof data?.current === 'string' && data.current !== '' ? data.current : PLUGIN_VERSION
            const items = Array.isArray(data?.items) ? data.items : []
            settled = true
            if (readAnnouncementSeen() === current) return
            markAnnouncementSeen(current)
            setVisibleCount(ANNOUNCEMENT_POPUP_BATCH)
            setPopup({ current, items })
          } catch {
            settled = true
            announcementPopupClaimed = false
          }
        })()
        return () => {
          alive = false
          if (!settled) announcementPopupClaimed = false
        }
      }, [])
      const close = useCallback(() => {
        const dialog = dialogRef.current
        try {
          if (dialog && typeof dialog.close === 'function' && dialog.open === true) dialog.close()
        } catch { /* 忽略关闭异常 */ }
        setPopup(null)
      }, [])
      useEffect(() => {
        if (popup === null || popup === undefined || typeof document === 'undefined') return undefined
        const dialog = dialogRef.current
        try {
          if (dialog && typeof dialog.showModal === 'function' && dialog.open !== true) dialog.showModal()
        } catch { /* 无法进入顶层时仍由 CSS 固定定位兜底 */ }
        const body = bodyRef.current
        let onScroll = null
        if (body) {
          body.scrollTop = 0
          if (typeof body.addEventListener === 'function') {
            onScroll = () => {
              const nodes = typeof body.querySelectorAll === 'function' ? body.querySelectorAll('.fm-announce-item') : null
              const count = nodes ? nodes.length : 0
              if (count <= 1) return
              const maxScroll = Math.max(0, (body.scrollHeight || 0) - (body.clientHeight || 0))
              if (maxScroll <= 0) return
              const ratio = Math.max(0, Math.min(1, (body.scrollTop || 0) / maxScroll))
              setActiveRail(Math.round(ratio * (count - 1)))
            }
            body.addEventListener('scroll', onScroll, { passive: true })
            onScroll()
          }
        }
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          if (body && onScroll && typeof body.removeEventListener === 'function') body.removeEventListener('scroll', onScroll)
          try {
            if (dialog && typeof dialog.close === 'function' && dialog.open === true) dialog.close()
          } catch { /* 忽略关闭异常 */ }
        }
      }, [popup, close])
      if (popup === null || popup === undefined || typeof popup !== 'object') return null
      const english = uiLocale === 'en' || (uiLocale !== 'zh' && tr('meta.title') === 'Meta Memory')
      const current = typeof popup.current === 'string' && popup.current !== '' ? popup.current : PLUGIN_VERSION
      const items = popupAnnouncements(popup.items, current)
      const visibleItems = items.slice(0, Math.max(ANNOUNCEMENT_POPUP_BATCH, visibleCount))
      const remainingItems = Math.max(0, items.length - visibleItems.length)
      const currentNorm = current.replace(/^v/i, '')
      const jumpToAnnouncement = (index) => {
        setActiveRail(index)
        const body = bodyRef.current
        const nodes = body && typeof body.querySelectorAll === 'function' ? body.querySelectorAll('.fm-announce-item') : null
        const target = nodes && nodes[index]
        if (!target || typeof target.scrollIntoView !== 'function') return
        let reduced = false
        try {
          reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        } catch { /* 无法读取媒体查询时使用默认平滑滚动 */ }
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
      }
      const timelineItems = visibleItems.map((item, index) => {
        const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
        return {
          index,
          label: itemVersion !== '' ? `v${itemVersion}` : `#${index + 1}`,
          isCurrent: itemVersion !== '' && itemVersion === currentNorm,
        }
      })
      const currentIndex = timelineItems.findIndex((entry) => entry.isCurrent)
      const highlightedIndex = activeRail >= 0 && activeRail < timelineItems.length
        ? activeRail
        : (currentIndex >= 0 ? currentIndex : 0)
      return h('dialog', {
        ref: dialogRef,
        className: 'fm-announce-root',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': tr('announce.popupTitle', { version: current }),
        onCancel: (event) => {
          event?.preventDefault?.()
          close()
        },
      },
        h('div', { className: 'fm-announce-scrim', onClick: close, 'aria-hidden': 'true' }),
        h('div', {
          className: 'fm-announce-modal',
        },
          h('div', { className: 'fm-announce-modal-head' },
            h('div', { className: 'fm-announce-modal-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'bell', size: 17 })),
            h('div', { className: 'fm-announce-modal-title-wrap' },
              h('div', { className: 'fm-announce-eyebrow' }, tr('announce.badge')),
              h('h3', { className: 'fm-announce-modal-title' }, tr('announce.popupTitle', { version: current })),
              h('p', { className: 'fm-announce-modal-hint' }, tr('announce.popupHint')),
            ),
            h('button', {
              type: 'button',
              className: 'fm-announce-close',
              'aria-label': tr('announce.close'),
              title: tr('announce.close'),
              onClick: close,
            }, h(Icon, { name: 'close', size: 14 })),
          ),
          h('div', { className: 'fm-announce-layout' },
            h('div', { className: 'fm-announce-modal-body', ref: bodyRef, tabIndex: 0, role: 'region', 'aria-label': tr('announce.popupTitle', { version: current }) },
              items.length === 0
                ? h('div', { className: 'fm-announce-empty' }, tr('announce.popupEmpty', { version: current }))
                : [
                  ...visibleItems.map((item, index) => {
                    const key = item && typeof item.id === 'string' && item.id !== '' ? item.id : String(index)
                    const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
                    const isCurrent = itemVersion !== '' && itemVersion === currentNorm
                    const title = pickAnnouncementText(item?.title, english)
                    const body = pickAnnouncementText(item?.body, english)
                    const meta = [
                      typeof item?.version === 'string' && item.version !== '' ? `v${item.version.replace(/^v/i, '')}` : '',
                      typeof item?.date === 'string' ? item.date : '',
                    ].filter(Boolean).join(' · ')
                    return h('article', { className: 'fm-announce-item', key, 'data-current': isCurrent ? 'true' : 'false', style: { '--fm-i': Math.min(index, 8) } },
                      h('div', { className: 'fm-announce-top' },
                        h('div', { className: 'fm-announce-title-wrap' },
                          h('div', { className: 'fm-announce-title' }, title),
                          isCurrent ? h('span', { className: 'fm-announce-latest' }, tr('announce.latestTag')) : null,
                        ),
                        meta !== '' ? h('span', { className: 'fm-announce-meta' }, meta) : null,
                      ),
                      body !== '' ? h(AnnouncementBody, { text: body }) : null,
                    )
                  }),
                  remainingItems > 0
                    ? h('button', {
                      type: 'button',
                      className: 'fm-announce-more fm-announce-popup-more',
                      onClick: () => setVisibleCount((count) => Math.min(items.length, Math.max(ANNOUNCEMENT_POPUP_BATCH, count) + ANNOUNCEMENT_POPUP_BATCH)),
                    },
                      h(Icon, { name: 'down', size: 12 }),
                      h('span', null, tr('settings.announcementsMore', { count: remainingItems })))
                    : null,
                ],
            ),
            timelineItems.length > 1
              ? h('nav', { className: 'fm-announce-rail', 'aria-label': tr('announce.timeline') },
                ...timelineItems.map((entry) => h('button', {
                  key: `rail-${entry.index}`,
                  type: 'button',
                  className: `fm-announce-rail-btn${entry.index === highlightedIndex ? ' is-current' : ''}${entry.isCurrent ? ' is-latest' : ''}`,
                  'aria-current': entry.index === highlightedIndex ? 'true' : undefined,
                  'aria-label': tr('announce.jumpTo', { version: entry.label }),
                  title: tr('announce.jumpTo', { version: entry.label }),
                  onClick: () => jumpToAnnouncement(entry.index),
                },
                  h('span', { className: 'fm-announce-rail-dot', 'aria-hidden': 'true' }),
                  h('span', { className: 'fm-announce-rail-label' }, entry.label),
                )),
              )
              : null,
          ),
          h('div', { className: 'fm-announce-modal-foot' },
            h('button', { type: 'button', className: 'fm-btn primary', onClick: close }, tr('announce.close')),
          ),
        ),
      )
    }

