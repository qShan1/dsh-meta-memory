    function LearningDraft({ item, t, busy, data, act, preview }) {
      const [confirm, setConfirm] = useState(false)
      const [check, setCheck] = useState(null)
      const [sourcesOpen, setSourcesOpen] = useState(false)
      const l = (name, args) => t('learn.' + name, args)
      const sources = item.sources || (item.quote ? [item.quote] : [])
      const removing = item.action === 'delete'
      const review = async action => {
        if (removing && action === 'approve' && !confirm) { setConfirm(true); return }
        const r = await act(action, { id: item.id })
        if (action === 'impact') setCheck(r?.impact ? data.token + data.revision : null)
      }
      const side = (label, value, name) => h('div', { className: 'fm-learn-side ' + name },
        h('span', null, l(label)), h('pre', null, value))
      return h('article', { className: 'fm-learn-draft' },
        h('div', { className: 'fm-learn-row' },
          h('div', { className: 'fm-learn-inline' },
            h('span', { className: 'fm-learn-pill' + (removing || item.conflict ? ' warn' : '') }, l(item.action)),
            h('strong', null, item.title)), h('span', { className: 'fm-sub' }, l('origin.' + item.origin))),
        (!!item.conflict || item.reason) && h('p', { className: 'fm-learn-caution' },
          l(item.reason ? 'reason.' + item.reason : item.competing ? 'competing' : 'conflict')),
        h('div', { className: item.before && item.body ? 'fm-learn-cols' : '' },
          item.before && side('before', item.before, 'old'),
          item.body && side('after', item.body, 'new')),
        removing && h('p', { className: 'fm-sub' }, l('keep', { title: item.related[0] })),
        sources.length > 0 && !preview && h('div', { className: 'fm-learn-fold fm-learn-sources', 'data-collapsed': sourcesOpen ? 'false' : 'true' },
          h('button', {
            type: 'button',
            className: 'fm-learn-fold-head',
            'aria-expanded': sourcesOpen ? 'true' : 'false',
            onClick: () => setSourcesOpen((value) => !value),
          },
            h('span', { className: 'fm-learn-fold-title' }, l('evidence', item)),
            h(Icon, { name: 'down', size: 12, className: `fm-learn-fold-arrow${sourcesOpen ? ' is-open' : ''}` }),
          ),
          h(FoldBody, { className: 'fm-learn-fold-body', open: sourcesOpen, innerClass: 'fm-learn-fold-inner' },
            ...sources.map((s, i) => h('blockquote', { key: i }, s)),
          ),
        ),
        !preview && h('div', { className: 'fm-learn-row fm-learn-actions' },
          confirm ? h('span', { className: 'fm-learn-caution' }, l('confirmDelete'))
            : h('span', { className: 'fm-sub' }, check === data.token + data.revision && l('clearImpact')),
          h('div', { className: 'fm-learn-inline' },
            !confirm && data.evaluation && data.cases.length > 0 && !item.reason &&
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => review('impact') }, l('impact')),
            h('button', { type: 'button', className: 'fm-btn', disabled: busy,
              onClick: () => confirm ? setConfirm(false) : review('reject') }, l(confirm ? 'cancel' : 'reject')),
            h('button', { type: 'button', className: 'fm-btn ' + (removing ? 'fm-learn-danger' : 'primary'),
              disabled: busy || !!item.reason, onClick: () => review('approve') }, l(confirm ? 'remove' : removing ? 'delete' : 'accept')))))
    }

    function LearningToolPreview({ value, t }) {
      if (!value) return null
      const l = (name, args) => t('learn.tools.' + name, args)
      const tokens = Number.isInteger(value.tokens)
      return h('div', { className: 'fm-tool-preview', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'fm-learn-row' },
          h('strong', null, l('title')),
          h('span', { className: 'fm-tool-cost' }, tokens ? l('tokens', { count: value.tokens }) : l('chars', { count: value.chars }))),
        h('div', { className: 'fm-tool-pills' }, value.names.length ? value.names.map(name =>
          h('span', { key: name, title: 'meta_memory_' + name }, l('name.' + name))) : h('span', { className: 'quiet' }, l('none'))),
        h('div', { className: 'fm-sub' }, l(value.reason)),
        h('details', { className: 'fm-tool-method' },
          h('summary', null, l('explain')),
          h('div', { className: 'fm-sub' }, l(tokens ? 'scope' : 'fallback'))),
        !value.capture && h('div', { className: 'fm-sub fm-tool-local' }, l('captureOff')))
    }

    function LearningPanel(props) {
      const { t, uiLocale, workspace, buildParams, onSave, saving, onChange, onSettings, settings } = props
      const [data, setData] = useState(null)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState(null)
      const [example, setExample] = useState('')
      const [preview, setPreview] = useState(null)
      const sampleVersion = useRef(0)
      const [reset, setReset] = useState(false)
      const [limit, setLimit] = useState(5)
      const [filter, setFilter] = useState(false)
      const [seed, setSeed] = useState('')
      const [recent, setRecent] = useState('')
      const [previewOpen, setPreviewOpen] = useState(false)
      const [storageOpen, setStorageOpen] = useState(false)
      const active = useRef(false)
      const pendingRefresh = useRef(false)
      const live = useRef(false)
      const state = useRef(null)
      const l = (name, args) => t('learn.' + name, args)
      const scene = settings.scene || data?.scene || 'standard'
      const onChangeRef = useRef(onChange)
      onChangeRef.current = onChange
      const buildParamsRef = useRef(buildParams)
      buildParamsRef.current = buildParams
      const action = useCallback(async function perform(name, fields = {}) {
        if (active.current) {
          if (name === 'get') pendingRefresh.current = true
          return null
        }
        active.current = true
        setBusy(true)
        if (name !== 'get') setNotice(null)
        const before = state.current
        const version = sampleVersion.current
        const input = { action: name, token: before?.token, revision: before?.revision, ...fields }
        try {
          const next = await request(API + '/learning' + buildParamsRef.current(), 30000, { method: 'POST',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
          if (!live.current) return null
          if (name === 'reset') {
            state.current = null
            setData(null)
            setPreview(null)
            setExample('')
            setSeed('')
            setRecent('')
            setReset(false)
            setFilter(false)
            setLimit(5)
            setNotice({ key: 'resetDone' })
            pendingRefresh.current = true
            if (next?.token) {
              state.current = next
              setData(next)
            }
            return next
          }
          if (name === 'preview' && version === sampleVersion.current) setPreview({ items: next.preview, tools: next.tools })
          if (name !== 'preview' && (name !== 'get' || before?.token !== next?.token)) setPreview(null)
          if (next.token) {
            state.current = next
            setData(next)
            const note = fields.resolveSlot ? 'resolved' : { undo: 'undone', distill: next.changed ? 'reportUpdated' : 'reportDone', process: 'processDone', approve: 'approved', reject: 'rejected', evaluate: 'runSuccess' }[name]
            if (note) setNotice({ key: note })
            else if (name === 'get') setNotice(previous => previous?.error ? null : previous)
            if (name === 'approve') {
              const p = before.pending.find(item => item.id === fields.id)
              setRecent(next.evaluation && p?.action !== 'delete' ? p?.title || '' : '')
            }
            if (next.changed && typeof onChangeRef.current === 'function') onChangeRef.current()
          }
          return next
        } catch (error) {
          if (!live.current) return null
          const known = ['INVALID', 'DUPLICATE', 'CASE_LIMIT', 'STALE', 'BUDGET', 'BACKUP_FAILED', 'MODEL_UNAVAILABLE', 'REGRESSION', 'PROTECTED', 'MISSING_BACKUP', 'WORKSPACE_UNTRUSTED', 'BROKEN', 'UNREADABLE', 'DISABLED', 'TIMEOUT', 'NETWORK']
          const key = known.includes(error?.code) ? 'error.' + error.code : 'error'
          const failures = (before?.cases || []).filter(c => error?.regressed?.includes(c.id)).map(c => c.query)
          setNotice({ key, error: true, failures })
          if (name === 'reset') setReset(false)
          return null
        } finally {
          active.current = false
          if (live.current) {
            setBusy(false)
            if (pendingRefresh.current) {
              pendingRefresh.current = false
              void perform('get')
            }
          }
        }
      }, [])
      useEffect(() => {
        live.current = true
        return () => { live.current = false }
      }, [])
      useEffect(() => {
        sampleVersion.current++
        setPreview(null)
        void action('get')
      }, [action, props.revision, scene, settings.enabled, settings.captureMode, settings.customGuidance])
      useEffect(() => {
        if (typeof EventSource === 'undefined') return undefined
        let source = null
        let timer = null
        let retry = 0
        let disposed = false
        const connect = () => {
          if (disposed) return
          try { source = new EventSource(API + '/events' + buildParamsRef.current()) } catch { schedule(); return }
          source.onopen = () => { retry = 0 }
          source.onmessage = e => {
            let msg
            try { msg = JSON.parse(e.data) } catch { return }
            if (!msg || !(msg.type === 'learning-end' || msg.type === 'write-end' && msg.ok)) return
            if (workspace && msg.workspace && normalizedWorkspacePath(msg.workspace) !== normalizedWorkspacePath(workspace)) return
            if (msg.changed || msg.type === 'write-end') { if (typeof onChangeRef.current === 'function') onChangeRef.current() }
            if (!active.current) void action('get')
          }
          source.onerror = () => {
            try { source?.close?.() } catch { /* 忽略 */ }
            source = null
            schedule()
          }
        }
        const schedule = () => {
          if (disposed || timer !== null) return
          const delay = Math.min(15000, 1000 * (2 ** Math.min(retry, 3)))
          retry += 1
          timer = setTimeout(() => { timer = null; connect() }, delay)
        }
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible' && source === null) {
            if (timer !== null) { clearTimeout(timer); timer = null }
            connect()
          }
        }
        if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', onVisible)
        connect()
        return () => {
          disposed = true
          if (timer !== null) clearTimeout(timer)
          if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', onVisible)
          try { source?.close?.() } catch { /* 忽略 */ }
        }
      }, [action, workspace])

      const blocked = !!(data?.disabled || data?.broken || data?.unreadable)
      const locked = busy || saving
      const configure = (option, value) => action('configure', { option, value, ...(option === 'model' && value ? data.route : {}) })
      const button = (name, fn, className = '', disabled = false, extra = {}) =>
        h('button', { type: 'button', className: 'fm-btn ' + className, disabled: locked || disabled, onClick: fn, ...extra }, l(name))
      const trySample = key => {
        const text = l(key + 'Text')
        sampleVersion.current++
        setExample(text)
        setPreview(null)
        void action('preview', { text })
      }
      const toggle = (key, checked, fn, disabled) => h('button', { type: 'button', role: 'switch',
        className: 'fm-switch', 'aria-label': l(key), 'aria-checked': checked, disabled: locked || disabled, onClick: fn })
      const refresh = button('refresh', () => action('get'), 'ghost')
      const noticeView = notice && h('div', { className: 'fm-learn-notice' + (notice.error ? ' error' : ''),
        role: notice.error ? 'alert' : 'status' }, h('div', { className: 'fm-grow' }, l(notice.key),
          ...(notice.failures || []).map((s, i) => h('div', { key: i }, s))),
        notice.error ? refresh : notice.key === 'approved' && recent && data?.evaluation ? button('useCase', () => { setSeed(recent); setRecent('') }, 'ghost') : null)
      if (!data) return h('div', { className: 'fm-card' }, noticeView || l('loading'))
      const capture = data.mode !== 'off'
      const handlingEnabled = capture || data.background
      const featureCount = Number(capture) + Number(data.background) + Number(data.evaluation)
      const routeChanged = data.model && (data.route?.provider !== data.model.provider || data.route?.model !== data.model.model)
      const feature = (key, enabled, icon, fn) => h('div', { key, className: 'fm-learn-option' + (enabled ? ' enabled' : '') },
        h('div', { className: 'fm-learn-row' }, h('h4', null, h(Icon, { name: icon, size: 17 }), l(key), fmHelpTip(l(key + 'Hint'))), toggle(key, enabled, fn, blocked && !enabled)))
      const settingsPanel = h('section', { className: 'fm-card fm-learn-controls' },
        h('div', { className: 'fm-learn-row' },
          h('h3', { className: 'fm-learn-heading' }, l('title'), fmHelpTip(l('hint'))),
          h('div', { className: 'fm-learn-inline' },
            data.busy ? h('span', { className: 'fm-learn-pill' }, l('busy')) : !blocked && h('span', {
              className: 'fm-learn-state' + (featureCount ? ' active' : '') }, featureCount ? l('enabledCount', { count: featureCount }) : l('allOff')),
            !blocked && button('run', () => action('distill'), 'ghost'), refresh)),
        h('div', { className: 'fm-learn-scenes' }, h('strong', null, l('scene'), fmHelpTip(l(scene) + (scene === 'custom' && settings.customGuidance ? ' ' + settings.customGuidance : ''))),
          h('span', { className: 'fm-preset on', 'aria-current': 'true' }, t('settings.scene' + scene[0].toUpperCase() + scene.slice(1))),
          button('customEdit', onSettings, 'ghost')),
        h('div', { className: 'fm-learn-grid' },
          feature('capture', capture, 'spark', () => configure('mode', capture ? 'off' : data.handling)),
          feature('background', data.background, 'flow', () => configure('background', !data.background)),
          feature('evaluation', data.evaluation, 'shield', () => configure('evaluation', !data.evaluation))),
        (handlingEnabled || data.pending.length > 0) && h('div', { className: 'fm-learn-capture' },
          h('div', { className: 'fm-learn-inline' },
            h('strong', null, l('handling'), fmHelpTip(l(data.handling === 'smart' ? 'managedHint' : 'reviewHint'))),
            ...['smart', 'review'].map(mode => button(mode, () => configure('handling', mode),
              mode === data.handling ? 'on' : '', blocked, { key: mode, 'aria-pressed': mode === data.handling }))),
          capture && data.capture === 'explicit' && h('p', { className: 'fm-learn-caution' }, l('explicit')),
          capture && !blocked && h('div', { className: 'fm-learn-row fm-learn-model' },
            h('div', { className: 'fm-grow' }, h('strong', null, l(data.handling === 'smart' ? 'aiJudge' : 'model')),
              h('p', { className: 'fm-sub' }, routeChanged ? l('routeChanged') : data.route ? l(data.handling === 'smart' ? 'judgeHint' : 'consent', data.route) : l('modelUnavailable')),
              data.route && !data.model && h('p', { className: 'fm-sub' }, l('rulesHint')),
              data.route && data.model && data.modelBudget && h('p', { className: 'fm-sub' }, l('modelBudget', data.modelBudget)),
              data.stats.modelCalls > 0 && h('p', { className: 'fm-sub' }, l('modelStats', data.stats), ' ',
                data.stats.modelReported ? l('modelUsage', { tokens: data.stats.modelTokens, reported: data.stats.modelReported,
                  calls: data.stats.modelCalls }) : l('noUsage'))),
            toggle(data.handling === 'smart' ? 'aiJudge' : 'model', !!data.model, () => configure('model', !data.model), !data.route && !data.model))),
        !blocked && h('div', { className: 'fm-learn-fold fm-learn-preview', 'data-collapsed': previewOpen ? 'false' : 'true' },
          h('button', {
            type: 'button',
            className: 'fm-learn-fold-head',
            'aria-expanded': previewOpen ? 'true' : 'false',
            onClick: () => setPreviewOpen((value) => !value),
          },
            h('span', { className: 'fm-learn-fold-title' }, l('preview'), fmHelpTip(l('previewHint'))),
            h(Icon, { name: 'down', size: 12, className: `fm-learn-fold-arrow${previewOpen ? ' is-open' : ''}` }),
          ),
          h(FoldBody, { className: 'fm-learn-fold-body', open: previewOpen, innerClass: 'fm-learn-fold-inner' },
            h('textarea', { rows: 3, 'aria-label': l('text'), placeholder: l('exampleText'), value: example, maxLength: 5000,
              onChange: e => { sampleVersion.current++; setExample(e.target.value); setPreview(null) } }),
            h('div', { className: 'fm-learn-inline' }, button('try', () => action('preview', { text: example }), 'primary', !example.trim()),
              button('demoTask', () => trySample('demoTask'), 'ghost'),
              button('demoWrite', () => trySample('demoWrite'), 'ghost')),
            preview?.tools && h(LearningToolPreview, { value: preview.tools, t }),
            preview && (!preview.items.length ? h('p', { className: 'fm-sub' }, l('none'))
              : preview.items.map((item, i) => h(LearningDraft, { key: i, item, t, preview: true }))),
          ),
        ))


      const attention = data.pending.filter(p => p.conflict || p.reason)
      const filtered = filter && attention.length ? attention : data.pending
      const queue = h('section', { className: 'fm-card fm-learn-queue' },
        h('div', { className: 'fm-learn-row' }, h('h3', { className: 'fm-learn-heading' },
          h(Icon, { name: 'inbox', size: 16 }), l('pending'), h('span', { className: 'fm-learn-pill' }, data.pending.length)),
          attention.length > 0 && button(filter ? 'showAll' : 'reviewConflict', () => { setFilter(!filter); setLimit(5) }, filter ? 'on' : '', false,
            { 'aria-pressed': filter })),
        h('p', { className: 'fm-sub' }, l('stats', data.stats)),
        data.stats.overflow > 0 && h('p', { className: 'fm-learn-caution' }, l('overflow', data.stats)),
        data.stats.lastError && data.pending.length > 0 && h('p', { className: 'fm-learn-caution' }, l('errors.auto')),
        filtered.length === 0 && h('div', { className: 'fm-learn-empty' },
          h(Icon, { name: 'inbox', size: 18 }), h('span', null, l('nonePending')), h('span', { className: 'fm-sub' }, l('empty'))),
        filtered.length > limit && h('p', { className: 'fm-sub fm-learn-list-count', role: 'status' },
          l('listCount', { shown: limit, total: filtered.length })),
        ...filtered.slice(0, limit).map(item => h(LearningDraft, {
          key: item.id + ':' + data.revision, item, data, t, busy: locked, act: action,
        })),
        filtered.length > limit && h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => setLimit(limit + 5) },
          l('more', { n: Math.min(5, filtered.length - limit) })))
      const storage = h('div', { className: 'fm-card fm-learn-storage fm-learn-fold', 'data-collapsed': (storageOpen || data.broken) ? 'false' : 'true' },
        h('button', {
          type: 'button',
          className: 'fm-learn-fold-head',
          'aria-expanded': (storageOpen || data.broken) ? 'true' : 'false',
          onClick: () => setStorageOpen((value) => !value),
        },
          h('span', { className: 'fm-learn-fold-title' }, l('manage'), fmHelpTip(l('private'))),
          h(Icon, { name: 'down', size: 12, className: `fm-learn-fold-arrow${(storageOpen || data.broken) ? ' is-open' : ''}` }),
        ),
        h(FoldBody, { className: 'fm-learn-fold-body', open: storageOpen || data.broken, innerClass: 'fm-learn-fold-inner' },
          h('div', { className: 'fm-learn-inline' },
            !blocked && data.stats.rejected > 0 && button('forget', () => action('forgetIgnored'), 'ghost'),
            !reset && button('reset', () => setReset(true), 'ghost fm-learn-danger')),
          reset && !data.broken && h('div', null, h('p', { className: 'fm-learn-caution' }, l('resetHint')),
            h('div', { className: 'fm-learn-inline' }, button('cancel', () => setReset(false)),
              button('confirmReset', () => action('reset'), 'fm-learn-danger'))),
        ),
      )
      return h('div', { className: 'fm-main fm-anim fm-learning', id: 'fm-panel-learning', role: 'tabpanel',
        'aria-labelledby': 'fm-tab-learning', 'aria-busy': busy },
        blocked && h('div', { role: 'alert', className: 'fm-card fm-learn-caution fm-learn-blocked' },
          h('span', { className: 'fm-grow' }, l(data.broken ? 'broken' : data.disabled ? 'disabled' : 'unreadable')),
          data.broken && !reset && button('reset', () => setReset(true), 'fm-learn-danger'),
          data.broken && reset && h('span', { className: 'fm-learn-inline' },
            button('cancel', () => setReset(false)),
            button('confirmReset', () => action('reset'), 'fm-learn-danger'))),
        !data.broken && settingsPanel,
        !blocked && (handlingEnabled || data.pending.length > 0 || data.managed.activity.length > 0) && (data.handling === 'smart' && (handlingEnabled || !data.pending.length || data.managed.activity.length > 0)
          ? h(LearningDecisions, { data, t, uiLocale, busy: locked, act: action, onHistory: props.onHistory }) : queue),
        !blocked && data.quality && h(LearningQuality, { data, t, uiLocale, busy: locked, act: action, seed, onSeed: setSeed }),
        storage, noticeView)
    }

