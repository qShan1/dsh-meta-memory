    /** 本地注入预览：只读展示当前配置下会拼进智能体上下文的完整文本。 */
    /** 概览里的记忆新鲜度条：按最近更新时间分档，可点击分段查看具体条目并在目录中打开。 */
    function DecayBar(props) {
      const t = props.t
      const [openState, setOpen] = useState('')
      const open = openState === 'fresh' || openState === 'fading' || openState === 'dormant' ? openState : ''
      const buckets = Array.isArray(props.buckets) ? props.buckets : []
      const active = open !== '' ? (buckets.find((bucket) => bucket.id === open) ?? null) : null
      const overdue = props.overdue === true
      const latestAge = Number.isFinite(props.latestAge) ? props.latestAge : 0
      const copied = props.copied === true
      const onCopy = typeof props.onCopy === 'function' ? props.onCopy : () => {}
      const onOpenItem = typeof props.onOpenItem === 'function' ? props.onOpenItem : () => {}
      const subText = overdue
        ? `${t('overview.decayOverdue', { days: latestAge })} · ${t('overview.decayHint')}`
        : (latestAge > 0 && latestAge < 14 ? `${t('overview.decayHealthy')} · ${t('overview.decayHint')}` : t('overview.decayHint'))
      const toggle = (id) => setOpen(open === id ? '' : id)
      return h('div', { className: `fm-decay${overdue ? ' is-overdue' : ''}`, role: 'status' },
        h('div', { className: 'fm-decay-head' },
          h('div', { className: 'fm-decay-main' },
            h('span', { className: 'fm-decay-icon' }, h(Icon, { name: overdue ? 'alert' : 'clock', size: 14 })),
            h('div', { className: 'fm-decay-text' },
              h('div', { className: 'fm-decay-title' }, t('overview.decayTitle')),
              h('div', { className: 'fm-decay-sub' }, subText),
            ),
          ),
          h('div', { className: 'fm-decay-side' },
            h('div', { className: 'fm-decay-chips', role: 'group', 'aria-label': t('overview.decayTitle') },
              ...buckets.map((bucket) => {
                const count = Array.isArray(bucket.items) ? bucket.items.length : 0
                const expanded = open === bucket.id
                return h('button', {
                  key: bucket.id,
                  type: 'button',
                  className: `fm-decay-chip${bucket.className ? ` ${bucket.className}` : ''}`,
                  disabled: count === 0,
                  'aria-expanded': expanded ? 'true' : 'false',
                  title: t('overview.decayChipTitle'),
                  onClick: () => toggle(bucket.id),
                }, t(bucket.labelKey, { count }))
              }),
            ),
            overdue
              ? h('button', {
                type: 'button',
                className: `fm-btn primary fm-decay-btn${copied ? ' done' : ''}`,
                onClick: onCopy,
              }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }),
              copied ? t('action.copied') : t('overview.decayCopy'))
              : null,
          ),
        ),
        active
          ? h('div', { className: 'fm-decay-detail' },
            h('div', { className: 'fm-decay-detail-label' }, t('overview.decayDetail')),
            active.items.length > 0
              ? h('div', { className: 'fm-decay-detail-list' },
                ...active.items.map((item, index) => h('button', {
                  key: `${item.title}-${index}`,
                  type: 'button',
                  className: 'fm-decay-item',
                  title: item.title,
                  onClick: () => onOpenItem(item.title),
                },
                h('span', null, item.title),
                h('span', { className: 'fm-decay-item-age' }, item.age === 0 ? t('overview.itemToday') : t('overview.itemAge', { days: item.age })),
                )),
              )
              : h('div', { className: 'fm-decay-detail-empty' }, t('overview.decayNone')),
          )
          : null,
      )
    }

    function InjectionPreviewCard(props) {
      const t = props.t
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const [openState, setOpen] = useState(false)
      const [loadingState, setLoading] = useState(false)
      const [dataState, setData] = useState(null)
      const [errorState, setError] = useState('')
      const [copiedState, setCopied] = useState(false)
      const open = openState === true
      const loading = loadingState === true
      const data = dataState !== null && typeof dataState === 'object' ? dataState : null
      const error = typeof errorState === 'string' ? errorState : ''
      const copied = copiedState === true
      const seq = useRef(0)
      const copyTimer = useRef(null)
      useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])
      const previewText = data !== null && typeof data.text === 'string' ? data.text : ''
      const load = useCallback(async () => {
        const mine = ++seq.current
        setLoading(true)
        setError('')
        try {
          const next = await request(`${API}/injection-preview${buildParams()}`)
          if (mine === seq.current) setData(next)
        } catch (failure) {
          if (mine === seq.current) setError(failure?.message || t('error.network'))
        } finally {
          if (mine === seq.current) setLoading(false)
        }
      }, [buildParams, t])
      const toggle = () => {
        if (open) {
          setOpen(false)
          return
        }
        setOpen(true)
        load()
      }
      const copyPreview = async () => {
        if (previewText.trim() === '') return
        const ok = await copyText(previewText)
        if (!ok) return
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
        setCopied(true)
        copyTimer.current = setTimeout(() => {
          copyTimer.current = null
          setCopied(false)
        }, 1800)
      }
      let body = null
      if (open) {
        if (loading && data === null) {
          body = h('div', { className: 'fm-inject-empty', role: 'status' }, t('overview.injectLoading'))
        } else if (error !== '') {
          body = h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error)
        } else if (data !== null) {
          const text = typeof data.text === 'string' ? data.text : ''
          const chars = Number.isFinite(data.chars) ? data.chars : text.length
          const budget = Number.isFinite(data.budget) ? data.budget : 0
          const entries = Number.isFinite(data.entries) ? data.entries : 0
          const percent = budget > 0 ? Math.min(100, Math.round((chars / budget) * 100)) : 0
          const meterWarn = data.truncated === true || (budget > 0 && chars >= budget)
          const warnings = []
          if (data.injectEnabled === false) warnings.push(t('overview.injectOffInject'))
          if (data.projectEnabled === false) warnings.push(t('overview.injectOffProject'))
          if (data.memoryExists === false) warnings.push(t('overview.injectNoMemory'))
          const maintenance = data.maintenance !== null && typeof data.maintenance === 'object' ? data.maintenance : null
          let maintenanceLine = ''
          let maintenanceWarn = false
          if (maintenance !== null && data.memoryExists !== false) {
            const mode = maintenance.mode === 'auto' || maintenance.mode === 'limit'
              ? maintenance.mode
              : (data.autoEvolve === true ? 'auto' : 'off')
            const score = Number.isFinite(maintenance.score) ? maintenance.score : 0
            const reasons = Array.isArray(maintenance.reasons)
              ? maintenance.reasons.filter((item) => typeof item === 'string' && item.trim() !== '')
              : []
            const writes = Number.isFinite(maintenance.dirtyWrites) ? maintenance.dirtyWrites : 0
            const chars = Number.isFinite(maintenance.dirtyChars) ? maintenance.dirtyChars : 0
            const writeTarget = Number.isFinite(maintenance.dirtyThresholdWrites) ? maintenance.dirtyThresholdWrites : 3
            const charTarget = Number.isFinite(maintenance.dirtyThresholdChars) ? maintenance.dirtyThresholdChars : 600
            const memoryChars = Number.isFinite(data.memoryChars) ? data.memoryChars : 0
            const limit = Number.isFinite(data.memoryLimitChars) ? data.memoryLimitChars : 0
            const hours = Math.max(1, Math.ceil((Number.isFinite(maintenance.cooldownRemainingMs) ? maintenance.cooldownRemainingMs : 0) / 3600000))
            if (maintenance.due === true) {
              maintenanceLine = t('overview.injectMaintenanceDue', { score, reasons: reasons.join(' / ') || '-' })
              maintenanceWarn = true
            } else if (mode === 'auto') {
              if (maintenance.cooldownActive === true) {
                maintenanceLine = t('overview.injectMaintenanceCooling', { hours, score })
              } else if (maintenance.debtEnough === true) {
                maintenanceLine = t('overview.injectMaintenanceWaiting', { score, writes, chars, writeTarget, charTarget })
              } else {
                maintenanceLine = t('overview.injectMaintenanceOk', { score })
              }
            } else if (mode === 'limit' && maintenance.overLimit !== true) {
              maintenanceLine = t('overview.injectMaintenanceLimitOnly', { memoryChars, limit })
            } else if (mode === 'limit' && maintenance.cooldownActive === true) {
              maintenanceLine = t('overview.injectMaintenanceCooling', { hours, score })
            }
          }
          body = h('div', null,
            h('div', { className: 'fm-inject-meta' },
              h('span', null, t('overview.injectChars', { chars, budget })),
              h('span', null, t('overview.injectPercent', { percent })),
              h('span', null, t('overview.injectEntries', { count: entries })),
              data.truncated === true ? h('span', { className: 'fm-inject-warn' }, t('overview.injectTruncated')) : null,
              maintenanceLine !== '' ? h('span', { className: maintenanceWarn ? 'fm-inject-warn' : '' }, maintenanceLine) : null,
            ),
            budget > 0
              ? h('div', {
                className: `fm-inject-meter${meterWarn ? ' is-warn' : ''}`,
                role: 'progressbar',
                'aria-label': t('overview.injectBudget'),
                'aria-valuemin': 0,
                'aria-valuemax': budget,
                'aria-valuenow': Math.min(chars, budget),
                title: t('overview.injectPercent', { percent }),
              }, h('span', { className: 'fm-inject-meter-fill', style: { width: `${percent}%` } }))
              : null,
            ...warnings.map((textLine, index) => h('div', { className: 'fm-note fm-inject-warn', key: index }, h(Icon, { name: 'alert', size: 13 }), textLine)),
            text.trim() !== ''
              ? h('pre', { className: 'fm-inject-pre' }, text)
              : h('div', { className: 'fm-inject-empty' }, t('overview.injectEmpty')),
          )
        }
      }
      return h('div', { className: 'fm-card fm-anim fm-inject-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'send', size: 14 }), t('overview.injectPreview')),
            h('p', { className: 'fm-card-sub' }, t('overview.injectPreviewHint')),
          ),
          h('div', { className: 'fm-inject-actions' },
            open
              ? h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-inject-refresh',
                disabled: loading,
                title: t('overview.injectRefresh'),
                'aria-label': t('overview.injectRefresh'),
                onClick: load,
              }, h('span', { className: `fm-icon-btn${loading ? ' fm-spinning' : ''}` }, h(Icon, { name: 'refresh', size: 12 })))
              : null,
            open && previewText.trim() !== ''
              ? h('button', {
                type: 'button',
                className: `fm-btn ghost fm-inject-copy${copied ? ' done' : ''}`,
                title: t('overview.injectCopy'),
                'aria-label': t('overview.injectCopy'),
                onClick: copyPreview,
              }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }), h('span', { className: 'fm-btn-label' }, copied ? t('action.copied') : t('detail.copy')))
              : null,
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              'aria-expanded': open ? 'true' : 'false',
              onClick: toggle,
            }, h(Icon, { name: open ? 'down' : 'chevron', size: 12 }), t(open ? 'overview.injectHide' : 'overview.injectToggle')),
          ),
        ),
        body,
      )
    }

