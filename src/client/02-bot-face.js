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

    // === 聊天气泡：跟随小脸的独立气泡；状态短句 + 性格预设语料 + 可选 DSH 模型短句 ===
    const BOT_FACE_BUBBLE_VARIANTS = new Set(['hero', 'preview', 'header', 'header-bar'])
    const BOT_FACE_BUBBLE_MOODS = ['warm', 'gentle', 'lively', 'cool', 'aloof', 'silent']
    const BOT_FACE_BUBBLE_TEMPO = {
      warm: [11000, 19000],
      gentle: [16000, 28000],
      lively: [13000, 23000],
      cool: [28000, 46000],
      aloof: [38000, 62000],
      silent: [0, 0],
    }
    const BOT_FACE_BUBBLE_COPY = {
      zh: {
        state: {
          writing: ['记下来啦…', '让我理一理…', '马上写好！'],
          saving: ['已记录！', '收好啦～', '记下了！'],
          success: ['已记录！', '搞定！', '又存好一条～'],
          failed: ['呜…没记成。', '哎呀，写失败了。'],
          error: ['哎呀，出错了…', '脑子卡了一下。'],
          loading: ['开机中…', '等我一下下～'],
          refreshing: ['我看看最新状态…', '马上就好～'],
          searching: ['我翻翻记忆…', '找找看～'],
          noResults: ['诶？没找到呢。', '翻了一遍，没有。'],
          reading: ['让我看看…', '在读你的记忆～'],
          attention: ['这里好像要整理啦！', '有个小提醒哦～'],
          missing: ['这里还没有记忆，要建一个吗？', '还没有记忆呢。'],
          empty: ['空空的，等第一条记忆～', '还没有内容哦。'],
          disabled: ['我先睡一会儿…', '关掉啦，我打个盹。'],
          open: ['我在！', '来啦来啦～'],
        },
        mood: {
          warm: ['我爱你，主人！', '今天也最最喜欢你！', '你回来啦，我等你好久了！', '有我在，什么都不怕！', '抱抱！充电完成！'],
          gentle: ['早上好呀～', '慢慢来，我陪着你。', '别太累啦，记得喝水。', '我一直都在哦。', '今天也辛苦了～'],
          lively: ['早上好！', '我又出现了！', '今天也一起加油吧！', '嘿嘿，被发现了！', '戳我干嘛呀～', '出发出发！'],
          cool: ['嗯。', '在。', '知道了。', '有事说事。', '还行。'],
          aloof: ['……', '哼。', '无事勿扰。', '别老盯着我看。', '随便你。'],
          silent: ['嗯。', '……', '好。', '记。'],
        },
        poke: ['戳我干嘛呀～', '嘿嘿，被发现了！', '再戳要头晕啦！', '晕了晕了…', '我在呢！'],
      },
      en: {
        state: {
          writing: ['Writing it down…', 'Let me sort this out…', 'Almost there!'],
          saving: ['Noted!', 'Saved it safely~', 'Got it!'],
          success: ['Noted!', 'Done!', 'One more saved~'],
          failed: ['Oh no, save failed.', 'That did not stick…'],
          error: ['Oops, something broke…', 'My brain hiccuped.'],
          loading: ['Booting up…', 'One moment~'],
          refreshing: ['Checking the latest…', 'Almost done~'],
          searching: ['Looking through memories…', 'Let me find it~'],
          noResults: ['Hmm, nothing found.', 'I looked everywhere.'],
          reading: ['Let me read this…', 'Reading your memory~'],
          attention: ['This needs some tidying!', 'A little reminder~'],
          missing: ['No memories here yet.', 'Want to start one?'],
          empty: ['So empty, waiting for the first one~', 'Nothing here yet.'],
          disabled: ['I will take a nap…', 'Disabled, dozing off.'],
          open: ['I am here!', 'Coming right up~'],
        },
        mood: {
          warm: ['I love you, master!', 'You are my favorite!', 'You are back, I missed you!', 'I have got you!', 'Hug! Recharged!'],
          gentle: ['Good morning~', 'Take your time, I am here.', 'Do not overwork, okay?', 'I am always here.', 'You did well today~'],
          lively: ['Good morning!', 'I am back again!', 'Let us go, go, go!', 'Hehe, you found me!', 'Why poke me~', 'Off we go!'],
          cool: ['Mm.', 'Here.', 'Got it.', 'Make it quick.', 'Fine.'],
          aloof: ['…', 'Hmph.', 'Do not disturb.', 'Stop staring.', 'Whatever.'],
          silent: ['Mm.', '…', 'Okay.', 'Noted.'],
        },
        poke: ['Why poke me~', 'Hehe, you found me!', 'One more poke and I get dizzy!', 'Dizzy…', 'I am here!'],
      },
    }
    const BOT_FACE_BUBBLE_AI_TTL_MS = 5 * 60 * 1000
    const BOT_FACE_BUBBLE_AI_FAIL_MS = 45 * 1000
    const botFaceBubbleAiCache = new Map()
    const botFaceBubbleAiInflight = new Map()
    const botFaceBubbleAiFailUntil = new Map()
    let botFaceBubbleLastAt = -99999
    let botFaceBubbleLastLine = ''

    function botFaceBubbleLang() {
      const pref = typeof readUiLocalePref === 'function' ? readUiLocalePref() : 'auto'
      if (pref === 'zh' || pref === 'en') return pref
      try {
        const lang = String(document?.documentElement?.lang || (typeof navigator !== 'undefined' ? navigator.language : '') || 'zh').toLowerCase()
        return lang.startsWith('en') ? 'en' : 'zh'
      } catch { return 'zh' }
    }

    function botFaceNormalizeMood(value) {
      return BOT_FACE_BUBBLE_MOODS.includes(value) ? value : 'lively'
    }

    function botFaceNormalizeBubbleModel(value) {
      if (typeof value !== 'string' || value.trim() === '' || value === 'preset') return 'preset'
      if (value === 'follow') return 'follow'
      const cut = value.indexOf('|')
      if (cut > 0 && cut < value.length - 1) return value.trim()
      return 'preset'
    }

    function botFaceBubbleCopy() {
      return BOT_FACE_BUBBLE_COPY[botFaceBubbleLang()] || BOT_FACE_BUBBLE_COPY.zh
    }

    function botFaceBubblePick(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return ''
      if (lines.length === 1) return lines[0]
      let next = lines[Math.floor(Math.random() * lines.length)]
      for (let attempt = 0; attempt < 4 && next === botFaceBubbleLastLine; attempt += 1) {
        next = lines[Math.floor(Math.random() * lines.length)]
      }
      botFaceBubbleLastLine = next
      return next
    }

    function botFaceBubbleTone(state) {
      if (state === 'failed' || state === 'error') return 'error'
      if (state === 'success' || state === 'saving') return 'success'
      return 'soft'
    }

    function botFaceBubbleModelKey(modelPref, mood, lang) {
      return `${modelPref}|${mood}|${lang}`
    }

    function botFaceBubbleModelActive(modelPref) {
      return typeof modelPref === 'string' && modelPref !== '' && modelPref !== 'preset'
    }

    function botFaceBubbleTakeAiLine(modelPref, mood, lang) {
      const key = botFaceBubbleModelKey(modelPref, mood, lang)
      const entry = botFaceBubbleAiCache.get(key)
      if (!entry) return ''
      if (Date.now() > entry.expiresAt || !Array.isArray(entry.lines) || entry.lines.length === 0) {
        botFaceBubbleAiCache.delete(key)
        return ''
      }
      return entry.lines.shift() || ''
    }

    function botFaceBubbleFetchAi(modelPref, mood, state, lang, avoid) {
      if (!botFaceBubbleModelActive(modelPref) || typeof request !== 'function') return Promise.resolve('')
      const key = botFaceBubbleModelKey(modelPref, mood, lang)
      const existing = botFaceBubbleAiInflight.get(key)
      if (existing) return existing
      if (Date.now() < (botFaceBubbleAiFailUntil.get(key) ?? 0)) return Promise.resolve('')
      let provider = ''
      let model = ''
      if (modelPref !== 'follow') {
        const cut = modelPref.indexOf('|')
        provider = modelPref.slice(0, cut)
        model = modelPref.slice(cut + 1)
      }
      const payload = {
        state: typeof state === 'string' ? state : 'idle',
        mood,
        lang,
        provider,
        model,
        avoid: Array.isArray(avoid) ? avoid.slice(0, 6) : [],
      }
      const task = request(`${API}/bubble-line`, 14000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((data) => {
        const text = typeof data?.text === 'string' ? data.text.trim() : ''
        if (text === '') return ''
        const prev = botFaceBubbleAiCache.get(key)
        const lines = prev && prev.expiresAt > Date.now() && Array.isArray(prev.lines) ? prev.lines : []
        if (!lines.includes(text)) lines.push(text)
        botFaceBubbleAiCache.set(key, { lines: lines.slice(-4), expiresAt: Date.now() + BOT_FACE_BUBBLE_AI_TTL_MS })
        botFaceBubbleAiFailUntil.delete(key)
        return text
      }).catch(() => {
        botFaceBubbleAiFailUntil.set(key, Date.now() + BOT_FACE_BUBBLE_AI_FAIL_MS)
        return ''
      }).finally(() => {
        botFaceBubbleAiInflight.delete(key)
      })
      botFaceBubbleAiInflight.set(key, task)
      return task
    }

    function botFaceBubbleClaim(force = false) {
      const now = botFaceNow()
      if (!force && now - botFaceBubbleLastAt < 5200) return false
      botFaceBubbleLastAt = now
      return true
    }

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
      detail: true,
      bubble: true,
      bubbleMood: 'lively',
      bubbleModel: 'preset',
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
        detail: value.detail !== false,
        bubble: value.bubble !== false,
        bubbleMood: botFaceNormalizeMood(value.bubbleMood),
        bubbleModel: botFaceNormalizeBubbleModel(value.bubbleModel),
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
      const bubbleEnabled = appearance.bubble !== false && props?.bubble !== false && BOT_FACE_BUBBLE_VARIANTS.has(variant)
      const faceDetail = appearance.detail !== false
      const bubblePortal = props?.bubblePortal || null
      const bubbleMood = appearance.bubbleMood
      const bubbleModelPref = appearance.bubbleModel
      const bubbleLang = botFaceBubbleLang()
      const info = BOT_FACE_STATE_MAP[state] || BOT_FACE_STATE_MAP.idle
      const infoRef = useRef(info)
      infoRef.current = info
      const hostRef = useRef(null)
      const faceRef = useRef(null)
      const prevStateRef = useRef(null)
      const prevBubbleStateRef = useRef(null)
      const prevBubbleMoodRef = useRef(bubbleMood)
      const sleepingRef = useRef(false)
      const wakeFaceRef = useRef(null)
      const pokeRef = useRef({ times: [], timer: null })
      const [bubble, setBubble] = useState(null)
      const [bubblePos, setBubblePos] = useState(null)
      const readBubblePos = () => {
        const rect = hostRef.current && typeof hostRef.current.getBoundingClientRect === 'function'
          ? hostRef.current.getBoundingClientRect()
          : null
        if (rect && rect.width > 0 && rect.height > 0) {
          return { left: Math.round(rect.left - 8), top: Math.round(rect.top + rect.height / 2 + 3) }
        }
        return null
      }
      const bubbleTimersRef = useRef({ hide: null, exit: null, talk: null })
      const bubbleIdRef = useRef(0)
      const bubbleRef = useRef(null)
      bubbleRef.current = bubble
      const bubbleHoverRef = useRef(false)
      const bubbleHideAtRef = useRef(0)
      const bubbleRemainingRef = useRef(0)
      const bubbleConfigRef = useRef({ enabled: bubbleEnabled, mood: bubbleMood, model: bubbleModelPref, lang: bubbleLang })
      bubbleConfigRef.current = { enabled: bubbleEnabled, mood: bubbleMood, model: bubbleModelPref, lang: bubbleLang }

      const armBubbleTimer = (fn, ms) => {
        if (typeof setTimeout !== 'function') return null
        const timer = setTimeout(fn, ms)
        if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
        return timer
      }
      const clearBubbleTimers = () => {
        const timers = bubbleTimersRef.current
        for (const key of ['hide', 'exit', 'talk']) {
          if (timers[key] !== null) clearTimeout(timers[key])
          timers[key] = null
        }
      }
      const startBubbleExit = (id) => {
        const timers = bubbleTimersRef.current
        if (timers.hide !== null) {
          clearTimeout(timers.hide)
          timers.hide = null
        }
        if (timers.exit !== null) {
          clearTimeout(timers.exit)
          timers.exit = null
        }
        bubbleHideAtRef.current = 0
        setBubble((prev) => (prev && prev.id === id ? { ...prev, exiting: true } : prev))
        timers.exit = armBubbleTimer(() => {
          timers.exit = null
          bubbleHoverRef.current = false
          bubbleRemainingRef.current = 0
          setBubble((prev) => (prev && prev.id === id ? null : prev))
        }, 230)
      }
      const scheduleBubbleExit = (id, ms) => {
        const timers = bubbleTimersRef.current
        if (timers.hide !== null) {
          clearTimeout(timers.hide)
          timers.hide = null
        }
        const delay = Math.max(250, ms)
        bubbleHideAtRef.current = Date.now() + delay
        timers.hide = armBubbleTimer(() => {
          timers.hide = null
          bubbleHideAtRef.current = 0
          if (bubbleHoverRef.current) return
          startBubbleExit(id)
        }, delay)
      }
      const holdBubble = () => {
        bubbleHoverRef.current = true
        const timers = bubbleTimersRef.current
        if (timers.hide !== null) {
          clearTimeout(timers.hide)
          timers.hide = null
        }
        const current = bubbleRef.current
        if (current && !current.exiting) {
          const left = bubbleHideAtRef.current > 0 ? bubbleHideAtRef.current - Date.now() : bubbleRemainingRef.current
          bubbleRemainingRef.current = Math.max(600, left)
        }
        bubbleHideAtRef.current = 0
      }
      const releaseBubble = () => {
        bubbleHoverRef.current = false
        const current = bubbleRef.current
        if (!current || current.exiting) return
        scheduleBubbleExit(current.id, Math.max(600, bubbleRemainingRef.current || 1600))
      }
      const showBubble = (text, options = {}) => {
        const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
        if (value === '') return 0
        const keepHover = bubbleHoverRef.current && bubbleRef.current !== null && !bubbleRef.current.exiting
        clearBubbleTimers()
        bubbleIdRef.current += 1
        const id = bubbleIdRef.current
        const tone = ['success', 'error', 'cute', 'ai'].includes(options.tone) ? options.tone : 'soft'
        const duration = Number.isFinite(options.duration) ? options.duration : 3200
        const source = typeof options.source === 'string' ? options.source : 'preset'
        botFaceBubbleLastAt = botFaceNow()
        bubbleTimersRef.current.talk = null
        bubbleHoverRef.current = keepHover
        const visibleMs = Math.max(1500, duration - 230)
        bubbleRemainingRef.current = visibleMs
        bubbleHideAtRef.current = 0
        if (bubblePortal) {
          const nextPos = readBubblePos()
          if (nextPos) setBubblePos(nextPos)
        }
        setBubble({ id, text: value, tone, source, mood: bubbleConfigRef.current.mood, exiting: false })
        const timers = bubbleTimersRef.current
        if (!keepHover) scheduleBubbleExit(id, visibleMs)
        const face = faceRef.current
        if (face && typeof face.talk === 'function') {
          try { face.talk(0.34, { wide: 0.3, round: 0.5 }) } catch { /* 嘴型驱动失败不影响气泡 */ }
          timers.talk = armBubbleTimer(() => {
            timers.talk = null
            try { faceRef.current?.talk(0) } catch { /* 忽略 */ }
          }, 560)
        }
        return id
      }
      const showBubbleRef = useRef(showBubble)
      showBubbleRef.current = showBubble

      useEffect(() => {
        const host = hostRef.current
        if (!host || typeof BbotFaceLib === 'undefined' || !BbotFaceLib || typeof BbotFaceLib.createFace !== 'function') return undefined
        let face = null
        try {
          face = BbotFaceLib.createFace(host, {
            expression: infoRef.current.expression,
            pupils: faceDetail,
            mouth: faceDetail,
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
      }, [follow, animate, faceDetail])

      useEffect(() => () => {
        const pokeState = pokeRef.current
        if (pokeState.timer !== null) clearTimeout(pokeState.timer)
        pokeState.timer = null
        clearBubbleTimers()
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
        wakeFaceRef.current = wake
        if (smart || nap) botFaceBindActivity()
        if (nap && typeof setTimeout === 'function') {
          botFaceWakeWatchers.add(wake)
          arm()
        }
        return () => {
          disposed = true
          wakeFaceRef.current = null
          clearTimers()
          if (ambientTimer !== null) clearTimeout(ambientTimer)
          if (napTimer !== null) clearTimeout(napTimer)
          botFaceWakeWatchers.delete(wake)
          botFaceTypingWatchers.delete(onTyping)
          try { face.talk(0) } catch { /* 忽略 */ }
          sleepingRef.current = false
        }
      }, [state, react, nap, animate, follow, smart, faceDetail])

      // 状态变化时立刻说对应短句；首次挂载给一句问候/状态反应，静默性格不主动开口。
      useEffect(() => {
        if (!bubbleEnabled) {
          prevBubbleStateRef.current = null
          return undefined
        }
        const prev = prevBubbleStateRef.current
        prevBubbleStateRef.current = state
        const moodChanged = prevBubbleMoodRef.current !== bubbleMood
        prevBubbleMoodRef.current = bubbleMood
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        const config = bubbleConfigRef.current
        const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
        const moodLines = copy.mood[config.mood] || copy.mood.lively
        const stateLines = copy.state[state]
        let timer = null
        const speak = () => {
          if (!bubbleConfigRef.current.enabled) return
          if (state !== 'idle') {
            const line = botFaceBubblePick(stateLines || moodLines)
            if (line === '') return
            showBubbleRef.current(line, {
              tone: botFaceBubbleTone(state),
              duration: state === 'success' || state === 'saving' ? 3200 : 2800,
              source: 'state',
            })
            return
          }
          if (config.mood === 'silent') return
          const ai = botFaceBubbleTakeAiLine(config.model, config.mood, config.lang)
          const line = ai || botFaceBubblePick(moodLines)
          if (line === '') return
          showBubbleRef.current(line, { tone: ai ? 'ai' : 'soft', duration: 3600, source: ai ? 'ai' : 'preset' })
        }
        if (prev === null) timer = armBubbleTimer(speak, state === 'idle' ? 1100 + Math.random() * 600 : 620)
        else if (prev !== state && state !== 'idle') timer = armBubbleTimer(speak, 60)
        else if (moodChanged && state === 'idle' && bubbleMood !== 'silent') timer = armBubbleTimer(speak, 220)
        return () => { if (timer !== null) clearTimeout(timer) }
      }, [state, bubbleEnabled, bubbleMood, bubbleModelPref, bubbleLang, smart])

      // 空闲时偶尔主动冒泡：按性格控制频率；有 DSH 模型时后台预取一句，失败自动退回预设语料。
      useEffect(() => {
        if (!bubbleEnabled || !smart || !animate || bubbleMood === 'silent' || !BOT_FACE_IDLE_STATES.has(state)) return undefined
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        let cancelled = false
        let timer = null
        let ticks = 0
        const host = hostRef.current
        const delayRange = BOT_FACE_BUBBLE_TEMPO[bubbleMood] || BOT_FACE_BUBBLE_TEMPO.lively
        const schedule = (ms) => { timer = armBubbleTimer(tick, ms) }
        const prefetch = () => {
          const config = bubbleConfigRef.current
          if (!botFaceBubbleModelActive(config.model)) return
          const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
          const avoid = [...(copy.mood[config.mood] || []), botFaceBubbleLastLine].filter(Boolean).slice(0, 6)
          botFaceBubbleFetchAi(config.model, config.mood, state, config.lang, avoid)
        }
        const tick = () => {
          timer = null
          if (cancelled) return
          if (!botFaceCanAnimate(host) || (typeof document !== 'undefined' && document.hidden)) {
            schedule(4500)
            return
          }
          // 打盹时被自己的冒泡念头叫醒：先蹭一下活动时间并唤回当前表情，再开口。
          if (sleepingRef.current) {
            try { botFaceTouchActivity() } catch { /* 忽略 */ }
            if (sleepingRef.current) {
              try { wakeFaceRef.current?.() } catch { /* 忽略 */ }
            }
          }
          ticks += 1
          if (botFaceBubbleClaim(false)) {
            const config = bubbleConfigRef.current
            const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
            const ai = botFaceBubbleTakeAiLine(config.model, config.mood, config.lang)
            const line = ai || botFaceBubblePick(copy.mood[config.mood] || copy.mood.lively)
            if (line !== '') showBubbleRef.current(line, { tone: ai ? 'ai' : 'soft', duration: 3600, source: ai ? 'ai' : 'preset' })
          }
          if (ticks % 2 === 1) prefetch()
          schedule(delayRange[0] + Math.random() * Math.max(1, delayRange[1] - delayRange[0]))
        }
        const firstDelay = (variant === 'header' || variant === 'header-bar' ? 9000 : 6000) + Math.random() * 4000
        schedule(firstDelay)
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [state, bubbleEnabled, bubbleMood, bubbleModelPref, bubbleLang, animate, smart, variant])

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
          const pokeCount = pokeState.times.length
          if (pokeState.timer !== null) {
            clearTimeout(pokeState.timer)
            pokeState.timer = null
          }
          if (pokeCount >= 3) {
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
          if (bubbleConfigRef.current.enabled) {
            const config = bubbleConfigRef.current
            const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
            const lines = copy.poke
            if (pokeCount >= 3) {
              showBubbleRef.current(botFaceBubblePick(lines.slice(2, 4)), { tone: 'cute', duration: 3000, source: 'poke' })
            } else if (config.mood !== 'silent') {
              showBubbleRef.current(botFaceBubblePick(lines), { tone: 'cute', duration: 3000, source: 'poke' })
            }
          }
        }
        if (typeof props?.onClick === 'function') props.onClick(event)
      }

      const stateSkin = state === 'failed' || state === 'error'
        ? 'var(--dsw-alias-state-error-primary, #cf222e)'
        : (state === 'disabled' ? 'var(--dsw-alias-label-tertiary, #8b949e)' : 'var(--fm-face-color, var(--fm-accent, var(--fm-hbtn-accent, #4f6bed)))')
      const style = {
        width: size,
        height: size,
        '--face-skin': stateSkin,
        '--face-ink': '#ffffff',
        '--face-ring': 'transparent',
      }
      if (customColor) style['--fm-face-color'] = customColor
      const onBubbleClick = (event) => {
        event?.preventDefault?.()
        event?.stopPropagation?.()
        const config = bubbleConfigRef.current
        if (!config.enabled) return
        const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
        const pool = state !== 'idle' && Array.isArray(copy.state[state])
          ? copy.state[state]
          : (copy.mood[config.mood] || copy.poke)
        const local = botFaceBubblePick(pool.length > 0 ? pool : copy.poke)
        const id = showBubbleRef.current(local, { tone: 'cute', duration: 3800, source: 'click' })
        if (config.mood !== 'silent' && botFaceBubbleModelActive(config.model) && id !== 0) {
          const avoid = [...pool, local].filter(Boolean).slice(0, 6)
          botFaceBubbleFetchAi(config.model, config.mood, state, config.lang, avoid).then((ai) => {
            if (ai && bubbleConfigRef.current.enabled && bubbleIdRef.current === id) {
              showBubbleRef.current(ai, { tone: 'ai', duration: 4200, source: 'ai' })
            }
          })
        }
      }
      const hostNode = h('span', {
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
      useEffect(() => {
        if (bubbleEnabled) return
        bubbleHoverRef.current = false
        bubbleHideAtRef.current = 0
        bubbleRemainingRef.current = 0
        clearBubbleTimers()
        setBubble(null)
      }, [bubbleEnabled])

      // 关闭气泡时也保留统一的 wrapper 结构，避免内部小脸宿主被销毁重建。
      const portalPos = bubblePortal ? (bubblePos || readBubblePos()) : null
      const bubbleNode = bubbleEnabled && bubble
        ? h('span', {
          key: `bubble-${bubble.id}`,
          className: `fm-bot-bubble${bubblePortal ? ' fm-bot-bubble-portal' : ''}${bubble.exiting ? ' is-out' : ''}`,
          'data-bot-bubble': '1',
          'data-tone': bubble.tone,
          'data-mood': bubble.mood,
          'data-source': bubble.source,
          role: 'status',
          'aria-live': 'polite',
          style: bubblePortal && portalPos
            ? { position: 'fixed', left: `${portalPos.left}px`, top: `${portalPos.top}px`, translate: '-100% -50%' }
            : undefined,
          onClick: onBubbleClick,
          onPointerEnter: holdBubble,
          onPointerLeave: releaseBubble,
          onPointerDown: (event) => { event?.stopPropagation?.() },
        }, h('span', { className: 'fm-bot-bubble-text' }, bubble.text))
        : null
      return h('span', {
        className: `fm-bot-wrap${bubbleEnabled ? '' : ' is-bubble-off'}`,
        'data-bot-variant': variant,
        'data-bubble-on': bubbleEnabled ? 'on' : 'off',
        'data-bubble-mood': bubbleMood,
      }, hostNode, bubblePortal
        ? (bubbleNode && portalPos ? h(bubblePortal, null, bubbleNode) : null)
        : bubbleNode)
    }