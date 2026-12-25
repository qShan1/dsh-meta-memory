// === 内置动态小脸：表情、反应、视线与眨眼全部由 01-bbot-vendor.js 的同一套实现驱动 ===
    // 所有出现位置（设置预览、状态联动、标题卡、空状态、水印、背景飘浮）共用这一份渲染逻辑。
    const BOT_FACE_NAP_AFTER_MS = 15000
    let botFaceLastActivityAt = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    let botFaceActivityBound = false
    const botFaceWakeWatchers = new Set()

    function botFaceNow() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    }

    function botFaceTouchActivity() {
      const now = botFaceNow()
      const wasSleeping = now - botFaceLastActivityAt >= BOT_FACE_NAP_AFTER_MS
      botFaceLastActivityAt = now
      if (!wasSleeping) return
      for (const wake of Array.from(botFaceWakeWatchers)) {
        try { wake() } catch { /* 单个小脸唤醒异常不影响其他小脸 */ }
      }
    }

    // 全局只绑一次活动监听，供所有开启打盹的小脸共用，避免每个实例各挂一份 document 监听。
    function botFaceBindActivity() {
      if (botFaceActivityBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
      botFaceActivityBound = true
      for (const name of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
        document.addEventListener(name, botFaceTouchActivity, { passive: true })
      }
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
      drift: true,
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
        drift: value.drift !== false,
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
      const nap = appearance.nap !== false && animate && (state === 'idle' || state === 'empty' || state === 'missing')
      const customColor = typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color) ? appearance.color : ''
      const info = BOT_FACE_STATE_MAP[state] || BOT_FACE_STATE_MAP.idle
      const infoRef = useRef(info)
      infoRef.current = info
      const hostRef = useRef(null)
      const faceRef = useRef(null)
      const prevStateRef = useRef(null)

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

      useEffect(() => {
        const face = faceRef.current
        if (!face) return undefined
        const applyExpression = (name) => {
          try { face.setExpression(name) } catch { /* 表情名兼容保护 */ }
        }
        applyExpression(info.expression)
        const prev = prevStateRef.current
        prevStateRef.current = state
        if (prev !== null && prev !== state && react) {
          try { face.react(info.reaction || 'pop') } catch { /* 反应名兼容保护 */ }
        }
        if (!nap || typeof setTimeout !== 'function') return undefined
        let timer = null
        const arm = () => {
          if (timer !== null) clearTimeout(timer)
          const wait = Math.max(0, BOT_FACE_NAP_AFTER_MS - (botFaceNow() - botFaceLastActivityAt))
          timer = setTimeout(() => {
            timer = null
            if (botFaceNow() - botFaceLastActivityAt >= BOT_FACE_NAP_AFTER_MS) applyExpression('sleep')
            else arm()
          }, wait + 20)
          if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
        }
        const wake = () => {
          applyExpression(info.expression)
          arm()
        }
        botFaceBindActivity()
        botFaceWakeWatchers.add(wake)
        arm()
        return () => {
          if (timer !== null) clearTimeout(timer)
          botFaceWakeWatchers.delete(wake)
        }
      }, [state, react, nap, animate, follow])

      const onPoke = (event) => {
        const face = faceRef.current
        if (face && poke) {
          const host = hostRef.current
          if (host && event && event.detail > 0 && typeof host.getBoundingClientRect === 'function' && Number.isFinite(event.clientX)) {
            const rect = host.getBoundingClientRect()
            const dir = rect.width > 0 ? Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)) : 0
            try { face.look(dir, 0, 520) } catch { /* 忽略 */ }
          }
          try { face.react('boing') } catch { /* 忽略 */ }
        }
        if (typeof props?.onClick === 'function') props.onClick(event)
      }

      const style = {
        width: size,
        height: size,
        '--face-skin': 'var(--fm-face-color, var(--fm-accent))',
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
        'data-drift': appearance.drift ? 'on' : 'off',
        'data-react': react ? 'on' : 'off',
        onClick: onPoke,
      })
    }

    /** 背景飘浮小机器人：远景贴近后景、近景偶尔游到界面前方，纯装饰且不拦截卡片点击。 */
    function BotDriftLayer() {
      const [globalUi] = useGlobalUiPrefs()
      const [poked, setPoked] = useState('')
      const pokeTimer = useRef(null)
      useEffect(() => () => { if (pokeTimer.current !== null) clearTimeout(pokeTimer.current) }, [])
      if (globalUi?.bot?.drift === false) return null
      const pokeBot = (key) => {
        setPoked(key)
        if (pokeTimer.current !== null) clearTimeout(pokeTimer.current)
        pokeTimer.current = setTimeout(() => { pokeTimer.current = null; setPoked('') }, 780)
      }
      return [
        h('div', { key: 'drift-back', className: 'fm-drift-layer fm-drift-back', 'aria-hidden': 'true' },
          h('span', { className: `fm-drift-bot fm-drift-bot-a${poked === 'a' ? ' is-poked' : ''}`, onClick: () => pokeBot('a') },
            h(BotFace, { state: 'idle', size: 16, variant: 'drift', follow: false, appearance: { animate: false, follow: false } }),
          ),
          h('span', { className: `fm-drift-bot fm-drift-bot-b${poked === 'b' ? ' is-poked' : ''}`, onClick: () => pokeBot('b') },
            h(BotFace, { state: 'missing', size: 21, variant: 'drift', follow: false, appearance: { animate: false, follow: false } }),
          ),
        ),
        h('div', { key: 'drift-front', className: 'fm-drift-layer fm-drift-front', 'aria-hidden': 'true' },
          h('span', { className: `fm-drift-bot fm-drift-bot-c${poked === 'c' ? ' is-poked' : ''}`, onClick: () => pokeBot('c') },
            h(BotFace, { state: 'idle', size: 20, variant: 'drift', follow: false, appearance: { animate: false, follow: false } }),
          ),
        ),
      ]
    }