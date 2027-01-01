    // Original, synthesized earcons. Values are start, end (Hz), delay and length (s).
    const YUAN_NOTES = Object.freeze({
      tap: [[455, 686, 0, .097]],
      answer: [[608, 687, 0, .082], [811, 912, .074, .105]],
      wobble: [[742, 412, 0, .12], [456, 591, .104, .078], [477, 312, .164, .125]],
      wake: [[321, 452, 0, .14], [452, 675, .126, .162]],
      success: [[554, 554, 0, .108], [831, 831, .075, .155]],
      failed: [[440, 370, 0, .128], [330, 312, .106, .138]],
    })
    const YUAN_TIMBRES = Object.freeze({
      glass: { wave: 'sine', overtone: 2.01, mix: .12, decay: 1, pitch: 1 },
      wood: { wave: 'sine', overtone: 2.76, mix: .19, decay: .83, pitch: .78 },
      pixel: { wave: 'triangle', overtone: 1.5, mix: .1, decay: .8, pitch: 1.09 },
    })
    function yuanSoundPrefs(value) {
      return {
        fxEnabled: value?.fxEnabled !== false,
        fxVolume: Number.isFinite(value?.fxVolume) ? Math.round(Math.min(100, Math.max(0, value.fxVolume))) : 30,
        fxTimbre: Object.hasOwn(YUAN_TIMBRES, value?.fxTimbre) ? value.fxTimbre : 'glass',
      }
    }
    let yuanAudio = null
    let yuanCloseTimer = null
    let yuanLastSound = -Infinity
    let yuanLastStatus = -Infinity
    const yuanVoices = new Set()

    function closeYuanAudio() {
      clearTimeout(yuanCloseTimer)
      yuanCloseTimer = null
      const ctx = yuanAudio
      yuanAudio = null
      for (const voice of yuanVoices) {
        try { voice.stop() } catch { /* already finished */ }
      }
      yuanVoices.clear()
      try { ctx?.close?.()?.catch?.(() => {}) } catch { /* unsupported browser */ }
    }

    function playYuanSound(event, raw, gesture = false, now = Date.now()) {
      try {
        const prefs = yuanSoundPrefs(raw)
        if (!prefs.fxEnabled || !prefs.fxVolume || !Object.hasOwn(YUAN_NOTES, event)
          || typeof window === 'undefined' || typeof document !== 'undefined' && document.hidden) return false
        const make = window.AudioContext || window.webkitAudioContext
        if (!make || now - yuanLastSound < 72 || yuanVoices.size > 10) return false
        if (!gesture && (now - yuanLastStatus < 2200 || !yuanAudio || yuanAudio.state !== 'running')) return false
        if (!yuanAudio || yuanAudio.state === 'closed') {
          if (!gesture) return false
          yuanAudio = new make()
        }
        const ctx = yuanAudio
        if (ctx.state === 'suspended' && gesture) ctx.resume?.()?.catch?.(() => {})
        const color = YUAN_TIMBRES[prefs.fxTimbre]
        const gain = .085 * Math.pow(prefs.fxVolume / 100, 1.28) * (gesture ? 1 : .63)
        const start = ctx.currentTime + .008
        const note = (from, to, delay, length, ratio, strength) => {
          const osc = ctx.createOscillator()
          const volume = ctx.createGain()
          const at = start + delay
          const end = at + length * color.decay
          osc.type = ratio === 1 ? color.wave : 'sine'
          osc.frequency.setValueAtTime(from * color.pitch * ratio, at)
          osc.frequency.exponentialRampToValueAtTime(to * color.pitch * ratio, at + (end - at) * .68)
          volume.gain.setValueAtTime(.00001, at)
          volume.gain.linearRampToValueAtTime(gain * strength, at + .007)
          volume.gain.exponentialRampToValueAtTime(.00001, end)
          osc.connect(volume)
          volume.connect(ctx.destination)
          osc.onended = () => {
            yuanVoices.delete(osc)
            try { osc.disconnect(); volume.disconnect() } catch { /* interrupted */ }
          }
          yuanVoices.add(osc)
          osc.start(at)
          osc.stop(end + .01)
        }
        for (const [from, to, delay, length] of YUAN_NOTES[event]) {
          note(from, to, delay, length, 1, 1)
          note(from, to, delay, length * .68, color.overtone, color.mix)
        }
        yuanLastSound = now
        if (!gesture) yuanLastStatus = now
        clearTimeout(yuanCloseTimer)
        yuanCloseTimer = setTimeout(closeYuanAudio, 90000)
        yuanCloseTimer?.unref?.()
        return true
      } catch { closeYuanAudio(); return false }
    }
