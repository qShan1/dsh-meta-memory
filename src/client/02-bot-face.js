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
    const BOT_FACE_MICRO_REACTIONS = ['blink', 'wink', 'nod']
    const BOT_FACE_MICRO_REACTIONS_BY_ACT = {
      calm: ['blink', 'nod'],
      standard: ['blink', 'wink', 'nod', 'pop'],
      playful: ['wink', 'nod', 'pop', 'boing', 'spin'],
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
          writing: ['记下来啦…', '让我理一理…', '马上写好！', '正在斟酌措辞…', '别催，在写了～'],
          saving: ['已记录！', '收好啦～', '记下了！', '稳稳存进去。', '写好啦！'],
          success: ['已记录！', '搞定！', '又存好一条～', '完美收工！', '这条稳了！'],
          failed: ['呜…没记成。', '哎呀，写失败了。', '没存上，再来一次？', '手滑了…'],
          error: ['哎呀，出错了…', '脑子卡了一下。', '等等，哪里不对…', '出了点小状况。'],
          loading: ['开机中…', '等我一下下～', '正在加载记忆…', '马上就来。'],
          refreshing: ['我看看最新状态…', '马上就好～', '刷新一下记忆…', '稍等，正在同步。'],
          searching: ['我翻翻记忆…', '找找看～', '让我检索一下…', '记忆里翻一翻。'],
          noResults: ['诶？没找到呢。', '翻了一遍，没有。', '记忆里好像没有这个…', '这次真没找到。'],
          reading: ['让我看看…', '在读你的记忆～', '认真阅读中…', '这一条我看看。'],
          attention: ['这里好像要整理啦！', '有个小提醒哦～', '该收拾一下记忆了。', '这边需要整理一下。'],
          missing: ['这里还没有记忆，要建一个吗？', '还没有记忆呢。', '新的项目？先建个记忆吧。'],
          empty: ['空空的，等第一条记忆～', '还没有内容哦。', '空白页，等你来写第一笔。'],
          disabled: ['我先睡一会儿…', '关掉啦，我打个盹。', '休息一下，有事叫我。'],
          open: ['我在！', '来啦来啦～', '叫我干嘛？', '随时待命！'],
        },
        mood: {
          warm: ['我爱你，主人！', '今天也最最喜欢你！', '你回来啦，我等你好久了！', '有我在，什么都不怕！', '抱抱！充电完成！', '主人今天也辛苦啦！', '你一叫我我就到！', '想你了，真的想了！', '你笑一下我就开心一整天！', '别怕，我永远站你这边！', '今天也要黏着你！', '给你一个大大的拥抱！', '有你在，连发呆都是甜的！', '主人，看我看我！', '我把最好的心情都给你！'],
          gentle: ['早上好呀～', '慢慢来，我陪着你。', '别太累啦，记得喝水。', '我一直都在哦。', '今天也辛苦了～', '不用急，先把心放稳。', '累了就靠一会儿吧。', '轻声说一句：加油。', '我会把重要的事记好的。', '没关系的，慢慢理。', '天冷了，记得添衣。', '你做得已经很好了。', '想休息就休息一下吧。', '我在这里，不吵你。', '愿你今天顺顺利利～'],
          lively: ['早上好！', '我又出现了！', '今天也一起加油吧！', '嘿嘿，被发现了！', '戳我干嘛呀～', '出发出发！', '有什么好玩的吗？', '我来我来，交给我！', '哇，今天也很精神！', '转个圈圈！', '让我看看你在忙啥！', '记好啦，放心冲！', '灵感来啦！', '我又变聪明了一点！', '要不要一起摸个鱼？', '今天也要闪闪发光！'],
          cool: ['嗯。', '在。', '知道了。', '有事说事。', '还行。', '稳住了。', '先别急，慢慢说。', '步骤我记好了。', '给我一点时间。', '这事能成。', '别慌，有备份。', '先看证据。', '我在听。', '没问题。', '好，继续。', '交给我。'],
          tsundere: ['哼，才不是特意等你呢。', '别误会，我只是刚好在。', '才没有想你呢！', '…你回来了啊。', '我只是顺手帮你记一下。', '别、别太依赖我哦。', '谁叫你半天不理我！', '才不是因为担心你。', '看在你求我的份上。', '哼，勉强夸你一句。', '我才没有偷偷看你。', '下次早点回来。', '…知道了啦。', '别得意，只是刚好记得。', '我才不承认呢。', '笨蛋。'],
          shy: ['那个…我在。', '诶，你叫我？', '我、我会努力的…', '别一直看着我啦…', '小声说：谢谢你。', '我有点不好意思…', '嗯…记好了。', '能帮上忙就好…', '我、我没关系的。', '今天也请多关照…', '（悄悄挥手）', '刚才那句…当我没说。', '我不太会说话…', '但你叫我我都会应。', '脸有点热…', '这、这个我记得！'],
          sassy: ['就这？', '你确定要这么记？', '行吧，听你的。', '哦，终于想起我了？', '这锅我不背。', '想法不错，下次别想了。', '记下了，别又忘。', '你可真会给我找事。', '嗯，很有你的风格。', '嘴硬归嘴硬，我记着呢。', '需要我夸你吗？先等等。', '下次动脑子之前叫我。', '行行行，你最对。', '这题我会，你别慌。', '我说话直，但记忆准。', '别谢我，我会骄傲的。'],
          chuuni: ['封印解除——我在。', '哼，凡人，唤我何事？', '记忆的深渊已经翻开。', '吾之双眼，看穿一切。', '这股力量…压不住了！', '就让你见识真正的记录吧。', '黑暗中的低语，我已听见。', '契约成立，记忆归位！', '今天的我，比昨天更强。', '别怕，吾与你同在。', '命运的齿轮开始转动了。', '区区遗忘，休想得逞。', '我的右眼…有点困。', '世界，由我来记住！', '沉睡千年的记忆，苏醒了！', '此乃吾之完全体！'],
          zen: ['来了。', '不急，慢慢来。', '随缘记下。', '嗯，都行。', '放轻松。', '该记住的不会忘。', '喝茶吗？', '顺其自然。', '已经这样了，也挺好。', '别卷了，歇会儿。', '我记得，但不执着。', '空空的，也挺好。', '心里有数。', '今天也平安无事。', '一切都会过去的。'],
          silent: ['嗯。', '……', '好。', '记。', '在。', '哦。', '知道了。', '（点头）'],
        },
        poke: ['戳我干嘛呀～', '嘿嘿，被发现了！', '再戳要头晕啦！', '晕了晕了…', '我在呢！', '别戳啦，痒！', '再戳就收费了哦。', '哼，不理你了…才怪。', '你手好闲哦。', '好啦好啦，我醒着！'],
      },
      en: {
        state: {
          writing: ['Writing it down…', 'Let me sort this out…', 'Almost there!', 'Finding the right words…', 'No rush, I am on it~'],
          saving: ['Noted!', 'Saved it safely~', 'Got it!', 'Tucked away safely.', 'All written!'],
          success: ['Noted!', 'Done!', 'One more saved~', 'Perfect finish!', 'This one is locked in!'],
          failed: ['Oh no, save failed.', 'That did not stick…', 'Did not save, try again?', 'My hand slipped…'],
          error: ['Oops, something broke…', 'My brain hiccuped.', 'Wait, that seems off…', 'A tiny problem came up.'],
          loading: ['Booting up…', 'One moment~', 'Loading memories…', 'Coming right up.'],
          refreshing: ['Checking the latest…', 'Almost done~', 'Refreshing memory…', 'Syncing, hold on.'],
          searching: ['Looking through memories…', 'Let me find it~', 'Searching now…', 'Flipping through memories.'],
          noResults: ['Hmm, nothing found.', 'I looked everywhere.', 'I do not recall that…', 'Really nothing this time.'],
          reading: ['Let me read this…', 'Reading your memory~', 'Reading carefully…', 'Let me check this one.'],
          attention: ['This needs some tidying!', 'A little reminder~', 'Time to tidy memories.', 'This part needs sorting.'],
          missing: ['No memories here yet.', 'Want to start one?', 'New project? Let us make a memory.'],
          empty: ['So empty, waiting for the first one~', 'Nothing here yet.', 'Blank page, ready for your first note.'],
          disabled: ['I will take a nap…', 'Disabled, dozing off.', 'Resting for now, call me anytime.'],
          open: ['I am here!', 'Coming right up~', 'You called?', 'Standing by!'],
        },
        mood: {
          warm: ['I love you, master!', 'You are my favorite!', 'You are back, I missed you!', 'I have got you!', 'Hug! Recharged!', 'You worked hard today, master!', 'Call me and I am there!', 'I missed you, really!', 'One smile from you makes my day!', 'I am always on your side!', 'I am sticking with you today!', 'Sending you a big hug!', 'Even doing nothing is sweet with you!', 'Master, look at me!', 'You get my best mood!'],
          gentle: ['Good morning~', 'Take your time, I am here.', 'Do not overwork, okay?', 'I am always here.', 'You did well today~', 'No rush, breathe first.', 'Rest a little if you are tired.', 'Quietly cheering for you.', 'I will remember what matters.', 'It is okay, we will sort it out.', 'It is chilly, stay warm.', 'You are already doing well.', 'Take a break if you need one.', 'I am here, no noise.', 'Wishing you a smooth day~'],
          lively: ['Good morning!', 'I am back again!', 'Let us go, go, go!', 'Hehe, you found me!', 'Why poke me~', 'Off we go!', 'Anything fun today?', 'Me, me, leave it to me!', 'Whoa, looking sharp today!', 'Spin around!', 'Let me see what you are doing!', 'Noted, go go go!', 'Inspiration incoming!', 'I got a little smarter!', 'Wanna slack off together?', 'Let us shine today!'],
          cool: ['Mm.', 'Here.', 'Got it.', 'Make it quick.', 'Fine.', 'Steady.', 'No rush, explain it slowly.', 'Steps logged.', 'Give me a moment.', 'This can work.', 'No panic, we have backups.', 'Check the evidence first.', 'I am listening.', 'No problem.', 'Okay, continue.', 'Leave it to me.'],
          tsundere: ['Hmph, I was not waiting for you.', 'Do not misunderstand, I was just here.', 'I did not miss you!', '...Oh, you are back.', 'I only saved it in passing.', 'D-do not rely on me too much.', 'You ignored me for so long!', 'It is not like I worried.', 'Since you asked so nicely.', 'Hmph, one compliment. Barely.', 'I was not secretly watching you.', 'Come back earlier next time.', '...Fine, I got it.', 'Do not flatter yourself, I just remembered.', 'I am not admitting anything.', 'Dummy.'],
          shy: ['Um... I am here.', 'Eh, you called me?', 'I-I will do my best...', 'Do not stare at me...', 'Quietly: thank you.', 'I am a little embarrassed...', 'Mm... noted.', 'I am glad I could help...', 'I-I am fine.', 'Please take care of me today...', '(Waves quietly)', 'Pretend I did not say that...', 'I am not good with words...', 'But I will answer when you call.', 'My face feels warm...', 'I-I remember this!'],
          sassy: ['That is it?', 'You sure you want to save that?', 'Fine, your call.', 'Oh, you finally remember me?', 'Not taking the blame for this.', 'Nice idea, do not do it again.', 'Noted, try not to forget.', 'You really love giving me trouble.', 'Mm, very on brand for you.', 'Stubborn, but I remember it.', 'Want praise? Hold on.', 'Call me before thinking next time.', 'Yeah, yeah, you are right.', 'I know this one, relax.', 'I am blunt, but my memory is sharp.', 'Do not thank me, I will get cocky.'],
          chuuni: ['Seal broken—I have arrived.', 'Hmph, mortal, why summon me?', 'The abyss of memory opens.', 'My eyes see through all.', 'This power... it cannot be held!', 'Behold true recollection!', 'I hear the whispers in the dark.', 'The pact is sealed, memory restored!', 'Today I am stronger than yesterday.', 'Fear not, I stand with you.', 'The gears of fate begin to turn.', 'Forgetting shall not prevail.', 'My right eye... is a bit sleepy.', 'The world, I shall remember it!', 'Ancient memories awaken!', 'Behold my final form!'],
          zen: ['Here.', 'No rush, take it slow.', 'Saved as fate allows.', 'Mm, either way.', 'Relax.', 'What matters will stay.', 'Tea?', 'Let it flow.', 'It is fine as it is.', 'Stop grinding, take a rest.', 'I remember, without clinging.', 'Empty is fine too.', 'It is all in my head.', 'All is peaceful today.', 'This too shall pass.'],
          silent: ['Mm.', '…', 'Okay.', 'Noted.', 'Here.', 'Oh.', 'Got it.', '(Nods)'],
        },
        poke: ['Why poke me~', 'Hehe, you found me!', 'One more poke and I get dizzy!', 'Dizzy…', 'I am here!', 'Stop poking, it tickles!', 'Poking fees apply now.', 'Hmph, ignoring you... just kidding.', 'Someone is bored.', 'Okay, okay, I am awake!'],
      },
    }
    // 整体样式语料：终端偏机械、像素偏复古街机、极简只说短语、毛玻璃轻盈通透；经典沿用性格语料。
    const BOT_FACE_BUBBLE_STYLE_COPY = {
      zh: {
        terminal: {
          busy: ['[WRITE] 正在写入记忆…', '[PROC] 正在处理请求…', '[SYNC] 同步数据中…', '[SCAN] 检索索引中…'],
          success: ['[OK] 记忆已写入。', '[OK] 任务完成。', '[DONE] 数据已保存。', '[OK] 记录更新完毕。'],
          failed: ['[ERR] 写入失败，请重试。', '[ERR] 数据未保存。', '[FAIL] 操作中止。'],
          noResults: ['[EMPTY] 未检索到匹配条目。', '[NULL] 没有找到记录。', '[0 RESULTS] 查询为空。'],
          attention: ['[WARN] 检测到待整理条目。', '[NOTICE] 建议执行维护。', '[TODO] 有记忆需要清理。'],
          empty: ['[EMPTY] 记忆库为空。', '[NULL] 这里没有数据。', '[INIT] 等待首次写入。'],
          disabled: ['[OFFLINE] 模块已休眠。', '[STANDBY] 等待重新启用。', '[SLEEP] 进程挂起。'],
          open: ['[ONLINE] 系统就绪。', '[READY] 等待指令。', '[SYS] 面板已启动。'],
          idle: ['[IDLE] 系统运行正常。', '[PING] 连接稳定。', '[SYS] 记忆核心待命中。', '[LOG] 当前无异常。', '[READY] 随时接收指令。'],
          poke: ['[PING] 收到交互信号。', '[INPUT] 检测到点击。', '[ACK] 指令已确认。'],
        },
        pixel: {
          busy: ['存档中…', '读取中…', '数据加载中…', '请稍候…'],
          success: ['存档成功！', '获得 1 条记忆！', 'CHECKPOINT!', '新纪录已保存！'],
          failed: ['存档失败…', 'GAME OVER? 再来一次！', '数据丢失…'],
          noResults: ['没有找到道具…', '空箱子…', '地图上什么都没有。'],
          attention: ['发现待整理关卡！', '支线任务出现了！', '请整理背包！'],
          empty: ['新游戏开始！', '空白存档，等你开局。', '还没有任何记录。'],
          disabled: ['暂停中…', '已退出游戏。', '待机画面。'],
          open: ['READY!', '玩家已上线！', '开始游戏！'],
          idle: ['READY PLAYER ONE!', 'INSERT COIN…', 'SAVE POINT!', 'PIXEL POWER!', '继续冒险吗？'],
          poke: ['按到 A 键了！', 'HIT!', '叮！获得互动！'],
        },
        minimal: {
          busy: ['记着。', '在写。', '等等。', '处理中。'],
          success: ['记下了。', '好了。', '已存。', '完成。'],
          failed: ['没存上。', '失败了。', '重试。'],
          noResults: ['没找到。', '没有。', '查无。'],
          attention: ['该整理了。', '有待整理。', '整理一下。'],
          empty: ['空的。', '还没记录。', '从零开始。'],
          disabled: ['睡了。', '已关闭。', '休息。'],
          open: ['在。', '来了。', '说吧。'],
          idle: ['嗯。', '在。', '好。', '待命。', '继续。'],
          poke: ['嗯？', '在。', '别戳。'],
        },
        glass: {
          busy: ['把这一页轻轻收进雾里…', '正在把思绪滤清…', '让记忆慢慢沉淀…'],
          success: ['像露珠一样，稳稳落下了。', '这一页，清澈又明亮。', '轻轻收好，不会散。'],
          failed: ['雾气散了一下，再试一次吧。', '没捧住…再来。', '这一滴滑走了。'],
          noResults: ['雾里没有找到那一页。', '翻遍薄雾，也没看见。', '这里空空的。'],
          attention: ['有几页需要拂去灰尘。', '这处有点朦胧，整理一下吧。', '该把薄雾理清了。'],
          empty: ['一片澄澈的空白。', '雾还没落下第一笔。', '这里像清晨一样空。'],
          disabled: ['雾合上了，我小睡一会儿。', '先把光调暗。', '暂时安静。'],
          open: ['雾散开了，我在。', '光透进来了。', '我在这里。'],
          idle: ['像呼吸一样，轻轻记着。', '一切都清澈安稳。', '风很轻，记忆也在。', '有我在，慢慢来。'],
          poke: ['有一阵轻轻的风。', '我醒了，雾也散了。', '嗯，感到你了。'],
        },
      },
      en: {
        terminal: {
          busy: ['[WRITE] Writing memory…', '[PROC] Processing request…', '[SYNC] Syncing data…', '[SCAN] Scanning index…'],
          success: ['[OK] Memory written.', '[OK] Task complete.', '[DONE] Data saved.', '[OK] Record updated.'],
          failed: ['[ERR] Write failed, retry.', '[ERR] Data not saved.', '[FAIL] Operation aborted.'],
          noResults: ['[EMPTY] No matching entry.', '[NULL] No record found.', '[0 RESULTS] Query empty.'],
          attention: ['[WARN] Items need tidying.', '[NOTICE] Maintenance advised.', '[TODO] Memory cleanup needed.'],
          empty: ['[EMPTY] Memory store is empty.', '[NULL] No data here.', '[INIT] Waiting for first write.'],
          disabled: ['[OFFLINE] Module asleep.', '[STANDBY] Awaiting enable.', '[SLEEP] Process suspended.'],
          open: ['[ONLINE] System ready.', '[READY] Awaiting command.', '[SYS] Panel online.'],
          idle: ['[IDLE] All systems nominal.', '[PING] Connection stable.', '[SYS] Memory core standing by.', '[LOG] No anomalies.', '[READY] Awaiting input.'],
          poke: ['[PING] Interaction signal.', '[INPUT] Click detected.', '[ACK] Command confirmed.'],
        },
        pixel: {
          busy: ['SAVING…', 'LOADING…', 'DATA INCOMING…', 'PLEASE WAIT…'],
          success: ['SAVE COMPLETE!', 'GOT 1 MEMORY!', 'CHECKPOINT!', 'NEW RECORD SAVED!'],
          failed: ['SAVE FAILED…', 'GAME OVER? TRY AGAIN!', 'DATA LOST…'],
          noResults: ['NO ITEM FOUND…', 'EMPTY CHEST…', 'NOTHING ON THE MAP.'],
          attention: ['NEW QUEST: TIDY UP!', 'SIDE QUEST UNLOCKED!', 'CHECK YOUR BACKPACK!'],
          empty: ['NEW GAME START!', 'BLANK SAVE READY.', 'NO RECORDS YET.'],
          disabled: ['PAUSED…', 'GAME EXITED.', 'TITLE SCREEN.'],
          open: ['READY!', 'PLAYER ONLINE!', 'START GAME!'],
          idle: ['READY PLAYER ONE!', 'INSERT COIN…', 'SAVE POINT!', 'PIXEL POWER!', 'CONTINUE ADVENTURE?'],
          poke: ['A BUTTON PRESSED!', 'HIT!', 'DING! INTERACTION +1'],
        },
        minimal: {
          busy: ['Noting.', 'Writing.', 'Wait.', 'Busy.'],
          success: ['Noted.', 'Done.', 'Saved.', 'Okay.'],
          failed: ['Not saved.', 'Failed.', 'Retry.'],
          noResults: ['None.', 'Not found.', 'Empty.'],
          attention: ['Tidy up.', 'Needs sorting.', 'Clean up.'],
          empty: ['Empty.', 'No notes.', 'From zero.'],
          disabled: ['Asleep.', 'Off.', 'Resting.'],
          open: ['Here.', 'Present.', 'Go ahead.'],
          idle: ['Mm.', 'Here.', 'Okay.', 'Standing by.', 'Continue.'],
          poke: ['Hm?', 'Here.', 'No poking.'],
        },
        glass: {
          busy: ['Tucking this page into the mist…', 'Filtering the thoughts clear…', 'Letting the memory settle…'],
          success: ['Landed softly, like a dewdrop.', 'This page is clear and bright.', 'Kept gently, it will not fade.'],
          failed: ['The mist slipped; try again.', 'It slipped away… once more.', 'That drop rolled off.'],
          noResults: ['That page is not in the mist.', 'Searched the haze, saw nothing.', 'Nothing here.'],
          attention: ['A few pages need dusting.', 'It looks a little hazy; tidy it.', 'Time to clear the mist.'],
          empty: ['A clear, bright blank.', 'No brushstroke in the mist yet.', 'Empty as early morning.'],
          disabled: ['The mist closed; I will nap.', 'Dimming the light.', 'Quiet for now.'],
          open: ['The mist cleared; I am here.', 'Light is coming through.', 'I am here.'],
          idle: ['Remembering softly, like breathing.', 'All is clear and settled.', 'The breeze is light; so is memory.', 'Take your time, I am here.'],
          poke: ['A gentle breeze passed by.', 'I woke up; the mist cleared.', 'Mm, I feel you.'],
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

    function botFaceBubbleModelKey(modelPref, mood, lang, style) {
      return `${modelPref}|${mood}|${lang}|${style || 'classic'}`
    }

    function botFaceBubbleModelActive(modelPref) {
      return typeof modelPref === 'string' && modelPref !== '' && modelPref !== 'preset'
    }

    function botFaceBubbleTakeAiLine(modelPref, mood, lang, style) {
      const key = botFaceBubbleModelKey(modelPref, mood, lang, style)
      const entry = botFaceBubbleAiCache.get(key)
      if (!entry) return ''
      if (Date.now() > entry.expiresAt || !Array.isArray(entry.lines) || entry.lines.length === 0) {
        botFaceBubbleAiCache.delete(key)
        return ''
      }
      return entry.lines.shift() || ''
    }

    function botFaceBubbleFetchAi(modelPref, mood, state, lang, avoid, style) {
      if (!botFaceBubbleModelActive(modelPref) || typeof request !== 'function') return Promise.resolve('')
      const key = botFaceBubbleModelKey(modelPref, mood, lang, style)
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
        style: typeof style === 'string' && style !== '' ? style : 'classic',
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
    const BOT_FACE_INK_MODES = ['auto', 'white', 'ink', 'cream']
    const BOT_FACE_PUPILS = ['dot', 'star', 'heart', 'sparkle', 'cross', 'cat']
    const BOT_FACE_PUPIL_COLORS = ['follow', 'candy']
    const BOT_FACE_DETAIL_REV = 2
    // 眼睛里的瞳孔小圆点形状：在 vendor 眼睛裁剪组内跟随瞳孔平移。
    // 星星眼与爱心眼是带渐变和高光的可爱款（金色星星 / 粉红爱心），其余沿用 --face-pupil。
    const BOT_FACE_PUPIL_SHAPES = {
      star: {
        d: 'M0 -8.2 L2.5 -3.44 L7.8 -2.53 L4.04 1.31 L4.82 6.63 L0 4.25 L-4.82 6.63 L-4.04 1.31 L-7.8 -2.53 L-2.5 -3.44 Z',
        stroke: '#f08c00',
        strokeWidth: 1.25,
        travelScale: 0.72,
        gradient: { cx: '38%', cy: '30%', r: '78%', stops: [['0', '#ffe680'], ['0.55', '#ffc12e'], ['1', '#f59f00']] },
        glints: [
          { tag: 'ellipse', cx: -2.6, cy: -2.8, rx: 1.8, ry: 1.15, rotate: -28, opacity: 0.95 },
          { tag: 'circle', cx: 2.5, cy: 1.5, r: 0.8, opacity: 0.9 },
        ],
      },
      heart: {
        d: 'M0 7.81 C-4.39 4.51 -8.78 1.1 -8.78 -2.56 C-8.78 -5.73 -6.22 -7.81 -3.54 -7.81 C-1.83 -7.81 -0.49 -6.95 0 -5.73 C0.49 -6.95 1.83 -7.81 3.54 -7.81 C6.22 -7.81 8.78 -5.73 8.78 -2.56 C8.78 1.1 4.39 4.51 0 7.81Z',
        stroke: '#e62e5c',
        strokeWidth: 1,
        travelScale: 0.72,
        gradient: { cx: '35%', cy: '28%', r: '80%', stops: [['0', '#ff9ab5'], ['0.55', '#ff4d79'], ['1', '#e62e5c']] },
        glints: [
          { tag: 'ellipse', cx: -3.1, cy: -2.9, rx: 1.85, ry: 1.15, rotate: -28, opacity: 0.95 },
          { tag: 'circle', cx: 3.3, cy: 1.1, r: 0.78, opacity: 0.9 },
        ],
      },
      sparkle: { d: 'M0 -6.4 C.8 -2.4 2.4 -.8 6.4 0 C2.4 .8 .8 2.4 0 6.4 C-.8 2.4 -2.4 .8 -6.4 0 C-2.4 -.8 -.8 -2.4 0 -6.4 Z' },
      cross: { d: 'M-1.7 -5.6 H1.7 V-1.7 H5.6 V1.7 H1.7 V5.6 H-1.7 V1.7 H-5.6 V-1.7 H-1.7 Z' },
      cat: { rx: 2.3, ry: 5.9 },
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
      return BOT_FACE_INK_MODES.includes(value) ? value : 'auto'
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

    function botFaceInkColor(inkPref, color, state) {
      if (state === 'failed' || state === 'error' || state === 'disabled') return '#ffffff'
      if (inkPref === 'white') return '#ffffff'
      if (inkPref === 'ink') return '#15171c'
      if (inkPref === 'cream') return '#fff3d6'
      const skin = botFaceSkinHex(color, state)
      return skin !== '' && botFaceLuminance(skin) > 0.2 ? '#15171c' : '#ffffff'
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
      liquid: false,
      react: true,
      finish: 'soft',
      detail: false,
      detailMode: 'none',
      detailRev: BOT_FACE_DETAIL_REV,
      ink: 'auto',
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

    // 小元装扮模板：全部用数据描述，渲染时按模板生成 SVG，不在各处复制样式逻辑。
    const BOT_FACE_OUTFITS = ['none', 'santa', 'starlight', 'angel']

    function botFaceNormalizeOutfit(value) {
      return BOT_FACE_OUTFITS.includes(value) ? value : 'none'
    }

    function botFaceOutfitNode(outfitId) {
      const id = botFaceNormalizeOutfit(outfitId)
      if (id === 'none') return null
      const star = (x, y, s, fill, opacity) => h('path', {
        key: `st-${x}-${y}`,
        d: 'M0 -9 L2.3 -2.3 L9 0 L2.3 2.3 L0 9 L-2.3 2.3 L-9 0 L-2.3 -2.3 Z',
        transform: `translate(${x} ${y}) scale(${s})`,
        fill,
        opacity,
      })
      let parts = []
      if (id === 'santa') {
        parts = [
          h('path', { key: 'hat', d: 'M25 36 C27 20 44 8 68 9 C70 20 73 28 78 34 C62 29 42 31 25 36 Z', fill: '#d93b3b' }),
          h('path', { key: 'hat-shade', d: 'M60 11 C70 16 74 26 78 34 C72 31 65 30 58 30 C61 23 61 16 60 11 Z', fill: '#b32626', opacity: '.75' }),
          h('rect', { key: 'brim', x: 19, y: 31, width: 60, height: 11, rx: 5.5, fill: '#ffffff', stroke: '#e3e8f4', strokeWidth: 1.4 }),
          h('circle', { key: 'pom', cx: 74, cy: 11, r: 7.5, fill: '#ffffff', stroke: '#e3e8f4', strokeWidth: 1.4 }),
          h('circle', { key: 'pom-hi', cx: 71.5, cy: 8.5, r: 2.2, fill: '#ffffff', opacity: '.9' }),
          h('circle', { key: 'snow1', cx: 16, cy: 56, r: 2, fill: '#ffffff', opacity: '.92' }),
          h('circle', { key: 'snow2', cx: 86, cy: 62, r: 1.6, fill: '#ffffff', opacity: '.85' }),
          h('circle', { key: 'snow3', cx: 82, cy: 24, r: 1.4, fill: '#ffffff', opacity: '.8' }),
        ]
      } else if (id === 'starlight') {
        parts = [
          star(14, 22, 1.15, '#ffd45c', '.98'),
          star(86, 18, 0.95, '#ffe7a3', '.98'),
          star(92, 58, 0.7, '#ffd45c', '.9'),
          star(8, 62, 0.62, '#ffe7a3', '.86'),
          star(79, 88, 0.78, '#ffd45c', '.92'),
          star(20, 84, 0.52, '#fff2c4', '.82'),
          h('circle', { key: 'glint1', cx: 32, cy: 10, r: 1.4, fill: '#ffffff', opacity: '.9' }),
          h('circle', { key: 'glint2', cx: 68, cy: 4, r: 1.1, fill: '#ffffff', opacity: '.8' }),
          h('circle', { key: 'glint3', cx: 96, cy: 36, r: 1.2, fill: '#ffd45c', opacity: '.85' }),
        ]
      } else if (id === 'angel') {
        parts = [
          h('ellipse', { key: 'halo', cx: 50, cy: 6, rx: 19, ry: 5.5, fill: 'none', stroke: '#f4c84f', strokeWidth: 3.6 }),
          h('ellipse', { key: 'halo-hi', cx: 50, cy: 6, rx: 19, ry: 5.5, fill: 'none', stroke: '#fff1b8', strokeWidth: 1.1, opacity: '.9' }),
          h('path', { key: 'wing-l', d: 'M14 48 C4 40 2 54 8 60 C2 62 4 72 12 72 C10 80 20 84 26 76 C22 66 20 56 14 48 Z', fill: '#ffffff', stroke: '#d7e3ff', strokeWidth: 1.8 }),
          h('path', { key: 'wing-r', d: 'M86 48 C96 40 98 54 92 60 C98 62 96 72 88 72 C90 80 80 84 74 76 C78 66 80 56 86 48 Z', fill: '#ffffff', stroke: '#d7e3ff', strokeWidth: 1.8 }),
          star(50, 18, 0.42, '#ffe9a6', '.9'),
          star(26, 84, 0.38, '#ffe9a6', '.85'),
          star(76, 86, 0.34, '#ffe9a6', '.8'),
        ]
      }
      return h('span', { className: 'fm-bot-outfit', 'data-outfit': id, 'aria-hidden': 'true' },
        h('svg', { viewBox: '0 0 100 100', focusable: 'false' }, ...parts),
      )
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
      happy: 'bounce', joy: 'bounce', excited: 'boing', love: 'bounce', shy: 'wink',
      surprised: 'pop', curious: 'nod', thinking: 'nod', focus: 'nod', sleepy: 'boing',
      sad: 'shake', worried: 'shake', smug: 'wink', confused: 'shake', content: 'nod', relieved: 'bounce',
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
      const animate = appearance.animate !== false
      const follow = props?.follow !== false && appearance.follow !== false
      const poke = appearance.poke !== false
      const react = appearance.react !== false
      const nap = appearance.nap !== false && animate && (state === 'idle' || state === 'empty' || state === 'missing' || state === 'reading' || state === 'attention' || state === 'noResults')
      const smart = animate && props?.smart !== false && BOT_FACE_SMART_VARIANTS.has(variant)
      const customColor = typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color) ? appearance.color : ''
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
      const reactionTimerRef = useRef(null)
      const aiOutfitTimerRef = useRef(null)
      const aiEmoteTimerRef = useRef(null)
      const aiEmoteUntilRef = useRef(0)
      const [aiOutfit, setAiOutfit] = useState('')
      const triggerReaction = (name) => {
        const face = faceRef.current
        const host = hostRef.current
        if (!face || typeof name !== 'string' || name === '') return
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
        if (!aiAction || !appearance.aiCall) return undefined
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
      }, [aiActionId])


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
        if (aiActionId !== '') return undefined
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        const config = bubbleConfigRef.current
        const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
        const moodLines = copy.mood[config.mood] || copy.mood.lively
        const stateLines = copy.state[state]
        let timer = null
        const speak = () => {
          if (!bubbleConfigRef.current.enabled) return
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
          if (config.mood === 'silent') return
          const ai = botFaceBubbleTakeAiLine(config.model, config.mood, config.lang, config.style)
          const line = ai || botFaceStyleLine(config.style, config.lang, 'idle') || botFaceBubblePick(moodLines)
          if (line === '') return
          showBubbleRef.current(line, { tone: ai ? 'ai' : 'soft', duration: 3600, source: ai ? 'ai' : 'preset' })
        }
        if (prev === null) timer = armBubbleTimer(speak, state === 'idle' ? 1100 + Math.random() * 600 : 620)
        else if (prev !== state && state !== 'idle') timer = armBubbleTimer(speak, 60)
        else if (moodChanged && state === 'idle' && bubbleMood !== 'silent') timer = armBubbleTimer(speak, 220)
        return () => { if (timer !== null) clearTimeout(timer) }
      }, [state, bubbleEnabled, bubbleMood, bubbleModelPref, bubbleLang, bubbleStyle, smart])

      // 空闲时偶尔主动冒泡：按性格与频率控制；有 DSH 模型时后台预取一句，失败自动退回预设语料。
      useEffect(() => {
        if (!bubbleEnabled || !bubbleAutoEnabled || !smart || !animate || bubbleMood === 'silent' || !BOT_FACE_IDLE_STATES.has(state)) return undefined
        if (typeof window === 'undefined' || typeof setTimeout !== 'function') return undefined
        let cancelled = false
        let timer = null
        let ticks = 0
        const host = hostRef.current
        const delayRange = BOT_FACE_BUBBLE_TEMPO[bubbleMood] || BOT_FACE_BUBBLE_TEMPO.lively
        const tempoScale = BOT_FACE_BUBBLE_TEMPO_SCALE[bubbleTempo] || 1
        const schedule = (ms) => { timer = armBubbleTimer(tick, ms) }
        const prefetch = () => {
          const config = bubbleConfigRef.current
          if (!botFaceBubbleModelActive(config.model)) return
          const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
          const avoid = [...(copy.mood[config.mood] || []), botFaceBubbleLastLine].filter(Boolean).slice(0, 6)
          botFaceBubbleFetchAi(config.model, config.mood, state, config.lang, avoid, config.style)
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
            const ai = botFaceBubbleTakeAiLine(config.model, config.mood, config.lang, config.style)
            const line = ai || botFaceStyleLine(config.style, config.lang, 'idle') || botFaceBubblePick(copy.mood[config.mood] || copy.mood.lively)
            if (line !== '') showBubbleRef.current(line, { tone: ai ? 'ai' : 'soft', duration: 3600, source: ai ? 'ai' : 'preset' })
          }
          if (ticks % 2 === 1) prefetch()
          schedule((delayRange[0] + Math.random() * Math.max(1, delayRange[1] - delayRange[0])) * tempoScale)
        }
        const firstDelay = ((variant === 'header' || variant === 'header-bar' ? 9000 : 6000) + Math.random() * 4000) * tempoScale
        schedule(firstDelay)
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [state, bubbleEnabled, bubbleAutoEnabled, bubbleMood, bubbleModelPref, bubbleLang, bubbleStyle, animate, smart, variant, bubbleTempo])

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
            const reaction = pokeState.times.length === 1 ? 'boing' : 'wink'
            triggerReaction(reaction)
          }
          if (hasDir && botFaceCanAnimate(host)) {
            try { face.look(dx, 0, 520) } catch { /* 忽略 */ }
          }
          if (bubbleConfigRef.current.enabled) {
            const config = bubbleConfigRef.current
            const copy = BOT_FACE_BUBBLE_COPY[config.lang] || BOT_FACE_BUBBLE_COPY.zh
            const lines = copy.poke
            const stylePoke = botFaceStyleLine(config.style, config.lang, 'poke')
            if (pokeCount >= 3) {
              showBubbleRef.current(stylePoke || botFaceBubblePick(lines.slice(2, 4)), { tone: 'cute', duration: 3000, source: 'poke' })
            } else if (config.mood !== 'silent') {
              showBubbleRef.current(stylePoke || botFaceBubblePick(lines), { tone: 'cute', duration: 3000, source: 'poke' })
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
        '--face-ink': inkColor,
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
        const local = botFaceStyleLine(config.style, config.lang, state !== 'idle' ? state : 'idle') || botFaceBubblePick(pool.length > 0 ? pool : copy.poke)
        const id = showBubbleRef.current(local, { tone: 'cute', duration: 3800, source: 'click' })
        if (config.mood !== 'silent' && botFaceBubbleModelActive(config.model) && id !== 0) {
          const avoid = [...pool, local].filter(Boolean).slice(0, 6)
          botFaceBubbleFetchAi(config.model, config.mood, state, config.lang, avoid, config.style).then((ai) => {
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
          role: 'status',
          'aria-live': 'polite',
          style: bubblePortal && portalPos
            ? { position: 'fixed', left: `${portalPos.left}px`, top: `${portalPos.top}px`, translate: portalTranslate }
            : undefined,
          onClick: onBubbleClick,
          onPointerEnter: holdBubble,
          onPointerLeave: releaseBubble,
          onPointerDown: (event) => { event?.stopPropagation?.() },
        }, h('span', { className: 'fm-bot-bubble-text' }, bubble.text))
        : null
      const outfitId = botFaceNormalizeOutfit(aiOutfit !== '' ? aiOutfit : appearance.outfit)
      const outfitNode = botFaceOutfitNode(outfitId)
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
      }, hostNode, outfitNode, bubblePortal
        ? (bubbleNode && portalPos ? h(bubblePortal, null, bubbleNode) : null)
        : bubbleNode)
    }