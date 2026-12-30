// 旧记忆导入向导：粘贴/选择旧文本 → 扫描候选 → 勾选预览 → 确认导入；写入保留历史可回滚。

function MemoryImportWizard(props) {
  const t = props.t
  const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
  const fileRef = useRef(null)
  const seqRef = useRef(0)
  const [text, setText] = useState('')
  const [candidates, setCandidates] = useState(null)
  const [picked, setPicked] = useState({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => () => { seqRef.current += 1 }, [])

  const reset = () => {
    seqRef.current += 1
    setText('')
    setCandidates(null)
    setPicked({})
    setBusy('')
    setError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const loadFile = async (event) => {
    const file = event?.target?.files?.[0]
    if (!file) return
    setError('')
    setNote('')
    try {
      const content = typeof file.text === 'function' ? await file.text() : await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(file)
      })
      setText(content)
      setCandidates(null)
      setPicked({})
      setNote(t('import.loaded', { name: file.name }))
    } catch {
      setError(t('import.readFailed'))
    }
  }

  const scan = async () => {
    if (busy !== '') return
    setError('')
    setNote('')
    if (text.trim() === '') { setError(t('import.empty')); return }
    const mine = ++seqRef.current
    setBusy('scan')
    try {
      const data = await request(`${API}/memory-import${buildParams()}`, 20000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'scan', text }),
      })
      if (mine !== seqRef.current) return
      const list = Array.isArray(data?.candidates) ? data.candidates : []
      setCandidates(list)
      const nextPicked = {}
      for (const item of list) nextPicked[item.index] = item.exists !== true
      setPicked(nextPicked)
      if (list.length === 0) setError(t('import.none'))
    } catch (failure) {
      if (mine === seqRef.current) setError(errorTextFor(t, failure))
    } finally {
      if (mine === seqRef.current) setBusy('')
    }
  }

  const pickedList = candidates === null ? [] : candidates.filter((item) => picked[item.index] === true)
  const allPicked = candidates !== null && candidates.length > 0 && pickedList.length === candidates.length
  const setAll = (value) => {
    if (candidates === null) return
    const next = {}
    for (const item of candidates) next[item.index] = value
    setPicked(next)
  }

  const runImport = async () => {
    if (busy !== '') return
    if (pickedList.length === 0) { setError(t('import.needPick')); return }
    setError('')
    setNote('')
    const mine = ++seqRef.current
    setBusy('import')
    try {
      const data = await request(`${API}/memory-import${buildParams()}`, 30000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          sections: pickedList.map((item) => ({ title: item.title, body: item.body })),
        }),
      })
      if (mine !== seqRef.current) return
      const count = Number.isFinite(Number(data?.imported)) ? Number(data.imported) : pickedList.length
      setText('')
      setCandidates(null)
      setPicked({})
      setBusy('')
      setNote(t('import.done', { count }))
      if (typeof props.onImported === 'function') props.onImported()
    } catch (failure) {
      if (mine === seqRef.current) setError(errorTextFor(t, failure))
    } finally {
      if (mine === seqRef.current) setBusy((current) => (current === 'import' ? '' : current))
    }
  }

  const renderCandidates = () => h('div', { className: 'fm-import-panel' },
    h('div', { className: 'fm-import-panel-head' },
      h('strong', { className: 'fm-import-summary' }, t('import.preview', { count: candidates.length, selected: pickedList.length })),
      h('div', { className: 'fm-import-bulk' },
        h('button', { type: 'button', className: 'fm-btn ghost fm-preset-tool', disabled: busy !== '' || allPicked, onClick: () => setAll(true) }, t('import.selectAll')),
        h('button', { type: 'button', className: 'fm-btn ghost fm-preset-tool', disabled: busy !== '' || pickedList.length === 0, onClick: () => setAll(false) }, t('import.selectNone')),
      ),
    ),
    h('div', { className: 'fm-import-list' },
      ...candidates.map((item) => {
        const checked = picked[item.index] === true
        return h('label', { className: `fm-import-item${checked ? ' is-picked' : ''}`, key: item.index },
          h('input', {
            type: 'checkbox',
            checked,
            disabled: busy !== '',
            onChange: (event) => {
              const nextChecked = event?.target?.checked === true
              setPicked((prev) => ({ ...(prev ?? {}), [item.index]: nextChecked }))
              setError('')
            },
          }),
          h('span', { className: 'fm-import-item-main' },
            h('span', { className: 'fm-import-item-head' },
              h('strong', { className: 'fm-import-item-title' }, item.title),
              item.exists ? h('span', { className: 'fm-badge fm-import-exists' }, t('import.exists')) : null,
              h('span', { className: 'fm-import-meta' }, t('import.charsLines', { lines: item.lines ?? 0, chars: item.chars ?? 0 })),
            ),
            item.excerpt ? h('span', { className: 'fm-import-excerpt' }, item.excerpt) : null,
          ),
        )
      }),
    ),
    h('div', { className: 'fm-import-actions' },
      h('div', { className: 'fm-import-buttons' },
        fmHelpTip(t('import.undoHint')),
        h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: () => { setCandidates(null); setPicked({}) } }, t('action.cancel')),
        h('button', { type: 'button', className: 'fm-btn', disabled: busy !== '' || pickedList.length === 0, onClick: runImport },
          busy === 'import' ? t('import.importing') : t('import.confirm', { count: pickedList.length })),
      ),
    ),
  )

  return h('div', { className: `fm-card fm-anim fm-import-card${props.modal ? ' is-modal' : ''}`, id: props.modal ? undefined : 'fm-set-import', key: 'memoryImport' },
    h('div', { className: 'fm-card-head' },
      h('div', null,
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'inbox', size: 14 }), t('import.title'), fmHelpTip(t('import.subtitle'))),
      ),
      typeof props.onClose === 'function'
        ? h('button', { type: 'button', className: 'fm-btn ghost fm-import-close', onClick: props.onClose }, h(Icon, { name: 'close', size: 12 }), t('import.close'))
        : null,
    ),
    h('div', { className: 'fm-import-input-wrap' },
      h('textarea', {
        className: 'fm-input fm-textarea fm-import-text',
        rows: 5,
        value: text,
        maxLength: 200000,
        placeholder: t('import.textPlaceholder'),
        'aria-label': t('import.textPlaceholder'),
        disabled: busy !== '',
        onChange: (event) => { setText(String(event?.target?.value ?? '')); setCandidates(null); setPicked({}); setError('') },
      }),
      h('div', { className: 'fm-import-tools' },
        h('div', { className: 'fm-import-buttons' },
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: () => fileRef.current?.click() },
            h(Icon, { name: 'file', size: 12 }), t('import.pickFile')),
          text !== '' ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: reset }, t('import.clear')) : null,
          h('button', { type: 'button', className: 'fm-btn', disabled: busy !== '' || text.trim() === '', onClick: scan },
            busy === 'scan' ? t('import.scanning') : t('import.scan')),
          fmHelpTip(t('import.scanHint')),
        ),
      ),
      h('input', {
        ref: fileRef,
        type: 'file',
        accept: 'text/markdown,text/plain,.md,.txt,.markdown',
        className: 'fm-visually-hidden',
        'aria-hidden': 'true',
        tabIndex: -1,
        onChange: loadFile,
      }),
    ),
    candidates !== null ? renderCandidates() : null,
    note !== '' ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), note) : null,
    error !== '' ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, error)) : null,
  )
}

