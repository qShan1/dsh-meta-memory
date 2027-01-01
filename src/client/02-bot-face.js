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
    const BOT_FACE_BUSY_THOUGHTS = {
      writing: ['focus', 'thinking', 'sly', 'smug', 'curious'],
      saving: ['focus', 'happy', 'relieved', 'smug'],
      loading: ['thinking', 'sleepy', 'curious'],
      refreshing: ['thinking', 'curious', 'suspicious'],
      searching: ['thinking', 'curious', 'suspicious', 'confused'],
    }
    const BOT_FACE_IDLE_THOUGHTS = ['curious', 'relieved', 'smug', 'content', 'happy', 'sly', 'bored', 'shy', 'pleading', 'excited', 'love', 'suspicious', 'unimpressed', 'sleepy']
    const BOT_FACE_MOOD_THOUGHTS = {
      warm: ['love', 'happy', 'relieved', 'shy', 'pleading', 'joy'],
      gentle: ['content', 'relieved', 'shy', 'happy', 'pleading'],
      lively: ['excited', 'happy', 'joy', 'curious', 'smug', 'sly', 'surprised'],
      cool: ['unimpressed', 'suspicious', 'smug', 'bored', 'content', 'sly'],
      tsundere: ['annoyed', 'shy', 'smug', 'unimpressed', 'suspicious', 'happy'],
      shy: ['shy', 'pleading', 'guilty', 'love', 'worried', 'relieved'],
      sassy: ['unimpressed', 'sly', 'smug', 'annoyed', 'exasperated', 'bored'],
      chuuni: ['sly', 'smug', 'excited', 'suspicious', 'joy', 'angry'],
      zen: ['relieved', 'content', 'sleepy', 'bored', 'happy'],
      silent: ['idle', 'content', 'unimpressed', 'bored', 'sleepy'],
    }
    const BOT_FACE_MICRO_REACTIONS = ['blink', 'nod']
    const BOT_FACE_MICRO_REACTIONS_BY_ACT = {
      calm: ['blink', 'nod'],
      standard: ['blink', 'nod', 'pop'],
      playful: ['blink', 'nod', 'pop', 'boing', 'spin'],
    }

    // === 聊天气泡：跟随小脸的独立气泡；状态短句 + 性格预设语料 + 可选 DSH 模型短句 ===
    const BOT_FACE_BUBBLE_VARIANTS = new Set(['hero', 'preview', 'header', 'header-bar'])
    const BOT_FACE_BUBBLE_MOODS = ['warm', 'gentle', 'lively', 'cool', 'tsundere', 'shy', 'sassy', 'chuuni', 'zen', 'silent']
    const BOT_FACE_BUBBLE_TEMPO = {
      warm: [11000, 19000],
      gentle: [16000, 28000],
      lively: [13000, 23000],
      cool: [26000, 42000],
      tsundere: [15000, 27000],
      shy: [20000, 34000],
      sassy: [17000, 30000],
      chuuni: [14000, 25000],
      zen: [24000, 40000],
      silent: [0, 0],
    }
    const BOT_FACE_BUBBLE_STYLES = ['classic', 'minimal', 'glass', 'terminal', 'pixel']
    const BOT_FACE_BUBBLE_POSITIONS = ['auto', 'left', 'right', 'top', 'bottom']
    const BOT_FACE_BUBBLE_SIZES = ['compact', 'normal', 'roomy']
    const BOT_FACE_BUBBLE_TEMPOS = ['chatty', 'normal', 'quiet']
    const BOT_FACE_BUBBLE_TEMPO_SCALE = { chatty: 0.62, normal: 1, quiet: 1.7 }
    const BOT_FACE_ACTS = ['calm', 'standard', 'playful']
    const BOT_FACE_ACT_SCALE = { calm: 1.55, standard: 1, playful: 0.7 }
    const BOT_FACE_BUBBLE_COPY = {
      zh: {
        state: {
          writing: ['正在写入…', '让我理一理…', '正在处理这条记忆…', '在组织语言啦。', '马上落笔。', '我认真记一下。', '别催，正在整理重点。'],
          saving: ['正在保存…', '等一下结果。', '还在保存中。', '快好了，稳住。', '我正在收尾。', '再等我半秒。'],
          success: ['保存成功。', '更新好了。', '写入完成。', '稳稳记下了。', '搞定，收工！', '这一条放好了。'],
          failed: ['呜…没记成。', '哎呀，写失败了。', '没存上，再来一次？', '手滑了…', '这次没成功，抱歉。', '哎，差一点点。', '没写进去，我检查一下。'],
          error: ['哎呀，出错了…', '脑子卡了一下。', '等等，哪里不对…', '出了点小状况。', '唔，我有点转不过来了。', '这里好像卡住了。', '等一下，我重新想想。'],
          loading: ['开机中…', '等我一下下～', '正在加载记忆…', '马上就来。', '正在把记忆搬出来。', '稍等，我在翻档案。', '快看到了。'],
          refreshing: ['我看看最新状态…', '马上就好～', '刷新一下记忆…', '稍等，正在同步。', '让我对一下最新版本。', '正在读取最新内容。', '很快就回来。'],
          searching: ['我翻翻记忆…', '找找看～', '让我检索一下…', '记忆里翻一翻。', '正在找相关的那一条。', '我去记忆里找找线索。', '有了，正在筛。'],
          noResults: ['诶？没找到呢。', '翻了一遍，没有。', '记忆里好像没有这个…', '这次真没找到。', '好像不在这里。', '换个关键词试试？', '我翻了个遍，空的。'],
          reading: ['让我看看…', '在读你的记忆～', '认真阅读中…', '这一条我看看。', '稍等，我读一下。', '正在看细节。', '让我把这段读完。'],
          attention: ['这里好像要整理啦！', '有个小提醒哦～', '该收拾一下记忆了。', '这边需要整理一下。', '有个地方可以再整理整理。', '这些条目可以理一理了。', '提醒一下，该维护啦。'],
          missing: ['这里还没有记忆，要建一个吗？', '还没有记忆呢。', '新的项目？先建个记忆吧。', '这个项目还没有开始记录。', '要在这里落下第一笔吗？', '先建一份项目记忆吧。'],
          empty: ['空空的，等第一条记忆～', '还没有内容哦。', '空白页，等你来写第一笔。', '这里还很干净。', '等一条值得留下的内容。', '现在是全新的开始。'],
          disabled: ['我先睡一会儿…', '关掉啦，我打个盹。', '休息一下，有事叫我。', '我先退到后台啦。', '安静地待机中。', '等需要时再叫醒我。'],
          open: ['我在！', '来啦来啦～', '叫我干嘛？', '随时待命！', '在这里呢。', '随时可以开始。', '你一说我就来了。'],
        },
        mood: {
          warm: ['在呀，留了个位置给你。', '你一来我就精神了。', '嗨，等到你啦。', '今天是什么颜色的心情？', '给你一个圆圆的抱抱。', '我在旁边陪你。', '这里藏着一颗小太阳。', '好久没伸懒腰了。', '想歇一会儿吗？', '笑一个，我先来。', '等等，我靠近一点。', '见到你就很开心。', '你一戳，我就冒泡啦。', '今天也把你放在第一位。', '我把最软的角落留给你。', '忙累了就来看看我。', '你来了，这里就暖起来了。', '要不要一起发会儿呆？', '我一直都在这儿呀。', '偷偷把好运分你一点。'],
          gentle: ['慢慢来，我在。', '给眼睛放个小假吧。', '要不要喝口水？', '把肩膀放松一下。', '一点点来就好。', '我在这里安安静静的。', '歇会儿也挺好。', '今天过得还好吗？', '深呼吸一小下。', '给你一阵小小的风。', '我把声音放轻些。', '这会儿适合发会儿呆。', '慢一点也没关系。', '先把手边的事放一放。', '窗外的光刚刚好。', '喝口水，再继续吧。', '我在旁边，不吵你。', '今天也辛苦啦。', '给脑袋留一点空白。', '轻轻呼一口气。'],
          lively: ['猜猜我在想什么？', '嘿，我露头啦！', '小元，弹一下！', '今天也圆滚滚的。', '三、二、一，眨眼！', '我会用眼睛画圈。', '给自己点个赞吧。', '我能在这里蹦一下吗？', '你也来眨眨眼？', '刚才那朵云像我。', '小元今天很有弹性。', '转一圈，再站好！', '我刚学会转圈圈！', '眼睛眨三下，许个愿。', '今天也要弹弹跳跳。', '你猜我下一步去哪？', '圆脸已经准备好啦。', '来，和我击个掌！', '我刚刚偷偷冒了个泡。', '要不要陪我玩一小会儿？'],
          cool: ['嗯，在。', '陪你一会儿。', '节奏不错。', '安静挺好。', '我在这边。', '不赶时间。', '咖啡还是茶？', '有事就戳。', '想点什么好呢。', '偶尔发个呆。', '今天也很酷。', '看见这个眼神了吗？', '就这样，挺好。', '我在这边看着。', '不急，按你的节奏来。', '安静一会儿也不错。', '有话就说，我听着。', '今天保持这个状态。', '事情一件件来。', '我在，很稳。'],
          tsundere: ['才没在等你。', '我只是刚好路过。', '想戳就戳吧。', '哼，被发现了。', '我可没偷笑。', '别误会，只是想伸懒腰。', '这边风景还行。', '我坐这儿，你随意。', '才没有脸红。', '就陪你一小会儿。', '这个角落归我啦。', '你看我干嘛呀。', '别一直盯着我看啦。', '我才没有很闲。', '只是顺便陪着你而已。', '你戳一下也还行吧。', '哼，勉强算你运气好。', '我可没有在期待什么。', '算了，就待在这儿吧。', '才没有想被你发现呢。'],
          shy: ['嗯…你好。', '我可以坐这里吗？', '呀，你看过来了。', '嗨，小声一点。', '这儿很暖和。', '我…我在呢。', '有一点点困。', '就让我躲在角落里吧。', '被你发现啦。', '有点不好意思。', '你好呀，小声说。', '悄悄挥个手。', '我声音小一点。', '这里……可以吗？', '被看到会不好意思的。', '我悄悄躲在这儿。', '你、你别笑我。', '其实我有一点点开心。', '可以再靠近一点点吗？', '嗯……就这样待着吧。'],
          sassy: ['别看我，我也想摸鱼。', '这张圆脸可没棱角。', '今天也在和椅子较劲？', '眨眨眼，不收工时。', '我有意见，先打个哈欠。', '又看我？眼光不错。', '让我猜，想喝咖啡？', '我圆得很有道理。', '我说个冷笑话？', '戳我会反弹哦。', '先歇两秒，天塌不了。', '我很忙，忙着可爱。', '摸鱼也是正经事。', '我先替你歇两秒。', '圆脸没有死角。', '别急，先喘口气。', '今天也拒绝内耗。', '我这么可爱，你有什么意见？', '来，给我一个不打折的夸奖。', '工作先放放，陪我唠两句。'],
          chuuni: ['封印解除，小元登场！', '风在召唤我的呆毛。', '吾之右眼…有点困。', '圆月之力，借我一用！', '小元号，准备起飞。', '是命运让我们相遇！', '疾风，绕着我转吧。', '见识一下圆的奥义！', '我在等一颗流星。', '下一个冒险在哪里？', '吾乃角落的守护者。', '星光，落到我掌心吧！', '命运的齿轮开始转动了！', '我的呆毛感受到了魔力。', '以圆之名，赐你今日好运！', '暗夜也挡不住我的光。', '吾的封印…似乎松了一点。', '世界啊，听我清脆的响声！', '星光指引我们在此相遇。', '小元形态，完全解放！'],
          zen: ['慢慢来。', '发会儿呆吧。', '先喝茶。', '坐在这里听风。', '一呼，一吸。', '今天的云会去哪里？', '不着急。', '又是平常的一天。', '窗边有风吗？', '留一点空白。', '心里种棵小树。', '放松一下肩膀。', '茶还温着。', '风来了又走。', '坐着就很好。', '今天不用急。', '手边的事，慢慢理。', '心里留一块空地。', '看看云，再看看远方。', '一切都会刚刚好。'],
          silent: ['嗯。', '在。', '嗯呐。', '这儿。'],
        },
        poke: ['戳我干嘛呀～', '嘿嘿，被发现了！', '再戳要头晕啦！', '晕了晕了…', '我在呢！', '别戳啦，痒！', '再戳就收费了哦。', '哼，不理你了…才怪。', '你手好闲哦。', '好啦好啦，我醒着！', '又见面啦！', '头发都要被你戳乱了。', '轻一点，我在打盹呢。', '再来一下试试看？', '圆滚滚也不是随便戳的！', '好啦，我看到你啦。', '戳戳可以，别戳脸。', '我刚刚是在想你哦。'],
      },
      en: {
        state: {
          writing: ['Writing it down…', 'Let me sort this out…', 'Almost there!', 'Finding the right words…', 'No rush, I am on it~', 'Putting it together…', 'One careful line at a time.', 'Give me a tiny second…'],
          saving: ['Saving…', 'One moment, please.', 'Still saving…', 'Almost done, hold on.', 'Wrapping it up.', 'Just a heartbeat more.'],
          success: ['Saved.', 'Update complete.', 'Write finished.', 'All tucked away.', 'Nice and tidy!', 'That one is in place.'],
          failed: ['Oh no, save failed.', 'That did not stick…', 'Did not save, try again?', 'My hand slipped…', 'Not this time, sorry.', 'So close…', 'It slipped away, let me check.'],
          error: ['Oops, something broke…', 'My brain hiccuped.', 'Wait, that seems off…', 'A tiny problem came up.', 'Hmm, I am all tangled.', 'Hold on, let me think again.', 'Something jammed for a second.'],
          loading: ['Booting up…', 'One moment~', 'Loading memories…', 'Coming right up.', 'Fetching the pages…', 'Let me open the archive.', 'Almost there, I can see it.'],
          refreshing: ['Checking the latest…', 'Almost done~', 'Refreshing memory…', 'Syncing, hold on.', 'Let me compare the latest.', 'Reading the newest version.', 'Back in a blink.'],
          searching: ['Looking through memories…', 'Let me find it~', 'Searching now…', 'Flipping through memories.', 'Hunting for the right note.', 'Checking the shelves…', 'Got a lead, filtering now.'],
          noResults: ['Hmm, nothing found.', 'I looked everywhere.', 'I do not recall that…', 'Really nothing this time.', 'Not hiding in here.', 'Try another keyword?', 'I checked twice; it is empty.'],
          reading: ['Let me read this…', 'Reading your memory~', 'Reading carefully…', 'Let me check this one.', 'Looking at the details.', 'Reading the whole note.', 'Just finishing this part…'],
          attention: ['This needs some tidying!', 'A little reminder~', 'Time to tidy memories.', 'This part needs sorting.', 'A few notes could be tidier.', 'Worth a little cleanup.', 'Tiny maintenance nudge!'],
          missing: ['No memories here yet.', 'Want to start one?', 'New project? Let us make a memory.', 'Nothing has been written here yet.', 'Shall we start with one note?', 'Let us set up this project memory.'],
          empty: ['So empty, waiting for the first one~', 'Nothing here yet.', 'Blank page, ready for your first note.', 'Still fresh and clean.', 'Waiting for something worth keeping.', 'A brand new start.'],
          disabled: ['I will take a nap…', 'Disabled, dozing off.', 'Resting for now, call me anytime.', 'Stepping back for a bit.', 'Quiet standby mode.', 'Wake me when you need me.'],
          open: ['I am here!', 'Coming right up~', 'You called?', 'Standing by!', 'Right here.', 'Ready when you are.', 'You said my name?'],
        },
        mood: {
          warm: ['Saved you a seat.', 'Hey, there you are!', 'Good to see you.', 'What color is your mood?', 'One round hug for you.', 'I’m right here.', 'A little sunshine, perhaps?', 'Tiny stretch time.', 'Want a break?', 'I’ll smile first.', 'Scooting closer.', 'Lovely to see you.', 'One poke, one happy bubble.', 'You are my first thought today.', 'I kept the softest corner for you.', 'Come say hi when you are tired.', 'The room feels warmer with you here.', 'Want to daydream together?', 'I am always right here.', 'Sharing a little luck with you.'],
          gentle: ['Take your time.', 'Rest your eyes a little.', 'A sip of water?', 'Relax your shoulders.', 'One step at a time.', 'Quiet company, right here.', 'A short break sounds nice.', 'How are you today?', 'One deep breath.', 'A little breeze for you.', 'Soft voice today.', 'Room for a daydream?', 'Slow is fine too.', 'Set things down for a moment.', 'The light outside is nice.', 'Water first, then on we go.', 'I am here, no interruptions.', 'You worked hard today.', 'Leave a little room in your head.', 'One gentle exhale.'],
          lively: ['Guess what I’m thinking!', 'Peekaboo!', 'Boing!', 'Round as ever.', 'Three, two, blink!', 'Watch my eyes go round.', 'High five?', 'May I bounce?', 'Blink with me!', 'That cloud looks like me.', 'Extra bouncy today.', 'Spin and land!', 'I just learned to twirl!', 'Three blinks, make a wish.', 'Bounce, bounce, bounce!', 'Bet you cannot guess my next stop.', 'Round face, ready to go!', 'High five, right here!', 'I popped up just to say hi.', 'Play with me for a minute?'],
          cool: ['Here.', 'Hanging out.', 'Nice rhythm.', 'Quiet is good.', 'Right here.', 'No rush.', 'Coffee or tea?', 'Tap for company.', 'Penny for a thought?', 'Daydreaming.', 'Still cool.', 'How’s this look?', 'This pace works.', 'Keeping an eye out.', 'Your pace is fine.', 'Quiet for a bit?', 'Say it, I am listening.', 'Steady as ever.', 'One thing at a time.', 'I am here. Solid.'],
          tsundere: ['Wasn’t waiting for you.', 'Just passing by.', 'Fine, one tap.', 'You caught me.', 'I wasn’t smiling.', 'Just a stretch.', 'Nice view here.', 'This spot is mine.', 'Definitely not blushing.', 'Just a little company.', 'I like this corner.', 'What are you looking at?', 'Stop staring already.', 'I am not that free.', 'Just keeping you company, okay?', 'One poke is acceptable.', 'Hmph, lucky you.', 'It is not like I expected anything.', 'Fine, I will stay here.', 'I was not hoping to be found.'],
          shy: ['Um, hi.', 'Can I sit here?', 'You looked over!', 'Just a whisper.', 'Cozy spot.', 'I’m here.', 'A little sleepy.', 'Hiding in my corner.', 'You found me.', 'A tiny blush.', 'Hi, very quietly.', 'A little wave.', 'Lowering my voice.', 'Is this spot okay?', 'Please do not stare…', 'Hiding right here.', 'D-don’t laugh at me.', 'Actually, I am a tiny bit happy.', 'Can I come a little closer?', 'Um… let us stay like this.'],
          sassy: ['I could use a break too.', 'No sharp edges here.', 'Comfy chair today?', 'Blinking is free.', 'One yawn first.', 'Looking good, right?', 'Coffee on your mind?', 'Round for a reason.', 'Want a bad pun?', 'Careful, I bounce.', 'Two seconds to breathe?', 'Busy being cute.', 'Slacking off is productive too.', 'I will rest for both of us.', 'No blind spots on this round face.', 'Easy now, take a breath.', 'No overthinking today.', 'I am adorable, any objections?', 'Give me a full-price compliment.', 'Park the work, let us chat.'],
          chuuni: ['Behold, Xiaoyuan!', 'The wind calls my name.', 'My right eye needs a nap.', 'By the round moon!', 'Ready for lift-off!', 'Destiny brought us here.', 'Winds, gather round!', 'The mystery of circles!', 'Waiting for a shooting star.', 'Where’s our next adventure?', 'Guardian of the corner!', 'A handful of starlight!', 'The gears of fate begin to turn!', 'My ahoge feels the magic!', 'In the name of roundness, good luck!', 'Even the dark cannot dim me.', 'My seal feels… a little loose.', 'World, hear my crisp little sound!', 'Starlight led us to this meeting.', 'Xiaoyuan form, fully unleashed!'],
          zen: ['Take it easy.', 'A little daydream.', 'Tea first.', 'Listening to the wind.', 'Inhale. Exhale.', 'Where do clouds go?', 'No rush.', 'An ordinary day.', 'Breeze by the window?', 'Leave a little space.', 'Plant a tiny tree.', 'Relax your shoulders.', 'The tea is still warm.', 'The wind came and went.', 'Just sitting is enough.', 'No rush today.', 'Sort things slowly.', 'Keep a little clearing inside.', 'Watch the clouds, then the horizon.', 'Everything will be just fine.'],
          silent: ['Mm.', 'Here.', 'Mm-hm.', 'Right here.'],
        },
        poke: ['Why poke me~', 'Hehe, you found me!', 'One more poke and I get dizzy!', 'Dizzy…', 'I am here!', 'Stop poking, it tickles!', 'Poking fees apply now.', 'Hmph, ignoring you... just kidding.', 'Someone is bored.', 'Okay, okay, I am awake!', 'Hello again!', 'You are messing up my hair.', 'Easy, I was napping.', 'Try that one more time?', 'This round face is not for random poking!', 'Okay, I see you!', 'You can poke, just not the face.', 'I was thinking about you.'],
      },
    }
    // 整体样式语料：终端偏机械、像素偏复古街机、极简只说短语、毛玻璃轻盈通透；经典沿用性格语料。
    const BOT_FACE_BUBBLE_STYLE_COPY = {
      zh: {
        terminal: {
          busy: ['[···] 处理中。', '[WAIT] 稍等。', '[RUN] 正在执行。', '[··] 请保持连接。'],
          success: ['[OK] 写入完成。', '[OK] 更新完成。', '[DONE] 已保存。', '[OK] 状态已同步。'],
          failed: ['[!] 操作未完成。', '[ERR] 请稍后重试。', '[!] 连接中断。', '[ERR] 未能写入。'],
          noResults: ['[EMPTY] 未检索到匹配条目。', '[NULL] 没有找到记录。', '[0 RESULTS] 查询为空。', '[404] 没有匹配项。'],
          attention: ['[i] 有整理建议。', '[NOTE] 需要检查。', '[!] 待整理项目。'],
          empty: ['[EMPTY] 记忆库为空。', '[NULL] 这里没有数据。', '[INIT] 等待首次写入。', '[INIT] 等待初始化。'],
          disabled: ['[OFFLINE] 模块已休眠。', '[STANDBY] 等待重新启用。', '[SLEEP] 模块挂起。', '[SLEEP] 模块待机。'],
          open: ['[MENU] 菜单展开。', '[READY] 等待指令。', '[ONLINE] 小元在线。', '[READY] 准备就绪。'],
          idle: ['[IDLE] 小元待机。', '[·_·] 嗨。', '[PING] 小元在。', '[STANDBY] 小元待机。', '[·ω·] 在。', '[HELLO] 你好。'],
          poke: ['[PING] 收到轻触。', '[INPUT] 戳一下。', '[TAP] 检测到触碰。', '[BEEP] 已回应。', '[PING] 再来一次？'],
        },
        pixel: {
          busy: ['请稍候…', '转圈圈…', '加载中…', '别急，马上好。'],
          success: ['存档成功！', 'CHECKPOINT!', '通关啦！', '+1 完成！'],
          failed: ['这次没成功。', '再来一局？', 'GAME OVER…再试一次。'],
          noResults: ['没有找到道具…', '空箱子…', '地图上什么都没有。', '隐藏房间是空的。'],
          attention: ['发现整理建议。', '新任务提示！', '有宝箱待开启。'],
          empty: ['新游戏开始！', '空白存档，等你开局。', '还没有任何记录。', '等待玩家创建角色。'],
          disabled: ['暂停中…', '已退出游戏。', '待机画面。', '游戏存档已关闭。'],
          open: ['READY!', '玩家已上线！', '开始游戏！', 'PRESS START!'],
          idle: ['小元登场！', '圆脸 +1', '原地起跳！', 'LEVEL UP!', '待机中…', '小元准备好了。'],
          poke: ['按到 A 键了！', 'HIT!', '叮！获得互动！', '连击 +1！', 'SELECT！', '再来一发？'],
        },
        minimal: {
          busy: ['稍等。', '处理中。', '马上。', '等等。'],
          success: ['记下了。', '好了。', '已存。', '完成。', '放好了。'],
          failed: ['没完成。', '没存上。', '再试。'],
          noResults: ['没找到。', '没有。', '查无。', '空的。'],
          attention: ['小提示。', '要整理。', '看看这里。'],
          empty: ['空的。', '还没记录。', '从零开始。', '空白。'],
          disabled: ['睡了。', '已关闭。', '休息。', '待机。'],
          open: ['在。', '来了。', '说吧。', '我在。'],
          idle: ['嗯。', '在。', '好。', '待命。', '继续。', '看着呢。', '这儿。', '不急。'],
          poke: ['嗯？', '在。', '别戳。', '干嘛。', '轻点。', '我知道。'],
        },
        glass: {
          busy: ['风轻轻吹，稍等片刻。', '让薄雾先散一散。', '光正在穿过来。', '稍等，露珠还在路上。'],
          success: ['像露珠一样，稳稳落下了。', '轻轻合上了这一页。', '微光已经收好。', '落笔很稳，像一阵轻风。'],
          failed: ['雾气散了一下，再试一次吧。', '没捧住…再来。', '这一滴滑走了。', '风把这一页吹偏了一点。'],
          noResults: ['雾里没有找到那一页。', '翻遍薄雾，也没看见。', '这里空空的。', '只看见一片很轻的白。'],
          attention: ['有几页需要拂去灰尘。', '这处有点朦胧，整理一下吧。', '该把薄雾理清了。', '有一页在等一缕光。'],
          empty: ['一片澄澈的空白。', '雾还没落下第一笔。', '这里像清晨一样空。', '像刚推开窗的早晨。'],
          disabled: ['雾合上了，我小睡一会儿。', '先把光调暗。', '暂时安静。', '我退进薄雾里啦。'],
          open: ['雾散开了，我在。', '光透进来了。', '我在这里。', '听见你叫我了。'],
          idle: ['云朵像棉花。', '我在这里等一阵风。', '光落在我的眼睛里。', '窗边有一小片蓝。', '让风替我打个招呼。', '我把呼吸放得很轻。'],
          poke: ['有一阵轻轻的风。', '我醒了，雾也散了。', '嗯，感到你了。', '轻一点，像碰了一片云。', '露珠晃了一下。', '嗨，我在这里。'],
        },
      },
      en: {
        terminal: {
          busy: ['[···] Working…', '[WAIT] One moment.', '[RUN] In progress.', '[··] Hold the line.'],
          success: ['[OK] Write complete.', '[OK] Updated.', '[DONE] Stored.', '[OK] State synced.'],
          failed: ['[!] Operation incomplete.', '[ERR] Retry shortly.', '[!] Connection lost.', '[ERR] Write failed.'],
          noResults: ['[EMPTY] No matching entry.', '[NULL] No record found.', '[0 RESULTS] Query empty.', '[404] No match.'],
          attention: ['[i] Review suggestions.', '[NOTE] Check needed.', '[!] Items to tidy.'],
          empty: ['[EMPTY] Memory store is empty.', '[NULL] No data here.', '[INIT] Waiting for first write.', '[INIT] Awaiting setup.'],
          disabled: ['[OFFLINE] Module asleep.', '[STANDBY] Awaiting enable.', '[SLEEP] Process suspended.', '[SLEEP] Module idle.'],
          open: ['[MENU] Open.', '[READY] Awaiting input.', '[ONLINE] Xiaoyuan online.', '[READY] Standing by.'],
          idle: ['[IDLE] Here.', '[·_·] Hi.', '[PING] Xiaoyuan.', '[STANDBY] Idle.', '[·ω·] Here.', '[HELLO] Hi there.'],
          poke: ['[PING] Tap detected.', '[INPUT] Boop.', '[TAP] Touch registered.', '[BEEP] Acknowledged.', '[PING] Again?'],
        },
        pixel: {
          busy: ['PLEASE WAIT…', 'SPINNING…', 'LOADING…', 'ALMOST THERE.'],
          success: ['SAVE COMPLETE!', 'CHECKPOINT!', 'STAGE CLEAR!', '+1 DONE!'],
          failed: ['TRY AGAIN?', 'NICE TRY.', 'GAME OVER… RETRY.', 'MISSED…'],
          noResults: ['NO ITEM FOUND…', 'EMPTY CHEST…', 'NOTHING ON THE MAP.', 'SECRET ROOM IS EMPTY.'],
          attention: ['REVIEW TIP.', 'NEW QUEST!', 'A CHEST AWAITS.'],
          empty: ['NEW GAME START!', 'BLANK SAVE READY.', 'NO RECORDS YET.', 'PRESS START TO CREATE.'],
          disabled: ['PAUSED…', 'GAME EXITED.', 'TITLE SCREEN.', 'SAVE BLOCK CLOSED.'],
          open: ['READY!', 'PLAYER ONLINE!', 'START GAME!', 'PRESS START!'],
          idle: ['READY PLAYER ONE!', 'PIXEL POWER!', 'JUMP!', 'LEVEL UP!', 'STANDBY…', 'XIAOYUAN READY!'],
          poke: ['A BUTTON PRESSED!', 'HIT!', 'DING! INTERACTION +1', 'COMBO +1!', 'SELECT!', 'ONE MORE TRY?'],
        },
        minimal: {
          busy: ['One second.', 'Working.', 'Soon.', 'Wait.'],
          success: ['Noted.', 'Done.', 'Saved.', 'Okay.', 'Set.'],
          failed: ['Incomplete.', 'Not saved.', 'Retry.'],
          noResults: ['None.', 'Not found.', 'Empty.', 'Nope.'],
          attention: ['A hint.', 'Tidy up.', 'Look here.'],
          empty: ['Empty.', 'No notes.', 'From zero.', 'Blank.'],
          disabled: ['Asleep.', 'Off.', 'Resting.', 'Idle.'],
          open: ['Here.', 'Present.', 'Go ahead.', 'Yes.'],
          idle: ['Mm.', 'Here.', 'Okay.', 'Standing by.', 'Continue.', 'Watching.', 'Hi.', 'Easy.'],
          poke: ['Hm?', 'Here.', 'No poking.', 'What?', 'Softly.', 'Got it.'],
        },
        glass: {
          busy: ['A moment in the breeze.', 'Let the mist settle.', 'Light is coming through.', 'One dewdrop moment.'],
          success: ['Soft landing, like a dewdrop.', 'The page closed gently.', 'A little glow, stored away.', 'Written like a soft breeze.'],
          failed: ['The mist slipped; try again.', 'It slipped away… once more.', 'That drop rolled off.', 'The wind nudged this page.'],
          noResults: ['That page is not in the mist.', 'Searched the haze, saw nothing.', 'Nothing here.', 'Only a pale, quiet blank.'],
          attention: ['A few pages need dusting.', 'It looks a little hazy; tidy it.', 'Time to clear the mist.', 'One page is waiting for light.'],
          empty: ['A clear, bright blank.', 'No brushstroke in the mist yet.', 'Empty as early morning.', 'Like a window just opened.'],
          disabled: ['The mist closed; I will nap.', 'Dimming the light.', 'Quiet for now.', 'I am drifting into the haze.'],
          open: ['The mist cleared; I am here.', 'Light is coming through.', 'I am here.', 'I heard my name.'],
          idle: ['Clouds feel like cotton.', 'Waiting for the wind.', 'A gleam in my eye.', 'A little blue by the window.', 'Let the breeze say hello.', 'Breathing very softly.'],
          poke: ['A gentle breeze passed by.', 'I woke up; the mist cleared.', 'Mm, I feel you.', 'Softly, like touching a cloud.', 'A small dewdrop swayed.', 'Hi, I am right here.'],
        },
      },
    }
    function botFaceStyleKey(state) {
      if (state === 'writing' || state === 'saving' || state === 'loading' || state === 'refreshing' || state === 'searching' || state === 'reading') return 'busy'
      if (state === 'success') return 'success'
      if (state === 'failed' || state === 'error') return 'failed'
      if (state === 'noResults') return 'noResults'
      if (state === 'attention') return 'attention'
      if (state === 'missing' || state === 'empty') return 'empty'
      if (state === 'disabled') return 'disabled'
      if (state === 'open') return 'open'
      if (state === 'poke') return 'poke'
      return 'idle'
    }
    function botFaceStyleLine(style, lang, stateOrKey) {
      if (!style || style === 'classic') return ''
      const table = BOT_FACE_BUBBLE_STYLE_COPY[lang] || BOT_FACE_BUBBLE_STYLE_COPY.zh
      const styleSet = table && table[style]
      if (!styleSet) return ''
      const key = stateOrKey === 'poke' ? 'poke' : botFaceStyleKey(stateOrKey)
      return botFaceBubblePick(styleSet[key] || styleSet.idle || [])
    }
    const BOT_FACE_BUBBLE_AI_FAIL_MS = 45 * 1000
    const botFaceBubbleAiInflight = new Map()
    const botFaceBubbleAiFailUntil = new Map()
    let botFaceBubbleLastAt = -99999
    let botFaceBubbleLastLine = ''
    let botFaceBubbleRecentLines = []

    function botFaceBubbleLang() {
      const pref = typeof readUiLocalePref === 'function' ? readUiLocalePref() : 'auto'
      if (pref === 'zh' || pref === 'en') return pref
      try {
        const lang = String(document?.documentElement?.lang || (typeof navigator !== 'undefined' ? navigator.language : '') || 'zh').toLowerCase()
        return lang.startsWith('en') ? 'en' : 'zh'
      } catch { return 'zh' }
    }

    function botFaceNormalizeMood(value) {
      if (value === 'aloof') return 'cool'
      return BOT_FACE_BUBBLE_MOODS.includes(value) ? value : 'lively'
    }

    function botFaceNormalizeBubbleStyle(value) {
      return BOT_FACE_BUBBLE_STYLES.includes(value) ? value : 'classic'
    }

    function botFaceNormalizeBubblePos(value) {
      return BOT_FACE_BUBBLE_POSITIONS.includes(value) ? value : 'auto'
    }

    function botFaceNormalizeBubbleSize(value) {
      return BOT_FACE_BUBBLE_SIZES.includes(value) ? value : 'normal'
    }

    function botFaceNormalizeBubbleTempo(value) {
      return BOT_FACE_BUBBLE_TEMPOS.includes(value) ? value : 'normal'
    }

    function botFaceNormalizeFaceAct(value) {
      return BOT_FACE_ACTS.includes(value) ? value : 'standard'
    }

    // 右上角 Portal 气泡定位：按偏好方向贴住小脸，空间不足时自动换边并夹在视口内。
    function botFaceBubblePlacement(rect, posPref, viewportW, viewportH) {
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null
      const vw = Number.isFinite(viewportW) && viewportW > 0 ? viewportW : 1280
      const vh = Number.isFinite(viewportH) && viewportH > 0 ? viewportH : 800
      const gap = 8
      const pad = 12
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const spaceLeft = rect.left
      const spaceRight = vw - rect.right
      const spaceTop = rect.top
      const spaceBottom = vh - rect.bottom
      let side = BOT_FACE_BUBBLE_POSITIONS.includes(posPref) ? posPref : 'auto'
      const sideFits = (candidate) => {
        if (candidate === 'left') return spaceLeft >= 124
        if (candidate === 'right') return spaceRight >= 124
        if (candidate === 'top') return spaceTop >= 52
        return spaceBottom >= 52
      }
      if (side === 'auto') {
        if (spaceLeft >= 168 || (spaceLeft >= spaceRight && spaceLeft >= 96)) side = 'left'
        else if (spaceRight >= 168) side = 'right'
        else if (spaceBottom >= 52) side = 'bottom'
        else if (spaceTop >= 52) side = 'top'
        else side = spaceLeft >= spaceRight ? 'left' : 'right'
      }
      if (!sideFits(side)) {
        const order = side === 'left' ? ['right', 'bottom', 'top'] : side === 'right' ? ['left', 'bottom', 'top'] : side === 'top' ? ['bottom', 'left', 'right'] : ['top', 'left', 'right']
        const fallback = order.find(sideFits)
        if (fallback) side = fallback
      }
      const clampY = (value) => Math.max(30, Math.min(vh - 30, value))
      const clampX = (value) => Math.max(110, Math.min(vw - 110, value))
      if (side === 'left') return { side, left: Math.round(rect.left - gap), top: Math.round(clampY(centerY + 2)), translate: '-100% -50%' }
      if (side === 'right') return { side, left: Math.round(rect.right + gap), top: Math.round(clampY(centerY + 2)), translate: '0% -50%' }
      if (side === 'top') return { side, left: Math.round(clampX(centerX)), top: Math.round(Math.max(pad, rect.top - gap)), translate: '-50% -100%' }
      return { side: 'bottom', left: Math.round(clampX(centerX)), top: Math.round(Math.min(vh - pad, rect.bottom + gap)), translate: '-50% 0%' }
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
      if (lines.length === 1) { botFaceBubbleLastLine = lines[0]; return lines[0] }
      const recent = botFaceBubbleRecentLines.filter(line => lines.includes(line))
      let pool = lines.filter(line => !recent.includes(line))
      if (pool.length === 0) pool = lines.filter(line => line !== botFaceBubbleLastLine)
      if (pool.length === 0) pool = lines
      const next = pool[Math.floor(Math.random() * pool.length)]
      const keep = Math.max(1, Math.min(5, lines.length - 1))
      botFaceBubbleRecentLines = [...recent, next].slice(-keep)
      botFaceBubbleLastLine = next
      return next
    }

    function botFaceBubbleTone(state) {
      if (state === 'failed' || state === 'error') return 'error'
      if (state === 'success') return 'success'
      return 'soft'
    }

    function botFaceBubbleModelKey(modelPref, mood, lang, style) {
      return `${modelPref}|${mood}|${lang}|${style || 'classic'}`
    }

    function botFaceBubbleModelActive(modelPref) {
      return typeof modelPref === 'string' && modelPref !== '' && modelPref !== 'preset'
    }

    function botFaceBubbleFetchAi(modelPref, mood, state, lang, style) {
      if (!botFaceBubbleModelActive(modelPref) || typeof request !== 'function') return Promise.resolve('')
      const key = botFaceBubbleModelKey(modelPref, mood, lang, style)
      const existing = botFaceBubbleAiInflight.get(key)
      if (existing) return existing
      if (Date.now() < (botFaceBubbleAiFailUntil.get(key) ?? 0) || !yuanAllowBubbleCall()) return Promise.resolve('')
      let provider = ''
      let model = ''
      if (modelPref !== 'follow') {
        const cut = modelPref.indexOf('|')
        provider = modelPref.slice(0, cut)
        model = modelPref.slice(cut + 1)
      }
      const payload = {
        trigger: 'bubble-click',
        state: typeof state === 'string' ? state : 'idle',
        mood,
        style: typeof style === 'string' && style !== '' ? style : 'classic',
        lang,
        provider,
        model,
      }
      const task = request(`${API}/bubble-line`, 14000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((data) => {
        const text = typeof data?.text === 'string' ? data.text.trim() : ''
        if (text === '') return ''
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

    // All visible faces share listeners. Unmount removes the last subscription.
    let botFaceActivityOwners = 0
    function botFaceVisibility() {
      if (!document.hidden) botFaceTouchActivity()
    }
    function botFaceBindActivity() {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
      const events = ['pointermove', 'pointerdown', 'wheel', 'touchstart']
      botFaceActivityOwners++
      if (!botFaceActivityBound) {
        botFaceActivityBound = true
        for (const name of events) document.addEventListener(name, botFaceTouchActivity, { passive: true })
        document.addEventListener('keydown', botFaceOnKeydown, { passive: true })
        document.addEventListener('visibilitychange', botFaceVisibility)
      }
      return () => {
        if (--botFaceActivityOwners > 0) return
        botFaceActivityBound = false
        for (const name of events) document.removeEventListener(name, botFaceTouchActivity)
        document.removeEventListener('keydown', botFaceOnKeydown)
        document.removeEventListener('visibilitychange', botFaceVisibility)
        botFacePointer = null
      }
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

    // 小脸外观扩展：奇葩配色、瞳孔形状、五官配色、细节组合与表情形变。
    const BOT_FACE_FUN_COLORS = [
      ['#b4ff39', 'settings.botColorFunLime'],
      ['#b026ff', 'settings.botColorFunUltraviolet'],
      ['#ff5fa2', 'settings.botColorFunHotPink'],
      ['#00e5ff', 'settings.botColorFunCyber'],
      ['#ff5a1f', 'settings.botColorFunLava'],
      ['#1b7f4b', 'settings.botColorFunToxic'],
      ['#ffe14d', 'settings.botColorFunBanana'],
      ['#8cffe0', 'settings.botColorFunMint'],
      ['#ff304f', 'settings.botColorFunCrimson'],
      ['#101a4a', 'settings.botColorFunMidnight'],
      ['#ff4fd8', 'settings.botColorFunGalaxy'],
    ]
    const BOT_FACE_NAMED_SKIN = {
      blue: '#5574f2', violet: '#806ef0', teal: '#19a394', amber: '#d3932b', rose: '#d75d8c',
      ink: '#1f2430', obsidian: '#0c1018', emerald: '#2f9e6a', indigo: '#4c5fd7', crimson: '#c94343',
      lime: '#69a53b', plum: '#7e4bb8',
    }
    const BOT_FACE_DETAIL_MODES = ['full', 'eyes', 'mouth', 'none']
    const BOT_FACE_MORPH_MODES = ['off', 'soft', 'lively']
    const BOT_FACE_INK_MODES = ['white', 'ink', 'navy', 'cocoa', 'plum']
    const BOT_FACE_PUPILS = ['dot', 'star', 'heart', 'sparkle', 'cross', 'cat']
    const BOT_FACE_PUPIL_COLORS = ['follow', 'candy']
    const BOT_FACE_DETAIL_REV = 2
    const BOT_FACE_SOUND_REV = 1
    // 眼睛里的瞳孔小圆点形状：在 vendor 眼睛裁剪组内跟随瞳孔平移。
    // 星星眼与爱心眼是带渐变和高光的可爱款（金色星星 / 粉红爱心），其余沿用 --face-pupil。
    const BOT_FACE_PUPIL_SHAPES = {
      star: {
        d: 'M0 -6.9 L2.15 -2.9 L6.55 -2.15 L3.4 1.1 L4.1 5.55 L0 3.55 L-4.1 5.55 L-3.4 1.1 L-6.55 -2.15 L-2.15 -2.9 Z',
        stroke: '#d5961a',
        strokeWidth: 1.05,
        travelScale: 0.78,
        gradient: { cx: '40%', cy: '28%', r: '78%', stops: [['0', '#ffe9a6'], ['0.55', '#f7c948'], ['1', '#e8a91e']] },
        glints: [
          { tag: 'ellipse', cx: -1.9, cy: -2.35, rx: 1.25, ry: 0.78, rotate: -28, opacity: 0.85 },
        ],
      },
      heart: {
        d: 'M0 6.6 C-1.7 5.25 -6.9 1.9 -6.9 -2.15 C-6.9 -4.95 -4.75 -6.7 -2.75 -6.7 C-1.25 -6.7 -0.35 -5.8 0 -4.75 C0.35 -5.8 1.25 -6.7 2.75 -6.7 C4.75 -6.7 6.9 -4.95 6.9 -2.15 C6.9 1.9 1.7 5.25 0 6.6 Z',
        stroke: '#d94c6a',
        strokeWidth: 1.05,
        travelScale: 0.78,
        gradient: { cx: '38%', cy: '28%', r: '80%', stops: [['0', '#ffc2d1'], ['0.55', '#f57690'], ['1', '#e25273']] },
        glints: [
          { tag: 'ellipse', cx: -2.25, cy: -2.55, rx: 1.25, ry: 0.78, rotate: -28, opacity: 0.8 },
        ],
      },
      sparkle: { d: 'M0 -6.2 C.55 -2.05 1.95 -.65 6.2 0 C1.95 .65 .55 2.05 0 6.2 C-.55 2.05 -1.95 .65 -6.2 0 C-1.95 -.65 -.55 -2.05 0 -6.2 Z' },
      cross: { d: 'M-1.45 -5.3 Q-1.45 -6 -0.75 -6 H0.75 Q1.45 -6 1.45 -5.3 V-1.45 H5.3 Q6 -1.45 6 -0.75 V0.75 Q6 1.45 5.3 1.45 H1.45 V5.3 Q1.45 6 0.75 6 H-0.75 Q-1.45 6 -1.45 5.3 V1.45 H-5.3 Q-6 1.45 -6 0.75 V-0.75 Q-6 -1.45 -5.3 -1.45 H-1.45 Z' },
      cat: { rx: 2.0, ry: 5.4 },
    }
    const BOT_FACE_MORPH_MAP = {
      idle: [1, 1, 0], content: [1.04, 0.96, -2], relieved: [1.07, 0.93, 3], happy: [1.08, 0.92, 0],
      joy: [1.12, 0.88, 0], excited: [0.94, 1.1, 0], love: [1.08, 0.92, 4], pleading: [0.94, 1.08, -4],
      shy: [0.96, 1.04, -5], surprised: [0.88, 1.14, 0], scared: [0.92, 1.1, -6], curious: [1.06, 0.95, 4],
      confused: [1.03, 0.97, -4], dizzy: [0.96, 1.04, 7], thinking: [0.97, 1.04, 3], focus: [1.04, 0.96, 0],
      suspicious: [1.02, 0.98, -3], unimpressed: [1.12, 0.86, 0], smug: [1.05, 0.95, 4], sly: [1.05, 0.95, 5],
      bored: [0.94, 1.08, -3], exasperated: [0.92, 1.12, 0], worried: [0.95, 1.06, -5], guilty: [0.94, 1.08, -4],
      sad: [0.92, 1.09, -5], disgusted: [1.06, 0.93, 3], annoyed: [1.05, 0.95, -3], angry: [1.1, 0.9, -2],
      sleepy: [0.96, 1.05, 5], sleep: [0.94, 1.07, 4],
    }

    function botFaceNormalizeDetailMode(value, detailOn) {
      if (BOT_FACE_DETAIL_MODES.includes(value)) return value
      return detailOn === false ? 'none' : 'full'
    }

    function botFaceNormalizeMorph(value) {
      return value === 'off' || value === 'lively' ? value : 'soft'
    }

    function botFaceNormalizeInk(value) {
      if (value === 'auto' || value === 'cream') return 'white'
      return BOT_FACE_INK_MODES.includes(value) ? value : 'white'
    }

    function botFaceNormalizePupil(value) {
      return BOT_FACE_PUPILS.includes(value) ? value : 'dot'
    }

    function botFaceNormalizePupilColor(value) {
      return BOT_FACE_PUPIL_COLORS.includes(value) ? value : 'follow'
    }

    function botFaceColorRgb(color) {
      const text = typeof color === 'string' ? color.trim() : ''
      const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text)
      if (rgb) return [Math.round(Number(rgb[1])), Math.round(Number(rgb[2])), Math.round(Number(rgb[3]))]
      const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text)
      if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)]
      return null
    }

    function botFaceMixHex(rgb, target, ratio) {
      const mix = (value) => Math.max(0, Math.min(255, Math.round(value + (target - value) * ratio))).toString(16).padStart(2, '0')
      return `#${mix(rgb[0])}${mix(rgb[1])}${mix(rgb[2])}`
    }

    function botFaceSkinHex(color, state) {
      if (state === 'failed' || state === 'error' || state === 'disabled') return ''
      if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return color
      return BOT_FACE_NAMED_SKIN[color] || ''
    }

    function botFaceLuminance(hex) {
      const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '')
      if (!match) return 0
      const channel = (raw) => {
        const value = parseInt(raw, 16) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(match[1]) + 0.7152 * channel(match[2]) + 0.0722 * channel(match[3])
    }

    const BOT_FACE_INK_HEX = {
      white: '#ffffff',
      ink: '#15171c',
      navy: '#243b6b',
      cocoa: '#5a3828',
      plum: '#5a2f57',
    }
    function botFaceInkColor(inkPref, color, state) {
      if (state === 'failed' || state === 'error' || state === 'disabled') return '#ffffff'
      const mode = botFaceNormalizeInk(inkPref)
      const hex = BOT_FACE_INK_HEX[mode] || '#ffffff'
      // 浅色皮肤配白色五官可能看不清，但在用户明确选色时不悄悄替换颜色。
      return hex
    }

    function botFaceMorphVars(expression, intensity) {
      const base = BOT_FACE_MORPH_MAP[expression] || [1, 1, 0]
      const k = intensity === 'off' ? 0 : (intensity === 'lively' ? 1.7 : 1)
      return { sx: 1 + (base[0] - 1) * k, sy: 1 + (base[1] - 1) * k, rot: base[2] * k }
    }

    function botFaceApplyMorph(host, expression, intensity) {
      if (!host || !host.style || typeof host.style.setProperty !== 'function') return
      const vars = botFaceMorphVars(expression, intensity)
      host.style.setProperty('--fm-bot-sx', vars.sx.toFixed(3))
      host.style.setProperty('--fm-bot-sy', vars.sy.toFixed(3))
      host.style.setProperty('--fm-bot-rot', `${vars.rot.toFixed(2)}deg`)
    }

    function botFaceStyleTextureDataUri(style, ink) {
      let pattern = ''
      if (style === 'terminal') {
        pattern = `<rect width="4" height="1.15" fill="#8dffc0" opacity=".24"/><rect x="0" y="0" width="1" height="4" fill="#8dffc0" opacity=".08"/>`
      } else if (style === 'pixel') {
        pattern = `<rect width="8" height="8" fill="#000" opacity=".15"/><rect x="8" y="8" width="8" height="8" fill="#fff" opacity=".12"/><path d="M16 0H0V16" fill="none" stroke="#000" stroke-width="1" opacity=".20"/>`
      } else {
        return ''
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="92" height="92" viewBox="0 0 92 92" shape-rendering="crispEdges"><defs><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse">${pattern}</pattern></defs><rect width="92" height="92" fill="url(#p)"/></svg>`
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    }

    // 只保留整体样式联动的表面纹理（终端扫描线 / 像素棋盘格），不再在整张脸上叠自定义图片纹理。
    function botFaceApplyStyleTexture(face, style, ink) {
      const svg = face && face.el
      if (!svg || typeof document === 'undefined' || typeof svg.querySelectorAll !== 'function') return
      try { svg.querySelectorAll('.fm-face-texture').forEach((node) => node.remove()) } catch { return }
      const href = botFaceStyleTextureDataUri(style, ink)
      if (!href) return
      try {
        const clip = svg.querySelector('clipPath[id$="-head"]')
        const ring = svg.querySelector('.bwf-ring')
        if (!clip || !ring || !ring.parentNode) return
        const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
        image.setAttribute('class', 'fm-face-texture')
        image.setAttribute('href', href)
        image.setAttribute('x', '-46')
        image.setAttribute('y', '-46')
        image.setAttribute('width', '92')
        image.setAttribute('height', '92')
        image.setAttribute('preserveAspectRatio', 'none')
        image.setAttribute('clip-path', `url(#${clip.getAttribute('id')})`)
        image.setAttribute('pointer-events', 'none')
        ring.parentNode.insertBefore(image, ring)
      } catch { /* 样式纹理失败不影响小脸本体 */ }
    }

    const BOT_FACE_PUPIL_OBSERVERS = typeof WeakMap === 'function' ? new WeakMap() : null
    function botFaceDestroyPupils(face) {
      const svg = face && face.el
      if (!svg) return
      if (BOT_FACE_PUPIL_OBSERVERS) {
        const list = BOT_FACE_PUPIL_OBSERVERS.get(svg)
        if (list) {
          list.forEach((mo) => { try { mo.disconnect() } catch { /* 忽略 */ } })
          BOT_FACE_PUPIL_OBSERVERS.delete(svg)
        }
      }
      try { svg.querySelectorAll('.fm-pupil-defs').forEach((node) => node.remove()) } catch { /* 忽略 */ }
    }

    // 眼睛纹理：替换 vendor 瞳孔小圆点的形状（圆点/星星眼/爱心眼/闪光/十字/猫瞳），
    // 原圆点保留但隐藏，用 MutationObserver 同步它的目光平移，星星眼等会跟着鼠标一起动。
    // 配色：follow 取小脸当前实际颜色做同色系渐变；candy 保留星星金 / 爱心粉。
    function botFaceApplyPupils(face, pupilPref, pupilColorPref) {
      const svg = face && face.el
      if (!svg || typeof document === 'undefined' || typeof svg.querySelectorAll !== 'function') return
      botFaceDestroyPupils(face)
      try {
        svg.querySelectorAll('.fm-pupil-deco').forEach((node) => node.remove())
        const circles = Array.from(svg.querySelectorAll('.bwf-pupil'))
        if (!circles.length) return
        const kind = botFaceNormalizePupil(pupilPref)
        const shape = BOT_FACE_PUPIL_SHAPES[kind] || null
        if (!shape) {
          circles.forEach((circle) => { try { circle.style.display = '' } catch { /* 忽略 */ } })
          return
        }
        const ns = 'http://www.w3.org/2000/svg'
        const colorMode = botFaceNormalizePupilColor(pupilColorPref)
        let gradientId = ''
        let paintStops = []
        let paintStroke = ''
        if (shape.gradient) {
          let baseRgb = null
          if (colorMode === 'follow') {
            try {
              const head = svg.querySelector('.bwf-head')
              baseRgb = head && typeof getComputedStyle === 'function' ? botFaceColorRgb(getComputedStyle(head).fill) : null
            } catch { baseRgb = null }
          }
          if (baseRgb) {
            paintStops = [
              [0, botFaceMixHex(baseRgb, 255, 0.45)],
              [0.55, botFaceMixHex(baseRgb, 0, 0)],
              [1, botFaceMixHex(baseRgb, 0, 0.22)],
            ]
            paintStroke = botFaceMixHex(baseRgb, 0, 0.32)
          } else {
            paintStops = shape.gradient.stops
            paintStroke = shape.stroke
          }
          const clipHead = svg.querySelector('clipPath[id$="-head"]')
          const baseId = (clipHead && clipHead.getAttribute('id') ? clipHead.getAttribute('id') : 'fm-pupil').replace(/-head$/, '')
          gradientId = `${baseId}-fm-pupil-${kind}`
          const defs = document.createElementNS(ns, 'defs')
          defs.setAttribute('class', 'fm-pupil-defs')
          const grad = document.createElementNS(ns, 'radialGradient')
          grad.setAttribute('id', gradientId)
          grad.setAttribute('cx', shape.gradient.cx)
          grad.setAttribute('cy', shape.gradient.cy)
          grad.setAttribute('r', shape.gradient.r)
          paintStops.forEach(([offset, color]) => {
            const stop = document.createElementNS(ns, 'stop')
            stop.setAttribute('offset', String(offset))
            stop.setAttribute('stop-color', color)
            grad.appendChild(stop)
          })
          defs.appendChild(grad)
          svg.insertBefore(defs, svg.firstChild)
        }
        const observers = []
        circles.forEach((circle) => {
          if (!circle.parentNode) return
          try { circle.style.display = 'none' } catch { /* 忽略 */ }
          const wrap = document.createElementNS(ns, 'g')
          wrap.setAttribute('class', `fm-pupil-deco fm-pupil-${kind}`)
          wrap.setAttribute('data-pupil-style', kind)
          wrap.setAttribute('data-pupil-color', colorMode)
          const shapeEl = document.createElementNS(ns, shape.d ? 'path' : 'ellipse')
          shapeEl.setAttribute('class', 'fm-pupil-main')
          if (shape.d) shapeEl.setAttribute('d', shape.d)
          else {
            shapeEl.setAttribute('rx', String(shape.rx))
            shapeEl.setAttribute('ry', String(shape.ry))
          }
          if (gradientId) {
            shapeEl.setAttribute('style', `fill:url(#${gradientId});stroke:${paintStroke};stroke-width:${shape.strokeWidth};stroke-linejoin:round;paint-order:stroke fill`)
          }
          wrap.appendChild(shapeEl)
          ;(shape.glints || []).forEach((g) => {
            const glint = document.createElementNS(ns, g.tag === 'circle' ? 'circle' : 'ellipse')
            glint.setAttribute('class', 'fm-pupil-glint')
            glint.setAttribute('fill', '#fff')
            glint.setAttribute('cx', String(g.cx))
            glint.setAttribute('cy', String(g.cy))
            if (g.tag === 'circle') glint.setAttribute('r', String(g.r))
            else {
              glint.setAttribute('rx', String(g.rx))
              glint.setAttribute('ry', String(g.ry))
            }
            if (g.opacity !== undefined) glint.setAttribute('opacity', String(g.opacity))
            if (g.rotate !== undefined) glint.setAttribute('transform', `rotate(${g.rotate} ${g.cx} ${g.cy})`)
            wrap.appendChild(glint)
          })
          const sync = () => {
            let transform = circle.getAttribute('transform')
            // 星星眼/爱心眼比原圆点大，平移量按比例收一点，目光跟随时不会被眼眶裁掉尖角。
            if (transform && shape.travelScale) {
              const m = /^translate\(\s*([-\d.eE]+)[\s,]+([-\d.eE]+)\s*\)$/.exec(transform)
              if (m) transform = `translate(${(Number(m[1]) * shape.travelScale).toFixed(2)} ${(Number(m[2]) * shape.travelScale).toFixed(2)})`
            }
            if (transform) wrap.setAttribute('transform', transform)
            else wrap.removeAttribute('transform')
          }
          sync()
          circle.parentNode.insertBefore(wrap, circle.nextSibling)
          if (typeof MutationObserver === 'function') {
            const mo = new MutationObserver(sync)
            mo.observe(circle, { attributes: true, attributeFilter: ['transform'] })
            observers.push(mo)
          }
        })
        if (observers.length && BOT_FACE_PUPIL_OBSERVERS) BOT_FACE_PUPIL_OBSERVERS.set(svg, observers)
      } catch { /* 瞳孔形状失败不影响小脸本体 */ }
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
      drag: true,
      fxEnabled: true,
      fxVolume: 30,
      fxTimbre: 'glass',
      soundRev: BOT_FACE_SOUND_REV,
      liquid: false,
      react: true,
      finish: 'soft',
      detail: false,
      detailMode: 'none',
      detailRev: BOT_FACE_DETAIL_REV,
      ink: 'white',
      pupil: 'dot',
      pupilColor: 'follow',
      morph: 'soft',
      faceAct: 'standard',
      bubble: true,
      bubbleAuto: true,
      bubbleDodge: true,
      bubbleMood: 'lively',
      bubbleModel: 'preset',
      bubbleStyle: 'classic',
      bubblePos: 'auto',
      bubbleSize: 'normal',
      bubbleTempo: 'normal',
      outfit: 'none',
      aiCall: false,
      aiOutfit: false,
    }

    // 轮廓造型：参考极简角色头像的做法，一套剪影 + 两只眼睛就能成立。
    // 不改 vendor 实现，只在小脸创建后原位替换头部圆形、头部裁剪与描边，表情、视线、眨眼、装扮与拖拽继续沿用同一套驱动。
    // 造型改自 grok-bot.directory 的机器人骨架：12 个别家的现成剪影 + 它们每张图的 body/eyes 盒（1024 画布）。
    // 本插件只保留自己的 bbot 小脸引擎（表情、视线、瞳孔、嘴型、装扮、拖拽），把头部圆形换成现成剪影并按参考图的眼位摆放眼睛。
    const BOT_FACE_SHAPES = ['round', 'cloud', 'drop', 'hex', 'heart', 'flower', 'square', 'clover', 'sparkle', 'tablet', 'wedge', 'house']
    // 参考图的眼睛是竖胶囊，我们的眼睛是半径 12 的圆：取参考眼高换算后统一缩到 0.76，既贴住参考眼位又保证 24px 小尺寸还看得清。
    const BOT_FACE_RIG_EYE_SCALE = 0.76
    const BOT_FACE_RIG_DIAMETER = 92

    function botFaceNormalizeShape(value) {
      if (value === 'classic' || value === 'egg' || value === 'blob' || value === 'blob-front') return 'round'
      if (value === 'teardrop') return 'drop'
      return BOT_FACE_SHAPES.includes(value) ? value : 'round'
    }

    // 把参考 rig 的 1024 画布路径换算到本插件小脸的 -50..50 坐标系：body 盒最大边缩到 92，盒中心落在原点。
    function botFaceRigGeometry(shape) {
      const rig = typeof BOT_FACE_RIGS === 'object' && BOT_FACE_RIGS ? BOT_FACE_RIGS[shape] : null
      if (!rig || typeof rig.d !== 'string' || rig.d === '') return null
      const [bx0, by0, bx1, by1] = rig.body
      const [ex0, ey0, ex1, ey1] = rig.eyes
      const scale = BOT_FACE_RIG_DIAMETER / Math.max(bx1 - bx0, by1 - by0)
      const bcx = (bx0 + bx1) / 2
      const bcy = (by0 + by1) / 2
      const eyesX = ((ex0 + ex1) / 2 - bcx) * scale
      const eyesY = ((ey0 + ey1) / 2 - bcy) * scale
      return { d: rig.d, transform: `translate(${(-bcx * scale).toFixed(2)} ${(-bcy * scale).toFixed(2)}) scale(${scale.toFixed(5)})`, eyesX, eyesY }
    }

    function botFaceApplyShape(svgEl, shapeValue) {
      if (!svgEl || typeof document === 'undefined' || typeof document.createElementNS !== 'function') return
      const shape = botFaceNormalizeShape(shapeValue)
      const ns = 'http://www.w3.org/2000/svg'
      const build = (tag, cls, extra) => {
        const node = document.createElementNS(ns, tag)
        if (cls !== '') node.setAttribute('class', cls)
        if (extra) for (const [name, value] of Object.entries(extra)) node.setAttribute(name, String(value))
        return node
      }
      const geo = typeof botFaceRigGeometry === 'function' ? botFaceRigGeometry(shape) : null
      const buildHead = (cls) => {
        if (!geo) return build('circle', cls, { r: 46 })
        const node = build('path', cls, { d: geo.d, transform: geo.transform, 'fill-rule': 'evenodd' })
        // 描边圆环已经带 non-scaling-stroke；头部路径本身没有描边。
        return node
      }
      const oldHead = svgEl.querySelector('.bwf-head')
      const headHost = oldHead && oldHead.parentNode ? oldHead.parentNode : null
      if (oldHead && headHost) headHost.replaceChild(buildHead('bwf-head'), oldHead)
      const oldRing = svgEl.querySelector('.bwf-ring')
      if (oldRing && oldRing.parentNode) oldRing.parentNode.replaceChild(buildHead('bwf-ring'), oldRing)
      // 头部裁剪：vendor 用 clipPath#<id>-head 的圆限制脸部特效，换成同一轮廓后表情不会超出剪影边缘。
      const headClip = svgEl.querySelector('clipPath[id$="-head"]')
      if (headClip) {
        while (headClip.firstChild) headClip.removeChild(headClip.firstChild)
        if (geo) headClip.appendChild(build('path', '', { d: geo.d, transform: geo.transform, 'fill-rule': 'evenodd' }))
        else headClip.appendChild(build('circle', '', { r: 46 }))
      }
      // 眼睛容器按参考图 eyes 盒的中心对齐；vendor 每帧只改每只眼睛自己的变换，不改这层容器。
      const eyeGroups = svgEl.querySelectorAll('.bwf-eye-group')
      const eyeWrap = eyeGroups && eyeGroups.length > 0 ? eyeGroups[0].parentNode : null
      if (eyeWrap && eyeWrap.setAttribute) {
        if (!geo) {
          eyeWrap.removeAttribute('transform')
        } else {
          const k = BOT_FACE_RIG_EYE_SCALE
          // vendor 的两只眼睛以 (0,-3) 为中点；先缩放再平移到参考眼位。
          eyeWrap.setAttribute('transform', `translate(${geo.eyesX.toFixed(2)} ${(geo.eyesY + 3 * k).toFixed(2)}) scale(${k})`)
        }
      }
      // 轮廓外面再套一层姿态组，供 CSS 做轻微呼吸/倾斜；vendor 的头部变换仍作用在内层原分组上。
      if (headHost && headHost.parentNode === svgEl && !svgEl.querySelector('.fm-bot-pose')) {
        const pose = document.createElementNS(ns, 'g')
        pose.setAttribute('class', 'fm-bot-pose')
        svgEl.insertBefore(pose, headHost)
        pose.appendChild(headHost)
      }
      svgEl.setAttribute('data-fm-shape', shape)
    }

    // 小元装扮模板：全部用数据描述，渲染时按模板生成 SVG，不在各处复制样式逻辑。
    const BOT_FACE_OUTFITS = ['none', 'santa', 'starlight', 'angel', 'cat', 'crown', 'devil', 'bow']

    function botFaceNormalizeOutfit(value) {
      return BOT_FACE_OUTFITS.includes(value) ? value : 'none'
    }

    function botFaceOutfitSpec(outfitId) {
      const id = botFaceNormalizeOutfit(outfitId)
      if (id === 'none') return { id, parts: [] }
      const star = (x, y, s, fill, opacity) => ({
        tag: 'path',
        attrs: {
          d: 'M0 -9 L2.3 -2.3 L9 0 L2.3 2.3 L0 9 L-2.3 2.3 L-9 0 L-2.3 -2.3 Z',
          transform: `translate(${x} ${y}) scale(${s})`,
          fill,
          opacity,
        },
      })
      let parts = []
      if (id === 'santa') {
        parts = [
          { tag: 'path', attrs: { d: 'M25 36 C27 20 44 8 68 9 C70 20 73 28 78 34 C62 29 42 31 25 36 Z', fill: '#d93b3b' } },
          { tag: 'path', attrs: { d: 'M60 11 C70 16 74 26 78 34 C72 31 65 30 58 30 C61 23 61 16 60 11 Z', fill: '#b32626', opacity: '.75' } },
          { tag: 'rect', attrs: { x: 19, y: 25, width: 60, height: 10.5, rx: 5.2, fill: '#ffffff', stroke: '#e3e8f4', strokeWidth: 1.4 } },
          { tag: 'path', attrs: { d: 'M24 29.5 C34 27.5 44 28.2 52 29.2', fill: 'none', stroke: '#eef2fb', strokeWidth: 2, strokeLinecap: 'round' } },
          { tag: 'circle', attrs: { cx: 74, cy: 11, r: 7.5, fill: '#ffffff', stroke: '#e3e8f4', strokeWidth: 1.4 } },
          { tag: 'circle', attrs: { cx: 71.5, cy: 8.5, r: 2.2, fill: '#ffffff', opacity: '.9' } },
          { tag: 'circle', attrs: { cx: 16, cy: 56, r: 2, fill: '#ffffff', opacity: '.92' } },
          { tag: 'circle', attrs: { cx: 86, cy: 62, r: 1.6, fill: '#ffffff', opacity: '.85' } },
          { tag: 'circle', attrs: { cx: 82, cy: 24, r: 1.4, fill: '#ffffff', opacity: '.8' } },
        ]
      } else if (id === 'starlight') {
        parts = [
          star(14, 22, 1.15, '#ffd45c', '.98'),
          star(86, 18, 0.95, '#ffe7a3', '.98'),
          star(92, 58, 0.7, '#ffd45c', '.9'),
          star(8, 62, 0.62, '#ffe7a3', '.86'),
          star(79, 88, 0.78, '#ffd45c', '.92'),
          star(20, 84, 0.52, '#fff2c4', '.82'),
          { tag: 'circle', attrs: { cx: 32, cy: 10, r: 1.4, fill: '#ffffff', opacity: '.9' } },
          { tag: 'circle', attrs: { cx: 68, cy: 4, r: 1.1, fill: '#ffffff', opacity: '.8' } },
          { tag: 'circle', attrs: { cx: 96, cy: 36, r: 1.2, fill: '#ffd45c', opacity: '.85' } },
        ]
      } else if (id === 'angel') {
        parts = [
          { tag: 'ellipse', attrs: { cx: 50, cy: 6, rx: 19, ry: 5.5, fill: 'none', stroke: '#f4c84f', strokeWidth: 3.6 } },
          { tag: 'ellipse', attrs: { cx: 50, cy: 6, rx: 19, ry: 5.5, fill: 'none', stroke: '#fff1b8', strokeWidth: 1.1, opacity: '.9' } },
          { tag: 'path', attrs: { d: 'M14 48 C4 40 2 54 8 60 C2 62 4 72 12 72 C10 80 20 84 26 76 C22 66 20 56 14 48 Z', fill: '#ffffff', stroke: '#d7e3ff', strokeWidth: 1.8 } },
          { tag: 'path', attrs: { d: 'M86 48 C96 40 98 54 92 60 C98 62 96 72 88 72 C90 80 80 84 74 76 C78 66 80 56 86 48 Z', fill: '#ffffff', stroke: '#d7e3ff', strokeWidth: 1.8 } },
          star(50, 18, 0.42, '#ffe9a6', '.9'),
          star(26, 84, 0.38, '#ffe9a6', '.85'),
          star(76, 86, 0.34, '#ffe9a6', '.8'),
        ]
      } else if (id === 'cat') {
        parts = [
          { tag: 'path', attrs: { d: 'M19 36 L24 6 L47 25 Z', fill: '#f2b56b', stroke: '#d18c45', strokeWidth: 2, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M25 30 L28 14 L39 24 Z', fill: '#ffd6c6' } },
          { tag: 'path', attrs: { d: 'M81 36 L76 6 L53 25 Z', fill: '#f2b56b', stroke: '#d18c45', strokeWidth: 2, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M75 30 L72 14 L61 24 Z', fill: '#ffd6c6' } },
        ]
      } else if (id === 'crown') {
        parts = [
          { tag: 'path', attrs: { d: 'M25 31 L22 10 Q21.6 6.6 24.6 8.2 L37 18 L48 4.4 Q50 2.4 52 4.4 L63 18 L75.4 8.2 Q78.4 6.6 78 10 L75 31 Z', fill: '#f8c948', stroke: '#b97b12', strokeWidth: 2, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M26.5 29 L24.5 12 L37 21.2 L48.5 8 L52 20 L65 21.2 L75.5 12 L73.5 29 Z', fill: '#ffd966', opacity: '.55' } },
          { tag: 'path', attrs: { d: 'M28 21 C33 19 38 20 42 23', fill: 'none', stroke: '#fff2b0', strokeWidth: 1.6, strokeLinecap: 'round', opacity: '.9' } },
          { tag: 'rect', attrs: { x: 25, y: 26.5, width: 50, height: 8.5, rx: 3, fill: '#e9a923', stroke: '#b97b12', strokeWidth: 1.5 } },
          { tag: 'path', attrs: { d: 'M27.5 28.5 H72.5', fill: 'none', stroke: '#ffe38a', strokeWidth: 1.4, strokeLinecap: 'round', opacity: '.9' } },
          { tag: 'circle', attrs: { cx: 50, cy: 30.8, r: 3, fill: '#ff5f88', stroke: '#c93d66', strokeWidth: 1 } },
          { tag: 'circle', attrs: { cx: 48.9, cy: 29.7, r: 1, fill: '#ffd4e0', opacity: '.95' } },
          { tag: 'circle', attrs: { cx: 35.5, cy: 30.8, r: 2.1, fill: '#58c2ff', stroke: '#2484c4', strokeWidth: 0.9 } },
          { tag: 'circle', attrs: { cx: 34.8, cy: 30.1, r: 0.7, fill: '#d9f3ff' } },
          { tag: 'circle', attrs: { cx: 64.5, cy: 30.8, r: 2.1, fill: '#58c2ff', stroke: '#2484c4', strokeWidth: 0.9 } },
          { tag: 'circle', attrs: { cx: 63.8, cy: 30.1, r: 0.7, fill: '#d9f3ff' } },
          { tag: 'circle', attrs: { cx: 50, cy: 4.2, r: 3.1, fill: '#ffd34d', stroke: '#b97b12', strokeWidth: 1.2 } },
          { tag: 'circle', attrs: { cx: 49.2, cy: 3.5, r: 1.05, fill: '#fff6c9' } },
          { tag: 'circle', attrs: { cx: 22.2, cy: 9, r: 2.3, fill: '#ffe27a', stroke: '#b97b12', strokeWidth: 1 } },
          { tag: 'circle', attrs: { cx: 77.8, cy: 9, r: 2.3, fill: '#ffe27a', stroke: '#b97b12', strokeWidth: 1 } },
        ]
      } else if (id === 'devil') {
        parts = [
          { tag: 'path', attrs: { d: 'M20 33 C11 22 13 8 27 4 C25 13 29 20 40 26 Z', fill: '#8a5cf6', stroke: '#5c3bc0', strokeWidth: 1.8, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M80 33 C89 22 87 8 73 4 C75 13 71 20 60 26 Z', fill: '#8a5cf6', stroke: '#5c3bc0', strokeWidth: 1.8, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M24 28 C18 20 19 11 25 8 C26 15 29 20 35 24 Z', fill: '#b99cff', opacity: '.7' } },
          { tag: 'path', attrs: { d: 'M76 28 C82 20 81 11 75 8 C74 15 71 20 65 24 Z', fill: '#b99cff', opacity: '.7' } },
        ]
      } else if (id === 'bow') {
        parts = [
          { tag: 'path', attrs: { d: 'M50 21 C37 5 17 6 17 19 C17 32 37 34 50 23 Z', fill: '#ff8fb3', stroke: '#e26692', strokeWidth: 2, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M50 21 C63 5 83 6 83 19 C83 32 63 34 50 23 Z', fill: '#ff8fb3', stroke: '#e26692', strokeWidth: 2, strokeLinejoin: 'round' } },
          { tag: 'path', attrs: { d: 'M35 15 C29 19 29 24 35 27', fill: 'none', stroke: '#ffc1d4', strokeWidth: 1.8, strokeLinecap: 'round' } },
          { tag: 'path', attrs: { d: 'M65 15 C71 19 71 24 65 27', fill: 'none', stroke: '#ffc1d4', strokeWidth: 1.8, strokeLinecap: 'round' } },
          { tag: 'circle', attrs: { cx: 50, cy: 22, r: 6.2, fill: '#f2608c', stroke: '#d94c78', strokeWidth: 1.4 } },
        ]
      }
      return { id, parts }
    }

    // 把小元装扮直接挂进 bbot 小脸内部的动态分组，随头部一起旋转/呼吸/位移；不再用独立覆盖层。
    function botFaceApplyOutfit(faceEl, outfitId) {
      if (!faceEl || typeof document === 'undefined' || typeof document.createElementNS !== 'function') return
      const spec = botFaceOutfitSpec(outfitId)
      // 优先挂到头部所在的原动态分组（vendor 每帧旋转/呼吸的那层）；姿态外层组只负责额外的小幅摆动。
      const headEl = typeof faceEl.querySelector === 'function' ? faceEl.querySelector('.bwf-head') : null
      let host = headEl && headEl.parentNode && String(headEl.parentNode.tagName || '').toLowerCase() === 'g' ? headEl.parentNode : null
      if (!host) {
        const children = faceEl.children
        host = children && children.length > 0 ? children[children.length - 1] : null
      }
      if (!host || String(host.tagName || '').toLowerCase() !== 'g') {
        host = typeof faceEl.querySelector === 'function' ? faceEl.querySelector('g') : null
      }
      if (!host || typeof host.appendChild !== 'function') return
      let layer = null
      if (host.children && host.children.length > 0) {
        for (let i = 0; i < host.children.length; i += 1) {
          const child = host.children[i]
          if (child && String(child.getAttribute?.('class') || '').includes('fm-bot-outfit-g')) {
            layer = child
            break
          }
        }
      }
      if (spec.id === 'none' || spec.parts.length === 0) {
        if (layer && layer.parentNode) layer.parentNode.removeChild(layer)
        return
      }
      const ns = 'http://www.w3.org/2000/svg'
      if (!layer) {
        layer = document.createElementNS(ns, 'g')
        layer.setAttribute('class', 'fm-bot-outfit-g')
        layer.setAttribute('pointer-events', 'none')
      }
      // 装扮盖在头部之上、但必须排在眼睛之前，避免帽檐/刘海把眼睛和瞳孔遮住。
      const eyeGroups = typeof faceEl.querySelectorAll === 'function' ? faceEl.querySelectorAll('.bwf-eye-group') : null
      let eyeAnchor = eyeGroups && eyeGroups.length > 0 ? eyeGroups[0] : null
      while (eyeAnchor && eyeAnchor.parentNode && eyeAnchor.parentNode !== host) eyeAnchor = eyeAnchor.parentNode
      if (eyeAnchor && eyeAnchor.parentNode === host) {
        if (layer.parentNode !== host || layer.nextSibling !== eyeAnchor) host.insertBefore(layer, eyeAnchor)
      } else if (layer.parentNode !== host) {
        host.appendChild(layer)
      }
      layer.setAttribute('data-outfit', spec.id)
      layer.setAttribute('transform', 'translate(-50 -50)')
      while (layer.firstChild) layer.removeChild(layer.firstChild)
      for (const part of spec.parts) {
        const node = document.createElementNS(ns, part.tag)
        for (const [name, value] of Object.entries(part.attrs)) {
          if (value === undefined || value === null) continue
          const attr = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
          node.setAttribute(attr, String(value))
        }
        layer.appendChild(node)
      }
    }

    function botFaceDefaultPrefs() {
      return { ...BOT_FACE_DEFAULT }
    }

    function botFaceResolveAppearance(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      // 细节表情默认关闭：旧版偏好没有 detailRev 时按关闭处理，用户手动打开后才显示瞳孔与嘴型。
      const detailReady = value.detailRev === BOT_FACE_DETAIL_REV
      const detail = detailReady && value.detail === true
      return {
        shape: botFaceNormalizeShape(value.shape),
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
        drag: value.drag !== false,
        ...yuanSoundPrefs(value),
        liquid: value.liquid === true,
        react: value.react !== false,
        finish: value.finish === 'flat' ? 'flat' : 'soft',
        detail,
        detailMode: detailReady ? botFaceNormalizeDetailMode(value.detailMode, detail) : 'none',
        ink: botFaceNormalizeInk(value.ink),
        pupil: botFaceNormalizePupil(value.pupil),
        pupilColor: botFaceNormalizePupilColor(value.pupilColor),
        morph: botFaceNormalizeMorph(value.morph),
        faceAct: botFaceNormalizeFaceAct(value.faceAct),
        bubble: value.bubble !== false,
        bubbleAuto: value.bubbleAuto !== false,
        bubbleDodge: value.bubbleDodge !== false,
        bubbleMood: botFaceNormalizeMood(value.bubbleMood),
        bubbleModel: botFaceNormalizeBubbleModel(value.bubbleModel),
        bubbleStyle: botFaceNormalizeBubbleStyle(value.bubbleStyle),
        bubblePos: botFaceNormalizeBubblePos(value.bubblePos),
        bubbleSize: botFaceNormalizeBubbleSize(value.bubbleSize),
        bubbleTempo: botFaceNormalizeBubbleTempo(value.bubbleTempo),
        outfit: botFaceNormalizeOutfit(value.outfit),
        aiCall: value.aiCall === true,
        aiOutfit: value.aiOutfit === true,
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

    // AI 调用小元时的表情反应映射（仅一次性表演，不改当前记忆状态）。
    const BOT_FACE_AI_REACTIONS = {
      happy: 'bounce', joy: 'bounce', excited: 'boing', love: 'bounce', shy: 'blink',
      surprised: 'pop', curious: 'nod', thinking: 'nod', focus: 'nod', sleepy: 'boing',
      sad: 'shake', worried: 'shake', smug: 'blink', confused: 'shake', content: 'nod', relieved: 'bounce',
    }

    function BotFace(props) {
      const [globalUi] = useGlobalUiPrefs()
      const overrideAppearance = props?.appearance !== null && typeof props?.appearance === 'object' ? props.appearance : null
      const appearance = botFaceResolveAppearance({
        ...(globalUi?.bot ?? {}),
        ...(overrideAppearance ?? {}),
      })
      const state = typeof props?.state === 'string' && BOT_FACE_STATE_MAP[props.state] ? props.state : 'idle'
      const aiAction = props?.aiAction !== null && typeof props?.aiAction === 'object' ? props.aiAction : null
      const aiActionId = typeof aiAction?.id === 'string' ? aiAction.id : ''
      const rawSize = Number(props?.size)
      const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 24
      const variant = typeof props?.variant === 'string' && props.variant !== '' ? props.variant : 'inline'
      const [lessMotion, setLessMotion] = useState(yuanReducedMotion)
      useEffect(() => {
        if (typeof window === 'undefined') return undefined
        const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
        const change = () => setLessMotion(media?.matches === true)
        media?.addEventListener?.('change', change)
        return () => media?.removeEventListener?.('change', change)
      }, [])
      const animate = appearance.animate !== false && !lessMotion
      const follow = animate && props?.follow !== false && appearance.follow !== false
      const poke = appearance.poke !== false
      const react = animate && appearance.react !== false
      const nap = appearance.nap !== false && animate && (state === 'idle' || state === 'empty' || state === 'missing' || state === 'reading' || state === 'attention' || state === 'noResults')
      const smart = animate && props?.smart !== false && BOT_FACE_SMART_VARIANTS.has(variant)
      const customColor = typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color) ? appearance.color : ''
      const shapeId = appearance.shape
      const bubbleEnabled = appearance.bubble !== false && props?.bubble !== false && BOT_FACE_BUBBLE_VARIANTS.has(variant)
      const faceDetail = appearance.detail === true
      const detailMode = faceDetail ? appearance.detailMode : 'none'
      const pupilsOn = faceDetail && detailMode !== 'mouth' && detailMode !== 'none'
      const mouthOn = faceDetail && detailMode !== 'eyes' && detailMode !== 'none'
      const morphLevel = appearance.morph
      const inkColor = botFaceInkColor(appearance.ink, appearance.color, state)
      const bubblePosPref = appearance.bubblePos
      const bubbleStyle = appearance.bubbleStyle
      const bubbleSize = appearance.bubbleSize
      const bubbleTempo = appearance.bubbleTempo
      const bubbleAutoEnabled = appearance.bubbleAuto !== false
      const bubbleDodgeEnabled = appearance.bubbleDodge !== false
      const faceAct = appearance.faceAct
      const bubblePortal = props?.bubblePortal || null
      const bubbleMood = appearance.bubbleMood
      const bubbleModelPref = appearance.bubbleModel
      const yuanMemory = useRef({})
      const bubbleLang = botFaceBubbleLang()
      const info = BOT_FACE_STATE_MAP[state] || BOT_FACE_STATE_MAP.idle
      const infoRef = useRef(info)
      infoRef.current = info
      const hostRef = useRef(null)
      const faceRef = useRef(null)
      const morphRef = useRef(morphLevel)
      morphRef.current = morphLevel
      const prevStateRef = useRef(null)
      const prevBubbleStateRef = useRef(null)
      const prevBubbleMoodRef = useRef(bubbleMood)
      const sleepingRef = useRef(false)
      const wakeFaceRef = useRef(null)
      const pokeRef = useRef({ times: [], timer: null })
      const dragRef = useRef({ active: false, moved: false, pointerId: null, startX: 0, startY: 0 })
      const suppressPokeRef = useRef(false)
      const reactionTimerRef = useRef(null)
      const aiOutfitTimerRef = useRef(null)
      const aiEmoteTimerRef = useRef(null)
      const aiEmoteUntilRef = useRef(0)
      const [aiOutfit, setAiOutfit] = useState('')
      const triggerReaction = (name) => {
        const face = faceRef.current
        const host = hostRef.current
        if (!face || !react || !botFaceCanAnimate(host) || typeof name !== 'string' || name === '') return
        try { face.react(name) } catch { /* 反应名兼容保护 */ }
        if (!host || !animate || !botFaceCanAnimate(host)) return
        try {
          host.setAttribute('data-bot-react', name)
          if (reactionTimerRef.current !== null) clearTimeout(reactionTimerRef.current)
          reactionTimerRef.current = setTimeout(() => {
            reactionTimerRef.current = null
            try { host.removeAttribute('data-bot-react') } catch { /* 忽略 */ }
          }, 920)
          if (reactionTimerRef.current !== null && typeof reactionTimerRef.current === 'object' && typeof reactionTimerRef.current.unref === 'function') reactionTimerRef.current.unref()
        } catch { /* 形变反应失败不影响小脸 */ }
      }
      const [bubble, setBubble] = useState(null)
      const [bubblePos, setBubblePos] = useState(null)
      const readBubblePos = () => {
        const host = hostRef.current
        const rect = host && typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null
        const vw = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 1280
        const vh = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 800
        return botFaceBubblePlacement(rect, bubbleConfigRef.current.pos, vw, vh)
      }
      const bubbleTimersRef = useRef({ hide: null, exit: null, talk: null })
      const bubbleIdRef = useRef(0)
      const bubbleRef = useRef(null)
      bubbleRef.current = bubble
      const bubbleHoverRef = useRef(false)
      const bubbleHideAtRef = useRef(0)
      const bubbleRemainingRef = useRef(0)
      const bubbleElRef = useRef(null)
      const bubbleConfigRef = useRef({ enabled: bubbleEnabled, mood: bubbleMood, model: bubbleModelPref, lang: bubbleLang, pos: bubblePosPref, style: bubbleStyle, size: bubbleSize, tempo: bubbleTempo, dodge: bubbleDodgeEnabled })
      bubbleConfigRef.current = { enabled: bubbleEnabled, mood: bubbleMood, model: bubbleModelPref, lang: bubbleLang, pos: bubblePosPref, style: bubbleStyle, size: bubbleSize, tempo: bubbleTempo, dodge: bubbleDodgeEnabled }

      useEffect(() => {
        if (!bubblePortal || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const update = () => {
          const current = bubbleRef.current
          if (!current || current.exiting) return
          const next = readBubblePos()
          if (next) setBubblePos(next)
        }
        update()
        window.addEventListener('resize', update)
        window.addEventListener('scroll', update, true)
        return () => {
          window.removeEventListener('resize', update)
          window.removeEventListener('scroll', update, true)
        }
      }, [bubblePortal, bubblePosPref, bubbleStyle, bubbleSize])

      // 气泡微微躲避鼠标：指针靠近气泡时向反方向轻推最多 7.5px，离开后回弹；位置由 CSS 变量叠加，
      // 不破坏 Portal 定位与四向尾巴布局，并受“减少动态效果”与个性化开关控制。
      useEffect(() => {
        const el = bubbleElRef.current
        if (!bubble || !bubbleDodgeEnabled || !el || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        let raf = null
        let curX = 0
        let curY = 0
        let mx = null
        let my = null
        let disposed = false
        const tick = () => {
          raf = null
          if (disposed || el.isConnected === false) return
          let tx = 0
          let ty = 0
          if (mx !== null && my !== null && botFaceCanAnimate(el)) {
            const rect = el.getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0) {
              const cx = rect.left + rect.width / 2 - curX
              const cy = rect.top + rect.height / 2 - curY
              const dx = cx - mx
              const dy = cy - my
              const dist = Math.hypot(dx, dy)
              const radius = Math.max(rect.width, rect.height) / 2 + 86
              if (dist > 0.5 && dist < radius) {
                const k = 1 - dist / radius
                const ease = k * k * (3 - 2 * k)
                const amp = 7.5
                tx = (dx / dist) * amp * ease
                ty = (dy / dist) * amp * ease
              } else {
                mx = null
                my = null
              }
            }
          }
          curX += (tx - curX) * 0.24
          curY += (ty - curY) * 0.24
          const settled = Math.abs(tx - curX) < 0.04 && Math.abs(ty - curY) < 0.04
          if (settled) {
            curX = tx
            curY = ty
          }
          try {
            el.style.setProperty('--fm-bubble-dodge-x', `${curX.toFixed(2)}px`)
            el.style.setProperty('--fm-bubble-dodge-y', `${curY.toFixed(2)}px`)
          } catch { /* 样式写入失败忽略 */ }
          if (!settled && raf === null) raf = requestAnimationFrame(tick)
        }
        const schedule = () => {
          if (raf === null && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick)
        }
        const onMove = (event) => {
          if (!event || typeof event.clientX !== 'number') return
          mx = event.clientX
          my = event.clientY
          schedule()
        }
        const onLeave = () => {
          mx = null
          my = null
          schedule()
        }
        window.addEventListener('pointermove', onMove, { passive: true })
        window.addEventListener('pointerleave', onLeave, { passive: true })
        window.addEventListener('blur', onLeave)
        return () => {
          disposed = true
          if (raf !== null && typeof cancelAnimationFrame === 'function') {
            try { cancelAnimationFrame(raf) } catch { /* 忽略 */ }
          }
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerleave', onLeave)
          window.removeEventListener('blur', onLeave)
          try {
            el.style.setProperty('--fm-bubble-dodge-x', '0px')
            el.style.setProperty('--fm-bubble-dodge-y', '0px')
          } catch { /* 忽略 */ }
        }
      }, [bubble?.id, bubbleDodgeEnabled])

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
        if (face && animate && botFaceCanAnimate(hostRef.current) && typeof face.talk === 'function') {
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
            pupils: pupilsOn,
            mouth: mouthOn,
            track: follow,
            blink: animate,
            idle: animate,
          })
        } catch {
          return undefined
        }
        faceRef.current = face
        botFaceApplyMorph(host, infoRef.current.expression, morphRef.current)
        return () => {
          botFaceDestroyPupils(face)
          faceRef.current = null
          try { face.destroy() } catch { /* 宿主销毁阶段忽略 */ }
        }
      }, [follow, animate, pupilsOn, mouthOn])

      // 轮廓造型跟随小脸创建/重建与切换轮廓重新套用；只改头部与裁剪，不重建 face。
      useEffect(() => {
        const svgEl = faceRef.current && faceRef.current.el
        if (svgEl) botFaceApplyShape(svgEl, shapeId)
      }, [shapeId, follow, animate, pupilsOn, mouthOn])

      // 装扮跟随小脸内部动态分组：创建/重建 bbot 小脸或切换装扮后都要重新挂载。
      const outfitId = botFaceNormalizeOutfit(aiOutfit !== '' ? aiOutfit : appearance.outfit)
      useEffect(() => {
        const svgEl = faceRef.current && faceRef.current.el
        if (svgEl) botFaceApplyOutfit(svgEl, outfitId)
      }, [outfitId, follow, animate, pupilsOn, mouthOn])

      useEffect(() => {
        const svgEl = faceRef.current && faceRef.current.el
        if (svgEl && svgEl.style) {
          try { svgEl.style.shapeRendering = bubbleStyle === 'pixel' ? 'crispEdges' : '' } catch { /* 忽略 */ }
        }
        botFaceApplyStyleTexture(faceRef.current, bubbleStyle, inkColor)
        botFaceApplyPupils(faceRef.current, appearance.pupil, appearance.pupilColor)
      }, [appearance.pupil, appearance.pupilColor, appearance.color, inkColor, state, pupilsOn, mouthOn, bubbleStyle])

      useEffect(() => {
        const host = hostRef.current
        if (host) botFaceApplyMorph(host, infoRef.current.expression, morphLevel)
      }, [morphLevel, state])
      // AI 调用小元：只做临时表演，默认关闭；装扮还受独立开关控制，永不写入持久化设置。
      useEffect(() => {
        if (!aiAction || !appearance.aiCall || BOT_FACE_BUSY_STATES.has(state) || ['failed', 'success', 'error'].includes(state)) return undefined
        const action = typeof aiAction.action === 'string' ? aiAction.action : ''
        const raw = Number(aiAction.duration)
        const duration = Number.isFinite(raw) ? Math.max(1500, Math.min(15000, Math.round(raw))) : (action === 'outfit' ? 8000 : (action === 'emote' ? 3200 : 3600))
        if (action === 'say') {
          const line = typeof aiAction.line === 'string' ? aiAction.line.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : ''
          if (line !== '' && bubbleEnabled) showBubbleRef.current(line, { tone: 'ai', duration, source: 'ai-call' })
          return undefined
        }
        if (action === 'emote') {
          const expression = typeof aiAction.expression === 'string' && BOT_FACE_AI_REACTIONS[aiAction.expression] !== undefined ? aiAction.expression : ''
          if (expression === '') return undefined
          const face = faceRef.current
          const host = hostRef.current
          if (face) {
            try { face.setExpression(expression) } catch { /* 忽略 */ }
            try { face.talk(0) } catch { /* 忽略 */ }
            if (host) botFaceApplyMorph(host, expression, morphRef.current)
          }
          if (react) triggerReaction(BOT_FACE_AI_REACTIONS[expression])
          aiEmoteUntilRef.current = Date.now() + duration
          if (aiEmoteTimerRef.current !== null) clearTimeout(aiEmoteTimerRef.current)
          aiEmoteTimerRef.current = setTimeout(() => {
            aiEmoteTimerRef.current = null
            aiEmoteUntilRef.current = 0
            const current = faceRef.current
            if (!current || sleepingRef.current) return
            try { current.setExpression(infoRef.current.expression) } catch { /* 忽略 */ }
            botFaceApplyMorph(hostRef.current, infoRef.current.expression, morphRef.current)
            try { current.talk(0) } catch { /* 忽略 */ }
          }, duration)
          if (aiEmoteTimerRef.current !== null && typeof aiEmoteTimerRef.current === 'object' && typeof aiEmoteTimerRef.current.unref === 'function') aiEmoteTimerRef.current.unref()
          return undefined
        }
        if (action === 'outfit' && appearance.aiOutfit) {
          const outfit = botFaceNormalizeOutfit(aiAction.outfit)
          if (outfit === 'none') return undefined
          setAiOutfit(outfit)
          if (aiOutfitTimerRef.current !== null) clearTimeout(aiOutfitTimerRef.current)
          aiOutfitTimerRef.current = setTimeout(() => {
            aiOutfitTimerRef.current = null
            setAiOutfit('')
          }, duration)
          if (aiOutfitTimerRef.current !== null && typeof aiOutfitTimerRef.current === 'object' && typeof aiOutfitTimerRef.current.unref === 'function') aiOutfitTimerRef.current.unref()
        }
        return undefined
      }, [aiActionId, appearance.aiCall, appearance.aiOutfit])


      useEffect(() => () => {
        const pokeState = pokeRef.current
        if (pokeState.timer !== null) clearTimeout(pokeState.timer)
        pokeState.timer = null
        if (reactionTimerRef.current !== null) clearTimeout(reactionTimerRef.current)
        reactionTimerRef.current = null
        if (aiOutfitTimerRef.current !== null) clearTimeout(aiOutfitTimerRef.current)
        aiOutfitTimerRef.current = null
        if (aiEmoteTimerRef.current !== null) clearTimeout(aiEmoteTimerRef.current)
        aiEmoteTimerRef.current = null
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
          botFaceApplyMorph(host, name, morphRef.current)
        }
        const aiStartExpression = aiAction && appearance.aiCall && aiAction.action === 'emote'
          && typeof aiAction.expression === 'string' && BOT_FACE_AI_REACTIONS[aiAction.expression] !== undefined
          ? aiAction.expression
          : ''
        applyExpression(aiStartExpression || info.expression)
        const prev = prevStateRef.current
        prevStateRef.current = state
        if (prev !== state) yuanObserve(yuanMemory.current, state)
        if (prev !== null && prev !== state && react && info.reaction) triggerReaction(info.reaction)

        let thinkStep = 0
        const actScale = BOT_FACE_ACT_SCALE[faceAct] || 1
        const actCalm = faceAct === 'calm'
        const actPlayful = faceAct === 'playful'
        const reactionPool = BOT_FACE_MICRO_REACTIONS_BY_ACT[faceAct] || BOT_FACE_MICRO_REACTIONS
        const idleThoughtPool = Array.isArray(BOT_FACE_MOOD_THOUGHTS[bubbleMood]) ? BOT_FACE_MOOD_THOUGHTS[bubbleMood] : BOT_FACE_IDLE_THOUGHTS
        const busyThoughtPool = Array.isArray(BOT_FACE_BUSY_THOUGHTS[state]) ? BOT_FACE_BUSY_THOUGHTS[state] : ['thinking', 'focus', 'curious', 'smug']
        const ambientDelay = () => (BOT_FACE_BUSY_STATES.has(state) ? 900 + Math.random() * 850 : 3200 + Math.random() * 2800) * actScale
        const ambientTick = () => {
          ambientTimer = null
          if (disposed) return
          if (sleeping || Date.now() < aiEmoteUntilRef.current || !botFaceCanAnimate(host)) {
            ambientTimer = later(ambientTick, 4500)
            return
          }
          if (BOT_FACE_BUSY_STATES.has(state)) {
            // 忙碌时不是干等：目光在内容区域来回扫、偶尔小嘴微动或换个小表情，像在边看边想。
            thinkStep += 1
            const gaze = BOT_FACE_GAZES[thinkStep % BOT_FACE_GAZES.length]
            try { face.look(gaze[0] * 0.62, gaze[1] * 0.5 + 0.12, 1100) } catch { /* 忽略 */ }
            if (Math.random() < (state === 'writing' ? 0.4 : 0.32) * (actCalm ? 0.65 : actPlayful ? 1.25 : 1)) {
              try { face.talk(0.14 + Math.random() * 0.2, { wide: 0.18, round: 0.55 }) } catch { /* 忽略 */ }
              later(() => { if (!disposed && !sleeping) { try { face.talk(0) } catch { /* 忽略 */ } } }, 220 + Math.random() * 140)
            }
            if (Math.random() < (actCalm ? 0.18 : actPlayful ? 0.52 : 0.32)) {
              const thought = busyThoughtPool[Math.floor(Math.random() * busyThoughtPool.length)]
              if (thought && thought !== info.expression) {
                applyExpression(thought)
                later(() => { if (!disposed && !sleeping) applyExpression(info.expression) }, 620 + Math.random() * 520)
              }
            }
          } else if (BOT_FACE_IDLE_STATES.has(state)) {
            const roll = Math.random()
            const lookAt = actCalm ? 0.72 : actPlayful ? 0.42 : 0.56
            const microAt = actCalm ? 0.87 : actPlayful ? 0.7 : 0.8
            const expressionAt = actCalm ? 0.96 : actPlayful ? 0.985 : 0.95
            if (roll < lookAt) {
              const gaze = BOT_FACE_GAZES[Math.floor(Math.random() * BOT_FACE_GAZES.length)]
              try { face.look(gaze[0], gaze[1], 900 + Math.random() * 500) } catch { /* 忽略 */ }
            } else if (roll < microAt && react) {
              const reaction = reactionPool[Math.floor(Math.random() * reactionPool.length)]
              triggerReaction(reaction)
            } else if (roll < expressionAt) {
              const mood = idleThoughtPool[Math.floor(Math.random() * idleThoughtPool.length)]
              if (mood && mood !== info.expression) {
                applyExpression(mood)
                later(() => { if (!disposed && !sleeping) applyExpression(info.expression) }, 820 + Math.random() * 620)
              }
            }
          }
          ambientTimer = later(ambientTick, ambientDelay())
        }
        if (smart && (BOT_FACE_BUSY_STATES.has(state) || BOT_FACE_IDLE_STATES.has(state))) {
          ambientTimer = later(ambientTick, (BOT_FACE_BUSY_STATES.has(state) ? 850 + Math.random() * 500 : 3200 + Math.random() * 2600) * actScale)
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
          if (wasSleeping) yuanMemory.current.wokeAt = botFaceNow()
          if (wasSleeping && smart && botFaceCanAnimate(host)) {
            try {
              const hr = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null
              if (hr && hr.width > 0 && botFacePointer) {
                const dx = Math.max(-1, Math.min(1, (botFacePointer.x - (hr.left + hr.width / 2)) / 220))
                const dy = Math.max(-1, Math.min(1, (botFacePointer.y - (hr.top + hr.height / 2)) / 180))
                face.look(dx, dy, 700)
              }
            } catch { /* 忽略 */ }
            if (react) triggerReaction('boing')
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
        const unbind = smart || nap ? botFaceBindActivity() : null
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
          unbind?.()
          try { face.talk(0) } catch { /* 忽略 */ }
          sleepingRef.current = false
        }
      }, [state, react, nap, animate, follow, smart, pupilsOn, mouthOn, bubbleMood, faceAct])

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
        if (aiActionId !== '' && !BOT_FACE_BUSY_STATES.has(state) && !['failed', 'error', 'success'].includes(state)) return undefined
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        const config = bubbleConfigRef.current
        const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
        const moodLines = copy.mood[config.mood] || copy.mood.lively
        const stateLines = copy.state[state]
        let timer = null
        const speak = () => {
          if (!bubbleConfigRef.current.enabled) return
          if (config.mood === 'silent') return
          if (state !== 'idle') {
            const line = botFaceStyleLine(config.style, config.lang, state) || botFaceBubblePick(stateLines || moodLines)
            if (line === '') return
            showBubbleRef.current(line, {
              tone: botFaceBubbleTone(state),
              duration: state === 'success' || state === 'saving' ? 3200 : 2800,
              source: 'state',
            })
            return
          }
          if (!bubbleAutoEnabled || sleepingRef.current || !animate || typeof document !== 'undefined' && document.hidden) return
          const line = botFaceStyleLine(config.style, config.lang, 'idle') || botFaceBubblePick(moodLines)
          if (line !== '') showBubbleRef.current(line, { tone: 'soft', duration: 3400, source: 'preset' })
        }
        if (prev === null) timer = armBubbleTimer(speak, state === 'idle' ? 1100 + Math.random() * 600 : 620)
        else if (prev !== state && state !== 'idle') timer = armBubbleTimer(speak, 60)
        else if (moodChanged && state === 'idle' && bubbleMood !== 'silent') timer = armBubbleTimer(speak, 220)
        return () => { if (timer !== null) clearTimeout(timer) }
      }, [state, bubbleEnabled, bubbleMood, bubbleModelPref, bubbleLang, bubbleStyle, smart, bubbleAutoEnabled, animate])

      // Local only. Never wake a sleeping face to speak or send idle requests.
      useEffect(() => {
        if (!bubbleEnabled || !bubbleAutoEnabled || !smart || !animate || bubbleMood === 'silent' || !BOT_FACE_IDLE_STATES.has(state)) return undefined
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        let cancelled = false
        let timer = null
        const host = hostRef.current
        const delayRange = BOT_FACE_BUBBLE_TEMPO[bubbleMood] || BOT_FACE_BUBBLE_TEMPO.lively
        const tempoScale = BOT_FACE_BUBBLE_TEMPO_SCALE[bubbleTempo] || 1
        const schedule = ms => { timer = armBubbleTimer(tick, ms) }
        const tick = () => {
          timer = null
          if (cancelled) return
          const canSpeak = !sleepingRef.current && !bubbleHoverRef.current && !bubbleRef.current
            && botFaceCanAnimate(host) && botFaceNow() - botFaceLastTypingAt > 4200
            && Date.now() - (yuanMemory.current.lastTap ?? -Infinity) > 18000
          if (canSpeak && botFaceBubbleClaim(false)) {
            const config = bubbleConfigRef.current
            const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
            const cue = yuanCue(yuanMemory.current, 'idle', { ...config, tempoScale })
            if (cue) {
              const styleLine = botFaceStyleLine(config.style, config.lang, 'idle')
              const contextual = cue.id !== 'rest' ? cue.line : ''
              const chosen = contextual && styleLine
                ? (Math.random() < 0.5 ? contextual : styleLine)
                : (styleLine || contextual || botFaceBubblePick(copy.mood[config.mood] || copy.mood.lively))
              const line = chosen || botFaceBubblePick(copy.mood[config.mood] || copy.mood.lively)
              if (cue.reaction) triggerReaction(cue.reaction)
              if (line) showBubbleRef.current(line, { tone: 'soft', duration: 3400, source: 'preset' })
            }
          }
          schedule((delayRange[0] + Math.random() * Math.max(1, delayRange[1] - delayRange[0])) * tempoScale)
        }
        schedule(((variant === 'header' || variant === 'header-bar' ? 14000 : 10000) + Math.random() * 4000) * tempoScale)
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [state, bubbleEnabled, bubbleAutoEnabled, bubbleMood, bubbleLang, bubbleStyle, animate, smart, variant, bubbleTempo, react])

      const onPoke = (event) => {
        if (suppressPokeRef.current) {
          suppressPokeRef.current = false
          event?.preventDefault?.()
          event?.stopPropagation?.()
          return
        }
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
          const config = bubbleConfigRef.current
          const busyFace = BOT_FACE_BUSY_STATES.has(state) || ['success', 'failed', 'error'].includes(state) || !!aiActionId
          const cue = yuanCue(yuanMemory.current, 'poke', { ...config, count: pokeCount, busy: busyFace,
            woke: sleepingRef.current || now - (yuanMemory.current.wokeAt ?? -Infinity) < 850 })
          if (cue?.sound) playYuanSound(cue.sound, appearance, true)
          if (pokeState.timer !== null) {
            clearTimeout(pokeState.timer)
            pokeState.timer = null
          }
          if (pokeCount >= 3 && !busyFace && react && botFaceCanAnimate(host)) {
            // 连续戳三次：晕一下，过会儿自己恢复当前状态的表情。
            pokeState.times = []
            try { face.setExpression('dizzy') } catch { /* 忽略 */ }
            botFaceApplyMorph(host, 'dizzy', morphRef.current)
            triggerReaction('jitter')
            try { face.talk(0) } catch { /* 忽略 */ }
            if (typeof setTimeout === 'function') {
              pokeState.timer = setTimeout(() => {
                pokeState.timer = null
                const current = faceRef.current
                if (current && !sleepingRef.current) {
                  try { current.setExpression(infoRef.current.expression) } catch { /* 忽略 */ }
                  botFaceApplyMorph(hostRef.current, infoRef.current.expression, morphRef.current)
                  try { current.talk(0) } catch { /* 忽略 */ }
                }
              }, 1100)
              if (typeof pokeState.timer === 'object' && typeof pokeState.timer.unref === 'function') pokeState.timer.unref()
            }
          } else {
            if (pokeCount >= 3) pokeState.times = []
            if (cue?.reaction && !busyFace) triggerReaction(cue.reaction)
          }
          if (hasDir && animate && !busyFace && botFaceCanAnimate(host)) {
            try { face.look(dx, 0, 520) } catch { /* 忽略 */ }
          }
          if (config.enabled && config.mood !== 'silent' && !busyFace && cue?.line) {
            const stylePoke = ['tap', 'soft', 'dry'].includes(cue.id) ? botFaceStyleLine(config.style, config.lang, 'poke') : ''
            showBubbleRef.current(stylePoke || cue.line, { tone: 'cute', duration: 2900, source: 'poke' })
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
        '--face-ink': inkColor,
        '--face-ring': 'transparent',
      }
      if (customColor) style['--fm-face-color'] = customColor
      const onBubbleClick = (event) => {
        event?.preventDefault?.()
        event?.stopPropagation?.()
        const config = bubbleConfigRef.current
        if (!config.enabled || config.mood === 'silent' || aiActionId || BOT_FACE_BUSY_STATES.has(state)) return
        const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
        const pool = state !== 'idle' && Array.isArray(copy.state[state])
          ? copy.state[state]
          : (copy.mood[config.mood] || copy.poke)
        const local = botFaceStyleLine(config.style, config.lang, state !== 'idle' ? state : 'idle') || botFaceBubblePick(pool.length > 0 ? pool : copy.poke)
        const id = showBubbleRef.current(local, { tone: 'cute', duration: 3800, source: 'click' })
        if (BOT_FACE_IDLE_STATES.has(state) && botFaceBubbleModelActive(config.model) && id !== 0) {
          botFaceBubbleFetchAi(config.model, config.mood, 'poke', config.lang, config.style).then((ai) => {
            if (ai && faceRef.current && bubbleConfigRef.current.enabled && bubbleIdRef.current === id
              && bubbleConfigRef.current.model === config.model && bubbleConfigRef.current.mood === config.mood
              && infoRef.current === info && bubbleRef.current && !bubbleRef.current.exiting) {
              showBubbleRef.current(ai, { tone: 'ai', duration: 4200, source: 'ai' })
            }
          })
        }
      }
      const canDrag = poke && animate && appearance.drag !== false && (variant === 'preview' || variant === 'hero' || variant === 'empty')
      const setPullVars = (host, x, y, angle, sx, sy, rot) => {
        if (!host || !host.style || typeof host.style.setProperty !== 'function') return
        host.style.setProperty('--fm-bot-pull-x', `${x.toFixed(2)}px`)
        host.style.setProperty('--fm-bot-pull-y', `${y.toFixed(2)}px`)
        host.style.setProperty('--fm-bot-pull-angle', `${angle.toFixed(2)}deg`)
        host.style.setProperty('--fm-bot-pull-sx', sx.toFixed(3))
        host.style.setProperty('--fm-bot-pull-sy', sy.toFixed(3))
        host.style.setProperty('--fm-bot-pull-rot', `${rot.toFixed(2)}deg`)
      }
      const onFacePointerDown = (event) => {
        if (!canDrag || !event) return
        if (event.pointerType === 'mouse' && event.button !== 0) return
        const host = hostRef.current
        if (!host) return
        const rect = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null
        const width = rect && Number(rect.width) > 0 ? Number(rect.width) : size
        const height = rect && Number(rect.height) > 0 ? Number(rect.height) : size
        const ox = rect ? Math.max(16, Math.min(84, ((Number(event.clientX) || 0) - Number(rect.left)) / width * 100)) : 50
        const oy = rect ? Math.max(16, Math.min(84, ((Number(event.clientY) || 0) - Number(rect.top)) / height * 100)) : 58
        if (host.style && typeof host.style.setProperty === 'function') {
          host.style.setProperty('--fm-bot-pull-origin-x', `${ox.toFixed(1)}%`)
          host.style.setProperty('--fm-bot-pull-origin-y', `${oy.toFixed(1)}%`)
        }
        dragRef.current = {
          active: true, moved: false, pointerId: event.pointerId ?? null,
          startX: Number(event.clientX) || 0, startY: Number(event.clientY) || 0,
        }
        host.setAttribute('data-bot-dragging', 'true')
        if (typeof host.setPointerCapture === 'function' && event.pointerId !== undefined) {
          try { host.setPointerCapture(event.pointerId) } catch { /* 忽略 */ }
        }
      }
      const onFacePointerMove = (event) => {
        const drag = dragRef.current
        if (!drag.active || !event || (drag.pointerId !== null && event.pointerId !== drag.pointerId)) return
        const host = hostRef.current
        const dx = (Number(event.clientX) || 0) - drag.startX
        const dy = (Number(event.clientY) || 0) - drag.startY
        const dist = Math.hypot(dx, dy)
        if (dist < 3 && !drag.moved) return
        drag.moved = true
        const ux = dx / dist
        const uy = dy / dist
        // 沿鼠标方向连续径向拉伸：不再分别限制 x/y 轴，斜向拉扯和水平/垂直一样平滑。
        const maxPull = Math.max(18, Math.min(34, size * 0.44))
        const pull = maxPull * Math.tanh(dist / (maxPull * 1.12))
        const strain = Math.min(1, dist / Math.max(32, size * 1.15))
        const x = ux * pull
        const y = uy * pull
        const angle = Math.atan2(dy, dx) * 180 / Math.PI
        const elong = Math.min(0.36, strain * 0.22 + Math.tanh(dist / Math.max(24, maxPull)) * 0.11 + Math.sin(strain * Math.PI) * 0.045)
        const squeeze = elong * 0.38
        const rot = Math.max(-7, Math.min(7, ux * strain * 7))
        setPullVars(host, x, y, angle, 1 + elong, 1 - squeeze, rot)
        try { faceRef.current?.look?.(ux * (0.35 + strain * 0.25), uy * (0.3 + strain * 0.25), 180) } catch { /* 忽略 */ }
      }
      const finishFaceDrag = (event) => {
        const drag = dragRef.current
        if (!drag.active) return
        drag.active = false
        const host = hostRef.current
        if (drag.pointerId !== null && host && typeof host.releasePointerCapture === 'function') {
          try { host.releasePointerCapture(drag.pointerId) } catch { /* 忽略 */ }
        }
        if (drag.moved) {
          suppressPokeRef.current = true
          if (typeof setTimeout === 'function') {
            const timer = setTimeout(() => { suppressPokeRef.current = false }, 220)
            if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
          }
          triggerReaction('boing')
        }
        if (host) {
          host.removeAttribute('data-bot-dragging')
          const release = () => setPullVars(host, 0, 0, 0, 1, 1, 0)
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(release)
          else release()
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
        'data-bot-shape': shapeId,
        'data-bot-detail': detailMode,
        'data-bot-ink': appearance.ink,
        'data-bot-pupil': appearance.pupil,
        'data-bot-pupil-color': appearance.pupilColor,
        'data-bot-morph': morphLevel,
        'data-bubble-style': bubbleStyle,
        'data-face-act': faceAct,
        'data-bot-anim': animate ? 'on' : 'off',
        'data-bot-smart': smart ? 'on' : 'off',
        'data-react': react ? 'on' : 'off',
        'data-bot-draggable': canDrag ? 'true' : 'false',
        onPointerDown: onFacePointerDown,
        onPointerMove: onFacePointerMove,
        onPointerUp: finishFaceDrag,
        onPointerCancel: finishFaceDrag,
        onLostPointerCapture: finishFaceDrag,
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
      const bubblePosAttr = bubblePortal
        ? (portalPos?.side || 'left')
        : (bubblePosPref === 'auto' ? ((variant === 'header' || variant === 'header-bar') ? 'bottom' : 'top') : bubblePosPref)
      const portalTranslate = (() => {
        if (!portalPos) return '0px 0px'
        const parts = String(portalPos.translate || '0px 0px').trim().split(/\s+/)
        const tx = parts[0] || '0px'
        const ty = parts[1] || '0px'
        return `calc(${tx} + var(--fm-bubble-dodge-x, 0px)) calc(${ty} + var(--fm-bubble-dodge-y, 0px))`
      })()
      const bubbleNode = bubbleEnabled && bubble
        ? h('span', {
          key: `bubble-${bubble.id}`,
          ref: bubbleElRef,
          className: `fm-bot-bubble fm-bot-bubble-${bubbleStyle}${bubblePortal ? ' fm-bot-bubble-portal' : ''}${bubble.exiting ? ' is-out' : ''}`,
          'data-bot-bubble': '1',
          'data-bubble-style': bubbleStyle,
          'data-bubble-pos': bubblePosAttr,
          'data-bubble-size': bubbleSize,
          'data-tone': bubble.tone,
          'data-mood': bubble.mood,
          'data-source': bubble.source,
          role: variant === 'preview' ? 'status' : 'button',
          tabIndex: variant === 'preview' ? undefined : 0,
          'aria-live': bubble.source === 'state' ? 'polite' : 'off',
          onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') onBubbleClick(event) },
          style: bubblePortal && portalPos
            ? { position: 'fixed', left: `${portalPos.left}px`, top: `${portalPos.top}px`, translate: portalTranslate }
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
        'data-bot-outfit': outfitId,
        'data-bubble-on': bubbleEnabled ? 'on' : 'off',
        'data-bubble-auto': bubbleAutoEnabled ? 'on' : 'off',
        'data-bubble-dodge': bubbleDodgeEnabled ? 'on' : 'off',
        'data-bubble-mood': bubbleMood,
        'data-bubble-style': bubbleStyle,
        'data-bubble-pos': bubblePosPref,
        'data-bubble-size': bubbleSize,
        'data-bubble-tempo': bubbleTempo,
        'data-face-act': faceAct,
      }, hostNode, bubblePortal
        ? (bubbleNode && portalPos ? h(bubblePortal, null, bubbleNode) : null)
        : bubbleNode)
    }