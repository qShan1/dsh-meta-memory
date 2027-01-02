    // 界面说明统一收进标题/字段名后的圆圈问号，悬停或聚焦时显示气泡；状态、警告、计数仍直接显示。
    function fmHelpTip(text) {
      const copy = typeof text === 'string' ? text.trim() : ''
      if (!copy) return null
      return h('span', { className: 'fm-help-tip', tabIndex: 0, 'aria-label': copy },
        h('span', { className: 'fm-help-mark', 'aria-hidden': 'true' }, '?'),
        h('span', { className: 'fm-help-bubble', role: 'tooltip' }, copy),
      )
    }

    // 会话视图只拿得到 sessionId：缓存最近一次概览，重开面板时直接显示项目名与内容，再静默刷新。
    const SESSION_OVERVIEW_CACHE = new Map()
    function rememberSessionOverview(sessionId, overview) {
      if (typeof sessionId !== 'string' || sessionId === '' || overview === null || typeof overview !== 'object') return
      try {
        SESSION_OVERVIEW_CACHE.delete(sessionId)
        SESSION_OVERVIEW_CACHE.set(sessionId, overview)
        while (SESSION_OVERVIEW_CACHE.size > 24) {
          const oldest = SESSION_OVERVIEW_CACHE.keys().next().value
          SESSION_OVERVIEW_CACHE.delete(oldest)
        }
      } catch { /* 忽略缓存异常 */ }
    }
    function peekSessionOverview(sessionId) {
      if (typeof sessionId !== 'string' || sessionId === '') return null
      const hit = SESSION_OVERVIEW_CACHE.get(sessionId)
      return hit !== null && typeof hit === 'object' ? hit : null
    }

    // 总控切项目时直接用最近一次概览打底，再后台静默刷新；悬停/聚焦卡片时提前预取。
    const WORKSPACE_OVERVIEW_CACHE = new Map()
    const WORKSPACE_OVERVIEW_INFLIGHT = new Map()
    function rememberWorkspaceOverview(workspace, overview) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '' || overview === null || typeof overview !== 'object') return
      try {
        WORKSPACE_OVERVIEW_CACHE.delete(key)
        WORKSPACE_OVERVIEW_CACHE.set(key, overview)
        while (WORKSPACE_OVERVIEW_CACHE.size > 12) {
          const oldest = WORKSPACE_OVERVIEW_CACHE.keys().next().value
          WORKSPACE_OVERVIEW_CACHE.delete(oldest)
        }
      } catch { /* 忽略缓存异常 */ }
    }
    function peekWorkspaceOverview(workspace) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '') return null
      const hit = WORKSPACE_OVERVIEW_CACHE.get(key)
      return hit !== null && typeof hit === 'object' ? hit : null
    }
    function prefetchWorkspaceOverview(workspace) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '') return
      const cached = peekWorkspaceOverview(workspace)
      if (cached !== null) return
      const running = WORKSPACE_OVERVIEW_INFLIGHT.get(key)
      if (running !== undefined) return
      let task
      try {
        task = request(`${API}/overview?workspace=${encodeURIComponent(workspace)}`, 15000)
      } catch {
        return
      }
      const guarded = Promise.resolve(task)
        .then((data) => {
          if (data !== null && typeof data === 'object') rememberWorkspaceOverview(workspace, data)
          return data
        })
        .catch(() => null)
        .finally(() => { WORKSPACE_OVERVIEW_INFLIGHT.delete(key) })
      WORKSPACE_OVERVIEW_INFLIGHT.set(key, guarded)
    }

    function normalizeAttentionRest(value) {
      const key = String(value ?? 'forever')
      return ATTENTION_REST_OPTIONS.includes(key) ? key : 'forever'
    }
    function normalizeHubViewPrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const until = Number(value.attentionSnoozeUntil)
      return {
        attentionOpen: value.attentionOpen === true,
        attentionRest: normalizeAttentionRest(value.attentionRest),
        attentionSnoozeUntil: Number.isFinite(until) && until > 0 ? until : 0,
        projectsOpen: value.projectsOpen !== false,
      }
    }
    function readHubViewPrefs() {
      try {
        if (typeof localStorage === 'undefined') return normalizeHubViewPrefs(null)
        const raw = localStorage.getItem(HUB_VIEW_KEY)
        const prefs = normalizeHubViewPrefs(raw ? JSON.parse(raw) : null)
        if (prefs.attentionSnoozeUntil > 0 && prefs.attentionSnoozeUntil <= Date.now()) {
          const expired = { ...prefs, attentionSnoozeUntil: 0 }
          localStorage.setItem(HUB_VIEW_KEY, JSON.stringify(expired))
          return expired
        }
        return prefs
      } catch {
        return normalizeHubViewPrefs(null)
      }
    }
    function writeHubViewPrefs(patch) {
      const next = normalizeHubViewPrefs({ ...readHubViewPrefs(), ...(patch ?? {}) })
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_VIEW_KEY, JSON.stringify(next))
      } catch { /* 存储不可用时只在当前会话生效 */ }
      return next
    }

    /** 全局状态按钮显示方式：同一浏览器里的所有项目共享；默认固定显示「元记忆」。 */
    function useGlobalStatusDisplay() {
      const [value, setValue] = useState(() => readGlobalUiPrefs().statusDisplay)
      useEffect(() => {
        const sync = () => setValue(readGlobalUiPrefs().statusDisplay)
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        window.addEventListener(GLOBAL_UI_EVENT, sync)
        window.addEventListener('storage', sync)
        return () => {
          window.removeEventListener?.(GLOBAL_UI_EVENT, sync)
          window.removeEventListener?.('storage', sync)
        }
      }, [])
      return normalizeStatusDisplay(value)
    }

    /** 全局外观偏好：外观模式与背景光晕跨项目共享，保存在浏览器；存储不可用时退回默认值。 */
    function useGlobalUiPrefs() {
      const [prefs, setPrefs] = useState(() => readGlobalUiPrefs())
      useEffect(() => {
        const sync = () => setPrefs(readGlobalUiPrefs())
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        window.addEventListener(GLOBAL_UI_EVENT, sync)
        window.addEventListener('storage', sync)
        return () => {
          window.removeEventListener?.(GLOBAL_UI_EVENT, sync)
          window.removeEventListener?.('storage', sync)
        }
      }, [])
      const updateGlobalUi = useCallback((patch) => {
        setPrefs(writeGlobalUiPrefs({ ...readGlobalUiPrefs(), ...(patch ?? {}) }))
      }, [])
      return [normalizeGlobalUiPrefs(prefs), updateGlobalUi]
    }

    const HEALTH_CODES = new Set([
      'duplicate_titles', 'duplicate_content', 'conflicting_values', 'no_handoff', 'handoff_too_long',
      'report_like', 'long_sections', 'long_memory', 'sensitive', 'review_due', 'superseded', 'handoff_mixed',
    ])

    function healthLabel(t, code, fallback = '') {
      return HEALTH_CODES.has(code) ? t(`health.code.${code}`) : (fallback || code || '')
    }

    function normalizeAccentCustom(value) {
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : ''
    }

    function accentStyleFor(prefs) {
      if (!prefs || prefs.accent !== 'custom') return null
      const hex = normalizeAccentCustom(prefs.accentCustom)
      if (hex === '') return null
      return {
        '--fm-accent': hex,
        '--fm-accent-soft': `color-mix(in srgb, ${hex} 12%, transparent)`,
        '--fm-accent-line': `color-mix(in srgb, ${hex} 42%, var(--dsw-alias-border-l2, rgba(0,0,0,.14)))`,
      }
    }

    /** 全局字体偏好的内联 CSS 变量：未选默认时留空；是否生效由样式表按“宿主显式设置优先”决定。 */
    function globalUiFontStyle(globalUi) {
      const fonts = normalizeFontPrefs(globalUi !== null && typeof globalUi === 'object' ? globalUi.fonts : null)
      const style = {}
      if (FONT_STACKS.ui[fonts.ui]) style['--fm-font-ui-user'] = FONT_STACKS.ui[fonts.ui]
      if (FONT_STACKS.body[fonts.body]) style['--fm-font-body-user'] = FONT_STACKS.body[fonts.body]
      if (FONT_STACKS.code[fonts.code]) style['--fm-font-code-user'] = FONT_STACKS.code[fonts.code]
      return Object.keys(style).length > 0 ? style : null
    }

    function normalizePrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const defaultTab = ['overview', 'tree'].includes(value.defaultTab) ? value.defaultTab : UI_DEFAULTS.defaultTab
      const density = value.density === 'compact' ? 'compact' : 'comfortable'
      const motion = value.motion === 'reduced' ? 'reduced' : 'full'
      const accent = ['theme', 'violet', 'amber', 'teal', 'rose', 'mist', 'custom'].includes(value.accent) ? value.accent : UI_DEFAULTS.accent
      const accentCustom = normalizeAccentCustom(value.accentCustom)
      const autoRefresh = value.autoRefresh !== false
      const motionCards = value.motionCards !== false
      const motionTabs = value.motionTabs !== false
      const motionButtons = value.motionButtons !== false
      const motionLoading = value.motionLoading !== false
      const motionToast = value.motionToast !== false
      return { defaultTab, density, motion, accent, accentCustom, autoRefresh, motionCards, motionTabs, motionButtons, motionLoading, motionToast }
    }

    /** 外观与动效全局共享：界面密度、强调色、动效与细节开关统一走全局偏好；旧项目偏好字段仅保留兼容。 */
    function withGlobalAppearancePrefs(prefs, globalUi) {
      const base = normalizePrefs(prefs)
      const g = globalUi !== null && typeof globalUi === 'object' ? globalUi : {}
      return {
        ...base,
        density: g.density === 'compact' ? 'compact' : 'comfortable',
        accent: ['theme', 'violet', 'amber', 'teal', 'rose', 'mist', 'custom'].includes(g.accent) ? g.accent : 'theme',
        accentCustom: normalizeAccentCustom(g.accentCustom),
        motion: g.motion === 'reduced' ? 'reduced' : 'full',
        motionCards: g.motionCards !== false,
        motionTabs: g.motionTabs !== false,
        motionButtons: g.motionButtons !== false,
        motionLoading: g.motionLoading !== false,
        motionToast: g.motionToast !== false,
      }
    }

    // 主题预设：把外观、强调色、字体、背景层与动效偏好打包成可分享 JSON；导入时逐字段校验，旧版本缺省字段保持当前值。
    const THEME_PRESET_FORMAT = 'dsh-meta-memory/theme-preset@1'
    const THEME_PRESET_ACCENTS = ['theme', 'violet', 'amber', 'teal', 'rose', 'mist', 'custom']
    const MOTION_DETAIL_KEYS = ['motionCards', 'motionTabs', 'motionButtons', 'motionLoading', 'motionToast']
    const EFFICIENCY_GLOBAL_PATCH = Object.freeze({
      density: 'compact', glow: false, bgLayer: false,
      motion: 'reduced',
      motionCards: false, motionTabs: false, motionButtons: false, motionLoading: false, motionToast: false,
    })
    function themePresetFromState(globalUi, prefs) {
      const g = globalUi !== null && typeof globalUi === 'object' ? globalUi : {}
      const motion = g.motion === 'reduced' ? 'reduced' : 'full'
      return {
        format: THEME_PRESET_FORMAT,
        exportedAt: new Date().toISOString(),
        appearance: {
          theme: g.theme === 'light' || g.theme === 'dark' ? g.theme : 'auto',
          accent: ['theme', 'violet', 'amber', 'teal', 'rose', 'mist', 'custom'].includes(g.accent) ? g.accent : 'theme',
          accentCustom: normalizeAccentCustom(g.accentCustom),
          glow: g.glow !== false,
          bgLayer: g.bgLayer !== false,
          fonts: normalizeFontPrefs(g.fonts),
        },
        layout: {
          density: g.density === 'compact' ? 'compact' : 'comfortable',
          motion,
          motionCards: g.motionCards !== false,
          motionTabs: g.motionTabs !== false,
          motionButtons: g.motionButtons !== false,
          motionLoading: g.motionLoading !== false,
          motionToast: g.motionToast !== false,
        },
      }
    }
    function parseThemePreset(raw) {
      let value = raw
      if (typeof raw === 'string') {
        try { value = JSON.parse(raw) } catch { return { ok: false, message: 'invalid_json' } }
      }
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return { ok: false, message: 'invalid_format' }
      if (value.format !== THEME_PRESET_FORMAT) return { ok: false, message: 'invalid_format' }
      const appearance = value.appearance !== null && typeof value.appearance === 'object' && !Array.isArray(value.appearance) ? value.appearance : {}
      const layout = value.layout !== null && typeof value.layout === 'object' && !Array.isArray(value.layout) ? value.layout : {}
      const globalPatch = {}
      const prefsPatch = {}
      let recognized = 0
      if (['auto', 'light', 'dark'].includes(appearance.theme)) { globalPatch.theme = appearance.theme; recognized += 1 }
      if (typeof appearance.glow === 'boolean') { globalPatch.glow = appearance.glow; recognized += 1 }
      if (typeof appearance.bgLayer === 'boolean') { globalPatch.bgLayer = appearance.bgLayer; recognized += 1 }
      if (appearance.fonts !== null && typeof appearance.fonts === 'object' && !Array.isArray(appearance.fonts)) {
        const fonts = {}
        for (const role of ['ui', 'body', 'code']) {
          if (FONT_ROLE_OPTIONS[role].includes(appearance.fonts[role])) fonts[role] = appearance.fonts[role]
        }
        if (Object.keys(fonts).length > 0) {
          globalPatch.fonts = fonts
          recognized += 1
        }
      }
      if (THEME_PRESET_ACCENTS.includes(appearance.accent)) { globalPatch.accent = appearance.accent; recognized += 1 }
      if (typeof appearance.accentCustom === 'string' && normalizeAccentCustom(appearance.accentCustom) !== '') {
        globalPatch.accentCustom = normalizeAccentCustom(appearance.accentCustom)
        recognized += 1
      }
      if (layout.density === 'compact' || layout.density === 'comfortable') { globalPatch.density = layout.density; recognized += 1 }
      if (layout.motion === 'full' || layout.motion === 'reduced') { globalPatch.motion = layout.motion; recognized += 1 }
      for (const key of MOTION_DETAIL_KEYS) {
        if (typeof layout[key] === 'boolean') { globalPatch[key] = layout[key]; recognized += 1 }
      }
      if (recognized === 0) return { ok: false, message: 'empty_preset' }
      return { ok: true, globalPatch, prefsPatch, recognized }
    }
    const EFFICIENCY_SNAPSHOT_KEY = 'dsh-meta-memory:efficiency-restore'
    function saveEfficiencySnapshot(globalUi, prefs) {
      const g = globalUi !== null && typeof globalUi === 'object' ? globalUi : {}
      const snapshot = {
        global: {
          density: g.density === 'compact' ? 'compact' : 'comfortable',
          glow: g.glow !== false,
          bgLayer: g.bgLayer !== false,
          motion: g.motion === 'reduced' ? 'reduced' : 'full',
          motionCards: g.motionCards !== false,
          motionTabs: g.motionTabs !== false,
          motionButtons: g.motionButtons !== false,
          motionLoading: g.motionLoading !== false,
          motionToast: g.motionToast !== false,
        },
        prefs: {},
      }
      try {
        const storage = typeof globalUiStorage === 'function' ? globalUiStorage() : null
        if (storage) storage.setItem(EFFICIENCY_SNAPSHOT_KEY, JSON.stringify(snapshot))
      } catch { /* 本地存储不可用时只恢复当前会话内的效果 */ }
      return snapshot
    }
    function readEfficiencySnapshot() {
      try {
        const storage = typeof globalUiStorage === 'function' ? globalUiStorage() : null
        const raw = storage ? storage.getItem(EFFICIENCY_SNAPSHOT_KEY) : null
        if (!raw) return null
        const data = JSON.parse(raw)
        if (data === null || typeof data !== 'object') return null
        const globalPatch = {}
        const prefsPatch = {}
        if (data.global !== null && typeof data.global === 'object') {
          if (data.global.density === 'compact' || data.global.density === 'comfortable') globalPatch.density = data.global.density
          if (typeof data.global.glow === 'boolean') globalPatch.glow = data.global.glow
          if (typeof data.global.bgLayer === 'boolean') globalPatch.bgLayer = data.global.bgLayer
          if (data.global.motion === 'full' || data.global.motion === 'reduced') globalPatch.motion = data.global.motion
          for (const key of MOTION_DETAIL_KEYS) {
            if (typeof data.global[key] === 'boolean') globalPatch[key] = data.global[key]
          }
        }
        if (data.prefs !== null && typeof data.prefs === 'object') {
          // 兼容旧快照：密度与动效曾被存进项目偏好，这里迁移回全局补丁。
          if (globalPatch.density === undefined && (data.prefs.density === 'compact' || data.prefs.density === 'comfortable')) {
            globalPatch.density = data.prefs.density
          }
          if (globalPatch.motion === undefined && (data.prefs.motion === 'full' || data.prefs.motion === 'reduced')) {
            globalPatch.motion = data.prefs.motion
          }
          for (const key of MOTION_DETAIL_KEYS) {
            if (typeof data.prefs[key] === 'boolean' && globalPatch[key] === undefined) globalPatch[key] = data.prefs[key]
          }
        }
        if (Object.keys(globalPatch).length === 0 && Object.keys(prefsPatch).length === 0) return null
        return { global: globalPatch, prefs: prefsPatch }
      } catch {
        return null
      }
    }
    function clearEfficiencySnapshot() {
      try {
        const storage = typeof globalUiStorage === 'function' ? globalUiStorage() : null
        if (storage) storage.removeItem(EFFICIENCY_SNAPSHOT_KEY)
      } catch { /* 忽略清理失败 */ }
    }
    function isEfficiencyAppearance(globalUi, prefs) {
      const g = globalUi !== null && typeof globalUi === 'object' ? globalUi : {}
      const glowOff = g.glow === false
      const bgOff = g.bgLayer === false
      return glowOff && bgOff && g.density === 'compact' && g.motion === 'reduced'
        && MOTION_DETAIL_KEYS.every((key) => g[key] === false)
    }
    function downloadThemePreset(globalUi, prefs) {
      const payload = themePresetFromState(globalUi, prefs)
      if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') return false
      try {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `dsh-memory-theme-${payload.appearance.theme}.json`
        if (link.style && typeof link.style.setProperty === 'function') link.style.setProperty('display', 'none')
        const host = document.body || document.documentElement
        if (host && typeof host.appendChild === 'function') host.appendChild(link)
        link.click()
        if (host && typeof host.removeChild === 'function') host.removeChild(link)
        setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* 已回收 */ } }, 1000)
        return true
      } catch {
        return false
      }
    }

    /** 项目路径的存储键归一化：统一斜杠、去尾斜杠、Windows 盘符路径转小写。 */
    function normalizedWorkspacePath(workspace) {
      let path = typeof workspace === 'string' ? workspace.trim().replace(/\\/g, '/') : ''
      if (path === '') return ''
      if (path.length > 1) path = path.replace(/\/+$/, '')
      if (/^[A-Za-z]:\//.test(path)) path = path.toLowerCase()
      return path
    }

    /** 按项目路径生成偏好存储键；没有项目路径时返回空串，只用内存默认值，不读写全局键。 */
    function prefsStorageKey(workspace) {
      return PREFS_KEY_PREFIX + normalizedWorkspacePath(workspace)
    }

    function onboardingSeen(workspace) {
      const path = normalizedWorkspacePath(workspace)
      if (path === '') return false
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(ONBOARDING_KEY_PREFIX + path) === '1'
      } catch {
        return false
      }
    }

    function markOnboardingSeen(workspace) {
      const path = normalizedWorkspacePath(workspace)
      if (path === '') return
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(ONBOARDING_KEY_PREFIX + path, '1')
      } catch { /* 存储不可用时只隐藏本次弹窗 */ }
    }

    /** 记住已经弹出过更新公告的版本；每次更新后只自动弹出一次。 */
    function readAnnouncementSeen() {
      try {
        if (typeof localStorage === 'undefined') return ''
        return String(localStorage.getItem(ANNOUNCEMENT_SEEN_KEY) ?? '')
      } catch {
        return ''
      }
    }

    function markAnnouncementSeen(version) {
      const value = String(version ?? '').trim()
      if (value === '') return
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(ANNOUNCEMENT_SEEN_KEY, value)
      } catch { /* 存储不可用时忽略 */ }
    }

    /** 弹窗按时间从新到旧展示：当前版本置顶，较早公告由用户点击后再渲染。 */
    function popupAnnouncements(items, current) {
      const list = Array.isArray(items) ? items.slice() : []
      const normalize = (value) => String(value ?? '').trim().replace(/^v/i, '')
      const currentIndex = list.findIndex((item) => normalize(item?.version) === normalize(current))
      if (currentIndex > 0) {
        const [latest] = list.splice(currentIndex, 1)
        list.unshift(latest)
      }
      return list
    }

    /** 请求打开某条记忆详情：先记下意图，再通知已挂载的面板；面板未挂载时由挂载后读取。 */
    function requestOpenEntry(workspace, title) {
      const path = typeof workspace === 'string' ? workspace.trim() : ''
      const name = typeof title === 'string' ? title.trim() : ''
      if (path === '' || name === '') return null
      const intent = { workspace: path, title: name, nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
      pendingEntryIntent = intent
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent(OPEN_ENTRY_EVENT, { detail: intent }))
        }
      } catch { /* 事件不可用时由面板挂载后读取 pending 意图 */ }
      return intent
    }

    /** 面板挂载或切换时取出属于当前项目的打开条目意图；不匹配则保留等待。 */
    function consumeOpenEntryIntent(workspace) {
      const pending = pendingEntryIntent
      if (!pending) return null
      const current = typeof workspace === 'string' ? normalizedWorkspacePath(workspace) : ''
      if (current !== '' && normalizedWorkspacePath(pending.workspace) !== current) return null
      pendingEntryIntent = null
      return pending
    }

    /** 请求主面板打开指定项目的设置页；先记下意图，再通知已挂载的总控台。 */
    function requestProjectIntent(workspace, tab = 'settings') {
      const path = typeof workspace === 'string' ? workspace.trim() : ''
      if (path === '') return null
      const intent = { workspace: path, tab, nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
      pendingProjectIntent = intent
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: intent }))
        }
      } catch { /* 事件不可用时由挂载后的总控台读取 pending 意图 */ }
      return intent
    }

    function readPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key === '' || typeof localStorage === 'undefined') return { ...UI_DEFAULTS }
        const raw = localStorage.getItem(key)
        if (!raw) return { ...UI_DEFAULTS }
        return normalizePrefs(JSON.parse(raw))
      } catch {
        return { ...UI_DEFAULTS }
      }
    }

    function writePrefs(workspace, prefs) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(prefs))
      } catch { /* 存储不可用时只在当前会话生效 */ }
    }

    function clearPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.removeItem(key)
      } catch { /* 存储不可用时忽略 */ }
    }

    function useUiPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      const [state, setState] = useState(() => ({ key, prefs: readPrefs(workspace) }))
      const current = state !== null && typeof state === 'object' && state.key === key ? state.prefs : readPrefs(workspace)
      useEffect(() => {
        setState((prev) => (prev !== null && typeof prev === 'object' && prev.key === key ? prev : { key, prefs: readPrefs(workspace) }))
      }, [key, workspace])
      const prefs = normalizePrefs(current)
      const updatePrefs = useCallback((patch) => {
        setState((prev) => {
          const base = prev !== null && typeof prev === 'object' && prev.key === key ? prev.prefs : readPrefs(workspace)
          const next = normalizePrefs({ ...normalizePrefs(base), ...(patch ?? {}) })
          writePrefs(workspace, next)
          return { key, prefs: next }
        })
      }, [key, workspace])
      const resetPrefs = useCallback(() => {
        clearPrefs(workspace)
        setState({ key, prefs: { ...UI_DEFAULTS } })
      }, [key, workspace])
      return [prefs, updatePrefs, resetPrefs]
    }

    function categoryOf(section) {
      const title = String(section?.title ?? '')
      for (const category of CATEGORIES) {
        if (category.re.test(title)) return category.id
      }
      return 'other'
    }

    function groupedSections(sections) {
      const buckets = new Map(CATEGORIES.map((category) => [category.id, []]))
      for (const section of Array.isArray(sections) ? sections : []) {
        const id = categoryOf(section)
        buckets.get(id).push(section)
      }
      return CATEGORIES
        .map((category) => ({ ...category, sections: buckets.get(category.id) }))
        .filter((group) => group.sections.length > 0)
    }

    function clockOf(ms) {
      try {
        const date = new Date(ms)
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      } catch {
        return ''
      }
    }

    function formatTime(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      try {
        return new Intl.DateTimeFormat(undefined, {
          year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(new Date(ms))
      } catch {
        try { return new Date(ms).toLocaleString() } catch { return '' }
      }
    }

    // 样式只用 --dsw-alias-* / --dsh-* 主题令牌（带主题回退值）；强调色可在设置里切换。

    // 分类模板包：五类记忆各自的符号与色调（用于目录、详情与分类卡的统一识别），未知类型回退中性样式。
    const MEMORY_KIND_META = Object.freeze({
      fact: { symbol: '●', key: 'kind.fact', tone: '#3b82f6' },
      decision: { symbol: '◆', key: 'kind.decision', tone: '#8b5cf6' },
      preference: { symbol: '★', key: 'kind.preference', tone: '#eab308' },
      constraint: { symbol: '▲', key: 'kind.constraint', tone: '#ef4444' },
      task: { symbol: '✓', key: 'kind.task', tone: '#10b981' },
    })
    const MEMORY_KIND_ORDER = Object.freeze(['fact', 'decision', 'preference', 'constraint', 'task'])
    function memoryKindMeta(kind) {
      const key = String(kind ?? '').trim().toLowerCase()
      return MEMORY_KIND_META[key] ?? { symbol: '○', key: 'kind.other', tone: '#94a3b8', other: true }
    }
    const MEMORY_MASTERY_TONES = Object.freeze({ new: '#f59e0b', learning: '#3b82f6', mastered: '#10b981' })
    function memoryMasteryMeta(value) {
      const key = ['new', 'learning', 'mastered'].includes(value) ? value : ''
      if (key === '') return { key: '', labelKey: 'detail.masteryNone', symbol: '○', tone: '#94a3b8' }
      const symbol = key === 'new' ? '◌' : (key === 'learning' ? '◐' : '✔')
      return { key, labelKey: `detail.mastery.${key}`, symbol, tone: MEMORY_MASTERY_TONES[key] }
    }
