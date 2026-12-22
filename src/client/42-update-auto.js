/** 更新检查偏好：默认每次启动 DSH 自动检测一次；也可选择按天周期检测或关闭。自动检查只提醒，安装由用户手动触发。 */
    const UPDATE_CHECK_PREF_KEY = 'dsh-meta-memory:update-check'
    const UPDATE_CHECK_EVENT = 'dsh-meta-memory:update-check-change'
    const UPDATE_CHECK_DAY_MS = 24 * 60 * 60 * 1000
    const UPDATE_CHECK_MODES = ['startup', '1', '3', '7', '14', '30', 'off']

    let updateCheckSessionPrefs = {
      mode: 'startup',
      lastCheckedAt: 0,
      lastResult: null,
      lastAnnouncements: [],
    }
    let startupUpdateCheckAttempted = false
    let updateCheckRunning = false
    let updateCheckInFlight = null
    const updateCheckListeners = new Set()
    let autoUpdateCheckOwners = 0
    let autoUpdateCheckTimer = null
    let autoUpdateCheckListener = null
    let autoUpdateCheckTicking = false

    function normalizeUpdateCheckMode(value) {
      const text = typeof value === 'number' ? String(value) : value
      if (text === 'first') return 'startup'
      return UPDATE_CHECK_MODES.includes(text) ? text : 'startup'
    }

    function normalizeUpdateCheckResult(value) {
      if (value === null || typeof value !== 'object') return null
      if (value.ok === true) {
        return {
          ok: true,
          latest: typeof value.latest === 'string' ? value.latest : '',
          current: typeof value.current === 'string' ? value.current : '',
          hasUpdate: value.hasUpdate === true,
          url: typeof value.url === 'string' ? value.url : '',
        }
      }
      return {
        ok: false,
        code: typeof value.code === 'string' && value.code !== '' ? value.code : 'NETWORK',
        status: Number.isFinite(value.status) ? value.status : 0,
      }
    }

    function normalizeUpdateCheckPrefs(value) {
      const raw = value !== null && typeof value === 'object' ? value : {}
      const checkedAt = Number.isFinite(raw.lastCheckedAt) && raw.lastCheckedAt > 0 ? raw.lastCheckedAt : 0
      return {
        mode: normalizeUpdateCheckMode(raw.mode),
        lastCheckedAt: checkedAt,
        lastResult: checkedAt > 0 ? normalizeUpdateCheckResult(raw.lastResult) : null,
        lastAnnouncements: checkedAt > 0 && Array.isArray(raw.lastAnnouncements) ? raw.lastAnnouncements.slice(0, 30) : [],
      }
    }

    function updateCheckStorage() {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) return localStorage
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
      } catch { /* 本地存储不可用时退回内存状态 */ }
      return null
    }

    function readUpdateCheckPrefs() {
      let stored = null
      try {
        const storage = updateCheckStorage()
        if (storage) {
          const text = storage.getItem(UPDATE_CHECK_PREF_KEY)
          if (typeof text === 'string' && text !== '') stored = JSON.parse(text)
        }
      } catch { /* 本地存储不可用时退回内存状态 */ }
      if (stored !== null && typeof stored === 'object') return normalizeUpdateCheckPrefs(stored)
      return normalizeUpdateCheckPrefs(updateCheckSessionPrefs)
    }

    function updateCheckSnapshot() {
      return { ...readUpdateCheckPrefs(), running: updateCheckRunning }
    }

    function notifyUpdateCheck() {
      const snapshot = updateCheckSnapshot()
      updateCheckListeners.forEach((listener) => {
        try { listener(snapshot) } catch { /* 单个监听器异常不影响其它视图 */ }
      })
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent(UPDATE_CHECK_EVENT, { detail: snapshot }))
        }
      } catch { /* 自定义事件不可用时忽略 */ }
    }

    function writeUpdateCheckPrefs(value) {
      const normalized = normalizeUpdateCheckPrefs(value)
      updateCheckSessionPrefs = normalized
      try {
        const storage = updateCheckStorage()
        if (storage) storage.setItem(UPDATE_CHECK_PREF_KEY, JSON.stringify(normalized))
      } catch { /* 忽略存储写入失败 */ }
      notifyUpdateCheck()
      return normalized
    }

    function subscribeUpdateCheck(listener) {
      if (typeof listener !== 'function') return () => {}
      updateCheckListeners.add(listener)
      return () => { updateCheckListeners.delete(listener) }
    }

    function updateCheckIntervalDays(mode) {
      if (!['1', '3', '7', '14', '30'].includes(mode)) return 0
      const days = Number(mode)
      return Number.isFinite(days) && days > 0 ? days : 0
    }

    function updateCheckDue(prefs, now) {
      const value = prefs !== null && typeof prefs === 'object' ? prefs : normalizeUpdateCheckPrefs(prefs)
      const stamp = Number.isFinite(now) ? now : Date.now()
      if (value.mode === 'off') return false
      if (value.mode === 'startup') return !startupUpdateCheckAttempted
      const days = updateCheckIntervalDays(value.mode)
      if (days <= 0) return false
      if (!(value.lastCheckedAt > 0)) return true
      return stamp - value.lastCheckedAt >= days * UPDATE_CHECK_DAY_MS
    }

    function setUpdateCheckMode(mode) {
      const nextMode = normalizeUpdateCheckMode(mode)
      const current = readUpdateCheckPrefs()
      if (current.mode === nextMode) return current
      return writeUpdateCheckPrefs({ ...current, mode: nextMode })
    }

    function runUpdateCheck() {
      if (updateCheckInFlight !== null) return updateCheckInFlight
      startupUpdateCheckAttempted = true
      updateCheckRunning = true
      notifyUpdateCheck()
      const task = Promise.resolve().then(async () => {
        let result = null
        let announcements = null
        try {
          const data = await request(`${API}/update`, 12000)
          result = {
            ok: true,
            latest: typeof data?.latest === 'string' ? data.latest : '',
            current: typeof data?.current === 'string' ? data.current : '',
            hasUpdate: data?.hasUpdate === true,
            url: typeof data?.url === 'string' ? data.url : '',
          }
          if (Array.isArray(data?.announcements) && data.announcements.length > 0) announcements = data.announcements
        } catch (failure) {
          result = {
            ok: false,
            code: typeof failure?.code === 'string' ? failure.code : 'NETWORK',
            status: typeof failure?.status === 'number' ? failure.status : 0,
          }
        }
        const previous = readUpdateCheckPrefs()
        updateCheckRunning = false
        updateCheckInFlight = null
        writeUpdateCheckPrefs({
          ...previous,
          lastCheckedAt: Date.now(),
          lastResult: result,
          lastAnnouncements: announcements !== null ? announcements : previous.lastAnnouncements,
        })
        return result
      })
      updateCheckInFlight = task
      return task
    }

    function clearAutoUpdateCheckTimer() {
      if (autoUpdateCheckTimer !== null) {
        clearTimeout(autoUpdateCheckTimer)
        autoUpdateCheckTimer = null
      }
    }

    function scheduleAutoUpdateCheck() {
      clearAutoUpdateCheckTimer()
      if (autoUpdateCheckOwners <= 0) return
      const prefs = readUpdateCheckPrefs()
      const days = updateCheckIntervalDays(prefs.mode)
      if (days <= 0) return
      const base = prefs.lastCheckedAt > 0 ? prefs.lastCheckedAt : Date.now()
      const remaining = base + days * UPDATE_CHECK_DAY_MS - Date.now()
      const delay = Math.max(250, Math.min(remaining, 2147483647))
      autoUpdateCheckTimer = setTimeout(() => {
        autoUpdateCheckTimer = null
        void autoUpdateCheckTick()
      }, delay)
    }

    async function autoUpdateCheckTick() {
      if (autoUpdateCheckOwners <= 0 || autoUpdateCheckTicking) return
      if (!updateCheckDue(readUpdateCheckPrefs())) {
        scheduleAutoUpdateCheck()
        return
      }
      autoUpdateCheckTicking = true
      try {
        await runUpdateCheck()
      } finally {
        autoUpdateCheckTicking = false
      }
      scheduleAutoUpdateCheck()
    }

    function startAutoUpdateCheck() {
      if (autoUpdateCheckListener !== null) return
      autoUpdateCheckListener = () => {
        if (autoUpdateCheckTicking) return
        if (updateCheckDue(readUpdateCheckPrefs())) void autoUpdateCheckTick()
        else scheduleAutoUpdateCheck()
      }
      updateCheckListeners.add(autoUpdateCheckListener)
      if (updateCheckDue(readUpdateCheckPrefs())) void autoUpdateCheckTick()
      else scheduleAutoUpdateCheck()
    }

    function stopAutoUpdateCheck() {
      clearAutoUpdateCheckTimer()
      if (autoUpdateCheckListener !== null) {
        updateCheckListeners.delete(autoUpdateCheckListener)
        autoUpdateCheckListener = null
      }
    }

    function useAutoUpdateCheck() {
      useEffect(() => {
        autoUpdateCheckOwners += 1
        if (autoUpdateCheckOwners === 1) startAutoUpdateCheck()
        return () => {
          autoUpdateCheckOwners = Math.max(0, autoUpdateCheckOwners - 1)
          if (autoUpdateCheckOwners === 0) stopAutoUpdateCheck()
        }
      }, [])
    }

    function formatUpdateCheckTime(stamp) {
      if (!Number.isFinite(stamp) || stamp <= 0) return ''
      const date = new Date(stamp)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }