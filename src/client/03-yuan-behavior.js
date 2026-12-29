    // Local event packs. Keep these pure: no transcript, model, storage or DOM.
    // A pack may override a cue at a higher priority; ids are stable for testing.
    const yuanPacks = new Map()
    function registerYuanPack(id, rules) {
      if (!id || yuanPacks.has(id) || !Array.isArray(rules)) throw Error('Invalid Xiaoyuan pack')
      const ids = new Set()
      const copy = rules.map(rule => {
        if (!rule?.id || ids.has(rule.id) || !rule.event || !Number.isFinite(rule.weight ?? 0)
          || ![rule.zh, rule.en].every(lines => Array.isArray(lines) && lines.every(line => typeof line === 'string' && Array.from(line).length <= 60))) {
          throw Error('Invalid Xiaoyuan cue')
        }
        ids.add(rule.id)
        return Object.freeze({ weight: 0, ...rule, zh: Object.freeze([...rule.zh]), en: Object.freeze([...rule.en]) })
      })
      yuanPacks.set(id, copy)
      return () => yuanPacks.get(id) === copy && yuanPacks.delete(id)
    }

    registerYuanPack('everyday', [
      { id: 'wake', event: 'poke', weight: 80, when: c => c.woke && c.count === 1, reaction: 'pop', sound: 'wake',
        zh: ['嗯？我刚眯了一小会儿。', '醒了醒了，耳朵先醒的。'], en: ['Hm? Just a tiny nap.', 'My ears woke up first.'] },
      { id: 'dizzy', event: 'poke', weight: 70, when: c => c.count >= 3, reaction: 'jitter', sound: 'wobble',
        zh: ['等一下，星星还没停。', '说好三下就休战！', '我得先找找北。'], en: ['Wait, the stars are still spinning.', 'Truce after three!', 'Which way is up?'] },
      { id: 'double', event: 'poke', weight: 60, when: c => c.count === 2, reaction: 'pop', sound: 'answer',
        zh: ['一人一下，轮到我了。', '暗号对上啦。', '左一下，右一下。'], en: ['My turn to tap back.', 'That’s our little knock!', 'Left tap, right tap.'] },
      { id: 'again', event: 'poke', weight: 50, when: c => c.recent && c.count === 1, reaction: 'nod', sound: 'answer',
        zh: ['这回我有准备。', '刚才那个节拍，再来？'], en: ['Ready this time.', 'That rhythm again?'] },
      { id: 'bashful', event: 'poke', weight: 30, when: c => c.mood === 'shy' || c.mood === 'gentle', reaction: 'blink', sound: 'tap',
        zh: ['轻一点，有点痒。', '嗯，我在这儿。'], en: ['Softly, that tickles.', 'Mm, right here.'] },
      { id: 'dry', event: 'poke', weight: 30, when: c => ['cool', 'sassy', 'tsundere'].includes(c.mood), reaction: 'nod', sound: 'tap',
        zh: ['有事？没事也行。', '今天的戳戳名额还够。'], en: ['Yes? Just saying hi works.', 'Still a few taps left.'] },
      { id: 'tap', event: 'poke', reaction: 'boing', sound: 'tap',
        zh: ['嗯？叫我呀。', '轻点，圆脸会弹的。', '我也戳戳你。'], en: ['Hm? You rang?', 'Round things bounce!', 'One little tap back.'] },
      { id: 'busy', event: 'poke', weight: 100, when: c => c.busy, reaction: 'blink', sound: 'tap',
        zh: ['先让我专心一下。'], en: ['One moment, please.'] },
      { id: 'night', event: 'idle', when: c => c.hour < 5 || c.hour >= 23, reaction: 'blink',
        zh: ['嘘，我小点声。', '夜深了，慢一点也好。'], en: ['Shh, I’ll keep it down.', 'A quiet little night.'] },
      { id: 'morning', event: 'idle', when: c => c.hour >= 5 && c.hour < 10, reaction: 'nod',
        zh: ['早呀，伸个懒腰。', '早安。今天从哪儿开始？'], en: ['Morning! Tiny stretch.', 'Good morning. Where to start?'] },
      { id: 'afternoon', event: 'idle', when: c => c.hour >= 14 && c.hour < 17, reaction: 'blink',
        zh: ['我想喝一小口阳光。', '休息一下眼睛？'], en: ['A sip of sunshine, please.', 'Time to rest your eyes?'] },
    ])

    // Only the latest UI outcome is remembered, in memory and for one interaction.
    function yuanObserve(local, state, now = Date.now()) {
      if (['success', 'failed', 'error'].includes(state)) {
        local.outcome = { ok: state === 'success', time: now }
      } else if (['busy', 'writing', 'loading', 'thinking'].includes(state)) delete local.outcome
    }
    registerYuanPack('after-action', [
      { id: 'cheer', event: 'poke', weight: 56, when: c => c.count === 1 && c.after === 'ok', reaction: 'boing', sound: 'answer',
        zh: ['击个掌！', '我也跟着开心了一下。'], en: ['High five!', 'A happy little bounce.'] },
      { id: 'comfort', event: 'poke', weight: 56, when: c => c.count === 1 && c.after === 'oops', reaction: 'nod', sound: 'tap',
        zh: ['慢慢来，我陪你。', '先缓一口气。'], en: ['One breath at a time.', 'I’m here. No rush.'] },
    ])

    function yuanCue(local, event, context = {}, now = Date.now(), random = Math.random) {
      const c = { ...context, hour: context.hour ?? new Date(now).getHours(), recent: now - (local.lastTap ?? -Infinity) < 18000 }
      if (event === 'poke') {
        local.lastTap = now
        if (!c.busy && local.outcome) {
          const elapsed = now - local.outcome.time
          if (elapsed >= 0 && elapsed < 45000) c.after = local.outcome.ok ? 'ok' : 'oops'
          delete local.outcome
        }
      }
      if (event === 'idle' && (c.busy || c.typing || c.sleeping || c.mood === 'silent'
        || c.recent || now - (local.lastIdle ?? -Infinity) < 120000 * (c.tempoScale ?? 1))) return null
      let best
      for (const rules of yuanPacks.values()) {
        for (const rule of rules) {
          if (rule.event !== event || best && best.weight >= rule.weight) continue
          try { if (!rule.when || rule.when(c)) best = rule } catch { /* Skip a failed optional rule. */ }
        }
      }
      if (!best && event === 'idle') best = { id: 'rest', zh: [], en: [] }
      if (!best) return null
      if (event === 'idle') local.lastIdle = now
      const lines = best[c.lang === 'en' ? 'en' : 'zh']
      const alt = lines.filter(line => line !== local.lastLine)
      const pool = alt.length ? alt : lines
      const line = c.mood === 'silent' ? '' : pool[Math.floor(random() * pool.length)] || ''
      local.lastLine = line
      return { id: best.id, reaction: best.reaction, sound: best.sound, line }
    }

    function yuanReducedMotion() {
      try { return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true }
      catch { return false }
    }

    // One shared budget per open DSH window. Background state changes are local.
    let yuanBubbleCalls = []
    function yuanAllowBubbleCall(now = Date.now()) {
      yuanBubbleCalls = yuanBubbleCalls.filter(at => now - at < 3600000)
      if (yuanBubbleCalls.length >= 12 || now - (yuanBubbleCalls.at(-1) ?? -Infinity) < 60000) return false
      yuanBubbleCalls.push(now)
      return true
    }
