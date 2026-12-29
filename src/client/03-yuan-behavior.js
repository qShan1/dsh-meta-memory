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
        zh: ['嗯？我刚眯了一小会儿。', '醒了醒了，耳朵先醒的。', '唔…刚梦到一半。', '别晃啦，我醒了。'],
        en: ['Hm? Just a tiny nap.', 'My ears woke up first.', 'Mmf… I was dreaming.', 'Okay, eyes open.'] },
      { id: 'dizzy', event: 'poke', weight: 70, when: c => c.count >= 3, reaction: 'jitter', sound: 'wobble',
        zh: ['等一下，星星还没停。', '说好三下就休战！', '我得先找找北。', '眼前的圈圈在转…', '再戳就要冒烟啦。'],
        en: ['Wait, the stars are still spinning.', 'Truce after three!', 'Which way is up?', 'The circles are spinning…', 'One more tap and I puff smoke!'] },
      { id: 'double', event: 'poke', weight: 60, when: c => c.count === 2, reaction: 'pop', sound: 'answer',
        zh: ['一人一下，轮到我了。', '暗号对上啦。', '左一下，右一下。', '两下刚好，不多不少。'],
        en: ['My turn to tap back.', 'That’s our little knock!', 'Left tap, right tap.', 'Two taps, just right.'] },
      { id: 'again', event: 'poke', weight: 50, when: c => c.recent && c.count === 1, reaction: 'nod', sound: 'answer',
        zh: ['这回我有准备。', '刚才那个节拍，再来？', '你又来啦，我等着呢。', '这次我要先弹一下。'],
        en: ['Ready this time.', 'That rhythm again?', 'Back already? I waited.', 'This time I bounce first.'] },
      { id: 'bashful', event: 'poke', weight: 30, when: c => c.mood === 'shy' || c.mood === 'gentle', reaction: 'blink', sound: 'tap',
        zh: ['轻一点，有点痒。', '嗯，我在这儿。', '小声一点，我听着。', '这样轻轻地，就很好。'],
        en: ['Softly, that tickles.', 'Mm, right here.', 'Quietly, I am listening.', 'Just like that is lovely.'] },
      { id: 'dry', event: 'poke', weight: 30, when: c => ['cool', 'sassy', 'tsundere'].includes(c.mood), reaction: 'nod', sound: 'tap',
        zh: ['有事？没事也行。', '今天的戳戳名额还够。', '就这？我还没眨眼。', '行吧，再陪你一会儿。'],
        en: ['Yes? Just saying hi works.', 'Still a few taps left.', 'That is all? I did not even blink.', 'Fine, a little longer.'] },
      { id: 'tap', event: 'poke', reaction: 'boing', sound: 'tap',
        zh: ['嗯？叫我呀。', '轻点，圆脸会弹的。', '我也戳戳你。', '来了来了，别戳啦。', '这里很有弹性吧？', '一戳就冒泡。'],
        en: ['Hm? You rang?', 'Round things bounce!', 'One little tap back.', 'Coming, stop poking!', 'Bouncy, right?', 'One poke, one bubble.'] },
      { id: 'busy', event: 'poke', weight: 100, when: c => c.busy, reaction: 'blink', sound: 'tap',
        zh: ['先让我专心一下。', '稍等，手头还差一点。', '我在忙呢，马上回来。'],
        en: ['One moment, please.', 'Hold on, nearly there.', 'Busy for a second, back soon.'] },
      { id: 'night', event: 'idle', when: c => c.hour < 5 || c.hour >= 23, reaction: 'blink',
        zh: ['嘘，我小点声。', '夜深了，慢一点也好。', '这么晚还没睡呀。', '夜里安静，我陪你小声点。', '星星都值班了。', '要不要先去喝口温水？'],
        en: ['Shh, I’ll keep it down.', 'A quiet little night.', 'Still awake?', 'Night is quiet; I will whisper.', 'Even the stars are on duty.', 'Maybe a little warm water first?'] },
      { id: 'morning', event: 'idle', when: c => c.hour >= 5 && c.hour < 10, reaction: 'nod',
        zh: ['早呀，伸个懒腰。', '早安。今天从哪儿开始？', '早呀，今天也慢慢来。', '先伸个懒腰再开始吧。', '新的一天，阳光报到。', '吃早饭了吗？'],
        en: ['Morning! Tiny stretch.', 'Good morning. Where to start?', 'Morning, take it easy today.', 'Stretch first, then begin.', 'A new day, and some sunshine.', 'Had breakfast yet?'] },
      { id: 'lunch', event: 'idle', when: c => c.hour >= 11 && c.hour < 14, reaction: 'nod',
        zh: ['午饭时间到啦。', '记得吃点东西。', '别光顾着忙，先吃饭。', '今天想吃点什么？', '歇一会儿，填饱肚子再继续。'],
        en: ['Lunchtime already.', 'Have you eaten yet?', 'Time for a proper break.', 'What sounds tasty today?', 'A quick bite, then back to it.'] },
      { id: 'afternoon', event: 'idle', when: c => c.hour >= 14 && c.hour < 17, reaction: 'blink',
        zh: ['我想喝一小口阳光。', '休息一下眼睛？', '下午的风有点软。', '来杯下午茶？', '坐久了就站起来动动。'],
        en: ['A sip of sunshine, please.', 'Time to rest your eyes?', 'The afternoon breeze is soft.', 'A cup of tea, perhaps?', 'Stand up and stretch a little.'] },
      { id: 'evening', event: 'idle', when: c => c.hour >= 17 && c.hour < 23, reaction: 'blink',
        zh: ['傍晚啦，把节奏放慢一点。', '忙完这一段就收工吧。', '窗外的灯亮起来了。', '今天也辛苦你啦。', '晚风刚好，适合喘口气。'],
        en: ['Evening now; slow the pace a little.', 'Wrap up this part and rest.', 'The lights outside are coming on.', 'You worked hard today.', 'A nice breeze for a small pause.'] },
      { id: 'weekend', event: 'idle', weight: 5, when: c => c.weekend && c.hour >= 8 && c.hour < 23, reaction: 'blink',
        zh: ['周末好呀，今天想怎么过？', '周末就适合慢慢来。', '今天的风都懒洋洋的。', '要不要给自己放个小假？', '周末的下午，发会儿呆也不错。'],
        en: ['Happy weekend! What is the plan?', 'Weekends are for going slow.', 'Even the breeze feels lazy today.', 'Give yourself a tiny holiday?', 'A weekend afternoon is made for daydreams.'] },
      { id: 'longBreak', event: 'idle', weight: 12, when: c => c.idleGap >= 20 * 60 * 1000, reaction: 'pop',
        zh: ['你回来啦，我等好一会儿了。', '好久不见，先歇口气吧。', '回来就好，我还在老地方。', '刚才好安静，现在又热闹啦。'],
        en: ['You are back! I waited a while.', 'Long time no see; catch your breath.', 'Good to have you back.', 'It was quiet; now it is lively again.'] },
    ])

    // Only the latest UI outcome is remembered, in memory and for one interaction.
    function yuanObserve(local, state, now = Date.now()) {
      if (['success', 'failed', 'error'].includes(state)) {
        local.outcome = { ok: state === 'success', time: now }
      } else if (['busy', 'writing', 'loading', 'thinking'].includes(state)) delete local.outcome
    }
    registerYuanPack('after-action', [
      { id: 'cheer', event: 'poke', weight: 56, when: c => c.count === 1 && c.after === 'ok', reaction: 'boing', sound: 'answer',
        zh: ['击个掌！', '我也跟着开心了一下。', '这次很顺呀！', '漂亮，给你鼓个掌。', '嗯哼，我就知道你可以。'],
        en: ['High five!', 'A happy little bounce.', 'That went smoothly!', 'Nice one, a round of applause.', 'See? I knew you could.'] },
      { id: 'comfort', event: 'poke', weight: 56, when: c => c.count === 1 && c.after === 'oops', reaction: 'nod', sound: 'tap',
        zh: ['慢慢来，我陪你。', '先缓一口气。', '没关系，再来一次就好。', '别急，我在这儿陪你想。', '小插曲而已，不算什么。'],
        en: ['One breath at a time.', 'I’m here. No rush.', 'It is okay; one more try.', 'Take your time, I will stay.', 'Just a tiny detour, that is all.'] },
    ])

    function yuanCue(local, event, context = {}, now = Date.now(), random = Math.random) {
      const day = new Date(now).getDay()
      const c = {
        ...context,
        hour: context.hour ?? new Date(now).getHours(),
        weekend: context.weekend ?? (day === 0 || day === 6),
        idleGap: Number.isFinite(local.lastIdle) ? Math.max(0, now - local.lastIdle) : 0,
        recent: now - (local.lastTap ?? -Infinity) < 18000,
      }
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
      const recentLines = Array.isArray(local.lastLines) ? local.lastLines : []
      const alt = lines.filter(line => !recentLines.includes(line))
      const fallback = alt.length ? alt : lines.filter(line => line !== local.lastLine)
      const pool = fallback.length ? fallback : lines
      const line = c.mood === 'silent' ? '' : pool[Math.floor(random() * pool.length)] || ''
      local.lastLine = line
      if (line !== '') {
        const keep = Math.max(1, Math.min(4, lines.length - 1))
        local.lastLines = [...recentLines, line].slice(-keep)
      }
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
