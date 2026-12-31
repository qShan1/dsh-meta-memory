// 外观方案：内置三档 + 本地命名方案（保存当前、改名、复制、删除，最多 8 套）。
// 只保存全局外观偏好（主题/光晕/音效/状态按钮/神经流/小脸），不涉及项目记忆。

/** WCAG 相对亮度与对比度。读数使用当前主题的实际卡片背景，并保留无效值的安全回退。 */
function colorLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''))
  if (!m) return null
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function contrastRatio(foreground, background = '#ffffff') {
  const fg = colorLuminance(foreground)
  const bg = colorLuminance(background)
  if (fg === null || bg === null) return 1
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
}

/** 预设卡同时展示深浅背景下的保守值。 */
function swatchContrast(hex) {
  return Math.min(contrastRatio(hex, '#151922'), contrastRatio(hex, '#ffffff'))
}

const ACCENT_HEX = Object.freeze({
  light: { theme: '#53657d', mist: '#3b82f6', violet: '#5d6476', amber: '#826c4c', teal: '#0f8f80', rose: '#d4466f' },
  dark: { theme: '#7c93ff', mist: '#7fb3ff', violet: '#a79bff', amber: '#e4b25c', teal: '#3ec8b4', rose: '#f27fa3' },
})

function currentContrastTheme(theme) {
  if (theme === 'dark' || theme === 'light') return theme
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch { return 'light' }
}

function accentHexForContrast(accent, custom, theme) {
  if (accent === 'custom' && /^#[0-9a-f]{6}$/i.test(String(custom ?? ''))) return String(custom).toLowerCase()
  return ACCENT_HEX[theme]?.[accent] ?? ACCENT_HEX[theme]?.theme ?? '#53657d'
}

const APPEARANCE_SCHEMES_KEY = 'dsh-meta-memory:appearance-schemes'
const APPEARANCE_SCHEME_LIMIT = 8
const APPEARANCE_BUILTINS = Object.freeze([
  { id: 'calm', color: '#4f83f1', nameKey: 'preset.builtin.calm', subKey: 'preset.builtin.calmSub', patch: { theme: 'auto', glow: false, sound: false, statusDisplay: 'text', neuralFlow: false } },
  { id: 'standard', color: '#2f9e78', nameKey: 'preset.builtin.standard', subKey: 'preset.builtin.standardSub', patch: { theme: 'auto', glow: true, sound: false, statusDisplay: 'text', neuralFlow: true } },
  { id: 'vivid', color: '#c8587a', nameKey: 'preset.builtin.vivid', subKey: 'preset.builtin.vividSub', patch: { theme: 'auto', glow: true, sound: true, statusDisplay: 'status', neuralFlow: true } },
])

function appearanceSchemeSnapshot() {
  const prefs = readGlobalUiPrefs()
  return {
    theme: prefs.theme,
    glow: prefs.glow,
    bgLayer: prefs.bgLayer,
    fonts: prefs.fonts,
    sound: prefs.sound,
    statusDisplay: prefs.statusDisplay,
    statusButtonWidth: prefs.statusButtonWidth,
    neuralFlow: prefs.neuralFlow,
    bot: prefs.bot && typeof prefs.bot === 'object' ? prefs.bot : botFaceDefaultPrefs(),
  }
}

function readAppearanceSchemes() {
  try {
    const storage = globalUiStorage()
    const raw = storage ? storage.getItem(APPEARANCE_SCHEMES_KEY) : null
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim() !== '' && item.settings && typeof item.settings === 'object')
      .slice(0, APPEARANCE_SCHEME_LIMIT)
      .map((item) => ({ id: item.id, name: item.name.trim().slice(0, 32), settings: item.settings, updatedAt: Number(item.updatedAt) || 0 }))
  } catch {
    return []
  }
}

function writeAppearanceSchemes(list) {
  try {
    const storage = globalUiStorage()
    if (storage) storage.setItem(APPEARANCE_SCHEMES_KEY, JSON.stringify(list.slice(0, APPEARANCE_SCHEME_LIMIT)))
  } catch { /* 本地存储不可用时只在当前会话生效 */ }
  return list.slice(0, APPEARANCE_SCHEME_LIMIT)
}

