// 宿主输入框适配层：集中维护 DOM 选择器、可见性判断、聚焦与诊断信息。
    // 宿主升级导致 DOM 结构变化时，只需调整这里的常量与探测逻辑。
    const HOST_COMPOSER_SELECTORS = Object.freeze({
      input: '[data-composer-input]',
      sessionScope: (escapedSessionId) => `[data-conversation-session="${escapedSessionId}"]`,
    })
    const hostComposerDiagnostics = {
      lastResult: '',
      lastIssue: '',
      updatedAt: 0,
    }

    function escapeCssAttributeValue(value) {
      return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '\\a ')
    }

    /** 判断输入框是否仍可见且连接在文档中；探测能力缺失时按可见处理，避免测试或旧宿主流失效。 */
    function isNodeVisible(node) {
      if (node === null || node === undefined) return false
      try {
        if (node.isConnected === false) return false
        if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) return false
        if (typeof node.getBoundingClientRect === 'function') {
          const rect = node.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) return false
        }
        if (node.ownerDocument?.defaultView && typeof node.ownerDocument.defaultView.getComputedStyle === 'function') {
          const style = node.ownerDocument.defaultView.getComputedStyle(node)
          if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
        }
      } catch { return false }
      return true
    }

    function hostComposerLookup(sessionId) {
      const result = {
        supported: false,
        scopedSupported: false,
        inputCount: 0,
        visibleCount: 0,
        scopedCount: 0,
        element: null,
        source: 'none',
      }
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return result
      result.supported = typeof document.querySelector === 'function' || typeof document.querySelectorAll === 'function'
      let all = []
      try {
        all = Array.from(document.querySelectorAll(HOST_COMPOSER_SELECTORS.input)).filter(Boolean)
      } catch {
        result.source = 'query-error'
        return result
      }
      const visible = all.filter(isNodeVisible)
      result.inputCount = all.length
      result.visibleCount = visible.length

      const sid = typeof sessionId === 'string' ? sessionId : ''
      if (typeof document.querySelector === 'function' && sid !== '') {
        result.scopedSupported = true
        const scopedSelector = `${HOST_COMPOSER_SELECTORS.sessionScope(escapeCssAttributeValue(sid))} ${HOST_COMPOSER_SELECTORS.input}`
        let scoped = []
        try {
          if (typeof document.querySelectorAll === 'function') {
            scoped = Array.from(document.querySelectorAll(scopedSelector)).filter(Boolean)
          }
        } catch { scoped = [] }
        if (scoped.length === 0) {
          try {
            const first = document.querySelector(scopedSelector)
            if (first !== null && first !== undefined) scoped = [first]
          } catch { scoped = [] }
        }
        if (scoped.length > 0) {
          result.scopedCount = scoped.length
          result.inputCount = Math.max(result.inputCount, scoped.length)
          const scopedVisible = scoped.filter(isNodeVisible)
          const picked = scopedVisible[0] ?? scoped[0]
          result.element = picked
          result.source = isNodeVisible(picked) ? 'session-scoped' : 'session-scoped-hidden'
          return result
        }
      }

      const picked = visible[0] ?? all[0] ?? null
      result.element = picked
      if (picked === null) result.source = 'none'
      else result.source = isNodeVisible(picked) ? 'visible-fallback' : 'hidden-fallback'
      return result
    }

    function findComposerInput(sessionId) {
      return hostComposerLookup(sessionId).element
    }

    function noteHostComposerResult(result, issue = '') {
      hostComposerDiagnostics.lastResult = result
      hostComposerDiagnostics.lastIssue = issue
      hostComposerDiagnostics.updatedAt = Date.now()
    }

    function markHostComposerCopied() {
      hostComposerDiagnostics.lastResult = 'copied'
      hostComposerDiagnostics.updatedAt = Date.now()
    }

    function currentHostComposerIssue() {
      return hostComposerDiagnostics.lastIssue
    }

    function focusComposerInput(sessionId) {
      const editor = findComposerInput(sessionId)
      if (editor === null) return false
      try { if (typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' }) } catch { /* 滚动失败只影响视口定位 */ }
      try { if (typeof editor.focus === 'function') editor.focus({ preventScroll: true }) } catch {
        try { if (typeof editor.focus === 'function') editor.focus() } catch { /* 聚焦失败时保留草稿 */ }
      }
      return true
    }

    function scheduleComposerFocus(sessionId) {
      const run = () => { focusComposerInput(sessionId) }
      run()
      try {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
        else if (typeof setTimeout === 'function') setTimeout(run, 0)
      } catch { /* 没有帧调度时只保留立即聚焦 */ }
    }

    /** 返回可读的宿主桥接诊断快照；不含会话 ID、提示词或记忆内容。 */
    function hostComposerDiagnose() {
      const probe = hostComposerLookup(composerBridge.sessionId)
      const selectedVisible = probe.element !== null && isNodeVisible(probe.element)
      return {
        version: PLUGIN_VERSION,
        domSupported: probe.supported,
        sessionScopedSupported: probe.scopedSupported,
        inputCount: probe.inputCount,
        visibleCount: probe.visibleCount,
        selected: probe.element !== null,
        selectedVisible,
        source: probe.source,
        bridgeReady: composerBridge.actions !== null && typeof composerBridge.actions?.setDraft === 'function',
        hasDraft: composerBridge.hasDraft === true,
        lastResult: hostComposerDiagnostics.lastResult,
        lastIssue: hostComposerDiagnostics.lastIssue,
        updatedAt: hostComposerDiagnostics.updatedAt,
      }
    }

    try {
      if (typeof window !== 'undefined' && window !== null) {
        Object.defineProperty(window, '__dshMetaMemoryDebug', {
          configurable: true,
          value: Object.freeze({ composer: () => hostComposerDiagnose() }),
        })
      }
    } catch { /* 调试入口不可用不影响输入框桥接 */ }