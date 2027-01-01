// 配置备份：把可公开的全局设置导出为 JSON，或从 JSON 预览后导入。
// 不包含 API Key、插件总开关和面板接口开关，避免把密钥带进备份文件。

const CONFIG_BACKUP_KEYS = Object.freeze([
  'inject', 'tools', 'maxInjectChars', 'autoHabits', 'autoEvolve', 'memoryLimitChars', 'subagentMode', 'ragEnabled',
  'embeddingMode', 'ollamaUrl', 'embeddingBaseUrl', 'embeddingModel',
  'rerankMode', 'rerankBaseUrl', 'rerankModel', 'rerankTopN',
])

function ConfigBackupCard(props) {
  const t = props.t
  const status = props.status && typeof props.status === 'object' ? props.status : {}
  const saveSettings = typeof props.saveSettings === 'function' ? props.saveSettings : async () => false
  const notify = typeof props.notify === 'function' ? props.notify : null
  const busy = props.busy === true
  const fileRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const showResult = (text) => {
    if (notify) notify(text)
    else setMessage(text)
  }
  const showFailure = (text) => {
    if (notify) notify(text, true)
    else setError(text)
  }

  const exportConfig = async () => {
    if (busy || working) return
    setMessage('')
    setError('')
    const settings = {}
    for (const key of CONFIG_BACKUP_KEYS) {
      if (status[key] !== undefined && !/ApiKey$/i.test(key)) settings[key] = status[key]
    }
    const payload = {
      format: 'dsh-meta-memory-settings',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
    }
    const count = Object.keys(settings).length
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const fileName = `dsh-meta-memory-settings-${stamp}.json`
    try {
      setWorking(true)
      const text = JSON.stringify(payload, null, 2)
      const picker = typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function'
        ? window.showSaveFilePicker
        : null
      if (picker) {
        let handle = null
        try {
          handle = await picker.call(window, {
            suggestedName: fileName,
            types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
          })
        } catch (failure) {
          if (failure && (failure.name === 'AbortError' || failure.name === 'NotAllowedError')) return
          handle = null
        }
        if (handle) {
          const writable = await handle.createWritable()
          await writable.write(text)
          await writable.close()
          showResult(t('config.exported', { count }))
          return
        }
      }
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') {
        showFailure(t('config.downloadFailed'))
        return
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* 忽略 */ } }, 1000)
      showResult(t('config.exportStarted', { count }))
    } catch {
      showFailure(t('config.downloadFailed'))
    } finally {
      setWorking(false)
    }
  }

  const pickFile = async (event) => {
    const file = event?.target?.files?.[0]
    if (event?.target) event.target.value = ''
    if (!file) return
    setMessage('')
    setError('')
    setPreview(null)
    try {
      const text = typeof file.text === 'function' ? await file.text() : await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(file)
      })
      const parsed = JSON.parse(text)
      const source = parsed && typeof parsed === 'object' && parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : parsed
      if (source === null || typeof source !== 'object' || Array.isArray(source)) {
        showFailure(t('config.invalid'))
        return
      }
      const patch = {}
      for (const key of CONFIG_BACKUP_KEYS) {
        if (Object.hasOwn(source, key) && source[key] !== undefined && source[key] !== null) patch[key] = source[key]
      }
      if (Object.keys(patch).length === 0) {
        showFailure(t('config.empty'))
        return
      }
      setPreview({
        fileName: file.name || 'settings.json',
        patch,
        count: Object.keys(patch).length,
        keys: Object.keys(patch).map((key) => ({
          key,
          current: status[key],
          next: patch[key],
          changed: JSON.stringify(status[key]) !== JSON.stringify(patch[key]),
        })),
      })
    } catch {
      showFailure(t('config.invalid'))
    }
  }

  const applyImport = async () => {
    if (!preview || working) return
    setWorking(true)
    setError('')
    setMessage('')
    try {
      const ok = await saveSettings(preview.patch)
      if (ok === false) {
        showFailure(t('config.failed'))
        return
      }
      showResult(t('config.done', { count: preview.count }))
      setPreview(null)
    } catch {
      showFailure(t('config.failed'))
    } finally {
      setWorking(false)
    }
  }

  const open = props.open !== false
  const onToggle = typeof props.onToggle === 'function' ? props.onToggle : () => {}
  const toggleButton = typeof props.foldToggle === 'function'
    ? props.foldToggle(t, 'fm-set-config-body', open, onToggle, 'fm-card-fold-toggle')
    : null
  return h('div', { className: 'fm-card fm-anim fm-config-card', id: 'fm-set-config', key: 'config', 'data-collapsed': open ? 'false' : 'true' },
    h('div', { className: 'fm-card-head fm-fold-head', onClick: (event) => {
      const target = event?.target
      if (target && typeof target.closest === 'function' && target.closest('button,a,input,select,textarea,label')) return
      onToggle()
    } },
      h('div', null,
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), t('config.title'), fmHelpTip(`${t('config.subtitle')} ${t('config.scopeHint')}`)),
      ),
      toggleButton,
    ),
    h(FoldBody, { className: 'fm-card-fold-body', id: 'fm-set-config-body', open, innerClass: 'fm-card-fold-inner' },
    h('div', { className: 'fm-config-actions' },
      h('button', { type: 'button', className: 'fm-btn', disabled: busy || working, onClick: exportConfig },
        h(Icon, { name: 'file', size: 12 }), working ? t('config.exporting') : t('config.export')),
      h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy || working, onClick: () => fileRef.current?.click() },
        h(Icon, { name: 'inbox', size: 12 }), t('config.import')),
      h('input', {
        ref: fileRef,
        type: 'file',
        accept: 'application/json,.json',
        className: 'fm-visually-hidden',
        'aria-hidden': 'true',
        tabIndex: -1,
        onChange: pickFile,
      }),
    ),
    preview
      ? h('div', { className: 'fm-config-preview', role: 'status' },
        h('div', { className: 'fm-config-preview-text' }, t('config.preview', { name: preview.fileName, count: preview.count })),
        h('div', { className: 'fm-config-preview-keys' },
          ...(Array.isArray(preview.keys) ? preview.keys : []).map((item) => {
            const fmt = (value) => {
              if (value === undefined) return '—'
              const text = typeof value === 'string' ? value : JSON.stringify(value)
              return text.length > 60 ? `${text.slice(0, 57)}…` : text
            }
            const line = item.changed
              ? t('config.previewItemChanged', { key: item.key, from: fmt(item.current), to: fmt(item.next) })
              : t('config.previewItemSame', { key: item.key, value: fmt(item.next) })
            return h('div', { key: item.key, className: `fm-config-preview-item${item.changed ? ' is-changed' : ''}` }, line)
          }),
        ),
        h('div', { className: 'fm-config-preview-actions' },
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: working, onClick: () => setPreview(null) }, t('action.cancel')),
          h('button', { type: 'button', className: 'fm-btn', disabled: working || busy, onClick: applyImport }, working ? t('config.importing') : t('config.confirm')),
        ),
      )
      : null,
    message !== '' ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), message) : null,
    error !== '' ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, error)) : null,
    ),
  )
}
