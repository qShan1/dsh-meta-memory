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
      const total = buckets.reduce((sum, bucket) => sum + (Array.isArray(bucket.items) ? bucket.items.length : 0), 0)
      const gap = total > 1 ? 3 : 0
      let cursor = 0
      const ringColors = {
        fresh: 'var(--fm-fresh, #2f9d78)',
        fading: 'var(--fm-fresh-fading, #d99a2b)',
        dormant: 'var(--fm-fresh-dormant, #9aa3af)',
      }
      const ringParts = []
      for (const bucket of buckets) {
        const count = Array.isArray(bucket.items) ? bucket.items.length : 0
        if (count <= 0) continue
        const span = (count / total) * 360
        const stop = Math.max(0, span - gap)
        ringParts.push(`${bucket.ring || ringColors[bucket.id] || 'var(--fm-accent)'} ${cursor}deg ${cursor + stop}deg`)
        ringParts.push(`transparent ${cursor + stop}deg ${cursor + span}deg`)
        cursor += span
      }
      const ringBackground = ringParts.length > 0 ? `conic-gradient(from -90deg, ${ringParts.join(', ')})` : 'var(--dsw-alias-bg-layer-2, #eef1f5)'
      const bucketName = { fresh: 'overview.decayFreshName', fading: 'overview.decayFadingName', dormant: 'overview.decayDormantName' }
      return h('div', { className: `fm-decay${overdue ? ' is-overdue' : ''}`, role: 'status' },
        h('div', { className: 'fm-decay-main' },
          h('span', { className: 'fm-decay-icon' }, h(Icon, { name: overdue ? 'alert' : 'clock', size: 14 })),
          h('div', { className: 'fm-decay-text' },
            h('div', { className: 'fm-decay-title' }, t('overview.decayTitle')),
            h('div', { className: 'fm-decay-sub' }, subText),
          ),
        ),
        h('div', { className: 'fm-fresh-body' },
          h('div', { className: 'fm-fresh-donut', style: { background: ringBackground }, role: 'img', 'aria-label': t('overview.freshnessCount', { count: total }) },
            h('span', { className: 'fm-fresh-donut-in' },
              h('strong', null, String(total)),
              h('small', null, t('overview.freshnessUnit')),
            ),
          ),
          h('div', { className: 'fm-fresh-rows', role: 'group', 'aria-label': t('overview.decayTitle') },
            ...buckets.map((bucket) => {
              const count = Array.isArray(bucket.items) ? bucket.items.length : 0
              const expanded = open === bucket.id
              const pct = total > 0 ? Math.round((count / total) * 100) : 0
              return h('button', {
                key: bucket.id,
                type: 'button',
                className: `fm-decay-chip fm-fresh-row${bucket.className ? ` ${bucket.className}` : ''}`,
                disabled: count === 0,
                'aria-expanded': expanded ? 'true' : 'false',
                title: t('overview.decayChipTitle'),
                onClick: () => toggle(bucket.id),
              },
              h('span', { className: 'fm-fresh-dot', 'data-bucket': bucket.id, 'aria-hidden': 'true' }),
              h('span', { className: 'fm-fresh-name' }, bucketName[bucket.id] ? t(bucketName[bucket.id]) : t(bucket.labelKey, { count })),
              h('span', { className: 'fm-fresh-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${pct}%` } })),
              h('span', { className: 'fm-fresh-count' }, String(count)),
              h('span', { className: 'fm-fresh-pct' }, `${pct}%`),
              )
            }),
          ),
        ),
        overdue
          ? h('button', {
            type: 'button',
            className: `fm-btn primary fm-decay-btn${copied ? ' done' : ''}`,
            onClick: onCopy,
          }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }),
          copied ? t('action.copied') : t('overview.decayCopy'))
          : null,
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
                h('span', { className: 'fm-decay-item-age' }, `${item.age === 0 ? t('overview.itemToday') : t('overview.itemAge', { days: item.age })}${Number.isFinite(item.retention) ? ` · ${t('overview.retentionLeft', { percent: item.retention })}` : ''}`),
                )),
              )
              : h('div', { className: 'fm-decay-detail-empty' }, t('overview.decayNone')),
          )
          : null,
      )
    }

    function ConflictPanel(props) {
      const t = props.t
      const conflicts = Array.isArray(props.conflicts)
        ? props.conflicts.filter((item) => item !== null && typeof item === 'object' && typeof item.aLine === 'string' && typeof item.bLine === 'string')
        : []
      const conflictNotes = Array.isArray(props.conflictNotes)
        ? props.conflictNotes.filter((item) => item !== null && typeof item === 'object' && typeof item.aLine === 'string' && typeof item.bLine === 'string')
        : []
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const onResolved = typeof props.onResolved === 'function' ? props.onResolved : () => {}
      const revision = typeof props.revision === 'string' ? props.revision : ''
      const [editingState, setEditing] = useState('')
      const [draftState, setDraft] = useState('')
      const [busyState, setBusy] = useState('')
      const [noteState, setNote] = useState('')
      const [errorState, setError] = useState('')
      const [confirmDrop, setConfirmDrop] = useState('')
      const editingKey = typeof editingState === 'string' ? editingState : ''
      const draft = typeof draftState === 'string' ? draftState : ''
      const busyKey = typeof busyState === 'string' ? busyState : ''
      const note = typeof noteState === 'string' ? noteState : ''
      const error = typeof errorState === 'string' ? errorState : ''
      if (conflicts.length === 0 && conflictNotes.length === 0) return null
      const keyOf = (item, index) => `${item.sameEntry === true ? 'same' : 'cross'}|${(Array.isArray(item.titles) ? item.titles : []).join('|')}|${item.aLine}|${item.bLine}|${index}`
      const resolve = async (item, index, action, replacement = '') => {
        const key = keyOf(item, index)
        if (busyKey !== '') return
        const titles = Array.isArray(item.titles) ? item.titles : []
        const aTitle = typeof titles[0] === 'string' ? titles[0] : ''
        const bTitle = typeof titles[1] === 'string' ? titles[1] : aTitle
        setBusy(key)
        setError('')
        setNote('')
        try {
          const result = await request(`${API}/conflict-resolve${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action,
              aTitle,
              bTitle,
              aLine: item.aLine,
              bLine: item.bLine,
              replacement,
              expectedRevision: revision,
            }),
          })
          if (result !== null && typeof result === 'object' && result.ok === false) {
            throw new Error(result.message || t('error.network'))
          }
          setNote(t('conflict.done'))
          setEditing('')
          setDraft('')
          onResolved()
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setBusy('')
        }
      }
      return h('div', { className: 'fm-conflicts' },
        h('div', { className: 'fm-conflicts-head' },
          h('div', { className: 'fm-conflicts-title' }, h(Icon, { name: 'alert', size: 13 }), t('conflict.title')),
          h('span', { className: 'fm-conflicts-count' }, t('conflict.count', { count: conflicts.length })),
        ),
        note !== ''
          ? h('div', { className: 'fm-note fm-conflict-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), note)
          : null,
        error !== ''
          ? h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error)
          : null,
        h('div', { className: 'fm-conflict-list' }, ...conflicts.map((item, index) => {
          const key = keyOf(item, index)
          const titles = Array.isArray(item.titles) ? item.titles : []
          const editing = editingKey === key
          const busy = busyKey === key
          return h('div', { className: 'fm-conflict-item', key },
            h('div', { className: 'fm-conflict-meta' },
              h('span', { className: 'fm-conflict-kind' }, t(item.sameEntry === true ? 'conflict.sameEntry' : 'conflict.crossEntry')),
              h('span', { className: 'fm-conflict-titles' }, titles.join(' ↔ ')),
            ),
            h('div', { className: 'fm-conflict-line' },
              h('span', { className: 'fm-conflict-badge' }, 'A'),
              h('code', null, item.aLine),
            ),
            h('div', { className: 'fm-conflict-line' },
              h('span', { className: 'fm-conflict-badge' }, 'B'),
              h('code', null, item.bLine),
            ),
            h('div', { className: 'fm-conflict-actions' },
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => {
                if (confirmDrop !== `${index}:keepA`) { setConfirmDrop(`${index}:keepA`); return }
                setConfirmDrop('')
                return resolve(item, index, 'keepA')
              } }, confirmDrop === `${index}:keepA` ? t('conflict.confirmDrop') : t('conflict.keepA')),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => {
                if (confirmDrop !== `${index}:keepB`) { setConfirmDrop(`${index}:keepB`); return }
                setConfirmDrop('')
                return resolve(item, index, 'keepB')
              } }, confirmDrop === `${index}:keepB` ? t('conflict.confirmDrop') : t('conflict.keepB')),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => resolve(item, index, 'keepBoth') }, t('conflict.keepBoth')),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: busy,
                onClick: () => {
                  if (editing) { setEditing(''); setDraft('') }
                  else { setEditing(key); setDraft(`${item.aLine}\n${item.bLine}`) }
                },
              }, t(editing ? 'conflict.cancel' : 'conflict.edit')),
            ),
            editing
              ? h('div', { className: 'fm-conflict-edit' },
                h('textarea', {
                  className: 'fm-conflict-textarea',
                  rows: 3,
                  value: draft,
                  'aria-label': t('conflict.edit'),
                  onChange: (event) => setDraft(event?.target?.value ?? ''),
                }),
                h('div', { className: 'fm-conflict-hint' }, t('conflict.keepBothHint')),
                h('div', { className: 'fm-conflict-actions' },
                  h('button', {
                    type: 'button',
                    className: 'fm-btn primary',
                    disabled: busy || draft.trim() === '',
                    onClick: () => resolve(item, index, 'replace', draft),
                  }, busy ? t('conflict.busy') : t('conflict.save')),
                ),
              )
              : null,
          )
        })),
        conflictNotes.length > 0
          ? h('div', { className: 'fm-conflict-notes' },
            h('div', { className: 'fm-conflicts-head' },
              h('div', { className: 'fm-conflicts-title' }, h(Icon, { name: 'check', size: 13 }), t('conflict.keptBothTitle')),
              h('span', { className: 'fm-conflicts-count' }, t('conflict.count', { count: conflictNotes.length })),
            ),
            ...conflictNotes.map((note, index) => h('div', { className: 'fm-conflict-item is-kept', key: note.sig || `note-${index}` },
              h('div', { className: 'fm-conflict-meta' },
                h('span', { className: 'fm-conflict-titles' }, (Array.isArray(note.titles) ? note.titles : [note.aTitle, note.bTitle]).join(' ↔ ')),
              ),
              h('div', { className: 'fm-conflict-line' }, h('span', { className: 'fm-conflict-badge' }, 'A'), h('code', null, note.aLine)),
              h('div', { className: 'fm-conflict-line' }, h('span', { className: 'fm-conflict-badge' }, 'B'), h('code', null, note.bLine)),
              h('div', { className: 'fm-conflict-actions' },
                h('button', { type: 'button', className: 'fm-btn ghost', disabled: busyKey === `note|${note.sig || index}`, onClick: () => resolve(note, 1000 + index, 'unmark') }, t('conflict.undoKeepBoth')),
              ),
            )),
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
      const [preOpen, setPreOpen] = useState(false)
      const open = openState === true
      const loading = loadingState === true
      const data = dataState !== null && typeof dataState === 'object' ? dataState : null
      const error = typeof errorState === 'string' ? errorState : ''
      const copied = copiedState === true
      const seq = useRef(0)
      const copyTimer = useRef(null)
      const toggleRef = useRef(null)
      useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])
      const previewText = data !== null && typeof data.text === 'string' ? data.text : ''
      const load = useCallback(async () => {
        const mine = ++seq.current
        setLoading(true)
        setError('')
        setPreOpen(false)
        try {
          const next = await request(`${API}/injection-preview${buildParams()}`)
          if (mine === seq.current) setData(next)
        } catch (failure) {
          if (mine === seq.current) setError(errorTextFor(t, failure))
        } finally {
          if (mine === seq.current) setLoading(false)
        }
      }, [buildParams, t])
      useEffect(() => { load() }, [load])
      const budgetSummary = data === null ? null : (() => {
        const text = typeof data.text === 'string' ? data.text : ''
        const chars = Number.isFinite(data.chars) ? data.chars : text.length
        const budget = Number.isFinite(data.budget) ? data.budget : 0
        const memoryUsed = Number.isFinite(data.memoryUsed) ? data.memoryUsed : chars
        const instructionChars = Number.isFinite(data.instructionChars) ? data.instructionChars : Math.max(0, chars - memoryUsed)
        const entries = Number.isFinite(data.entries) ? data.entries : 0
        const percent = budget > 0 ? Math.min(100, Math.round((memoryUsed / budget) * 100)) : 0
        const meterWarn = data.truncated === true || (budget > 0 && memoryUsed >= budget)
        const remaining = budget > 0 ? Math.max(0, budget - memoryUsed) : 0
        return { chars, memoryUsed, instructionChars, budget, entries, percent, meterWarn, remaining }
      })()
      const partColors = { header: '#8b98ad', rules: '#5574f2', pinned: '#2f9d78', handoff: '#19a394', titles: '#d3932b', habits: '#7b6ad6', hygiene: '#dd5f88', habits_instruction: '#b07ad6', maintenance: '#c07a3e' }
      const rawParts = data !== null && Array.isArray(data.parts)
        ? data.parts.filter((part) => part !== null && typeof part === 'object' && typeof part.id === 'string' && part.id !== 'spacer' && Number.isFinite(part.chars) && part.chars > 0)
        : []
      const meterParts = rawParts.map((part) => {
        const visibleChars = Number.isFinite(part.visibleChars) ? part.visibleChars : part.chars
        return { ...part, visibleChars, cut: Math.max(0, part.chars - visibleChars), budgeted: part.budgeted !== false }
      })
      const budgetParts = meterParts.filter((part) => part.budgeted !== false)
      const fixedParts = meterParts.filter((part) => part.budgeted === false)
      const cutParts = budgetParts.filter((part) => part.truncated === true)
      const meterBase = Math.max(1, budgetSummary !== null && budgetSummary.budget > 0 ? budgetSummary.budget : (budgetSummary?.memoryUsed ?? 1))
      const keepToggleVisible = useCallback(() => {
        // 展开/收起或异步内容撑高卡片后，宿主滚动容器可能改变视口位置；把按钮拉回视野，避免它看起来凭空消失。
        const node = toggleRef.current
        if (node && typeof node.scrollIntoView === 'function') {
          try { node.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* 忽略滚动失败 */ }
        }
      }, [])
      const scheduleKeepVisible = useCallback(() => {
        if (typeof requestAnimationFrame === 'function') {
          let second = 0
          const first = requestAnimationFrame(() => { second = requestAnimationFrame(keepToggleVisible) })
          return () => {
            cancelAnimationFrame(first)
            if (second !== 0) cancelAnimationFrame(second)
          }
        }
        const timer = setTimeout(keepToggleVisible, 0)
        return () => clearTimeout(timer)
      }, [keepToggleVisible])
      useEffect(() => {
        if (!open) return undefined
        return scheduleKeepVisible()
      }, [open, loading, data, error, scheduleKeepVisible])
      const toggle = () => {
        const next = !open
        setOpen(next)
        if (next) load()
        scheduleKeepVisible()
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
          const parts = rawParts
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
          body = h('div', { className: 'fm-inject-body' },
            maintenanceLine !== '' || parts.length > 0
              ? h('div', { className: 'fm-inject-meta' },
                h('span', null, t('overview.injectEntries', { count: entries })),
                maintenanceLine !== '' ? h('span', { className: maintenanceWarn ? 'fm-inject-warn' : '' }, maintenanceLine) : null,
              )
              : null,
            text.trim() !== ''
              ? h('div', { className: `fm-inject-pre-wrap${preOpen ? '' : ' is-clipped'}`, 'data-open': preOpen ? 'true' : 'false' },
                h('pre', { className: 'fm-inject-pre' }, text),
                h('button', {
                  type: 'button',
                  className: 'fm-inject-expand',
                  'data-open': preOpen ? 'true' : 'false',
                  'aria-expanded': preOpen ? 'true' : 'false',
                  onClick: () => setPreOpen(!preOpen),
                }, h(Icon, { name: 'down', size: 11 }), t(preOpen ? 'overview.injectShowLess' : 'overview.injectShowAll')),
              )
              : h('div', { className: 'fm-inject-empty' }, t('overview.injectEmpty')),
            ...warnings.map((textLine, index) => h('div', { className: 'fm-note fm-inject-warn', key: index }, h(Icon, { name: 'alert', size: 13 }), textLine)),
          )
        }
      }
      const budgetPanel = h('div', { className: `fm-inject-budget${budgetSummary?.meterWarn ? ' is-warn' : ''}` },
        h('div', { className: 'fm-inject-budget-head' },
          h('span', { className: 'fm-inject-budget-title' },
            h('span', { className: 'fm-inject-budget-dot', 'aria-hidden': 'true' }),
            t('overview.injectBudget'),
          ),
          budgetSummary !== null && budgetSummary.instructionChars > 0
            ? h('span', { className: 'fm-inject-fixed-note' }, t('overview.injectFixedChars', { chars: budgetSummary.instructionChars }))
            : null,
          budgetSummary !== null
            ? h('span', { className: 'fm-inject-budget-num' }, budgetSummary.budget > 0
              ? t('overview.injectChars', { chars: budgetSummary.memoryUsed, budget: budgetSummary.budget })
              : t('overview.injectEntries', { count: budgetSummary.entries }))
            : null,
          budgetSummary !== null && budgetSummary.budget > 0
            ? h('span', { className: 'fm-inject-badge', 'data-warn': budgetSummary.meterWarn ? 'true' : 'false' }, `${budgetSummary.percent}%`)
            : null,
        ),
        budgetSummary !== null && budgetSummary.budget > 0
          ? h('div', {
            className: 'fm-inject-meter',
            role: 'progressbar',
            'aria-label': t('overview.injectBudget'),
            'aria-valuemin': 0,
            'aria-valuemax': budgetSummary.budget,
            'aria-valuenow': Math.min(budgetSummary.memoryUsed, budgetSummary.budget),
            title: t('overview.injectPercent', { percent: budgetSummary.percent }),
          },
          ...(budgetParts.length > 0
            ? budgetParts.map((part) => h('span', {
              key: part.id,
              className: 'fm-inject-meter-seg',
              'data-part': part.id,
              style: { flexGrow: Math.max(0.01, part.visibleChars / meterBase), background: partColors[part.id] || undefined },
            }))
            : [h('span', { key: 'all', className: 'fm-inject-meter-seg', 'data-part': 'all', style: { flexGrow: Math.max(0.01, budgetSummary.memoryUsed / meterBase) } })]),
          )
          : null,
        budgetSummary !== null && meterParts.length > 0
          ? h('div', { className: 'fm-inject-legend' }, ...[...budgetParts, ...fixedParts].map((part) => {
            const label = t(`overview.injectPart.${part.id}`)
            const fixed = part.budgeted === false
            return h('span', {
              key: part.id,
              className: `fm-inject-legend-item${part.truncated === true ? ' is-cut' : ''}${fixed ? ' is-fixed' : ''}`,
              title: fixed
                ? t('overview.injectFixedHint')
                : (part.truncated === true ? t('overview.injectPart.truncated', { chars: part.cut }) : label),
            },
            h('span', { className: 'fm-inject-legend-dot', 'aria-hidden': 'true', style: { background: partColors[part.id] || 'var(--fm-accent)' } }),
            label,
            h('span', { className: 'fm-inject-legend-count' }, part.truncated === true ? `${part.visibleChars}/${part.chars}` : t('overview.injectPartChars', { chars: part.visibleChars })),
            fixed ? h('span', { className: 'fm-inject-legend-tag' }, t('overview.injectNotBudgeted')) : null,
            )
          }))
          : null,
        budgetSummary !== null && cutParts.length > 0
          ? h('div', { className: 'fm-inject-cut-note' }, t('overview.injectDropped', {
            parts: cutParts.map((part) => t(`overview.injectPart.${part.id}`)).join(t('common.listSep')),
          }))
          : null,
        loading && budgetSummary === null
          ? h('div', { className: 'fm-inject-budget-state', role: 'status' }, t('overview.injectLoading'))
          : null,
        error !== '' && budgetSummary === null
          ? h('div', { className: 'fm-note fm-set-warn fm-inject-budget-state', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error)
          : null,
      )
      return h('div', { className: `fm-card fm-anim fm-inject-card${open ? ' is-open' : ''}` },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'send', size: 14 }), t('overview.injectPreview'), fmHelpTip(t('overview.injectPreviewHint'))),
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
              ref: toggleRef,
              className: 'fm-btn ghost fm-inject-toggle',
              'aria-expanded': open ? 'true' : 'false',
              onClick: toggle,
            }, h(Icon, { name: open ? 'down' : 'chevron', size: 12 }), t(open ? 'overview.injectHide' : 'overview.injectToggle')),
          ),
        ),
        budgetPanel,
        body,
      )
    }

    /** 写后检查：展示上一次工具写入后的延后检查结果，点「知道了」只清结果，不改动记忆。 */
    function PostWriteCheckCard(props) {
      const t = props.t
      const data = props.data !== null && typeof props.data === 'object' ? props.data : null
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const [busyState, setBusy] = useState(false)
      const [errorState, setError] = useState('')
      const busy = busyState === true
      const error = typeof errorState === 'string' ? errorState : ''
      if (data === null) return null
      const issues = Array.isArray(data.issues)
        ? data.issues.filter((item) => item !== null && typeof item === 'object' && typeof item.message === 'string' && item.message !== '')
        : []
      if (issues.length === 0) return null
      const titles = (Array.isArray(data.titles) ? data.titles : []).filter((item) => typeof item === 'string' && item.trim() !== '')
      const timeText = Number(data.checkedAt) > 0 ? new Date(Number(data.checkedAt)).toLocaleString() : ''
      const dismiss = async () => {
        if (busy) return
        setBusy(true)
        setError('')
        try {
          const result = await request(`${API}/post-write-check${buildParams()}`, 12000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'dismiss' }),
          })
          if (result?.ok === false) throw new Error(result?.message || t('pwc.title'))
          if (typeof props.onChanged === 'function') props.onChanged()
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally { setBusy(false) }
      }
      return h('div', { className: 'fm-health-risks fm-post-write-check' },
        h('div', { className: 'fm-tidy-report-head' },
          h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'check', size: 12 }), t('pwc.title'), fmHelpTip(t('pwc.hint'))),
          h('span', { className: 'fm-badge is-warn' }, t('pwc.badge', { count: issues.length })),
        ),
        h('div', { className: 'fm-health-hint' }, t('pwc.summary', {
          time: timeText || t('time.never'),
          titles: titles.slice(0, 3).map((title) => `「${title}」`).join(' / '),
          count: issues.length,
        })),
        h('ul', { className: 'fm-health-list' },
          ...issues.slice(0, 4).map((item, index) => h('li', { key: `pwc-${index}` }, item.message)),
        ),
        error !== '' ? h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error) : null,
        h('div', { className: 'fm-tidy-report-actions' },
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, title: t('pwc.dismissHint'), onClick: dismiss }, t('pwc.dismiss')),
        ),
      )
    }

    /** 整理记录：查看整理前后差异、一键恢复到整理前基线，或只结束这次记录。 */
    function TidyReportCard(props) {
      const t = props.t
      const report = props.report !== null && typeof props.report === 'object' ? props.report : null
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const [busyState, setBusy] = useState('')
      const [confirming, setConfirming] = useState(false)
      const [noteState, setNote] = useState('')
      const [errorState, setError] = useState('')
      const [openDiff, setOpenDiff] = useState(false)
      const [diffState, setDiff] = useState(null)
      const busy = typeof busyState === 'string' ? busyState : ''
      const note = typeof noteState === 'string' ? noteState : ''
      const error = typeof errorState === 'string' ? errorState : ''
      const diff = diffState !== null && typeof diffState === 'object' ? diffState : null
      useEffect(() => { setOpenDiff(false); setDiff(null); setConfirming(false) }, [report?.id, report?.revision])
      if (report === null || typeof report.id !== 'string' || report.id === '') return null
      const changed = Number.isFinite(report.changed) ? report.changed : 0
      const summary = report.summary !== null && typeof report.summary === 'object' ? report.summary : {}
      const entries = Array.isArray(report.entries) ? report.entries : []
      const timeText = Number(report.at) > 0 ? new Date(Number(report.at)).toLocaleString() : ''
      const refresh = () => { if (typeof props.onChanged === 'function') props.onChanged() }
      const loadDiff = async () => {
        if (openDiff) { setOpenDiff(false); return }
        setOpenDiff(true)
        if (diff !== null || busy !== '') return
        setBusy('diff')
        setError('')
        try {
          const data = await request(`${API}/history${buildParams({ id: report.id })}`, 12000)
          setDiff(data?.diff ?? { entries: [] })
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally { setBusy('') }
      }
      const undo = async () => {
        if (busy !== '') return
        if (!confirming) { setConfirming(true); return }
        setBusy('undo')
        setError('')
        setNote('')
        try {
          const result = await request(`${API}/history-restore${buildParams()}`, 20000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: report.id, expectedRevision: report.revision }),
          })
          if (result?.ok === false) throw new Error(result.message || t('tidyReport.error'))
          setConfirming(false)
          setNote(t('tidyReport.undone'))
          refresh()
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally { setBusy('') }
      }
      const dismiss = async () => {
        if (busy !== '') return
        setBusy('dismiss')
        setError('')
        try {
          const result = await request(`${API}/maintenance-report${buildParams()}`, 12000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'clear' }),
          })
          if (result?.ok === false) throw new Error(result?.message || t('tidyReport.error'))
          refresh()
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally { setBusy('') }
      }
      const diffRows = []
      if (diff !== null) {
        for (const entry of (Array.isArray(diff.entries) ? diff.entries : []).slice(0, 12)) {
          const lines = (Array.isArray(entry.lines) ? entry.lines : []).filter((line) => line && line.type !== 'same').slice(0, 24)
          if (lines.length === 0) continue
          diffRows.push(h('div', { className: 'fm-tidy-diff-entry', key: `td-${entry.title}` },
            h('div', { className: 'fm-tidy-diff-title' },
              h('span', { className: `fm-tidy-status is-${entry.status}` }, t(`tidyReport.status.${entry.status}`)),
              h('span', null, entry.title),
            ),
            ...lines.map((line, index) => h('div', { className: `fm-tidy-diff-line is-${line.type}`, key: `tl-${index}` },
              h('span', { 'aria-hidden': 'true' }, line.type === 'add' ? '+' : '−'),
              h('code', null, String(line.text || '').replace(/^[-*+]\s+/, '')),
            )),
          ))
        }
      }
      return h('div', { className: 'fm-health-risks fm-tidy-report' },
        h('div', { className: 'fm-tidy-report-head' },
          h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'clock', size: 12 }), t('tidyReport.title'), fmHelpTip(t('tidyReport.hint'))),
          h('span', { className: `fm-badge${changed > 0 ? ' is-warn' : ''}` }, changed > 0 ? t('tidyReport.badgeChanged', { count: changed }) : t('tidyReport.badgePending')),
        ),
        h('div', { className: 'fm-health-hint' }, t('tidyReport.summary', {
          time: timeText || t('time.never'),
          added: Number(summary.added) || 0,
          changed: Number(summary.changed) || 0,
          removed: Number(summary.removed) || 0,
        })),
        changed === 0
          ? h('div', { className: 'fm-health-hint' }, t('tidyReport.noChanges'))
          : h('div', { className: 'fm-tidy-report-list' },
            ...entries.slice(0, 8).map((entry, index) => h('div', { className: 'fm-tidy-report-row', key: `tr-${entry.title}-${index}` },
              h('span', { className: `fm-tidy-status is-${entry.status}` }, t(`tidyReport.status.${entry.status}`)),
              h('span', { className: 'fm-tidy-report-name' }, entry.title),
            )),
            (Number(report.totalEntries) || entries.length) > 8
              ? h('div', { className: 'fm-health-hint' }, t('tidyReport.entriesMore', { count: (Number(report.totalEntries) || entries.length) - 8 }))
              : null,
          ),
        note !== '' ? h('div', { className: 'fm-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), note) : null,
        error !== '' ? h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error) : null,
        openDiff
          ? h('div', { className: 'fm-tidy-diff' },
            busy === 'diff'
              ? h('div', { className: 'fm-health-hint' }, t('tidyReport.loading'))
              : (diffRows.length > 0 ? diffRows : h('div', { className: 'fm-health-hint' }, t('tidyReport.noChanges'))),
          )
          : null,
        h('div', { className: 'fm-tidy-report-actions' },
          changed > 0 ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: loadDiff },
            t(openDiff ? 'tidyReport.hideDiff' : 'tidyReport.viewDiff')) : null,
          changed > 0 ? h('button', {
            type: 'button',
            className: `fm-btn ${confirming ? 'primary' : 'ghost'}`,
            disabled: busy !== '',
            title: t('tidyReport.undoHint'),
            onClick: undo,
          }, busy === 'undo' ? t('conflict.busy') : t(confirming ? 'tidyReport.undoConfirm' : 'tidyReport.undo')) : null,
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', title: t('tidyReport.dismissHint'), onClick: dismiss },
            t('tidyReport.dismiss')),
        ),
      )
    }

    /** 采用热力图：近 4 周按天展示采用/未采用反馈，只读展示，不写库、不影响检索与注入。 */
    function FeedbackHeatmapCard(props) {
      const t = props.t
      const data = props.data !== null && typeof props.data === 'object' ? props.data : null
      if (data === null) return null
      const cells = Array.isArray(data.cells)
        ? data.cells.filter((cell) => cell !== null && typeof cell === 'object' && typeof cell.date === 'string')
        : []
      if (cells.length === 0) return null
      const activeDays = Number(data.activeDays) || 0
      const levelOf = (cell) => {
        const adopted = Number(cell.adopted) || 0
        const rejected = Number(cell.rejected) || 0
        if (adopted === 0 && rejected === 0) return 'none'
        if (adopted > 0 && rejected > 0) return 'mixed'
        return adopted > 0 ? 'adopted' : 'rejected'
      }
      const cellProps = (cell, index) => {
        const label = t('feedbackHeat.cell', {
          date: cell.date,
          adopted: Number(cell.adopted) || 0,
          rejected: Number(cell.rejected) || 0,
        })
        return {
          key: `heat-${cell.date}-${index}`,
          className: 'fm-heat-cell',
          'data-level': levelOf(cell),
          title: label,
          'aria-label': label,
        }
      }
      return h('div', { className: 'fm-health-risks fm-feedback-heat' },
        h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'clock', size: 12 }), t('feedbackHeat.title'), fmHelpTip(t('feedbackHeat.hint'))),
        h('div', { className: 'fm-health-hint' }, t('feedbackHeat.summary', {
          days: Number(data.days) || cells.length,
          adopted: Number(data.totalAdopted) || 0,
          rejected: Number(data.totalRejected) || 0,
          active: activeDays,
        })),
        h('div', { className: 'fm-heat-grid', role: 'img', 'aria-label': t('feedbackHeat.title') },
          ...cells.map((cell, index) => h('span', cellProps(cell, index))),
        ),
        activeDays === 0 ? h('div', { className: 'fm-health-hint' }, t('feedbackHeat.empty')) : null,
        h('div', { className: 'fm-heat-legend' },
          h('span', { className: 'fm-heat-legend-item' }, h('span', { className: 'fm-heat-cell', 'data-level': 'adopted', 'aria-hidden': 'true' }), t('feedbackHeat.legendAdopted')),
          h('span', { className: 'fm-heat-legend-item' }, h('span', { className: 'fm-heat-cell', 'data-level': 'rejected', 'aria-hidden': 'true' }), t('feedbackHeat.legendRejected')),
        ),
      )
    }

    /** 记账小卡：注入字符、整理成本、召回/采用漏斗，纯只读统计。 */
    function LedgerStatsCard(props) {
      const t = props.t
      const ledger = props.ledger !== null && typeof props.ledger === 'object' ? props.ledger : null
      if (ledger === null) return null
      const inject = ledger.inject !== null && typeof ledger.inject === 'object' ? ledger.inject : {}
      const maintenance = ledger.maintenance !== null && typeof ledger.maintenance === 'object' ? ledger.maintenance : {}
      const recall = ledger.recall !== null && typeof ledger.recall === 'object' ? ledger.recall : {}
      const adoption = ledger.adoption !== null && typeof ledger.adoption === 'object' ? ledger.adoption : {}
      const pct = (value) => `${Math.round((Number(value) || 0) * 100)}%`
      const num = (value) => (Number.isFinite(Number(value)) ? String(Math.round(Number(value))) : '0')
      const d7 = recall.d7 !== null && typeof recall.d7 === 'object' ? recall.d7 : {}
      const d30 = recall.d30 !== null && typeof recall.d30 === 'object' ? recall.d30 : {}
      const fmtTime = (ms) => (Number.isFinite(ms) && ms > 0 ? formatTime(ms) : '—')
      return h('div', { className: 'fm-health-risks fm-ledger-card' },
        h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'layers', size: 12 }), t('ledgerStats.title'), fmHelpTip(t('ledgerStats.hint'))),
        h('div', { className: 'fm-ledger-grid' },
          h('div', { className: 'fm-ledger-cell' },
            h('span', { className: 'fm-ledger-label' }, t('ledgerStats.injectLabel')),
            h('span', { className: 'fm-ledger-value' }, t('ledgerStats.injectValue', { chars: num(inject.chars), budget: num(inject.budget) })),
            h('span', { className: 'fm-ledger-sub' }, inject.truncated === true ? t('ledgerStats.injectTruncated') : t('ledgerStats.injectOk', { used: num(inject.memoryUsed) })),
          ),
          h('div', { className: 'fm-ledger-cell' },
            h('span', { className: 'fm-ledger-label' }, t('ledgerStats.maintenanceLabel')),
            h('span', { className: 'fm-ledger-value' }, t('ledgerStats.maintenanceValue', { count: num(maintenance.snapshotCount), chars: num(maintenance.latestSnapshotChars) })),
            h('span', { className: 'fm-ledger-sub' }, t('ledgerStats.maintenanceSub', { dirty: num(maintenance.dirtyWrites), debt: num(maintenance.debtScore), time: fmtTime(maintenance.latestSnapshotAt) })),
          ),
          h('div', { className: 'fm-ledger-cell' },
            h('span', { className: 'fm-ledger-label' }, t('ledgerStats.recallLabel')),
            h('span', { className: 'fm-ledger-value' }, t('ledgerStats.recallValue', { total: num(recall.total), hit: num(recall.hit), rate: pct(recall.hitRate) })),
            h('span', { className: 'fm-ledger-sub' }, t('ledgerStats.recallSub', { d7: num(d7.total), d7hit: num(d7.hit), d7hitRate: pct(d7.hitRate), d30: num(d30.total), d30hit: num(d30.hit) })),
          ),
          h('div', { className: 'fm-ledger-cell' },
            h('span', { className: 'fm-ledger-label' }, t('ledgerStats.adoptionLabel')),
            h('span', { className: 'fm-ledger-value' }, t('ledgerStats.adoptionValue', { adopted: num(adoption.totalAdopted), rejected: num(adoption.totalRejected), rate: pct(adoption.adoptionRate) })),
            h('span', { className: 'fm-ledger-sub' }, t('ledgerStats.adoptionSub', { active: num(adoption.activeDays), days: num(adoption.days) })),
          ),
        ),
      )
    }

    /** 合并预览入口：只读预览分组；勾选重复/相近分组后可二次确认应用，带 runId 与 expectedRevision 校验、写前快照可回滚。 */
    function MergePreviewLauncher(props) {
      const t = props.t
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const expectedRevision = typeof props.revision === 'string' ? props.revision : ''
      const [open, setOpen] = useState(false)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [report, setReport] = useState(null)
      const [selected, setSelected] = useState([])
      const [confirmApply, setConfirmApply] = useState(false)
      const [applying, setApplying] = useState(false)
      const [applyError, setApplyError] = useState('')
      const [applyNote, setApplyNote] = useState('')
      const cardRef = useRef(null)
      const openerRef = useRef(null)
      const loadReport = async () => {
        setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/merge-preview${buildParams()}`, 15000)
          if (data !== null && typeof data === 'object' && data.ok === false) {
            throw new Error(data.message || t('mergePreview.error'))
          }
          setReport(data !== null && typeof data === 'object' ? data : null)
          setSelected([])
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setLoading(false)
        }
      }
      useEffect(() => {
        if (!open) return undefined
        const doc = typeof document !== 'undefined' ? document : null
        if (cardRef.current && typeof cardRef.current.focus === 'function') {
          try { cardRef.current.focus({ preventScroll: true }) } catch { /* 忽略 */ }
        }
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            if (applying) return
            setOpen(false)
            return
          }
          if (event?.key !== 'Tab') return
          const root = cardRef.current
          if (!root || typeof root.querySelectorAll !== 'function') return
          // 焦点陷阱：Tab / Shift+Tab 只在弹窗内可交互元素之间循环。
          const nodes = Array.from(root.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'))
            .filter((node) => node && typeof node.focus === 'function')
          if (nodes.length === 0) {
            event.preventDefault()
            if (typeof root.focus === 'function') root.focus()
            return
          }
          const first = nodes[0]
          const last = nodes[nodes.length - 1]
          const active = doc?.activeElement ?? null
          if (event.shiftKey) {
            if (active === first || !root.contains(active) || active === root) {
              event.preventDefault()
              last.focus()
            }
          } else if (active === last || !root.contains(active) || active === root) {
            event.preventDefault()
            first.focus()
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => {
          window.removeEventListener('keydown', onKeyDown)
          const opener = openerRef.current
          if (opener && typeof opener.focus === 'function' && (!doc || doc.contains(opener))) {
            try { opener.focus({ preventScroll: true }) } catch { /* 忽略 */ }
          }
          openerRef.current = null
        }
      }, [open, applying])
      const openModal = (event) => {
        openerRef.current = event?.currentTarget ?? openerRef.current
        setReport(null)
        setError('')
        setApplyError('')
        setApplyNote('')
        setConfirmApply(false)
        setSelected([])
        setOpen(true)
        loadReport()
      }
      const closeModal = () => {
        if (applying) return
        setOpen(false)
      }
      const groups = report !== null && Array.isArray(report.groups)
        ? report.groups.filter((group) => group !== null && typeof group === 'object')
        : []
      const kinds = ['duplicate', 'similar', 'conflict']
      const groupIdOf = (group, index) => (typeof group.id === 'string' && group.id !== '' ? group.id : String(index))
      const applicableIds = groups
        .map((group, index) => ({ group, id: groupIdOf(group, index) }))
        .filter(({ group }) => group.type !== 'conflict')
        .map(({ id }) => id)
      const selectedIds = selected.filter((id) => applicableIds.includes(id))
      const toggleGroup = (id) => {
        if (applying) return
        setConfirmApply(false)
        setApplyError('')
        setSelected((prev) => {
          const list = Array.isArray(prev) ? prev : []
          return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
        })
      }
      const applyMerge = async () => {
        if (applying) return
        const ids = selected.filter((id) => applicableIds.includes(id))
        if (ids.length === 0) return
        if (report === null || typeof report.runId !== 'string' || report.runId === '') {
          setApplyError(t('mergePreview.stale'))
          setConfirmApply(false)
          return
        }
        setApplying(true)
        setApplyError('')
        try {
          const data = await request(`${API}/merge-preview/apply${buildParams()}`, 20000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ runId: report.runId, groupIds: ids, expectedRevision }),
          })
          if (data === null || typeof data !== 'object' || data.ok === false) {
            throw new Error((data && data.message) || t('mergePreview.applyError'))
          }
          const kept = Array.isArray(data.keptTitles) ? data.keptTitles.filter((item) => typeof item === 'string') : []
          const removed = Array.isArray(data.removedTitles) ? data.removedTitles.filter((item) => typeof item === 'string') : []
          setConfirmApply(false)
          setSelected([])
          setApplyNote(t('mergePreview.applied', {
            kept: kept.length > 0 ? kept.join('、') : '—',
            removed: removed.length > 0 ? removed.join('、') : '—',
          }))
          if (typeof props.onApplied === 'function') props.onApplied(data)
          await loadReport()
        } catch (failure) {
          const code = typeof failure?.code === 'string' ? failure.code : ''
          setConfirmApply(false)
          if (code === 'STALE_PREVIEW' || code === 'REVISION_CONFLICT') {
            setApplyError(code === 'STALE_PREVIEW' ? t('mergePreview.stale') : t('mergePreview.revisionConflict'))
            setSelected([])
            if (typeof props.onRefresh === 'function') props.onRefresh()
            await loadReport()
          } else if (code === 'CONFLICT_REQUIRES_REVIEW') {
            setApplyError(t('mergePreview.conflictBlocked'))
          } else {
            setApplyError(errorTextFor(t, failure) || t('mergePreview.applyError'))
          }
        } finally {
          setApplying(false)
        }
      }
      const summary = report !== null && report.summary !== null && typeof report.summary === 'object' ? report.summary : {}
      const renderGroup = (group, index) => {
        const type = kinds.includes(group.type) ? group.type : 'similar'
        const gid = groupIdOf(group, index)
        const selectable = type !== 'conflict'
        const checked = selectable && selectedIds.includes(gid)
        const titles = (Array.isArray(group.titles) ? group.titles : []).filter((item) => typeof item === 'string' && item !== '')
        const entryIds = (Array.isArray(group.entryIds) ? group.entryIds : []).filter((item) => typeof item === 'string' && item !== '')
        const overlap = Math.round((Number(group.overlap) || 0) * 100)
        const keepTitle = group.suggestedKeep !== null && typeof group.suggestedKeep === 'object' && typeof group.suggestedKeep.title === 'string'
          ? group.suggestedKeep.title
          : ''
        const draft = typeof group.mergedDraft === 'string' ? group.mergedDraft : ''
        return h('div', { className: `fm-merge-group${checked ? ' is-selected' : ''}`, key: `merge-${gid}`, 'data-type': type, 'data-group': gid },
          h('div', { className: 'fm-merge-group-head' },
            selectable
              ? h('label', { className: 'fm-merge-check' },
                h('input', {
                  type: 'checkbox',
                  className: 'fm-merge-checkbox',
                  checked,
                  disabled: applying,
                  'aria-label': t('mergePreview.selectGroup', { titles: titles.join(' / ') || gid }),
                  onChange: () => toggleGroup(gid),
                }),
                h('span', null, t('mergePreview.select')),
              )
              : h('span', { className: 'fm-merge-conflict-note', title: t('mergePreview.conflictBlocked') }, t('mergePreview.conflictManual')),
            h('span', { className: `fm-badge fm-merge-type is-${type}` }, t(`mergePreview.type.${type}`)),
            h('span', { className: 'fm-merge-titles' }, titles.length > 0 ? titles.join(' ↔ ') : entryIds.join(' ↔ ')),
            h('span', { className: 'fm-merge-overlap' }, t('mergePreview.overlap', { value: overlap })),
          ),
          keepTitle !== ''
            ? h('div', { className: 'fm-health-hint' }, t('mergePreview.keep', { title: keepTitle }))
            : null,
          draft !== ''
            ? h('div', { className: 'fm-merge-draft-wrap' },
              h('div', { className: 'fm-health-subtitle' }, t('mergePreview.draft')),
              h('pre', { className: 'fm-pre fm-merge-draft' }, draft),
            )
            : null,
        )
      }
      const canApply = !loading && error === '' && report !== null && applicableIds.length > 0
      return h('div', { className: 'fm-health-risks fm-merge-card fm-merge-launcher' },
        h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'layers', size: 12 }), t('mergePreview.title'), fmHelpTip(t('mergePreview.hint'))),
        h('div', { className: 'fm-health-hint' }, t('mergePreview.hint')),
        h('div', { className: 'fm-tidy-report-actions' },
          h('button', {
            type: 'button',
            className: 'fm-btn ghost fm-merge-open',
            onClick: openModal,
          }, h(Icon, { name: 'layers', size: 12 }), t('mergePreview.open')),
        ),
        open
          ? h('div', {
            className: 'fm-import-modal fm-merge-modal',
            role: 'presentation',
            onMouseDown: (event) => { if (event?.target === event?.currentTarget) closeModal() },
          },
            h('div', {
              ref: cardRef,
              tabIndex: -1,
              className: 'fm-import-modal-card fm-merge-modal-card',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('mergePreview.title'),
            },
              h('div', { className: 'fm-card-head fm-merge-head' },
                h('div', null,
                  h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('mergePreview.title'), fmHelpTip(t('mergePreview.hint'))),
                ),
                h('button', { type: 'button', className: 'fm-btn ghost fm-merge-close', disabled: applying, onClick: closeModal }, t('mergePreview.close')),
              ),
              h('div', { className: 'fm-note fm-merge-readonly', role: 'note' }, h(Icon, { name: 'shield', size: 13 }), t('mergePreview.hint')),
              loading ? h('div', { className: 'fm-health-hint' }, t('mergePreview.loading')) : null,
              error !== '' ? h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error) : null,
              applyNote !== '' ? h('div', { className: 'fm-note fm-merge-applied', role: 'status' }, h(Icon, { name: 'check', size: 13 }), applyNote) : null,
              applyError !== '' ? h('div', { className: 'fm-note fm-set-warn fm-merge-apply-error', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), applyError) : null,
              !loading && error === '' && report !== null
                ? (groups.length === 0
                  ? h('div', { className: 'fm-health-hint' }, t('mergePreview.empty'))
                  : h('div', { className: 'fm-merge-body' },
                    h('div', { className: 'fm-health-hint' }, t('mergePreview.summary', {
                      total: Number(summary.total) || groups.length,
                      duplicate: Number(summary.duplicate) || 0,
                      similar: Number(summary.similar) || 0,
                      conflict: Number(summary.conflict) || 0,
                      entries: Number(report.entryCount) || 0,
                    })),
                    typeof report.runId === 'string' && report.runId !== ''
                      ? h('div', { className: 'fm-merge-runid' }, h('span', null, t('mergePreview.runId')), h('code', null, report.runId))
                      : null,
                    ...groups.map(renderGroup),
                  ))
                : null,
              canApply
                ? h('div', { className: 'fm-merge-apply-bar' },
                  confirmApply
                    ? [
                      h('div', { key: 'warn', className: 'fm-note fm-merge-confirm-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), t('mergePreview.confirmApply', { count: selectedIds.length })),
                      h('button', { key: 'cancel', type: 'button', className: 'fm-btn ghost fm-merge-apply-cancel', disabled: applying, onClick: () => { setConfirmApply(false); setApplyError('') } }, t('action.cancel')),
                      h('button', { key: 'confirm', type: 'button', className: 'fm-btn danger fm-merge-apply-confirm', disabled: applying || selectedIds.length === 0, onClick: applyMerge }, applying ? t('mergePreview.applying') : t('mergePreview.confirmApplyBtn', { count: selectedIds.length })),
                    ]
                    : [
                      h('div', { key: 'hint', className: 'fm-health-hint' }, t('mergePreview.applyHint', { count: applicableIds.length })),
                      h('button', {
                        key: 'apply',
                        type: 'button',
                        className: 'fm-btn fm-merge-apply',
                        disabled: selectedIds.length === 0 || applying,
                        onClick: () => { setApplyError(''); setConfirmApply(true) },
                      }, t('mergePreview.apply', { count: selectedIds.length })),
                    ],
                )
                : null,
            ),
          )
          : null,
      )
    }
