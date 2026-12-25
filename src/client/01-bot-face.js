// === Grok 风格动态小脸：一个扁平身体 + 两只眼睛，没有嘴和手臂 ===
    // 状态靠眼神、眼型、眨眼、微倾和节奏表达；每帧只改 SVG 属性，不触发 React 重渲染。
    // 组件效果尊重 prefers-reduced-motion 与 .fm-root[data-motion="reduced"]，并在页面隐藏时暂停。
    // 造型、眼型、配色、节奏与出现位置由全局「小脸定制」偏好决定，组件自身订阅，避免层层传参。
    let botFaceUid = 0
    const BOT_FACE_NAP_AFTER_MS = 15000
    let botFaceLastActivityAt = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    let botFaceActivityBound = false
    let botFacePointerX = 0
    let botFacePointerY = 0
    let botFacePointerSeen = false
    function botFaceNow() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
    }
    function botFaceTouchActivity(event) {
      botFaceLastActivityAt = botFaceNow()
      if (event === null || typeof event !== 'object' || event.type !== 'pointermove') return
      const x = Number(event.clientX)
      const y = Number(event.clientY)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      botFacePointerX = x
      botFacePointerY = y
      botFacePointerSeen = true
    }
    function botFaceClearPointer() {
      botFacePointerSeen = false
    }
    // 全局只绑一次活动/指针监听，供所有小脸实例共用，避免每个实例各挂一份 document 监听。
    function botFaceBindActivity() {
      if (botFaceActivityBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
      botFaceActivityBound = true
      document.addEventListener('pointermove', botFaceTouchActivity, { passive: true })
      for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
        document.addEventListener(name, botFaceTouchActivity, { passive: true })
      }
      document.addEventListener('mouseleave', botFaceClearPointer)
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('blur', botFaceClearPointer)
      }
    }
    // 全插件共用一个 rAF 调度器：多个小脸不再各自常驻一帧回调，页面隐藏时整个循环暂停。
    const botFaceTickers = new Set()
    let botFaceTickerRaf = 0
    let botFaceTickerBound = false
    function botFaceTickerStart() {
      if (botFaceTickerRaf !== 0 || botFaceTickers.size === 0 || typeof requestAnimationFrame !== 'function') return
      if (typeof document !== 'undefined' && document.hidden === true) return
      botFaceTickerRaf = requestAnimationFrame(botFaceTick)
    }
    function botFaceTick(stamp) {
      botFaceTickerRaf = 0
      const now = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : botFaceNow()
      if (typeof document !== 'undefined' && document.hidden === true) return
      for (const tick of Array.from(botFaceTickers)) {
        if (typeof document !== 'undefined' && document.hidden === true) return
        try { tick(now) } catch { /* 单个实例异常不影响其他小脸 */ }
      }
      botFaceTickerStart()
    }
    function botFaceSubscribe(tick) {
      botFaceTickers.add(tick)
      if (!botFaceTickerBound && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        botFaceTickerBound = true
        document.addEventListener('visibilitychange', () => {
          if (document.hidden === true) {
            if (botFaceTickerRaf !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(botFaceTickerRaf)
            botFaceTickerRaf = 0
            return
          }
          botFaceTickerStart()
        })
      }
      botFaceTickerStart()
      return () => {
        botFaceTickers.delete(tick)
        if (botFaceTickers.size === 0 && botFaceTickerRaf !== 0 && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(botFaceTickerRaf)
          botFaceTickerRaf = 0
        }
      }
    }
    const BOT_FACE_BASE = { leftX: 36, rightX: 64, eyeY: 47, eyeW: 11.5, eyeH: 24 }
    const BOT_FACE_SHAPE_IDS = ['classic', 'round', 'wide', 'outline', 'pill', 'squircle', 'tall', 'hexagon', 'drop', 'cloud']
    const BOT_FACE_EYE_IDS = ['capsule', 'round', 'wide', 'dot', 'tall', 'oval', 'slanted']
    const BOT_FACE_TEMPO_IDS = ['calm', 'standard', 'lively']
    const BOT_FACE_SHAPE_SPECS = {
      classic: {
        x: 12, y: 12, w: 76, h: 76, rx: 28,
        leftX: BOT_FACE_BASE.leftX, rightX: BOT_FACE_BASE.rightX, eyeY: BOT_FACE_BASE.eyeY,
        gloss: { cx: 30, cy: 22, rx: 14, ry: 5.5, rot: -18 },
      },
      round: {
        x: 10, y: 10, w: 80, h: 80, rx: 39,
        leftX: 36, rightX: 64, eyeY: 48,
        gloss: { cx: 31, cy: 21, rx: 13, ry: 5, rot: -20 },
      },
      wide: {
        x: 6, y: 17, w: 88, h: 66, rx: 30,
        leftX: 34, rightX: 66, eyeY: 50,
        gloss: { cx: 27, cy: 26, rx: 15, ry: 4.8, rot: -15 },
      },
      outline: {
        x: 12, y: 12, w: 76, h: 76, rx: 28,
        leftX: BOT_FACE_BASE.leftX, rightX: BOT_FACE_BASE.rightX, eyeY: BOT_FACE_BASE.eyeY,
        gloss: null, stroke: 5.2,
      },
      pill: {
        x: 6, y: 17, w: 88, h: 66, rx: 33,
        leftX: 35, rightX: 65, eyeY: 50,
        gloss: { cx: 30, cy: 27, rx: 15, ry: 4.6, rot: -14 },
      },
      squircle: {
        x: 8, y: 10, w: 84, h: 80, rx: 25,
        leftX: 36, rightX: 64, eyeY: 49,
        gloss: { cx: 30, cy: 22, rx: 14, ry: 5.2, rot: -18 },
      },
      tall: {
        x: 18, y: 7, w: 64, h: 86, rx: 27,
        leftX: 38, rightX: 62, eyeY: 47,
        gloss: { cx: 35, cy: 20, rx: 11, ry: 5, rot: -18 },
      },
      // 参考 Grok Bot 的扁平几何轮廓：六边形、水滴与云朵用 path 绘制，造型不同但眼睛仍是同一套。
      hexagon: {
        x: 12, y: 9, w: 76, h: 82, rx: 20,
        path: 'M50 7 L86 28 L86 72 L50 93 L14 72 L14 28 Z',
        leftX: 37, rightX: 63, eyeY: 48,
        gloss: { cx: 32, cy: 24, rx: 12, ry: 4.4, rot: -16 },
      },
      drop: {
        x: 10, y: 7, w: 80, h: 84, rx: 38,
        path: 'M50 5 C63 22 88 42 88 62 C88 81 72 94 50 94 C28 94 12 81 12 62 C12 42 37 22 50 5 Z',
        leftX: 37, rightX: 63, eyeY: 56,
        gloss: { cx: 33, cy: 42, rx: 11, ry: 4.2, rot: -22 },
      },
      cloud: {
        x: 6, y: 18, w: 88, h: 68, rx: 30,
        path: 'M26 84 C12 84 4 72 5 59 C6 46 16 37 30 36 C34 21 46 12 60 14 C73 16 82 26 84 41 C93 45 97 55 95 66 C93 77 83 84 71 84 Z',
        leftX: 38, rightX: 64, eyeY: 55,
        gloss: { cx: 36, cy: 30, rx: 13, ry: 4.4, rot: -14 },
      },
    }
    // 状态按钮里的横向圆角条矩形（200×100 画布，中间是两只常规比例的眼睛）。
    const BOT_FACE_HEADER_BAR = {
      x: 6, y: 14, w: 188, h: 72, rx: 25,
      leftX: 78, rightX: 122, eyeY: 50,
      gloss: { cx: 54, cy: 27, rx: 30, ry: 4.4, rot: -10 },
    }
    const BOT_FACE_EYE_SPECS = {
      capsule: { w: 11.5, h: 24 },
      round: { w: 14.5, h: 14.5 },
      wide: { w: 17, h: 8 },
      dot: { w: 8.5, h: 8.5 },
      tall: { w: 8.5, h: 27 },
      oval: { w: 15, h: 11 },
      slanted: { w: 10.5, h: 25, slant: 11 },
    }
    const BOT_FACE_TEMPO_SPECS = {
      calm: { speed: 0.72, amp: 0.68, blink: 1.35, gazeHold: 1.35, follow: 0.78 },
      standard: { speed: 1, amp: 1, blink: 1, gazeHold: 1, follow: 1 },
      lively: { speed: 1.32, amp: 1.3, blink: 0.78, gazeHold: 0.76, follow: 1.18 },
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
    const BOT_FACE_PRESETS = {
      idle: { sy: 1, sx: 1, rotL: 0, rotR: 0, tilt: 0, eyeDrop: 0, bodyY: 0, dim: 1 },
      writing: { sy: 0.66, sx: 1.04, rotL: 0, rotR: 0, tilt: -0.8, eyeDrop: -0.6, bodyY: 0.4, dim: 1 },
      success: { sy: 0.3, sx: 1.14, rotL: 30, rotR: -30, tilt: 0, eyeDrop: -1.6, bodyY: 0, dim: 1 },
      failed: { sy: 0.62, sx: 1, rotL: -17, rotR: 17, tilt: 2.2, eyeDrop: 1.8, bodyY: 1.2, dim: 0.92 },
      error: { sy: 0.54, sx: 1, rotL: -20, rotR: 20, tilt: -3, eyeDrop: 2, bodyY: 1.5, dim: 1 },
      disabled: { sy: 0.28, sx: 1, rotL: 0, rotR: 0, tilt: 0, eyeDrop: 1.2, bodyY: 1.4, dim: 0.58 },
      missing: { sy: 1.08, sx: 1, rotL: 0, rotR: 0, tilt: 4.5, eyeDrop: 0, bodyY: 0, dim: 1 },
      empty: { sy: 1.04, sx: 1, rotL: 0, rotR: 0, tilt: 0, eyeDrop: -0.5, bodyY: 0, dim: 0.96 },
      loading: { sy: 0.88, sx: 1, rotL: 0, rotR: 0, tilt: 2, eyeDrop: -1, bodyY: 0, dim: 0.94 },
      open: { sy: 1, sx: 1, rotL: 0, rotR: 0, tilt: -2.6, eyeDrop: 0, bodyY: 0, dim: 1 },
    }
    const BOT_FACE_IDLE_GAZE = [
      [0, 0], [0.42, -0.1], [-0.34, 0.08], [0.16, 0.3], [-0.48, -0.12],
      [0.52, 0.06], [0, 0], [-0.24, 0.26], [0.3, -0.3], [0.08, 0],
    ]
    const BOT_FACE_IDLE_HOLD = [2600, 1900, 1700, 2200, 1800, 2100, 2800, 1700, 1900, 2400]
    // 原生小表情：待机时偶尔换一下眼神，像真在发呆、打量或突然精神一下；只改眼睛与轻微姿态，不打断呼吸节奏。
    const BOT_FACE_IDLE_BEATS = [
      { kind: 'squint', ms: 520 },
      { kind: 'wide', ms: 460 },
      { kind: 'smirk', ms: 620 },
      { kind: 'peek', ms: 560 },
      { kind: 'happy', ms: 540 },
    ]
    // 状态切换时的一次性身体反应：成功弹跳、打开轻弹、失败抖动/歪斜、缺入口左右张望。
    const BOT_FACE_STATE_REACTIONS = {
      success: { kind: 'bounce', ms: 620 },
      open: { kind: 'pop', ms: 440 },
      failed: { kind: 'shake', ms: 540 },
      error: { kind: 'jitter', ms: 560 },
      missing: { kind: 'wobble', ms: 600 },
    }

    function botFaceResolveAppearance(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const shape = BOT_FACE_SHAPE_IDS.includes(value.shape) ? value.shape : BOT_FACE_DEFAULT.shape
      const eyes = BOT_FACE_EYE_IDS.includes(value.eyes) ? value.eyes : BOT_FACE_DEFAULT.eyes
      const tempo = BOT_FACE_TEMPO_IDS.includes(value.tempo) ? value.tempo : BOT_FACE_DEFAULT.tempo
      const color = typeof value.color === 'string' && value.color !== '' ? value.color : BOT_FACE_DEFAULT.color
      return {
        shape,
        eyes,
        color,
        tempo,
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

    function botFaceHeaderShape(shape) {
      return {
        ...BOT_FACE_HEADER_BAR,
        rx: shape === 'round' ? 36 : (shape === 'wide' ? 18 : 25),
      }
    }

    // 液态水波：预生成一条周期 100 的静态波浪路径，由 CSS 平移 + 上升过渡驱动，
    // 不再逐帧拼 SVG path 字符串，避免多实例 rAF 掉帧。
    function botFaceLiquidWavePath(baseY, amp, phase) {
      const yAt = (x) => baseY + Math.sin((x / 100) * Math.PI * 2 + phase) * amp + Math.sin((x / 50) * Math.PI * 2 + phase * 0.7) * amp * 0.34
      let d = `M -100 170 L -100 ${yAt(-100).toFixed(2)}`
      for (let x = -96; x <= 300; x += 4) d += ` L ${x} ${yAt(x).toFixed(2)}`
      d += ' L 300 170 Z'
      return d
    }
    const BOT_FACE_LIQUID_BACK = botFaceLiquidWavePath(24, 4.6, 0.4)
    const BOT_FACE_LIQUID_FRONT = botFaceLiquidWavePath(31, 3.8, 2.1)

    function botFaceBodyAttrs(shape) {
      return { x: shape.x, y: shape.y, width: shape.w, height: shape.h, rx: shape.rx }
    }

    function botFaceEyeAttrs(cx, cy, width, height, rotation) {
      const attrs = {
        x: +(cx - width / 2).toFixed(2),
        y: +(cy - height / 2).toFixed(2),
        width: +width.toFixed(2),
        height: +height.toFixed(2),
        rx: +(Math.min(width, height) / 2).toFixed(2),
      }
      if (Math.abs(rotation) > 0.01) attrs.transform = `rotate(${rotation.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})`
      return attrs
    }

    function botFaceStaticPose(state, appearance, headerBar = false) {
      const preset = BOT_FACE_PRESETS[state] || BOT_FACE_PRESETS.idle
      const app = botFaceResolveAppearance(appearance)
      const baseShape = BOT_FACE_SHAPE_SPECS[app.shape] || BOT_FACE_SHAPE_SPECS.classic
      const shape = headerBar ? botFaceHeaderShape(app.shape) : baseShape
      const eye = BOT_FACE_EYE_SPECS[app.eyes] || BOT_FACE_EYE_SPECS.capsule
      const eyeScale = headerBar ? 1.65 : 1
      const width = eye.w * eyeScale * preset.sx
      const leftH = Math.max(1.2, eye.h * eyeScale * preset.sy)
      const rightH = Math.max(1.2, eye.h * eyeScale * preset.sy * (preset.winkR ?? 1))
      const cy = shape.eyeY + (preset.eyeDrop || 0)
      const centerX = headerBar ? 100 : 50
      const slant = eye.slant || 0
      return {
        left: botFaceEyeAttrs(shape.leftX, cy, width, leftH, (preset.rotL || 0) + slant),
        right: botFaceEyeAttrs(shape.rightX, cy, width, rightH, (preset.rotR || 0) - slant),
        bodyTransform: `translate(${centerX} ${+(50 + (preset.bodyY || 0)).toFixed(2)}) rotate(${+(preset.tilt || 0).toFixed(2)}) translate(-${centerX} -50)`,
        opacity: preset.dim ?? 1,
      }
    }

    // 欠阻尼弹簧：状态切换时让眼睛与身体在目标姿态附近轻轻回弹，而不是瞬间跳变。
    function botFaceSpring(cur, vel, target, stiffness, damping, dt) {
      const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.016)))
      const h = dt / steps
      let c = cur
      let v = vel
      for (let i = 0; i < steps; i += 1) {
        const a = (target - c) * stiffness - v * damping
        v += a * h
        c += v * h
      }
      return [c, v]
    }
    function botFaceHexToRgba(hex, alpha) {
      const m = /^#([0-9a-f]{6})$/i.exec(hex)
      if (!m) return ''
      const n = parseInt(m[1], 16)
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
    }

    function botFaceSetEye(node, cx, cy, width, height, rotation) {
      if (!node) return
      node.setAttribute('x', (cx - width / 2).toFixed(2))
      node.setAttribute('y', (cy - height / 2).toFixed(2))
      node.setAttribute('width', width.toFixed(2))
      node.setAttribute('height', height.toFixed(2))
      node.setAttribute('rx', (Math.min(width, height) / 2).toFixed(2))
      if (Math.abs(rotation) > 0.01) node.setAttribute('transform', `rotate(${rotation.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})`)
      else node.removeAttribute('transform')
    }

    function BotFace(props) {
      const [globalUi] = useGlobalUiPrefs()
      const overrideAppearance = props?.appearance !== null && typeof props?.appearance === 'object' ? props.appearance : null
      const appearance = botFaceResolveAppearance({
        ...(globalUi?.bot ?? {}),
        ...(overrideAppearance ?? {}),
      })
      const state = typeof props?.state === 'string' && BOT_FACE_PRESETS[props.state] ? props.state : 'idle'
      const rawSize = Number(props?.size)
      const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 24
      const variant = typeof props?.variant === 'string' && props.variant !== '' ? props.variant : 'inline'
      const follow = props?.follow !== false && appearance.follow !== false
      const animate = appearance.animate !== false
      const poke = appearance.poke !== false
      const react = appearance.react !== false
      const customColor = typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color) ? appearance.color : ''
      const isHeaderBar = variant === 'header-bar'
      const canvasW = isHeaderBar ? 200 : 100
      const className = `fm-bot-face${typeof props?.className === 'string' && props.className !== '' ? ` ${props.className}` : ''}`
      const uidRef = useRef('')
      if (uidRef.current === '') {
        botFaceUid += 1
        uidRef.current = `fm-bot-${botFaceUid}`
      }
            const clipId = `${uidRef.current}-clip`
      const rootRef = useRef(null)
      const bodyRef = useRef(null)
      const eyeLRef = useRef(null)
      const eyeRRef = useRef(null)
      const stateRef = useRef(state)
      stateRef.current = state
      const appearanceRef = useRef(appearance)
      appearanceRef.current = appearance
      // 帧循环读取最新跟随开关；切换时循环会重建，让目光回到小脸自己的节奏。
      const followActiveRef = useRef(follow)
      followActiveRef.current = follow
      const reactActiveRef = useRef(react)
      reactActiveRef.current = react
      // 液态：头部条常驻液态；普通小脸除了写入/成功/打开菜单外，由低频定时器偶尔“融化成水”。
      const forcedPool = appearance.liquid === true && !isHeaderBar && (state === 'writing' || state === 'success' || state === 'open')
      const [poolPhase, setPoolPhase] = useState(false)
      const poolOn = appearance.liquid === true && (isHeaderBar || forcedPool || poolPhase)
      const poolActiveRef = useRef(poolOn)
      poolActiveRef.current = poolOn

      useEffect(() => {
        if (!appearance.liquid || isHeaderBar || !animate || forcedPool) {
          setPoolPhase(false)
          return undefined
        }
        // 只在真实浏览器里排定时器；测试/SSR 不留下悬空定时器。
        if (typeof window === 'undefined' || typeof document === 'undefined' || typeof document.hidden !== 'boolean') return undefined
        let stopped = false
        let showTimer = null
        let hideTimer = null
        const arm = (fn, ms) => {
          const timer = setTimeout(fn, ms)
          if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
          return timer
        }
        const show = () => {
          if (stopped) return
          if (document.hidden === true) {
            showTimer = arm(show, 1600)
            return
          }
          setPoolPhase(true)
          hideTimer = arm(() => {
            if (stopped) return
            setPoolPhase(false)
            showTimer = arm(show, 4200 + Math.random() * 2400)
          }, 3600 + Math.random() * 700)
        }
        showTimer = arm(show, 2000 + Math.random() * 1600)
        return () => {
          stopped = true
          if (showTimer !== null) clearTimeout(showTimer)
          if (hideTimer !== null) clearTimeout(hideTimer)
        }
      }, [appearance.liquid, isHeaderBar, animate, forcedPool])

      const pose = botFaceStaticPose(state, appearance, isHeaderBar)
      const isOutline = appearance.shape === 'outline'
      const shape = isHeaderBar ? botFaceHeaderShape(appearance.shape) : (BOT_FACE_SHAPE_SPECS[appearance.shape] || BOT_FACE_SHAPE_SPECS.classic)
      const bodyAttrs = botFaceBodyAttrs(shape)
      const isHeaderLiquid = isHeaderBar && appearance.liquid === true

      useEffect(() => {
        const rootEl = rootRef.current
        const bodyEl = bodyRef.current
        const eyeL = eyeLRef.current
        const eyeR = eyeRRef.current
        if (!rootEl || !bodyEl || !eyeL || !eyeR) return undefined
        const applyStaticPose = () => {
          const still = botFaceStaticPose(stateRef.current, appearanceRef.current, isHeaderBar)
          for (const [node, attrs] of [[eyeLRef.current, still.left], [eyeRRef.current, still.right]]) {
            if (!node) continue
            node.removeAttribute('transform')
            for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
          }
          if (bodyRef.current) {
            bodyRef.current.setAttribute('transform', still.bodyTransform)
            bodyRef.current.setAttribute('opacity', String(still.opacity))
          }
        }
        if (!animate) {
          applyStaticPose()
          return undefined
        }
        if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return undefined
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          applyStaticPose()
          return undefined
        }
        botFaceBindActivity()

        // 小尺寸与常驻装饰性小脸限制到约 30fps；舞台预览与总览主脸保持 60fps，明显降低常驻 DOM 写入。
        const ambient = variant !== 'preview' && variant !== 'hero'
        const minFrameMs = ambient ? (variant === 'watermark' ? 50 : 34) : 0
        let lastDrawAt = 0
        let offscreen = false
        let io = null
        if (typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function') {
          try {
            io = new window.IntersectionObserver((entries) => {
              const entry = entries && entries[0]
              offscreen = entry ? entry.isIntersecting === false : false
            }, { rootMargin: '80px' })
            io.observe(rootEl)
          } catch { io = null }
        }

        let stopped = false
        let last = botFaceNow()
        const startedAt = last
        let prevState = stateRef.current
        let stateSince = last
        let reactUntil = 0
        let seed = 20261225 + botFaceUid * 7919
        const rand = () => {
          seed = (seed * 16807) % 2147483647
          return (seed - 1) / 2147483646
        }
        let tempo = BOT_FACE_TEMPO_SPECS[appearanceRef.current.tempo] || BOT_FACE_TEMPO_SPECS.standard
        let nextBlinkAt = last + (2300 + rand() * 1400) * tempo.blink
        let blinkStart = -1
        let blinkDuration = 150
        let lookIndex = 0
        let nextLookAt = last + 2500 * tempo.gazeHold
        let targetX = 0
        let targetY = 0
        let gazeX = 0
        let gazeY = 0
        let rectCache = null
        let rectAt = 0
        let napAmount = 0
        let wasNap = false
        let swimAmount = 0
        let reactWinkL = 1
        let reactWinkR = 1
        let reactSide = 1
        let pokeFlip = 1
        const initialPreset = BOT_FACE_PRESETS[stateRef.current] || BOT_FACE_PRESETS.idle
        const sp = {
          sy: initialPreset.sy, vsy: 0,
          sx: initialPreset.sx, vsx: 0,
          tilt: initialPreset.tilt || 0, vtilt: 0,
          drop: initialPreset.eyeDrop || 0, vdrop: 0,
          winkR: initialPreset.winkR ?? 1, vwinkR: 0,
        }
        let guardL = 0
        let guardR = 0
        let guardHeldL = false
        let guardHeldR = false
        let recoilAmt = 0
        let reactDirX = 0
        let reactDirY = 0
        let reactAttention = 0
        let stateReactKind = ''
        let stateReactStart = -1
        let stateReactMs = 0
        let idleBeatKind = ''
        let idleBeatStart = 0
        let idleBeatEnd = 0
        let idleBeatIndex = -1
        let idleBeatDir = 1
        let nextIdleBeatAt = last + (2700 + rand() * 2200) * tempo.gazeHold
        let reactGazeX = 0
        let reactGazeY = 0
        let lastEyeL = null
        let lastEyeR = null
        let lastOpacity = null
        const canReactProximity = variant !== 'header-bar' && variant !== 'watermark' && variant !== 'drift'

        const canPoke = variant !== 'watermark' && poke
        const onPoke = (event) => {
          botFaceTouchActivity(event)
          const nowPoke = botFaceNow()
          let side = pokeFlip
          pokeFlip *= -1
          const clickX = event && event.clientX !== undefined && event.clientX !== null ? Number(event.clientX) : NaN
          const clickY = event && event.clientY !== undefined && event.clientY !== null ? Number(event.clientY) : NaN
          reactGazeX = 0
          reactGazeY = 0
          if (Number.isFinite(clickX) && typeof rootEl.getBoundingClientRect === 'function') {
            const rect = rootEl.getBoundingClientRect()
            if (rect.width > 0) {
              side = clickX < rect.left + rect.width / 2 ? -1 : 1
              reactGazeX = Math.max(-1, Math.min(1, ((clickX - rect.left) / rect.width) * 2 - 1)) * 0.92
              if (Number.isFinite(clickY) && rect.height > 0) {
                reactGazeY = Math.max(-1, Math.min(1, ((clickY - rect.top) / rect.height) * 2 - 1)) * 0.6
              }
            }
          }
          reactSide = side
          reactWinkL = 1
          reactWinkR = 1
          reactUntil = nowPoke + 640
          // 点击期间取消自动眨眼，避免两只眼睛一起眨。
          blinkStart = -1
          nextBlinkAt = nowPoke + 2400 + rand() * 1200
          gazeX = 0
          gazeY = 0
        }
        if (canPoke && typeof rootEl.addEventListener === 'function') rootEl.addEventListener('pointerdown', onPoke)

        const frame = (stamp) => {
          if (stopped) return
          const now = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : botFaceNow()
          if (offscreen) return
          if (minFrameMs > 0 && lastDrawAt > 0 && now - lastDrawAt < minFrameMs - 2) return
          lastDrawAt = now
          if (typeof document !== 'undefined' && document.hidden === true) {
            last = now
            return
          }
          if (rootEl.closest && rootEl.closest('[data-motion="reduced"]')) {
            last = now
            return
          }
          // 造型在线稿与实心之间切换时眼部节点会重建，每帧从 ref 取当前节点，避免动画写到已卸载的旧节点。
          const bodyEl = bodyRef.current
          const eyeL = eyeLRef.current
          const eyeR = eyeRRef.current
          if (!bodyEl || !eyeL || !eyeR) {
            last = now
            return
          }
          const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
          last = now
          const time = (now - startedAt) / 1000
          const currentState = stateRef.current
          const preset = BOT_FACE_PRESETS[currentState] || BOT_FACE_PRESETS.idle
          const currentAppearance = appearanceRef.current
          const shapeCfg = isHeaderBar
            ? botFaceHeaderShape(currentAppearance.shape)
            : (BOT_FACE_SHAPE_SPECS[currentAppearance.shape] || BOT_FACE_SHAPE_SPECS.classic)
          const eyeCfg = BOT_FACE_EYE_SPECS[currentAppearance.eyes] || BOT_FACE_EYE_SPECS.capsule
          const nextTempo = BOT_FACE_TEMPO_SPECS[currentAppearance.tempo] || BOT_FACE_TEMPO_SPECS.standard
          if (nextTempo !== tempo) {
            tempo = nextTempo
            nextBlinkAt = now + (900 + rand() * 1200) * tempo.blink
            nextLookAt = now + 900 * tempo.gazeHold
          }
          const speed = tempo.speed
          const amp = tempo.amp
          // 姿态用欠阻尼弹簧追目标：写完/成功/失败切换时眼睛与身体会自然挤压回弹。
          ;[sp.sy, sp.vsy] = botFaceSpring(sp.sy, sp.vsy, preset.sy, 230, 18, dt)
          ;[sp.sx, sp.vsx] = botFaceSpring(sp.sx, sp.vsx, preset.sx, 230, 18, dt)
          ;[sp.tilt, sp.vtilt] = botFaceSpring(sp.tilt, sp.vtilt, preset.tilt || 0, 200, 17, dt)
          ;[sp.drop, sp.vdrop] = botFaceSpring(sp.drop, sp.vdrop, preset.eyeDrop || 0, 230, 19, dt)
          ;[sp.winkR, sp.vwinkR] = botFaceSpring(sp.winkR, sp.vwinkR, preset.winkR ?? 1, 240, 20, dt)
          const poseSy = Math.max(0.08, sp.sy)
          const poseSx = Math.max(0.72, sp.sx)
          const reacting = now < reactUntil
          let reactHop = 0
          let reactTilt = 0
          if (currentState !== prevState) {
            prevState = currentState
            stateSince = now
            blinkStart = -1
            nextBlinkAt = now + ((currentState === 'writing' ? 3200 : (currentState === 'missing' ? 1900 : 2200)) + rand() * 1500) * tempo.blink
            nextLookAt = now + (currentState === 'missing' ? 80 : 1400) * tempo.gazeHold
            gazeX = 0
            gazeY = 0
            targetX = 0
            targetY = 0
            const nextReaction = BOT_FACE_STATE_REACTIONS[currentState]
            if (nextReaction) {
              stateReactKind = nextReaction.kind
              stateReactStart = now
              stateReactMs = nextReaction.ms
            } else {
              stateReactKind = ''
              stateReactStart = -1
              stateReactMs = 0
            }
            idleBeatEnd = 0
            idleBeatKind = ''
            nextIdleBeatAt = now + (1800 + rand() * 1500) * tempo.gazeHold
          }

          const idleLike = currentState === 'idle' || currentState === 'empty'
          const wantsNap = currentAppearance.nap !== false && idleLike && now - botFaceLastActivityAt > BOT_FACE_NAP_AFTER_MS && now >= reactUntil
          if (wasNap && !wantsNap) {
            blinkStart = now
            blinkDuration = 180
          }
          wasNap = wantsNap
          napAmount += ((wantsNap ? 1 : 0) - napAmount) * (1 - Math.exp(-dt * (wantsNap ? 2.2 : 5.5)))

          // 待机小表情与一次性状态反应：眼睛形状/角度变化 + 轻微身体弹性，让闲置的小脸更像活的。
          let beatWave = 0
          let beatKind = ''
          if (idleLike && !wantsNap && !reacting) {
            if (idleBeatEnd > 0) {
              if (now >= idleBeatEnd) {
                idleBeatEnd = 0
                idleBeatKind = ''
                nextIdleBeatAt = now + (2500 + rand() * 2400) * tempo.gazeHold
              } else {
                beatKind = idleBeatKind
                beatWave = Math.sin(((now - idleBeatStart) / (idleBeatEnd - idleBeatStart)) * Math.PI)
              }
            } else if (now >= nextIdleBeatAt) {
              if (idleBeatIndex === -1 && idleBeatDir === 1) idleBeatDir = rand() < 0.5 ? -1 : 1
              const idx = (idleBeatIndex + 1) % BOT_FACE_IDLE_BEATS.length
              idleBeatIndex = idx
              idleBeatDir *= -1
              idleBeatKind = BOT_FACE_IDLE_BEATS[idx].kind
              idleBeatStart = now
              idleBeatEnd = now + BOT_FACE_IDLE_BEATS[idx].ms / Math.max(0.7, tempo.speed)
              beatKind = idleBeatKind
            }
          } else if (idleBeatEnd > 0 && (wantsNap || reacting)) {
            idleBeatEnd = 0
            idleBeatKind = ''
            nextIdleBeatAt = now + 1800 * tempo.gazeHold
          }
          let beatLeftH = 1
          let beatRightH = 1
          let beatRotL = 0
          let beatRotR = 0
          let beatTilt = 0
          let beatHop = 0
          let beatDrop = 0
          let beatLookX = 0
          let beatLookY = 0
          let beatWidth = 1
          if (beatWave > 0 && beatKind !== '') {
            if (beatKind === 'squint') {
              beatLeftH = 1 - 0.34 * beatWave
              beatRightH = 1 - 0.34 * beatWave
              beatWidth = 1.04
              beatTilt = 2.6 * beatWave
              beatDrop = 0.5 * beatWave
            } else if (beatKind === 'wide') {
              beatLeftH = 1 + 0.18 * beatWave
              beatRightH = 1 + 0.18 * beatWave
              beatWidth = 1.05
              beatDrop = -1.3 * beatWave
              beatHop = -1.2 * beatWave
            } else if (beatKind === 'smirk') {
              beatLeftH = 1 - 0.3 * beatWave
              beatRightH = 1 + 0.06 * beatWave
              beatRotL = 12 * beatWave
              beatRotR = -4 * beatWave
              beatTilt = 3.2 * beatWave
              beatLookX = 0.3 * beatWave
              beatDrop = 0.3 * beatWave
            } else if (beatKind === 'peek') {
              beatLookX = idleBeatDir * 0.82 * beatWave
              beatLookY = 0.08 * beatWave
              beatTilt = idleBeatDir * 2.4 * beatWave
              beatWidth = 1 - 0.08 * beatWave
            } else if (beatKind === 'happy') {
              beatLeftH = 1 - 0.42 * beatWave
              beatRightH = 1 - 0.42 * beatWave
              beatRotL = 18 * beatWave
              beatRotR = -18 * beatWave
              beatTilt = 1.2 * beatWave
              beatHop = -2.2 * beatWave
            }
          }
          let stateReactX = 0
          let stateReactY = 0
          let stateReactTilt = 0
          let stateReactHop = 0
          let stateReactScaleX = 1
          let stateReactScaleY = 1
          if (stateReactKind !== '' && stateReactMs > 0) {
            const p = (now - stateReactStart) / stateReactMs
            if (p >= 1) {
              stateReactKind = ''
            } else {
              const pClamped = Math.max(0, p)
              const wave = Math.sin(pClamped * Math.PI)
              if (stateReactKind === 'bounce') {
                stateReactHop = -wave * 5
                stateReactScaleX = 1 + wave * 0.06
                stateReactScaleY = 1 - Math.sin(Math.min(1, pClamped * 1.25) * Math.PI) * 0.08
              } else if (stateReactKind === 'pop') {
                stateReactScaleX = 1 + wave * 0.12
                stateReactScaleY = 1 + wave * 0.12
                stateReactHop = -wave * 2.4
              } else if (stateReactKind === 'shake') {
                stateReactX = Math.sin(pClamped * Math.PI * 6) * (1 - pClamped) * 3.4
                stateReactTilt = Math.sin(pClamped * Math.PI * 6) * (1 - pClamped) * 2.8
              } else if (stateReactKind === 'jitter') {
                stateReactX = Math.sin(pClamped * Math.PI * 12) * (1 - pClamped) * 2.0
                stateReactY = Math.cos(pClamped * Math.PI * 10) * (1 - pClamped) * 1.5
              } else if (stateReactKind === 'wobble') {
                stateReactTilt = Math.sin(pClamped * Math.PI * 3) * (1 - pClamped) * 7.5
                stateReactX = Math.sin(pClamped * Math.PI * 3) * (1 - pClamped) * 1.8
              }
            }
          }

          if (currentState === 'idle' || currentState === 'empty') {
            if (now >= nextLookAt) {
              lookIndex = (lookIndex + 1) % BOT_FACE_IDLE_GAZE.length
              targetX = BOT_FACE_IDLE_GAZE[lookIndex][0]
              targetY = BOT_FACE_IDLE_GAZE[lookIndex][1]
              nextLookAt = now + (BOT_FACE_IDLE_HOLD[lookIndex] + (rand() - 0.5) * 520) * tempo.gazeHold
            }
          } else if (currentState === 'missing') {
            if (now >= nextLookAt) {
              lookIndex = (lookIndex + 1) % 4
              targetX = [-0.92, 0.9, -0.55, 0.62][lookIndex]
              targetY = [-0.28, 0.12, 0.34, -0.16][lookIndex]
              nextLookAt = now + (520 + (lookIndex % 2) * 280) * tempo.gazeHold
            }
          } else if (currentState === 'writing') {
            targetX = Math.sin(time * speed * 3.7) * 0.5 + Math.sin(time * speed * 1.3) * 0.22
            targetY = -0.12 + Math.sin(time * speed * 2.4) * 0.1
          } else if (currentState === 'loading') {
            targetX = Math.sin(time * speed * 2.1) * 0.75
            targetY = -0.4 + Math.cos(time * speed * 2.1) * 0.32
          } else if (currentState === 'failed' || currentState === 'error') {
            targetX = Math.sin(time * speed * 0.55) * 0.1
            targetY = 0.55
          } else if (currentState === 'open') {
            targetX = 0.12
            targetY = -0.08
          } else {
            targetX = 0
            targetY = 0
          }

          let desiredX = targetX
          let desiredY = targetY
          const wantsPointer = botFacePointerSeen && (followActiveRef.current || (canReactProximity && reactActiveRef.current))
          if (wantsPointer) {
            if (now - rectAt > 240) {
              rectCache = typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null
              rectAt = now
            }
            if (rectCache && rectCache.width > 0) {
              const cx = rectCache.left + rectCache.width / 2
              const cy = rectCache.top + rectCache.height / 2
              const dx = botFacePointerX - cx
              const dy = botFacePointerY - cy
              const dist = Math.sqrt(dx * dx + dy * dy)
              if (followActiveRef.current && dist < 360) {
                const strength = Math.min(1, dist / 72)
                const falloff = 1 - Math.min(1, dist / 360)
                const nx = dist > 0.5 ? (dx / dist) * strength : 0
                const ny = dist > 0.5 ? (dy / dist) * strength : 0
                const weight = (currentState === 'idle' || currentState === 'empty' ? 0.78 : 0.32) * (0.45 + 0.55 * falloff) * tempo.follow
                desiredX = desiredX * (1 - weight) + nx * weight
                desiredY = desiredY * (1 - weight) + ny * weight
              }
              // 参考 Grok Bot 的近距离互动：靠近会看过来并微微后仰，贴近某只眼睛时只闭那一只。
              if (canReactProximity && reactActiveRef.current) {
                const side = Math.max(28, Math.min(rectCache.width, rectCache.height))
                const farR = Math.max(118, side * 2.6)
                const nearR = Math.max(34, side * 0.94)
                const guardR = Math.max(15, side * 0.34)
                const nx = dist > 0.5 ? dx / dist : 0
                const ny = dist > 0.5 ? dy / dist : 0
                const attention = dist < farR ? Math.min(1, (farR - dist) / (farR * 0.42)) : 0
                const wantRecoil = dist < nearR ? Math.min(1, (nearR - dist) / (nearR * 0.58)) : 0
                if (!reacting && currentState !== 'writing' && currentState !== 'success') {
                  if (!followActiveRef.current && attention > 0.02) {
                    const w = attention * 0.4
                    desiredX = desiredX * (1 - w) + nx * w
                    desiredY = desiredY * (1 - w) + ny * w
                  }
                  const eyeYpx = rectCache.top + ((shapeCfg.eyeY + sp.drop) / 100) * rectCache.height
                  const gazeShift = gazeX * 4.4
                  const eyeLx = rectCache.left + ((shapeCfg.leftX + gazeShift) / canvasW) * rectCache.width
                  const eyeRx = rectCache.left + ((shapeCfg.rightX + gazeShift) / canvasW) * rectCache.width
                  const dL = Math.hypot(botFacePointerX - eyeLx, botFacePointerY - eyeYpx)
                  const dR = Math.hypot(botFacePointerX - eyeRx, botFacePointerY - eyeYpx)
                  guardHeldL = guardHeldL ? dL < guardR * 1.45 && dL <= dR * 1.2 : dL < guardR && dL <= dR * 1.1
                  guardHeldR = guardHeldR ? dR < guardR * 1.45 && dR < dL * 1.2 : dR < guardR && dR < dL * 1.1
                  guardL += ((guardHeldL ? 1 : 0) - guardL) * Math.min(1, dt * 16)
                  guardR += ((guardHeldR ? 1 : 0) - guardR) * Math.min(1, dt * 16)
                  recoilAmt += (wantRecoil - recoilAmt) * Math.min(1, dt * 10)
                  reactDirX = nx
                  reactDirY = ny
                  reactAttention = attention
                } else {
                  guardHeldL = false
                  guardHeldR = false
                  guardL += (0 - guardL) * Math.min(1, dt * 16)
                  guardR += (0 - guardR) * Math.min(1, dt * 16)
                  recoilAmt += (0 - recoilAmt) * Math.min(1, dt * 10)
                  reactDirX = 0
                  reactDirY = 0
                  reactAttention = 0
                }
              }
            }
          } else {
            guardHeldL = false
            guardHeldR = false
            guardL += (0 - guardL) * Math.min(1, dt * 12)
            guardR += (0 - guardR) * Math.min(1, dt * 12)
            recoilAmt += (0 - recoilAmt) * Math.min(1, dt * 10)
            reactDirX = 0
            reactDirY = 0
            reactAttention = 0
          }
          if (reacting) {
            // 点击瞬间先看向点击的位置，再回落到正常张望节奏。
            desiredX = reactGazeX
            desiredY = reactGazeY
          }
          if (napAmount > 0.001) {
            desiredX *= 1 - napAmount
            desiredY *= 1 - napAmount
          }
          const gazeK = 1 - Math.exp(-dt * (currentState === 'writing' ? 10 : 6.5) * speed)
          gazeX += (desiredX - gazeX) * gazeK
          gazeY += (desiredY - gazeY) * gazeK

          let blink = 1
          // 鼠标贴近某只眼睛时只闭那一只，且暂停自动眨眼（两只不同时眨）。
          const guarded = guardL > 0.08 || guardR > 0.08
          if (guarded) blinkStart = -1
          const allowBlink = !reacting && !guarded && currentState !== 'success' && currentState !== 'disabled' && currentState !== 'open'
          if (allowBlink) {
            if (blinkStart < 0 && now >= nextBlinkAt) {
              blinkStart = now
              blinkDuration = currentState === 'failed' || currentState === 'error' ? 280 : 150
            }
            if (blinkStart >= 0) {
              const bp = (now - blinkStart) / blinkDuration
              if (bp >= 1) {
                blinkStart = -1
                const base = currentState === 'writing' ? 3600 : (currentState === 'failed' || currentState === 'error' ? 4200 : (currentState === 'missing' ? 2100 : 3000))
                const span = currentState === 'writing' ? 2400 : 2800
                nextBlinkAt = now + (base + rand() * span) * tempo.blink
              } else {
                blink = 1 - 0.92 * Math.sin(Math.PI * bp)
              }
            }
          }

          let reactScaleX = 1
          let reactScaleY = 1
          if (reacting) {
            const progress = 1 - Math.max(0, reactUntil - now) / 640
            const wave = Math.sin(Math.min(1, progress) * Math.PI)
            reactHop = -wave * 4.4
            reactScaleX = 1 + wave * 0.07
            reactScaleY = 1 - wave * 0.05
            if (reactSide < 0) {
              reactWinkL = 1 - 0.68 * wave
              reactWinkR = 1
            } else {
              reactWinkL = 1
              reactWinkR = 1 - 0.68 * wave
            }
            reactTilt = Math.sin(Math.min(1, progress) * Math.PI * 2) * 2.2 * reactSide
          } else {
            reactWinkL = 1
            reactWinkR = 1
          }
          // 靠近时把身体往反方向缩一点，像被戳到后下意识后仰。
          const reactTiltExtra = (-reactDirX * recoilAmt * 4.2) + (reactDirX * reactAttention * 1.6)
          const avoidX = -reactDirX * recoilAmt * 2.6
          const avoidY = -reactDirY * recoilAmt * 1.8

          // 液态只在出现/消失时切换 CSS 过渡，眼睛在水里缓慢游动的位移在这里轻量计算。
          const poolNow = poolActiveRef.current === true
          swimAmount += ((poolNow ? 1 : 0) - swimAmount) * Math.min(1, dt * (poolNow ? 3.6 : 5.2))
          if (!poolNow && swimAmount < 0.002) swimAmount = 0
          const swimOn = swimAmount

          const winkL = reactWinkL
          const winkR = Math.max(0.04, sp.winkR) * reactWinkR
          const napLid = 1 - 0.8 * napAmount
          const eyeScale = isHeaderBar ? 1.65 : 1
          const guardLScale = 1 - 0.84 * guardL
          const guardRScale = 1 - 0.84 * guardR
          const recoilBoost = 1 + recoilAmt * 0.14
          const leftH = Math.max(1.2, eyeCfg.h * eyeScale * Math.max(0.055, poseSy * winkL * blink * napLid * beatLeftH) * guardLScale * recoilBoost)
          const rightH = Math.max(1.2, eyeCfg.h * eyeScale * Math.max(0.055, poseSy * winkR * blink * napLid * beatRightH) * guardRScale * recoilBoost)
          const swimAmp = isHeaderBar ? 8.5 : 4.6
          const swimGlide = Math.sin(time * 0.86 * speed) * swimAmp * swimOn
          const swimL = Math.sin(time * 1.04 * speed + 0.9) * swimAmp * 0.36 * swimOn
          const swimR = Math.sin(time * 1.12 * speed + 2.3) * swimAmp * 0.36 * swimOn
          const swimY = isHeaderBar
            ? Math.sin(time * 1.8 * speed) * 3.2 * swimOn
            : (swimOn * 5.2 + Math.sin(time * 1.5 * speed + 0.4) * 2.1 * swimOn)
          const eyeWidthBase = eyeCfg.w * eyeScale * poseSx * (1 - recoilAmt * 0.04) * beatWidth
          // 侧看时远侧眼睛轻微收窄，模拟眼球转动后的透视，而不是两只眼睛平行平移。
          const gazeFar = Math.min(0.24, Math.abs(gazeX) * 0.26)
          const leftW = eyeWidthBase * (gazeX > 0 ? 1 - gazeFar : 1)
          const rightW = eyeWidthBase * (gazeX < 0 ? 1 - gazeFar : 1)
          const beatGazeWeight = botFacePointerSeen && followActiveRef.current ? 0.22 : 1
          const eyeCenterY = shapeCfg.eyeY + sp.drop + gazeY * 3.4 + swimY + beatDrop + beatLookY * 2.4
          const lookX = (gazeX + beatLookX * beatGazeWeight) * 4.4
          const rotL = (preset.rotL || 0) + (eyeCfg.slant || 0) + beatRotL
          const rotR = (preset.rotR || 0) - (eyeCfg.slant || 0) + beatRotR
          const leftY = eyeCenterY + (beatKind === 'smirk' ? -0.45 * beatWave : 0)
          const rightY = eyeCenterY + (beatKind === 'smirk' ? 0.3 * beatWave : 0)
          const leftX = shapeCfg.leftX + lookX + swimGlide + swimL
          const rightX = shapeCfg.rightX + lookX + swimGlide + swimR
          // 只在眼睛几何真的变化时写 SVG 属性：静止的待机帧几乎零 DOM 写入。
          if (!lastEyeL || Math.abs(lastEyeL.cx - leftX) > 0.02 || Math.abs(lastEyeL.cy - leftY) > 0.02 || Math.abs(lastEyeL.w - leftW) > 0.02 || Math.abs(lastEyeL.h - leftH) > 0.02 || Math.abs(lastEyeL.rot - rotL) > 0.05) {
            botFaceSetEye(eyeL, leftX, leftY, leftW, leftH, rotL)
            lastEyeL = { cx: leftX, cy: leftY, w: leftW, h: leftH, rot: rotL }
          }
          if (!lastEyeR || Math.abs(lastEyeR.cx - rightX) > 0.02 || Math.abs(lastEyeR.cy - rightY) > 0.02 || Math.abs(lastEyeR.w - rightW) > 0.02 || Math.abs(lastEyeR.h - rightH) > 0.02 || Math.abs(lastEyeR.rot - rotR) > 0.05) {
            botFaceSetEye(eyeR, rightX, rightY, rightW, rightH, rotR)
            lastEyeR = { cx: rightX, cy: rightY, w: rightW, h: rightH, rot: rotR }
          }

          const breathSpeed = (currentState === 'writing' ? 3.6 : (currentState === 'loading' ? 2.2 : (currentState === 'failed' || currentState === 'error' ? 1.0 : (currentState === 'disabled' ? 0.55 : 1.55)))) * speed * (1 - 0.45 * napAmount)
          const breathAmp = (currentState === 'writing' ? 0.015 : (currentState === 'disabled' ? 0.005 : 0.009)) * amp * (1 - 0.35 * napAmount)
          const breathe = Math.sin(time * breathSpeed) * breathAmp
          const sway = idleLike
            ? Math.sin(time * 0.68 * speed) * 0.9 * amp * (1 - napAmount)
            : (currentState === 'missing' ? Math.sin(time * 2.2 * speed) * 2.2 * amp : 0)
          const wobble = currentState === 'writing' ? Math.sin(time * 3.6 * speed) * 0.55 * amp : 0
          const hop = reactHop + beatHop + stateReactHop

          const tilt = sp.tilt + sway + wobble + reactTilt + reactTiltExtra + beatTilt + stateReactTilt + napAmount * 1.8
          const bodyY = (preset.bodyY || 0) + hop + napAmount * 1.5 + stateReactY
          const squashY = 1 - (1 - Math.min(1.12, poseSy)) * 0.15
          const squashX = 1 + (poseSx - 1) * 0.2
          const scaleX = (1 + breathe) * squashX * reactScaleX * stateReactScaleX
          const scaleY = (1 - breathe * 0.55) * squashY * reactScaleY * stateReactScaleY
          const centerX = isHeaderBar ? 100 : 50
          bodyEl.setAttribute('transform', `translate(${(centerX + avoidX + stateReactX).toFixed(2)} ${(50 + bodyY + avoidY).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${scaleX.toFixed(4)} ${scaleY.toFixed(4)}) translate(-${centerX} -50)`)
          const opacityNow = preset.dim ?? 1
          if (lastOpacity === null || Math.abs(lastOpacity - opacityNow) > 0.01) {
            bodyEl.setAttribute('opacity', String(opacityNow))
            lastOpacity = opacityNow
          }
        }

        const unsubscribe = botFaceSubscribe(frame)
        return () => {
          stopped = true
          unsubscribe()
          if (io && typeof io.disconnect === 'function') io.disconnect()
          if (canPoke && typeof rootEl.removeEventListener === 'function') rootEl.removeEventListener('pointerdown', onPoke)
        }
      }, [follow, react, variant, animate, poke])

      // Grok Bot 式扁平色块 + 实心白眼睛：普通小脸不再每帧走 SVG mask，仅液态层需要 mask/clip。
      const needsLiquidLayers = !isHeaderBar && appearance.liquid === true
      const hasEyeMask = needsLiquidLayers
      const bodyNode = shape.path
        ? h('path', {
          className: `fm-bot-body-shape${isOutline ? ' fm-bot-body-outline' : ''}${appearance.liquid ? ' fm-bot-body-liquid' : ''}`,
          d: shape.path,
          ...(isOutline
            ? { fill: 'none', stroke: 'currentColor', strokeWidth: shape.stroke ?? 5.2, strokeLinejoin: 'round' }
            : {}),
        })
        : h('rect', {
          className: `fm-bot-body-shape${isOutline ? ' fm-bot-body-outline' : ''}${appearance.liquid ? ' fm-bot-body-liquid' : ''}`,
          ...bodyAttrs,
          ...(isOutline
            ? { fill: 'none', stroke: 'currentColor', strokeWidth: shape.stroke ?? 5.2, strokeLinejoin: 'round' }
            : {}),
        })
      const glossNode = !isOutline && shape.gloss
        ? h('ellipse', {
          className: 'fm-bot-gloss',
          cx: shape.gloss.cx, cy: shape.gloss.cy, rx: shape.gloss.rx, ry: shape.gloss.ry,
          transform: `rotate(${shape.gloss.rot} ${shape.gloss.cx} ${shape.gloss.cy})`,
        })
        : null
      const liquidWrapNode = needsLiquidLayers
        ? h('g', {
          className: 'fm-bot-liquid-wrap',
          clipPath: `url(#${clipId})`,
        },
        h('g', { className: 'fm-bot-liquid-flow fm-bot-liquid-flow-back' },
          h('path', { className: 'fm-bot-liquid fm-bot-liquid-back', d: BOT_FACE_LIQUID_BACK, fill: 'currentColor' }),
        ),
        h('g', { className: 'fm-bot-liquid-flow fm-bot-liquid-flow-front' },
          h('path', { className: 'fm-bot-liquid', d: BOT_FACE_LIQUID_FRONT, fill: 'currentColor' }),
        ),
        )
        : null
      // 扁平实心色块配实心眼睛（线稿保留描边 + 同色实心眼），不再用镂空眼睛。
      const solidEyeNodes = [
        h('rect', { key: 'eye-l', ref: eyeLRef, className: 'fm-bot-eye fm-bot-eye-solid', ...pose.left }),
        h('rect', { key: 'eye-r', ref: eyeRRef, className: 'fm-bot-eye fm-bot-eye-solid', ...pose.right }),
      ]

      return h('svg', {
        ref: rootRef,
        className,
        viewBox: `0 0 ${canvasW} 100`,
        width: isHeaderBar ? size * 2 : size,
        height: size,
        role: 'presentation',
        'aria-hidden': 'true',
        focusable: 'false',
        'data-bot-face': '1',
        'data-state': state,
        'data-variant': variant,
        'data-shape': appearance.shape,
        'data-eyes': appearance.eyes,
        'data-tempo': appearance.tempo,
        'data-botcolor': appearance.color,
        'data-bot-anim': animate ? 'on' : 'off',
        'data-liquid': appearance.liquid ? 'on' : 'off',
        'data-liquid-pool': poolOn ? 'on' : 'off',
        'data-drift': appearance.drift ? 'on' : 'off',
        'data-react': react ? 'on' : 'off',
        'data-finish': appearance.finish === 'flat' ? 'flat' : 'soft',
        style: customColor ? { '--fm-face-color': customColor } : undefined,
      },
      hasEyeMask
        ? h('defs', null,
          h('clipPath', { id: clipId },
            shape.path
              ? h('path', { d: shape.path })
              : h('rect', { x: shape.x, y: shape.y, width: shape.w, height: shape.h, rx: shape.rx }),
          ),
        )
        : null,
      h('g', { ref: bodyRef, className: 'fm-bot-body', transform: pose.bodyTransform, opacity: pose.opacity },
        bodyNode,
        glossNode,
        liquidWrapNode,
        ...solidEyeNodes,
      ),
      )
    }

    /** 背景飘浮小机器人：远景贴后景、近景偶尔游到界面前方，纯装饰且不拦截卡片点击；静态脸减少后台帧开销。 */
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
            h(BotFace, { state: 'idle', size: 16, variant: 'drift', follow: false, appearance: { animate: false, liquid: false, follow: false } }),
          ),
          h('span', { className: `fm-drift-bot fm-drift-bot-b${poked === 'b' ? ' is-poked' : ''}`, onClick: () => pokeBot('b') },
            h(BotFace, { state: 'missing', size: 21, variant: 'drift', follow: false, appearance: { animate: false, liquid: false, follow: false } }),
          ),
        ),
        h('div', { key: 'drift-front', className: 'fm-drift-layer fm-drift-front', 'aria-hidden': 'true' },
          h('span', { className: `fm-drift-bot fm-drift-bot-c${poked === 'c' ? ' is-poked' : ''}`, onClick: () => pokeBot('c') },
            h(BotFace, { state: 'idle', size: 20, variant: 'drift', follow: false, appearance: { animate: false, liquid: false, follow: false } }),
          ),
        ),
      ]
    }