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
    const BOT_FACE_BASE = { leftX: 36, rightX: 64, eyeY: 47, eyeW: 11.5, eyeH: 24 }
    const BOT_FACE_SHAPE_IDS = ['classic', 'round', 'wide', 'outline']
    const BOT_FACE_EYE_IDS = ['capsule', 'round', 'wide']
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
    }
    const BOT_FACE_EYE_SPECS = {
      capsule: { w: 11.5, h: 24 },
      round: { w: 14.5, h: 14.5 },
      wide: { w: 17, h: 8 },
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
      open: { sy: 1, sx: 1, rotL: 0, rotR: 0, tilt: -2.6, eyeDrop: 0, bodyY: 0, dim: 1, winkR: 0.3 },
    }
    const BOT_FACE_IDLE_GAZE = [
      [0, 0], [0.42, -0.1], [-0.34, 0.08], [0.16, 0.3], [-0.48, -0.12],
      [0.52, 0.06], [0, 0], [-0.24, 0.26], [0.3, -0.3], [0.08, 0],
    ]
    const BOT_FACE_IDLE_HOLD = [2600, 1900, 1700, 2200, 1800, 2100, 2800, 1700, 1900, 2400]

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
      }
    }

    // 液态模式下身体是一个会呼吸、会周期涨满画框的软团；静态/减少动效时使用稳定的液态轮廓。
    function botFaceBodyAttrs(shape, appearance, swell = 0) {
      if (!appearance || appearance.liquid !== true) {
        return { x: shape.x, y: shape.y, width: shape.w, height: shape.h, rx: shape.rx }
      }
      const x = 6 + (1.4 - 6) * swell
      const y = 6 + (1.4 - 6) * swell
      const w = 88 + (97.2 - 88) * swell
      const h = 88 + (97.2 - 88) * swell
      const rx = 42 + (48.6 - 42) * swell
      return { x: +x.toFixed(2), y: +y.toFixed(2), width: +w.toFixed(2), height: +h.toFixed(2), rx: +rx.toFixed(2) }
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

    function botFaceStaticPose(state, appearance) {
      const preset = BOT_FACE_PRESETS[state] || BOT_FACE_PRESETS.idle
      const app = botFaceResolveAppearance(appearance)
      const shape = BOT_FACE_SHAPE_SPECS[app.shape] || BOT_FACE_SHAPE_SPECS.classic
      const eye = BOT_FACE_EYE_SPECS[app.eyes] || BOT_FACE_EYE_SPECS.capsule
      const width = eye.w * preset.sx
      const leftH = Math.max(1.2, eye.h * preset.sy)
      const rightH = Math.max(1.2, eye.h * preset.sy * (preset.winkR ?? 1))
      const cy = shape.eyeY + (preset.eyeDrop || 0)
      return {
        left: botFaceEyeAttrs(shape.leftX, cy, width, leftH, preset.rotL || 0),
        right: botFaceEyeAttrs(shape.rightX, cy, width, rightH, preset.rotR || 0),
        bodyTransform: `translate(50 ${+(50 + (preset.bodyY || 0)).toFixed(2)}) rotate(${+(preset.tilt || 0).toFixed(2)}) translate(-50 -50)`,
        opacity: preset.dim ?? 1,
      }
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
      const className = `fm-bot-face${typeof props?.className === 'string' && props.className !== '' ? ` ${props.className}` : ''}`
      const uidRef = useRef('')
      if (uidRef.current === '') {
        botFaceUid += 1
        uidRef.current = `fm-bot-${botFaceUid}`
      }
      const maskId = `${uidRef.current}-mask`
      const rootRef = useRef(null)
      const bodyRef = useRef(null)
      const eyeLRef = useRef(null)
      const eyeRRef = useRef(null)
      const bodyShapeRef = useRef(null)
      const stateRef = useRef(state)
      stateRef.current = state
      const appearanceRef = useRef(appearance)
      appearanceRef.current = appearance
      // 帧循环读取最新跟随开关；切换时循环会重建，让目光回到小脸自己的节奏。
      const followActiveRef = useRef(follow)
      followActiveRef.current = follow
      const pose = botFaceStaticPose(state, appearance)
      const isOutline = appearance.shape === 'outline'
      const shape = BOT_FACE_SHAPE_SPECS[appearance.shape] || BOT_FACE_SHAPE_SPECS.classic
      const bodyAttrs = botFaceBodyAttrs(shape, appearance, 0)
      const baseBodyRef = useRef(null)
      baseBodyRef.current = { x: shape.x, y: shape.y, width: shape.w, height: shape.h, rx: shape.rx }

      useEffect(() => {
        const rootEl = rootRef.current
        const bodyEl = bodyRef.current
        const eyeL = eyeLRef.current
        const eyeR = eyeRRef.current
        if (!rootEl || !bodyEl || !eyeL || !eyeR) return undefined
        const applyStaticPose = () => {
          const still = botFaceStaticPose(stateRef.current, appearanceRef.current)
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
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
        botFaceBindActivity()

        let stopped = false
        let raf = 0
        let last = performance.now()
        let startedAt = last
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
        let liquidSwell = 0
        let liquidUntil = 0
        let nextLiquidAt = last + 2600 + rand() * 2200
        let wasLiquid = false
        let reactWinkL = 1
        let reactWinkR = 1
        let reactSide = 1
        let pokeFlip = 1

        const canPoke = variant !== 'watermark' && poke
        const onPoke = (event) => {
          botFaceTouchActivity()
          const nowPoke = botFaceNow()
          let side = pokeFlip
          pokeFlip *= -1
          if (event && Number.isFinite(Number(event.clientX)) && typeof rootEl.getBoundingClientRect === 'function') {
            const rect = rootEl.getBoundingClientRect()
            side = Number(event.clientX) < rect.left + rect.width / 2 ? -1 : 1
          }
          reactSide = side
          reactWinkL = 1
          reactWinkR = 1
          reactUntil = nowPoke + 640
        }
        if (canPoke && typeof rootEl.addEventListener === 'function') rootEl.addEventListener('pointerdown', onPoke)

        const frame = (now) => {
          raf = 0
          if (stopped) return
          if (typeof document !== 'undefined' && document.hidden) {
            last = now
            return
          }
          raf = requestAnimationFrame(frame)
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
          const shapeCfg = BOT_FACE_SHAPE_SPECS[currentAppearance.shape] || BOT_FACE_SHAPE_SPECS.classic
          const eyeCfg = BOT_FACE_EYE_SPECS[currentAppearance.eyes] || BOT_FACE_EYE_SPECS.capsule
          const nextTempo = BOT_FACE_TEMPO_SPECS[currentAppearance.tempo] || BOT_FACE_TEMPO_SPECS.standard
          if (nextTempo !== tempo) {
            tempo = nextTempo
            nextBlinkAt = now + (900 + rand() * 1200) * tempo.blink
            nextLookAt = now + 900 * tempo.gazeHold
          }
          const speed = tempo.speed
          const amp = tempo.amp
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
          }

          const idleLike = currentState === 'idle' || currentState === 'empty'
          const wantsNap = currentAppearance.nap !== false && idleLike && now - botFaceLastActivityAt > BOT_FACE_NAP_AFTER_MS && now >= reactUntil
          if (wasNap && !wantsNap) {
            blinkStart = now
            blinkDuration = 180
          }
          wasNap = wantsNap
          napAmount += ((wantsNap ? 1 : 0) - napAmount) * (1 - Math.exp(-dt * (wantsNap ? 2.2 : 5.5)))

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
          if (followActiveRef.current && botFacePointerSeen) {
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
              if (dist < 360) {
                const strength = Math.min(1, dist / 72)
                const falloff = 1 - Math.min(1, dist / 360)
                const nx = dist > 0.5 ? (dx / dist) * strength : 0
                const ny = dist > 0.5 ? (dy / dist) * strength : 0
                const weight = (currentState === 'idle' || currentState === 'empty' ? 0.78 : 0.32) * (0.45 + 0.55 * falloff) * tempo.follow
                desiredX = desiredX * (1 - weight) + nx * weight
                desiredY = desiredY * (1 - weight) + ny * weight
              }
            }
          }
          if (napAmount > 0.001) {
            desiredX *= 1 - napAmount
            desiredY *= 1 - napAmount
          }
          const gazeK = 1 - Math.exp(-dt * (currentState === 'writing' ? 10 : 6.5) * speed)
          gazeX += (desiredX - gazeX) * gazeK
          gazeY += (desiredY - gazeY) * gazeK

          let blink = 1
          const allowBlink = currentState !== 'success' && currentState !== 'disabled' && currentState !== 'open'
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

          let reactTilt = 0
          let reactHop = 0
          if (now < reactUntil) {
            const progress = 1 - Math.max(0, reactUntil - now) / 640
            const wave = Math.sin(Math.min(1, progress) * Math.PI)
            reactHop = -wave * 4.4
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

          const winkL = reactWinkL
          const winkR = (preset.winkR ?? 1) * reactWinkR
          const napLid = 1 - 0.8 * napAmount
          const leftH = Math.max(1.2, eyeCfg.h * Math.max(0.055, preset.sy * winkL * blink * napLid))
          const rightH = Math.max(1.2, eyeCfg.h * Math.max(0.055, preset.sy * winkR * blink * napLid))
          const eyeWidth = eyeCfg.w * preset.sx
          const eyeCenterY = shapeCfg.eyeY + (preset.eyeDrop || 0) + gazeY * 3.4
          const lookX = gazeX * 4.4
          botFaceSetEye(eyeL, shapeCfg.leftX + lookX, eyeCenterY, eyeWidth, leftH, preset.rotL || 0)
          botFaceSetEye(eyeR, shapeCfg.rightX + lookX, eyeCenterY, eyeWidth, rightH, preset.rotR || 0)

          const breathSpeed = (currentState === 'writing' ? 3.6 : (currentState === 'loading' ? 2.2 : (currentState === 'failed' || currentState === 'error' ? 1.0 : (currentState === 'disabled' ? 0.55 : 1.55)))) * speed * (1 - 0.45 * napAmount)
          const breathAmp = (currentState === 'writing' ? 0.015 : (currentState === 'disabled' ? 0.005 : 0.009)) * amp * (1 - 0.35 * napAmount)
          const breathe = Math.sin(time * breathSpeed) * breathAmp
          const sway = idleLike
            ? Math.sin(time * 0.68 * speed) * 0.9 * amp * (1 - napAmount)
            : (currentState === 'missing' ? Math.sin(time * 2.2 * speed) * 2.2 * amp : 0)
          const wobble = currentState === 'writing' ? Math.sin(time * 3.6 * speed) * 0.55 * amp : 0
          let hop = 0
          const since = (now - stateSince) / 1000
          if (currentState === 'success' && since < 0.56) hop = -Math.sin(Math.min(1, since / 0.56) * Math.PI) * 3.2
          else if (currentState === 'open' && since < 0.5) hop = -Math.sin(Math.min(1, since / 0.5) * Math.PI) * 1.5
          hop += reactHop

          const liquidOn = currentAppearance.liquid === true
          const bodyShapeEl = bodyShapeRef.current
          if (!liquidOn) {
            if (wasLiquid && bodyShapeEl && baseBodyRef.current) {
              // 关闭液态时把 rAF 改过的矩形几何还原，避免残留膨胀形状。
              for (const key of ['x', 'y', 'width', 'height', 'rx']) bodyShapeEl.setAttribute(key, String(baseBodyRef.current[key]))
            }
            wasLiquid = false
            liquidSwell = 0
            liquidUntil = 0
          } else {
            if (!wasLiquid) {
              wasLiquid = true
              nextLiquidAt = now + 2000 + rand() * 2200
            }
            if (now >= nextLiquidAt) {
              liquidUntil = now + 1450
              nextLiquidAt = now + 6200 + rand() * 3200
            }
            const swellTarget = (now < liquidUntil || currentState === 'writing' || currentState === 'success' || currentState === 'open') ? 1 : 0
            liquidSwell += (swellTarget - liquidSwell) * Math.min(1, dt * 4.4)
            if (bodyShapeEl) {
              const wob = Math.sin(time * 1.85 * speed) * 1.35 * amp
              const wob2 = Math.cos(time * 1.32 * speed + 0.7) * 1.1 * amp
              const base = { x: 6, y: 6, w: 88, h: 88, rx: 42 }
              const full = { x: 1.2, y: 1.2, w: 97.6, h: 97.6, rx: 48.8 }
              const x = base.x + (full.x - base.x) * liquidSwell + wob * (0.42 + liquidSwell * 0.25)
              const y = base.y + (full.y - base.y) * liquidSwell + wob2 * (0.42 + liquidSwell * 0.25)
              const w = base.w + (full.w - base.w) * liquidSwell + wob * 0.55
              const h = base.h + (full.h - base.h) * liquidSwell - wob2 * 0.55
              const rx = Math.min(w, h) * (0.475 - 0.02 * liquidSwell + Math.sin(time * 1.1 * speed) * 0.01)
              bodyShapeEl.setAttribute('x', Math.max(0.4, x).toFixed(2))
              bodyShapeEl.setAttribute('y', Math.max(0.4, y).toFixed(2))
              bodyShapeEl.setAttribute('width', Math.min(99.2, w).toFixed(2))
              bodyShapeEl.setAttribute('height', Math.min(99.2, h).toFixed(2))
              bodyShapeEl.setAttribute('rx', Math.max(2, rx).toFixed(2))
            }
          }

          const tilt = (preset.tilt || 0) + sway + wobble + reactTilt + napAmount * 1.8
          const bodyY = (preset.bodyY || 0) + hop + napAmount * 1.5
          const liquidBoost = 1 + liquidSwell * (liquidOn ? 0.025 : 0)
          const scaleX = (1 + breathe) * liquidBoost
          const scaleY = (1 - breathe * 0.55) * liquidBoost
          bodyEl.setAttribute('transform', `translate(50 ${(50 + bodyY).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${scaleX.toFixed(4)} ${scaleY.toFixed(4)}) translate(-50 -50)`)
          bodyEl.setAttribute('opacity', String(preset.dim ?? 1))
        }

        const onVisibility = () => {
          if (stopped || typeof document === 'undefined' || document.hidden) return
          botFaceTouchActivity()
          last = performance.now()
          if (raf === 0) raf = requestAnimationFrame(frame)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('visibilitychange', onVisibility)
        }
        raf = requestAnimationFrame(frame)
        return () => {
          stopped = true
          if (raf) cancelAnimationFrame(raf)
          raf = 0
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('visibilitychange', onVisibility)
          }
          if (canPoke && typeof rootEl.removeEventListener === 'function') rootEl.removeEventListener('pointerdown', onPoke)
        }
      }, [follow, variant, animate, poke])

      const bodyNode = h('rect', {
        ref: bodyShapeRef,
        className: `fm-bot-body-shape${isOutline ? ' fm-bot-body-outline' : ''}${appearance.liquid ? ' fm-bot-body-liquid' : ''}`,
        ...bodyAttrs,
        ...(isOutline
          ? { fill: 'none', stroke: 'currentColor', strokeWidth: shape.stroke ?? 5.2, strokeLinejoin: 'round' }
          : { mask: `url(#${maskId})` }),
      })
      const glossNode = !isOutline && shape.gloss
        ? h('ellipse', {
          className: 'fm-bot-gloss',
          cx: shape.gloss.cx, cy: shape.gloss.cy, rx: shape.gloss.rx, ry: shape.gloss.ry,
          transform: `rotate(${shape.gloss.rot} ${shape.gloss.cx} ${shape.gloss.cy})`,
        })
        : null

      return h('svg', {
        ref: rootRef,
        className,
        viewBox: '0 0 100 100',
        width: size,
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
        'data-drift': appearance.drift ? 'on' : 'off',
      },
      isOutline
        ? null
        : h('defs', null,
          h('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 100, height: 100 },
            h('rect', { x: 0, y: 0, width: 100, height: 100, fill: '#fff' }),
            h('rect', { ref: eyeLRef, className: 'fm-bot-eye', fill: '#000', ...pose.left }),
            h('rect', { ref: eyeRRef, className: 'fm-bot-eye', fill: '#000', ...pose.right }),
          ),
        ),
      h('g', { ref: bodyRef, className: 'fm-bot-body', transform: pose.bodyTransform, opacity: pose.opacity },
        bodyNode,
        isOutline
          ? [
            h('rect', { key: 'eye-l', ref: eyeLRef, className: 'fm-bot-eye fm-bot-eye-solid', fill: 'currentColor', ...pose.left }),
            h('rect', { key: 'eye-r', ref: eyeRRef, className: 'fm-bot-eye fm-bot-eye-solid', fill: 'currentColor', ...pose.right }),
          ]
          : [
            glossNode,
            appearance.liquid ? h('circle', { key: 'liquid-drop', className: 'fm-bot-drop', cx: 74, cy: 76, r: 2.8 }) : null,
          ],
      ),
      )
    }

    /** 背景飘浮小机器人：低频横穿内容区，纯装饰、不可点击，遵守减少动效与位置开关。 */
    function BotDriftLayer() {
      const [globalUi] = useGlobalUiPrefs()
      if (globalUi?.bot?.drift === false) return null
      return h('div', { className: 'fm-drift-layer', 'aria-hidden': 'true' },
        h('span', { className: 'fm-drift-bot fm-drift-bot-a' },
          h(BotFace, { state: 'idle', size: 28, variant: 'drift', follow: false }),
        ),
        h('span', { className: 'fm-drift-bot fm-drift-bot-b' },
          h(BotFace, { state: 'idle', size: 18, variant: 'drift', follow: false, poke: false }),
        ),
      )
    }