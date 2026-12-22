    /** 用户习惯管理面板：scope=project 读写当前项目习惯，scope=global 读写跨项目习惯。 */
    function HabitsManager(props) {
      const t = props.t
      const limit = 1800
      const scope = props.scope === 'project' ? 'project' : 'global'
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const endpoint = scope === 'project' ? `${API}/habits${buildParams({ scope: 'project' })}` : `${API}/habits`
      const [open, setOpen] = useState(false)
      const [loading, setLoading] = useState(false)
      const [loaded, setLoaded] = useState(false)
      const [body, setBody] = useState('')
      const [savedBody, setSavedBody] = useState('')
      const [revision, setRevision] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [note, setNote] = useState('')
      const [confirmClear, setConfirmClear] = useState(false)

      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        setNote('')
        try {
          const data = await request(endpoint)
          const text = typeof data?.body === 'string' ? data.body : ''
          setBody(text)
          setSavedBody(text)
          setRevision(typeof data?.revision === 'string' ? data.revision : '')
          setLoaded(true)
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setLoading(false)
        }
      }, [endpoint, t])

      const openPanel = () => {
        if (open) {
          setOpen(false)
          return
        }
        setOpen(true)
        if (!loaded) load()
      }

      const bodyText = typeof body === 'string' ? body : ''
      const savedText = typeof savedBody === 'string' ? savedBody : ''
      const errorText = typeof error === 'string' ? error : ''
      const noteText = typeof note === 'string' ? note : ''

      const save = async (mode = 'upsert') => {
        if (busy) return
        if (mode !== 'delete' && bodyText.trim() === '') {
          setError(t('habits.emptyBody'))
          return
        }
        if (mode !== 'delete' && Array.from(bodyText).length > limit) {
          setError(t('habits.tooLong', { limit }))
          return
        }
        setBusy(true)
        setError('')
        setNote('')
        try {
          const payload = mode === 'delete'
            ? { mode: 'delete', expectedRevision: revision }
            : { mode: 'upsert', body: bodyText, expectedRevision: revision }
          const data = await request(endpoint, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          const text = typeof data?.body === 'string' ? data.body : ''
          setBody(text)
          setSavedBody(text)
          setRevision(typeof data?.revision === 'string' ? data.revision : '')
          setConfirmClear(false)
          setNote(mode === 'delete' ? t('habits.cleared') : t('habits.saved'))
          if (typeof props.onChanged === 'function') props.onChanged()
        } catch (failure) {
          setError(failure?.code === 'REVISION_CONFLICT' ? t('habits.conflict') : errorTextFor(t, failure))
        } finally {
          setBusy(false)
        }
      }

      const charCount = Array.from(bodyText).length
      const changed = bodyText !== savedText
      const overLimit = charCount > limit
      const discard = () => {
        if (busy || !changed) return
        setBody(savedText)
        setError('')
        setNote('')
        setConfirmClear(false)
      }
      const onEditorKeyDown = (event) => {
        if (event?.key === 'Escape' && confirmClear) {
          event.preventDefault()
          setConfirmClear(false)
          return
        }
        const key = String(event?.key ?? '').toLowerCase()
        if (!(event?.ctrlKey || event?.metaKey) || (key !== 'enter' && key !== 's')) return
        event.preventDefault()
        if (confirmClear || busy || loading || !changed || overLimit) return
        save('upsert')
      }
      const managerTitle = scope === 'project' ? t('habits.projectManager') : t('habits.manager')
      const managerHint = scope === 'project' ? t('habits.projectManagerHint') : t('habits.managerHint')
      const editorPlaceholder = scope === 'project' ? t('habits.projectPlaceholder') : t('habits.placeholder')

      return h('div', { className: `fm-habits-manager${open ? ' is-open' : ''}`, 'data-scope': scope },
        h('div', { className: 'fm-habits-manager-head' },
          h('div', { className: 'fm-habits-manager-info' },
            h('div', { className: 'fm-habits-manager-title' }, managerTitle),
            h('div', { className: 'fm-set-hint' }, managerHint),
          ),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            'aria-expanded': open ? 'true' : 'false',
            onClick: openPanel,
          }, h(Icon, { name: open ? 'down' : 'book', size: 13 }), h('span', { className: 'fm-btn-label' }, open ? t('habits.collapse') : t('habits.manage'))),
        ),
        open
          ? h('div', { className: 'fm-habits-editor' },
            loading && !loaded
              ? h('div', { className: 'fm-history-skeleton' },
                h('span', { className: 'fm-skeleton', style: { width: '46%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '92%', height: '62px', marginTop: '8px' } }),
              )
              : h('div', null,
                errorText !== ''
                  ? h('div', { className: 'fm-error', role: 'alert' },
                    h(Icon, { name: 'alert', size: 14 }),
                    h('span', { className: 'fm-error-text' }, errorText),
                    h('button', { type: 'button', className: 'fm-btn ghost', onClick: load, disabled: loading || busy }, t('action.reload')),
                  )
                  : null,
                noteText !== ''
                  ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), noteText)
                  : null,
                errorText !== '' && loaded && bodyText === savedText && savedText === ''
                  ? null
                  : h('div', null,
                    h('textarea', {
                      className: 'fm-input fm-textarea fm-habits-textarea',
                      rows: 8,
                      value: bodyText,
                      placeholder: editorPlaceholder,
                      'aria-label': t('habits.editorLabel'),
                      disabled: busy || loading,
                      onChange: (event) => { if (event?.target) setBody(String(event.target.value)) },
                      onKeyDown: onEditorKeyDown,
                    }),
                    h('div', { className: 'fm-habits-editor-foot' },
                      h('div', { className: 'fm-habits-meta' },
                        h('span', { className: overLimit ? 'fm-set-hint fm-set-warn' : 'fm-set-hint' }, t('habits.counter', { count: charCount, limit })),
                        changed ? h('span', { className: 'fm-habits-dirty' }, t('habits.unsaved')) : null,
                        h('span', { className: 'fm-habits-shortcut' }, t('habits.saveShortcut')),
                      ),
                      h('div', { className: 'fm-hero-actions' },
                        confirmClear
                          ? [
                            h('button', { key: 'cancel', type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => setConfirmClear(false) }, t('action.cancel')),
                            h('button', { key: 'confirm', type: 'button', className: 'fm-btn danger', disabled: busy || loading, onClick: () => save('delete') }, busy ? t('habits.saving') : t('habits.confirmClear')),
                          ]
                          : [
                            h('button', { key: 'discard', type: 'button', className: 'fm-btn ghost', disabled: busy || loading || !changed, onClick: discard }, t('habits.discard')),
                            h('button', { key: 'clear', type: 'button', className: 'fm-btn ghost', disabled: busy || loading || (savedText === '' && bodyText === ''), onClick: () => setConfirmClear(true) }, t('habits.clear')),
                            h('button', { key: 'save', type: 'button', className: 'fm-btn', title: t('habits.saveShortcut'), disabled: busy || loading || !changed || overLimit, onClick: () => save('upsert') }, busy ? t('habits.saving') : t('action.save')),
                          ],
                      ),
                    ),
                  ),
              ),
          )
          : null,
      )
    }

