    const HISTORY_PAGE_SIZE = 6

    function formatHistoryTime(time, uiLocale) {
      const value = Number(time)
      if (!Number.isFinite(value) || value <= 0) return ''
      try {
        return new Date(value).toLocaleString(uiLocale === 'en' ? 'en-US' : 'zh-CN', {
          year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        })
      } catch {
        return ''
      }
    }

    function historyDate(time) {
      const date = new Date(Number(time))
      return Number.isFinite(date.getTime()) ? date : null
    }

    /** 本地日历日键（YYYY-MM-DD），用于热力图 / 月历筛选与高亮。 */
    function historyDayKey(time) {
      const date = historyDate(time)
      if (!date) return ''
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }

    function historyGroupKey(time, mode) {
      const date = historyDate(time)
      if (!date) return ''
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const d = String(date.getDate()).padStart(2, '0')
      if (mode === 'day') return `${y}-${m}-${d}`
      if (mode === 'month') return `${y}-${m}`
      const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
      const weekday = (monday.getDay() + 6) % 7
      monday.setDate(monday.getDate() - weekday)
      return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`
    }

    function historyGroupLabel(time, mode, locale) {
      const date = historyDate(time)
      if (!date) return ''
      const lang = locale === 'en' ? 'en-US' : 'zh-CN'
      try {
        if (mode === 'month') return date.toLocaleDateString(lang, { year: 'numeric', month: 'long' })
        if (mode === 'week') {
          const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
          start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
          const end = new Date(start)
          end.setDate(start.getDate() + 6)
          return `${start.toLocaleDateString(lang, { month: 'numeric', day: 'numeric' })} – ${end.toLocaleDateString(lang, { month: 'numeric', day: 'numeric' })}`
        }
        return date.toLocaleDateString(lang, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })
      } catch {
        return historyGroupKey(time, mode)
      }
    }

    /** 单项目「历史」标签页：列出快照、查看与当前记忆的差异，并可一键回滚。 */
    function HistoryPanel(props) {
      const t = props.t
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const revision = typeof props.revision === 'string' ? props.revision : ''
      const onRestored = typeof props.onRestored === 'function' ? props.onRestored : () => {}
      const onRetentionChange = typeof props.onRetentionChange === 'function' ? props.onRetentionChange : null
      const retentionProp = [0, 3, 7, 30].includes(props.retentionDays) ? props.retentionDays : 0
      const [entries, setEntries] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [selectedId, setSelectedId] = useState('')
      const [detail, setDetail] = useState(null)
      const [detailLoading, setDetailLoading] = useState(false)
      const [detailError, setDetailError] = useState('')
      const [confirmId, setConfirmId] = useState('')
      const [busy, setBusy] = useState(false)
      const [note, setNote] = useState('')
      const [refreshTick, setRefreshTick] = useState(0)
      const [retention, setRetention] = useState(String(retentionProp))
      const [retentionBusy, setRetentionBusy] = useState(false)
      const [clearConfirm, setClearConfirm] = useState(false)
      const [clearing, setClearing] = useState(false)
      const [query, setQuery] = useState('')
      const [onlyChanges, setOnlyChanges] = useState(true)
      const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE)
      const [timeline, setTimeline] = useState('flat')
      const [dayFilter, setDayFilter] = useState('')
      const [calendarOpen, setCalendarOpen] = useState(false)
      const [calMonth, setCalMonth] = useState('')
      const list = Array.isArray(entries) ? entries : null
      const selectedRef = useRef('')
      selectedRef.current = selectedId
      const detailSeq = useRef(0)
      useEffect(() => { setRetention(String(retentionProp)) }, [retentionProp])
      const loadingFlag = loading === true
      const errorText = typeof error === 'string' ? error : ''
      const selected = typeof selectedId === 'string' ? selectedId : ''
      const detailErrorText = typeof detailError === 'string' ? detailError : ''
      const detailBusy = detailLoading === true
      const noteText = typeof note === 'string' ? note : ''
      const confirmTarget = typeof confirmId === 'string' ? confirmId : ''
      const searchText = typeof query === 'string' ? query.trim().toLowerCase() : ''
      const pageLimit = Number.isFinite(Number(visibleCount)) && Number(visibleCount) >= HISTORY_PAGE_SIZE
        ? Math.floor(Number(visibleCount))
        : HISTORY_PAGE_SIZE
      useEffect(() => { setVisibleCount(HISTORY_PAGE_SIZE) }, [searchText])
      const reasonKeyOf = (value) => `history.reason.${['write', 'import', 'restore', 'maintenance'].includes(value) ? value : 'write'}`
      const activeDay = typeof dayFilter === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayFilter) ? dayFilter : ''
      const filteredList = list === null
        ? null
        : (() => {
          const byDay = activeDay === '' ? list : list.filter((entry) => historyDayKey(entry?.time) === activeDay)
          if (searchText === '') return byDay
          return byDay.filter((entry) => {
            const titleText = Array.isArray(entry.sectionTitles) ? entry.sectionTitles.join(' ') : ''
            const haystack = [
              t(reasonKeyOf(entry.reason)),
              entry.detail ?? '',
              formatHistoryTime(entry.time, props.uiLocale),
              titleText,
              entry.reason ?? '',
            ].join(' ').toLowerCase()
            return haystack.includes(searchText)
          })
        })()

      const loadList = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/history${buildParams()}`)
          const next = Array.isArray(data?.entries) ? data.entries : []
          setEntries(next)
          setVisibleCount(HISTORY_PAGE_SIZE)
          setClearConfirm(false)
          if (selectedRef.current !== '' && !next.some((entry) => entry.id === selectedRef.current)) {
            detailSeq.current += 1
            setSelectedId('')
            setDetail(null)
            setDetailError('')
            setConfirmId('')
            setDetailLoading(false)
          }
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setLoading(false)
        }
      }, [buildParams, t])
      useEffect(() => { loadList() }, [loadList, revision, refreshTick])

      useEffect(() => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey) return
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-hist-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [])

      const closeDetail = useCallback(() => {
        detailSeq.current += 1
        setSelectedId('')
        setDetailError('')
        setConfirmId('')
        setDetailLoading(false)
      }, [])

      const openDetail = useCallback(async (id) => {
        const safeId = typeof id === 'string' ? id : String(id ?? '')
        if (safeId === '') return
        const mine = ++detailSeq.current
        setSelectedId(safeId)
        setDetail(null)
        setDetailError('')
        setConfirmId('')
        setNote('')
        setDetailLoading(true)
        try {
          const data = await request(`${API}/history${buildParams({ id: safeId })}`)
          if (mine !== detailSeq.current) return
          setDetail(data ?? null)
        } catch (failure) {
          if (mine === detailSeq.current) setDetailError(errorTextFor(t, failure))
        } finally {
          if (mine === detailSeq.current) setDetailLoading(false)
        }
      }, [buildParams, t])

      const toggleDetail = useCallback((id) => {
        const safeId = typeof id === 'string' ? id : String(id ?? '')
        if (safeId === '') return
        if (selectedRef.current === safeId) closeDetail()
        else openDetail(safeId)
      }, [closeDetail, openDetail])

      const changeRetention = useCallback(async (next) => {
        if (retentionBusy || next === retention) return
        if (onRetentionChange === null) return
        const previous = retention
        setRetention(next)
        setRetentionBusy(true)
        setNote('')
        try {
          const ok = await onRetentionChange(Number(next))
          if (ok === false) {
            setRetention(previous)
            return
          }
          setNote(t('history.retentionSaved'))
          setRefreshTick((value) => value + 1)
        } catch {
          setRetention(previous)
        } finally {
          setRetentionBusy(false)
        }
      }, [onRetentionChange, retention, retentionBusy, t])

      const clearAllHistory = useCallback(async () => {
        if (clearing || busy) return
        setClearing(true)
        setNote('')
        setDetailError('')
        try {
          const data = await request(`${API}/history-clear${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          })
          const removed = Number.isFinite(Number(data?.removed)) ? Number(data.removed) : (list?.length ?? 0)
          detailSeq.current += 1
          setEntries([])
          setSelectedId('')
          setDetail(null)
          setConfirmId('')
          setDetailError('')
          setClearConfirm(false)
          setNote(t('history.cleared', { count: removed }))
        } catch (failure) {
          setDetailError(errorTextFor(t, failure))
        } finally {
          setClearing(false)
        }
      }, [busy, buildParams, clearing, list, t])

      const restoreSnapshot = useCallback(async (id, title) => {
        if (busy || id === '') return
        setBusy(true)
        setDetailError('')
        setNote('')
        try {
          await request(`${API}/history-restore${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id, title, expectedRevision: detail?.currentRevision ?? revision }),
          })
          setConfirmId('')
          detailSeq.current += 1
          setSelectedId('')
          setDetail(null)
          setNote(t(title ? 'history.oneDone' : 'history.restored'))
          setRefreshTick((value) => value + 1)
          onRestored()
        } catch (failure) {
          setDetailError(failure?.code === 'REVISION_CONFLICT' ? t('history.conflict') : errorTextFor(t, failure))
        } finally {
          setBusy(false)
        }
      }, [busy, buildParams, onRestored, revision, detail, t])

      const renderSummary = (diff) => {
        const summary = diff?.summary ?? {}
        return h('div', { className: 'fm-hist-summary' },
          summary.added > 0 ? h('span', { className: 'fm-hist-summary-chip is-added' }, `+${summary.added} ${t('history.status.added')}`) : null,
          summary.changed > 0 ? h('span', { className: 'fm-hist-summary-chip is-changed' }, `~${summary.changed} ${t('history.status.changed')}`) : null,
          summary.removed > 0 ? h('span', { className: 'fm-hist-summary-chip is-removed' }, `-${summary.removed} ${t('history.status.removed')}`) : null,
          summary.unchanged > 0 ? h('span', { className: 'fm-hist-summary-chip' }, `${summary.unchanged} ${t('history.status.unchanged')}`) : null,
        )
      }

      const renderList = () => {
        if (loadingFlag && list === null) {
          return [h('div', { key: 'hist-loading', className: 'fm-history-skeleton' },
            h('span', { className: 'fm-skeleton', style: { width: '54%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '82%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '68%' } }),
          )]
        }
        if (errorText !== '') {
          return [h('div', { key: 'hist-error', className: 'fm-empty' },
            ...panelEmptyVisual('alert', 'error'),
            h('div', { className: 'fm-empty-title' }, t('history.errorTitle')),
            h('div', { className: 'fm-empty-hint' }, errorText),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => setRefreshTick((value) => value + 1) }, t('action.retry')),
          )]
        }
        if (list === null || list.length === 0) {
          return [h('div', { key: 'hist-empty', className: 'fm-empty' },
            ...panelEmptyVisual('clock', 'empty'),
            h('div', { className: 'fm-empty-title' }, t('history.empty')),
            h('div', { className: 'fm-empty-hint' }, t('history.emptyHint')),
          )]
        }
        if (activeDay !== '' && (filteredList === null || filteredList.length === 0)) {
          return [h('div', { key: 'hist-day-empty', className: 'fm-empty fm-hist-day-empty' },
            ...panelEmptyVisual('clock', 'empty'),
            h('div', { className: 'fm-empty-title' }, t('history.dayEmpty')),
            h('div', { className: 'fm-empty-hint' }, t('history.dayEmptyHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-hist-day-clear',
              onClick: () => setDayFilter(''),
            }, t('history.dayClear')),
          )]
        }
        if (filteredList === null || filteredList.length === 0) {
          return [h('div', { key: 'hist-nomatch', className: 'fm-empty' },
            ...panelEmptyVisual('search', 'missing'),
            h('div', { className: 'fm-empty-title' }, t('history.noMatch')),
            h('div', { className: 'fm-empty-hint' }, t('history.noMatchHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => setQuery(''),
            }, t('history.clearSearch')),
          )]
        }
        const visibleList = filteredList.slice(0, pageLimit)
        const remainingCount = Math.max(0, filteredList.length - visibleList.length)
        let lastGroup = ''
        return [
          h('div', { className: 'fm-hist-list', key: 'hist-list' },
            ...(timeline === 'flat'
              ? visibleList.map((entry, index) => ({ entry, index, head: null }))
              : visibleList.reduce((rows, entry, index) => {
                const key = historyGroupKey(entry.time, timeline)
                const head = key !== '' && key !== lastGroup ? historyGroupLabel(entry.time, timeline, props.uiLocale) : null
                if (head !== null) lastGroup = key
                rows.push({ entry, index, head })
                return rows
              }, [])).flatMap(({ entry, index, head }) => {
                const entryId = typeof entry.id === 'string' ? entry.id : String(entry.id ?? '')
                const isOpen = entryId !== '' && selected === entryId
                const titleHits = searchText !== '' && Array.isArray(entry.sectionTitles)
                  ? entry.sectionTitles.filter((title) => String(title).toLowerCase().includes(searchText)).slice(0, 3)
                  : []
                const row = h('div', {
                  key: entryId || `hist-${index}`,
                  className: `fm-hist-entry${isOpen ? ' on' : ''}`,
                },
                h('div', { className: `fm-hist-row${isOpen ? ' on' : ''}` },
                h('div', { className: 'fm-hist-row-main' },
                  h('span', { className: 'fm-hist-reason' }, t(reasonKeyOf(entry.reason))),
                  h('span', { className: 'fm-hist-time' }, formatHistoryTime(entry.time, props.uiLocale)),
                  entry.detail !== '' ? h('span', { className: 'fm-hist-row-detail' }, highlightText(entry.detail, query)) : null,
                  ...titleHits.map((title) => h('span', { key: title, className: 'fm-hist-title-hit' }, highlightText(title, query))),
                  h('span', { className: 'fm-hist-meta' }, t('history.meta', { entries: entry.entries, chars: entry.chars })),
                ),
                h('button', {
                  type: 'button',
                  className: `fm-btn ghost${isOpen ? ' on' : ''}`,
                  'aria-expanded': isOpen ? 'true' : 'false',
                  disabled: entryId === '',
                  onClick: () => toggleDetail(entryId),
                }, h(Icon, { name: isOpen ? 'close' : 'clock', size: 12 }), h('span', { className: 'fm-btn-label' }, isOpen ? t('history.hideDiff') : t('history.viewDiff'))),
              ),
              isOpen
                ? h('div', {
                  className: 'fm-hist-detail-wrap',
                  'data-open': 'true',
                  'aria-hidden': 'false',
                }, h('div', { className: 'fm-hist-detail-inner' }, renderDetail()))
                : null,
              )
                return [
                  head !== null ? h('div', { className: 'fm-hist-group', key: `hist-group-${index}` }, head) : null,
                  row,
                ]
              }),
          ),
          filteredList.length > HISTORY_PAGE_SIZE
            ? h('div', { className: 'fm-hist-pager', key: 'hist-pager' },
              remainingCount > 0
                ? h('button', {
                  type: 'button',
                  className: 'fm-btn ghost fm-hist-more',
                  onClick: () => setVisibleCount((value) => Math.max(HISTORY_PAGE_SIZE, pageLimit) + HISTORY_PAGE_SIZE),
                }, h(Icon, { name: 'down', size: 12 }), h('span', null, t('history.loadMore', { count: remainingCount })))
                : h('span', { className: 'fm-hist-pager-note' }, t('history.allShown', { count: filteredList.length })),
              pageLimit > HISTORY_PAGE_SIZE
                ? h('button', {
                  type: 'button',
                  className: 'fm-btn ghost fm-hist-less',
                  onClick: () => {
                    setVisibleCount(HISTORY_PAGE_SIZE)
                    if (selected !== '') closeDetail()
                  },
                }, h(Icon, { name: 'up', size: 12 }), h('span', null, t('history.showLess')))
                : null,
            )
            : null,
        ]
      }

      const renderDetail = () => {
        if (detailBusy) {
          return h('div', { className: 'fm-card fm-hist-detail' },
            h('span', { className: 'fm-skeleton', style: { width: '42%', marginBottom: '10px' } }),
            h('span', { className: 'fm-skeleton', style: { width: '88%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '74%', marginTop: '8px' } }),
          )
        }
        if (detailErrorText !== '') {
          return h('div', { className: 'fm-card fm-hist-detail' },
            h('div', { className: 'fm-error', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, detailErrorText)),
          )
        }
        if (detail === null || detail === undefined) return null
        const diff = detail.diff ?? { summary: {}, entries: [] }
        const snapshot = detail.snapshot ?? {}
        const confirming = confirmTarget === selected && selected !== ''
        const changeEntries = Array.isArray(diff.entries) ? diff.entries : []
        const hiddenSameLines = changeEntries.reduce((total, entry) => {
          const lines = Array.isArray(entry.lines) ? entry.lines : []
          return total + lines.filter((line) => line.type === 'same').length
        }, 0)
        return h('div', { className: 'fm-card fm-hist-detail' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.detailTitle')),
              h('p', { className: 'fm-card-sub' }, `${formatHistoryTime(snapshot.time, props.uiLocale)} · ${t(`history.reason.${['write', 'import', 'restore', 'maintenance'].includes(snapshot.reason) ? snapshot.reason : 'write'}`)}${snapshot.detail ? ` · ${snapshot.detail}` : ''}`),
            ),
            h('div', { className: 'fm-hero-actions' },
              confirming
                ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => setConfirmId('') }, t('action.cancel'))
                : h('button', { type: 'button', className: 'fm-btn', onClick: () => setConfirmId(selected) }, h(Icon, { name: 'refresh', size: 12 }), h('span', { className: 'fm-btn-label' }, t('history.restore'))),
              confirming
                ? h('button', { type: 'button', className: 'fm-btn danger', disabled: busy === true, onClick: () => restoreSnapshot(selected) }, busy === true ? t('history.restoring') : t('history.confirmRestore'))
                : null,
            ),
          ),
          confirming
            ? h('div', { className: 'fm-note fm-hist-warning' }, h(Icon, { name: 'alert', size: 13 }), t('history.restoreWarning'))
            : null,
          renderSummary(diff),
          hiddenSameLines > 0
            ? h('div', { className: 'fm-hist-fold-bar' },
              h('span', { className: 'fm-hist-fold-note' },
                h(Icon, { name: onlyChanges ? 'list' : 'text', size: 12 }),
                onlyChanges ? t('history.foldedLines', { count: hiddenSameLines }) : t('history.allLinesShown'),
              ),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-hist-fold-toggle',
                'aria-pressed': onlyChanges ? 'true' : 'false',
                onClick: () => setOnlyChanges((value) => !value),
              }, h(Icon, { name: onlyChanges ? 'file' : 'list', size: 12 }), onlyChanges ? t('history.showAllLines') : t('history.onlyChanges')),
            )
            : null,
          changeEntries.length > 0
            ? h('div', { className: 'fm-hist-changes' },
              ...changeEntries.map((entry, index) => {
                const confirmKey = JSON.stringify([selected, entry.title])
                const confirmOne = confirmTarget === confirmKey
                const rawLines = Array.isArray(entry.lines) ? entry.lines : []
                const visibleLines = onlyChanges ? rawLines.filter((line) => line.type !== 'same') : rawLines
                return h('div', { className: 'fm-hist-change', key: `${entry.title}-${index}` },
                  h('div', { className: 'fm-hist-change-head' },
                    h('span', { className: 'fm-hist-status', 'data-status': entry.status }, t(`history.status.${entry.status}`)),
                    h('span', { className: 'fm-hist-change-title' }, entry.title),
                    entry.status !== 'added' && detail.currentRevision
                      ? h('button', {
                        type: 'button', className: confirmOne ? 'fm-btn danger' : 'fm-btn ghost', disabled: busy,
                        onClick: () => confirmOne ? restoreSnapshot(selected, entry.title) : setConfirmId(confirmKey),
                      }, t(confirmOne ? 'history.oneConfirm' : 'history.oneRestore'))
                      : null,
                    confirmOne ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => setConfirmId('') }, t('action.cancel')) : null,
                  ),
                  h('pre', { className: 'fm-hist-diff' },
                    ...visibleLines.map((line, lineIndex) => h('div', {
                      key: lineIndex,
                      className: `fm-hist-line fm-hist-line-${line.type}`,
                    }, `${line.type === 'add' ? '+' : (line.type === 'del' ? '-' : ' ')} ${line.text}`)),
                  ),
                )
              }))
            : h('div', { className: 'fm-note' }, h(Icon, { name: 'check', size: 13 }), t('history.sameAsCurrent')),
        )
      }

      const hasEntries = list !== null && list.length > 0
      const retentionOptions = ['0', '3', '7', '30'].map((value) => [value, t(`history.retention.${value}`)])
      const searchBar = hasEntries
        ? h('div', { className: 'fm-hist-search-row' },
          h('div', { className: 'fm-filter fm-hist-filter' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              id: 'fm-hist-search',
              type: 'text',
              className: 'fm-input',
              value: query,
              placeholder: t('history.searchPlaceholder'),
              'aria-label': t('history.searchPlaceholder'),
              onChange: (event) => setQuery(String(event?.target?.value ?? '')),
              onKeyDown: (event) => {
                if (event?.key !== 'Escape') return
                if (query !== '') {
                  event.preventDefault()
                  setQuery('')
                } else if (typeof event?.currentTarget?.blur === 'function') {
                  event.currentTarget.blur()
                }
              },
            }),
            searchText !== ''
              ? h('button', {
                type: 'button',
                className: 'fm-filter-clear',
                title: t('history.clearSearch'),
                'aria-label': t('history.clearSearch'),
                onClick: () => setQuery(''),
              }, h(Icon, { name: 'close', size: 12 }))
              : null,
          ),
          searchText !== ''
            ? h('span', { className: 'fm-badge' }, t('history.searchCount', { shown: filteredList?.length ?? 0, total: list.length }))
            : null,
        )
        : null
      const densityBar = hasEntries
        ? (() => {
          const now = new Date()
          const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
          const source = Array.isArray(list) ? list : []
          const localeLang = props.uiLocale === 'en' ? 'en-US' : 'zh-CN'
          const dayLabelOf = (date) => {
            try {
              return new Intl.DateTimeFormat(localeLang, { month: 'numeric', day: 'numeric' }).format(date)
            } catch {
              return `${date.getMonth() + 1}/${date.getDate()}`
            }
          }
          const days = []
          for (let i = 34; i >= 0; i -= 1) {
            const from = start - i * 86400000
            const to = from + 86400000
            const date = new Date(from)
            const dayEntries = source.filter((entry) => Number(entry?.time) >= from && Number(entry?.time) < to)
            const titles = []
            for (const entry of dayEntries) {
              for (const title of Array.isArray(entry?.sectionTitles) ? entry.sectionTitles : []) {
                const text = String(title ?? '').trim()
                if (text !== '' && !titles.includes(text)) titles.push(text)
                if (titles.length >= 3) break
              }
              if (titles.length >= 3) break
            }
            days.push({
              key: `${date.getMonth() + 1}/${date.getDate()}`,
              dayKey: historyDayKey(from),
              label: dayLabelOf(date),
              count: dayEntries.length,
              titles,
            })
          }
          const max = Math.max(1, ...days.map((day) => day.count))
          const toggleDay = (key) => setDayFilter((current) => (current === key ? '' : key))
          return h('div', { className: 'fm-hist-density is-heatmap', role: 'group', 'aria-label': t('history.densityLabel') },
            ...days.map((day) => h('button', {
              key: day.key,
              type: 'button',
              className: `fm-hist-density-cell${day.count > 0 ? ' has-data' : ''}${activeDay === day.dayKey ? ' is-selected' : ''}`,
              'data-count': day.count,
              'data-day': day.dayKey,
              'aria-pressed': activeDay === day.dayKey ? 'true' : 'false',
              'aria-label': `${day.label} · ${day.count}`,
              title: t('history.heatJump', { date: day.label }),
              style: { '--fm-heat': day.count > 0 ? String(0.28 + 0.72 * day.count / max) : '0' },
              onClick: () => toggleDay(day.dayKey),
            },
            h('span', { className: 'fm-heat-tip', role: 'tooltip' },
              h('strong', null, t('history.heatDay', { date: day.label, count: day.count })),
              day.titles.length > 0
                ? day.titles.map((title) => h('span', { key: title, className: 'fm-heat-tip-title' }, title))
                : h('span', { className: 'fm-heat-tip-empty' }, t('history.heatEmpty')),
            )),
          ),
          )
        })()
        : null
      const calendarBar = hasEntries && calendarOpen
        ? (() => {
          const source = Array.isArray(list) ? list : []
          const now = new Date()
          const match = /^(\d{4})-(\d{2})$/.exec(typeof calMonth === 'string' ? calMonth : '')
          const year = match ? Number(match[1]) : now.getFullYear()
          const month = match ? Number(match[2]) - 1 : now.getMonth()
          const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`
          const todayKey = historyDayKey(Date.now())
          const counts = {}
          for (const entry of source) {
            const key = historyDayKey(entry?.time)
            if (key !== '') counts[key] = (counts[key] ?? 0) + 1
          }
          const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7
          const daysInMonth = new Date(year, month + 1, 0).getDate()
          const weekdays = props.uiLocale === 'en'
            ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
            : ['一', '二', '三', '四', '五', '六', '日']
          const shiftMonth = (delta) => {
            const next = new Date(year, month + delta, 1)
            setCalMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`)
          }
          const monthLabel = (() => {
            try {
              return new Date(year, month, 1).toLocaleDateString(props.uiLocale === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'long' })
            } catch {
              return monthKey
            }
          })()
          const cells = []
          for (let i = 0; i < firstWeekday; i += 1) cells.push(h('span', { key: `blank-${i}`, className: 'fm-cal-cell is-blank', 'aria-hidden': 'true' }))
          for (let d = 1; d <= daysInMonth; d += 1) {
            const key = `${monthKey}-${String(d).padStart(2, '0')}`
            const count = counts[key] ?? 0
            cells.push(h('button', {
              key,
              type: 'button',
              className: `fm-cal-cell${count > 0 ? ' has-data' : ''}${activeDay === key ? ' is-selected' : ''}${todayKey === key ? ' is-today' : ''}`,
              'data-day': key,
              'data-count': count,
              'aria-pressed': activeDay === key ? 'true' : 'false',
              'aria-label': t('history.calDay', { day: d, count }),
              onClick: () => setDayFilter((current) => (current === key ? '' : key)),
            },
            h('span', { className: 'fm-cal-num' }, String(d)),
            count > 0 ? h('span', { className: 'fm-cal-dot', 'aria-hidden': 'true' }, String(count)) : null,
            ))
          }
          return h('div', { className: 'fm-hist-calendar', role: 'group', 'aria-label': t('history.calendar') },
            h('div', { className: 'fm-cal-head' },
              h('button', {
                type: 'button', className: 'fm-btn ghost fm-cal-prev', 'aria-label': t('history.calPrev'), title: t('history.calPrev'),
                onClick: () => shiftMonth(-1),
              }, h(Icon, { name: 'back', size: 12 })),
              h('span', { className: 'fm-cal-month' }, monthLabel),
              h('button', {
                type: 'button', className: 'fm-btn ghost fm-cal-next', 'aria-label': t('history.calNext'), title: t('history.calNext'),
                onClick: () => shiftMonth(1),
              }, h(Icon, { name: 'back', size: 12, style: { transform: 'rotate(180deg)' } })),
              h('button', {
                type: 'button', className: 'fm-btn ghost fm-cal-today', disabled: activeDay === todayKey && monthKey === todayKey.slice(0, 7),
                onClick: () => { setCalMonth(todayKey.slice(0, 7)); setDayFilter(todayKey) },
              }, t('history.calToday')),
              h('button', {
                type: 'button', className: 'fm-btn ghost fm-cal-close', 'aria-label': t('detail.close'),
                onClick: () => setCalendarOpen(false),
              }, h(Icon, { name: 'close', size: 12 })),
            ),
            h('div', { className: 'fm-cal-weekdays', 'aria-hidden': 'true' }, ...weekdays.map((name) => h('span', { key: name, className: 'fm-cal-weekday' }, name))),
            h('div', { className: 'fm-cal-grid' }, ...cells),
          )
        })()
        : null
      const dayFilterBar = activeDay !== ''
        ? h('div', { className: 'fm-note fm-hist-day-filter', role: 'status' },
          h(Icon, { name: 'clock', size: 13 }),
          h('span', { className: 'fm-hist-day-filter-text' }, t('history.dayFilter', { date: activeDay })),
          h('button', {
            type: 'button', className: 'fm-btn ghost fm-hist-day-clear-2',
            onClick: () => setDayFilter(''),
          }, t('history.dayClear')),
        )
        : null
      const viewBar = hasEntries
        ? h('div', { className: 'fm-hist-view-row', role: 'group', 'aria-label': t('history.viewLabel') },
          ...['flat', 'day', 'week', 'month'].map((mode) => h('button', {
            key: mode,
            type: 'button',
            className: `fm-chip${timeline === mode ? ' on' : ''}`,
            'aria-pressed': timeline === mode ? 'true' : 'false',
            onClick: () => { setTimeline(mode); setVisibleCount(HISTORY_PAGE_SIZE) },
          }, t(`history.view.${mode}`))),
          h('button', {
            type: 'button',
            className: `fm-chip fm-hist-cal-toggle${calendarOpen ? ' on' : ''}`,
            'aria-pressed': calendarOpen ? 'true' : 'false',
            onClick: () => setCalendarOpen((value) => !value),
          }, h(Icon, { name: 'calendar', size: 12 }), t('history.calendar')),
        )
        : null

      return h('div', {
        className: 'fm-main fm-anim',
        id: 'fm-panel-history',
        role: 'tabpanel',
        'aria-labelledby': 'fm-tab-history',
      },
        h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.title'), fmHelpTip(t('history.hint'))),
            ),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${loadingFlag ? ' fm-spinning' : ''}`,
              disabled: loadingFlag,
              onClick: () => setRefreshTick((value) => value + 1),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 13 })), h('span', { className: 'fm-btn-label' }, t('action.refresh'))),
          ),
          h('div', { className: 'fm-hist-toolbar' },
            h('div', { className: 'fm-hist-retention' },
              h('span', { className: 'fm-hist-retention-label' }, t('history.retention')),
              h(SelectMenu, { t,
                id: 'history-retention',
                label: t('history.retention'),
                value: retention,
                options: retentionOptions,
                onChange: changeRetention,
              }),
            ),
            hasEntries
              ? h('div', { className: 'fm-hist-actions' },
                clearConfirm
                  ? [
                    h('button', {
                      key: 'cancel-clear',
                      type: 'button',
                      className: 'fm-btn ghost',
                      disabled: clearing,
                      onClick: () => setClearConfirm(false),
                    }, t('action.cancel')),
                    h('button', {
                      key: 'confirm-clear',
                      type: 'button',
                      className: 'fm-btn danger',
                      disabled: clearing,
                      onClick: clearAllHistory,
                    }, clearing ? t('history.clearing') : t('history.clearConfirm')),
                  ]
                  : h('button', {
                    type: 'button',
                    className: 'fm-btn ghost danger',
                    disabled: clearing,
                    onClick: () => { setClearConfirm(true); setNote('') },
                  }, h(Icon, { name: 'close', size: 12 }), h('span', { className: 'fm-btn-label' }, t('history.clear'))),
                )
              : null,
          ),
          clearConfirm && hasEntries
            ? h('div', { className: 'fm-note fm-hist-warning', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), t('history.clearWarning', { count: list.length }))
            : null,
          noteText !== ''
            ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), noteText)
            : null,
          selected === '' && detailErrorText !== ''
            ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, detailErrorText))
            : null,
          searchBar,
          densityBar,
          dayFilterBar,
          viewBar,
          calendarBar,
          ...renderList(),
        ),
        h(MemoryRecyclePanel, { t, buildParams, revision, onRestored, uiLocale: props.uiLocale }),
      )
    }

