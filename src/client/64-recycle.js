// 回收站：历史页底部默认折叠，列出最近删除的记忆条目，可恢复或彻底删除。
// 恢复走服务端重新写入并校验 revision；彻底删除需在行内二次确认。

function MemoryRecyclePanel(props) {
  const t = props.t
  const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
  const revisionProp = typeof props.revision === 'string' ? props.revision : ''
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState(null)
  const [revision, setRevision] = useState('')
  const [serverWarning, setServerWarning] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busyId, setBusyId] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const seqRef = useRef(0)
  const itemsRef = useRef(null)
  itemsRef.current = items

  const load = useCallback(async () => {
    const mine = ++seqRef.current
    setLoading(true)
    setError('')
    try {
      const data = await request(`${API}/memory-recycle${buildParams()}`, 12000)
      if (mine !== seqRef.current) return
      const next = Array.isArray(data?.items) ? data.items : []
      setItems(next)
      setRevision(typeof data?.revision === 'string' ? data.revision : '')
      setServerWarning(data?.recovered === true
        ? t('recycle.recovered')
        : (data?.warning === true || typeof data?.warning === 'string' ? t('recycle.warning') : ''))
    } catch (failure) {
      if (mine === seqRef.current) {
        setError(errorTextFor(t, failure))
        setItems([])
      }
    } finally {
      if (mine === seqRef.current) setLoading(false)
    }
  }, [buildParams, t])

  useEffect(() => {
    if (!open) return
    load()
  }, [open, load, revisionProp])

  useEffect(() => () => { seqRef.current += 1 }, [])

  const toggleOpen = () => {
    if (!open) {
      setNote('')
      setError('')
      setConfirmId('')
      if (items === null) setLoading(true)
    }
    setOpen((value) => !value)
  }

  const act = async (action, item) => {
    if (busyId !== '') return
    setBusyId(item.id)
    setError('')
    setNote('')
    try {
      const data = await request(`${API}/memory-recycle${buildParams()}`, 15000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id: item.id, expectedRevision: revision }),
      })
      setConfirmId('')
      setNote(action === 'restore'
        ? t('recycle.restored', { title: item.title })
        : t('recycle.purged', { title: item.title }))
      if (action === 'restore' && typeof props.onRestored === 'function') props.onRestored()
      await load()
      if (typeof data?.revision === 'string') setRevision(data.revision)
    } catch (failure) {
      setConfirmId('')
      const code = failure?.code === 'TITLE_EXISTS' || failure?.code === 'REVISION_CONFLICT'
        ? t('recycle.conflict')
        : errorTextFor(t, failure)
      setError(code)
    } finally {
      setBusyId('')
    }
  }

  const list = Array.isArray(items) ? items : null
  const count = list?.length ?? 0
  const renderBody = () => {
    if (loading && list === null) {
      return h('div', { className: 'fm-graph-state fm-recycle-loading', role: 'status' }, h('span', { className: 'fm-graph-spinner', 'aria-hidden': 'true' }), t('recycle.loading'))
    }
    if (error !== '' && (list === null || list.length === 0)) {
      return h('div', { className: 'fm-graph-state fm-graph-error' },
        h('span', null, error),
        h('button', { type: 'button', className: 'fm-btn ghost', onClick: load }, h(Icon, { name: 'refresh', size: 12 }), t('action.retry')),
      )
    }
    if (list === null || list.length === 0) {
      return [
        serverWarning !== '' ? h('div', { className: 'fm-note fm-hist-warning', role: 'alert', key: 'recycle-warning' }, h(Icon, { name: 'alert', size: 13 }), serverWarning) : null,
        h('div', { className: 'fm-graph-state fm-recycle-empty', key: 'recycle-empty' },
          h(Icon, { name: 'trash', size: 18 }),
          h('div', null,
            h('div', { className: 'fm-recycle-empty-title' }, t('recycle.empty')),
            h('div', { className: 'fm-set-hint' }, t('recycle.emptyHint')),
          ),
        ),
      ]
    }
    return [
      serverWarning !== '' ? h('div', { className: 'fm-note fm-hist-warning', role: 'alert', key: 'recycle-warning' }, h(Icon, { name: 'alert', size: 13 }), serverWarning) : null,
      note !== ''
        ? h('div', { className: 'fm-note fm-hist-note', role: 'status', key: 'recycle-note' }, h(Icon, { name: 'check', size: 13 }), note)
        : null,
      error !== ''
        ? h('div', { className: 'fm-error fm-hist-note', role: 'alert', key: 'recycle-error' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, error))
        : null,
      ...list.map((item) => {
        const busy = busyId === item.id
        const confirming = confirmId === item.id
        return h('div', { className: 'fm-recycle-item', key: item.id },
          h('div', { className: 'fm-recycle-main' },
            h('div', { className: 'fm-recycle-title-row' },
              h('strong', { className: 'fm-recycle-title' }, item.title),
              h('span', { className: 'fm-badge' }, t('recycle.chars', { count: item.chars ?? 0 })),
              item.deletedAt > 0 ? h('span', { className: 'fm-recycle-time' }, formatHistoryTime(item.deletedAt, props.uiLocale)) : null,
            ),
            item.excerpt ? h('div', { className: 'fm-recycle-excerpt' }, item.excerpt) : null,
          ),
          h('div', { className: 'fm-recycle-actions' },
            confirming
              ? [
                h('button', {
                  key: 'cancel',
                  type: 'button',
                  className: 'fm-btn ghost',
                  disabled: busy,
                  onClick: () => setConfirmId(''),
                }, t('action.cancel')),
                h('button', {
                  key: 'confirm',
                  type: 'button',
                  className: 'fm-btn danger',
                  disabled: busy,
                  onClick: () => act('purge', item),
                }, busy ? t('recycle.purging') : t('recycle.purgeConfirm')),
              ]
              : [
                h('button', {
                  key: 'restore',
                  type: 'button',
                  className: 'fm-btn',
                  disabled: busyId !== '',
                  onClick: () => act('restore', item),
                }, busy && confirmId !== item.id ? t('recycle.restoring') : t('recycle.restore')),
                h('button', {
                  key: 'purge',
                  type: 'button',
                  className: 'fm-btn ghost danger',
                  disabled: busyId !== '',
                  onClick: () => { setConfirmId(item.id); setNote(''); setError('') },
                }, t('recycle.purge')),
              ],
          ),
        )
      }),
    ]
  }

  return h('div', { className: 'fm-card fm-anim fm-recycle-card', 'data-collapsed': open ? 'false' : 'true' },
    h('div', {
      className: 'fm-card-head fm-fold-head fm-recycle-head fm-recycle-toggle',
      role: 'button',
      tabIndex: 0,
      'aria-expanded': open ? 'true' : 'false',
      onClick: toggleOpen,
      onKeyDown: (event) => {
        if (event?.key === 'Enter' || event?.key === ' ') { event.preventDefault(); toggleOpen() }
      },
    },
      h('div', { className: 'fm-grow fm-recycle-head-main' },
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'trash', size: 14 }), t('recycle.title'), fmHelpTip(t('recycle.restoreHint'))),
        h('span', { className: 'fm-card-fold-summary' }, count > 0 ? t('recycle.summary', { count, limit: 50 }) : t('recycle.subtitle')),
      ),
      h('span', { className: 'fm-graph-chevron' + (open ? ' is-open' : ''), 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
    ),
    h(FoldBody, { className: 'fm-recycle-fold-body', open, innerClass: 'fm-recycle-fold-inner' },
      h('div', { className: 'fm-recycle-toolbar' },
        h('span', null),
        h('button', {
          type: 'button',
          className: 'fm-btn ghost fm-graph-reset',
          disabled: loading,
          onClick: load,
        }, h(Icon, { name: 'refresh', size: 12 }), t('action.refresh')),
      ),
      h('div', { className: 'fm-recycle-body' }, renderBody()),
    ),
  )
}
