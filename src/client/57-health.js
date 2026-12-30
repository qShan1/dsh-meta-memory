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
            h(Icon, { name: 'send', size: 12 }),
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