function AppearancePresetsCard(props) {
  const t = props.t
  const [internalPrefs, updateInternalUi] = useGlobalUiPrefs()
  const prefs = props.globalUi !== null && typeof props.globalUi === 'object' ? props.globalUi : internalPrefs
  const updateGlobalUi = typeof props.onGlobalUiChange === 'function' ? props.onGlobalUiChange : updateInternalUi
  const notify = typeof props.onNotify === 'function' ? props.onNotify : null
  const [schemes, setSchemes] = useState(() => readAppearanceSchemes())
  const [draftName, setDraftName] = useState('')
  const [editingId, setEditingId] = useState('')
  const [editName, setEditName] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const flash = (nextMessage, nextError = '') => {
    if (notify) {
      const text = nextMessage !== '' ? nextMessage : nextError
      if (text !== '') notify(text, nextError !== '')
      if (nextMessage === '' && nextError === '') { setMessage(''); setError('') }
      return
    }
    setMessage(nextMessage)
    setError(nextError)
  }

  const applyBuiltin = (item) => {
    updateGlobalUi(item.patch)
    flash(t('preset.applied', { name: t(item.nameKey) }))
  }

  const applyCustom = (item) => {
    updateGlobalUi(item.settings)
    flash(t('preset.applied', { name: item.name }))
  }

  const isBuiltinActive = (item) => Object.entries(item.patch).every(([key, value]) => prefs[key] === value)
  const isCustomActive = (item) => {
    const s = item.settings || {}
    return prefs.theme === (s.theme ?? prefs.theme) && prefs.glow === (s.glow ?? prefs.glow)
      && prefs.bgLayer === (s.bgLayer ?? prefs.bgLayer) && JSON.stringify(prefs.fonts ?? {}) === JSON.stringify(s.fonts ?? prefs.fonts ?? {})
      && prefs.sound === (s.sound ?? prefs.sound) && prefs.statusDisplay === (s.statusDisplay ?? prefs.statusDisplay)
      && prefs.statusButtonWidth === (s.statusButtonWidth ?? prefs.statusButtonWidth)
      && prefs.neuralFlow === (s.neuralFlow ?? prefs.neuralFlow)
      && JSON.stringify(prefs.bot ?? {}) === JSON.stringify(s.bot ?? {})
  }

  const saveCurrent = () => {
    const name = draftName.trim()
    if (name === '') { flash('', t('preset.needName')); return }
    if (schemes.length >= APPEARANCE_SCHEME_LIMIT) { flash('', t('preset.full', { limit: APPEARANCE_SCHEME_LIMIT })); return }
    if (schemes.some((item) => item.name === name)) { flash('', t('preset.duplicate')); return }
    const next = [{
      id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.slice(0, 32),
      settings: appearanceSchemeSnapshot(),
      updatedAt: Date.now(),
    }, ...schemes]
    setSchemes(writeAppearanceSchemes(next))
    setDraftName('')
    flash(t('preset.saved', { name: name.slice(0, 32) }))
  }

  const beginRename = (item) => {
    setEditingId(item.id)
    setEditName(item.name)
    setConfirmId('')
    flash('')
  }

  const commitRename = (item) => {
    const name = editName.trim().slice(0, 32)
    if (name === '') { flash('', t('preset.needName')); return }
    if (schemes.some((other) => other.id !== item.id && other.name === name)) { flash('', t('preset.duplicate')); return }
    const next = schemes.map((other) => other.id === item.id ? { ...other, name, updatedAt: Date.now() } : other)
    setSchemes(writeAppearanceSchemes(next))
    setEditingId('')
    setEditName('')
    flash(t('preset.renamed', { name }))
  }

  const copyScheme = (item) => {
    if (schemes.length >= APPEARANCE_SCHEME_LIMIT) { flash('', t('preset.full', { limit: APPEARANCE_SCHEME_LIMIT })); return }
    const suffix = t('preset.copySuffix')
    let name = `${item.name} ${suffix}`
    let index = 2
    while (schemes.some((other) => other.name === name)) name = `${item.name} ${suffix} ${index++}`
    const next = [{
      id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.slice(0, 32),
      settings: item.settings,
      updatedAt: Date.now(),
    }, ...schemes]
    setSchemes(writeAppearanceSchemes(next))
    flash(t('preset.copied', { name: name.slice(0, 32) }))
  }

  const deleteScheme = (item) => {
    if (confirmId !== item.id) { setConfirmId(item.id); flash(''); return }
    setSchemes(writeAppearanceSchemes(schemes.filter((other) => other.id !== item.id)))
    setConfirmId('')
    if (editingId === item.id) { setEditingId(''); setEditName('') }
    flash(t('preset.deleted', { name: item.name }))
  }

  const schemeRow = (item, builtin) => {
    const active = builtin ? isBuiltinActive(item) : isCustomActive(item)
    const name = builtin ? t(item.nameKey) : item.name
    const sub = builtin ? t(item.subKey) : t('preset.customSub')
    const color = builtin ? item.color : (item.settings?.bot?.color && /^#[0-9a-f]{6}$/i.test(item.settings.bot.color) ? item.settings.bot.color : '#8b6cf6')
    const editing = !builtin && editingId === item.id
    const contrast = swatchContrast(color)
    return h('div', {
      key: `${builtin ? 'b' : 'c'}:${item.id}`,
      className: `fm-preset-row${active ? ' is-active' : ''}${builtin ? '' : ' is-custom'}`,
    },
    editing
      ? h('div', { className: 'fm-preset-main fm-preset-edit' },
        h('span', { className: 'fm-preset-dot', style: { background: color }, 'aria-hidden': 'true' }),
        h('input', {
          type: 'text',
          className: 'fm-input fm-preset-input',
          value: editName,
          maxLength: 32,
          'aria-label': t('preset.rename'),
          onChange: (event) => setEditName(String(event?.target?.value ?? '')),
          onKeyDown: (event) => {
            if (event?.key === 'Enter') { event.preventDefault?.(); commitRename(item) }
            if (event?.key === 'Escape') { setEditingId(''); setEditName('') }
          },
        }),
        h('button', { type: 'button', className: 'fm-btn', onClick: () => commitRename(item) }, t('preset.saveRename')),
        h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => { setEditingId(''); setEditName('') } }, t('action.cancel')),
      )
      : [
        h('button', {
          key: 'apply',
          type: 'button',
          className: 'fm-preset-apply',
          'aria-pressed': active ? 'true' : 'false',
          onClick: () => (builtin ? applyBuiltin(item) : applyCustom(item)),
        },
          h('span', { className: 'fm-preset-dot', style: { background: color }, 'aria-hidden': 'true' }),
          h('span', { className: 'fm-preset-copy' },
            h('span', { className: 'fm-preset-name' }, name),
            h('span', { className: 'fm-preset-sub' }, sub),
          ),
          h('span', {
            className: `fm-preset-contrast${contrast < 4.5 ? ' is-warn' : ''}`,
            title: t('preset.contrastHint', { ratio: contrast.toFixed(1) }),
          }, `${contrast.toFixed(1)}:1`),
          active ? h('span', { className: 'fm-preset-check', 'aria-label': t('preset.current') }, h(Icon, { name: 'check', size: 12 })) : null,
        ),
        builtin ? null : h('div', { className: 'fm-preset-tools' },
          confirmId === item.id
            ? [
              h('button', { key: 'confirm', type: 'button', className: 'fm-btn ghost danger fm-preset-tool', onClick: () => deleteScheme(item) }, t('preset.confirmDelete')),
              h('button', { key: 'cancel', type: 'button', className: 'fm-btn ghost fm-preset-tool', onClick: () => setConfirmId('') }, t('action.cancel')),
            ]
            : [
              h('button', { key: 'rename', type: 'button', className: 'fm-btn ghost fm-preset-tool', onClick: () => beginRename(item) }, t('preset.rename')),
              h('button', { key: 'copy', type: 'button', className: 'fm-btn ghost fm-preset-tool', onClick: () => copyScheme(item) }, t('preset.copy')),
              h('button', { key: 'delete', type: 'button', className: 'fm-btn ghost danger fm-preset-tool', onClick: () => deleteScheme(item) }, t('preset.delete')),
            ],
        ),
      ],
    )
  }

  return h('div', { className: 'fm-card fm-anim fm-preset-card', id: 'fm-set-presets', key: 'presets' },
    h('div', { className: 'fm-card-head' },
      h('div', null,
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'spark', size: 14 }), t('preset.title'), fmHelpTip(t('preset.subtitle'))),
      ),
      h('span', { className: 'fm-badge' }, t('preset.count', { count: schemes.length, limit: APPEARANCE_SCHEME_LIMIT })),
    ),
    h('div', { className: 'fm-preset-group' },
      ...APPEARANCE_BUILTINS.map((item) => schemeRow(item, true)),
    ),
    schemes.length > 0
      ? h('div', { className: 'fm-preset-group is-custom' },
        ...schemes.map((item) => schemeRow(item, false)),
      )
      : null,
    h('div', { className: 'fm-preset-save' },
      h('input', {
        type: 'text',
        className: 'fm-input fm-preset-input',
        value: draftName,
        maxLength: 32,
        placeholder: t('preset.namePlaceholder'),
        'aria-label': t('preset.namePlaceholder'),
        onChange: (event) => setDraftName(String(event?.target?.value ?? '')),
        onKeyDown: (event) => { if (event?.key === 'Enter') { event.preventDefault?.(); saveCurrent() } },
      }),
      h('button', { type: 'button', className: 'fm-btn', disabled: schemes.length >= APPEARANCE_SCHEME_LIMIT, onClick: saveCurrent },
        h(Icon, { name: 'star', size: 12 }), t('preset.saveCurrent')),
    ),
    message !== '' ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), message) : null,
    error !== '' ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, error)) : null,
  )
}
