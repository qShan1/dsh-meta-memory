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
  const busy = props.busy === true
  const fileRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const exportConfig = () => {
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
    try {
      const text = JSON.stringify(payload, null, 2)
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        setError(t('config.downloadFailed'))
        return
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
      link.href = url
      link.download = `dsh-meta-memory-settings-${stamp}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* 忽略 */ } }, 1000)
      setMessage(t('config.exported', { count: Object.keys(settings).length }))
    } catch {
      setError(t('config.downloadFailed'))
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
        setError(t('config.invalid'))
        return
      }
      const patch = {}
      for (const key of CONFIG_BACKUP_KEYS) {
        if (Object.hasOwn(source, key) && source[key] !== undefined && source[key] !== null) patch[key] = source[key]
      }
      if (Object.keys(patch).length === 0) {
        setError(t('config.empty'))
        return
      }
      setPreview({ fileName: file.name || 'settings.json', patch, count: Object.keys(patch).length })
    } catch {
      setError(t('config.invalid'))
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
        setError(t('config.failed'))
        return
      }
      setMessage(t('config.done', { count: preview.count }))
      setPreview(null)
    } catch {
      setError(t('config.failed'))
    } finally {
      setWorking(false)
    }
  }

  return h('div', { className: 'fm-card fm-anim fm-config-card', id: 'fm-set-config', key: 'config' },
    h('div', { className: 'fm-card-head' },
      h('div', null,
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), t('config.title')),
        h('p', { className: 'fm-card-sub' }, t('config.subtitle')),
      ),
    ),
    h('div', { className: 'fm-config-actions' },
      h('button', { type: 'button', className: 'fm-btn', disabled: busy || working, onClick: exportConfig },
        h(Icon, { name: 'file', size: 12 }), t('config.export')),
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
    h('p', { className: 'fm-set-hint' }, t('config.scopeHint')),
    preview
      ? h('div', { className: 'fm-config-preview', role: 'status' },
        h('div', { className: 'fm-config-preview-text' }, t('config.preview', { name: preview.fileName, count: preview.count })),
        h('div', { className: 'fm-config-preview-keys' }, Object.keys(preview.patch).join(' · ')),
        h('div', { className: 'fm-config-preview-actions' },
          h('button', { type: 'button', className: 'fm-btn ghost', disabled: working, onClick: () => setPreview(null) }, t('action.cancel')),
          h('button', { type: 'button', className: 'fm-btn', disabled: working || busy, onClick: applyImport }, working ? t('config.importing') : t('config.confirm')),
        ),
      )
      : null,
    message !== '' ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), message) : null,
    error !== '' ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, error)) : null,
  )
}