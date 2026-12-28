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
      h('span', { className: 'fm-set-hint' }, t('import.undoHint')),
      h('div', { className: 'fm-import-buttons' },
        h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: () => { setCandidates(null); setPicked({}) } }, t('action.cancel')),
        h('button', { type: 'button', className: 'fm-btn', disabled: busy !== '' || pickedList.length === 0, onClick: runImport },
          busy === 'import' ? t('import.importing') : t('import.confirm', { count: pickedList.length })),
      ),
    ),
  )

  return h('div', { className: 'fm-card fm-anim fm-import-card', id: 'fm-set-import', key: 'memoryImport' },
    h('div', { className: 'fm-card-head' },
      h('div', null,
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'inbox', size: 14 }), t('import.title')),
        h('p', { className: 'fm-card-sub' }, t('import.subtitle')),
      ),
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
        h('span', { className: 'fm-set-hint' }, t('import.scanHint')),
        h('div', { className: 'fm-import-buttons' },
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: () => fileRef.current?.click() },
            h(Icon, { name: 'file', size: 12 }), t('import.pickFile')),
          text !== '' ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy !== '', onClick: reset }, t('import.clear')) : null,
          h('button', { type: 'button', className: 'fm-btn', disabled: busy !== '' || text.trim() === '', onClick: scan },
            busy === 'scan' ? t('import.scanning') : t('import.scan')),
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