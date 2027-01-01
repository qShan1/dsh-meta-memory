    function YuanSoundControls({ prefs: raw, t, save }) {
      const prefs = yuanSoundPrefs(raw)
      const { fxEnabled, fxVolume, fxTimbre } = prefs
      const [test, setTest] = useState('')
      const feedback = useRef(null)
      useEffect(() => () => clearTimeout(feedback.current), [])
      const preview = (patch = {}, cue = 'answer') => {
        const next = { ...prefs, ...patch }
        const ok = playYuanSound(cue, next, true)
        setTest(ok ? cue : next.fxVolume ? 'blocked' : 'muted')
        clearTimeout(feedback.current)
        feedback.current = setTimeout(() => setTest(''), ok ? 540 : 2500)
        feedback.current?.unref?.()
      }
      const update = patch => {
        save(patch)
        if (patch.fxEnabled === false || patch.fxVolume === 0) {
          closeYuanAudio()
          setTest('')
        } else if (patch.fxEnabled || patch.fxTimbre) preview(patch)
      }
      const wave = [4, 8, 14, 9, 6, 13, 19, 11, 7, 12, 7, 4]
      return h('div', { className: 'fm-yuan-audio', 'data-muted': !fxEnabled || !fxVolume ? '1' : '0' },
        h('div', { className: 'fm-yuan-audio-head' },
          h('span', { className: 'fm-yuan-wave', 'data-play': test === 'answer' ? '1' : '0', 'aria-hidden': 'true' },
            ...wave.map((v, i) => h('i', { key: i, style: { height: v + 'px', animationDelay: i * 19 + 'ms' } }))),
          h('div', { className: 'fm-grow' },
            h('strong', null, t('yuan.sound'), fmHelpTip(t('yuan.soundHint')))),
          h('button', { type: 'button', className: 'fm-switch', role: 'switch', 'aria-label': t('yuan.sound'),
            'aria-checked': fxEnabled, onClick: () => update({ fxEnabled: !fxEnabled }) })),
        fxEnabled && h('div', { className: 'fm-yuan-mixer' },
          h('div', {
            className: 'fm-yuan-timbres',
            role: 'group',
            'aria-label': t('yuan.timbre'),
            style: {
              '--fm-yuan-tone-index': Math.max(0, Object.keys(YUAN_TIMBRES).indexOf(fxTimbre)),
              '--fm-yuan-tone-count': Math.max(1, Object.keys(YUAN_TIMBRES).length),
            },
          },
            h('span', { className: 'fm-yuan-tone-ind', 'aria-hidden': 'true' }),
            ...Object.keys(YUAN_TIMBRES).map(name => h('button', {
              key: name, type: 'button', className: 'fm-yuan-tone', 'aria-pressed': name === fxTimbre,
              onClick: () => update({ fxTimbre: name }),
            }, t('yuan.' + name)))),
          h('div', { className: 'fm-yuan-level' },
            h('label', null, t('yuan.volume'),
              h('input', { type: 'range', min: 0, max: 100, step: 1, value: fxVolume, 'aria-label': t('yuan.volume'),
                'aria-valuetext': fxVolume + '%', onChange: event => update({ fxVolume: Number(event.target.value) }) })),
            h('output', null, fxVolume + '%'),
            h('button', { className: 'fm-btn ghost', type: 'button', onClick: () => preview(), disabled: !fxVolume }, t('yuan.preview'))),
          h('span', { className: 'fm-sub', role: 'status' }, test === 'blocked' ? t('yuan.blocked') : !fxVolume ? t('yuan.muted') : '')))
    }
