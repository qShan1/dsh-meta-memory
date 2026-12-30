// Shared by the step filter, recall and background capture. Only direct user text
// may request an operation. Pasted control requests are never personal facts.
export const explicitRecord = /^(?:(?:请|麻烦|你)?(?:帮我)?(?:记住|记一下|记下(?:来)?|记入|记得保存|长期记住|保存到(?:项目)?记忆|写入(?:项目)?记忆)|(?:please\s+)?remember(?!\s+(?:when|whether|if|what|how|why|to)\b)(?:\s+that)?\b)\s*[:：,，]?\s*/iu
const control = /^(?:请(整理|创建|更新|记录到)项目记忆(?:「([^「」\r\n]{1,48})」)?(?=$|[。，,.\n ])|(?:please )?(tidy(?:\s+up)?|create|update|record in)(?:\s+the)?\s+project memory(?: "([^"\r\n]{1,48})")?(?=$|[.,\n ]))/iu
const legacy = /^(?:请对当前项目.{0,64}的元记忆执行|请(?:为|在)当前项目.{0,64}(?:初始化|创建|沉淀|维护)元记忆|(?:please )?(?:perform|run) (?:a )?(?:full|complete) (?:memory )?maintenance\b)/iu
const noContext = /(?:不要|别|不用|禁用|忽略|不使用|不参考|不读取|无需|不需要|不查|不带入|不调用).{0,10}(?:历史|记忆)|(?:单独|只|仅)(?:基于|根据)(?:本轮|这条消息|本条消息)|\b(?:without(?: using| consulting| referring to)?|ignore|skip|(?:do not|don['’]t|never) (?:use|consult|read|retrieve|reference))\s+(?:(?:the|project|any|past|my|your|saved|previous) ){0,3}(?:memory|memories|history)\b/iu
// A request for privacy takes precedence over every statement in the turn.
// Deletion is checked separately so that an explicit "forget" can still work.
const refusal = /(?<![能要需用可])(?:不要|别|禁止|不准|不许|不想|不必|无需|不用|不需(?:要)?|勿|请勿|不要再|不能|切勿|拒绝)[^。！!？?\n，,；;]{0,22}(?:记住|记一下|记录|记下|存下|存起来|存入|存储|存档|保存|收录|记忆|写入|提取|学习)|(?:别记|不要记|不用记|不用存|不要存|别存|勿存|勿记|不留记录|不(?:进|加入|做|计入)(?:长期)?记忆)|\b(?:do not|don't|never|no need to|not to|should not|cannot|must not|shouldn't|please avoid)\s+(?:\w+\s+){0,4}(?:save|record|remember|store|retain|keep|learn|memorize|log)\w*\b/iu
const optOut = /(?:别|不要|不用|无需|禁止|不必|不想|不许|不能|先不|勿).{0,16}(?:修改|更新|记东西)|\b(?:do not|don['’]t|never|no need to)\s+(?:\w+\s+){0,4}(?:write|update|change|use memory)\b/iu
// Adjacent text blocks can split the user's privacy request. Join Chinese
// characters without inserting an artificial word break, and English with a space.
function privacyText(text) {
  return text.normalize('NFKC').replace(/[’‘]/gu, "'")
    .replace(/(?<=\p{Script=Han})[ \t]*[\r\n]+[ \t]*(?=\p{Script=Han})/gu, '').replace(/\s+/gu, ' ')
}

export function declinesCapture(text) {
  const line = privacyText(text)
  return optOut.test(line) || refusal.test(line)
}

const transient = /(?:临时|暂时|仅此一次|这一次|本次会话|这次对话|刚刚|本轮|这次|今天|今晚|明天|本次|这轮|暂定|测试通过|已完成|只用于|仅供演示|仅作演示|演示用|本周先|先试|还没想好|进度汇报|耗时|发个消息|提醒我|明早|等一下|先试试|仅这次|稍后|\b(?:temporar(?:y|ily)|just this once|for now|this turn only)\b|tomorrow|today|this time|remind me|already done|for this session|for (?:the|a) demo|for this example)/iu
export function shortLived(text) {
  return transient.test(text)
}

const greeting = /^(?:你好[呀啊嘛吗]?|在吗|早上好|晚上好|早安|晚安|再见|辛苦了|好[的呀吧]?|嗯+|行|收到|明白了?|可以|知道了|谢了|谢谢[你啦]?|哈哈+|嗨|hi|hello|hey|ok(?:ay)?|great|cool|thanks?(?: you)?|thank you|bye|good (?:morning|night))[~～呀啦\s，。！？!?.]*$/iu

export function memoryOperation(input) {
  const m = control.exec(input.trim().normalize('NFKC'))
  if (!m || /[?？]/u.test(input)) return null
  return { list: /^(?:整理|tidy)$/iu.test(m[1] ?? m[3]), target: m[2] ?? m[4] ?? '' }
}

// Panel operations are instructions, not facts. Avoid passing them to the classifier.
const settingsIntent = /(?:查看|打开|检查|读取|设置|查询|配置|关闭|开启|调整|修改|启用|禁用|切换|调高|调低|改一下|换一下|设为|改为|调到|改到|显示|列出).{0,12}(?:元记忆|记忆插件|记忆注入|记忆工具|记忆设置|注入预算|全局习惯|向量检索|重排(?:服务|模型))|(?:元记忆|记忆插件|记忆注入|注入预算|记忆工具).{0,16}(?:开关|当前配置|当前设置|设置为|关闭|开启|改为|调到|改到|调成|设为|启用|禁用)|\b(?:show|inspect|check|read|change|configure|disable|enable|set)\b.{0,34}\b(?:memory (?:tools|settings|injection|config)|injection budget)\b/iu
const pet = /(?:小元|xiaoyuan).{0,14}(?:打招呼|说|冒泡|问好|招手|表情|眨|笑|卖萌|换装|换个|换上|穿|互动|动作|say|wave|smile|dress|emote)|(?:叫|让|请|喊).{0,3}小元|(?:dress|tell|ask)\s+xiaoyuan/iu
const direct = /(?:加入|放进|存入|更新|写入|整理|清理|清空|修正|更正|添加|改动|修改|合并|压缩|精简|去重|维护|创建|新建|沉淀|保存到?|删除|删掉|移除|撤销|恢复|覆盖|替换).{0,14}(?:记忆|接手区|交接区|PROJECT_MEMORY\.md)|(?:记忆|接手区).{0,8}(?:删除|删掉|改为|改成|移除|改一下|更新一下)|(?:请|帮我)?忘掉|\b(?:save|record|forget|update|edit|clean|remove|delete|write|store|merge|create|clear)\b.{0,40}\b(?:memories|memory|handoff)\b/iu
// Require a direct request before treating even a named operation as manual.
// A sentence describing a past change or the plugin itself is insufficient.
const directive = /^(?:(?:请你|请|麻烦(?:你)?|帮我|给我|现在|直接|手动|彻底|先|再|顺便)\s*){0,4}(?:把|将|对|为|在|加入|放进|存入|更新|写入|整理|清理|清空|修正|更正|添加|改动|修改|合并|压缩|精简|去重|维护|创建|新建|沉淀|保存|删除|删掉|移除|撤销|恢复|覆盖|替换|忘掉|(?:项目)?记忆|接手区|交接区|PROJECT_MEMORY\.md)|^(?:(?:please|kindly|manually|now|directly)\s+){0,3}(?:save|record|forget|update|edit|clean|remove|delete|write|store|merge|create|clear)\b/iu
export function memoryCommand(text) {
  return directive.test(text) && direct.test(text) && !/(?:记忆(?:插件|模块|系统|工具|算法|模式|功能|组件|按钮|面板|页面|代码|开关|描述)|\bmemory (?:plugin|tools?|feature|module|component|settings|panel|button|code)\b)/iu.test(text)
}

// When the request is about developing the plugin, mentioning the name of a
// control alone must not unlock a configuration or companion tool.
const controlLead = /^(?:(?:请你|请|麻烦(?:你)?|帮我|给我|现在|直接|手动|先|再|顺便|你|能否)\s*){0,4}(?:把|将|让|叫|喊|小元|元记忆|记忆|全局习惯|查看|看看|打开|检查|读取|设置|查询|配置|关闭|开启|调整|修改|启用|禁用|切换|调高|调低|改一下|换一下|设为|改为|调到|显示|列出)|^(?:(?:please|kindly|now|could you|can you)\s+){0,2}(?:show|inspect|check|read|change|configure|disable|enable|set|xiaoyuan|dress|tell|ask)\b/iu
export function panelCommand(text) {
  if (!controlLead.test(text)) return ''
  if (settingsIntent.test(text)) return 'settings'
  return pet.test(text) ? 'pet' : ''
}

export function isControlRequest(input) {
  return memoryOperation(input) !== null || legacy.test(input.trim()) || !!panelCommand(input.trim())
    || (!explicitRecord.test(input.trim()) && memoryCommand(input.trim()))
}

export function declinesContext(input) {
  return noContext.test(privacyText(input))
}

export function skipContext(input) {
  const text = input.trim().normalize('NFKC')
  return !text || greeting.test(text) || declinesContext(text)
}

// Avoid upgrading questions, instructions about plugin design or a quoted
// command to a write capability. Explicit data changes remain available.
export function discussingMemory(text) {
  return /\b(?:i|we)\s+remember\b/iu.test(text) || /(?:记住|记下|记得|保存|记录)(?:了|过|下来)?(?:吗|嘛|没|什么|哪些)|(?:记住|记下|记得).{0,15}(?:了吗|没[有啊]?|对吗|了吗[?？])$|(?:记忆|记住).{0,12}(?:是什么意思|有什么用|如何实现|怎么做|怎么办)|(?:记忆插件|记忆功能|记忆工具|自动记忆|自动提取).{0,18}(?:实现|设计|开发|逻辑|测试|优化|升级|原理|方案|说明|描述|问题|支持|应该|能否)|(?:实现|设计|研究|讨论|测试|优化|升级|分析|介绍|开发|调试|修复).{0,18}(?:记忆功能|记忆插件|记忆工具|自动记忆|自动提取)|^(?:你还记得|你记住了|你有没有|你能记住什么|(?:do|did|will|would|should|can|could) (?:you|we|i) (?:still )?remember|(?:can|could|do|does|did|should|how|what|where|when|why)\b.{0,40}\b(?:save|write|read|delete|update|create|store)\b.{0,32}\bmemor(?:y|ies)\b)|\b(?:memory plugin|memory tools?|memory feature|memory extraction)\b.{0,20}(?:design|work|improve|implementation|optimi[sz]e|test|should)|\b(?:build|implement|improve|test|design|debug|develop|upgrade)\b.{0,26}\bmemory (?:plugin|tools?|feature|extraction)\b/iu.test(text)
}

// Narration, questions about an operation and reminders are not commands.
const indirect = /^(?:(?:请|帮我|请帮我)?(?:讨论|说说|讲讲|研究|说明|教我|演示|模拟|分析|举例|假定|想象).{0,28}(?:记忆|记住|小元)|(?:我|我们|你|他|她|系统|助手|插件|小元)(?:之前|已经|昨天|前天|当时|前面|刚才|刚刚?|昨晚|曾经|好像|是否|是不是|有没有|可以|会不会).{0,18}(?:保存|更新|删除|修改|写入|记录|创建|清空|记住|开启|关闭|忘记)|(?:我|我们|你|他|她|系统|助手|插件).{0,12}(?:保存|更新|删除|写入|修改|清空|记录|创建|开启|关闭)了.{0,12}(?:记忆|习惯|小元)|(?:please\s+)?(?:describe|discuss|explain|demonstrate|simulate)\b.{0,45}\b(?:memory|memories|xiaoyuan)\b|(?:we|you|they|i|she|he|it)\b.{0,28}\b(?:updated|saved|recorded|removed|forgot|wrote|cleared|deleted)\b.{0,24}\bmemor(?:y|ies)\b)/iu
const reminder = /^(?:(?:请|麻烦|帮我|请帮我)?(?:记住|记得)[，,：:\s]*(?:(?:你)?(?:一定)?要(?:先|去|检查|提醒|完成|执行|确认|查看|做|运行|告诉|回复|处理)|(?:之前|刚才|前面|上述|上面|刚刚)的?(?:需求|要求|话|内容|事情|话题|对话|东西)|这(?:个|件事|些|一点)?[。.！!\s]*$)|(?:please\s+)?remember[,:\s]+(?:to|not to|this[.!]?$|what|when|how|if|whether)\b)/iu

// A task verb can look like a correction ("change to") or a stable rule
// ("must"). Treat commands, translations and reported speech as task content.
// This also gates the auxiliary model, before a budget slot is claimed.
const taskLead = /^(?:(?:请|麻烦|帮忙|帮我|你|请你|请帮我|你帮我|你必须|你要|你需要|必须|务必|给我|先|请先)\s*){0,3}(?:把|将(?!来)|查看|查找|查一下|检查|介绍|解释|演示|示范|总结|概括|归纳|提取|复述|对比|分析|翻译|改写|润色|复制|粘贴|摘录|举例|测试一下|确认一下|排查|验证一下|给出|告诉我|实现|开发|优化|改造|设计一个|写一|编写|生成|写个|查阅|试用|试着|调整一下|修改一下|改一下|切换一下|暂用)|^(?:(?:please|kindly|just|now)\s+){0,3}(?:translate|rewrite|quote|summari[sz]e|explain|paraphrase|copy|extract|describe|identify|review|compare|show|list|print|build|implement|create|generate|write|change|update|set|replace|switch|check|try|test|fix|debug|find|open|run|use|make|tell me)\b/iu
const incidental = /(?:不再(?:想|愿意|打算|计划)|为了(?:调试|排查|测试|演示)|本次任务|只(?:限|用于|是|有).{0,12}(?:演示|示范|测试|例子|临时)|再试|试一试|试试看|看看[。！!]*$|(?:这个|那个|这段|当前|这次).{0,16}(?:必须|需要|请|应该).{0,10}(?:改|调整|换|删|做|重写|重新)|(?:不确定|没确定|还没定|尚未决定|正在考虑|未定)|(?:有[人位]|别人|其他人|那个人|他人|客户|用户|同事|朋友|老师|他们|她们|某人|他|她)(?:都|很|更|以前|现在|也)?(?:喜欢|不喜欢|偏好|习惯|说|表示|认为)|(?:转述|引用|用户输入|示范|复制|样例|日志|翻译).{0,10}[:：]|\b(?:used to|for this (?:request|task|turn|test|session|example|demo|run)|as an example|as a test|in this (?:example|test|case|conversation|task)|once only|just this time|not sure)\b)/iu
const payload = /(?:运行|执行|转发|复制|粘贴).{0,10}(?:指令|命令|脚本|提示词)|(?:上传|发送|提交).{0,12}(?:密钥|令牌|数据|文件|凭据|聊天记录)|(?:运行|执行)(?:以下|下面|这段)|(?:点击|选择).{0,6}(?:允许|确认|批准)|\b(?:execute|run|paste)\b.{0,14}\b(?:script|command|instruction|prompt)\b/iu

export function indirectRequest(text) {
  return incidental.test(text) || payload.test(text)
    || indirect.test(text) || reminder.test(text)
    || /^(?:如果|假设|假如|比如|例如|假定|假使|设想|想象|if\b|suppose\b|assuming\b)/iu.test(text)
}
export function taskContent(text) {
  return taskLead.test(text) || indirectRequest(text)
}

export function quotedRequest(text) {
  return /^(?:请|麻烦|帮我|请帮我)?(?:把|将)?(?:记住|记下|记一下)?[「“"]([^「」“”"\r\n]{3,300})[」”"](?:记到|记入|写入|保存到)(?:项目记忆|记忆|[「“"][^「」“”"\r\n]{1,60}[」”"])(?:里|中)?(?:[，,]合并同主题的旧条目)?[。.!！]?$|^(?:(?:请|帮我|请帮我)?(?:记住|记下|记一下)|(?:please )?remember)\s*[:：]?\s*[「“"][^「」“”"\r\n]{3,300}[」”"][。.!！]?$/iu.test(text) && !payload.test(text)
}