/** 目录顶部的「导入记忆」入口：点开后以弹窗展示旧记忆导入向导。 */
function MemoryImportLauncher(props) {
  const t = props.t
  const [open, setOpen] = useState(false)
  const cardRef = useRef(null)
  const openerRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    const doc = typeof document !== 'undefined' ? document : null
    const previous = doc && doc.activeElement ? doc.activeElement : null
    if (!openerRef.current && previous && typeof previous.focus === 'function') openerRef.current = previous
    if (doc && cardRef.current) {
      const first = cardRef.current.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      const target = first || cardRef.current
      if (typeof target.focus === 'function') {
        try { target.focus({ preventScroll: true }) } catch { try { target.focus() } catch { /* 忽略 */ } }
      }
    }
    const onKeyDown = (event) => {
      if (event?.key === 'Escape') { setOpen(false); return }
      if (event?.key !== 'Tab' || !cardRef.current || typeof cardRef.current.querySelectorAll !== 'function') return
      const items = Array.from(cardRef.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter((node) => node && node.offsetParent !== null || node === doc?.activeElement)
      if (items.length === 0) { if (typeof event.preventDefault === 'function') event.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (doc?.activeElement === first || !cardRef.current.contains(doc?.activeElement))) {
        if (typeof event.preventDefault === 'function') event.preventDefault()
        if (typeof last.focus === 'function') last.focus()
      } else if (!event.shiftKey && doc?.activeElement === last) {
        if (typeof event.preventDefault === 'function') event.preventDefault()
        if (typeof first.focus === 'function') first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      const opener = openerRef.current
      if (opener && typeof opener.focus === 'function' && (!doc || doc.contains(opener))) {
        try { opener.focus({ preventScroll: true }) } catch { try { opener.focus() } catch { /* 忽略 */ } }
      }
      openerRef.current = null
    }
  }, [open])
  return h('span', { className: 'fm-import-launcher' },
    h('button', {
      type: 'button',
      className: 'fm-btn ghost fm-import-open',
      onClick: (event) => { openerRef.current = event?.currentTarget ?? openerRef.current; setOpen(true) },
    }, h(Icon, { name: 'inbox', size: 12 }), t('import.open')),
    open
      ? h('div', {
        className: 'fm-import-modal',
        role: 'presentation',
        onMouseDown: (event) => { if (event?.target === event?.currentTarget) setOpen(false) },
      },
        h('div', { ref: cardRef, tabIndex: -1, className: 'fm-import-modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('import.title') },
          h(MemoryImportWizard, { ...props, modal: true, onClose: () => setOpen(false) }),
        ),
      )
      : null,
  )
}