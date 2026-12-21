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

      const loadList = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/history${buildParams()}`)
          const next = Array.isArray(data?.entries) ? data.entries : []
          setEntries(next)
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

      const closeDetail = useCallback(() => {
        detailSeq.current += 1
        setSelectedId('')
        setDetailError('')
        setConfirmId('')
        setDetailLoading(false)
      }, [])

      const openDetail = useCallback(async (id) => {
        const mine = ++detailSeq.current
        setSelectedId(id)
        setDetail(null)
        setDetailError('')
        setConfirmId('')
        setNote('')
        setDetailLoading(true)
        try {
          const data = await request(`${API}/history${buildParams({ id })}`)
          if (mine !== detailSeq.current) return
          setDetail(data ?? null)
        } catch (failure) {
          if (mine === detailSeq.current) setDetailError(errorTextFor(t, failure))
        } finally {
          if (mine === detailSeq.current) setDetailLoading(false)
        }
      }, [buildParams, t])

      const toggleDetail = useCallback((id) => {
        if (selectedRef.current === id) closeDetail()
        else openDetail(id)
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

      const restoreSnapshot = useCallback(async (id) => {
        if (busy || id === '') return
        setBusy(true)
        setDetailError('')
        setNote('')
        try {
          await request(`${API}/history-restore${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id, expectedRevision: revision }),
          })
          setConfirmId('')
          detailSeq.current += 1
          setSelectedId('')
          setDetail(null)
          setNote(t('history.restored'))
          setRefreshTick((value) => value + 1)
          onRestored()
        } catch (failure) {
          setDetailError(failure?.code === 'REVISION_CONFLICT' ? t('history.conflict') : errorTextFor(t, failure))
        } finally {
          setBusy(false)
        }
      }, [busy, buildParams, onRestored, revision, t])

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
          return h('div', { className: 'fm-history-skeleton' },
            h('span', { className: 'fm-skeleton', style: { width: '54%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '82%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '68%' } }),
          )
        }
        if (errorText !== '') {
          return h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'alert', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('history.errorTitle')),
            h('div', { className: 'fm-empty-hint' }, errorText),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => setRefreshTick((value) => value + 1) }, t('action.retry')),
          )
        }
        if (list === null || list.length === 0) {
          return h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'clock', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('history.empty')),
            h('div', { className: 'fm-empty-hint' }, t('history.emptyHint')),
          )
        }
        return h('div', { className: 'fm-hist-list' },
          ...list.map((entry) => {
            const isOpen = selected === entry.id
            return h('div', {
              key: entry.id,
              className: `fm-hist-row${isOpen ? ' on' : ''}`,
            },
            h('div', { className: 'fm-hist-row-main' },
              h('span', { className: 'fm-hist-reason' }, t(`history.reason.${['write', 'import', 'restore'].includes(entry.reason) ? entry.reason : 'write'}`)),
              h('span', { className: 'fm-hist-time' }, formatHistoryTime(entry.time, props.uiLocale)),
              entry.detail !== '' ? h('span', { className: 'fm-hist-row-detail' }, entry.detail) : null,
              h('span', { className: 'fm-hist-meta' }, t('history.meta', { entries: entry.entries, chars: entry.chars })),
            ),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${isOpen ? ' on' : ''}`,
              'aria-expanded': isOpen ? 'true' : 'false',
              onClick: () => toggleDetail(entry.id),
            }, h(Icon, { name: isOpen ? 'close' : 'clock', size: 12 }), h('span', { className: 'fm-btn-label' }, isOpen ? t('history.hideDiff') : t('history.viewDiff'))),
            )
          }),
        )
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
        return h('div', { className: 'fm-card fm-hist-detail' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.detailTitle')),
              h('p', { className: 'fm-card-sub' }, `${formatHistoryTime(snapshot.time, props.uiLocale)} · ${t(`history.reason.${['write', 'import', 'restore'].includes(snapshot.reason) ? snapshot.reason : 'write'}`)}${snapshot.detail ? ` · ${snapshot.detail}` : ''}`),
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
          (Array.isArray(diff.entries) && diff.entries.length > 0)
            ? h('div', { className: 'fm-hist-changes' },
              ...diff.entries.map((entry, index) => h('div', { className: 'fm-hist-change', key: `${entry.title}-${index}` },
                h('div', { className: 'fm-hist-change-head' },
                  h('span', { className: 'fm-hist-status', 'data-status': entry.status }, t(`history.status.${entry.status}`)),
                  h('span', { className: 'fm-hist-change-title' }, entry.title),
                ),
                h('pre', { className: 'fm-hist-diff' },
                  ...(Array.isArray(entry.lines) ? entry.lines : []).map((line, lineIndex) => h('div', {
                    key: lineIndex,
                    className: `fm-hist-line fm-hist-line-${line.type}`,
                  }, `${line.type === 'add' ? '+' : (line.type === 'del' ? '-' : ' ')} ${line.text}`)),
                ),
              )))
            : h('div', { className: 'fm-note' }, h(Icon, { name: 'check', size: 13 }), t('history.sameAsCurrent')),
        )
      }

      const hasEntries = list !== null && list.length > 0
      const retentionOptions = ['0', '3', '7', '30'].map((value) => [value, t(`history.retention.${value}`)])

      return h('div', {
        className: 'fm-main fm-anim',
        id: 'fm-panel-history',
        role: 'tabpanel',
        'aria-labelledby': 'fm-tab-history',
      },
        h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.title')),
              h('p', { className: 'fm-card-sub' }, t('history.hint')),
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
              h(SelectMenu, {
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
          renderList(),
        ),
        h('div', {
          className: 'fm-hist-detail-wrap',
          'data-open': selected !== '' ? 'true' : 'false',
          'aria-hidden': selected === '' ? 'true' : 'false',
        }, h('div', { className: 'fm-hist-detail-inner' }, renderDetail())),
      )
    }

