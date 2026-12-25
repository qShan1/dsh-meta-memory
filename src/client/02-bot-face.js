// === 内置动态小脸：表情、反应、视线与眨眼全部由 01-bbot-vendor.js 的同一套实现驱动 ===
    // 所有出现位置（设置预览、状态联动、标题卡、空状态、水印）共用这一份渲染逻辑。
    // 拟人层：待机时自己东张西望/走神/眨眼，忙碌时边思考边嘀咕，打字时看向输入区，连续戳会晕，打盹被吵醒会弹一下。
    const BOT_FACE_NAP_AFTER_MS = 15000
    const BOT_FACE_TYPING_THROTTLE_MS = 900
    let botFaceLastActivityAt = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    let botFaceActivityBound = false
    let botFacePointer = null
    let botFaceLastTypingAt = -99999
    const botFaceWakeWatchers = new Set()
    const botFaceTypingWatchers = new Set()

    const BOT_FACE_BUSY_STATES = new Set(['loading', 'refreshing', 'searching', 'writing', 'saving'])
    const BOT_FACE_IDLE_STATES = new Set(['idle', 'empty', 'missing', 'open', 'reading', 'attention', 'noResults'])
    const BOT_FACE_SMART_VARIANTS = new Set(['hero', 'preview', 'header', 'header-bar', 'empty'])
    const BOT_FACE_GAZES = [[-0.82, -0.16], [0.82, -0.16], [-0.48, 0.44], [0.48, 0.44], [0.16, -0.58], [-0.16, 0.34], [0.7, 0.12], [-0.7, 0.12]]
    const BOT_FACE_THOUGHTS = ['curious', 'relieved', 'smug', 'thinking']
    const BOT_FACE_MICRO_REACTIONS = ['blink', 'wink', 'nod']

    function botFaceNow() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    }

    function botFaceTouchActivity(event) {
      if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
        botFacePointer = { x: event.clientX, y: event.clientY }
      }
      const now = botFaceNow()
      const wasSleeping = now - botFaceLastActivityAt >= BOT_FACE_NAP_AFTER_MS
      botFaceLastActivityAt = now
      if (!wasSleeping) return
      for (const wake of Array.from(botFaceWakeWatchers)) {
        try { wake() } catch { /* 单个小脸唤醒异常不影响其他小脸 */ }
      }
    }

    // 在输入框/正文里敲键盘时发出轻量信号：空闲的小脸会朝输入区域瞥一眼，像在听你说话。
    function botFaceOnKeydown(event) {
      botFaceTouchActivity(event)
      if (!event || event.repeat || event.isComposing) return
      const key = typeof event.key === 'string' ? event.key : ''
      if (key === '' || key === 'Escape' || key === 'Tab' || key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') return
      const target = event.target
      const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
      const isField = tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable === true)
      if (!isField && key.length !== 1 && key !== 'Backspace' && key !== 'Enter') return
      const now = botFaceNow()
      if (now - botFaceLastTypingAt < BOT_FACE_TYPING_THROTTLE_MS) return
      botFaceLastTypingAt = now
      let rect = null
      try {
        if (target && typeof target.getBoundingClientRect === 'function') rect = target.getBoundingClientRect()
      } catch { /* 取不到位置时按默认方向看 */ }
      for (const watch of Array.from(botFaceTypingWatchers)) {
        try { watch(rect) } catch { /* 忽略单个小脸异常 */ }
      }
    }

    // 全局只绑一次活动监听，供所有小脸共用，避免每个实例各挂一份 document 监听。
    function botFaceBindActivity() {
      if (botFaceActivityBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
      botFaceActivityBound = true
      for (const name of ['pointermove', 'pointerdown', 'wheel', 'touchstart']) {
        document.addEventListener(name, botFaceTouchActivity, { passive: true })
      }
      document.addEventListener('keydown', botFaceOnKeydown, { passive: true })
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) botFaceTouchActivity()
      }, { passive: true })
    }

    function botFaceCanAnimate(host) {
      try {
        if (!host || host.isConnected === false) return false
        if (typeof document !== 'undefined' && document.hidden === true) return false
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
        const root = typeof host.closest === 'function' ? host.closest('.fm-root') : null
        if (root && root.getAttribute('data-motion') === 'reduced') return false
      } catch { /* 环境不支持时按可动画处理 */ }
      return true
    }

    const BOT_FACE_DEFAULT = {
      shape: 'classic',
      eyes: 'capsule',
      color: 'auto',
      tempo: 'standard',
      follow: true,
      inHero: true,
      inWatermark: true,
      inEmpty: true,
      animate: true,
      nap: true,
      poke: true,
      liquid: false,
      react: true,
      finish: 'soft',
    }

    function botFaceDefaultPrefs() {
      return { ...BOT_FACE_DEFAULT }
    }

    function botFaceResolveAppearance(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      return {
        shape: typeof value.shape === 'string' && value.shape !== '' ? value.shape : BOT_FACE_DEFAULT.shape,
        eyes: typeof value.eyes === 'string' && value.eyes !== '' ? value.eyes : BOT_FACE_DEFAULT.eyes,
        color: typeof value.color === 'string' && value.color !== '' ? value.color : BOT_FACE_DEFAULT.color,
        tempo: typeof value.tempo === 'string' && value.tempo !== '' ? value.tempo : BOT_FACE_DEFAULT.tempo,
        follow: value.follow !== false,
        inHero: value.inHero !== false,
        inWatermark: value.inWatermark !== false,
        inEmpty: value.inEmpty !== false,
        animate: value.animate !== false,
        nap: value.nap !== false,
        poke: value.poke !== false,
        liquid: value.liquid === true,
        react: value.react !== false,
        finish: value.finish === 'flat' ? 'flat' : 'soft',
      }
    }

    // 记忆状态到小脸表情/一次性反应的映射；表情名与反应名均来自内置小脸实现。
    const BOT_FACE_STATE_MAP = {
      idle: { expression: 'idle' },
      writing: { expression: 'focus' },
      success: { expression: 'joy', reaction: 'bounce' },
      failed: { expression: 'sad', reaction: 'shake' },
      error: { expression: 'worried', reaction: 'jitter' },
      disabled: { expression: 'sleep' },
      missing: { expression: 'confused' },
      empty: { expression: 'curious' },
      loading: { expression: 'thinking' },
      open: { expression: 'curious', reaction: 'pop' },
      refreshing: { expression: 'thinking', reaction: 'nod' },
      searching: { expression: 'thinking' },
      noResults: { expression: 'confused' },
      saving: { expression: 'focus' },
      reading: { expression: 'content' },
      attention: { expression: 'thinking' },
    }

    function BotFace(props) {
      const [globalUi] = useGlobalUiPrefs()
      const overrideAppearance = props?.appearance !== null && typeof props?.appearance === 'object' ? props.appearance : null
      const appearance = botFaceResolveAppearance({
        ...(globalUi?.bot ?? {}),
        ...(overrideAppearance ?? {}),
      })
      const state = typeof props?.state === 'string' && BOT_FACE_STATE_MAP[props.state] ? props.state : 'idle'
      const rawSize = Number(props?.size)
      const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 24
      const variant = typeof props?.variant === 'string' && props.variant !== '' ? props.variant : 'inline'
      const animate = appearance.animate !== false
      const follow = props?.follow !== false && appearance.follow !== false
      const poke = appearance.poke !== false
      const react = appearance.react !== false
      const nap = appearance.nap !== false && animate && (state === 'idle' || state === 'empty' || state === 'missing' || state === 'reading' || state === 'attention' || state === 'noResults')
      const smart = animate && props?.smart !== false && BOT_FACE_SMART_VARIANTS.has(variant)
      const customColor = typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color) ? appearance.color : ''
      const info = BOT_FACE_STATE_MAP[state] || BOT_FACE_STATE_MAP.idle
      const infoRef = useRef(info)
      infoRef.current = info
      const hostRef = useRef(null)
      const faceRef = useRef(null)
      const prevStateRef = useRef(null)
      const sleepingRef = useRef(false)
      const pokeRef = useRef({ times: [], timer: null })

      useEffect(() => {
        const host = hostRef.current
        if (!host || typeof BbotFaceLib === 'undefined' || !BbotFaceLib || typeof BbotFaceLib.createFace !== 'function') return undefined
        let face = null
        try {
          face = BbotFaceLib.createFace(host, {
            expression: infoRef.current.expression,
            pupils: false,
            track: follow,
            blink: animate,
            idle: animate,
          })
        } catch {
          return undefined
        }
        faceRef.current = face
        return () => {
          faceRef.current = null
          try { face.destroy() } catch { /* 宿主销毁阶段忽略 */ }
        }
      }, [follow, animate])

      useEffect(() => () => {
        const pokeState = pokeRef.current
        if (pokeState.timer !== null) clearTimeout(pokeState.timer)
        pokeState.timer = null
      }, [])

      useEffect(() => {
        const face = faceRef.current
        const host = hostRef.current
        if (!face || !host) return undefined
        let disposed = false
        let sleeping = false
        let napTimer = null
        let ambientTimer = null
        const timers = new Set()
        sleepingRef.current = false
        const later = (fn, ms) => {
          if (typeof setTimeout !== 'function') return null
          const timer = setTimeout(() => {
            timers.delete(timer)
            if (!disposed) fn()
          }, ms)
          if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
          timers.add(timer)
          return timer
        }
        const clearTimers = () => {
          for (const timer of timers) clearTimeout(timer)
          timers.clear()
        }
        const applyExpression = (name) => {
          try { face.setExpression(name) } catch { /* 表情名兼容保护 */ }
          try { face.talk(0) } catch { /* 忽略嘴型重置 */ }
        }
        applyExpression(info.expression)
        const prev = prevStateRef.current
        prevStateRef.current = state
        if (prev !== null && prev !== state && react && info.reaction) {
          try { face.react(info.reaction) } catch { /* 反应名兼容保护 */ }
        }

        let thinkStep = 0
        const ambientDelay = () => (BOT_FACE_BUSY_STATES.has(state) ? 900 + Math.random() * 850 : 3200 + Math.random() * 2800)
        const ambientTick = () => {
          ambientTimer = null
          if (disposed) return
          if (sleeping || !botFaceCanAnimate(host)) {
            ambientTimer = later(ambientTick, 4500)
            return
          }
          if (BOT_FACE_BUSY_STATES.has(state)) {
            // 忙碌时不是干等：目光在内容区域来回扫、偶尔小嘴微动，像在边看边想。
            thinkStep += 1
            const gaze = BOT_FACE_GAZES[thinkStep % BOT_FACE_GAZES.length]
            try { face.look(gaze[0] * 0.62, gaze[1] * 0.5 + 0.12, 1100) } catch { /* 忽略 */ }
            if (Math.random() < (state === 'writing' ? 0.4 : 0.32)) {
              try { face.talk(0.14 + Math.random() * 0.2, { wide: 0.18, round: 0.55 }) } catch { /* 忽略 */ }
              later(() => { if (!disposed && !sleeping) { try { face.talk(0) } catch { /* 忽略 */ } } }, 220 + Math.random() * 140)
            }
          } else if (BOT_FACE_IDLE_STATES.has(state)) {
            const roll = Math.random()
            if (roll < 0.56) {
              const gaze = BOT_FACE_GAZES[Math.floor(Math.random() * BOT_FACE_GAZES.length)]
              try { face.look(gaze[0], gaze[1], 900 + Math.random() * 500) } catch { /* 忽略 */ }
            } else if (roll < 0.8 && react) {
              const reaction = BOT_FACE_MICRO_REACTIONS[Math.floor(Math.random() * BOT_FACE_MICRO_REACTIONS.length)]
              try { face.react(reaction) } catch { /* 忽略 */ }
            } else if (roll < 0.95) {
              const mood = BOT_FACE_THOUGHTS[Math.floor(Math.random() * BOT_FACE_THOUGHTS.length)]
              if (mood !== info.expression) {
                applyExpression(mood)
                later(() => { if (!disposed && !sleeping) applyExpression(info.expression) }, 850 + Math.random() * 450)
              }
            }
          }
          ambientTimer = later(ambientTick, ambientDelay())
        }
        if (smart && (BOT_FACE_BUSY_STATES.has(state) || BOT_FACE_IDLE_STATES.has(state))) {
          ambientTimer = later(ambientTick, BOT_FACE_BUSY_STATES.has(state) ? 850 + Math.random() * 500 : 3200 + Math.random() * 2600)
        }

        const onTyping = (rect) => {
          if (disposed || sleeping || !smart || !BOT_FACE_IDLE_STATES.has(state) || !botFaceCanAnimate(host)) return
          let dx = 0.35
          let dy = 0.45
          try {
            if (rect && typeof host.getBoundingClientRect === 'function' && Number.isFinite(rect.left) && Number.isFinite(rect.top)) {
              const hr = host.getBoundingClientRect()
              if (hr.width > 0 && hr.height > 0) {
                dx = Math.max(-1, Math.min(1, ((Number(rect.left) + Number(rect.width || 0) / 2) - (hr.left + hr.width / 2)) / 320))
                dy = Math.max(-1, Math.min(1, ((Number(rect.top) + Number(rect.height || 0) / 2) - (hr.top + hr.height / 2)) / 220))
              }
            }
          } catch { /* 位置算不出来时用默认视线 */ }
          try { face.look(dx, dy, 950) } catch { /* 忽略 */ }
        }
        if (smart) botFaceTypingWatchers.add(onTyping)

        const wake = () => {
          const wasSleeping = sleeping
          sleeping = false
          sleepingRef.current = false
          applyExpression(info.expression)
          if (wasSleeping && smart && botFaceCanAnimate(host)) {
            try {
              const hr = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null
              if (hr && hr.width > 0 && botFacePointer) {
                const dx = Math.max(-1, Math.min(1, (botFacePointer.x - (hr.left + hr.width / 2)) / 220))
                const dy = Math.max(-1, Math.min(1, (botFacePointer.y - (hr.top + hr.height / 2)) / 180))
                face.look(dx, dy, 700)
              }
            } catch { /* 忽略 */ }
            if (react) {
              try { face.react('boing') } catch { /* 忽略 */ }
            }
          }
          arm()
        }
        const arm = () => {
          if (napTimer !== null) clearTimeout(napTimer)
          const wait = Math.max(0, BOT_FACE_NAP_AFTER_MS - (botFaceNow() - botFaceLastActivityAt))
          napTimer = setTimeout(() => {
            napTimer = null
            if (disposed) return
            if (botFaceNow() - botFaceLastActivityAt >= BOT_FACE_NAP_AFTER_MS) {
              sleeping = true
              sleepingRef.current = true
              applyExpression('sleep')
            } else arm()
          }, wait + 20)
          if (napTimer !== null && typeof napTimer === 'object' && typeof napTimer.unref === 'function') napTimer.unref()
        }
        if (smart || nap) botFaceBindActivity()
        if (nap && typeof setTimeout === 'function') {
          botFaceWakeWatchers.add(wake)
          arm()
        }
        return () => {
          disposed = true
          clearTimers()
          if (ambientTimer !== null) clearTimeout(ambientTimer)
          if (napTimer !== null) clearTimeout(napTimer)
          botFaceWakeWatchers.delete(wake)
          botFaceTypingWatchers.delete(onTyping)
          try { face.talk(0) } catch { /* 忽略 */ }
          sleepingRef.current = false
        }
      }, [state, react, nap, animate, follow, smart])

      const onPoke = (event) => {
        const face = faceRef.current
        const host = hostRef.current
        if (face && poke) {
          let dx = 0
          let hasDir = false
          if (host && event && event.detail > 0 && typeof host.getBoundingClientRect === 'function' && Number.isFinite(event.clientX)) {
            try {
              const rect = host.getBoundingClientRect()
              if (rect.width > 0) {
                dx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1))
                hasDir = true
              }
            } catch { /* 忽略 */ }
          }
          const pokeState = pokeRef.current
          const now = botFaceNow()
          pokeState.times = pokeState.times.filter((at) => now - at < 2400)
          pokeState.times.push(now)
          if (pokeState.timer !== null) {
            clearTimeout(pokeState.timer)
            pokeState.timer = null
          }
          if (pokeState.times.length >= 3) {
            // 连续戳三次：晕一下，过会儿自己恢复当前状态的表情。
            pokeState.times = []
            try { face.setExpression('dizzy') } catch { /* 忽略 */ }
            try { face.react('jitter') } catch { /* 忽略 */ }
            try { face.talk(0) } catch { /* 忽略 */ }
            if (typeof setTimeout === 'function') {
              pokeState.timer = setTimeout(() => {
                pokeState.timer = null
                const current = faceRef.current
                if (current && !sleepingRef.current) {
                  try { current.setExpression(infoRef.current.expression) } catch { /* 忽略 */ }
                  try { current.talk(0) } catch { /* 忽略 */ }
                }
              }, 1100)
              if (typeof pokeState.timer === 'object' && typeof pokeState.timer.unref === 'function') pokeState.timer.unref()
            }
          } else {
            const reaction = pokeState.times.length === 1 ? 'boing' : 'wink'
            try { face.react(reaction) } catch { /* 忽略 */ }
          }
          if (hasDir && botFaceCanAnimate(host)) {
            try { face.look(dx, 0, 520) } catch { /* 忽略 */ }
          }
        }
        if (typeof props?.onClick === 'function') props.onClick(event)
      }

      const stateSkin = state === 'failed' || state === 'error'
        ? 'var(--dsw-alias-state-error-primary, #cf222e)'
        : (state === 'disabled' ? 'var(--dsw-alias-label-tertiary, #8b949e)' : 'var(--fm-face-color, var(--fm-accent))')
      const style = {
        width: size,
        height: size,
        '--face-skin': stateSkin,
        '--face-ink': '#ffffff',
        '--face-ring': 'transparent',
      }
      if (customColor) style['--fm-face-color'] = customColor
      return h('span', {
        ref: hostRef,
        className: `fm-bot-face fm-face-host${typeof props?.className === 'string' && props.className !== '' ? ` ${props.className}` : ''}`,
        style,
        role: 'presentation',
        'aria-hidden': 'true',
        'data-bot-face': '1',
        'data-state': state,
        'data-variant': variant,
        'data-botcolor': appearance.color,
        'data-bot-anim': animate ? 'on' : 'off',
        'data-bot-smart': smart ? 'on' : 'off',
        'data-react': react ? 'on' : 'off',
        onClick: onPoke,
      })
    }