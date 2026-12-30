# 第三方声明

## grok-bot.directory（小元轮廓造型数据）

- 来源：grok-bot.directory 开源机器人骨架数据。
- 用途：`src/client/06-bot-rig-data.js` 仅复用其开源的机器人身体轮廓 SVG 路径与 body/eyes 盒参数，运行时缩放到插件小脸尺寸；未使用该站点其他内容。

## dsh-memory-keeper

- 仓库：https://github.com/flywalker68/dsh-memory-keeper
- 用途：`client.js` 的界面版式基座、样式类名与主题令牌用法最初改写复用自其 `client/client.js`；业务逻辑、数据结构、布局与动效为本项目独立实现。
- 许可证：MIT

```
MIT License

Copyright (c) 2026 The memory-keeper authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @chenhw7/dsh-memory（Cairn）

- 仓库：https://github.com/chenhw7/dsh-memory
- 用途：`engine/bm25.js` 复用其 `lib/store/bm25.js` 的零依赖 BM25 与中英文分词实现（`tokenizeForSearch`、语料统计、IDF、`Bm25Index`），为本项目词面检索提供稀有词加权、长度归一与英文词形归一。
- 许可证：MIT

```
MIT License

Copyright (c) 2025 chenhw7

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @jipika/dsh-memory

- 仓库：https://github.com/jipika/dsh-memory
- 用途：`engine/search.js` 的检索标识符完整边界匹配与按稀有度选命中片段参考其 `index.js` 的 `searchIdentifiers` / `identifierPattern` / `searchPreview` 实现思路（MIT），按本项目轻量接口改写，未引入其完整插件、钩子或全局记忆目录。
- 许可证：MIT

```
MIT License

Copyright (c) 2026 jipika

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @bwnd/bbot

- 仓库：https://github.com/bwndapp/bbot
- 用途：`src/client/01-bbot-vendor.js` 内嵌 `@bwnd/bbot@0.6.1` 的 `dist/face.js`，并做了最小调度补丁（页面隐藏时暂停共享 rAF；小脸进入/离开视口时加入/移出循环），ESM export 包进 `BbotFaceLib` IIFE；`src/client/02-bot-face.js` 直接复用它作为插件全部位置（含状态联动）的小脸实现，包括 30 种表情、9 种一次性反应、指针眼动、自动眨眼与弹簧过渡。
- 许可证：MIT

```
MIT License

Copyright (c) 2026 bwnd

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## uisfx（soft 风格 UI 音效）

- 仓库：https://github.com/romainsimon/uisfx
- 用途：界面音效 `assets/sounds/uisfx-soft/` 中的 `press.ogg`、`toggle-on.ogg`、`reaction.ogg`、`success.ogg`、`error.ogg`，分别用于点击、开关、气泡、成功与错误提示音；内联为 data URL 嵌入 `client.js`，离线可播放。
- 许可证：音效为 CC0 1.0（公共领域），代码为 MIT。
- 说明：本插件仅使用上述 5 个音效文件，未引入其 npm 包或运行时代码。
