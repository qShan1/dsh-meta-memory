/**
 * 元记忆（dsh-meta-memory）— 浏览器侧只读面板。
 *
 * 加载契约：window.__ModuleLoader__.load({ id, factory })；exports = { name, inject, apply }。
 * 展示：项目总控 + 单项目概览 / 接手区 / 分类目录 / 设置；状态用静态符号与文字表示，不用红绿状态色。
 * 定位：记忆写入、检索、整理由智能体通过工具完成；面板负责查看、分类浏览、复制提示词与界面偏好。
 * 数据来自 /dsh-meta-memory/api/*，不轮询、不驻留后台任务。
 *
 * 座位：
 *   - plugins.bundle.config（插件详情）
 *   - sidebar.panellist + main（侧栏入口与主面板：项目级总控台）
 *   - conversation.view（当前对话页标签页：单项目视图）
 *   - conversation.session.header.utilities（当前对话页右上角「元记忆」按钮，点开主面板）
 */

window.__ModuleLoader__.load({
  id: 'dsh-meta-memory',
  factory(require) {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const NS = 'metaMemory'
    const PACKAGE = 'dsh-meta-memory'
    const PANEL = 'meta-memory'
    const API = '/dsh-meta-memory/api'
    const PLUGIN_VERSION = '1.2.17'
    const GITHUB_REPO_URL = 'https://github.com/qShan1/dsh-meta-memory'
    // 手动刷新至少让转圈与状态文字完整显示一小段，避免本地请求过快导致一闪而过。
    const MIN_REFRESH_FEEDBACK_MS = 480
    const PREFS_KEY_PREFIX = 'dsh-meta-memory:ui-prefs:'
    const HUB_VIEW_KEY = 'dsh-meta-memory:hub-view'
    const ATTENTION_REST_OPTIONS = ['forever', '1', '3', '7', '14']
    const DAY_MS = 24 * 60 * 60 * 1000
    const ONBOARDING_KEY_PREFIX = 'dsh-meta-memory:onboarding:'
    const ANNOUNCEMENT_SEEN_KEY = 'dsh-meta-memory:announcement-seen'
    const OPEN_SETTINGS_EVENT = 'dsh-meta-memory:open-project-settings'
    const UI_LOCALE_KEY = 'dsh-meta-memory:ui-locale'
    const UI_LOCALE_EVENT = 'dsh-meta-memory:ui-locale-change'
    const GLOBAL_UI_KEY = 'dsh-meta-memory:ui-global'
    const GLOBAL_UI_EVENT = 'dsh-meta-memory:ui-global-change'
    const STATUS_DISPLAYS = ['text', 'kaomoji', 'status']
    // 简单常见的颜文字（-v- / =v= / >ω< / ^▽^ 等），按「固定括号 + 左眼 / 嘴 / 右眼」拆开；相邻两项只改一个部位，动画不牵动括号。
    const KAOMOJI_FACES = [
      { eyes: ['-', '-'], mouth: 'v' },
      { eyes: ['-', '-'], mouth: 'ω' },
      { eyes: ['=', '='], mouth: 'ω' },
      { eyes: ['=', '='], mouth: 'v' },
      { eyes: ['>', '<'], mouth: 'v' },
      { eyes: ['>', '<'], mouth: 'ω' },
      { eyes: ['^', '^'], mouth: 'ω' },
      { eyes: ['^', '^'], mouth: '▽' },
      { eyes: ['o', 'o'], mouth: '▽' },
      { eyes: ['o', 'o'], mouth: 'ω' },
      { eyes: ['*', '*'], mouth: 'ω' },
      { eyes: ['*', '*'], mouth: '▽' },
      { eyes: ['-', '-'], mouth: '▽' },
    ]
    // 表情节奏：长停顿与短促小动作交替，相邻两项只变一个部位；最后由 -▽- 过渡回 -v- 只改嘴。
    const KAOMOJI_HOLD_MS = [4800, 1400, 2200, 2800, 700, 1100, 1800, 2400, 1500, 950, 1300, 1800, 1400]
    function formatKaomoji(face) {
      const value = face !== null && typeof face === 'object' ? face : KAOMOJI_FACES[0]
      const eyes = Array.isArray(value.eyes) && value.eyes.length >= 2 ? value.eyes : ['-', '-']
      const mouth = typeof value.mouth === 'string' && value.mouth !== '' ? value.mouth : 'v'
      const accent = typeof value.accent === 'string' ? value.accent : ''
      return `（${eyes[0]}${mouth}${eyes[1]}）${accent}`
    }
    const KAOMOJI_CYCLE = KAOMOJI_FACES.map(formatKaomoji)
    const KAOMOJI_BY_PHASE = {
      writing: [
        { eyes: ['>', '<'], mouth: 'v', accent: '✎' },
        { eyes: ['-', '-'], mouth: 'ω', accent: '…' },
      ],
      success: [
        { eyes: ['^', '^'], mouth: '▽', accent: '' },
        { eyes: ['^', '^'], mouth: 'ω', accent: '✓' },
      ],
      failed: [
        { eyes: ['T', 'T'], mouth: '_', accent: '' },
        { eyes: [';', ';'], mouth: 'ω', accent: '' },
      ],
    }

    /**
     * 颜文字节点：括号始终是静态节点，只有左眼、嘴、右眼按 key 变化时做 Q 弹变形。
     * 眼睛与嘴拆成固定宽度的槽位，换表情时括号不会跟着位移；同一次只重绘发生变化的部位。
     */
    function kaomojiFaceNode(face) {
      const value = face !== null && typeof face === 'object' ? face : KAOMOJI_FACES[0]
      const eyes = Array.isArray(value.eyes) && value.eyes.length >= 2 ? value.eyes : ['-', '-']
      const mouth = typeof value.mouth === 'string' && value.mouth !== '' ? value.mouth : 'v'
      const accent = typeof value.accent === 'string' ? value.accent : ''
      return h('span', { className: 'fm-kao' },
        h('span', { className: 'fm-kao-bracket', 'aria-hidden': 'true' }, '（'),
        h('span', { className: 'fm-kao-slot fm-kao-eye fm-kao-eye-l', 'aria-hidden': 'true' },
          h('span', { key: `el:${eyes[0]}`, className: 'fm-kao-glyph' }, eyes[0]),
        ),
        h('span', { className: 'fm-kao-slot fm-kao-mouth', 'aria-hidden': 'true' },
          h('span', { key: `m:${mouth}`, className: 'fm-kao-glyph' }, mouth),
        ),
        h('span', { className: 'fm-kao-slot fm-kao-eye fm-kao-eye-r', 'aria-hidden': 'true' },
          h('span', { key: `er:${eyes[1]}`, className: 'fm-kao-glyph' }, eyes[1]),
        ),
        h('span', { className: 'fm-kao-bracket', 'aria-hidden': 'true' }, '）'),
        accent !== ''
          ? h('span', { className: 'fm-kao-accent', 'aria-hidden': 'true' },
            h('span', { key: `ac:${accent}`, className: 'fm-kao-glyph' }, accent))
          : null,
      )
    }
    // 赞赏二维码由 scripts/embed-support-qr.mjs 从 assets/reward-qr-*.jpg 生成；这里是内联 data URL，离线可用。
    const REWARD_QR_WECHAT_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAQCAwMDAgQDAwMEBAQEBQkGBQUFBQsICAYJDQsNDQ0LDAwOEBQRDg8TDwwMEhgSExUWFxcXDhEZGxkWGhQWFxb/2wBDAQQEBAUFBQoGBgoWDwwPFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhb/wAARCAGkAaQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7+ooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAgv76ysYhLe3cFtGTtDzSBAT6ZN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AKspyCPUUAOHSiiigDF8XeLfCvhZYD4l8RaXpIu32QfbrtIfNPou4jNbELxyxLLE6ujqGVlOQwPQg+lflj/wWG1y51D9qxNJednt9J0a3SKPfkIX3O3HYnI/Svvv9iA3jfsl+AW1C4knuDokW6STO4jnAOfQYH4UAeq0YFFBoAQADoMUteZeG/2gvhFr3xYl+G+leM7O48RRSPD9mVW2vImd0aPjazDB4B7GvTaACvj7/gqX8fPiP8ILrwtpPgK+i00atHNPdXjW6ysxRlAjXcCAOST36V9g18if8FjvBceufs6WPiyKMm68NamhJUf8sZhsbPsCENAHqX7BXxfvvjR+z5Y+JtaMH9t2lxJY6n5K7VaRMEPt7blKnH1r2mvzx/4ImeMBD4h8YeBJnOLqCLU7dSeNyHy3x+DL+VfodQAV5r+078bPCHwM8EQeJPFq3ky3lz9ms7WzQNLO+MnGSAAAMkk16VXmf7UfwQ8JfHXwNb+G/FUt5bCyuftNnd2bASwPjB6gggg4INAGh+zn8W/Cvxo+HMfjHwk1ytqZmt5oLpAstvKuMqwBI6EEEHnNd5XAfs3/AAi8LfBb4bR+DvCv2mS3EzXE9xdOGluJWxlmwABwAAB0Arv6ACjFFFABRRRQAYooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA+Pf8AgqL8Cfin8XtQ8LX/AIAiXULTTIpYbrTzdrDtkdgRKAxAPAx6ivf/ANlPwj4k8Cfs/eF/CXi6/F7rOmWQjupBKZAp3EhAx+8FBC59q9DooAKKKKAPx3/4KTamdW/bQ8ZkOr/ZbmK1XauPuRIMfXOa/Vn4A6Z/YvwQ8I6XtdTa6HaoVf7wPlLkH8a8p+MP7HXws+I3xqX4kazJqcN3NLHLf2VvKqwXrpgAtkZGQADg819BW8UcEKQwoEjjUIijooAwAKAH1HdxmW1liDMu9CuVOCMjtUlBoA/FHwDeT+E/2wdOummeKTTPGQV5JCSwxdbSWx1OM5r9rhXzvqH7GnwnvP2gv+Fqyf2iLhr8ai+lCRfsr3Ibdv6bsbuducZr6IoAK474/wDgeH4k/BrxH4ImkSI6zp8kEUrjIikxlGP0YCuxooA+Cv8AgnV+y58Wfhb+0TP4t8aWdtp2mWFjPaoYrtZftrPgDaFP3eM5OO1fetFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQB//9k='
    const REWARD_QR_ALIPAY_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAQCAwMDAgQDAwMEBAQEBQkGBQUFBQsICAYJDQsNDQ0LDAwOEBQRDg8TDwwMEhgSExUWFxcXDhEZGxkWGhQWFxb/2wBDAQQEBAUFBQoGBgoWDwwPFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhb/wAARCAGkAaQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7+ooooAKKw/iB4y8LeBvD7a74v12y0XTElWJru8lCRh2+6ufU4NcL/wANM/AD/ornhb/wPWgD1aivKf8Ahpn4Af8ARXPC3/getH/DTPwA/wCiueFv/A9aAPVqK8p/4aZ+AH/RXPC3/getH/DTPwA/6K54W/8AA9aAPVqK8p/4aZ+AH/RXPC3/AIHrR/w0z8AP+iueFv8AwPWgD1aiuD8A/Gr4T+N/EK6F4Q8f6HrWpvG0q2lldCSQovLNj0Fd4ORmgAoqHULq3sbKa8u5Vhgt42llkc4VEUZLE+gAJry//hpn4Af9Fc8Lf+B60AerUVV0TUrHV9ItdU0y5jurK9gS4triJspNE6hkdT3BBBB96tUAFFcP8RPjJ8LfAWupovjPx3ouh6jJAtwlre3QjkaJiwD4PYlWH4GsH/hpn4Af9Fc8Lf8AgetAHq1FeU/8NM/AD/ornhb/AMD1q74b/aB+CniDX7PQ9E+Jvhy/1HUJlgtLWC9VpJpGOFVR3JNAHpNFQ6hdW9jYT3t3MkNvbRtLNK5wsaKMsxPoACa8v/4aZ+AH/RXPC3/getAHq1FVtG1Cy1bSLXVNNuY7myvoEuLaeJspNG6hldT3BBBH1qzQAUVw/wARfjH8LfAWvponjPx3omh6i8C3C2t7dCOQxsWAfB7Eqw/A1g/8NM/AD/ornhb/AMD1oA9Woryn/hpn4Af9Fc8Lf+B61d8N/tA/BTxBr9noeifE3w5f6jqEywWlrBeq0k0jHCqo7kmgD0mikU5GaWgAooooAKK4b4ifGT4WeAtfXRPGfjvRND1F4FuFtb26EchjYkB8HsSrflWF/wANM/AD/ornhb/wPWgD1aivKf8Ahpn4Af8ARXPC3/getXfDf7QPwU8Q6/Z6HonxN8O3+o6hMsFpawXqtJNIxwFUdyTQB6TRRRQAUUHpXnvjT46fB/wh4lufD3ij4iaBpOq2e37RZXd2Eli3KHXcvbKsp+hFAHoVFYHw58beEvH2gvrfgzxBYa5p0c7W7XVlKJIxIoUlMjuAyn8RVP4m/EzwB8OvsR8c+LdL0Aajv+yG/nEfn7Nu/bnrjeufqKAOroryn/hpn4Af9Fc8Lf8AgetH/DTPwA/6K54W/wDA9aAPVqK8p/4aZ+AH/RXPC3/getH/AA0z8AP+iueFv/A9aAPVqK8p/wCGmfgB/wBFc8Lf+B60f8NM/AD/AKK54W/8D1oA9Woryn/hpn4Af9Fc8Lf+B611Pwy+KHw9+Isl7H4G8X6Vr7acEN2LC4EnkB92zdjpna2PoaAOtooooAKKKKACiiigD5e/4K9f8mcXn/Yasv8A0Jq/KSJGkkCIpZmOAFGSfwr9XP8Agr1/yZvef9hqy/8AQmr88P2Kuf2t/hyD/wBDNZf+jVoA84NheA8Wk5/7ZN/hR9hvf+fSf/v03+FfvpsT+4v5UbE/uL+VAH4F/Yb3/n0n/wC/Tf4UfYb3/n0n/wC/Tf4V++mxP7i/lRsT+4v5UAfgX9hvf+fSf/v03+FMntp4UDTQyRgnA3oRn86/ffYn9xfyr4O/4Liqo8O/DjCgf6XqPQf7NtQB4r/wSE/5PGtf+wJe/wDoK1+rcrrGhdyFUdSTgCvyk/4JB/8AJ41r/wBgS9/9BWv0M/bYOP2RviMc4/4pq8/9FmgDrPije2bfDPxCBdQZOkXWB5q/88X96/CaneY/99vzptAH7l/s5f8AJvXgP/sVtN/9JY66x7y1RyklxEjDqrSAEfhXJ/s4kH9nrwGQcg+FtN/9JY6/Lz/gqgzL+3D4uAZgPJsOM/8ATlBQB2H/AAWPjku/2qdNltY2nQeFbUbohuAP2i54yK+TZLWeNd0sTxjtvQjP51+oP/BGYB/2UdSZxuP/AAld1yef+Xe2rgv+C4oVdB+G4AAJudS6f7ttQB+etepfsTFV/a1+HTswVV8S2hJJxj94K8toBIOQcUAfuz8U7u0f4Y+I0S6hZm0e6AAkGSfJevwuNje8f6JP0/55N/hWz8Knc/FDw2Czf8hm07/9Nkr92wif3F/KgDiv2eru1T4A+B0e5hVl8M6cGVpACD9mj6iuw+22X/P3B/39H+Nfh3+0S7j9oHx0AxAHifUeAf8Ap6krjt7/AN9vzoA+sf8Agso8c37VunyRSo6/8IrajKsDz9oufSvlGC3mmUmGJ5MddiE4/KoySepJ+tfef/BDgA658SMgH/R9N6j/AGrqgD4SmtLmKLzJIJUUdS0ZAH44r0v9iNlX9rn4dMzBVHiO1JJOAPnFfoN/wV/VR+x7MQoH/E9sug/36/KcEg5BwaAP32W+ssf8fcH/AH9X/Gl+22X/AD9wf9/R/jX4Fb3/AL7fnRvf++350Afvr9tsv+fuD/v6P8akhmjlGY2V17MpyDX4Db3/AL7fnX69f8Ett3/DD3g0nPLX/J7/AOnT0AfHf/BZK2uJv2sbFooJXUeFrQZVCRnz7n0r5P8AsN7/AM+k/wD36b/Cv31KKTkqCfpSbE/uL+VAH4F/Yb3/AJ9J/wDv03+Fep/sQ2l1H+118O3e2mVR4itskxkAfP8ASv2h2J/cX8qNiZzsX8qACWRY13NwO5Paovt1l/z9wf8Af0f41ifF8Z+E/ijHX+xLz/0Q9fhLvf8Avt+dAH76m+ssf8fcH/f0f41+RH/BUJ1k/be8ZOjq6stjgq2R/wAeUFeA73/vt+dIxJOSST70AfqX/wAEaf8Ak0u9/wCxpu//AETb15z/AMFyf+QZ8Nv+u2p/yta9G/4I0/8AJpd7/wBjTd/+ibevOf8AguT/AMgz4bf9dtT/AJWtAH5+wQyzcRIzt/dVST+lSfYb3/n0n/79N/hX0/8A8EegD+1+oIBH/CP3nX6xV+quxP7i/lQB+Bf2G9/59J/+/Tf4UfYb3/n0n/79N/hX76bE/uL+VGxP7i/lQB+Bf2G9/wCfSf8A79N/hR9hvf8An0n/AO/Tf4V++mxP7i/lRsT+4v5UAfgPNBLCB5sbIT2ZSD+tfe3/AAQ2/wCP74lf9c9M/ndV5t/wWTAH7WtoAAB/wi9p0H/Ta4r0n/ght/x/fEr/AK56Z/O6oA/QSiiigAooooAKKKKAPl//AIK9f8mb3n/Yasv/AEJq/PD9ir/k7f4cf9jPZf8Ao1a/Q/8A4K9f8mb3n/Yasv8A0Jq/PD9ir/k7f4cf9jPZf+jVoA/ZX4kSSRfDvX5YZHjkTSrlkdGIZSImwQR0Ir8Sf+Fq/E/t8R/F3/g9uf8A4uv20+J3/JNvEP8A2Cbr/wBEtX4O0Add/wALV+J//RR/F3/g9uf/AIuj/havxP8A+ij+Lv8Awe3P/wAXXI0UAfpz/wAEbvEfiHxJ8JfF1z4i17U9Xmh1yNI5NQvJLhkXyFOFLkkDPOBXJf8ABcb/AJF34cf9feo/+g21bX/BEb/kjXjP/sPx/wDpOtYv/Bcb/kXfhx/196j/AOg21AHin/BIP/k8a1/7Al7/AOgrX6q6tY2ep6dNp+oWsF3aXKGOe3uIlkjlU9VZWyCD6Gvyq/4JB/8AJ41r/wBgS9/9BWv1doA5H/hVXww/6Jx4R/8ABFbf/EUf8Kq+F/8A0Tfwj/4Irb/4iuuooA/Fn46/EXx/pHxt8Y6VpPjnxJYWFh4iv7e0tLTV54obeJLiRUjjRWCoiqAAoAAAAFeaeINX1TXdUk1LWtRvNRvZcCS6vLhppXAAAy7Ek4AAHPQV037Rv/Jwnjz/ALGnUv8A0qkrjKAN/wAO+OPGfh/TzYeH/Fuu6Tas5kaCw1OaCNnIALFUYDJAHPsPSvtb/gkVJJ8TNZ8dxfEaRvF8em29g1kniE/2gLUu0+8xibdsLbVztxnaM9BTv+CZn7O3wf8Aix+z5feJfHvhL+1dTh8QXFok/wDaFzDiJYYGVdscijgu3OM81e/bktYP2P7Dw3e/s8p/wiE3i6W5i1psm++1LbiIwjFz5gTaZpPu4zu5zgUAfZf/AAqr4X/9E38I/wDgitv/AIivNP2yPhx8PdM/ZX+IGoad4D8MWl1b+Hbp4Z7fRreOSJxGcMrBAQR6ivnP/gnD+0j8Zvij+0pD4V8c+MP7U0ltKurg2/8AZ1tDmRAu07o41bjJ719Z/tuf8mi/Eb/sWrv/ANFmgD8cvhT/AMlR8N/9hm0/9HJX7vivwJ0m9udM1W21Kyk8u5s5kngfAO11YMpweDggda93/wCG1/2lv+ijf+Uey/8AjNAHmX7RH/JwfjrP/Q0aj/6VSV+k3/BNHwF4F139jLwnqet+CvDuo3sz3okubzSYJpXxeTAbnZSTgADk9AKvfDr9lL4DeOvh9oXjfxT4H+3a74l0u21XVbv+1LuP7RdXESyyybElCrud2OFAAzgACvlv9qf4z/Ej9nL446x8IPg74i/4R3wboCwNp2mfY4LryDPAk8v72dHkbdLLI3LHGcDAAoAw/wDgrroeh+Hf2oLDT9A0XTtKtG8MW0pgsLVLeMuZ7gFiqAAkgAZ68D0r07/ghv8A8hz4k/8AXtpv/oV1XYfsY+APCn7VvwmuPiX8edL/AOEq8T2mqy6RDf8AnyWe20ijikSPZbtGhw80pztyd3J4Fc/+3LbQ/sfWPhu7/Z4T/hEJvF0lzHrTZN99qW3ERhGLnzAm0zy/dxndznAoA9V/4LA/8meTf9h2y/8AalflNXq3xg/aS+M3xR8HN4W8c+L/AO1NKadLg2/9n20P7xM7TujjU8ZPGayP2VvDujeLv2jvBfhjxDZ/bNK1bWoLW8t/MZPNjZsMu5SGHHcEGgDgKK/Wb4h/sbfs5aZ8P9d1Oy+HvlXVnpdzPA/9r3h2OkTMpwZcHBA61+TJOTmgAro9D+IHjrRdKi0zRfGniLTbKHPl21nq08MSZJJ2orADJJJwOpNc5X6O/sE/swfA/wCI/wCyt4Z8X+MfBf8AaOs35uxc3P8AaV1F5my6ljX5Y5FUYVVHA7UAd7/wSL13W/EP7Lt9f6/rOoardjxNdRi4v7p55AghtyF3OScAk8dOT61wX/BZ7xP4m8MaX8PX8OeJNX0hrmbUROdPvpLfzQottu7Yw3YycZ6ZPrXnf7Zvj/xZ+yn8WoPhn8BtV/4RXwvc6VFq0th5Ed5uupXkjeTzLhZHGVhjGN2Bt4HJrov2Gp5f2wbzxLa/tDt/wl8XhCO1k0VcfYfsrXBlEx/0by9+4QRfezjbxjJoA+Mv+Fq/E/8A6KP4u/8AB7c//F0f8LV+J/8A0Ufxd/4Pbn/4uv1Q/wCGKP2aP+ic/wDlZvf/AI9XA/tUfsmfALwd+zj408UeHfAv2PVdJ0We5s7j+1LuTypFXKtteUqcHsQRQB+dc3xQ+JM9vJBcfEHxXNFKpR0fXLkqykYIIL4IIrk62/hrZWup/EPQtMvovNtb3VbaCePcRvR5VVhkcjIJHFfrJ/wxR+zR/wBE5/8AKze//HqAPyAorpPjHpljonxc8U6LpkHkWOm65eWtrFuLeXFHO6ouTknCqBk8199/sGfsv/A/4jfsr+GPGPjHwV/aGs6gbr7Tc/2ldReZsupY1+WORVGFRRwO1AHW/wDBGn/k0u9/7Gm7/wDRNvXnP/Bcn/kGfDb/AK7an/K1r7L+DPwz8F/CnwlJ4Z8B6P8A2Vpct0920H2iSbMrKqs26RmbkIvGccV8af8ABcn/AJBnw2/67an/ACtaAPIP+CPP/J4C/wDYv3n846+7P+CiOpalo/7G3jfU9I1G70+9t7a2MNzaTtDLGTdwglXUgjIJHB6E18J/8Eef+TwF/wCxfvP5x19x/wDBSv8A5Mg8e/8AXta/+lkFAH5R/wDC1fif/wBFH8Xf+D25/wDi6P8AhavxP/6KP4u/8Htz/wDF1yNFAHXf8LV+J/8A0Ufxd/4Pbn/4uv1c/wCCbGqaprX7GPg/U9Z1K81G9n+2+bdXlw00smL2cDc7Ek4AAGTwABX461+v/wDwS8/5Md8Ff9v3/pdPQB8Y/wDBZX/k7a0/7Fe0/wDR1xXpP/BDb/j++JX/AFz0z+d1Xm3/AAWV/wCTtrT/ALFe0/8AR1xXpP8AwQ2/4/viV/1z0z+d1QB+glFFFABRRRQAUUUUAfL/APwV6/5M3vP+w1Zf+hNX54fsVf8AJ2/w4/7Gey/9GrX6H/8ABXr/AJM3vP8AsNWX/oTV+eH7FX/J2/w4/wCxnsv/AEatAH7J/E7/AJJt4h/7BN1/6Javwdr97fF+nyat4T1TSoZFjkvrKa3R3BKqXQqCcdhmvzt/4ds+Pv8Aoo/hz/wFn/woA+JKK+2/+HbHj7/oo/hv/wABZ/8ACj/h2x4+/wCij+G//AWf/CgD0v8A4Ijf8ka8Z/8AYfj/APSdaxf+C43/ACLvw4/6+9R/9Btq91/YD+Aet/ADwRrug63r1hq8mrait3HJZxuixgRhNp3d+K8K/wCC43/Iu/Dj/r71H/0G2oA8U/4JB/8AJ41r/wBgS9/9BWv1dr8ov+CQf/J41r/2BL3/ANBWv05+L/i+28AfC/XvG15Zy3lvoOny3stvCwV5VRdxVSeM8d6ANHxpfy6T4Q1TVoI0klsLGa5jR87WZI2YA47ZFfnL/wAPI/ih/wBCH4R/8mf/AI5XoXiz/gop4F1nwrqekR/DzxFG9/ZTW6u11BhS6MuTz71+dlAH6SaN+wv4A+KOjWnxM1fxh4ksr/xnAmu3draeR5NvLdqJ3jj3RltitIQMknAGTVn/AIdufDD/AKH3xd/5Lf8Axuvp79nL/k3rwH/2K2m/+ksddnQB+efxL+Ker/sKeIE+Dnw/0+y8S6XqNuuvyXuvbhcJNMzQtGPJKLsAtlIyM5Y89KufCy+k/wCCgct7p3xHVfCyeAQk9i3h4c3Ju9yuJPO3/d+zrjbj7xz2rzf/AILOf8nX6Z/2Klr/AOlFzXe/8EOP+Q98SP8Ar203/wBCuaAPfP2Y/wBjnwV8EvijH440HxVr+o3cdnLa+RfeT5ZWTGT8iA5GPWu9/bc/5NF+I3/YtXf/AKLNW/2pvi/pnwQ+Fj+ONX0e71W1S8itTb2kio+ZM4bLcYG2vmDXv2x/Cvx/0W6+Cmi+DtY0nUPHsTaJa6heXETw2sk42LI6qdxUE5OOaAPznor7b/4dsePv+ij+G/8AwFn/AMKP+HbPj7/oo/hz/wABZ/8ACgD7x/Z3Gf2fPAo9fC+nf+ksdeK/tD/sT+Bfi98XNU+IGteLvEdje6qIRJb2fkeUnlxJENu5CeQgJyepNe//AAu0Ofwx8NPD3hq6njnn0XSLWwlmjBCStFCsZZQeQCVyM1u0AeZ/sr/BbQ/gV8OJ/B2gatqOp2s+pSX5mv8AZ5iu6RoVGxQMYjHbPJrG/a7/AGc/DX7QVroMHiPXtW0tdAe4eD+z/LzIZRGDu3q3TyxjHqa9looA/M79uP8AY88FfBH4FSeNtC8Va/qN2mowWggvvJ8vbJuyfkQHI2+teC/sQf8AJ3nw5/7GO1/9DFfoN/wWB/5M8m/7Dtl/7Ur81v2fvF9p4A+NnhfxtfWc15baDqkN7LbwMA8qo2dqk8A/WgD9rfi1/wAko8Tf9gW8/wDRL1+EVfo9e/8ABQDwT4zs5vBtp4B1+1uPEMbaZFPLcwlInnHlBmAOSAXBOPSvPP8Ah2z497/Efw5/4Cz/AOFAHxJX69/8Etf+THvBv+/f/wDpdPX5M+OtDl8MeN9Z8NTzx3EujajPYyTRghZGikaMsAeQCVzzX6zf8Etf+THvBv8Av3//AKXT0AfG/wDwWZ/5OzsP+xVtP/R9zXmX7Iv7R3if9n6416bw5oOk6o2vpbpP/aPmfuxD5m3bsZevmHOc9BXpv/BZn/k7Ow/7FW0/9H3Necfse/s365+0HPr8WheJdN0hvD627TfbYpH80TeZjbsHGPKOc+ooA+xv2Hv2w/G3xw+OKeB9f8LaBp1mdNnuzPY+d5m6PbgfO5GDu9K+qPi74OsviD8Mtc8E6jd3Fraa7YyWU09vt8yNXGCV3AjP1FfLv7Ev7HXir4HfG5PHGr+L9H1S2XTp7Q29pBKsm6Tbg5YYwNtfYwoA+PPDH/BPD4baJ4j0/WLfxz4rkl0+7iukR/s21mjcOAcR9MivsOs7xZqqaF4Y1HWpIXmj06zmunjQgM4jQuVBPGTjFfGv/DyfwD/0TjxH/wCBUH+NAG74z/4J7/DjxJ4x1bxFdeOPFUU+r3897LHF9n2I8sjOQuY84BbjNfRH7O/w00v4Q/CLS/h/o2oXl/ZaUZjFcXm3zX8yV5TnaAOC5A46AV8tf8PJ/AP/AETjxH/4FQf40f8ADybwD/0TjxH/AOBUH+NAH23XwP8A8Fyf+QZ8Nv8Artqf8rWvqv8AZQ+M+lfHX4ZTeNNH0W80m3h1KWwMF3IjuWRI2LZXjB8wD8DXyp/wXJ/5Bnw2/wCu2p/ytaAPIP8Agjz/AMngL/2L95/OOvuP/gpX/wAmQePf+va1/wDSyCvhz/gjz/yeAv8A2L95/OOv0T/at+H2ofFb4BeIvh7pl/b6fda3FCkd1cozRxbJ45TuC88iMjjuRQB+ItFfbf8Aw7Y8ff8ARR/Df/gLP/hR/wAO2PH3/RR/Df8A4Cz/AOFAHxJX6/8A/BLz/kx3wV/2/f8ApdPXy3/w7Y8ff9FH8N/+As/+FfbX7Ivw11H4Q/s+6D8PtV1K21G70j7R5l1aoyxyeZcSSjAbngOB9RQB+ff/AAWV/wCTtrT/ALFe0/8AR1xXpP8AwQ2/4/viV/1z0z+d1Xm3/BZX/k7a0/7Fe0/9HXFek/8ABDb/AI/viV/1z0z+d1QB+glFFFABRRRQAUUUUAfL/wDwV6/5M3vP+w1Zf+hNX5rfs4eKNL8E/Hvwh4v1vzv7O0TWre8u/Ij3yeWjhm2rkZOB0zX6h/8ABTnwf4p8c/st3WgeENCvda1J9WtJVtbOLfIUVmLNj0HFfm//AMMx/tAf9Ek8Uf8AgEaAPv3/AIeC/AD/AKmn/wAFK/8Axyj/AIeC/AD/AKmr/wAFK/8AxyvgL/hmP9oD/oknij/wCNH/AAzH+0B/0STxR/4BGgD79/4eC/AD/qav/BSv/wAco/4eC/AD/qav/BSv/wAcr4C/4Zj/AGgP+iSeKP8AwCNH/DMf7QH/AESTxR/4BGgD79/4eC/AD/qav/BSv/xyvl7/AIKYftE/Dz46aP4Qt/Ax1bzNEnvHuhf2YhGJVhC7cMc/6ts/hXkf/DMf7QH/AESTxR/4BGj/AIZj/aA/6JJ4o/8AAI0Aek/8Eg/+TxrX/sCXv/oK1+hn7bP/ACaN8Rv+xavP/RZr4v8A+CY/wV+LHgT9qS317xf4A1zRtNXSLuI3d5bFIw7Ku1c+pxX2h+2x/wAmi/Eb/sWbz/0UaAPxd0LT59W1q00u1Kefe3EdvDvbC73YKMnsMkV9Pf8ADvr4/wD/AFK3/g2b/wCN184fDm4t7P4g6Fd3cyQwW+qW0ksjnCoqyqSxPoACa/Yz/hpv9n//AKK34X/8DhQB474Q/bR+DXw28JaX8O/En/CQ/wBs+EbGHRdS+y6cskP2m1QQS7H3jcu+NsHAyMHFfRvwO+Ivh74r/DWw8deFftf9lai0qwfa4fKlzHI0bZXJx8yHHPSvxZ+O9/Y6p8bfGOqabdR3VnfeIr+4triI5SaN7h2R1PcEEEfWv1M/4JXf8mPeEf8Artf/APpbPQB8ff8ABZz/AJOv0z/sVLX/ANKLmu9/4Icf8h74kf8AXtpv/oVzXBf8FnP+Tr9M/wCxUtf/AEoua0/+CQ/xK8BfDrWPHkvjnxZpegLqEFgtob+by/PKNcF9vrjcufqKAPpL/gr/AP8AJnVx/wBhyy/m9fnt+xH/AMnc/Dn/ALGW0/8ARgr7p/b78ceEfjr+z9L4D+D/AIhsfGfiWTU7e7XStHl864MMZbfJtH8K5GT718p/s3fBX4r/AA8+PPhHxx438A65oXhzw/rEF9quqXtsY4LK3jYM8sjdlAGSaAP1k17ULfSNDvNVu9/2ext5LibYuW2IpY4Hc4Br5h/4eC/AD/qaf/BSv/xyu4+I37SXwGvvh7r1lafFbwzLcXOl3MUUa3oJd2iYAD3JIr8c2xkAelAH71+EdatPEfhLTPEWneZ9j1ayhvbbzU2v5cqB13DscMMivE/jZ+2H8IfhX8StQ8C+Khr41bTBEbj7Jp4ki/eRLIu1i4z8rr265pnwP/aM+Bmk/BTwhpeo/FPw1bXlj4esbe4gkvQGikS3jVlYdiCCD9K+Mf22fhp4++M37Sev/EX4WeEtU8WeFNWS1Ww1nSoTNbXRito4pNj99skbofdTQB+iP7O/xe8J/GnwPN4s8Fi//s6C+exc31v5MnmoiOcKCcjEi859ay/2l/j94D+BUGjzeOf7U2a40y2n2C0E3MQQvuywx/rFx6814F/wTy8W+G/gF8DLvwT8Z9ZtPA/iC41yfUItN1qTyJ5LZ4oUSYKf4C0Uig+qGuW/4KVzR/tF6b4Pt/gaw8eyeHZrx9WXQj9oNkJhCIjJj7u8xSY9djelAGv+0F8XPCX7Yvw9b4N/B/7d/wAJJLdR6mv9s24tbfyYM7/nBb5vnGBj1r5w+JH7Enxq8D+AtX8Ya5/wjn9m6JZyXl35GpF5PLQZO1dgyfbNepf8Ewvgt8VvAn7UMOveL/AOuaNpo0e7ha7vLYpGHbZtXPqcGvsv9t//AJND+I3/AGLl1/6AaAPx1+E3HxW8M4/6DVp/6OSv3dNfg78M7m2sviR4fvLyZILe31a2lmlc4WNFlUsx9gATX7FH9pv4Af8ARW/C/X/n+FAH5E/tDf8AJfvHP/Yz6j/6VSV+pf8AwS1/5Me8G/79/wD+l09fn38VvgD8Z/FXxS8S+J/Dvw28Qano+tazd3+nX1taForu3lmeSOVD3VkZWB9CK/Rn/gnb4Y8Q+Df2RvC/hzxVo93pGq2bXnn2d3Hslj3Xczrke6sCPY0AfEX/AAWZ/wCTs7D/ALFW0/8AR9zXof8AwQ3/AOQv8Sf+uGmf+hXVeef8Fmf+Ts7D/sVbT/0fc16H/wAEN/8AkL/En/rhpn/oV1QB9oftA/Fbwt8G/AH/AAmPjAX39mi7jtT9igEsm987flyOPlPOa8p+G37bfwV8c+PtI8H6H/wkf9pa3eJaWvn6aEj8xzgbm3nA98VJ/wAFQfBvirx1+zA2g+D9Bvta1I61azfZbKPfJsUPubHoMj86+G/2a/gv8Vfh18fPCXjrxx4B1zQfDnh/V4b3VdUvrYxwWcCNl5JG7KByTQB+pfxf/wCSTeKP+wJef+iHr8JK/Yr4nftI/Ai/+G/iCxs/it4ZmuLnSbqKKNL0FndoWCgDuSSBX460AfTXhX9hH45+IfDGm6/p3/CMmz1WzivLfzNUZW8uRA65Hl8HDDivEfjd8PPEHwq+JeoeBfFJtDqumCI3H2SbzYv3kSyLhsDPyuueOtfqn8FP2jfgXpXwb8JaZqHxT8NW93ZaBYwXEMl4A0UiW6KykdiCCK/Oz/goh4m8PeMf2u/FXiLwtrFpq+lXi2fkXlpJvik22kKNg98MpB9xQB9wf8Eaf+TS73/sabv/ANE29ec/8Fyf+QZ8Nv8Artqf8rWvRv8AgjT/AMml3v8A2NN3/wCibesP/gr18NPH3xGsvAUfgbwlqmvnTpNQa7+wQeZ5G8W+zd6Z2Nj6GgD5A/4J9fFTwr8G/j8PGfjFr3+zRpVxa4soBLJvcpt+UkcfKec19yf8PBfgB/1NX/gpX/45XwF/wzH+0B/0STxR/wCARo/4Zj/aA/6JJ4o/8AjQB9+/8PBfgB/1NX/gpX/45R/w8F+AH/U1f+Clf/jlfAX/AAzH+0B/0STxR/4BGj/hmP8AaA/6JJ4o/wDAI0Affv8Aw8F+AH/U1f8AgpX/AOOUf8PBfgB/1NX/AIKV/wDjlfAX/DMf7QH/AESTxR/4BGj/AIZj/aA/6JJ4o/8AAI0AdB/wUP8Ai14S+NHx4t/GHgw339nR6JBZN9ttxDJ5iSSsflBPGHXnPrX0F/wQ2/4/viV/1z0z+d1Xy7/wzH+0B/0STxR/4BGvs7/gkL8MPiD8Ob3x6fHPhDVdAXUY9P8Ashv4PLE5Q3G8L643rn6igD7YooooAKKKKACiiigAoozziigAoopMjGc8UALUMt5aRSGOW6gRx1VpACPwqavyL/4KqMf+G4PFoDdINP4z/wBOUNAH62fb7H/n9t/+/q/40fb7H/n9t/8Av6v+NfgVubGcn86Xc3qfzoA/fT7fY/8AP7b/APf1f8a8x/bSurWf9kz4iQw3MMkj+G7sKiSAlj5Z4A71+LG5vU/nXqH7FDH/AIa4+HOTx/wk1n3/AOmooA82+wX3/Plcf9+m/wAKPsF9/wA+Vx/36b/Cv302L/dH5UbF/uj8qAPwFdHRirqVIOCCMEV+uH/BLS7tYf2IvCKS3MKOJb/KtIAR/ps/avzB/aOYn9oTx3n/AKGnUv8A0qkrjWd+5P50AfWP/BZaWKb9qvTHhkSRf+EUtRuRgRn7Rc+lfKFvb3E+fIgkl29diFsflTHYtjJzj3r7x/4IcqG174kEjOLbTe3+1c0AeZ/8EjYZbT9r+3mu4ngj/sO8G+VSq5wnGTX3/wDtsXtnJ+yT8RUS7gZm8N3eFEqkn92fevNf+Cvi7f2O7gqMf8Tyy6D3evymEjAEZOD15oARQWYKoJJOAB3qwdPvwf8Ajxuf+/Tf4VrfCkZ+KPhoYznWbT/0clfu6EX+6OvpQB+ArI6SFGUqwOCCMEV+uX/BLi6tYf2IfCCS3MKOJL/KtIAR/ps/avy9/aJyv7QfjrjkeKNR4/7epK49nYnJNAH1t/wWNilvP2q9Pms42uIx4VtQXhG9QftFzxkd673/AIIig2Ot/EY3v+jB7fTdvnfJuw1znGetep/8EZ1Dfsn6gW5P/CVXXX/r3tq4D/guN8uifDbbx/pGpdP921oA+7ft9j/z+2//AH9X/GvLv22Lq1n/AGSfiHDDcwySP4dugqJICWOw8Ad6/Fvc3qfzr1T9iAsf2u/h0Mn/AJGO1/8AQxQB5kbC+z/x5XH/AH6b/ClGn3//AD5XH/fpv8K/fMImPuj8qNiEAgD8qAOK/Z9vbOP4C+CI5LqBHXw1p4ZWkAIP2aPgiu0hlimTfFIkinoysCK/DX9oUkfH3xwATgeJtR7/APTzJX6lf8Etwf8Ahh/wazZ5a/xn/r+noA+Pf+CyNtcz/tYWLw28sijwtaDKISM+fc+lehf8EP7e4g1f4kefBLFug0zG9CufmuvWv0B2JuPAJ68ihFQMSuM98UAOryr9uL/k0L4i/wDYu3P/AKBXqteV/twgn9kL4i4H/Mu3X/oFAH4rIrOcKpYngACp/sF9/wA+Vx/36b/Ctv4PEj4s+F8f9Byz/wDR6V+7Oxc/dH5UAfgI6sjlXUqwOCCMEGpo7O8kQPHazup6FYyQa6j9oE/8X58bYxgeJdQx/wCBMlfqZ/wS5CN+w94MOFPzX2f/AANnoA5P/gjhFLD+ydepNE8bf8JRdnDqVP8Aqbf1r6quLm3gIE88URbpvcLn86kRQowoxn2r4J/4LjkjTfhsQSP32p9/a1oA+7/t9j/z+2//AH9X/GljvbOSQRx3cDu3RVkBJ/CvwJ3N6n8691/4JqFz+274DHJH2m6/9I56AP2IooooAKhlu7SKQpLdQow6q0gBFTV+QP8AwVBb/jOLxqA3Q2Oeen+g29AH69wTQzLuhlSQA4yjAjP4U+vk7/gjYd37Jd3k5I8UXff/AKY29fWNABRRRQAUUUUAFFFFAHzZ/wAFWtZ1fQf2SrvUdD1W+0y8XWLNRcWVy8MgUs2RuQg4PpX5gf8AC0fib/0UXxZ/4PLn/wCLr9Mv+CvX/Jm95/2GrL/0Jq/KGgD0X4c/Ez4kT/ELQYJviD4qkjl1S2R0fWrgqwMqggjfyK/bfChcDGM1+BWl3lzp2p22oWcnl3NpMk0L4B2upDKcHg4IFe7f8NqftLf9FIb/AMFFl/8AGaAOd/aC+JHxFs/j344tLPx74ogt7fxNqMcMMWs3CpGguZAFVQ+AAAAAK/Qb/gnN4a8N+N/2RvDXiPxp4f0rxHrV1NercalrFlHd3UwS7lVA8sgZ22qFUZPAAA4FS/DX9lb4D+PPh1oHjnxX4FXUNe8TaVbatq15/ad3H9puriJZZpNiShV3O7HCgAZwABXy5+1b8YviN+zj8ctX+EPwa8RHw34N0OO3k0/TBaQ3QhaeBJ5T5k6PId0kjtyxxnAwKAH/APBZLw74f8OfFvwhbeHtC0zSYZtDkeSOws44FdvPYZIQAE44ya2P+CMPhnw54k1/4gx+I/D2lautva6eYF1CxjuBES1xkrvU4zgZx1wK7X9h7w/pH7XHgzWvFX7QVp/wl+reH9QXT9NuWkay8i3aMSFNtsY1b5mJywJ96pft0WsH7IWm+G779nlP+EOn8WS3MOsupN79qS3EZiGLnzAu0zSfdxndznAoA+zP+FW/DL/onXhP/wAEdt/8RXnn7WfgjwV4c/Zn8da94e8IaBpOq6doF1PZX9hpkMFxayrGSskciKGRgeQQQRX52/8ADan7S/8A0Ul//BPZf/GazPGn7Wfx/wDFvhLUfDPiDx615perWz2t5bnS7RPNicYZdyxBhkdwQaAOc+GvxL+JFx8RtAgn+IPiqSKTVbZJEfWrgqymVQQRv5Br9t6/AnSr2503VLfUbOTy7m0mSaF9oO11YMpweDggda91/wCG1P2l/wDopLf+Cex/+M0Aea/tGg/8NB+Ozj/madS/9KpK/ST/AIJmeBPA+ufsZeFdR1rwZ4e1G9llvhJc3mlQSyvi8mA3OyknAAHJ6AVofDj9lX4D+O/h5oPjjxV4FW/17xNpVtqurXh1O7j+03VxEss0mxJQq7ndjhQAM8ACvlr9qz4yfEf9nP456x8Ifg34iPhvwboSW76dpgtIbryDPAk8p8ydHkbdJK7cscZwMAAUAfoh/wAKt+GX/ROvCf8A4I7b/wCIr42/4K8RJ8N9G8By/DqNfCMmo3F+t63h8fYDdBFtygkMO3ft3NjdnG446mvnP/htT9pf/opL/wDgnsv/AIzXvn7C91P+17f+JbL9oZ/+Exg8JR20uiowFl9la4MomObbyy24Qx/ezjbxjJoA+Jdf8b+Ndf046frni7XtUtCwc297qc08e4dDtdiMj1rAr9B/+CkH7OHwZ+F37NU/inwN4OXS9WXVbW3FyNQuZsRuW3DbJIy84Havz4oAfbSyw3Ec0EjxyxsGjdGIZWByCCOhBrqj8UPicOvxE8Wj/uN3P/xdZXw9s7bUfH2h6fexebbXep28M0eSN6NKqsMjkZBNfrT/AMMV/s0n/mmyf+De9/8Aj1AHT/A74e+ANV+Cfg/VdV8EeG72+vfD1jcXd3daTBLNcSvbozySOykszMSSxJJJJNfmj/wUx0vS9F/bO8V6bo2m2enWUMdj5VtZ26wxJmzhJwigAZJJPHUmtz4jftV/HnwN8Qte8E+FvHTWGheG9UudK0q0GmWkn2e1t5Wiij3vEWbaiKMsSTjJJNeFfFLxx4o+I3je88X+MtTOpazfiMXF0YUi3hEVF+VFVRhVUcDtQB+lH/BGUgfsm6hnv4ru8f8AgPbV5/8A8FyOdE+G3/Xxqf8A6Da18j/Bv9on4w/CrwnJ4a8B+L20nS5bp7t7cWFtNmVlVWbdJGx5CLxnHFfVP7C1zN+19feJbP8AaHf/AITGHwjHbSaKrAWX2VrgyiY/6N5ZbcIYvvZxt4xk0AfA21sZwcetT6XfXumajDf6deT2d3buHhuLeUxyRMOjKykEH3Fffv8AwUi/Zw+DPwu/Zrl8UeBvBy6Xqw1a1txcDULmbEb79w2ySMvOB2r8+qAPSvhb8S/iRcfE3w7BP8QPFMsUusWqSRvrVwVZTMgIIL8g1+2ZIA696/ArSL660zVbbUrGXyrqzmSeCTaDsdWDKcHg4IHWvdf+G1f2l8/8lIb/AME9l/8AGaAPMv2hv+S/eOf+xn1H/wBKpKoaJ498c6NpkWm6P4z8Q6dZQ58q2tNVmhiTJycIrADJJPA6msrxDql/rmv32t6pObi+1K6kurqYqF8yWRi7tgAAZYk4AxVOgD9Wv+CROua34g/Zcvr/AF7WNQ1W6Hia6jE99dPPIEENuQoZyTjJPHTk+tcD/wAFoPEviTw1pnw8fw54h1bSGuZtSE50++kt/NAFtjdsYbsZOM9Mn1rr/wDgjN/yaZf/APY1Xf8A6Itq88/4Lk/8gj4bf9d9T/8AQbWgD4j/AOFo/E3/AKKL4s/8Hlz/APF1DqXxE+IOpafNYah458S3lpcIUnt7jV55I5VPVWUuQQfQ1zNeg/sp+HdH8XftH+C/C/iGzF5pWra1BbXtuZGTzY2bBXcpDD6gg0AYPwgB/wCFseFzjprlnn/v+lfu3XhWkfsc/s5aZqtrqVj8O1iurOdJ4JP7WvTsdGDKcGbBwQOte60ActdfDT4c3NzLc3PgDwvNNM5kllk0a3Z5GJyWYlMkk8kmt3QNL0rRdLj03RdOs9Psoc+XbWcCwxJkknCKABkkngdTVyvze/b0/ad+OHw6/aq8T+D/AAd42bTtG08WhtrX+zrWXy99rFI3zSRsxyzMeT3oA/SGvgf/AILkf8gz4bf9dtT/APQbWvnb/htT9pf/AKKS/wD4J7L/AOM1wfxv+N3xO+L8OmxfEPxKdYXSGlayBs4IPKMm3f8A6pFznYvXPSgDz8AkZxxVrRdU1PR9Ri1DSL+6sLyAkxXNrM0UsZIIO11IIyCRwehNe6f8E2Ph34O+KP7SA8LeOtHGq6SdHubj7OZ5If3iGPa26NlbjJ796/QL/hiv9mj/AKJsn/g4vf8A49QB+VX/AAtH4m/9FF8Wf+Dy5/8Ai6P+Fo/E0/8ANRPFn/g7uf8A4uv1V/4Yr/Zo/wCibJ/4OL3/AOPUf8MV/s0f9E2X/wAHF7/8eoA9T+BU01z8EfB1xczSTTTeHbB5ZZXLPIxt4yWZjySTySas654C8C61qkupax4L8PahezY825u9KgmlkwABudlJOAAOT0ArV8P6XY6JoNlo2mQeRZadbR2trFuLeXFGoVFySScKAMk5r86v29P2n/jj8PP2q/FHhDwh43bTtG0/7L9ltRptrL5e+1hkb5njZjlmY8nvQB+iPhzQtE8P2BsdB0ew0q1LmQ29japBGXIALbUAGTgc+1XwQTjNfj//AMNqftL/APRSX/8ABPZf/Ga+vP8AglN8a/ib8X7zxwvxE8SnWRpEdgbIGzgg8oyG43/6pFzny0656e9AH2LRRRQAUUUUAFFFFAHnn7Tfwk0f42fDCXwNr2pX+nWUt3Fcmex2eYGjJIHzgjBz6V85f8O3Phd/0Pfi/wDO2/8AjVfaFFAHw94t/wCCdnwy0nwpqeqw+OPFryWNlNcIr/ZtrFELAHEfTIr85PlLegr97fFOnHV/DOo6SJfJN/Zy24k27tm9Cu7HfGc4r4LH/BM+bv8AGKP/AMJ0/wDyRQBwHgb/AIKC/Enwt4J0fwxZ+CvCk1tounQWEMsoud7pFGsas2JAMkKCcCvn39oz4nan8YfixqXxA1vT7Owv9TSBJbez3+UnlRLENu4k8hATz1rn/iToH/CKfETX/C32r7V/Yeq3On/aNmzzvJlaPftycZ25xk4zX09+yx+xBJ8ZvgfpPxDT4kJow1R7hPsR0Yz+X5U7xff85c52Z6cZoA9u/wCCI3/JGvGf/Yfj/wDSda9z/a5/Z18NftBWeh2viXW9X0tNAknkgOneVmUyiMHdvVunljGPU1W/Yf8A2fn/AGe/ButaC/ilfEH9r363nnCw+zeViMJtxvfPTOciqn7cH7SI/Z30/wAOXT+ET4hHiCW5jCjUPsvkeUIznPlvuz5ntjFAHlH/AA7c+F3/AEPfi/8AO2/+NVyHx+/YK+HPgH4J+KvGun+MfFF1d6DpM97BBcG38uR40LBW2xg4JHODT/8Ah5jF/wBEcf8A8KMf/I9cv8bf+CgEXxB+EXiTwR/wqx9PPiDTJrEXf9u+b5HmKV37PIG7GemRQB8SnrRRRQB9eeB/+CgvxJ8L+CdG8M2fgvwpNb6Np0FjDJL9p3ukUaxhmxIBkhQTivWfAP7O3hj9sDwtb/tA+Ntc1bQtb8UF47nT9G8v7JCLZjaps81WflYVY5Y8k44xXG/Dv/gnbL4q+H2heKF+LCWo1vS7a/8As50Av5PmxLJs3eeM43YzgZx0r7W/ZT+F7fBr4G6R8PG1oawdKe4b7aLbyBL5s7y/c3NjG/HU9KAPnT/h258Lv+h78X/nbf8AxqvYf2SP2Z/C/wCz7e67c+Gdf1jVDr8cCXA1HysRiIyFSuxV6+Yc59BXF/tlftiL8BPitbeC38ANrxuNKi1D7UNW+zbd8kqbNvlPnHlZznvW9+xB+0+P2iL/AMR20fgw+Hv+EfitpCx1L7V5/nGQY/1abceX75z2oAwf+Cv/APyZ1cf9hyy/m9fmt+z34QsPH/xt8LeCtTubi1tNe1aGymnt8eZGrtgldwIz9RX6U/8ABX//AJM6uP8AsOWX83r89v2I/wDk7n4c/wDYy2n/AKMFAH3R4d/4J3fDPR/EFjq9v448WPLYXUdzGr/ZtrMjBgD+76ZFfYUe7HzdadQelAH4Z/tD4/4aD8dZ6f8ACUaj/wClUlfV/wCx7+xR4A+L/wCz1oXxB1jxZ4jsb3VWuRLb2fkeUnl3EkQ27kJ5CA8nqTXZ/ET/AIJ2TeKfiDrvif8A4Wylr/bWqXN/9n/sAv5XmytJs3eeM43YzgZx0rLj/aSX9jhB+zxJ4PPjBvCnznW11H7CLr7T/pWPJ8uTbt8/Z985254zigDrv+Hbnwu/6Hvxf+dt/wDGq9i/ZF/Zo8Lfs+3uu3HhrXtY1Q6/HAlwNR8rEYiMhXbsVevmHOfQVp/sa/Gz/hffwquPGqeHDoK2+qy6f9kN59p3bI4n379idfNxjHbrzXrdAHy1/wAFgf8Akzyb/sO2X/tSvymr9Wf+CwP/ACZ5N/2HbL/2pX5ofBDwb/wsP4u+HfA/9of2f/b+oxWQu/J83yN5xu2ZG7HpkUAZPgjTYda8aaRo9zI8cOoX8FtI8eNyq8iqSM8ZANfoyf8Agm78Lf8AoevF/wCdt/8AGq53wl/wTim0TxXpmtf8LcSf+zr2G68r/hHyvmeW4bbn7QcZxjOK+8u1AH4P/FDRLfwz8S/EXhu0mlmt9H1e6sYZJcb3SKZkDNjjJCgnFYVdh+0N/wAl+8c/9jPqP/pVJXH0AfqX/wAEZv8Ak0y//wCxqu//AERbV55/wXJ/5BHw2/676n/6Da14/wDsY/tix/AX4Rz+CW8ANrxn1WXUPtQ1b7Nt3xxps2+U/Ty85z36Vzv7c/7TqftEWfhqBPBjeHv+EekunJOo/avP84RDH+rTbjyvfOfagDnP2GfhDofxu+OI8EeINT1DTrRtMnu/PsNnmbo9uB84Iwdx7V9d+Kf2PfBP7P3h29+NnhvxP4g1PV/AkDazZWWo+T9muJYfmVJNiK2098EH3r42/Y6+MafAv4wjx0/h864F0+azFoLv7P8A6zb82/Y3Tb0x3r6D+OP7f0PxE+EHiPwN/wAKtfTjr+my2Qu/7cEvkbxjds8hd2PTIoAr/wDDyP4pf9CL4Q/K5/8AjtH/AA8j+KX/AEIvhD8rn/47XyD4O0oa54s0zRDP5H9pX0NqJdu7y/McJuxxnGc4r7p/4dnTf9Fjj/8ACcP/AMkUAcp/w8j+KX/Qi+EPyuf/AI7XzL+0P8StT+Lvxd1T4g6zYWdje6sIRNb2e/yk8uJIht3EnkICeepNfYv/AA7Om/6LFH/4Th/+SK+Rf2o/hl/wp344az8OzrI1g6QICb0W3keb5kCS/c3NjHmY6npQB9C/sJfsheCPjp8FZ/Gmv+Jtf027h1iewEFgYfLKokTBvnRjk+Ye/auV/wCChv7NPhT9n2z8KS+G9e1jVG197tZxqPlfu/JEJXbsVevmnOfQV9Yf8Eaf+TS73/sabv8A9E29dp+3R+zXJ+0Rb+Gok8YL4eHh5rpsnTvtXn+cIh/z0TbjyvfOfagD8xf2X/i/rPwQ+Jg8b6BplhqN6LKWz8i/3+VtkKkn5CDkbfXvX0V/w8j+KX/Qi+EPyuf/AI7XV/8ADs6f/osUf/hOH/5Io/4dnT/9Fij/APCcP/yRQByn/DyP4pf9CL4Q/K5/+O0f8PI/il/0IvhD8rn/AOO11f8Aw7On/wCixR/+E4f/AJIo/wCHZ0//AEWKP/wnD/8AJFAH3P8ADPWrjxJ8N/D/AIivIoobjV9Jtb2aOLOxHliVyq55wCxAzXz9+0H+xJ4C+Lnxd1b4g614t8SWV7q/k+bb2fkeVH5cKRDbujJ5EYPJ6k19C/D7RD4Z8BaJ4ba5+0nR9Mt7Ez7Nnm+VEqbtuTjO3OMnGa2KAPxr/bv+DWg/Az41Q+C/D+q6jqNrLo8F8Zr/AGeYHeSVSvyKBgCMds8mvpD/AIIbf8f3xK/656Z/O6r1v9sz9jiX48/F2LxsvxATQhFpcNgLQ6SbnOx5G37/ADU6+ZjGO3Wuk/YX/Zjk/Z2ufEsj+Ml8QjxCtquBp32XyPJMv/TR92fN9sY96APoWiiigAooooAKKKKACisL4h+M/CvgTw82veMNds9G0xZVia7u5NkYdvurn1ODXB/8NPfs/f8ARW/DH/gYP8KAPT9cv4dL0W71O53+RZW7zy7BltqKWOB3OAa+Xh/wUG+AWOV8V/8AgpT/AOO16B4z/aM+BmseD9V0nTPij4dur6/sJra1t4rvLzSvGyoijHJLEAfWvzF/4Zh/aBz/AMkk8Tf+AZ/xoA4n4w61ZeJfi34p8R6Z5v2LV9cvL2281Nr+XLO7ruGTg4YZGa+1v2Hv2wPhF8J/2atA8DeKR4gOq6dJdtP9k09ZIv3lzJIuGLjPyuM8dc18Ia5pt9o+tXekapayWt9YTvb3VvIMPDKjFXRh2IIIP0qrQB+2n7Nfxv8ABfxy0DUda8E/2kLXS7oWtx9vtRC28qGG0BmyMGvJ/wDgpd8A/Hvx10rwhbeB/wCyw2iT3kl2b+7MIxKsIXbhWz/q2z07V4t/wSU+LPw1+HXwr8U2HjjxrpGhXV7rSTW8N7PsaRBCo3AemQR+FfWX/DT37P3/AEVvwx/4GD/CgD80fj5+yX8VPg78PpPGnjE6EdMjuY7ZvsV+0sm9yQuFKDjj1rwg9Tiv0h/4Kb/Gr4T+Pf2XLnQPB3j7RNZ1NtWtJltLS43yFFLbmx6DNfm8eCaALnh/T5tW1yz0u22effXCW8W9sLvdgoyewyRX0/8A8O+Pj7/e8Kf+DV//AI1Xzd8ObiCz+IOhXl1MkNvb6pbSzSucLGiyqSx9gATX7F/8NO/s/f8ARW/DH/gYP8KAO2+D+i33hv4T+GPDup+V9s0jRLOyuRE25PMigRH2nAyMqcHAryP42/thfCT4U/EvUPAviseIDqumLEZ/smnrJF+8iWVdrFxn5XXPHXNdN/w09+z9/wBFb8Mf+Bg/wr4K/bb+Gvj740ftJ698RvhV4T1Pxb4U1aO1Ww1nS4fNtrkxW0cUmxu+2RHQ+6mgDif+CiXxd8I/Gr452Xi3wZ/aH2CDQoLGT7dbiGTzElmc4AZuMSLzn1rqP+CaPx98B/ArU/GFx44/tXbrkNmlp9gtBNzE0xfdllx/rFx1715t/wAMxftA/wDRJPE//gGf8aP+GYv2gf8Aoknif/wDP+NAH0d+37+1l8KfjH+z5N4N8IDXRqT6nbXK/bbBYo9iFt3zBzzyO1fKH7NnivSfA/x68I+L9c8/+ztE1mC8uvs6b5PLRsnauRk/jXQ/8MxftA/9Ek8T/wDgGf8AGqPiX9nr42+HvD95rut/DPxBY6bp8DT3d1Pa7UhjUZZmPYAUAfoT/wAPB/gD/c8V/wDgqT/47R/w8H+AP9zxX/4Kk/8Ajtfljp9rcX1/BZWcLzXFzKsUMSDLO7HCqPckgV6n/wAMw/tA5/5JJ4m/8A//AK9AH30f+Cg/wB7J4r/8FSf/AB2vAvjb8AfHv7VfxK1D46fC5tKHhXxKIksP7WujbXWbeNbaTfGFYL+8hfHzHIwe+K+M9Z02+0jWrrSdStntb2xne3uYJBhoZEYqyMOxBBB+lfpf/wAE7/jn8IPBP7Ivhfw54r+ImhaTq1q94biyurnbJFvu5nXcMd1ZT9CKAPS/+Cd3wi8X/Bb4F3fhHxmdP+3za7PfJ9huDNGYnihUZJVcHMbcY9K96ryb/hp79n7/AKK34Y/8DB/hXVfDD4p/Dv4jTXkXgXxfpevPp6o12tjNv8kPu2lvTO1sfQ0Aef8A/BQD4VeKvjH+z/J4N8IGx/tF9UtrkfbZzFGETdu+YKeeRxivjb4a/snfFX4G+PtI+MHjY6EfDngm8TV9VFhftNceRCdz+WhRQzYHAyM1+jXxE8a+FPAfh8674x16z0XTRMsP2q8k2R72ztXPqcH8q8O/aR+NXwo+IvwF8W+BfA/j3Rdd8SeINInsdK0uyuN895cOuEjjXuxPAFAGGP8AgoN8AQMFfFZ/7hKf/HaD/wAFBvgCf4fFf/gqT/47XwKf2Yv2gc/8kk8T/wDgGf8AGgfsxftA/wDRJPE//gGf8aAPYfFf7FXxm+IvinUviD4ebw7/AGR4svZdZ077TqLRzfZ7lzNHvXyztbY65GTg55r5z+OPw71/4U/Em/8AAnig2h1bTBEbj7JMZYv3kSyLhiBn5XXPHXNftR8D7C90v4LeENM1G2ktbyy8P2MFzBIMPFIluisjD1BBB+lfnb/wUP8AgZ8YPGn7XXirxH4V+HevarpN2tmLe8tbbdHLttIUbac9mVh9QaAPjuvVf2aPgB46+O0msReBTpQfQlga8/tC7MPEu/ZtwrZ/1bZ9OPWpP+GYv2gf+iSeJ/8AwDP+NfUP/BNaKT9nK/8AGE/x0X/hAo/EUVkmkHXP3H24wmYyiP12ebFn03igDzD/AId8fH3+94U/8Gr/APxqj/h3x8ff73hT/wAGr/8Axqv0W+Hvxs+E/jvxENB8H+PdF1rUjE0wtbO43ybFxubHoMiu9oA/MPwB+wX8ddG8daLq92fC5gsNSt7mXZqjltiSqzYHl8nANfp5UGp3trp2nz399OkFtaxNNNK5wsaKCWY+wAJry3/hp79n7/orfhj/AMDB/hQB554p/bu+B3h3xPqWgaivif7ZpV5LZ3Hl6WjJ5kblG2nzORlTg185fGv9n3x9+1R8StQ+OvwvOlDwr4oEQsP7WujbXX+jxrbSb4wrBf3kL4+Y5GD3xXyl8br2z1P4zeLdT065jubO91++ntp4zlJY3uHZXU+hBBH1r9Vf+CXP/Jjvgz633/pbPQB43+zz8T/DP7F3gOT4R/GRb0+Ibu9k1qP+w4RdwfZplSNMuxQht0D5GOmOea+jP2aP2h/AHx2udYi8CjVgdCWFrz+0LQQ8Slwm3DNn/Vtnp2r4M/4LLf8AJ2ll/wBitaf+jritv/gkN8S/AHw5vfHsvjrxbpegLqMenrafbptnnlDcb9vrjeuf94UAfe/7QfxX8L/BrwF/wmPjAXx0z7XHaf6FAJZPMcMR8pI4+U85rw//AIeD/AH+54r/APBUn/x2sP8Ab+8beE/jx8Aj4E+Dmv2XjTxIdVt73+y9Hk86fyIw4eTb/dXcufqK+DPGfwF+MnhHwxd+I/Evw517S9KsVVrm8ubbbHECwUFj7swH40Afof8A8PB/gD/c8V/+CpP/AI7R/wAPB/gD/c8V/wDgqT/47X5V0oGTigD9U/8Ah4P8Af7niv8A8FSf/HaP+Hg/wB/ueK//AAVJ/wDHa/PzSv2b/jtqel22pWHws8R3FpeQpPbzR2hKyxuoZWBz0IINWP8AhmL9oH/oknif/wAAz/jQB99/8PB/gD/c8V/+CpP/AI7XqP7M37Q3gD47T6zH4HGrA6EsLXf9oWghGJd+zbhmz/q2z+Ffj18R/A/i7wBry6J408P3uiai8C3C2t5HskMbEgPj0JVh+Br7a/4Ibf8AH98Sv+uemfzuqAP0EooooAKKKKACiiigD5h/4K5xSTfse3kcMTyOdasjtRST95vSvyp/s7Uf+fC6/wC/Lf4V++ZAJyQM0uB6CgD8Jvhnp+oD4keHybG5AGrWpJMLf89V9q/dj5cZ96CARyBRgYxjigD8Pv2jLC+f9oTx46WVyVbxTqRBELcj7VJ7Vxn9m6j/AM+F1/35b/Cv30AAHAFLgegoA/Ae5t7m3AE8MkWegdCufzot7W5nBMEEsuOuxC2Pyr7S/wCC3HHxk8GY/wCgBJ/6UNW3/wAEOQf+Eh+I+RkfZdN/9CuaAPhSSzvYV3yW08S9NzxkD86iijkllCRqzuTgBRkk1+rX/BXoH/hjq628f8Tuy/8AQmr88/2KAf8Ahrr4dDr/AMVNZ/8Ao0UAecDT9SB4sbr/AL8t/hR/Z2o/8+N1/wB+W/wr98wBjpS4HpQB+AcqPGxVwVYHBB4Ir9df+CV3/Jj3hH/rtf8A/pbPX5eftHhh+0J473f9DTqXB7f6VJX6if8ABK8EfsPeEcjrLfke/wDps9AH0NUVzc21vt8+aKLd93e4XP51IpySMEY9a+Df+C4xI0H4b4JH+k6l/wCg21AH3ZDe2csgjiuoJGP8KSAn8q80/bZUv+yV8RI0Qs7eG7sKqjJJ2Gvz3/4JA5P7Ylv1IGhXv8kr9WG27hlc++KAPwr+Fen36/E/w4zWNyFGsWhJMLcDzk9q/dVcHOB3owPQUAADAGKAPw0/aHz/AMNB+Osf9DRqP/pVJXLJZX0qB47W4kU9GWNiD+OK6n9ofn9oLxyQf+Zo1H/0qkr9SP8AgloD/wAMPeDyef3l/g+v+nT0AfkVPbzwHE8UkRxnDqVP6191/wDBECeCDWviO1xPFEGt9N273C5+a59a4X/gs0GH7V+ndgfClrgev+kXNfJY3bOG49M0Afqn/wAFcpoL39kWaCylS4l/t2zOyFg7Y+fnA5r4E/Yos7yD9rX4eTT2s8UcfiK1Z3eMqqjeOST0r0z/AII/hj+2DAeo/sG9/D/V1+gv7bw/4xE+I2B/zLd12/2DQB6SuoaecAXtsSeABMv+NWGK7MkcV+EvwmJ/4Wt4Z5P/ACGrTv8A9Nkr92yBigCudQsFO03tsCOCDKvH60n9oadnP261z/12X/Gvw7/aF4+P3jkD/oZtR/8ASmSuRII6n9aAP34t54LhS0EqSKDjcjBh+lfBn/BccAaR8NsDGZ9T/wDQbWvQ/wDgjOf+MTb/AJyf+Equ/wD0RbV55/wXIIOk/DYd/P1Pr3+W1oA8b/4JCSxQ/teo88qRp/YF58zsAOsfrX6pf2jp/wDz/wBt/wB/l/xr8CwSOhx+NKoJ/i/WgD90fi7f2D/CrxMiXluztot4FAlUknyH4AzX4bDTtR/58br/AL8t/hWz8ICf+Fs+Fxk/8hyz/wDR6V+7eB6UAfgJKsivskBDA4II5Ffrn/wS/vbOH9iHwbHLdwRuDfZVpQCP9Nn7Zr8uf2gefj142IIwfEuoY/8AAmSuRctkEtn05oA+s/8AgsPFLfftW2U1lE9zGPDFou+Fd658644yPrXyoNP1IDAsbr/vy3+FfqF/wRq5/ZLvc8/8VTd9f+uNvX1lgegoA/Kz/gkTDNZftcJNexPbxf2DeDfMpRc5j4yeK+2f+CkNza3X7FXjqC2ninme2tdscThmb/TIOgHNcj/wWFGP2P2I4/4qCz/lLXw9/wAE1Cf+G3vAQzx9quv/AEjnoA8TOnagBk2NyAOpMLcfpVdgVODX7s/GPA+EXionAA0K85/7YPX4TEe46UAfuf8AAH/khHgr/sW9P/8ASaOunmvLKKQxy3cCOOqtIAR+Fcx8ACD8B/BJByD4a0/n/t2jr8rv+CoJz+3H42APQ2Oeen+g29AHX/8ABY2WKb9rG0eCVJE/4Ri0BKMGGfOuPSvTP+CG3/H98Sv+uemfzuq+ByG2ZJ4z6198f8ENv+P74lf9c9M/ndUAfoJRRRQAUUUUAFFFFABRXgn/AAUf+IPjD4Y/s03PirwRrDaVq0eqWsCXKwRy4R2YMNsisvOPSvjP9l/9rH4/+Lf2ivBXhnX/AIgSXel6trtra3tudMtE82J5AGXcsQYZB6gg0AfqPRWR46urnT/Aus31pL5Vza6dcTQyYB2OsbFTg8HBAr8lB+2l+0t/0UqT/wAFFl/8ZoA/YKivx9/4bS/aW/6KXJ/4KLH/AOM1+jP/AAT88b+KfiN+yv4e8X+MtVOp6zfTXi3FyYUi3hLqWNBtjVVGFUDgUAfIX/Bbn/ksvgz/ALAEn/pQ1fHnhnxN4k8ONM3h7xBqmktcACY2F7JAZQM43bCM4ycZ9TX7Q/Gr4C/Cn4t61Z6r8QfCq6xd2EBt7aQ3txD5cZYsVxE6g8knJri/+GLP2af+iax/+De+/wDj1AH5Na/428Z67p5sNb8Xa7qdoWDm3vdSmmjLDodrMRketZOmXt5p2oQ3+n3c9pdW7iSGeCQxyRMOjKwwQR6iv0C/4KO/s4fBj4X/ALNNx4p8EeDE0vVk1S1gW5GoXM2EctuG2SRl5x6V+ex6mgDq/wDhZ/xK/wCih+K//B3cf/F0f8LP+JX/AEUPxX/4O7j/AOLrL+H9nbah460XT7yIS293qVvDMhJG5GlVWGRzyCa/Ws/sWfs05/5JrH/4N73/AOPUAfkDeXFxd3ct1dzyTzzuZJZZXLPIxOSzE8kk8kmtzQ/HfjfRdMj03R/GXiDT7OLJjtrTVJoYkySThFYAZJJ6dTX6xf8ADFn7NP8A0TWP/wAG99/8eo/4Ys/Zp/6JrH/4N73/AOPUAcn/AMEhNb1rX/2X9Svtd1e/1S6Hii5jE99dPPIEEFsQoZyTgEnjpyfWvNP+C4//ACAfhv8A9fOpf+g21fY3wZ+Gfgr4U+FpfDngPRRpOmTXTXb24uJZsysqqzbpGY8hFGM44qh8b/g18OPi9DpsXxC8OLrKaQ0rWQa7mh8oyBQ/+qdc52L1z0oA/Evw/rWsaDqAv9D1a+0y7ClBcWVy8Mm09RuUg4PpXs/7G/xB8e6n+1T8P7DUfHHiS7tbjxFapNBPq87xyqZBlWUvgj2NfSf/AAUg/Zx+DPwv/Zpn8UeB/BiaXqy6ra24uRf3MxEbltw2ySMvOBzjNfJP7Ef/ACdz8Of+xltP/RgoA/ayisf4g3tzp3gHXNQs5fKubTTLiaGTAOx1iZlODwcEDrX5K/8ADaP7S2Mf8LLl6f8AQIsv/jNAH6t3fw4+Hl1dy3V14C8MTTzu0kssmj27PIxOSzEpkkkkkmvzB/4KLeJvEngv9r3xR4d8HeINV8PaNaR2Rt9N0m9ktLWHdaQs2yKMqi5Yljgckknkmvvi6+MV/wCHfhv4TivrQ6j4kv8AQLO81Fpj5axyvCpYsFHUtuO0YArx7x3ceBPGnim68S+K/g/4O1bVr0J9pvblJTJLsQIuTu7Kqj6AVoqUmro+hwXC2bY2hGvRpe69rtK/3su/8EqdI0nx/wDs132uePNMs/FGpp4kubdL7XIFvp1iWG3KxiSUMwUFmIXOMsT3Nebf8FovC/hnw5ovw8bw94d0nSTc3Goic2FjHAZdq22N2xRnGTjPqa3PDP7U/hT4Q+OI/hT4U+G+kaLa3V6j3L2IkWCO5mVACVLEsSBGCR049KzvF/xy1H4rfGpfA3xL+BXhnVbHRHuXtL27+0OII2AIkU5C4fZGOPT2qeVnH/YuNdX2UY3lzcmjTtLs+3rsfB3h/WtY0HUBf6Hq19pl0FKC4srl4ZNp6jchBwfStbUviF4+1HT5rHUPHHiS7tbhCk0E+rzyRyqeqspYgj2Nfd/9j/Bn7Z9k/wCFIeAftJTzPI/eeZt6btu/OPepT4e+EYHPwH8D/wDfqb/4qr9jM9VcGZ072pLT+9H/ADPgj4S/8lV8M/8AYatP/RyV+7pr4F8Lap8CrnxrdaXonwe8DHWdBeOeYRwTjyGBBVlbdg4OOnQ16v8ABf8Aay1LxJ+0bP8ACzxR4Bn0+OWYx2Os2cjvCflyplVh8qseAwY8kDHcQ4NK55mLyLHYWkqtSN4ttXTUtVutL7H5qftDf8l+8c/9jPqP/pVJX6Wf8E0vA3gnW/2MPCOo6z4O8P6heSteiS5u9LhllfF7OBudlJOAABk9ABX5r/tHwTW37QnjqGeJo5E8T6juRhgj/SZDX6j/APBLX/kx7wb/AL9//wCl09SeQfIn/BVXWNW8AftK2Wh+BNUvPC+lv4ctrhrHQ7hrGBpWmnDSGOIqpYhVBbGSFA7Cu4/4JBu/xG1Px7H8QmPi1NOh09rJdfP28Wpc3O8x+du2btq5xjO0Z6CvOv8Agsz/AMnZ2H/Yq2n/AKPua8K+Cfxn+I/wifUZPh34jbRX1YRLfMLSCbzhHu2f61Gxje/THWgD9lv+FYfDX/onnhT/AMElv/8AEV5j+2d8PvAWmfspfEC/07wR4btLu38P3Lw3FvpMEckbBOGVguQfcV+ev/DaX7S3/RS5P/BRY/8Axmsvxp+1h8fPF3hLUfDPiLx7Je6Vqts1teWx0y0TzY2GGXcsQYZ9QQaAPOfhB/yVnwv/ANhyz/8AR6V+7lfgXomoXOlatbalZSeXdWc6TwSbQdkiMGU4PBwQDzXuX/DaX7S3/RS5P/BRY/8AxmgD9W7r4b/Du6upLm58BeGJppnMkssmj27M7E5LElMkk8kmvyf/AOClumabo/7aHi/TtI0600+zhWy8q2tIFhiTNlAThFAAySSeOSSa/WL4N6lfa18IvC2s6ncGe91HQrK6uZSoHmSyQIztgYAyxJwOK4b4m/sw/BD4heNrzxf4x8EJqWtahs+03R1G6i8zYixr8qSKowqqOB2oA8r/AOCNP/Jpd7/2NN3/AOibevrKvzY/bQ8f+Lv2WPi7B8NfgRqx8JeF7nSodVl09II7sNdSvIjyb7hZH5WGMY3Y+XgcmvJP+G0v2lv+ilyf+Cix/wDjNAH23/wWG/5M/b/sYLP+UlfDn/BNT/k97wF/19XX/pHPXP8Axd/aO+MnxQ8Ht4X8deMX1bSjOlx9nNhbQ/vEztbdHGrcZPGe9cT8NfGXiHwD4zsfFvhPUDp+taaztaXQiSTyiyMjHa4KnKsw5B60Afu7cwxXFvJBPEksUqlJI3UMrqRggg8EEdq5f/hWHw1/6J54U/8ABJb/APxFflR/w2l+0t/0UuT/AMFFj/8AGaD+2l+0tj/kpUn/AIKLL/4zQB+v1pBBa2sVtbQxwwQoI4oo1CpGoGAqgcAADAArD1vwJ4H1nU5NS1fwb4f1C8mx5tzd6XDLK+AAMsyknAAHJ6CmfB7Ur7WfhJ4W1jU5zPe6hodnc3UxUL5krwIzNgYAyxJwOK6OgD8pP+Cumi6NoH7UtpYaFpFhpdp/wjVrIbextkgjLGafLbUAGTgc+wr1f/ght/x/fEr/AK56Z/O6rzb/AILK/wDJ21p/2K9p/wCjrivSf+CG3/H98Sv+uemfzuqAP0EooooAKKKKACiiigDz39pr4R6N8bPhhL4H1/U7/T7KW7iuTNY7PNDRkkD51YYOeeK8S+FX7BPw58B/EnQ/GmmeMfFNxeaDqEV9BDcG38uR42DBW2xg4OOcEGvq+uX+Nni//hAPhF4j8bfYPt//AAj+mTX32XzfK8/y1LbN+Dtzjrg/SgDb1/Tk1bw9faTNK0aX1tJbu6feUOpUkZ7gGvj3/h278K/+h68Yf99Wv/xquQH/AAUwQDH/AApxv/Cj/wDuej/h5iv/AERw/wDhR/8A3PQB8P8AxY0K28LfFLxL4Zs5pZrbRdZu7CGWbG+RIpnjVmxxkhQTjjNfqr/wSq/5Mf8ACX/XfUP/AEtmr8pPiTr48V/ETX/FAtfsn9t6rc3/ANn8zf5PnStJs3YG7G7GcDOK/Vv/AIJVf8mP+Ev+u+of+ls1AHM/8FBf2pvGPwB8e6Fofhvw9oepw6tprXcsmoiYsjCUphdjqMYHevn/AP4eRfFT/oRfB/8A3zdf/Has/wDBbn/ksvgz/sASf+lDV5D+w9+zh/w0TfeI7QeLh4ePh6K2k3f2d9q8/wA4yDGPMTbjy/fOfagD3P4b/GvX/wBtjxKvwO8faVpvh/R7mJtTa90IOLkSW/KqPOZ12ncc/LmvQv8Ah278K/8AoevGH/fVt/8AGq44fA8/sOH/AIXs3iX/AITcW3/Er/sgWX9nbvtHHmedvlxt29NvOeop3/DzFf8Aojh/8KP/AO56AO78P/8ABO34Y6Rr1jq1v438WvLYXMdxGrtbbWZGDAHEXTIr7Dr4P8M/8FHl1rxLp2jj4RGE395FbCX/AISHds3uF3Y+zjOM5xmvvAdKACvh/wDbG/bV8f8Awe/aG1z4f6J4V8N39jpaWzRXF6JzK/m28cp3bZAOC5AwOgFQ/ET/AIKIr4U+IOveGD8JzdnRdUubA3H/AAkGzzvJlaPft8g7c7c4ycZ6mviv9qr4oD4yfHHV/iGuinRv7US3X7Ebnz/L8qBIvv7VznZnoOtAH0X/AMPIvip/0Ivg/wD75uv/AI7X0d/wTz/aW8W/tB6n4qt/EuhaNpa6BFaPAdOEoMhlaUHdvdunljGPU18j/sa/sen4+/Ce48ar4/GgfZtVl082p0j7Tu2RxPv3eamM+bjGO3XmvtL9hz9l9v2eL/xJcnxoPEP/AAkEVsm0ab9l8jyTIc58x92fM9sY75oAw/8Agr//AMmdXH/Ycsv5vX5j/CTxheeAPiVofjTTrWC6vNBv472CG4z5UjocgNtIOPoRX6cf8Ff/APkzq4/7Dll/N6/KSgD7D8Rf8FEfidrHh++0i48EeEkhv7WS2kZFudyq6lSRmXrg18euQTwOAKSigD9EvjR8SdFh/aSj+HtzBcQXraLpxt5+DFKzWkb7PVTj8M15/jxLqv7VNj4W0/xqllLfWaT6dpVzGVsrpFRjJDJJ/BK5U7HwQO5HGfUfjl4S8Jw/GVPHF5YQJqsWi2Cm+mlIWJRaou7BO1TjjOK+Yf2qn1r/AIXp4avvCEdxealNpqGxFjGZnmbzJANgTO7IPat3zKmtT9MrV8dhuF6VSVRKUXFx5dGo9L7XPbPGfhXwfaeMZ/FXivQ0sdb8NqDeG8BWS02jKtIikq2ByrDIIwQTWvd6ncXGhW2peHrePV47l4mj2XARGhZhmQMeDhTnHfpXc/s2/Ay51j4WWviH45WfiLw54gtrf7NcT3OuwGK7tznBkj2ny85AKOTyAe+B38fwY+DWkSaZfXN5q0tnd27W9jM8xFuq8FVR4kXy2zyvIyA3UZFCq26E4TjmhTpNzo8s5fFypK7/AJrvy6NfM+cvFth4X0XxFH4+1DT7ltQtolsvtVuHfZE5xuZAcbRk5bsK7yw8FaT4B8D+KP2gfiJ9tk0yPTI/7L8M3MxEV9KvywSSIeV812QCP0O5hztHsWlfs86Zp/ivT74a7dappFpN50mm6pGGaVgcoGlQLuRW52sp3bVBOM18+f8ABYXxTr2u6t4T+DPhayu9QuJY31zUbazjaR2ALRQ7lXkKMTMSeBwe1TOonseXxDxTDFx9lgVywfvSdrPmtZ6ryPI/APiLxFa/DfX/AB1baC+veJ9cu0vZwsOPP8x3TKBORAhjYKoxgDjAr274Y3N/c6h4cn1O1+x3s1xavc2yvuELl1JTPfBrzD9n3xTDrun28FlY4tNL0XTNLZ4BhInhgkZ9+Tnczu3IzknPArv/AIP6X4g0zxZCfEHiBtWkudbhltx9nESWsRkXbGoHJ/GtKd7LsfYcOup/Y9OSu4uEk1pZNX1fVt7aXO/+K37Bfw48e/EvXfGmpeMfFNtd69qEt9PDbtb+XG8jFiq5jJwM9ya8Y8f/ALRvin9kPxXc/s/eCdD0fXND8KBGtdQ1kSm7m+0oLp9/lOicPOyjCjgDPOa/RVfvGvyF/wCCpf8AyfF4x/3LD/0igrmPxk4b9qf4z658dPiPD4z8Q6Vp+m3kGnR2AhsN/llEeRwx3sxzmQ98cCvNa+pv2Nf2Oz8e/hLP41Hj8aD5GqS6ebX+yPtO7Ykb79/mp18zGMdutesf8Ozm/wCixr/4Tn/3RQB8yfsMfCHRPjb8c18EeINT1DTrNtMnu/PsNnm7o9uB86sMHce1fZn/AA7d+Ff/AEPXjD/vq1/+NVxw+Ch/YY/4vm3iP/hOAn/Eo/skWf8AZ2ftH/LTzt8v3fL+7t5z1FdX8Ef2/R8RPi74c8DD4WnTjr+oxWX2v+3fN8jecbtnkLux6ZFAFHxv/wAE8fhjofgvWNZt/G3i2SXTtPnukSQ2xVmjjZgDiLpkV+clfvZ4x0k674T1PRRP5H9o2M1r5u3d5fmRsm7GRnGc4zXwj/w7Ob/osa/+E5/90UAfaP7Pv/JBPBH/AGLOn/8ApNHXyV+1/wDtsfED4Q/tDa/8PtF8KeG76x0n7P5NxeCczP5lvHKd22QDguRwOgFYv/DfC/DH/i2x+F51P/hDv+JH9u/t3yftf2X9x5vl+Q2zd5e7bk4zjJ618gftS/E0fGL446z8Q10X+x/7XEA+xfafP8ry4Ei+/tXOdmeg64oA+zPhl8J9F/bn8Ov8ZviHqN94c1a0uG0JLPQCgt2hhCyq585XbeTcMDzjAHHWui/4du/Cv/oevGH/AH1a/wDxqt3/AII0/wDJpd7/ANjTd/8Aom3r6yoA/M79ub9j3wN8EPgY3jbQPE3iDUbz+04LMQX5h8rbIHyfkjU5G0d6+ef2S/h9pXxV/aC8N/D7Wry7srHWppkmuLPb5seyCSQbdwI6oByOhNfoh/wWG/5M/b/sYLP+UlfDn/BNT/k97wF/19XX/pHPQB9d/wDDt34V/wDQ9eMP++rX/wCNUf8ADt34V/8AQ9eMP++rX/41X15401U6F4P1bWxD5/8AZtjNd+Vu2+Z5aM+3PbOMZr4UH/BTBAMf8KcP/hR//c9AHLax+3d8Rfhvq118O9K8IeGLuw8IzvotpcXS3HnTRWzGBHk2yAbisYJwAMk4Ar7b/Y++JOrfFz9njQPiBrlhZWN9q32jzbey3eUnl3EkQ27iTyEBOT1Jr5L/AOGBW+Jf/Fxx8URpg8Yf8Tv7D/YXnfZPtX7/AMrzPPXft8zbuwM4zgdKcP2mR+x8P+Gdz4NPi8+D/wDmNjUvsP2v7T/pf+o8uTZt8/Z985254zigDzD/AILK/wDJ21p/2K9p/wCjrivSf+CG3/H98Sv+uemfzuq+Xv2y/jUPjz8WovGw8OHQvK0uGw+ym8+052PI2/fsTr5mMY7da+of+CG3/H98Sv8Arnpn87qgD9BKKKKACiiigAooooA4j4//ABU8MfB34fSeM/Fy3zabFcxWzfYoBLJvkJC/KSOOPWvnH4jftbfCj43eA9X+EHguPX18Q+N7KTRtKN9YLFbi4nUxp5jh2KruIyQDgdq6X/gr1/yZvef9hqy/9Cavzw/Yq/5O3+HH/Yz2X/o1aAPXP+HfHx8PIm8JH/uKv/8AGqP+HfHx9/57eE//AAav/wDGq/U3ULq3sbCa9u5Vit7eNpZZGOAiKMlj7AAmvKv+GoP2fcf8la8Nf+Bf/wBagD8bvGWh3vhnxfqvhvUTEb3R76axuTC25PMico209xlTg96+5/2Hv2wPhH8Jv2adB8DeKY/ELarp0t005s9PWSLElzJIuGMgz8rjPHXNfGPx4v7LVfjj4z1TTLqO6sr7xFf3FrcRHKTRPcSMrqe4III+tbHgT4E/F/xr4WtvEnhT4e65q2lXZcQXlrb7o5CjlGwc9mVh9RQB9X/tI+F9T/bk8Q6d40+CZgj0zwxanS78a+/2SUzMxlGxVD5Xaw5yOas/s1WU37Cl3q+pfG/bJD43SGDSv+EfP2whrYu0vmbtm0YnjxjOeemK9Q/4JK/D3xv8Ovhf4q07xx4Y1DQrq81lJreK9i2NKghVSw9sjFZP/BXX4a+PviRovgWDwL4T1LXn064vmuxZRb/IDrAF3emdrY+hoAx/j78YfCP7Ynw+f4MfCJdQTxJcXMepI2t24tbbyYMl8urOd3zDAxXhv/Dvj4+/89vCf/g1f/41XZ/8Eyvgn8WfAX7UVv4g8Y+Ada0bTF0m7ha7u4NsYdlXapOepxX6QDkA0Afl/wCCv2CPjtpHjLSNVupfCpgsb+C4lC6o5YqkiscfuuuBX6gUUUAfhp+0b/ycJ48/7GnUv/SqSuMrs/2jf+ThPHn/AGNOpf8ApVJWj4G+A/xg8Z+F7bxH4U+HuuavpN5vFveWtvujl2sUbBzzhlYfUGgD6X/4J4ftUfC/4JfAu88I+M49dbUJ9cnvkNjYrLH5bxQoPmLrzmNuMelfZH7NH7Rnw++Ol3rFt4Hj1gPoccL3f9oWiwjEpcLtw7Z+42elflv/AMMv/tB/9El8S/8AgL/9evsb/gkX8LfiJ8NtZ8dyeO/B+qaCmpW9gto17DsExRp9wX6bl/OgDuv+Cv8A/wAmdXH/AGHLL+b1+YPwz8Jap468e6R4P0Rrcalrd4lna/aH2R+Y5wNzAHA/A1+n3/BX/wD5M6uP+w5Zfzevz3/Yj/5O5+HP/Yy2n/owUAesf8O9/j7/AM9fCf8A4NX/APjVH/Dvj4+/89fCf/g1f/41X6p0jDKkUAfG37RUOhal8R9R8EapNYXtxBpFlHqGn+buYL5EYBI4OCcEH6V598O/h9NefHvwX4g8J311o2geBNLvL2/fT52ilMETjFqGbkiaRjGc5ypfrXpv7Tp0ew/aG1u7bS5I72XT7aS5v4rEt5kaoqqhkA5YYGF9Bmq/hn4SR/FDQLTR73xtc6Q2tW91dxXegSFohLA8aJBJ5ihZ9sU8jEDADsSp+QGt5tezXc/Rs0xFCHDNCFSzqSikrLWyaer/AKV9jury+sdZ8K3HiTWPHdwt42krqh1ay8Q+VFpszDdHDFaI2woMrjereZ0bcTXU/Hnxf4t0j4IeFRa3Y0fXfGGp6Vot3qUcYP8AZTXWPOlUNwGGGRM5Ad0614z8Hf2W/wBnz4F+M5tU8f8AxA03XNQVBBFb6+1va2lsZASpaNiR5hAJUswxjIGQCPef+EA8DeK/h9rOgWurHxN4X1aBBHYDVBcrbOh3Rm3uQxePawVl+Y7CAVwOK+fwGW4jCqtz4hzc9r/Z9Ff/ACWmx+duSdtDE0PwppPhea/vtLsL/TbnToxNHrU+qPcS6gdu+QzFnLMMrhhIOc5XHBqL9vGw/wCMT/HWqadqlr4fuptICX+o/ZPMmntwebXcuG/ebvLGTgeYT61Q8I/B7xZLrtpb+L/Fvi7WtF0+aORbDVdYtHtbgoQy+Y0ECTXIBAO2UoCQNwauv+O/im28HfAzxj4j1jw1L4ms7G0fzNJ8nzVvS5C+W6YI2ZcFzg7Ru/u1y8PZXjsBCp9bre0cmrat27vXXXd9Ow5ST2R+e/7GmmTXXwR12KC6eym1G+liiuYuXgPkqoce4JJr1f8AZt8HXXg06dpF/wCIZ9clk1iKV5ZiSIyZEGwAkkdATk9a8U/Ys1WO41/xVMJzYWnN4mlwvi0tlZiSy7mLfKAFHXAHJ6V69+yzYeBrTWvtPgXWJ9Tgu9ega7kmmZykm9cKNwHGDnPf1OK+rptWR+t5DKlUyzDTUVzKFRays7a3tHrd/cfoaPvGvgP9tn9j34u/Fb9pfxF468Lv4eXStSFsLcXeoNHL+7too23KIzj5kbHPTFfWHiX9of4I+HvEN7oet/E3w/Y6jp07W93azXOHhkU4ZWGOCCMV2ngLxX4d8a+GbfxF4U1e11bSbsuLe9tX3Ry7GKNg+zKwPuK5z8hPIP8Agnf8JPFnwW+BV34P8ZHTzqEuuT3yGxuDNH5TxQqMsVXnMbcY9K94rg/iP8aPhX4A8QLofjTx1o+iai8C3C215PscxsSA+MdCVYfhWD/w1B+z7/0Vrw1/4Ff/AFqAPM/+Cwf/ACZ9J/2H7P8AlJX5+fsO/wDJ3vw6/wCxitv/AEOvuP8Ab68ceEvjz8A28BfBzX7Pxp4lbVLe8Gl6Q/mz+RHv3ybePlXcufqK+Zv2R/2e/jZ4a/aa8Da/rvwz1+x03T9dt57u6mtsJDGG5ZjngCgD9X6Kr6pe22nadPf3syw21tE008rnCxooLMx9gATXlv8Aw1B+z7/0Vrw1/wCBX/1qAPyK/aD/AOS9+N/+xl1D/wBKZK5AcnFe8/FT9n341eKvid4j8T+Hfhtr2paPrWsXd/p17b226K6t5ZnkjlQ55VkZWB9DWD/wy/8AtBf9El8S/wDgL/8AXoA+g/8Agnr+1V8Lvgp8CLjwh4yTXW1GbWp75TY2Kyx+W8cSj5i685jbjHpX2P8Asz/tE/D/AOOs+sReB01dW0NYWu/7QtFhGJS4Xbhmz/q2z07V+Wv/AAy/+0F/0SXxL/4C/wD16+n/APgmzE/7OF54vm+Oq/8ACBJ4jSzXSDrf7n7cYTMZfL652ebFn/fWgD6T/wCCgfwq8U/GX4BHwZ4PNgNSOq293m+nMUexA+75gp5+YcYr5D+Dv7OHxD/Zk+JOl/HP4lSaO3hbwg7zakulXbXF0Vlja3TZGUUN88yZ+YYGT2r7S/4ag/Z9/wCiteGv/Ar/AOtXmv7YPxX+HPxe/Zw8T/Dn4Y+MNL8U+K9chhj03R9Nm8y5u2S4ilcIvfbHG7H2U0AYPxA/b1+BeteA9b0azi8VC41HTLi2h36WgXe8TKuT5vAyRX5iuCDg161/wy/+0F/0SXxL/wCAv/16P+GX/wBoL/okviX/AMBf/r0Afrt8Af8AkhHgn/sW9P8A/SaOvi39tb9jn4v/ABU/aX8SeOvDD+HV0rVDbfZxd6g0cv7u2ijbcojOPmRu54xX2z8FbK8034OeE9N1C2ktryz0GyguIJBhopEgRWUj1BBB+ldNQB+Vn/Dvf4+/89fCf/g1f/41X1L/AME0P2eviB8Cbzxi3jhtIZddSyFp/Z9202DEZ9+7Krj/AFi46969y+I/xp+FXgDxENC8aeOtH0TUWgW4W2vJ9jmNiQGxjoSrflV34XfFP4efEiW9j8C+LtM15tOCG7FlLv8AID7tm7jjOxsfQ0AdfRRRQAUUUUAFFFFAHy//AMFev+TN7z/sNWX/AKE1fnf+xc6R/tafDp5HVFXxNZlmY4AHmr3r9D/+CvZH/DHF5z11qy/9CavyioA/dj4malpzfDjxAq6haknSboAecvP7pvevwnoooAspp2oOgdLC5ZWGQRCxBH5V+s//AAS4ubey/Yn8KW95cRW8yz35aOZwjLm9mIyDyK9a/Zv/AOTd/AX/AGKum/8ApLHX5e/8FVCD+3D4tweRBp+f/AKCgD9cra4t7hS1vPHKAcExuGA/Kkubm2tgDcXEUO7p5jhc/nXxZ/wRG/5I14z/AOw/H/6TrWJ/wXHx/wAI98OB3+1al/6DbUAfdlve2U8nlwXcEr4ztSUMfyFSyOkcZkkdUVRlmY4AH1r8pP8AgkH/AMnjWv8A2BL3/wBBWv0N/bYBP7I3xGwM/wDFM3n/AKKNAHo39p6b/wBBC0/7/r/jR/aem/8AQQtP+/6/41+BdFAHeftEaffy/H/xzLFZXEiP4n1FldImKsDdSYIIHIr9Nv8Agl5c21l+xP4Tt7y4it5lmv8AdHM4Rl/02bGQeRXrP7OJB/Z58BkEEHwtpuMf9esdfl1/wVQIP7cXi/BHEVhn2/0GCgD9dLaeC4j3wTRyqDjcjBhn8KS5uba2ANxcRQ7vu+Y4XP518m/8EYiD+yhqeD08V3Wfb/R7WuD/AOC4/wDyAfhv/wBfOpf+g21AHpn/AAVvngv/ANkK4t7GaO5lOt2Z8uFg7YBfnA5r4B/Ytsry2/ax+Hk9xaTxRR+I7RnkeJlVR5g5JI4Felf8EgP+Txbf/sB3v8kr9Cf23Dj9kX4jc/8AMtXf/os0AekLqWnMwVdQtSScACZef1q0elfhB8Kf+So+G/8AsM2n/o5K/d4/dNAHyn+1EkknxmvwrxCHyofPSSPd5imIDA5GP14pnwh8cSQavpng/XbrVZWvb8SeHtee6jaDRHWLakDq+DscFowAzb9+3C8Gm/tNiMfHm/nD3Tu9vBAY0YtFH+7DbmUcKe24+oFcIskF7a7d0dxFIXjkaCQMikEggkHIIIxx0NdXLzRSP2elk1DNuH6FGppNRTi+zsvwfVHgv/BT7wt478MftEXWpeLNTS6i8W2cF5E9ozrbuYUEJQoe6Fc/Rwe5ryD4T/EX4k+D82PgLxBqWms83nYscBt+UO7OM8+WoI6EZHRjn6t/4KHXN38RfgD4C1O4Ky674e8QPoV9O5A8wXEQaGZj2DiDk/3g/pWH8GfhLYRWg0LQZLW/1RrZ5t6h2a6kQqCi7FY7iW4zwACe1c1rOzPyOphZUK8qNf3XF2Z9n/sN/GW5+M/wSt9a1m2jtfEWmTmx1qBF2gzBQyyqv8KyKQ2Ox3AcCsb/AIKW+KvEHhP9j/xDeeF/tMU99LBYT3dqObW3lfErkj7oYZTPrIKvfscfBa9+Flj4m1DU75heeLLiCd7FMbbFY4yoBYEhpCXbJHHCjnGa4L/gp9e6tpH7HesaIuoea5v7UXEwPll7Zp/ljx/EeFBx2GT7o5Zct3y7Hy3+xvPoZ8DjTbPQLsXl1HNJqGoPBut5cPs8kP67Sp2dOpr1f4HjwLp/jOPw74PGnwtYatA2oWtqTmKQyqPnz16Y68YxXzD+y18UZ/CesR+FbyGKTS9Xv4z5ss/l/Y3b5S/QggjbwcdK9+8O+L9KtvjwvhyDw7Ppl1/a1l9q1I2qLHfEzJj5xgtndxk84P47wklFH6vkuaYX+x6eseaKlF3jqrp6Ra72u29H6nzb+2x/ydv8R/8AsZrz/wBGmv0q/wCCWv8AyY94N/37/wD9Lp6/NT9tcg/tb/EbBz/xU15/6NNfpX/wS1/5Md8GnsXv8f8AgdPWB+Tnxv8A8Fmf+Ts7D/sVbT/0fc18mV9af8FmQR+1nYZHXwraY/7/ANzXyXQB9R/8EhJoYP2vUknljiT+wLwbnYKOsfrX6pRahYSSCOO+tndjhVWVSSfpmvwKr1X9hwZ/a9+HX/YxW3/odAH7D/F4E/CfxOFBJOiXgAAyT+4evwt/szUv+gfd/wDfhv8ACv30ooA5D9n4MvwH8EqylSPDWnggjBB+zR10899YwymOa8t43HVXlUEfgTVivyC/4Kjgj9uPxnkEZWxPP/XjBQB+vNvPDcR74Jo5VzjcjBhn8K+EP+C4Ftc3Om/DcW9vLMVl1PPlxlscWvXFeg/8EaRj9ku9/wCxpu//AETb19ZUAfgRcWV5BH5k9pPEmcbnjKj8zXtf/BNmSOL9trwJJLIkaLc3WWdgAP8AQ5+5r7k/4LDf8mft/wBjBZ/ylr8qaAP30XUtOZgq39qSTgATLz+tWq/CX4ODPxd8KgDOdds//R6V+7QoAqvqWnKxVr+1VlOCDMoIP51PBLFNEJIZEkRujIwIP4ivwy+P4I+PHjYEYI8S6hwf+vmSv1R/4Jef8mO+Cv8At+/9Lp6APjH/AILK/wDJ21p/2K9p/wCjrivSf+CG3/H98Sv+uemfzuq82/4LK/8AJ21p/wBivaf+jrivSf8Aght/x/fEr/rnpn87qgD9BKKKKACiiigAooooAoeING0jXbE2Ot6ZZalaMwY295bpNGWHQ7XBGRXjn7YPw/8AAem/ssfEG/0/wR4ctbq38N3jwzwaRAkkTCJsMrBcgj1FVv8AgpB8QPF/wy/ZpufFXgfWG0rV49UtYFuVgjlwjswYbZFZecelfD/wQ/aQ+NHxX+L/AIa+Gnj7xpJq/hfxXqkGl6zp7WFtCLu1mcJJHvjjV1ypIyrAjsaAPl1yS2TSV+wn/DF37NP/AETSL/wbXv8A8eoP7F37NP8A0TSL/wAG17/8eoA9G/Zv/wCTd/AX/Yq6b/6Sx1q634G8F6zqcmo6x4R0HULuXAkuLvS4ZZHwABlmUk4AA69q/LX4l/tTfHfwH8RvEHgfwp48k0/QfDOrXOlaTZjTbSQW1rbytFDHueIs21EUZYknHJJrE/4bR/aW/wCimS/+Cmy/+M0Aey/8FcLy7+HnxU8KWHgG6m8K2l5orzXNvoUhsY55BMwDusO0M2BjJ5xWr/wSDkk+IuueO4fiA7eK49PtrBrNNdP28Wxdpw5jE27YW2rnGM4Gegrf/Ya8P6R+1p4L1vxT+0FaDxjq2gagun6bcyO1n9nt2jEhTbbGNW+dicsCffFUf27LS3/ZF07w1ffs8x/8IbceK5rmLWXjJvPtSQCIxDFz5gXaZpPu4zu5zgUAekf8FPdD0TwL+yzc694K0ew8Oaqur2kQv9GtUs7gIxbcnmRBW2nAyM81+a2o/EHx5f2U1jf+NfEV1azoUmt59WneORT1VlLEEH0NfVX7HPxN8b/tN/GeL4XfHDXG8VeE5rGe+k017eK1BniAMb+ZbrG/BJ43YOeQa+tv+GLv2af+iaRf+Da9/wDj1AH5MfDJEm+JGgRSxpJHJq1qro6gqwMy5BB6g1+2/wDwrL4b/wDRP/C3/glt/wD4ivNdN/Y6/Zx0/Ube/s/hxFFcWsqzQyDVbw7HUhlODMRwQOte6UAQ2Frb2drHbWkUcMEKCOKKNQqRqBgKoHAAHAA6Vi614F8FaxqMmoax4Q0HULyXHmXN3pkMsr4GBlmUk4AA/CvzC+NX7Xf7Q+hfGTxbomlfESW3sNN1++tbSH+y7NvLijuHRFy0RJwoAyTmuY/4bR/aW/6KZL/4KbL/AOM0Afrp4c0LRfD9k1noWk2GmWzyGRobK1SBCxABYqgAzgDn2FfDn/Bcf/kA/Df/AK+dS/8AQbavm7/htH9pb/opkv8A4KbL/wCM17/+wldT/tdah4ls/wBoaT/hMoPCcVtLoqSAWf2RrgyiY5tvLLbhDH97ONvGMmgDyn/gkB/yeLb/APYDvf5JX6parY2WpWUtlqFtDdW06FJoJ41eOVT1VlYEEexrzT4S/s4fBn4ZeL18UeB/BqaTqyQPAtyt/cy4R8bhtkkZecDtWp+1T4g1jwn+zn408T+H702Wq6Todxc2VwEV/KlVCVbawKnB7EEUAR/Ej4d+ALL4ea9e2fgbw1b3NvpVzLDNDpECPE6xMVZWCZBBAII6V+OB+JnxHPH/AAn/AIpGR/0Grjn/AMfr0jU/2xP2jdR0240+8+I8sttdwtDNGdKshvRgVYZEORkE9K8NZssDgCgD9NfibPJ4v8P+HPHugam40nxDpNlOl/HGJfnjjVZoHJ4V8qVOeQc9xXEJe6Tf3974d0rUWsrrTHhkuhaxhPKDneFyV2/OAc45wc96+Tfgd8ffil8JbGfT/B3iPy9LunLzaZe26XVozn+IRyAhW4GSuM45zXfj9tf43Akh/CgLckjw5b8n8q1VWytY+7y3jV4TCU8POjzcqtfmtdLb0fd9T6e+CcugeJPiFZaX4j0OSbTNR1IWLW14Nu6WBzLb3MYByNsqfK3cMw5B5+uvCHhPw34Xhkj8PaLZacsxzKbeEK0h/wBpure2TxX5Ux/tu/HOORZEn8Lq6MGVl8PW4KkdCDjg1c/4b1/aJ/6DWiD/ALg0VRKXM7nzmeZnDMsV9YjDlbST82uuy6H6qeJNWttG0t726I2qQqLnG5j0Ge3uewBr47/aB+JHgLx5rkmla7ruk3+mWlwYb238xJN8inLIYs5UJtXHckZI7Vzv/BPz9p74r/GT9oaLwd47vdJvNKbS7m6McWlxxt5ibdp3D6mvtt/B3hNrs3Z8MaKbhjuM39nRbyfXO3NQeOfiP8V9P0Gw8VTTeHbiM2N1LM8Vp5od7ICVlWNj1+6FPI746g16n+yU/jP4jfGXwjpFnDNOmj38FzqmqPny7OyhlErSyydEKqpUMTzkDriv1jfwV4Ody7+E9DZmOWY6bCST6n5aoeMPht4M8S+DLzwnqOjJDouon/TLPTpXsVuR/dcwFCynuCcHvTNadepSTUHa+4lt4O+G3ie2i8Rr4R8M6mmrRreJeyaTBI1ysgDCQsyZbcCDk+tfmL/wUU8S+I/Bv7Xvirw94R1/VdA0e1WzNvp2lXslpbQ7rOFm2RRlUXLEscDkkk8k1+rfh3SrDQvD9jomlQC3sNNtY7W0hDFvLijUIi5OScKAOea8w+J37MfwP+Ifja88XeMPA8epazqGz7TdNqF1EZNiKi/KkiqMKqjgdqDI/GzxFrms6/ei81zVr7U7lUEYnvbl55AoyQu5yTgZPHua+1f+CL3h3w94j1L4hx+IfD+laqtvDpphF/ZRz+USbnO3eDjOBnHXA9K+n/8Ahi79mn/omcX/AINr3/49XdfBH4J/DH4QzalL8PPDKaM+rrEt6Vu55vNEZYp/rXbGN7dMdaAPn7/grD4M8H6D+ydJf6H4U0PTbr+3LNPPstNhhk2nfkblUHBwOK/MrS76906/ivtPup7W6gcSQzwSNHJEw6MrKQQfcV+53xe+Hfg74oeEf+EY8c6Ouq6V9oS4Ns08kQMiZ2ndGytxk96+bf2qv2UvgF4Q/Zw8aeKPDvgCKy1XStFnubO4GpXb+VIq5VtrSlTj0IIoA+BPhT8R/iFcfFDw3BceO/E0sUus2iSI+s3BVlMyAggvyCK/bWvwL0bULrStWttTsZPKurOdJ4JNoOx0YMpweDggHmvcP+G0f2lv+imS/wDgpsv/AIzQBzXx2+IvxAtPjd4ytLXxz4lhgg8RX8cUUesXCoii5kAUAPgAAAYFeba5qup6xqb6jq9/dX95JjzLi7naWV8AAZdiScAAfQV+r/w6/ZV+AnjX4f6F4y8TeAo77W/EWl22p6ndnUruM3FzPEsssm1JQq7ndjhQAM8ACvz3/b68GeGfh7+1X4m8IeD9MXTdG04Wn2a1WV5BHvtYpG+ZyWOWdjye9AHnOg+NPF+hWJstD8U63pdqXLmCx1GWCMserbUYDJwOfYVd/wCFm/Ej/ooHir/wdXH/AMXXK19e/wDBKT4N/Db4u3vjiL4h+Gk1ldIjsWsg11ND5RkM4f8A1TrnOxeuelAEH/BLnW9Y8d/tQLoXjfVr7xLpZ0S6mNjrNy97bmRTHtfy5Sy7hk4OMjJr60/4KJeBPBGkfsZ+ONQ0rwf4fsbyC2tjFcWulwRSR5u4QdrKoI4JHHrXoPwj/Zy+DXww8XjxR4G8GppOqrA9uLhb+5l/dvjcu2SRl5wO2a7b4k+DfDvj7wZfeE/FmnjUNG1JUW7tDK8YlCurr8yEMMMqngjpQB+ENrNLb3Mc8EjxyxOHjdGKsjA5BBHIIPeunPxN+I+f+R/8U/8Ag6uP/i6/T/4k/sffs56V8Otf1Sw+HMUV1ZaVcz28n9qXjbJEiZlODMQcEDrX5LscnJoAfeXE93dy3VzLJNNM5eSSRizOxOSzE8kk8kmv17/4Jef8mO+Cv+37/wBLp6/ICvXPhl+078cfh74JsvCPhDxzJpujadv+y2o0+1kEe92kb5niZjlnY8nvQB6r/wAFlf8Ak7a0/wCxXtP/AEdcV6T/AMENv+P74lf9c9M/ndV8YfGH4leNPin4qTxJ481ptX1SO2S1W5aCOIiJSzKu2NVXgu3OM819n/8ABDb/AI/viV/1z0z+d1QB+glFFFABRRRQAUUUUAefftM/CTRPjZ8L5fA3iDUtQ0+ylu4rkz2BQShoySB86sMHPpXiXwq/YK+G3gP4laF4003xh4quLzQdQivoIbh7fy5HjYMFbbEDg45wRXrv7XvxgPwO+Ds3jsaB/bYhvYLX7J9r+z7vMJG7ftbpjpivnj4Lf8FAT4/+LfhzwQPhWLA+INTgsPtf9veb5HmOF37PIXdjOcZH1oA+2KDVDxNqLaR4Y1HVvJ842FpLceVu279iFtuecZxjNfB4/wCCmB7/AAdH/hR//c9AHxp+0h/ycR49/wCxq1L/ANKpK+q/2NP2K/h/8Yf2eNE+IGueKvEtjf6nJcpLb2TQCFPKuJIht3xseQgJyepNfHfxK18eK/iNr/igWv2X+29VudQ+z+Zv8nzpWk2bsDON2M4GcV+rX/BKr/kx/wAJf9d9Q/8AS2agDwH4reLL39gTVLXwN8NLa38SWXiuE6tdT+ItzSwyKfKCp5BjG3Cg8gnPepfhNfSf8FA5r7TPiaq+GY/ASpPYN4c+U3BuiyuJfP8AM4H2dcbcdTnPFe3ftt/soH9oTxno2vHxx/wj/wDZFg1mIf7L+1ebmQvuz5qY64xg14oLD/h3gP7V83/hYX/Cf/6P5e3+y/sP2T5t2f32/d9o6YXG3vngA9y/Zm/Y58CfBP4oR+OPD/ifxFqF7HaS2ogv2gMRWQAE/JGpyMetfRtfAH/DzE/9EcH/AIUf/wBz0f8ADzE/9EcH/hR//c9AH3b4y1GbR/CGq6tbxpJLYWM1xGkmdrMkbMAcc4yK/OD/AIeRfFb/AKEfwb/3xdf/AB6uy/4eGnxj/wAUj/wqf7H/AG//AMS37T/b/meT537rft8gbsb84yM46ij/AIdn/wDVY/8Ay3P/ALooA+FfHOu3PijxtrHia8hihuNa1Ge/mihzsjeWRpGVcknALEDJJrKr7/8A+HZ//VY//Lc/+6K+RP2qvhcvwa+OGrfDwa1/bP8AZSW7G9+zeR5nmwpL9zc2Mb8dTnGaAPoD9gn9kXwP8dfgtd+MvEfiTxBp13b61NYLDp7QiMokULhjvjY5zIe/YV3vxYso/wDgn5DY6j8MmbxNJ49aSG/XxJ8wtxabWQxeR5fLfaXzuz91cY5ryP8AY0/bDHwD+FFz4KHgAa/9o1WXUPtX9r/Ztu+OJNm3ynzjys5z36V619v/AOHh5/s0xf8ACvf+Fffv94b+1Pt32v5cYxD5ez7N/tZ3dscgHYfsN/ti+O/jb8dovA/iDwx4d0+yk064ujPYLOJQ0YXA+eRhg59K+rviz4QsfH/w01zwVqdzcW1nr1hJZTzWxXzY0dcEruBGfqDXzj+yF+xgfgZ8Yo/HY+If9ueXYzWn2P8Asf7PnzMfNv8AOfpjpivq+gD4y/4du/Cn/oePGX/fdr/8Zo/4du/Cn/oePGX/AH3a/wDxmvs2igD8H/inodt4Y+J3iPw1ZzSzW2jaxdWMMs2N7pFM8as2OMkKCcVg12X7Q+P+Gg/HWen/AAlGo/8ApVJX0Z+y5+w6vxj+B+j/ABDX4lf2QNWacfYv7F8/yvKneL7/AJy5zsz0GM4oAn/YK/ZE8D/HX4K3XjPxH4k8QaddwazNYLDp7QiMokcLhjvjY5zIe/YV7Z/w7d+FP/Q8eMv++7X/AOM1xv8Awtg/sFD/AIUqNDHjz7f/AMVAdUN1/Zuzz/3Pk+Vtlzj7Nndu534wMc+8/sN/tPt+0RqHiS3/AOEMHh4eH47Z8/2l9q8/zjKMf6tNuPK9859qAIv2ZP2OvAvwS+J6eOPD3ibxFqF4lnLaiC/aAxFZMZPyRqcjHrX0XXlf7YPxjb4GfCB/HX/CPf24Ev4bT7J9r+z58zd82/Y/Tb0x3r59+CP7f5+Ifxd8OeBx8LRp/wDb+pRWX2v+3fN8je2N2zyF3Y9MigD7C8b6nNovgvV9Yt40km0/T57mNJM7WZI2YA45xkV+cX/DyL4rf9CP4N/74uv/AI9X6P8Ai7TDrfhLU9G83yDqVlNa+bt3eX5iFN2M84znFfCX/Ds//qsf/luf/dFAHG/8PIvit/0I/g3/AL4uv/j1fcX7HPxL1f4vfs8aD8QNdsLKxv8AVWuRLb2W/wAlPLuJIht3knkICcnqTXyf/wAOz/8Aqsf/AJbn/wB0V9efss/DI/B34I6P8O/7ZOsDSDOft32byPN82d5fubmxjfjqelAHodfNn/BRH9ozxV+z7ZeE5vDGh6PqZ1+S8W4/tISny/JEJXbsdevmtnOegr6Tr4J/4Lk/8gj4bf8AXfU//QbWgDhP+HkXxW/6Efwb/wB8XX/x6ue+Lf7eXxI+IHwz1zwTqfhDwrbWevWMlnPNbJcebGrjBK7pSM/UGvJ/2PPg4Pjn8YB4FPiA6Hu0+a8F39k+0f6vb8uzevXd1z2r6B+N/wCwCvw8+EPiPxwfikdQ/sDTZb37J/YXlefsGdu/z2259cGgD4qorT8GaUuu+LdL0Rp/I/tK+htfN27vL8yQJuxxnGc4zX3Z/wAOz/8Aqsf/AJbn/wB0UAfaH7Pn/JBfBH/Ys6d/6TR1+WP/AAVG/wCT4vGf0sf/AEigr9ZPh3oh8M+AtE8NG4Nz/Y2mW9j55TZ53lRLHv25OM7c4ycZr8m/+Cov/J8fjPPpY/8ApFBQB8/V7J+yP+0b4q/Z9n16Xwxoej6mdfW3Wf8AtJZT5fkmQrt2OvXzTnOegr0P9jf9jhfjz8JZvGy/EH+wvJ1Saw+yf2R9pzsSNt+/zU6+Z0x2616x/wAOz/8Aqsf/AJbn/wB0UAcb/wAPIvit/wBCP4N/74uv/j1H/DyL4rf9CP4N/wC+Lr/49XZf8Oz/APqsf/luf/dFcL+0r+woPhN8ENe+IX/CzDq39iRRSfYv7E8jzt80cWN/nNjG/PQ9KAL+mft8/ErxxqVv4K1Hwf4Ut7PxJMul3M1ulx5sUc5ETMm6UjcA5IyCM9q9c/4du/Cn/oePGX/fdr/8Zr88vg5/yV3wr/2HLP8A9HpX7tEkDgZoA/B34maLb+G/iR4g8O2kss1vpGrXVlDJLje6RSsilscZIUZxX2V+x/8AsS/D34ufs8eH/iBrfivxNZX+r/aPOt7NoBCnl3EsQ27o2PIQE5PUmuw8ff8ABOr/AISbx3rXiQ/Fr7N/bGpXF95H/CP7/K82Rn27vtAzjdjOBnFfVP7Lvwz/AOFPfA7Rfh3/AGz/AGx/Y/n/AOm/ZvI83zJ5JfubmxjzMdT0zQB+Vf7eXwa0D4GfGyDwX4c1TUtRtJdHgvmm1AoZA7ySqVGxVGMRjt3NfSH/AAQ2/wCP74lf9c9M/ndV5t/wWV/5O2tP+xXtP/R1xXpP/BDb/j++JX/XPTP53VAH6CUUUUAFFFFABRRRQB4p+318LPFHxi/Z9uPBXhE2K6lLqNtcqb2YxRbIyS3zBWOeR2r4z+HX7I/xW+CHjvSPi/4zl8Pv4e8EXkes6qthfvLcG3gYSP5aGNQzbQcAkZPev03rzD9tX/k0j4j/APYsXv8A6KagDxjWf27Pgj4o0e78M6ZD4oF9rUD2FqZdMRYxLKpjTcfNOBlhk4PFfMn/AA71+Pn/AD8eEh/3FZP/AI1XzT8P7mCz8e6Jd3UqwwW+pW8ksj9EVZFJJ9gAa/Yv/hqL9nz/AKK14b/8CT/hQB8Ff8O9fj5/z8eEf/BrJ/8AGq+9f2Hvhz4j+E37N2heA/FRs21TTZbtpms5jLERJcySLhiAT8rjPHWvUtE1Kx1jRbPV9Luo7qxv7dLm1uIjlJonUMjqe4KkEfWrVAHjX7Sn7TPw4+BviTT9E8bRa01zqdobq3/s+zWZdgcpyS64OQeK+af2kr2H9u2z0jTvghuim8ESSz6qfEA+xgrdBFj8vZ5m45gfOcY465rlP+C3P/JZfBn/AGAJP/Shqzv+CRXxM8AfDfW/Hc3jvxZp2gpqNvYraG9kK+eUactt47blz9RQB5h8fv2SPip8Hfh7J408YTeH20yO5jtmFlfPLLvkJC/KY14455rwc9a/Tv8Abz8d+D/jz8AJ/AHwd8Q2XjLxNLqNvdppWlP5k7Qxkl3wccLkZ+tfEB/Zd/aD/wCiS+JP/AYf40AcD8LP+SneHP8AsMWv/o5K/eCvx1+Hn7M/x8sfH+h3t18KvEUUFtqdvLLI1uAEVZVJJ57AGv2KoA+Y/F37d/wQ8NeLdU8O6lD4pN5pF9NZXPlaYhTzInKNtPmjIypwcV+e/wC3B8RfDvxX/aU17x34VF4NL1KO1WEXkIjlBjto42yoJA+ZDjnpXWfHP9m347av8bPGOq6b8LvEFzZX3iG/uLaeO3BWWN7h2Vhz0IIP41yv/DLv7Qf/AESXxJ/4DD/GgDyOvqH/AIJpfH7wH8CdT8YXHjddVZdchs0tP7PtVmOYmmLbsuuP9YuOvevn/wCJfgTxh8Pdfj0Txt4evdD1GW3W5jtryPa7RMzKHA9CUYfga56gD9h/2f8A9rX4V/GP4hp4M8Hxa+upPbSXIN9YpFHsTG75hI3PI7V6z8TfFmm+BfAWr+MNaW4bTdEs5Ly7FvGHk8tBk7VJGTjtmvyl/wCCYvjPwr4C/ahh8QeMtds9F0xdHuojdXb7U3sF2rn1OD+Vfc/7Rvxu+EvxG+BHi3wJ4H8faNrniTxDpE9hpOmWcxaa8uJFKpEgxyzEgCgDN0P9vr4FatrVnpdpB4r+0X1wlvFv0uMLvdgoz+96ZIr6hUttyRzX48fDn9mf4+WPxC0K9u/hV4iit7bVLaWWRrcAIiyqSTz2ANfsSKAPzO+LP7CHxx8SfFXxN4i0+bwsLTV9au723Eupur+XLM7ruAiODhhkZr1n4KftAeA/2UvhvYfAn4ox6s/irwyZXv20e1W5tSLiRrmPZIzoW/dzJn5Rg5HOM19C6x+0n8CNK1e60vUfij4ftryxne3uYJLghopEYqynjqCCPwr4F/bV+GPxA+NX7SGv/Ej4U+E9S8WeE9XS1XT9Z02PzLe5MVtHDJsbIztkjdD7qaAOH/4KH/F3wj8a/jlaeL/Bo1BbCHQ4LF1v4BFJ5qSzMcAM2RiRec+tdV/wTS+P3gL4Eah4wuPHC6sw12KzS0Gn2qzHMRmLbsuuP9YuOvevOP8Ahl39oP8A6JL4k/8AAYf41yfxS+FXxF+G0VlL478IanoKaizraNexbRMU27gvPbcv50AfWn7f37Wfwr+Mn7P0vg3wjHry6k2p290Pt1isUexN275hI3PI7V83fsQf8nefDn/sY7X/ANDFcV8OfBXivx94jGgeDdBvNa1MwtN9ltE3PsXG5segyPzr3P8AZx+CXxZ+HHx48J+PPHPgLWNC8N+HtXgvtW1S8hCw2dujZeRznhQOTQB+to6Ujkhfl615Tp/7THwDvb6CytPip4dluLmRYoY1uDl3Y4AHHUkivVzQB8xeLP28fgf4d8U6n4f1GDxV9s0m9ms7ny9MjZPMjco20+byMqcV7f8AA34i6B8V/hpp/jrwul4uk6mZRbi8hEUv7uVom3KCcfMjY56Yr8svjb+zZ8d9W+M/i7VNO+F3iC5s77xBfXFtNHbgrLG9w7Kw56EEGvsv9iz4n/D/AOC37N/h/wCG/wAVfFmm+FPFmjtcnUNG1KTy7i1825kmj3rg43RyI49mFAH1hXwT/wAFyf8AkEfDb/rvqf8A6Da19Nf8NRfs+f8ARWvDf/gSf8K+Yv8AgpJLH+0jYeEIPgS3/Cev4ckvH1caL+9+wiYQiLzM4xv8qXH+4aAPmj/gn/8AFbwt8G/j+vjPxgt+2mrpVxa4sYBLJvfZt+UsvHynnNfVn7Sn7bvwX8efAPxd4N0SLxMuo63pE1pam405EjEjLgbmEhwM98GvkH/hl39oP/okviT/AMBh/jVDxR+zv8bvDnh2917XPhpr1jpunQNPd3U1uAkMajJZjnoBQByvwg/5Kz4X/wCw5Z/+j0r926/B74YXdtYfErw9fXs6QW1tq9rLNK5+WNFmUsx9gATX7C/8NRfs+f8ARWvDf/gSf8KAPPfFf7ePwP8ADvijUvD+oweKTeaVezWdx5WmRlPMjco20+byMqcV+e37bPxC8PfFT9pbxB478LC8GlaqLXyBeQiKUeXbRRtuUEgfMhxz0ro/ip+z38avFXxO8R+J/Dnw31zUtH1rWLu/02+t4A0V1byzPJFKhzyrIysPY1g/8Mu/tB/9El8Sf+Aw/wAaAPoH/gnt+1Z8Lfgp8Cbnwh4wj119Ql1ue9U2FkssflvHEo+YuvOYzxj0r7H/AGZv2ifAHx2uNYi8Dxaup0JYWu/7QtFh4lLhNuHbP+rbPTtX4+fErwL4v+H3iBND8a+H73RNRkt1uUtrxNrtExZQ4HoSrD8DX1V/wSJ+J3w/+G9949k8d+LdN0EajHp4s/tshXz9huN+3jtuXP8AvCgD9M68L/4KV/8AJkHj3/r2tf8A0sgrtvhz8bfhN4+8RjQPBvj3R9Z1MwtMLW0mLPsXG5sY6DIrnv29vDeveL/2SPGXhzwxpVzqurX8FuttZ2y7pJSLqFjgeyqx+goA/Hj4e6lbaN4+0PWL3f8AZtP1O3uZti5bYkqs2B3OAa/Tn/h4T8A/+eHi3/wVR/8Ax2vgr/hl39oP/okviT/wGH+NH/DLv7Qf/RJfEn/gMP8AGgD9kvCWs2niLwrpniCwEgtNVs4ry3Eq7X8uRA67hzg4YZFeG/G39sj4Q/Cz4m6n4E8Tw+I21XSvK+0G009JIj5kSSrtYyDPyuvbrmvXPgtY3mmfBzwnpuo20lteWeg2UFzBIMNFIkCKyn3BBH4V+U3/AAVD/wCT4vGv/bj/AOkMFAFb/goZ8W/Cfxp+O1v4w8HLqC6fHosFkwv4BFJ5iSSsflDNxh15z619Cf8ABDb/AI/viV/1z0z+d1XyD8Nvgr8VviB4ebXfBfgTV9b01Z2t2urSEMgkUAlc56gMv5192f8ABIj4W/EP4bXnj1vHfhHUtBXUo9PFob2ML55Q3G/bz23rn6igD7WooooAKKKKACiiigCO5uILdN9xPHEvTdIwUfma8s/bLv7G6/ZQ+IdvbXtvNNL4avFSOOVWZyYmwAAck15r/wAFesf8Mc3nPP8AbVl/6E1fnj+xWQP2t/hxkgf8VPZdf+uq0AeeNpWqAEnTbwADJzA3H6VUIOcY5r94PiZg/DXxDjp/ZN1/6KavwfBOeOtAH7f/ALOep6bH+z34ER9QtVZfC+mhlM6gg/ZY+DzXZf2tpf8A0ErP/v8Ar/jX4HNncc9aSgD7U/4LX3NvdfGHwa9tcRTKugyAmNwwB89vSvjG1s7u5B+zWs023r5cZbH1xUWTtx2r7x/4Ic5/4SL4j/8AXpp3/odzQB5t/wAEjrG9tv2wbWW5s7iFP7EvRukiZRnavciv1VpHxt+bpRkACgAdlRSzsFA5JJwBVT+1tK/6Cdn/AN/1/wAazfimM/DLxF/2CLrH/fl6/B+gD98v7W0v/oJWf/f9f8aP7W0v/oJWf/f9f8a/A4gjr3pKAPrL/gsnPBcftVaZJbzxzJ/witqN0bhhn7Rc8ZFfKdpaXd1u+y200+z73lxlsfXFQkkjHpX3n/wQ4/5D3xI/69tN/wDQrmgD4Y/snVP+gbef9+G/wr1D9inTdRi/a1+Hckun3SIviS0LM0DAAeYOpxX7RE80hGaAB2VVLMQFAySTgAVUGraURkanZ/8AgQv+NZnxW/5Jd4k/7A13/wCiXr8IT2oA7r9oPTdRm+PnjeWGwuZI5PE2oMjpCxVgbmTBBA5FfqD/AMEuYZYP2IvCEU8UkTrJf5R1Kkf6bP2Neofs6kH9nzwKQeP+EX07kf8AXrHXYrjHFAEF1f2NtL5Vxe28L4ztklVTj1wTXwl/wWzI1TRfh0umH7aYrjUjILb95syttjO3OM4P5V5Z/wAFmgR+1jp5I6+FLXH/AIEXNd//AMENgf7b+JJxx9n0z/0K6oA8z/4JIW9xp/7XUNzqEElpD/Yd4vmToY1ydmBk4FffH7bOpadL+yR8RI4r+1d28OXQVVmUknYegzXm/wDwWA5/Y9n68a7Zf+z1+U6kg5HWgDoPhN/yVbwz/wBhq0/9HJX7u1+EXwmOfit4ZJ/6DVp/6OSv3cJAGTQAtfkb/wAFQrC/uP23fGMsFjcyoUscOkLEH/QoOhAr9cqQYyQOtAH4Hf2Tqn/QNvP+/Df4V94/8EQrS7tdX+JH2m1mh3waZt8yMrn5rrpmv0BpMc5oAZdXEFtH5lxPHCmcbpHCjPpk15L+25qWnTfsj/ESOK/tXdvDtyFVZlJPydhmvN/+Cwf/ACZ9J/2H7P8AlJX5UKSDkdaAFjR3bailmJwABkmrX9k6p/0Dbz/vw3+FbHwd3f8AC2fDG3/oOWfT/rulfu1QBw3wC1LTovgV4Kilv7WOSPw3p6ujzKGUi2jyCCeDXW/2tpX/AEE7P/v+v+Nfh5+0EMfHrxsP+pl1D/0pkrkcH86APrX/AILBwTaj+1ZZXGnxPdxDwxaqZLdTIoImuOMrkZ5FfKv9k6p/0Dbz/vw3+FfqD/wRrz/wyXe5/wChpu//AETb19YEgHB70Afld/wSLt59O/a3W51CGS0h/sG8XzJ0Ma5zHxk4Ga/Ub+1tL/6CVn/3/X/GvmP/AILC/wDJn7f9jBZ/ylr8qaAP3y/tbS/+glZ/9/1/xo/tbSv+glZ/9/1/xr8DaKAP39jdZEDowZWGQwOQRX5A/wDBUP8A5Pi8a/8Abj/6QwV+qPwAGPgR4J/7FvT/AP0mjr8rv+Cof/J8XjX/ALcf/SGCgD7G/wCCOl9ZW37Jt3HcXlvC58T3Z2ySqpx5NvzgmvrK1vLS6Yi2uoZiv3hHIGx9cV+BJJxj0r74/wCCGwH2/wCJR7+Vpn87qgD9BaKKKACiiigAooooApa9o+ka5Ymy1rS7LUrUsGMF5brNGSOh2sCMisrT/AHgSwvor2x8FeHbW5gcPDPBpUCSRsOjKwXII9RXRUUAYXxMAHw18Qgf9Am6/wDRTV+DwJByK/ffU7O21DTbiwvIxLb3UTQzISRvRgQwyOeQTXh3/DGP7NP/AETGD/wa3v8A8eoA6H9nv4e+Abz4B+B7u78D+G555/DOnSSyy6RAzyMbaMlmJXJJJySa6/8A4Vr8Of8AoQPC/wD4Jrf/AOIr8vfiZ+1J8d/AnxI8QeCPCnj6bTtA8NatdaVpNkunWkgtbW3laKGMM8RZtqIoyxJOOSTX6A/8E+vG/in4i/sp+HfFvjLVW1TWb6a8W4umhjjLhLqVF+VFVRhVUcDtQB6D/wAK1+HP/QgeF/8AwTW//wARXxl/wV/jj+Huh+A5vAKL4Vkv7m/W8bQh9hNyFWDaJDDt37dzYznGTjqa+9a4b41/B34b/FyDTofiH4aj1pNJaRrIPdTQ+SZAof8A1TrnOxeuelAH57f8Eo/GPi7Xf2trWw1vxVrepWp0a8c295qM00ZYKuDtZiMjNfe/7ZF3dWH7KnxAvbG5mtbm38O3bwzwSFJI2EZwysOQR6ivnz9sn4Z+CP2ZfgtN8UPgfoaeE/FkN9BYx6lHcS3RWCUkSJsuGkTkKOduRjgivjXxn+1d8f8AxX4U1Hw14g+IU15peq2z2t5bnTbRBLE4wy7liDDIPUEGgDmvhz8QfH158QdCtLvxx4juLe41S2jmhl1adkkRpVBVlLYIIJBBr9lf+Fa/Dn/oQPC//gmt/wD4ivww0u8udO1O31CylMVzaTJNDIADsdSGU4PHBA617j/w2d+0t/0U6f8A8FVl/wDGaAPN/wBoSKG3+Pfje2t4Y4YIfE2opFFEgRI1FzIAqqOAAOAB0rj6/Wv4a/stfAfxz8OdA8beKvAMOoa94k0q21XVbxtRu4zc3VxEss0hVJQq7ndjhQAM8ACvz7/4KBeCfC/w7/as8R+EvBulLpmjWMdmbe1WZ5RGXtYnb5nZmOWZjye9AHjFfef/AAQ4/wCQ98SP+vbTf/Qrmvgyu6+Cfxj+JHwjn1Gb4eeJZNFfVljW9KWsM3nCMsU/1qNjG9umOtAH6W/8FYdW1XRP2Sp7/RdUvdNu11qzUXFncPDIFJfI3KQcH0r8wP8AhZXxG/6H/wAUf+Dm4/8Ai6+pv2NfiV42/ab+NEfwv+OOuP4s8Jy2E98+myW8VqDPFt8t99usb8bjxuwc8g19cf8ADGP7NP8A0TGD/wAGt7/8eoA/Lv4bfEHx7efETQLO88b+I7i3uNVto5oZdWndJEaVQyspbBBBIIPWv2U/4Vr8OT/zIHhf/wAE1v8A/EV494t/ZK/Z78OeFNT8Q6N8O4bXUtJspr2ynGp3jGGaJC6PhpSDhlBwQRxzXwF/w2d+0t/0U6f/AMFVl/8AGaAP2BtLa3tbSO1toI4YIUCRxRqFRFAwFAHAAHAAr8p/+CmPjXxlov7aHi3TtH8Xa9p9nGliY7a11OaKJCbOAnaqsAMkk8DqSa5b/hs79pb/AKKdP/4KrL/4zX2R+yf8HPhv+0P8CNG+Lnxj8NR+JvGWutcLqOqyXU1s1wIZ5IIsxwOkY2xRRrwoztycnJoAZ/wSk0nSvHf7NN/rXjjTbTxNqSeJLm3W91qBb2dYlhtysYklDMFBZiFzjLE9zXFf8FgY0+Huk+AZfAKDwq+oT6gt42hD7CbkItvsEnk7d+3c2M5xuOOprj/22fHfiv8AZZ+L1v8ADf4Das3hDwxdaRDq02nxQx3Ye7kkljeXfcLI/KQxDG7Hy8Dk18zfGz41/E74uQadD8Q/FMmtJpLSNZB7SCHyTIFD/wCqRc52L1z0oA5vXvGXi/XNPNhrXivW9StSwcwXmoyzR7h0O1mIyPWsSivQP2VfDujeLf2j/BXhnxDZC90rVdbt7a8tjIyCWNmAZdykMMjuCDQBz/wl/wCSq+Gf+w1af+jkr93WAIwRmvD9J/Y+/Zy03U7bUbL4bQRXNpMk0En9qXh2OrBlODNg4IHWvcaAPxV+PXxC8fWnxz8aWtr458SQwQeI7+OKKPV51WNRcyAKAHwAAAMV+mH/AATN1HUdX/Yw8Jajq2oXV/eTPfebc3c7Syvi9mAyzEk4AAHPQVd1/wDZE/Z31vXr3WdU+HMFxfajcyXV1MdTvF8yWRiztgTADLEnAAFenfDDwT4Y+Hngqz8I+DtKXTNGsDIba1WV5BGXdpG+Z2ZjlmY8nvQBv0UUUAfLP/BYP/kz6T/sP2f8pK/Kev3X+Lnw88HfE7wkfDHjnRU1bSjOlx9maeSIeYmdrbo2VuMnvXzb+1b+yn8AfCP7N3jXxN4e+H0NlqulaLPc2dyNSu3MUirkNtaUqcehBFAH5fW081vOk1vK8UsbBkdGwysDkEEdCPWuk/4WV8Rv+h/8Uf8Ag5uP/i65eigD9rvgh4C8Dal8F/CGo6j4M8P3l5eeH7Ge5ubjS4ZJZ5Gt0Znd2UlmJJJJOSTmvzJ/4KXadp+k/to+LtP0qwtbC0gWy8q3tYFiiTNnAThVAAySSeOSSa/Vf9nz/kgvgj/sWdO/9Jo65T4mfsy/A74g+Nrzxd4w8CQ6lrOobPtN02oXUZk2Isa/KkqqMKijgdqAPx20Hxl4u0OyNnoninWtNti5kMFlqEsMZY4y21GAzwOfavvD/gi34l8R+ItS+If/AAkHiDVNV+zxab5Iv72Sfystc527ycZwM49BXz5/wU2+G/gr4W/tFWvhvwHoi6RpcmgW901utxLKDK0sys26RmbkIvGccV7f/wAEN/8AkJ/En/rjpn/oV1QB7B/wWG/5M/b/ALGCz/lJX5UV+63xc+Hfg34n+Ev+EY8daKmraV9oS4+zNPJEPMTO1t0bK3G49+9fK37cv7MHwL8B/sq+LvFvhPwHDp2s6bBA1pdLqF1IYi1zEh+V5SpyrMOQetAH5pUVt/DSxtNU+I/h/TL+HzrW91a2gnjLEb43lVWXI5GQT0r9a/8AhjH9mn/omMH/AINb3/49QB6X8Af+SEeCf+xb0/8A9Jo6/K3/AIKh/wDJ8XjX/tx/9IYK/XTQdMsdF0Ky0bTIBb2OnW0dtawhiwjiRQqLkkk4AA5Oa8v+Jn7MnwO+IPja98XeL/AkOpazqOz7VdNqF1GZNiLGvypKqjCoo4HagD8XK++v+CG3/H98Sv8Arnpn87qvoz/hjH9mn/omMH/g1vf/AI9XdfBP4K/DL4Ryak/w78Lx6K2riIXpS7nm84R79n+tdsY8x+mOtAHfUUUUAFFFFABRRRQB49+3H8W9d+CnwJn8c+HtO0+/vItQt7YQX4cxFZCQT8jKcjHHNfF3/DyH4sf9CR4M/wC/d1/8er7h/a8+D/8AwvH4PTeAzr50RZb2C6+2C0+0Y8sk7dm9eueueK+U/wDh2dH/ANFjb/wnP/uigDiv+HkPxY/6EjwZ/wB+7r/49R/w8h+LH/QkeDP+/d1/8ertf+HZ0f8A0WNv/Cc/+6KP+HZ0f/RY2/8ACc/+6KAPhPx3rtx4p8caz4nvIoobjWtRnv5o4c7EeWRpGVcknALEDJziv1g/4JVf8mP+Ev8ArvqH/pbNXhf/AA7Oj/6LG3/hOf8A3RX1x+yt8LT8GfgnpPw8Gtf2yulyXDi9+zeQZPNmeXGzc2Mb8dTnFAHotfNv/BQ/9onxX+z9pnhW68MaLo+pnX5rqOcakspEYiERXb5br18w5znoK+kq8G/bg/ZuH7RFh4dtW8Xnw8PD8tzIGGn/AGrz/NEYxjzE248v3zmgD5m+Gnxq8Q/tseJ1+B3xC0vTNA0W5hfU2vdBWRboSW/KqDM0ibTuOflz7itb9oD9gz4aeAfgj4q8a6d4u8V3N5oOkT3sENxJbmKR40LBW2xA4JHOCDXp37I37Fw+B3xhi8dp8RDrhjsprX7GdH+z58wAbt/nP0x0xXrv7bGf+GRfiNn/AKFm8/8ARRoA/FI9aK0PCWnLrHijTtIaXyv7QvIrbzNu7ZvcLux3xnOK+8f+HZ0f/RY2/wDCc/8AuigDzfwR/wAFBPif4X8FaP4ZsvB3hGa20bT4LGGSaO5LukUaxqzYlAyQozgV8+/tE/EzVvjB8WtS+IGuWFlY3+qJCssFiHEKeVEkQ272Y8hATk9aw/iVoK+FfiFrvhdbn7V/Ymq3Nh9o8vZ53kytHv25OM7c4ycZ619R/sr/ALD8fxl+B2j/ABD/AOFkNo39qvcL9iGi+f5XlTvF9/zlznZnp3oAn/YK/ZF8C/HX4LXXjLxH4j8Q6dd2+szWCw6e8IjKJFC4Y742OcyHvjgV7b/w7e+E/wD0O/jP/v5a/wDxmuLf4rn9glv+FLpoY8eDUR/wkH9qG6/s3y/O/c+T5W2XOPs2d27nfjAxz7x+w5+0/J+0TqHiO2/4QxfDo8PRW0m4an9q8/zjIMf6tNuPL9857UAR/sz/ALHXgT4J/E+Pxx4d8TeIr+9S0ltRDfvAYtsmMn5I1ORj1r6MorlPjj4wb4ffCPxF44WwGof8I/ps199kM3lefsXO3fg7c+uD9KAN7xHpsWs+Hr/SJ3eOLULWS2kdMblV1KkjPGcGvj8f8E3vhPjnxv4z/wC/lr/8ZrmvCv8AwUek1rxRpuj/APColh/tC8itvN/4SHd5e9wu7H2cZxnOM194KG2kE8+tAHxr/wAO3vhP/wBDv4z/AO/lr/8AGa+lv2ePhppPwg+EmmfD/Q769vbHS2maKe9KGZ/MleU7tgA4LkDA6AV8mfET/gonJ4W+IGu+GP8AhUy3X9i6pc2H2j+39nneVK0e/b5BxnbnGTjPWvqX9lX4nn4x/A3R/iG2jf2OdVa4X7F9p8/yvKneL7+1c52Z6DrQB59+1J+yJ4H+OnxJh8ZeJPEfiHTruDTo7BYdPeARlEeRwx3xsc5kPfsK84/4dvfCf/od/Gf/AH8tf/jNfZlFAHxn/wAO3vhP/wBDv4z/AO/lr/8AGa6D4UfsG/DbwB8StD8a6V4u8VXN7oN9HewQ3MluYpHQ5AbbEDj6EV6v+2F8Yn+Bnwgfx2ugDXAl/DafYzefZ8+Zu+bfsfpt6Y718p/8PMZP+iOL/wCFH/8Ac9AH3Z431KfRfBWr6xbpG82nafPcxrJnazJGzAHHOCRX5xD/AIKQ/Fj/AKEjwZ/37uv/AI9XQ+K/+Cjr634W1PRm+EawDUbKa180eId3l+YhXdj7OM4znGa+FBt3HPTHpQB+7/wu1u58TfDPw74kvIoobnWNItb6aOLOxHlhV2C5ycAsQM1u1+c3w+/4KKP4X8BaH4ZX4SrdDRtMt7ETnxBs83yolj37fs5xnbnGTjPWtj/h5jJ/0Rxf/Cj/APuegDuv28/2u/HXwL+Nlv4M8OeHPD2o2c2jQ35m1BJjKHeSVSvySKMYjHbPJrxT/h5D8WP+hI8Gf9+7r/49XaJ8JR+3oP8Ahdb66fAZsv8AiQf2ULX+0t/kfvfO83fFjP2nG3bxt6nPHgv7c/7MS/s72XhqdfGR8Q/8JDJdJg6b9l8jyREf+ej7s+b7Yx70Aejf8PIfix/0JHgz/v3df/Hq574sft4/En4gfDTXPBOq+EfCttZa7YyWc81slwJY0cYJXdKRn6g15R+x38HF+OfxhHgVvEB0MNp8159rFp9ox5e35dm9eu7rntX1b/w7Oj/6LG3/AITn/wB0UAfCngPTLfW/GukaNdPIkOo6jBayPHjcqySKpIzxkA8Zr9HP+Hb3wn/6Hfxn/wB/LX/4zXHH/gnwngYf8JqPiq19/wAI3/xNfsv9g+X9o+z/AL3y93nnbu2Yzg4znBqP/h5jJ/0Rxf8Awo//ALnoA5fWf27PiR8NdYu/hzpPhLwtd6f4QnfRLS4uo7gzTRWrGBHk2yhd5WME4AGScAVW/wCHkPxY/wChI8Gf9+7r/wCPV2i/sDp8TlHxJb4otph8Yj+3PsP9hed9l+1fv/K3+eu/b5m3dgZxnA6V8g/tTfDJfg98ctZ+Hi6wdX/sgQZvTbeR5vmQRy/c3NjHmY6nOM0ATftSfGXXvjn8SIfGfiPTNN0+8h06OxEOniQRFEd2DfOzHOZD37Ctz9kj9o3xV+z7Nr0vhjRNG1NtfW3W4GpLKfLEPmFdnluvXzTnOegr0X9jX9jmP49fCWbxt/wsBtB8nVJrD7J/ZH2nOxI237/OTr5mMY7da9Y/4dnR/wDRY2/8Jz/7ooA4r/h5D8WP+hI8Gf8Afu6/+PVyXx3/AG4PiH8VfhLrPgDWvCvhizsdajjSaezS4EyBJUkG3dIw6oByOhNexf8ADs6P/osbf+E5/wDdFcL+0t+wonwl+B2v/EIfEw6t/YkUTiyOieR52+aOLG/zmxjfnoelAHyP4W1SbQ/E2na1bxxyTabeRXUaSZ2s0bhwDjnBIr6+P/BSH4sdvBHgz/v3df8Ax6vjKigD94vhjrVz4k+G3h/xFeRRRXGr6Ta3s0cWdiPLErsq5ycAsQM9q3K5L4A/8kI8E/8AYt6f/wCk0dfNf7Uf7cr/AAf+OWt/DsfDRdXGj+R/pp1ryPN8yCOX7nktjHmY6npmgD7Bor8/v+HmMn/RHF/8KP8A+5699/YZ/abf9om58Sxt4NHh4eHltWyNS+1ef5xl/wCmabceV75z7UAfQlFFFABRRRQAUUUUAcR+0F8VPDHwc+HcnjTxcl++mx3MdswsYBLLvkJC/KWUY49a8I/4eF/AT/n18X/+CuL/AOPVe/4K9f8AJm95/wBhqy/9Cavyw8L6LqviPxFZaDodjLfalqM629pawjLzSMcKo9yaAP1B/wCHhfwE/wCfXxf/AOCuL/49R/w8L+An/Pr4v/8ABXF/8er4N/4Za/aF/wCiTeIv+/C/40n/AAy1+0L/ANEm8Rf9+F/xoA+8/wDh4X8BP+fXxf8A+CuL/wCPUf8ADwv4Cf8APr4v/wDBXF/8er4M/wCGWv2hf+iTeIv+/C/40f8ADLX7Qv8A0SbxF/34X/GgD7z/AOHhfwE/59fF/wD4K4v/AI9R/wAPC/gJ/wA+vi//AMFcX/x6vgz/AIZa/aF/6JN4i/78L/jXKfFP4UfEb4bW9lP478IaloMeos6WjXkYUTFACwXBPTcv50Afqp+z9+1v8K/jH8RI/BfhGDxAmpSW0lypvrFIotkYBb5hIxzz6V0/7bP/ACaN8Rv+xavP/RZr88/+CQf/ACeNa/8AYEvf/QVr9DP22f8Ak0b4jf8AYtXn/os0AfjN4I1C30nxnpGqXW/yLHUILiXYMttSRWOB3OAa/Tz/AIeF/AT/AJ9fF/8A4K4v/j1flrp1pcX9/DZWcTTXFxIsUMa9XdjhVHuSQK9Y/wCGWv2hf+iTeIv+/C/40Aew+LP2KvjF8SvFWp/Ebw5ceGl0bxfeza3pq3eoSRzC3unM8QkUREK+yRcgE4OeTXs3wU+P3gT9k/4cWPwJ+KMWry+KfDTSyXz6NarcWhFxI1zHskZ0Lfu5kz8owcjnGa9b+E37QfwW8I/Cvwz4U8TfEbRNL1vQtFtNO1OwuJiJbS5hhSOWJxjhldWU+4Nfnd/wUU8VeHPG37XHiXxL4T1i21bSbyKzEF5bNujkKWkSMAfZlI/CgCz/AMFEPi/4S+NnxzsvF3g1NRTT4NCgsXF/brFJ5qSzOcBWbjEi859a6j/gmn8f/AnwI1PxhceN4tXddchs0tP7OtVmIMTTFt251x/rFx171458Nfgp8VviD4ffXPBXgbVtb06O4a3e5tIwyLKoVimc9QGU/jXQf8MtftC/9Em8Rf8Afhf8aAP0q/Z8/a2+Ffxk+IieC/CMHiBNSktZLkG+sUii2Jjd8wkY55HavQf2kfCmqeOvgL4u8HaI1uuo63o89nam4cpGJHUgbmAJA/A18M/8EyPgh8WvAH7UMHiDxl4C1jRtMXSLqE3d1EFQOwXauc9Tg1+hnirXdJ8NeHrzXddvorHTdPgae7upjhIY15LMfQUAfmp4H/YE+OmkeNdH1W6uvCZgsdQguJQmpyFtqSKxwPK64Ffp3XkX/DUn7Pf/AEVnw7/3/P8AhR/w1J+z3/0Vnw7/AN/2/wAKAPyQ/aJ/5OC8df8AY0aj/wClUlfY/wCxJ+2L8I/hR+zV4f8AAniiDxG+q6Y10ZzZ2CSRfvLmWRdrGQE/K654HOa8D+K/7Pfxq8W/FLxL4q8NfDjW9T0XXdZu9Q0y+t4QYru2mmeSKVDnlWRlYexrn/8Ahlr9oX/ok3iL/vwv+NAH6x/s5fF/wn8bPAc3i7wbHqKafBfyWLi/txFJ5iIjnADMMYkXnPrWT+05+0D4E+A9vo03jeLV5F1151tP7OtVmwYghbdudcf6xcde9eff8Er/AAP4u+Hv7ON9oHjbw9e6JqUniO4uUtrtArtE0NuA4wTwSrD8DXF/8Fdfhj4/+JWl+A4fAfhTUdefTZr9rwWaBvIDrb7N2SOu1sfQ0AeW/t+/ta/Cv4y/s/SeDPCMHiBNSbU7e6BvrFIotibt3zCRjn5h2r4cr13/AIZa/aF/6JN4i/78L/jVHxP+zp8b/Dnh6913XPhprlhpunQNPd3U0ICQxqMszHPQCgDzCigjBxSqCTgUAfTvhL9g344eI/CmmeIdPuvCgtNWsob23EupyK4jlQOu4CI4OGGea8O+OXw68QfCj4naj4E8UPZPqumCIzmymMkX7yJZVwxAJ+Vxnjrmv1N+Cf7SnwH0n4M+EdK1H4o+H7e8sdAsbe5hec7opEt0VlPHUEEV+eX/AAUP8UeHfGn7W/ijxN4U1i21bSL1LMW95bNmOTbaQo2CfRlYfhQB7Z/wTy/at+F/wU+BN14Q8Ywa++oTa3PfKbCySWPy3ihUfMZFOcxtxj0rlP8Agpb+0V8P/jxp/g+HwRFrEbaFLetd/wBo2iwgiUQBdu12z/q2z07V4d8Nfgn8VviD4ebXfBXgXVtb01J2t2urSMMgkUKSvXqAy/nXQf8ADLX7Qv8A0SbxF/34X/GgD0n/AII+f8ngx/8AYAvP5x1+nfxO8W6V4D+H2seMtbW4bTtEs3u7oW8YeQooydqkgE/iK+Av+CYvwR+LPw//AGnk1/xn4D1fRtMGjXUJurqIKgdtm1c56nBr7F/bi/5NB+Iv/Yu3P/oFAHjevftz/BTxlod74Q0i28UjUNftpNNszPpsaxiadTEm9hKSF3MMnB4r5o/4d6fHv/n68If+DSX/AOM183/C65t7L4k+Hr68nSC2tdXtZp5XOFjRZlLMfYAE1+wf/DUn7Pf/AEVnw7/3/P8AhQB4/wCFv22fg38OvDOnfD7xBbeJm1fwnZxaNqBtdPjkhNxbIIZDGxlBZd6NgkDIxwK+E/22PiH4f+Kv7SviHx34XW8XStUFr5AvIhHKPLtoo23KGYD5kbHPTFdP8U/2efjZ4q+J3iPxR4c+G+t6lo+t6xd3+m3tvCDHdW8szyRSoc8qyMrD2NeOePvCfiPwR4pufDfizSLnSdWtAhns7lcSRh1Drke6sp+hoA/TP/gjT/yaXe/9jTd/+ibevXf2nf2gvAfwHi0aTxvFq8g11p1tP7OtVmx5Xl7t251x/rFx1715F/wRp/5NLvf+xpu//RNvWN/wV1+GHxA+JNj4Dj8CeE9R15tNk1Brz7HGG8gOLfZuyR12Nj6GgD1b9nr9rT4WfGb4hDwZ4Qg8QJqJtJLrN9YpFHsTG75hIxz8w7Uv/BSv/kyDx7/17Wv/AKWQV8tf8Ewvgl8Wfh/+06uv+M/Aer6Npn9i3UH2q6iCoJGMe1c56nBr6l/4KV/8mQePf+va1/8ASyCgD8gfDmmXOteIbDRrMxi51G6jtYTI21Q7sFXJ7DJFfUX/AA70+Pf/AD9eEP8AwaS//Ga+bvhbd21h8TfDl9ezpBbWur2s08rn5Y0WZSzH2ABNfsJ/w1J+z3/0Vnw7/wB/z/hQB3/wr0e88PfDDw3oGoGI3elaPaWdwYm3J5kcKI20kDIypwcCviH9tT9jf4u/FX9pXxH478Mz+G00rVTbfZxeahJHL+7too23KIyB8yN3PGK+89F1Cy1bR7XVdNuEubO+gS4tp4zlZY3UMrD2III+tWaAPw+/aL+EXiv4K+Po/CHjGTTn1CWxjvVNhOZY/LdnUZJVTnMbcY9K+vf+CG3/AB/fEr/rnpn87qvNv+Cyv/J21p/2K9p/6OuK9J/4Ibf8f3xK/wCuemfzuqAP0EooooAKKKKACiiigD5f/wCCvX/Jm95/2GrL/wBCavzw/Yq/5O3+HH/Yz2X/AKNWv0P/AOCvX/Jm95/2GrL/ANCavzw/Yq/5O3+HH/Yz2X/o1aAP2snlit7d5pnSOKNSzuxAVQOSST0Fcv8A8LP+Gv8A0UPwp/4O7f8A+Lq/8TgD8NfEIIz/AMSi6/8ARLV+DtAH7p/8LP8Ahr/0UPwp/wCDu3/+Lo/4Wf8ADX/oofhT/wAHdv8A/F1+FlFAH71+GvEfh/xFBJP4f1zTdVihbZJJYXkc6o2M4JQnBxzg18Qf8Fxv+Rd+HH/X3qP/AKDbVs/8ERv+SN+Mz/1H4/8A0nWsb/guN/yLvw4/6+9R/wDQbagDxT/gkH/yeNa/9gS9/wDQVr9DP22f+TRviN/2LV5/6LNfnn/wSD/5PGtf+wJe/wDoK1+hn7bP/Jo3xG/7Fq8/9FmgD8bvhjIkXxI8PzSyLHHHq1qzu7YVQJlJJPYD1r9t/wDhZ/w1/wCih+FP/B3b/wDxdfhZRQB2H7Qk0Nz8efG11bTxzwT+JtRkilicOkim5kIZWHBBBBBHWuPJJ6mgk+tFAH6W/wDBIfxl4Q8PfsvahZa/4r0TS7p/E9zIsF9qMUEhQwW4DBXYHBIPPTg19c+G/FnhfxC8qeHvEek6u0AUzCwvopzEDnG7YxxnBxn0r8Ga+8/+CHAJ134kHHAttNGf+BXNAH354h1rRtBsPt+uapY6bahgn2i9uEhjDHoNzkDJ9K8e/a38a+DfEX7MvjrQvD/i3QtW1TUNAuYLOxsNShnuLmRkIVI40Ys7E9AASa4z/gr+M/sdXBxnGuWR+nL1+e37EYz+1z8OeM/8VLaf+jBQBy03w0+I8MLzTeAPFEccalnd9FuAqgckk7OAK5d1KnBr93virkfC/wASEdf7Gu//AES9fhAaAP3M/Z3OP2fPAp/6lfTv/SWOtHWfHngfR9Rk0/WPGXh/T7yLHmW13qkMUqZAIyrMCMgg/Q1nfs6EN+z54EIIIPhfTsH1/wBFjr8t/wDgqZt/4bj8Y7cZ2WG7Hr9hg/8ArUAfrT4d17Q/EFobzQdX0/VLZXMZnsblJ4wwAJXchIzgjj3FaOBnOK+Sf+CMe3/hk7UsYz/wld1n6/Z7WvragAryz9t//k0P4jf9i5df+gGvU68s/bf/AOTQ/iN/2Ll1/wCgGgD8VD1oBI6Gg9aKAA0En1oooA/Uv/gjP/yaZf8A/Y1Xf/oi2r6d8SeKfDXh3yv+Eh8QaVpAuCwhN/exwebjGdu8jOMjOOmRXzD/AMEZiD+yZfgEceKrvPt+4tq88/4Lkgf2T8NTgZ8/U+f+A2tAH2Yfid8ND1+IXhT/AMHdv/8AF15z+15418HeI/2YvHWg+HvFuhatqmoaFcQ2djYalDPcXMhX5UjjRizsewAJNfjlXqn7D2P+Gvfh1n/oYrX/ANDoA5Sb4a/Ea3gknn8BeKIYo1LvI+jXCqqgZJJ2cADvXLV+7nxfJHwm8UEf9AS8/wDRD1+EdAH7UfAr4j/Dy0+CPg61u/HnhiC4g8O2Ec0UusW6ujC2jBVgXyCDxg1+Z/8AwUs1LTdY/bP8XajpGo2moWc62XlXNpOs0T4s4AcOpIOCCDg9Qa8HooA/TH/gkb4y8IeHv2W7yx1/xXoel3TeJbqRYL7UYoJChhgAba7A4JB59jX1F/ws74aZz/wsLwp/4O7f/wCLr8LDz1ooA/dP/hZ3w0zn/hYfhT/wd2//AMXXiv8AwUR8e+BtY/Yz8cadpPjPw9f3k9tbCK3tdVglkkIu4CQqqxJwATwO1fktRQACjJ9aKKAP3Q+AP/JCPBP/AGLen/8ApNHXXVyXwB/5IT4K/wCxb0//ANJo662gD8sv+Cyv/J21p/2K9p/6OuK9J/4Ibf8AH98Sv+uemfzuq82/4LK/8nbWn/Yr2n/o64r0n/ght/x/fEr/AK56Z/O6oA/QSiiigAooooAKKKKAPl//AIK9f8mb3n/Yasv/AEJq/PD9ir/k7f4cf9jPZf8Ao1a/Q/8A4K9f8mb3n/Yasv8A0Jq/PD9ir/k7f4cf9jPZf+jVoA/ZP4nf8k28Q/8AYJuv/RLV+DtfvF8Tv+SbeIf+wTdf+iWr8HaACiiigD9Jv+CI3/JGvGf/AGH4/wD0nWsX/guN/wAi78OP+vvUf/Qbatr/AIIjf8ka8Z/9h+P/ANJ1rF/4Ljf8i78OP+vvUf8A0G2oA8U/4JB/8njWv/YEvf8A0Fa/VfULS0v7GWyvrWG6tp0KTQTxh0kU9VZTwQfQ1+VH/BIP/k8a1/7Al7/6Ctfq7QBzP/CuPh5/0Ifhj/wT2/8A8RR/wrj4ef8AQh+GP/BPb/8AxFdNRQBzP/CuPh5/0Ifhj/wT2/8A8RR/wrj4ef8AQh+GP/BPb/8AxFfmJ8a/2t/2htC+Mvi7RdK+I9xb2Om6/fWtrCNNtGEUUdw6ouWiJOFAGSc8VzP/AA2Z+0t/0U+5/wDBXZf/ABmgDsv+CvujaPof7UOm2WiaTY6bbHwvbOYbK2SFCxuLnLFUABPA59h6V80eHfEXiDw+0raDrupaW1wAJjY3kkBkAzjdsIzjJxn1Nfop+xF4F8K/tS/CK6+I3x50lfGHia01eXSYNQmmktWS0jjikSLZbtGhAeaU5K5+br0r2L/hjP8AZp/6Jhbf+DS9/wDj1AH5I674w8Xa3YGx1nxTrWo2pYMYLzUJZo9w6HazEZFZenXl3YX0V7Y3U1rcwOHhngkKPGw6MrDkH3FfsF/wxn+zT/0TC2/8Gl7/APHq4D9qj9lX4BeE/wBnHxt4l8PfD23stU0rQ7m5s7kahduYpVQlWw0pBwfUEUAfnv8ADbx/47vPiLoFpd+NfEVxb3Gq20c0MuqzukiNKoKspbBBBIIPWv2WHw4+Hn/Qh+GP/BPb/wDxFfiP8Kf+So+G/wDsM2n/AKOSv3fFAEdrBBa2sdtbQxwwwoEiijUKqKBgKAOAAOMCsfWfBXg3V9Rk1DVvCWhX93LjzLi602GWR8AAZZlJOAAPwrbYZUivze/b+/aV+N/w7/as8S+EfB3jufTNGsUtDbWi2FrII99rE7fM8TMcszHk96AMT/gq7quqeBv2lrHRvBOo3fhrTX8NW07WWjTtZwNK09wC5SIqpYhVBbGcKB2Fej/8EWfEviPxBrXxDXXvEGqaoLe304wi+vZJxHlrnO3eTjOBnHoK3/2JPAnhX9qT4QXPxH+POkp4w8TWurzaVDqE0slqyWkccUiRbLdo0wHmkOdufm5PArnf29LeH9kmw8MXf7PKf8IVN4sluo9aaEm7+1rbiIwg/afM27TNL93Gd3OeKAPvmvLP23/+TQ/iN/2Ll1/6Aa/Mv/hsz9pb/op9z/4K7L/4zXW/Af8AaK+MvxZ+Mvhr4afELxrNrXhXxVqcWm6zpr2VtCt3bSNteMvFGrrkHqrA+9AHz18K445vih4cimjSSOTWLRXR1DKwMyAgg8Ee1ftwfhx8PP8AoQ/DH/gnt/8A4ivHvGH7J37PnhvwjqviPRfh1b2up6RYzXtlcDUbtjDNEhdHw0pBwyg4II45FfAA/bL/AGlu/wAT7n/wV2X/AMZoA81+PsMNv8dvGtvbwxwwxeJNQSOKJAqIouZAFVRwABwAK/TL/gmf4L8Hax+xd4Qv9W8JaFf3cjXwkuLrTIZZHxezgbmZSTgADnsAKv8Aw4/Za+Avjb4eaD4z8T/D+DUNc8RaXbanql42oXaG5uZ4lllkKpKFUs7scKABngAV7h8MPBPhn4eeDLTwn4O0xdM0axMhtrRZXkEe92kb5nZmOWZjye9AGloGjaPoVibLRNKsdNtmcyGGztkhQsQAW2qAM4A59hXwv/wXJ/5BHw2/676n/wCg2tVv+CnH7Qfxh+Fn7RVp4c8B+NJtH0uXw/b3b26WVvKDK0s6s2ZI2PIReM44r4++Nfxq+Jvxbg06L4h+KJdaXSWkayD2sMPkmTbv/wBWi5zsXrnpQB65/wAEmdI0nW/2sksdZ0uy1G1OhXbGC8t0mj3Ax4O1gRketfe37YHhDwl4f/Zf8d63oPhfRdL1Ox0K4mtL2y0+KCe3kC8PHIihlYdiCCK+Ff8Agj5/yeDH/wBgC8/nHX6h+N/Dmj+LvCeoeGfENmLzStVt2try2LsgljYYK7lII/Ag0Afi18LvH3jq9+Jnh2zvPGniG4trjV7WKaGbVZ3SVGmUMrKWwQQSCD1r9lP+FcfDz/oQ/DH/AIJ7f/4ivHPGf7J/7P3hnwfqviTQ/h3b2mqaPYT31jcDUbtjDPFGzxvhpSDhlBwQRxyDXwD/AMNmftLf9FPuf/BXZf8AxmgD9Yf+FcfDz/oQ/DH/AIJ7f/4ij/hXHw8/6EPwx/4J7f8A+IpfgzqV9rPwi8K6zqdwbi91HQrK6upSoHmSvAjO2BgDLEnA4rpT0oA5n/hXHw8/6EPwx/4J7f8A+Io/4Vx8PP8AoQ/DH/gnt/8A4iviX/gpr+0H8YvhZ+0Ta+G/AfjSbSNLk0C3umtksreUGVpZlZsyRs3IReM44rtv+CUXxo+Jvxc1DxwnxD8Uy60ukR2Bsg9rDD5JkM+//VIuc7F656UAWf8AgrR4Q8JaH+ya17ovhbRdOuf7dtE8+z06KGTaRJkblUHBwK+Lv+CdNhYap+2d4HsNTsba9tJ7i5EtvdQrLHIPsc5GVYEHkA/UCv1q+Lnw78HfE7wp/wAI1450ZNW0nz0uPszzSRDzEztbdGytxuPfvXF/Dv8AZh+BngTxpYeLPCfgKDTdY012e1ulv7qQxlkZG+V5SpyrMOR3oA1fi18PfANv8KvE08Hgfw3HLFot26OmkQBlYQuQQdnBBr8SDX7t/GP/AJJF4q/7Ad5/6IevwlBwc0AdFa/EHx7bW0dvb+N/EcMMKBI449WnVUUDAAAbAAHav1l/4Jp6jqGq/sW+Dr/Vb+6v7ub7aZLi6naWR8Xs4GWYknAAA9AAK5z4P/sjfs7618JPC2san8N7ee91DQ7O5uZTqV4vmSPAjM2BMAMkk8DFfKv7Vvxm+Jf7P3x51z4SfCDxRJ4Z8G+H/I/szSorWC4W286COeTEk6PId0ssjfMxxuwOMCgCr/wWV/5O2tP+xXtP/R1xXpP/AAQ2/wCP74lf9c9M/ndV8YfF/wCJHjT4o+KE8R+O9afWNVjtktVuXgjiIiVmZV2xqq8F27Z5r7P/AOCG3/H98Sv+uemfzuqAP0EooooAKKKKACiiigD5f/4K9f8AJm95/wBhqy/9Cavzw/Yq/wCTt/hx/wBjPZf+jVr9D/8Agr1/yZvef9hqy/8AQmr8yPgt4vPw/wDi14c8bjTxqB8P6nDfC0Mvlef5bhtm/B25x1wfpQB+5fiHT4tX0C+0qaR44762kt3dMblV1KkjPfBr5A/4dvfCX/odvGn/AH9tf/jNcP8A8PMZ/wDojkf/AIUZ/wDkej/h5jP/ANEcj/8ACjP/AMj0Adx/w7e+Ev8A0O3jT/v9a/8Axij/AIdvfCX/AKHbxp/3+tf/AIxXD/8ADzGf/ojkf/hRn/5Ho/4eYz/9Ecj/APCjP/yPQB9Wfsn/AAE8NfALwzquh+GNY1bUoNWvFu5X1Joy6MECYXYijGB3FfMn/Bcb/kXfhx/196j/AOg21Z3/AA8xn/6I5H/4UZ/+R68I/bg/agk/aI07w5av4LXw9/wj8tzIGGpfavP80RjGPLTbjy/fOaAN3/gkH/yeNa/9gS9/9BWv1dr8ov8AgkH/AMnjWv8A2BL3/wBBWv1doAzPGt/LpPhDVdWgRHlsLGa5jR87WZI2YA45xkV+b3/DyD4t/wDQk+C/+/N1/wDH6/Rb4p/8kx8R/wDYHuv/AES9fg/QB+lOhfsM/Dj4oaHZfEvWvFfimz1Hxlbx67eW1nJbiCCa7UTuke6ItsDSEDJJwBkmrX/Dt74S/wDQ7eNP+/1r/wDGK+mP2cv+TevAf/Yrab/6Sx185/tV/twy/Br456x8PF+GyawNKS3b7adaMHm+bAkv3PJbGN+OpzjNAHmHxV+KWtfsLeJI/g58NrCw8Q6RqFsuvyXfiJXe5WaZmhZAYGjXYFtkI+XOWPPSuZ/4eQfFv/oSfBX/AH5uv/j9dtB8KF/b2T/hdM2uHwG2nH/hH/7LS1/tISeT++87zS0WM/adu3bxszk548H/AG5/2X4/2d9P8N3KeNG8Q/8ACQS3KFTpv2XyPJERz/rH3Z8z2xjvmgD6k/Yb/bD8ffG347ReB/EXhvw3p9k+nXF0Z9PjnEu6MLgfPIwwc88V9Aftuf8AJovxG/7Fq7/9Fmvyj/ZC+MTfA34wx+O08PjXCljNafZDd/Z8+Zj5t+xumOmK+g/jZ/wUAm+IPwk8ReCG+FkenjX9NmsTdjXTL5HmKV37PIG7HpkUAfJfwp/5Kj4b/wCwzaf+jkr93iMjFfgj4U1P+xfFGm6x5Pnf2feRXPlbtvmbHDbc84zjGa+7P+HmM/8A0RyP/wAKM/8AyPQBmfFH/goJ8UvDHxN8R+GrTwd4QmttG1i6sYZJYrne6RTPGrNiYDJCjOAK+TP2hfiXq/xe+LWp/EDXbGysr/VFhEsFkHEK+XEkQ272Y8hATk9c19mr+wVD8UlHxOb4nvpZ8aD+3jYDQxMLP7X+/wDK8zz137fM27tozjOB0pf+HZ0H/RY5P/CcH/yRQB8//suftdeOfgX8OJ/Bvhvw54e1C0n1GS/abUUnMgd0jQgbJFGMRjtnk1718IbyT/goFNf6f8UVXw2ngFY5tPbw0NhuDd7g4l8/zeB9mTG3H3mznjHy9+2j8E0+Anxat/BSeIzrwn0mLUPtRs/s23fJKmzZvfp5ec579OK3P2Hv2kn/AGd73xJcJ4PXxD/wkMdshB1H7L5HkmU/8833Z832xj3oA9Z/bn/Y98BfBL4ESeNvDviXxHf3q6lb2oh1CSAxbZN2T8kanPy+teA/sQf8nefDn/sY7X/0MV9Vw/Gx/wBuZ/8AhRUvhweB1mH9rf2ut5/aBH2f/ln5OyL72/ru4x0NSSfsZRfs9IfjgnxDfxA3gEf22NJOji1F95Pz+V5vnPszjG7a2PQ0Afbfxa/5JR4m/wCwLef+iXr8IhX3X4s/4KOza34V1PRT8Io4RqNlNa+b/wAJCW8vzEK7sfZxnGc4zXwoKAP3O/Z5/wCSA+Bv+xY07/0ljrsK4/8AZ5/5ID4G/wCxY07/ANJY67CgD57/AGof2Q/Avxz+JEXjPxL4k8Q6feQ6fHYLDpzwrHsR3YE742OcyHvjgV8S/wDBRT9mvwj+z9p/hKbwvrmt6k2vy3i3A1N4iIxCISu3y0Xr5pznPQV9bftn/tjS/AX4tweCU+H6a8J9Ki1D7UdXNtjfJImzZ5T9PLznPfpXlEF1/wAPESbGZP8AhXn/AAr396GQ/wBqfb/tnGMHyfL2fZf9rO/tjkA+Q/2ZPi9rnwR+Jg8b+HtN07UL0WUtoIdQDmLbJtyfkZTn5R3r6I/4eQfFv/oSfBf/AH5uv/j9dx/w7Og/6LHJ/wCE4P8A5IrlPjn+wDD8PPg/4j8cj4pvqB0DTpb0Wh0IRefsGdu/z2259cGgCHTP2+fib421K38G6j4Q8JQWniKZdMuJreK5EsUc5ETMm6YjcA5IyCM9jXsP/Dt74S/9Dt40/wC/1r/8Yr87vhB/yVnwv/2HLP8A9HpX7uUAZfgvQ7fw14O0rw5aTSy2+k2EFlDJLje6RRqilsYGSFGcAV8WfthftrfET4RftD6/8PtD8L+GL2w0n7P5M99HcGZ/Mt45Tu2SqvBcgYHQCo/iF/wUVm8MePtc8ND4Sx3I0bU7ix8//hICnm+VK0e7b9nOM7c4ycZr4s/ah+JrfGL436z8RG0UaOdXEA+xC588ReXBHF9/auc+XnoOuKAPs74V/CfRP25fDT/Gb4kahqHh7WLS4bQks/DzIlsYYQsiuRMsjbybhgfmxgDjrX0P+yX+zV4R/Z/uNdl8La5repHX1t1uBqbxN5fkmQrs8tF6+Yc5z0FfBv7G/wC2NJ8BvhNN4JT4fprom1SW/wDtR1c22N6Rrs2eU/Ty85z36V9rfsL/ALTsn7RF14lhfwYvh7/hHktWBGpfavP84yj/AJ5ptx5XvnPtQBv/ALdfxd174I/A4+OPDmnadqF6NTgs/J1BXMW2QPk4RlOflHevnf8AZM/be+IvxV/aG8NeAdb8K+F7Ox1maZJp7OO4EyBIJJBt3SsOqAcg8E16P/wWG/5M/b/sYLP+UlfnD+zX8Rj8JfjdoPxDXSBqx0SWVxZG48kTb4ZIsb9rYxvz0PSgD9tvFOlw654Z1HRLiR4odSs5bWR48bkWRChIzxkA8V8h/wDDt/4S4/5Hbxp/39tf/jNcz4N/4KOT674v0rQz8I44P7TvobTzf+EhLeX5kipux9nGcZzjIr7xoAzPBei2/hvwfpPh21llmg0iwhsopJcb3SKNUBbAAyQozgV+Sf8AwVD/AOT4vGv/AG4/+kMFfSfxA/4KLTeGfHmt+HB8JY7kaPqVxY+f/wAJAU83ypWTdt+znGducZOM18WftQfExvjD8cNa+IjaMNHOseR/oQufPEXlwRxff2rnPl56DrigDgK++v8Aght/x/fEr/rnpn87qvLv2Mv2OIvjz8I5vGz/ABBfQjFqk1h9kGkfac7Ejbfv81OvmYxjt1r7V/Ye/ZjT9nafxLKnjNvEP/CQraqQdNFr5HkmX/po+7Pm+2NvvQB9AUUUUAFFFFABRRRQB4p+3z8LPE/xj/Z/uPBPhJ7BNSl1G2uVa+maKLZGSW+YKxzz6V8Of8O8/j1/z++D/wDwaS//ABmv1OooA/LH/h3n8ev+f3wf/wCDSX/4zR/w7z+PX/P74P8A/BpL/wDGa/U6igD8sf8Ah3n8ev8An98H/wDg0l/+M0f8O8/j1/z++D//AAaS/wDxmv1OooA/LH/h3n8ev+f3wf8A+DSX/wCM0f8ADvP49f8AP74P/wDBpL/8Zr9TqKAPhn9gn9kn4qfBn9oGDxr4tuPD0mmx6bc2zLY3zyS75AAvytGoxxzzX3MOlFFAGV45sbjVPBmr6Xa7PPvrCe3iLnChnjZRk9hkivzG/wCHefx6/wCf3wf/AODSX/4zX6nUUAc58H9GvfDnwo8MeHNS8r7Zo+iWdjcmJ9yGSKBEbaSBkZU4OBxXxX+21+x38Wvi1+0nr/jvwvc+G49L1JLVYFvb+SOb93bRxtuURsB8yHHPTFfe9FAHg/8AwTv+EHiz4J/A298IeMZNOk1CfXJr5G0+dpY/LeKFBksqnOY24x6Vy/8AwUr+AHjr476Z4PtvBM2kRvoc1491/aN00IIlWELt2o2f9W2enavqCigD8sf+Hefx6/5/fB//AINJf/jNH/DvP49f8/vg/wD8Gkv/AMZr9TqKAPyx/wCHefx6/wCf3wf/AODSX/4zR/w7z+PX/P74P/8ABpL/APGa/U6igDnvhHo154c+FPhnw7qJiN5pGi2llcmJtyGSKFEbaSBkZU4OBXQ0UUAfE/8AwUN/ZT+J/wAbPjta+LvB1xoEenwaHBYsNQvXik8xJZnOFWNuMSLzn1rwn/h3n8ev+f3wf/4NJf8A4zX6nUUAfDn7Af7JXxT+DX7QUXjLxdc+HpNOXS7i1IsL55Zd77dvytGoxwe9fVn7SnhTVPHXwD8XeDtEa3XUdb0ieztTcOUjDuuBuYAkD8DXb0UAflj/AMO8/j0f+X3wf/4NJf8A4zSH/gnn8ehyb3wf/wCDSX/4zX6n0UAc/wDCbRrzw58K/DPh7UDEbzSdFtLK4MTbkMkUKI20kDIypwcV0FFFAHxL/wAFCv2Uvif8bPjtbeL/AAdcaBHp8OiQWLDUL14pPMSSZj8qxsMYkXnPrXWf8E0/2dfH/wAB9R8YS+Np9GkXXYrJbT+zrt5iDEZ927ci4/1i4696+rqKACuG/aW8Kar46+Afi3wboht11HXNJmtLU3EhSMOy4G5gCQPwNdzRQB+Y3gL9gb45aL460XWLu88JG30/Ure5mCanKWKJIrHAMIycA1+nNFFAH5n/ABU/YN+N/iT4n+JPENhd+E1tNW1i7vLcS6lIHEcszuu4CI4OGGRmsH/h3n8ev+f3wf8A+DSX/wCM1+p1FAH5Y/8ADvP49f8AP74P/wDBpL/8Zr6g/wCCav7O3xA+A1/4wk8by6NKuvR2S2n9m3TzYMRm3b9yLj/WLjr3r6uooA8Q/wCCgHwo8U/Gb4BnwX4QfT01E6rb3e6/naKPYgfdyFY5+Ydq+IP+Hefx6/5/fB//AINJf/jNfqdRQB+Y/gD9gb45aJ470TWbu78JG307Ure6mEepyliiSqzYBhGTgGv03DfLnFLRQB+Z3xR/YL+OHiL4m+I/EFhd+E1tdV1i6vLcS6lKHEckzuu4CI4OGGeawv8Ah3n8ev8An98H/wDg0l/+M1+p1FAHhP8AwT2+Efiv4K/Aq48HeMZNOk1CTWp71WsJ2lj8t44lHLKpzlG4x6V7tRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUGmk0ALkUZ9qSigBc0ZpKKAFzS5FNooAdkUZFNooAdkUZFNooAdkUZFNooAdkUZFNooAdkUZFNooAdkUZFNooAdRTaXNAC0UCigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigBp60UUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAAKdRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAH/9k='
    let pendingProjectIntent = null
    let announcementPopupClaimed = false
    function readUiLocalePref() {
      try {
        const value = window.localStorage.getItem(UI_LOCALE_KEY)
        return value === 'zh' || value === 'en' ? value : 'auto'
      } catch { return 'auto' }
    }
    function writeUiLocalePref(value) {
      const next = value === 'zh' || value === 'en' ? value : 'auto'
      try { window.localStorage.setItem(UI_LOCALE_KEY, next) } catch { /* 本地存储不可用时仍尝试通知当前页面 */ }
      try { window.dispatchEvent(new CustomEvent(UI_LOCALE_EVENT, { detail: next })) } catch { /* 忽略 */ }
      return next
    }
    const TAB_IDS = ['overview', 'handoff', 'tree', 'history', 'settings']
    const STATES = {
      missing: 'state.missing',
      empty: 'state.empty',
      ready: 'state.ready',
      attention: 'state.attention',
      error: 'state.error',
      disabled: 'state.disabled',
    }
    const UI_DEFAULTS = Object.freeze({
      defaultTab: 'overview',
      density: 'comfortable',
      motion: 'full',
      accent: 'theme',
      autoRefresh: true,
      motionCards: true,
      motionTabs: true,
      motionButtons: true,
      motionLoading: true,
      motionToast: true,
    })

    // 目录自动分类：按标题关键词归到固定主题，未命中的进「其他」。
    const CATEGORIES = [
      { id: 'progress', icon: 'inbox', key: 'cat.progress', re: /接手|当前|进展|下一步|待办|计划|目标/ },
      { id: 'design', icon: 'layers', key: 'cat.design', re: /方案|架构|决策|设计|实现|要点|选型|评估|思路/ },
      { id: 'rules', icon: 'shield', key: 'cat.rules', re: /规则|约定|约束|规范|边界|禁止|权限|要求/ },
      { id: 'workflow', icon: 'flow', key: 'cat.workflow', re: /流程|步骤|操作|安装|部署|使用|用法|命令|入口|导出|导入|指南/ },
      { id: 'troubleshoot', icon: 'wrench', key: 'cat.troubleshoot', re: /排错|故障|问题|坑|修复|错误|兼容|排查|注意/ },
      { id: 'reference', icon: 'file', key: 'cat.reference', re: /参考|资料|说明|记录|清单|索引|附录/ },
      { id: 'other', icon: 'tag', key: 'cat.other', re: /.*/ },
    ]

        const DICT_ZH = {
      'tab.memory': '元记忆',
      'tab.overview': '概览',
      'tab.handoff': '接手区',
      'tab.tree': '目录',
      'tab.settings': '项目设置',
      'tab.listLabel': '元记忆视图',
      'panel.title': '元记忆',
      'panel.subtitle': '项目记忆的接手区、分类目录与整理状态。',
      'panel.copyPath': '复制项目路径',
      'hub.title': '元记忆',
      'hub.subtitle': '跨项目查看记忆状态、处理待整理项与界面设置。',
      'hub.projects': '项目',
      'hub.projectCount': '{count} 个项目',
      'hub.statReady': '正常',
      'hub.statAttention': '需整理',
      'hub.statMissing': '未启用',
      'hub.statBudget': '注入预算',
      'hub.issuePrefix': '待整理：',
      'hub.projectEntries': '{count} 条',
      'hub.projectChars': '{count} 字符',
      'hub.projectScene': '场景：{scene}',
      'hub.disabledBadge': '元记忆已关闭',
      'hub.filterDisabled': '已关闭元记忆',
      'hub.attentionTitle': '待整理清单',
      'hub.attentionBadge': '{count} 项',
      'hub.attentionCollapse': '收起待整理清单',
      'hub.attentionExpand': '展开待整理清单',
      'hub.attentionRestLabel': '收起后',
      'hub.attentionRestForever': '始终折叠',
      'hub.attentionRestDays': '{days} 天内不显示',
      'hub.attentionRestDayChip': '{days} 天',
      'hub.attentionHint': '发给谁：对应项目的对话智能体。点「复制维护指令」后，粘贴到该项目的对话窗口发送。',
      'hub.attentionUnlabeled': '有待整理项',
      'hub.filterLabel': '筛选项目',
      'hub.filterPlaceholder': '按项目名或路径筛选',
      'hub.filterAll': '全部状态',
      'hub.filterAttention': '待整理',
      'hub.filterReady': '可正常使用',
      'hub.filterMissing': '未启用 / 空记忆',
      'hub.filterOther': '其他（不可读）',
      'hub.sortLabel': '排序',
      'hub.sortDefault': '默认顺序',
      'hub.sortRecent': '最近更新',
      'hub.sortAttention': '待整理优先',
      'hub.sortName': '名称排序',
      'hub.showingCount': '显示 {shown} / {total} 个项目',
      'hub.statFilter': '点击筛选，再次点击取消',
      'hub.statFilterAll': '清空搜索并显示全部项目',
      'hub.noMatch': '没有匹配的项目',
      'hub.noMatchHint': '换个关键词或筛选条件，或清除后查看全部项目。',
      'hub.clearFilters': '清除筛选',
      'hub.back': '返回总控',
      'hub.empty': '还没有已知项目。',
      'hub.emptyHint': 'DSH 侧栏里的工作区会自动列在这里，重启后仍然保留；还没有工作区时，在 DSH 中添加或打开一个项目即可。',
      'action.refresh': '刷新',
      'action.retry': '重试',
      'action.copy': '复制',
      'action.save': '保存',
      'action.copied': '已复制',
      'action.open': '打开',
      'action.settings': '全局设置',
      'action.backToTop': '回到顶部',
      'status.project': '项目',
      'status.entries': '条目',
      'status.chars': '字符',
      'status.lines': '正文行数',
      'status.updatedAt': '最近更新',
      'status.injectOn': '注入已开',
      'status.injectOff': '注入已关',
      'status.toolsOn': '工具已开',
      'status.toolsOff': '工具已关',
      'status.budget': '注入预算 ≤ {count} 字符',
      'state.missing': '未启用',
      'state.empty': '空记忆',
      'state.ready': '可正常使用',
      'state.attention': '待整理',
      'state.attentionCount': '待整理 · {count} 项',
      'state.error': '不可读',
      'state.disabled': '已关闭',
      'health.attention': '有 {count} 项待整理',
      'health.attentionHint': '只是维护提示，不影响读取；点击复制维护提示词，粘贴到对话里让智能体处理。',
      'health.recipient': '发给谁：当前项目对话里的智能体',
      'health.copyHint': '复制维护提示词，粘贴到当前项目对话发送；智能体会判断并维护。',
      'health.copyPrompt': '复制维护提示词',
      'health.riskTitle': '风险提示',
      'health.risk.injectOff': '全局注入已关闭：记忆不会进入新会话。',
      'health.risk.toolsOff': '记忆工具已关闭：智能体无法检索或写入记忆。',
      'health.risk.projectOff': '当前项目已关闭元记忆。',
      'conflict.title': '冲突处理',
      'conflict.count': '{count} 组冲突',
      'conflict.sameEntry': '同一条目内',
      'conflict.crossEntry': '跨条目',
      'conflict.keepA': '保留 A',
      'conflict.keepB': '保留 B',
      'conflict.edit': '编辑 / 合并',
      'conflict.cancel': '取消',
      'conflict.save': '保存处理结果',
      'conflict.busy': '处理中…',
      'conflict.done': '冲突已处理，可在历史里回滚',
      'conflict.keepBothHint': '若两条都有效，可改成两条并标明各自适用条件；保存后会删掉冲突的另一行。',
      'tidy.projectLabel': '「{project}」',
      'tidy.genericPrompt': '请对当前项目{project}的元记忆执行一次完整维护。\n\n目标：让记忆更短、更准、更易接手；只维护记忆，不改项目代码。\n\n流程：\n1. 盘点：先用 meta_memory_list 查看全部条目，再按需 meta_memory_read 读取内容。\n2. 诊断：按实际情况选择动作，不必全做——蒸馏（流水账/长过程→稳定结论）、整理（碎片/层层追加→重排结构）、分类（归属混乱→按主题归位）、合并（事实确实重复→合并进一条，相似但不同→保留并区分适用条件）、清理（过时/无效/重复→删除）、提炼（接手区失焦→压缩为关键约定与下一步）。记忆健康就说明无需维护，不做无意义改写。\n3. 执行：用 meta_memory_update 修改，事实确实重复的合并进一条、相似但不同的保留并区分适用条件，不要只追加；偏好变化时以用户最新明确说法为准；保留约束、关键决策、接口/命令和下一步；不确定或冲突无法判断的列出来问我，不要编造；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）。\n4. 复查与汇报：用 meta_memory_list / meta_memory_read 复查，完成后简短汇报用了哪些动作、改了什么、还有什么需要我确认。',
      'tidy.promptIssues': '请对当前项目{project}的元记忆执行一次完整维护。\n\n目标：让记忆更短、更准、更易接手；只维护记忆，不改项目代码。\n\n已知待维护项（{count} 项）：{issues}。\n\n流程：\n1. 盘点：先用 meta_memory_list 查看全部条目，再按需 meta_memory_read 读取内容，并核对这些已知项。\n2. 诊断：按实际情况选择动作，不必全做——蒸馏（流水账/长过程→稳定结论）、整理（碎片/层层追加→重排结构）、分类（归属混乱→按主题归位）、合并（事实确实重复→合并进一条，相似但不同→保留并区分适用条件）、清理（过时/无效/重复→删除）、提炼（接手区失焦→压缩为关键约定与下一步）。若检查后无需维护，说明原因，不做无意义改写。\n3. 执行：用 meta_memory_update 修改，事实确实重复的合并进一条、相似但不同的保留并区分适用条件，不要只追加；偏好变化时以用户最新明确说法为准；保留约束、关键决策、接口/命令和下一步；不确定或冲突无法判断的列出来问我，不要编造；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）。\n4. 复查与汇报：用 meta_memory_list / meta_memory_read 复查，完成后简短汇报用了哪些动作、改了什么、还有什么需要我确认。',
      'tidy.promptDistill': '请对当前项目{project}的元记忆做蒸馏提炼：先用 meta_memory_list 查看全部条目，再按需 meta_memory_read 读取内容；把流水账、过程记录、冗长背景和碎片条目浓缩成可复用的稳定结论、约束与下一步，删掉没有长期价值的细节；事实确实重复的合并进一条、相似但不同的保留并区分适用条件，不要只追加；偏好变化时以用户最新明确说法为准；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）；完成后用 meta_memory_list 复查，并简短汇报改了什么。不要改项目代码。',
      'tidy.promptSlim': '请对当前项目{project}的元记忆做精简瘦身：先用 meta_memory_list 查看全部条目，再按需 meta_memory_read 读取内容；只合并事实确实重复的碎片和条目，相似但不同的保留并区分适用条件；优先删掉长期未用或已被新说法替代的过时细节、冗长背景、汇报式内容和流水账；把每条压缩成可执行的要点，保留约束、接口/命令、关键决策和下一步；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）；完成后用 meta_memory_list 复查，并简短汇报改了什么。不要改项目代码。',
      'tidy.promptConflict': '请检查当前项目{project}的元记忆是否存在冲突或过时内容：先用 meta_memory_list 查看全部条目，再按需 meta_memory_read 读取内容；找出前后矛盾、重复规则、已过期版本或与当前代码/约定不一致的描述，按最新有效结论更新，相似但不同的保留并区分适用条件；偏好变化时以用户最新明确说法为准，无法判断的列出来问我，不要自行编造；保留约束和下一步；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）；完成后用 meta_memory_list 复查，并简短汇报改了什么。不要改项目代码。',
      'tidy.promptHandoff': '请重写当前项目{project}的元记忆接手区：先用 meta_memory_list 和 meta_memory_read 查看现有记忆，优先保留新智能体接手需要知道的目标、关键约定、入口/常用命令和下一步；删掉进展流水账、汇报式内容和重复背景，控制在便于新会话快速阅读的长度；保留原有有效主题，不写新功能代码；通常优先保留事实/决策/偏好/约束/任务等长期有用的记忆，可按实际补充其他长期信息；删掉汇报、流水账和一次性内容；尽量补上类型与适用条件，不必硬套分类；保持现有记忆语言，并参考项目当前记忆写法（只影响详略和压缩，不限制你的判断）；完成后用 meta_memory_list 复查，并简短汇报改了什么。',
      'tidy.copied': '已复制维护提示词',
      'health.code.duplicate_titles': '有重复标题',
      'health.code.duplicate_content': '有重复内容',
      'health.code.conflicting_values': '数值可能冲突',
      'health.code.no_handoff': '缺少接手区',
      'health.code.handoff_too_long': '接手区偏长',
      'health.code.report_like': '混入汇报式内容',
      'health.code.long_sections': '有条目偏大',
      'health.code.long_memory': '整体偏长',
      'health.code.sensitive': '疑似敏感信息',
      'overview.categories': '内容分类',
      'overview.categoriesHint': '分类快捷入口；完整搜索与筛选请到「目录」查看。',
      'overview.viewAll': '查看全部条目',
      'overview.viewHandoff': '查看接手区',
      'overview.noSections': '还没有可分类的条目。',
      'overview.flow': '记忆流',
      'overview.flowHint': '按分类连成一条流，点节点进入对应目录。',
      'overview.flowAria': '记忆流：分类之间的流动连接',
      'handoff.injectNote': '这里是记忆文件中的原始接手区全文；新会话实际注入的是按预算截取后的片段，可在概览的「本地注入预览」中核对（预算 ≤ {count} 字符）。',
      'cat.all': '全部',
      'cat.progress': '进展与接手',
      'cat.design': '方案与决策',
      'cat.rules': '约定与规则',
      'cat.workflow': '流程与操作',
      'cat.troubleshoot': '排错与经验',
      'cat.reference': '资料与记录',
      'cat.other': '其他',
      'dir.filterPlaceholder': '筛选条目名称或摘要',
      'dir.clear': '清除筛选',
      'dir.noMatch': '没有匹配的条目',
      'dir.noMatchHint': '换个关键词或分类试试。',
      'dir.groupCount': '{count} 条',
      'dir.showingCount': '显示 {shown} / {total} 条',
      'dir.expandAll': '全部展开',
      'dir.collapseAll': '全部收起',
      'outline.count': '共 {count} 条',
      'outline.hint': '从目录选择一条查看全文。',
      'detail.lines': '{count} 行',
      'detail.chars': '{count} 字符',
      'detail.close': '收起',
      'detail.copy': '复制',
      'detail.file': '文件',
      'refresh.refreshing': '刷新中…',
      'refresh.noteChanged': '已刷新 · 有更新',
      'refresh.noteSame': '已刷新 · 暂无变化',
      'refresh.at': '{time}',
      'toast.copied': '已复制到剪贴板',
      'toast.copyFailed': '复制失败，请手动选择文本复制',
      'toast.promptFilled': '已填入当前输入框，按 Enter 发送',
      'toast.promptAppended': '已追加到当前输入框，按 Enter 发送',
      'toast.promptAlready': '提示词已在当前输入框中',
      'toast.promptCopied': '已复制维护提示词，去当前对话粘贴发送给智能体',
      'toast.writePromptCopied': '已复制写入指令，去当前对话粘贴发送给智能体',
      'toast.detailCopied': '已复制条目正文',
      'toast.pathCopied': '已复制项目路径',
      'toast.refreshedChanged': '已刷新：发现内容更新',
      'toast.refreshedSame': '已刷新：暂无变化',
      'toast.preferencesSaved': '界面偏好已保存',
      'toast.preferencesReset': '已恢复默认设置',
      'toast.settingsSaved': '插件设置已保存并立即生效',
      'toast.memoryInitialized': '已初始化项目记忆',
      'settings.title': '全局设置',
      'announce.badge': '更新公告',
      'announce.popupTitle': '元记忆已更新到 v{version}',
      'announce.popupHint': '更新后首次打开时弹出一次，可上下滑动查看全部历史公告；之后可在「全局设置 → 公告栏」再次查看。',
      'announce.popupEmpty': '已更新到 v{version}，暂无更多更新说明。',
      'announce.close': '知道了',
      'announce.timeline': '公告版本时间轴',
      'announce.jumpTo': '跳转到 v{version}',
      'announce.latestTag': '最新',
      'settings.subtitle': '界面偏好仅按当前项目保存（不读写全局默认）；元记忆界面语言独立设置，不改变 DSH 全局语言；插件开关与注入预算保存到 DSH 配置。',
      'settings.sectionNav': '设置分区导航',
      'settings.language': '元记忆界面语言',
      'settings.languageHint': '只改变元记忆菜单和面板的语言，不会改动 DSH 其它界面；默认跟随 DSH。',
      'settings.languageLabel': '选择元记忆语言',
      'settings.languageAuto': '跟随 DSH',
      'settings.languageZh': '中文',
      'settings.languageEn': 'English',
      'settings.updates': '公告栏',
      'settings.versionUpdate': '版本更新',
      'settings.updatesHint': '版本动态与使用公告；可按下方周期自动检测 npm，也可随时手动检测。发现新版本时优先通过 DSH 插件市场在当前宿主内安装，按结果提示刷新或重启生效；没有插件市场时才回退自更新（源码链接安装不覆盖源码）。',
      'settings.currentVersion': '当前版本',
      'settings.checkUpdate': '检测更新',
      'settings.checkingUpdate': '检测中…',
      'settings.updateIdle': '点击右侧按钮检查 npm 上的最新版本。',
      'settings.updateLatest': '已是最新版本（v{version}）。',
      'settings.updateAvailable': '发现新版本 v{version}（当前 v{current}），可点击「安装更新」。',
      'settings.updateView': '查看 GitHub 发布页',
      'settings.updateInstall': '安装更新',
      'settings.updateInstalling': '正在安装 v{version}…',
      'settings.updateInstallingShort': '安装中…',
      'settings.updateInstalled': '已安装 v{version}，请完全退出并重新打开 DSH 生效。',
      'settings.updateInstalledRefresh': '已更新 v{version}，刷新页面后生效。',
      'settings.updateInstalledLive': '已更新 v{version}，已热生效。',
      'settings.updateInstallForce': '强制更新',
      'settings.updateRefreshNow': '立即刷新',
      'settings.updateProgressLabel': '更新进度',
      'settings.updateCopyCommand': '复制命令',
      'settings.updateInstallFailed': '安装失败：{message}',
      'settings.updateErrBusy': '已有安装任务进行中，请等待当前安装结束。',
      'settings.updateErrAgentsRunning': '有智能体正在运行，插件市场暂不替换文件；请等当前任务结束后再更新。',
      'settings.updateErrReleaseTooFresh': '新版本刚发布，插件市场还在等待发布冷却期结束；可点击「强制更新」继续。',
      'settings.updateErrCancelled': '更新已取消。',
      'settings.updateErrLinked': '当前是源码或本地链接安装，不能用一键更新覆盖；请更新源码，或改用 DSH 插件管理器安装。',
      'settings.updateErrPathMismatch': '当前运行目录和 profile 安装目录不一致，已停止覆盖；请完全重启 DSH 后重试，或用插件管理器更新。',
      'settings.updateErrInstallNotFound': '没有找到完整的插件安装目录，建议通过 DSH 插件管理器重新安装。',
      'settings.updateErrProfileNotFound': '找不到 DSH profile 或其 package.json，无法自动替换安装目录。',
      'settings.updateErrProfileInvalid': 'DSH profile 配置或依赖声明异常，已停止安装；请检查 package.json 后用插件管理器更新。',
      'settings.updateErrFetch': '下载更新失败，请检查网络后重试。',
      'settings.updateErrTimeout': '下载或校验更新超时，请稍后重试。',
      'settings.updateErrBadResponse': 'npm 返回的更新信息无效，请稍后重试或从 GitHub Release 下载。',
      'settings.updateErrIntegrity': '更新包完整性校验失败，已停止安装；请稍后重试。',
      'settings.updateErrPackageInvalid': '更新包结构或必要文件异常，已停止安装。',
      'settings.updatePnpmWarn': '文件已替换，但 pnpm-lock.yaml 仍记录旧版本；若 DSH 后续按锁文件执行 pnpm install，可能回退。请优先用 DSH 插件管理器更新，或让 pnpm 重新解析依赖。',
      'settings.updateErrPnpmRestart': '检测到 Windows 桌面 profile 由 pnpm 管理。DSH 运行时直接替换文件可能因占用失败，也会让 pnpm-lock.yaml 与 package.json 不一致。请完全退出 DSH（含托盘和后台进程），复制下面的命令到 PowerShell 执行，完成后重新打开 DSH。',
      'settings.updatePnpmCommandLabel': '退出 DSH 后执行的 pnpm 更新命令',
      'settings.updateCheckFailed': '检测失败：无法连接 npm，请检查网络后重试。',
      'settings.updateTimeout': '检测超时，请稍后重试。',
      'settings.updateRouteMissing': '当前 DSH 还没有加载更新接口，请重启 DSH 后再试。',
      'settings.autoCheckLabel': '自动检查更新',
      'settings.autoCheckHint': '默认每次启动 DSH 时检测一次，也可按设定周期自动检测并提醒；自动检查不会安装，发现新版本后可手动更新。',
      'settings.autoCheckStartup': '每次启动 DSH 时（检查一次）',
      'settings.autoCheckEvery1': '每 1 天',
      'settings.autoCheckEvery3': '每 3 天',
      'settings.autoCheckEvery7': '每 7 天',
      'settings.autoCheckEvery14': '每 14 天',
      'settings.autoCheckEvery30': '每 30 天',
      'settings.autoCheckOff': '关闭自动检查',
      'settings.autoCheckNever': '尚未检查过',
      'settings.autoCheckLast': '上次检查：{time}',
      'settings.announcementsEmpty': '暂无公告。',
      'settings.announcementsLoading': '正在读取公告…',
      'settings.announcementsFailed': '公告读取失败，请重启 DSH 后重试。',
      'settings.announcements': '公告',
      'settings.announcementsShow': '展开公告',
      'settings.announcementsHide': '收起公告',
      'settings.support': '赞赏支持',
      'settings.supportTitle': '如果元记忆帮到了你',
      'settings.supportDesc': '欢迎通过微信或支付宝扫码赞赏，支持后续维护与更新，感谢每一份心意。',
      'settings.supportWechat': '微信',
      'settings.supportAlipay': '支付宝',
      'settings.supportWechatAlt': '微信赞赏二维码',
      'settings.supportAlipayAlt': '支付宝赞赏二维码',
      'settings.starTitle': '喜欢这个插件？来 GitHub 点个 Star',
      'settings.starDesc': '开源项目持续维护不易，一颗 Star 就是最实在的支持。',
      'settings.starAction': '去点 Star',
      'settings.appearance': '界面与交互',
      'settings.defaultTab': '默认打开页',
      'settings.defaultTabHint': '打开项目记忆时先显示哪一页。',
      'settings.density': '界面密度',
      'settings.densityComfortable': '舒适',
      'settings.densityCompact': '紧凑',
      'settings.motion': '动效',
      'settings.motionFull': '标准',
      'settings.motionReduced': '减弱',
      'settings.motionHint': '选「减弱」会暂停全部过渡与动画；选「标准」后按下面的细项生效。',
      'settings.motionDisabledHint': '总动效为「减弱」时此项暂停。',
      'settings.motionCards': '页面与卡片入场',
      'settings.motionTabs': '标签切换滑动',
      'settings.motionButtons': '悬停与按下反馈',
      'settings.motionLoading': '刷新旋转与骨架加载',
      'settings.motionToast': '提示条弹出与回弹',
      'settings.accent': '强调色',
      'settings.accentTheme': '主题蓝',
      'settings.accentViolet': '靛紫',
      'settings.accentAmber': '暖橙',
      'settings.autoRefresh': '回到页面时自动刷新',
      'settings.autoRefreshHint': '切回 DSH 时静默检查记忆变化，不轮询。',
      'settings.plugin': '插件设置',
      'settings.pluginHint': '以下开关和预算写入 DSH 插件配置并立即生效；插件总开关仍在 DSH 插件设置里修改。',
      'settings.saving': '保存中…',
      'settings.enabled': '插件总开关',
      'settings.enabledHint': '插件总开关只能在 DSH 插件设置中修改；其余项修改后无需重载。',
      'settings.inject': '记忆注入',
      'settings.injectHint': '向新会话注入接手区和元记忆用法提示；关闭后不占上下文。',
      'settings.tools': '智能体工具',
      'settings.toolsHint': '允许智能体检索、读写项目记忆；关闭后工具调用会返回停用提示。',
      'settings.budget': '注入预算',
      'settings.budgetHint': '200–4000 字符；越大注入越完整，建议 400–800。回车或失焦保存。',
      'settings.charsUnit': '字符',
      'settings.on': '已开启',
      'settings.off': '已关闭',
      'settings.habits': '全局用户习惯',
      'settings.habitsHint': '跨项目生效的用户习惯，默认关闭；只通过注入指令与工具工作，不运行后台任务。',
      'settings.autoHabits': '自动累积全局用户习惯',
      'settings.autoHabitsHint': '开启后注入跨项目用户习惯，并允许用 meta_memory_habit（scope:"global"）记录用户明确表达的稳定偏好或纠正。',
      'settings.projectHabits': '习惯与记忆维护',
      'settings.projectHabitsHint': '仅当前项目生效，默认关闭；项目习惯保存在 .projectmemory/habits/USER_HABITS.md，与项目记忆、全局习惯分开。',
      'settings.projectAutoHabits': '自动累积本项目用户习惯',
      'settings.projectAutoHabitsHint': '开启后注入本项目用户习惯，并允许用 meta_memory_habit（scope:"project"）记录用户明确表达的稳定协作偏好或纠正。',
      'settings.projectAutoEvolve': '会话中自动更新项目记忆',
      'settings.projectAutoEvolveHint': '开启后在会话中写入时先查重并就地更新，必要时提示维护；不是后台任务。',
      'settings.projectMemoryLimit': '项目记忆维护上限',
      'settings.projectMemoryLimitHint': '当前项目记忆总字符超过此值时记为记忆债务；满足维护触发条件后会提示整理；0 表示不限制（默认关闭）。',
      'settings.projectHabitsPathHint': '项目用户习惯保存在 .projectmemory/habits/USER_HABITS.md，跟随项目、与全局用户习惯分开。',
      'settings.autoEvolve': '会话中自动更新记忆',
      'settings.autoEvolveHint': '开启后在会话中写入时先查重并就地更新，必要时提示维护；不是后台任务。',
      'settings.memoryLimit': '记忆维护上限',
      'settings.memoryLimitHint': '记忆总字符超过此值时记为记忆债务；满足维护触发条件后会提示压缩整理；0 或不限表示不限制（默认关闭）。',
      'settings.unlimited': '不限',
      'settings.subagent': '子智能体记忆',
      'settings.subagentHint': '子智能体会话如何使用项目元记忆；默认只读，避免多个子智能体并发写乱记忆。',
      'settings.subagentReadonly': '只读',
      'settings.subagentOff': '关闭',
      'settings.subagentInherit': '继承',
      'settings.subagentDescReadonly': '注入只读提示，可查可读，禁止写入与修改设置。',
      'settings.subagentDescOff': '不注入，子智能体也不能调用元记忆工具。',
      'settings.subagentDescInherit': '和主会话一致，可读写；仅在了解并发风险时使用。',
      'settings.tidyPrompt': '记忆维护',
      'settings.tidyPromptHint': '一个入口完成记忆维护：智能体先判断问题，再选择蒸馏、整理、分类、合并、清理或提炼，执行后复查并汇报。只生成指令，不自动执行。',
      'settings.tidyFlowJudge': '判断',
      'settings.tidyFlowMaintain': '维护',
      'settings.tidyFlowVerify': '复查',
      'settings.tidyFlowReport': '汇报',
      'settings.tidySmartTitle': '智能维护',
      'settings.tidyRecommend': '推荐',
      'settings.tidySmartHint': '自动判断该蒸馏、整理、分类、合并还是清理；只改必要内容，完成后汇报。',
      'settings.tidySmartCopy': '复制维护提示词',
      'settings.tidyManualTitle': '手动指定动作',
      'settings.tidyManualHint': '已经明确要做什么时，再展开选择。',
      'settings.tidyPresetCount': '{count} 个专项',
      'settings.tidyPresetStandard': '全面整理',
      'settings.tidyPresetStandardHint': '合并重复、清理流水账和过时内容，保留有效结论、约束与下一步。',
      'settings.tidyPresetDistill': '蒸馏提炼',
      'settings.tidyPresetDistillHint': '把流水账、过程记录和碎片浓缩成可复用的稳定结论。',
      'settings.tidyPresetSlim': '精简瘦身',
      'settings.tidyPresetSlimHint': '压缩冗长背景和碎片条目，把每条改写成可执行的要点。',
      'settings.tidyPresetConflict': '冲突校对',
      'settings.tidyPresetConflictHint': '找出前后矛盾、过时版本和重复规则，按最新结论合并，不确定的列出来问。',
      'settings.tidyPresetHandoff': '重写接手区',
      'settings.tidyPresetHandoffHint': '把接手区收敛为目标、关键约定、入口/命令和下一步，便于新会话快速接手。',
      'settings.tidyCopy': '复制维护提示词',
      'settings.globalAppearance': '外观与动效',
      'settings.globalAppearanceHint': '全局控制右上角「元记忆」按钮的外观，对所有项目生效；项目内的密度、强调色与动效在具体项目的「项目设置」页里调整。',
      'settings.statusDisplay': '状态按钮显示',
      'settings.statusDisplayHint': '选择按钮平时显示的文字或颜文字；状态圆点始终表示当前记忆状态。',
      'settings.statusDisplayText': '元记忆',
      'settings.statusDisplayKaomoji': '动态颜文字',
      'settings.statusDisplayStatus': '状态联动',
      'settings.statusDisplayDescText': '固定显示「元记忆」，安静、清晰，和原生工具栏最接近。',
      'settings.statusDisplayDescKaomoji': '括号固定不动，只让眼睛和嘴在括号里轻弹变化（如（-v-）（=v=）），像小机器人换表情一样，适合喜欢轻量个性的人。',
      'settings.statusDisplayDescStatus': '平时显示「元记忆」，写入中、写入成功或失败时短暂切换对应颜文字，再自动恢复。',
      'settings.statusPreview': '按钮预览',
      'settings.statusDotLegend': '状态圆点',
      'settings.statusLegendReady': '已启用',
      'settings.statusLegendWriting': '写入中',
      'settings.statusLegendSuccess': '成功',
      'settings.statusLegendFailed': '失败',
      'settings.statusLegendMissing': '未启用',
      'settings.statusLegendEmpty': '空记忆',
      'settings.statusLegendDisabled': '已关闭',
      'settings.prefsScope': '界面偏好按当前项目保存：',
      'settings.prefsNoProject': '界面密度、强调色、默认页等偏好按项目保存，请进入具体项目后在「项目设置」页修改；右上角状态按钮显示方式为全局设置。',
      'settings.projectSettings': '项目记忆',
      'settings.projectSettingsHint': '在项目的「项目设置」页中修改；保存在项目内 .projectmemory/settings.json，跟随项目，影响该项目的元记忆提示、记忆语言、记忆写法和空项目模板。',
      'settings.projectSettingsNoProject': '项目记忆按项目保存；请进入具体项目后，在「项目设置」页修改。',
      'settings.memoryPersonalization': '记忆个性化',
      'settings.memoryPersonalizationHint': '只影响这个项目的记录重点、写法和写入时机，不限制思考或回答，也不会改变界面语言；保存在 .projectmemory/settings.json。',
      'settings.memoryLanguage': '记忆语言',
      'settings.memoryLanguageHint': '只影响之后写入的标题和正文，不自动翻译已有记忆；English 新项目使用 Handoff 标题。',
      'settings.memoryLanguageAuto': '跟随对话',
      'settings.memoryLanguageZh': '中文',
      'settings.memoryLanguageEn': 'English',
      'tidy.styleNote': '本次写入参考写法：{style}；只影响记忆正文的详略和压缩方式，不限制思考、回答或工具使用；与当前任务或安全要求冲突时以当前判断为准。',
      'settings.memoryStyle': '记忆写法',
      'settings.memoryStyleHint': '决定记忆正文写多细、怎么压缩；只影响之后写入的记忆，不自动改写已有记忆，改写请用记忆维护；命令、路径和数字原样保留。',
      'settings.memoryStyleMinimal': '极简',
      'settings.memoryStyleMinimalDesc': '只留结论、约束和下一步，可用短句或关键词。',
      'settings.memoryStyleBrief': '简',
      'settings.memoryStyleBriefDesc': '短句写清结论和关键原因，省略展开背景。',
      'settings.memoryStyleCaveman': '穴居人',
      'settings.memoryStyleCavemanDesc': '省客套、虚词和完整句法，保留事实、原因、命令、路径、数字与否定词；不角色扮演，影响理解时改用清晰表达。',
      'settings.memoryStyleStandard': '标准',
      'settings.memoryStyleStandardDesc': '清晰条目，结论配必要原因；通用默认。',
      'settings.memoryStyleDetailed': '详细',
      'settings.memoryStyleDetailedDesc': '需要时保留背景、权衡和来龙去脉；简单事实仍可简短，不写流水账。',
      'settings.memoryStyleExampleLabel': '写法示例（中性示例，仅展示详略）',
      'settings.memoryStyleExampleMinimal': '周会周四下午；三楼会议室；会前确认名单。',
      'settings.memoryStyleExampleBrief': '周会周四下午，在三楼会议室；会前确认参会名单。',
      'settings.memoryStyleExampleCaveman': '周会=周四下午。地点=三楼会议室。会前=确认名单。',
      'settings.memoryStyleExampleStandard': '周会固定在周四下午；地点在三楼会议室；下次会前确认参会名单。',
      'settings.memoryStyleExampleDetailed': '周会原定周三，因与评审冲突讨论后改到周四下午；地点仍在三楼会议室。下次会前确认参会名单。',
      'settings.extraGuidance': '补充记录说明',
      'settings.extraGuidanceHint': '任意场景都会追加，最多 240 字；用来补充偏好或说明，不是硬性限制，例如“标题带模块名，接口变更优先”。',
      'settings.extraGuidancePlaceholder': '例如：标题带模块名；接口变更优先（≤240 字）',
      'settings.captureMode': '写入时机',
      'settings.captureModeHint': '标准：按场景记录长期有用的结论与下一步；仅明确要求：默认不主动写入，用户明确要求或出现重要稳定结论时再记。',
      'settings.captureStandard': '标准',
      'settings.captureExplicit': '仅明确要求',
      'settings.projectEnabled': '为此项目启用元记忆',
      'settings.projectEnabledHint': '关闭后，该项目不再注入记忆提示，也不影响其他项目。',
      'settings.projectDisabledHint': '当前已关闭：该项目不会注入记忆提示。',
      'settings.initialize': '初始化项目记忆',
      'settings.initializeHint': '创建 PROJECT_MEMORY.md 的最小接手模板；已有记忆时不会覆盖。',
      'settings.initializing': '初始化中…',
      'settings.scene': '记忆场景',
      'settings.sceneHint': '只调整注入提示通常优先关注什么，不限制思考或回答方式；可与记忆写法自由组合。',
      'settings.sceneStandard': '标准',
      'settings.sceneDev': '开发',
      'settings.sceneChat': '聊天',
      'settings.sceneDesign': '设计',
      'settings.sceneCustom': '自定义',
      'settings.sceneDescStandard': '通常优先记录目标、事实、约定、关键资料、用户稳定偏好、未完成项与下一步；可按项目需要补充其他长期信息。',
      'settings.sceneDescDev': '通常优先记录目标、决策及原因、接口/命令、约定、坑、协作偏好与下一步；可按需要补充其他执行信息。',
      'settings.sceneDescChat': '通常优先记录人物与关系、用户明确说出的稳定偏好（喜欢/不喜欢、称呼与沟通方式）、约定、重要事件与未完成话题；重要事件可保留简短来龙去脉，变化时更新旧说法。',
      'settings.sceneDescDesign': '通常优先记录视觉/产品规则、风格与参考、设计决策及原因、组件/资产规范、限制条件、评审结论与待确认项。',
      'settings.sceneDescCustom': '使用下面的自定义关注点；留空时按标准场景。',
      'settings.sceneCustomLabel': '自定义关注点',
      'settings.sceneCustomPlaceholder': '例如：优先记实验参数、素材路径和待验证结论（≤240 字）',
      'settings.rules': '规则文件（AGENTS.md）',
      'settings.rulesHint': 'DSH 自动读取的全局与项目级规则；可在总控或项目概览中直接查看和编辑。',
      'settings.rulesGlobal': '全局',
      'settings.rulesProject': '项目级',
      'settings.rulesPresent': '已读取',
      'settings.rulesMissing': '未创建',
      'settings.rulesChars': '{chars} 字符 · {lines} 行',
      'settings.rulesShow': '查看内容',
      'settings.rulesHide': '收起内容',
      'settings.habitsStore': '用户习惯库',
      'settings.habitsStoreOn': '已开启 · {chars} 字符',
      'settings.habitsStoreEmpty': '已开启 · 暂无记录',
      'settings.habitsStoreOff': '未开启',
      'settings.habitsPathHint': '全局用户习惯单独保存在 ~/.dsh/meta-memory/USER_HABITS.md，与项目记忆分开。',
      'settings.project': '当前项目',
      'settings.projectFile': '记忆入口',
      'settings.projectDir': '项目目录',
      'settings.reset': '恢复默认设置',
      'settings.back': '返回',
      'settings.backToMemory': '返回记忆',
      'settings.backToProjects': '返回项目',
      'empty.noMemory': '这个项目还没有 PROJECT_MEMORY.md。',
      'empty.noMemoryHint': '在对话里告诉智能体要记住的内容，它会通过 meta_memory_update 写入；面板只读。',
      'empty.copyPrompt': '复制写入指令',
      'empty.copyHint': '复制后粘贴到当前对话，发送给智能体。',
      'empty.seedFromProject': '从项目内容生成初稿',
      'empty.seedHint': '可选：复制提示词，让智能体读取 README、AGENTS.md、package.json 等关键文件后生成初稿；空目录不必使用。',
      'empty.seedPrompt': '请阅读当前项目的 README、AGENTS.md、package.json 等关键文件，用元记忆生成适合智能体接手的初版 PROJECT_MEMORY.md：接手区只留目标、关键约定、入口和下一步，再补 2–4 个高价值主题；不确定的先问我；不写汇报和流水账。已有记忆时不要覆盖。完成后简短告诉我写了什么。',
      'empty.seedCopied': '已复制初稿指令，粘贴到当前对话发送',
      'empty.promptText': '请用元记忆把当前项目通常需要长期保留的约定、关键决策、稳定偏好和下一步记到 PROJECT_MEMORY.md；可按需补充其他长期信息。',
      'empty.promptTextDev': '请用元记忆把当前项目通常需要长期保留的目标、决策及原因、接口/命令、约定、协作偏好、坑和下一步记到 PROJECT_MEMORY.md；可按需补充其他执行信息。',
      'empty.promptTextChat': '请用元记忆把当前项目里的人物关系、用户明确说出的稳定偏好（喜欢/不喜欢、称呼与沟通方式）、约定、重要事件和未完成话题记到 PROJECT_MEMORY.md；重要事件可保留简短来龙去脉，变化时更新旧条目；不要记寒暄或隐私。',
      'empty.promptTextDesign': '请用元记忆把当前项目通常需要长期保留的视觉/产品规则、风格参考、设计决策及原因、组件/资产规范、限制和待确认项记到 PROJECT_MEMORY.md。',
      'empty.promptTextCustom': '请用元记忆把当前项目需要长期保留的信息记到 PROJECT_MEMORY.md，优先关注：{guidance}；可按需补充其他长期信息。',
      'onboard.title': '为这个项目开启元记忆？',
      'onboard.text': '当前项目还没有 PROJECT_MEMORY.md（未启用）。可以初始化一份最小记忆，或复制创建提示词让智能体根据项目内容创建；之后新会话会自动带上接手提示和记录重点。',
      'onboard.goSettings': '去项目设置',
      'onboard.dismiss': '暂不',
      'error.load': '加载失败：{message}',
      'error.auth': '登录状态已失效（{status}）：重新打开 DSH 或刷新页面。',
      'error.route': '接口未加载（404）：确认插件已启用并完全重启 DSH。',
      'error.disabled': '元记忆插件已停用：在 DSH 插件设置里开启后重试。',
      'error.settingsUnavailable': '无法保存设置：当前 DSH 环境没有开放插件设置写入服务。',
      'error.forbidden': '没有权限访问这个项目的元记忆（仅限本人会话）。',
      'error.unreadable': '记忆文件存在，但当前读不出来：检查文件权限、占用情况后重试。',
      'error.network': '网络请求失败：确认 DSH 仍在运行后重试。',
      'error.timeout': '请求超时：稍后重试。',
      'loading': '加载中…',
      'hint.readonly': '面板只读查看记忆；写入与检索由智能体通过工具完成；插件设置可在本页调整。',
      'time.never': '还没有',
      'menu.label': '元记忆菜单',
      'menu.open': '打开元记忆面板',
      'menu.sediment': '沉淀本轮',
      'menu.sedimentBlank': '当前会话还没有内容',
      'menu.remember': '记住这条…',
      'menu.rememberPlaceholder': '输入要记住的信息，回车复制指令',
      'menu.rememberSubmit': '生成指令',
      'menu.copiedSediment': '已复制沉淀指令，粘贴到对话发送',
      'menu.copiedRemember': '已复制记忆指令，粘贴到对话发送',
      'menu.statusEmpty': '空记忆 · 还没有条目',
      'menu.statusMissing': '未启用 · 还没有项目记忆',
      'menu.statusDisabled': '本项目已关闭',
      'menu.statusReady': '已启用 · {count} 条 · 更新于 {time}',
      'menu.statusReadyNoTime': '已启用 · {count} 条',
      'menu.statusWriting': '正在写入「{title}」…',
      'menu.statusSuccess': '已写入「{title}」',
      'menu.statusFailed': '写入失败，打开面板查看',
      'menu.statusTidy': '有 {count} 项待整理',
      'menu.tidy': '复制维护提示词',
      'menu.createHint': '还没有 PROJECT_MEMORY.md，可以打开面板初始化，或复制提示词让智能体根据项目内容创建。',
      'menu.createOpen': '去创建项目记忆',
      'menu.createCopy': '复制创建提示词',
      'menu.createCopied': '已复制创建提示词，粘贴到对话发送',
      'menu.createPrompt': '请为当前项目「{project}」创建元记忆：先看 README、AGENTS.md、package.json 等关键文件（空目录可跳过），再用元记忆初始化 PROJECT_MEMORY.md；接手区只留目标、关键约定、入口和下一步，再补 2–4 个高价值主题；不确定的先问我；不写汇报和流水账；已有记忆不要覆盖。完成后简短告诉我写了什么。',
      'menu.sedimentPrompt': '请把本轮对话中稳定、可复用的结论整理进当前项目的元记忆：先查重，只记录会影响后续执行的决策、约定、坑和下一步，不写汇报和流水账；有更新时用 meta_memory_update 写入，没有实质变化就告诉我无需更新。',
      'menu.rememberPrompt': '请把下面这条信息记入当前项目的元记忆（先用 meta_memory_search / meta_memory_list 查重，已有事实重复的条目就合并更新，相似但不同保留并区分适用条件，没有相关条目再用 meta_memory_update 新建；不写汇报和流水账）：\n{text}',
      'menu.rememberEmpty': '先输入要记住的信息',
      'menu.reasonLabel': '元记忆状态',
      'menu.copied': '已复制',
      'tab.history': '历史',
      'action.cancel': '取消',
      'action.reload': '重新读取',
      'history.title': '记忆历史',
      'history.hint': '每次写入、导入或回滚前会自动保存上一版（最多保留 20 份），可设置自动清理期限；可查看与当前内容的差异并一键回滚。',
      'history.empty': '暂无历史快照',
      'history.emptyHint': '下一次写入、导入或回滚前会自动生成第一份快照。',
      'history.searchPlaceholder': '搜索快照：原因、说明、时间或条目标题',
      'history.searchCount': '显示 {shown} / {total} 份快照',
      'history.noMatch': '没有匹配的历史快照',
      'history.noMatchHint': '换个关键词试试，或清除搜索查看全部快照。',
      'history.clearSearch': '清除搜索',
      'history.onlyChanges': '仅看变化行',
      'history.showAllLines': '显示全部行',
      'history.foldedLines': '已折叠 {count} 行未变化',
      'history.allLinesShown': '正在显示全部 {count} 行未变化内容',
      'history.errorTitle': '历史记录读取失败',
      'history.meta': '{entries} 条 · {chars} 字',
      'history.viewDiff': '查看差异',
      'history.hideDiff': '收起差异',
      'history.retention': '自动清理',
      'history.retention.0': '保留最近 20 份',
      'history.retention.3': '3 天后清理',
      'history.retention.7': '7 天后清理',
      'history.retention.30': '30 天后清理',
      'history.retentionSaved': '历史保留期限已更新。',
      'history.clear': '清空历史',
      'history.clearing': '正在清空…',
      'history.clearConfirm': '确认清空',
      'history.clearWarning': '将删除当前项目的全部 {count} 份历史快照，且无法恢复；当前记忆内容不受影响。',
      'history.cleared': '已清空 {count} 份历史快照。',
      'history.detailTitle': '与当前记忆的差异',
      'history.restore': '回滚到此版本',
      'history.restoring': '正在回滚…',
      'history.confirmRestore': '确认回滚',
      'history.restoreWarning': '将用所选历史版本替换当前记忆；回滚前的当前版本会自动保存，可再次回滚。',
      'history.restored': '已回滚到所选历史版本，回滚前的版本已自动保存。',
      'history.conflict': '记忆刚刚被其他操作修改，请刷新历史记录后再试。',
      'history.sameAsCurrent': '这个快照与当前记忆内容一致。',
      'history.reason.write': '写入前',
      'history.reason.import': '导入前',
      'history.reason.restore': '回滚前',
      'history.status.added': '新增',
      'history.status.removed': '删除',
      'history.status.changed': '修改',
      'history.status.unchanged': '未变',
      'action.delete': '删除',
      'action.edit': '编辑',
      'hub.removeProject': '从列表移除',
      'hub.removeHint': '仅从元记忆总控隐藏，不删除记忆文件或 DSH 工作区；可在全局设置恢复。',
      'hub.removeDone': '已从总控列表移除，可在「恢复隐藏项目」找回。',
      'hub.restoreHidden': '恢复隐藏项目（{count}）',
      'hub.restored': '已恢复隐藏项目。',
      'hub.neuralFlow': '神经流',
      'hub.neuralTitle': '神经流',
      'hub.neuralHint': '把每个项目的记忆分类连成泳道，只读浏览；点击项目或分类即可跳转。',
      'hub.neuralSummary': '{projects} 个项目 · {groups} 个分类 · {entries} 条记忆',
      'hub.neuralNoSections': '还没有可展示的记忆分类',
      'hub.neuralOpenProject': '打开项目概览',
      'settings.neuralFlow': '神经流页面',
      'settings.neuralFlowHint': '在元记忆总控顶部显示「神经流」展示页，用于浏览项目→分类的连接并跳转；默认开启，仅全局配置。',
      'settings.rulesEdit': '编辑规则',
      'settings.rulesSave': '保存规则',
      'settings.rulesSaved': '规则文件已保存。',
      'settings.rulesEmpty': '这个规则文件还没有内容，点「编辑规则」开始写入。',
      'settings.rulesLimit': '最多 {limit} 字符',
      'settings.rulesMeta': '{chars} 字符 · {lines} 行',
      'settings.decayGroup': '记忆新鲜度与衰退',
      'settings.decayEnabled': '开启记忆新鲜度与衰退',
      'settings.decayHint': '开启后按更新时间把记忆分为新鲜 / 变淡 / 沉睡，并在较久未整理时提醒；只作提示，不自动删除或改动检索。',
      'settings.tidyReminderDays': '维护提醒间隔',
      'settings.tidyReminderDaysHint': '开启新鲜度与衰退后，内容超过间隔天数未更新时在概览提醒你复制维护提示词。',
      'settings.tidyReminder.0': '不提醒',
      'settings.tidyReminder.7': '每 7 天',
      'settings.tidyReminder.10': '每 10 天',
      'settings.tidyReminder.14': '每 14 天',
      'settings.tidyReminder.30': '每 30 天',
      'settings.dangerZone': '危险操作',
      'settings.deleteMemory': '删除项目记忆',
      'settings.deleteMemoryHint': '删除当前项目的 PROJECT_MEMORY.md 与 .projectmemory/ 目录，不可恢复；不影响 DSH 工作区本身。',
      'settings.deleteMemoryConfirm': '确认删除记忆',
      'settings.deleteMemoryWarning': '将永久删除该项目的记忆入口与全部记忆文件，无法恢复。',
      'settings.deleteMemoryDone': '项目记忆已删除。',
      'overview.decayTitle': '记忆新鲜度',
      'overview.decayFresh': '{count} 新鲜',
      'overview.decayFading': '{count} 变淡',
      'overview.decayDormant': '{count} 沉睡',
      'overview.decayOverdue': '内容已 {days} 天未整理',
      'overview.decayHealthy': '最近有更新，暂无需要整理的旧内容',
      'overview.decayHint': '按条目最近更新时间估算：14 天内新鲜，14–44 天变淡，45 天以上沉睡；点击分段查看具体条目。只作整理提醒，不会改动记忆或影响本地注入。',
      'overview.decayChipTitle': '点击查看这一档的具体条目',
      'overview.decayDetail': '具体条目（点击可在目录中查看）',
      'overview.decayNone': '这一档暂无条目',
      'overview.decayCopy': '复制维护提示词',
      'overview.itemAge': '{days} 天未更新',
      'overview.itemToday': '今天更新',
      'overview.hitTitle': '命中标题',
      'overview.hitPreview': '命中摘要',
      'overview.hitBoth': '命中标题与摘要',
      'overview.injectPreview': '本地注入预览',
      'overview.injectPreviewHint': '只读预览新会话实际注入给智能体的文本片段（按预算截取，不记录、不发送）；记忆文件里的完整接手区原文请到「接手区」标签页查看。',
      'overview.injectToggle': '展开预览',
      'overview.injectHide': '收起预览',
      'overview.injectChars': '{chars} / {budget} 字符',
      'overview.injectPercent': '预算占用 {percent}%',
      'overview.injectBudget': '注入预算占用',
      'overview.injectCopy': '复制注入预览文本',
      'overview.injectRefresh': '重新生成注入预览',
      'overview.injectEntries': '{count} 条记忆',
      'overview.injectTruncated': '已按预算截断',
      'overview.injectBreakdown': '预算去向',
      'overview.injectRemaining': '剩余 {chars} 字符',
      'overview.injectDropped': '被截断：{parts}',
      'overview.injectPart.header': '标题',
      'overview.injectPart.rules': '规则与用法',
      'overview.injectPart.maintenance': '维护提示',
      'overview.injectPart.hygiene': '写入卫生',
      'overview.injectPart.habits_instruction': '习惯指令',
      'overview.injectPart.habits': '用户习惯',
      'overview.injectPart.handoff': '接手区',
      'overview.injectPart.titles': '条目标题索引',
      'overview.injectPart.truncated': '已截断 {chars} 字符',
      'overview.injectMaintenanceDue': '记忆维护：将提示（债务 {score} 分：{reasons}）',
      'overview.injectMaintenanceCooling': '记忆维护：冷却中（约 {hours} 小时后可再次提示；债务 {score} 分）',
      'overview.injectMaintenanceWaiting': '记忆维护：暂不提示（债务 {score} 分；新增写入 {writes}/{writeTarget} 次或 {chars}/{charTarget} 字符后触发）',
      'overview.injectMaintenanceOk': '记忆维护：无需维护（债务 {score} 分）',
      'overview.injectMaintenanceLimitOnly': '记忆维护：仅超过上限时提示（{memoryChars}/{limit} 字符）',
      'overview.injectOffInject': '全局注入已关闭，因此智能体不会收到这段内容。',
      'overview.injectOffProject': '当前项目已关闭元记忆注入。',
      'overview.injectNoMemory': '还没有记忆文件，因此没有可注入内容。',
      'overview.injectEmpty': '当前没有可注入的记忆内容。',
      'overview.injectLoading': '读取中…',
      'habits.manager': '管理全局用户习惯',
      'habits.managerHint': '可直接查看、编辑或清空跨项目生效的全局用户习惯；保存前会检查敏感信息与字符上限。',
      'habits.projectManager': '管理本项目用户习惯',
      'habits.projectManagerHint': '可直接查看、编辑或清空当前项目的用户习惯；保存前会检查敏感信息与字符上限。',
      'habits.manage': '查看与编辑',
      'habits.collapse': '收起',
      'habits.editorLabel': '用户习惯正文',
      'habits.placeholder': '写入希望在所有项目中长期记住的用户偏好、协作习惯与禁忌事项…',
      'habits.projectPlaceholder': '写入只在本项目中长期记住的偏好、协作习惯与禁忌事项…',
      'habits.counter': '{count} / {limit} 字',
      'habits.unsaved': '有未保存修改',
      'habits.discard': '撤销修改',
      'habits.saveShortcut': 'Ctrl / ⌘ + Enter 保存',
      'habits.saving': '保存中…',
      'habits.saved': '用户习惯已保存。',
      'habits.cleared': '用户习惯已清空。',
      'habits.clear': '清空',
      'habits.confirmClear': '确认清空',
      'habits.conflict': '用户习惯已被其他操作修改，请重新读取后再保存。',
      'habits.emptyBody': '用户习惯正文不能为空；要清空请使用「清空」。',
      'habits.tooLong': '用户习惯超过 {limit} 字上限，请精简后再保存。',
    }

    const DICT_EN = {
      'tab.memory': 'Meta Memory',
      'tab.overview': 'Overview',
      'tab.handoff': 'Handoff',
      'tab.tree': 'Outline',
      'tab.settings': 'Project settings',
      'tab.listLabel': 'Meta Memory views',
      'panel.title': 'Meta Memory',
      'panel.subtitle': 'Handoff, categorized outline and tidy status for this project.',
      'panel.copyPath': 'Copy project path',
      'hub.title': 'Meta Memory',
      'hub.subtitle': 'Project memory status, tidy queue and interface settings.',
      'hub.projects': 'Projects',
      'hub.projectCount': '{count} projects',
      'hub.statReady': 'Ready',
      'hub.statAttention': 'Needs tidy',
      'hub.statMissing': 'Not active',
      'hub.statBudget': 'Inject budget',
      'hub.issuePrefix': 'To tidy: ',
      'hub.projectEntries': '{count} entries',
      'hub.projectChars': '{count} chars',
      'hub.projectScene': 'Scene: {scene}',
      'hub.disabledBadge': 'Meta Memory off',
      'hub.filterDisabled': 'Disabled',
      'hub.attentionTitle': 'Tidy queue',
      'hub.attentionBadge': '{count} items',
      'hub.attentionCollapse': 'Collapse tidy queue',
      'hub.attentionExpand': 'Expand tidy queue',
      'hub.attentionRestLabel': 'When collapsed',
      'hub.attentionRestForever': 'Stay collapsed',
      'hub.attentionRestDays': 'Hide for {days} days',
      'hub.attentionRestDayChip': '{days}d',
      'hub.attentionHint': 'Recipient: the agent in that project\'s conversation. Copy a maintenance prompt, then paste it into that project\'s chat.',
      'hub.attentionUnlabeled': 'Needs tidy',
      'hub.filterLabel': 'Filter projects',
      'hub.filterPlaceholder': 'Filter by project name or path',
      'hub.filterAll': 'All states',
      'hub.filterAttention': 'Needs tidy',
      'hub.filterReady': 'Ready to use',
      'hub.filterMissing': 'Not active / empty',
      'hub.filterOther': 'Other (unreadable)',
      'hub.sortLabel': 'Sort',
      'hub.sortDefault': 'Default order',
      'hub.sortRecent': 'Recently updated',
      'hub.sortAttention': 'Needs tidy first',
      'hub.sortName': 'Name',
      'hub.showingCount': 'Showing {shown} / {total} projects',
      'hub.statFilter': 'Click to filter; click again to clear',
      'hub.statFilterAll': 'Clear search and show all projects',
      'hub.noMatch': 'No matching projects',
      'hub.noMatchHint': 'Try another keyword or filter, or clear filters to see all projects.',
      'hub.clearFilters': 'Clear filters',
      'hub.back': 'Back to hub',
      'hub.empty': 'No known projects yet.',
      'hub.emptyHint': 'Workspaces in the DSH sidebar are listed here automatically and stay after restart; add or open a project in DSH to get started.',
      'action.refresh': 'Refresh',
      'action.retry': 'Retry',
      'action.copy': 'Copy',
      'action.save': 'Save',
      'action.copied': 'Copied',
      'action.open': 'Open',
      'action.settings': 'Global settings',
      'action.backToTop': 'Back to top',
      'status.project': 'Project',
      'status.entries': 'Entries',
      'status.chars': 'Chars',
      'status.lines': 'Body lines',
      'status.updatedAt': 'Updated',
      'status.injectOn': 'Injection on',
      'status.injectOff': 'Injection off',
      'status.toolsOn': 'Tools on',
      'status.toolsOff': 'Tools off',
      'status.budget': 'Inject ≤ {count} chars',
      'state.missing': 'Not active',
      'state.empty': 'Empty',
      'state.ready': 'Ready to use',
      'state.attention': 'Needs tidy',
      'state.attentionCount': 'Needs tidy · {count}',
      'state.error': 'Unreadable',
      'state.disabled': 'Off',
      'health.attention': '{count} item(s) to tidy',
      'health.attentionHint': 'Maintenance hints only and never block reading; copy the maintenance prompt and paste it into the chat for the agent.',
      'health.recipient': 'Recipient: the agent in this project\'s conversation',
      'health.copyHint': 'Copy the maintenance prompt and paste it into this project\'s conversation; the agent will diagnose and maintain memory.',
      'health.copyPrompt': 'Copy maintenance prompt',
      'health.riskTitle': 'Risks',
      'health.risk.injectOff': 'Global injection is off: memory will not enter new sessions.',
      'health.risk.toolsOff': 'Memory tools are off: agents cannot search or write memory.',
      'health.risk.projectOff': 'Meta memory is off for this project.',
      'conflict.title': 'Resolve conflicts',
      'conflict.count': '{count} conflict group(s)',
      'conflict.sameEntry': 'Within one entry',
      'conflict.crossEntry': 'Across entries',
      'conflict.keepA': 'Keep A',
      'conflict.keepB': 'Keep B',
      'conflict.edit': 'Edit / merge',
      'conflict.cancel': 'Cancel',
      'conflict.save': 'Save resolution',
      'conflict.busy': 'Resolving…',
      'conflict.done': 'Conflict resolved; you can roll it back in History',
      'conflict.keepBothHint': 'If both lines are valid, keep both and state when each applies; saving removes the other conflicting line.',
      'tidy.projectLabel': ' "{project}"',
      'tidy.genericPrompt': 'Please run one complete maintenance pass on the Meta Memory of this project{project}.\n\nGoal: keep memory short, accurate and ready for handoff. Maintain memory only; do not modify project code.\n\nFlow:\n1. Inspect: call meta_memory_list for all entries, then meta_memory_read for relevant content.\n2. Diagnose: choose only the actions the memory actually needs — distill (logs/long process → stable conclusions), organize (fragments/appended layers → reorder structure), classify (mixed topics → put entries under the right topics), merge (only truly duplicated facts → one entry; similar but distinct facts → keep and distinguish applicability), clean (stale/invalid/duplicates → delete), refine (unfocused handoff → key conventions and next steps). If memory is healthy, say so and avoid needless rewrites.\n3. Edit: use meta_memory_update; merge items only when facts are truly duplicated and keep similar but distinct items with their applicability; never only append; when a preference changes keep the user\'s latest explicit wording; preserve constraints, key decisions, interfaces/commands and next steps; ask me about unclear conflicts instead of guessing; usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment.\n4. Verify & report: re-check with meta_memory_list / meta_memory_read, then briefly report which actions you used, what changed, and anything still needing my confirmation.',
      'tidy.promptIssues': 'Please run one complete maintenance pass on the Meta Memory of this project{project}.\n\nGoal: keep memory short, accurate and ready for handoff. Maintain memory only; do not modify project code.\n\nKnown items to maintain ({count}): {issues}.\n\nFlow:\n1. Inspect: call meta_memory_list for all entries, then meta_memory_read for relevant content, and check these known items.\n2. Diagnose: choose only the actions the memory actually needs — distill (logs/long process → stable conclusions), organize (fragments/appended layers → reorder structure), classify (mixed topics → put entries under the right topics), merge (only truly duplicated facts → one entry; similar but distinct facts → keep and distinguish applicability), clean (stale/invalid/duplicates → delete), refine (unfocused handoff → key conventions and next steps). If nothing needs maintenance, explain why and avoid needless rewrites.\n3. Edit: use meta_memory_update; merge items only when facts are truly duplicated and keep similar but distinct items with their applicability; never only append; when a preference changes keep the user\'s latest explicit wording; preserve constraints, key decisions, interfaces/commands and next steps; ask me about unclear conflicts instead of guessing; usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment.\n4. Verify & report: re-check with meta_memory_list / meta_memory_read, then briefly report which actions you used, what changed, and anything still needing my confirmation.',
      'tidy.promptDistill': 'Please distill the Meta Memory of this project{project}: first call meta_memory_list for all entries and meta_memory_read when needed; condense activity logs, process notes, long background and fragmented items into reusable stable conclusions, constraints and next steps, and remove details without long-term value; merge items only when facts are truly duplicated and keep similar but distinct items with their applicability; never only append; when a preference changes keep the user\'s latest explicit wording; usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment; verify with meta_memory_list and briefly tell me what changed. Do not modify project code.',
      'tidy.promptSlim': 'Please slim down the Meta Memory of this project{project}: first call meta_memory_list for all entries and meta_memory_read when needed; merge fragmented items only when facts are truly duplicated, keeping similar but distinct items with their applicability, prioritize removing stale details that are long unused or superseded, remove long background, report-like content and activity logs, compress each entry into actionable points, keep constraints, interfaces/commands, key decisions and next steps, usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment; verify with meta_memory_list and briefly tell me what changed. Do not modify project code.',
      'tidy.promptConflict': 'Please check the Meta Memory of this project{project} for conflicts or stale content: first call meta_memory_list for all entries and meta_memory_read when needed; find contradictions, duplicate rules, outdated versions or descriptions inconsistent with the current code/conventions, update by the latest valid conclusion while keeping similar but distinct items with their applicability; for preference changes follow the user\'s latest explicit wording; list anything uncertain and ask me instead of making it up; keep constraints and next steps, usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment; verify with meta_memory_list and briefly tell me what changed. Do not modify project code.',
      'tidy.promptHandoff': 'Please rewrite the Handoff section of the Meta Memory of this project{project}: first call meta_memory_list and meta_memory_read to inspect existing memory; prioritize the goal, key conventions, entry points/common commands and next steps a new agent needs; remove progress logs, report-like content and repeated background so it is quick to read in a new session; keep existing valid topics and do not write feature code; usually prioritize durable memory such as fact, decision, preference, constraint and task (add other long-lived context when useful), drop reports, activity logs and one-off details, and tag entries with kind and applicability when useful rather than forcing every entry into a category; keep the existing language and treat the project\'s current memory writing style as a preference for detail and compression only, not a limit on your judgment; verify with meta_memory_list and briefly tell me what changed when done.',
      'tidy.copied': 'Maintenance prompt copied',
      'health.code.duplicate_titles': 'Duplicate titles',
      'health.code.duplicate_content': 'Duplicate content',
      'health.code.conflicting_values': 'Possible conflicting values',
      'health.code.no_handoff': 'Missing handoff',
      'health.code.handoff_too_long': 'Handoff too long',
      'health.code.report_like': 'Report-like content',
      'health.code.long_sections': 'Oversized entry',
      'health.code.long_memory': 'Memory overall too long',
      'health.code.sensitive': 'Possible sensitive data',
      'overview.categories': 'Categories',
      'overview.categoriesHint': 'Category shortcuts; open Directory for full search and filters.',
      'overview.viewAll': 'Browse all entries',
      'overview.viewHandoff': 'Open handoff',
      'overview.noSections': 'No entries to categorize yet.',
      'overview.flow': 'Memory flow',
      'overview.flowHint': 'Categories linked as one stream; click a node to open its directory.',
      'overview.flowAria': 'Memory flow: links between categories',
      'handoff.injectNote': 'This is the full original handoff section stored in the memory file; new conversations inject a budget-trimmed excerpt (≤ {count} chars), which you can verify in Overview → Local injection preview.',
      'cat.all': 'All',
      'cat.progress': 'Progress & handoff',
      'cat.design': 'Design & decisions',
      'cat.rules': 'Rules & conventions',
      'cat.workflow': 'Workflow & how-to',
      'cat.troubleshoot': 'Troubleshooting',
      'cat.reference': 'Reference & notes',
      'cat.other': 'Other',
      'dir.filterPlaceholder': 'Filter entry titles or summaries',
      'dir.clear': 'Clear filter',
      'dir.noMatch': 'No matching entries',
      'dir.noMatchHint': 'Try another keyword or category.',
      'dir.groupCount': '{count} entries',
      'dir.showingCount': 'Showing {shown} / {total} entries',
      'dir.expandAll': 'Expand all',
      'dir.collapseAll': 'Collapse all',
      'outline.count': '{count} entries',
      'outline.hint': 'Pick an entry to read it here.',
      'detail.lines': '{count} lines',
      'detail.chars': '{count} chars',
      'detail.close': 'Close',
      'detail.copy': 'Copy',
      'detail.file': 'File',
      'refresh.refreshing': 'Refreshing…',
      'refresh.noteChanged': 'Refreshed · updated',
      'refresh.noteSame': 'Refreshed · no changes',
      'refresh.at': '{time}',
      'toast.copied': 'Copied to clipboard',
      'toast.copyFailed': 'Copy failed; select the text and copy manually',
      'toast.promptFilled': 'Inserted into the current composer; press Enter to send',
      'toast.promptAppended': 'Appended to the current composer; press Enter to send',
      'toast.promptAlready': 'This prompt is already in the current composer',
      'toast.promptCopied': 'Maintenance prompt copied; paste it into the project chat for the agent',
      'toast.writePromptCopied': 'Write prompt copied; paste it into the chat for the agent',
      'toast.detailCopied': 'Entry copied',
      'toast.pathCopied': 'Project path copied',
      'toast.refreshedChanged': 'Refreshed: content updated',
      'toast.refreshedSame': 'Refreshed: no changes',
      'toast.preferencesSaved': 'Interface preferences saved',
      'toast.preferencesReset': 'Preferences reset',
      'toast.settingsSaved': 'Plugin settings saved and applied',
      'toast.memoryInitialized': 'Project memory initialized',
      'settings.title': 'Global settings',
      'announce.badge': 'What\'s new',
      'announce.popupTitle': 'Meta Memory updated to v{version}',
      'announce.popupHint': 'Shown once on first open after an update. Scroll to browse all release notes, or revisit them in Global settings → Announcements.',
      'announce.popupEmpty': 'Updated to v{version}; no additional release notes.',
      'announce.close': 'Got it',
      'announce.timeline': 'Announcement version timeline',
      'announce.jumpTo': 'Jump to v{version}',
      'announce.latestTag': 'Latest',
      'settings.subtitle': 'Interface preferences are saved per project (no global defaults); Meta Memory language is independent and never changes DSH; plugin switches and budget save to DSH config.',
      'settings.sectionNav': 'Settings section navigation',
      'settings.language': 'Meta Memory language',
      'settings.languageHint': 'Only changes the language of Meta Memory menus and panel, never DSH itself; defaults to following DSH.',
      'settings.languageLabel': 'Choose Meta Memory language',
      'settings.languageAuto': 'Follow DSH',
      'settings.languageZh': '中文',
      'settings.languageEn': 'English',
      'settings.updates': 'Announcements',
      'settings.versionUpdate': 'Version update',
      'settings.updatesHint': 'Release notes and announcements; can check npm automatically on a schedule, or check manually. When an update is available, install it through the DSH plugin market in the current host when possible, then refresh or restart as prompted; the previous self-update path is only a fallback (source-link installs are never overwritten).',
      'settings.currentVersion': 'Current version',
      'settings.checkUpdate': 'Check for updates',
      'settings.checkingUpdate': 'Checking…',
      'settings.updateIdle': 'Click the button to check the latest version on npm.',
      'settings.updateLatest': 'You are up to date (v{version}).',
      'settings.updateAvailable': 'New version v{version} available (current v{current}). Click "Install update".',
      'settings.updateView': 'View GitHub release',
      'settings.updateInstall': 'Install update',
      'settings.updateInstalling': 'Installing v{version}…',
      'settings.updateInstallingShort': 'Installing…',
      'settings.updateInstalled': 'Installed v{version}. Fully quit and reopen DSH to apply.',
      'settings.updateInstalledRefresh': 'Updated to v{version}. Refresh the page to apply.',
      'settings.updateInstalledLive': 'Updated to v{version}. Applied live.',
      'settings.updateInstallForce': 'Force update',
      'settings.updateRefreshNow': 'Refresh now',
      'settings.updateProgressLabel': 'Update progress',
      'settings.updateCopyCommand': 'Copy command',
      'settings.updateInstallFailed': 'Install failed: {message}',
      'settings.updateErrBusy': 'Another installation is already running. Wait for it to finish.',
      'settings.updateErrAgentsRunning': 'An agent is running, so the plugin market will not replace files yet. Wait for the current task to finish, then try again.',
      'settings.updateErrReleaseTooFresh': 'The new release is still in the plugin market release-age waiting period. Click "Force update" to continue.',
      'settings.updateErrCancelled': 'The update was cancelled.',
      'settings.updateErrLinked': 'This is a linked local/source install, so one-click update will not overwrite it. Update the source or install via the DSH plugin manager.',
      'settings.updateErrPathMismatch': 'The running plugin path does not match the profile install path. Restart DSH completely and retry, or update via the plugin manager.',
      'settings.updateErrInstallNotFound': 'A complete plugin install directory was not found. Reinstall it via the DSH plugin manager.',
      'settings.updateErrProfileNotFound': 'The DSH profile or its package.json was not found; cannot replace the install directory.',
      'settings.updateErrProfileInvalid': 'The DSH profile configuration or dependency declaration is invalid, so installation stopped. Check package.json or use the plugin manager.',
      'settings.updateErrFetch': 'Download failed. Check your network and retry.',
      'settings.updateErrTimeout': 'The download or verification timed out. Try again later.',
      'settings.updateErrBadResponse': 'npm returned invalid update metadata. Try again later or download from GitHub Releases.',
      'settings.updateErrIntegrity': 'Package integrity verification failed, so installation stopped. Try again later.',
      'settings.updateErrPackageInvalid': 'The update package structure or required files are invalid, so installation stopped.',
      'settings.updatePnpmWarn': 'Files were replaced, but pnpm-lock.yaml still references the old version. A later pnpm install driven by DSH may roll it back. Prefer the DSH plugin manager or let pnpm resolve dependencies again.',
      'settings.updateErrPnpmRestart': 'This Windows desktop profile is managed by pnpm. Replacing files while DSH is running can fail because files are locked and can leave pnpm-lock.yaml out of sync. Fully quit DSH, including tray and background processes, run the command below in PowerShell, then reopen DSH.',
      'settings.updatePnpmCommandLabel': 'pnpm update command to run after quitting DSH',
      'settings.updateCheckFailed': 'Check failed: cannot reach npm. Check your network and retry.',
      'settings.updateTimeout': 'Check timed out. Try again later.',
      'settings.updateRouteMissing': 'This DSH instance has not loaded the update endpoint yet. Restart DSH and try again.',
      'settings.autoCheckLabel': 'Automatic update check',
      'settings.autoCheckHint': 'Checks once per DSH launch by default, or on a chosen schedule and only notifies you; automatic checks never install. Use Install update manually when a new version is available.',
      'settings.autoCheckStartup': 'On each DSH launch (once)',
      'settings.autoCheckEvery1': 'Every day',
      'settings.autoCheckEvery3': 'Every 3 days',
      'settings.autoCheckEvery7': 'Every 7 days',
      'settings.autoCheckEvery14': 'Every 14 days',
      'settings.autoCheckEvery30': 'Every 30 days',
      'settings.autoCheckOff': 'Off',
      'settings.autoCheckNever': 'Not checked yet',
      'settings.autoCheckLast': 'Last checked: {time}',
      'settings.announcementsEmpty': 'No announcements.',
      'settings.announcementsLoading': 'Loading announcements…',
      'settings.announcementsFailed': 'Failed to load announcements. Restart DSH and try again.',
      'settings.announcements': 'Announcements',
      'settings.announcementsShow': 'Show announcements',
      'settings.announcementsHide': 'Hide announcements',
      'settings.support': 'Support this plugin',
      'settings.supportTitle': 'If Meta Memory helps you',
      'settings.supportDesc': 'Scan with WeChat or Alipay to support ongoing maintenance and updates. Thank you.',
      'settings.supportWechat': 'WeChat',
      'settings.supportAlipay': 'Alipay',
      'settings.supportWechatAlt': 'WeChat donation QR code',
      'settings.supportAlipayAlt': 'Alipay donation QR code',
      'settings.starTitle': 'Enjoying this plugin? Star it on GitHub',
      'settings.starDesc': 'Open-source maintenance takes time — a star is the simplest way to support it.',
      'settings.starAction': 'Star on GitHub',
      'settings.appearance': 'Appearance & interaction',
      'settings.defaultTab': 'Default tab',
      'settings.defaultTabHint': 'Which tab opens first for a project.',
      'settings.density': 'Density',
      'settings.densityComfortable': 'Comfortable',
      'settings.densityCompact': 'Compact',
      'settings.motion': 'Motion',
      'settings.motionFull': 'Standard',
      'settings.motionReduced': 'Reduced',
      'settings.motionHint': 'Reduced pauses all transitions and animations; Standard applies the detail toggles below.',
      'settings.motionDisabledHint': 'Paused while motion is set to Reduced.',
      'settings.motionCards': 'Page and card entrance',
      'settings.motionTabs': 'Tab indicator slide',
      'settings.motionButtons': 'Hover and press feedback',
      'settings.motionLoading': 'Refresh spin and skeleton loading',
      'settings.motionToast': 'Toast pop & bounce',
      'settings.accent': 'Accent color',
      'settings.accentTheme': 'Theme blue',
      'settings.accentViolet': 'Indigo',
      'settings.accentAmber': 'Amber',
      'settings.autoRefresh': 'Refresh when returning to the page',
      'settings.autoRefreshHint': 'Silently check for changes when returning to DSH; no polling.',
      'settings.plugin': 'Plugin settings',
      'settings.pluginHint': 'These switches and the budget are written to DSH plugin config and apply immediately; the master switch stays in DSH plugin settings.',
      'settings.saving': 'Saving…',
      'settings.enabled': 'Master switch',
      'settings.enabledHint': 'The master switch only lives in DSH plugin settings; everything else applies without reloading.',
      'settings.inject': 'Memory injection',
      'settings.injectHint': 'Injects the handoff and Meta Memory usage hints into new conversations; off uses no context.',
      'settings.tools': 'Agent tools',
      'settings.toolsHint': 'Lets the agent search and read/write project memory; when off, tool calls return a disabled notice.',
      'settings.budget': 'Injection budget',
      'settings.budgetHint': '200–4000 chars; larger injects more, recommended 400–800. Press Enter or blur to save.',
      'settings.charsUnit': 'chars',
      'settings.on': 'On',
      'settings.off': 'Off',
      'settings.habits': 'Global user habits',
      'settings.habitsHint': 'Cross-project user habits, off by default; driven only by injected instructions and tools, with no background tasks.',
      'settings.autoHabits': 'Auto-accumulate global user habits',
      'settings.autoHabitsHint': 'Includes cross-project user habits and lets the agent record user-stated stable preferences or corrections via meta_memory_habit (scope:"global").',
      'settings.projectHabits': 'Habits & memory maintenance',
      'settings.projectHabitsHint': 'Applies only to this project and is off by default; project habits live in .projectmemory/habits/USER_HABITS.md, separate from project memory and global habits.',
      'settings.projectAutoHabits': 'Auto-accumulate this project\'s user habits',
      'settings.projectAutoHabitsHint': 'Includes this project\'s user habits and lets the agent record user-stated collaboration preferences or corrections via meta_memory_habit (scope:"project").',
      'settings.projectAutoEvolve': 'Update project memory during chat',
      'settings.projectAutoEvolveHint': 'Checks duplicates and updates memory in place during chat, prompting maintenance when needed; not a background task.',
      'settings.projectMemoryLimit': 'Project memory maintenance limit',
      'settings.projectMemoryLimitHint': 'When this project\'s total memory chars exceed this value it counts as memory debt; maintenance is prompted once trigger conditions are met; 0 means no limit (off by default).',
      'settings.projectHabitsPathHint': 'Project user habits are saved in .projectmemory/habits/USER_HABITS.md; they follow this project and stay separate from global user habits.',
      'settings.autoEvolve': 'Update memory during chat',
      'settings.autoEvolveHint': 'Checks duplicates and updates memory in place during chat, prompting maintenance when needed; not a background task.',
      'settings.memoryLimit': 'Memory maintenance limit',
      'settings.memoryLimitHint': 'When total memory chars exceed this value it counts as memory debt; compaction is prompted once trigger conditions are met; 0 or Unlimited means no limit (off by default).',
      'settings.unlimited': 'Unlimited',
      'settings.subagent': 'Subagent memory',
      'settings.subagentHint': 'How subagent sessions use project memory; read-only by default to avoid concurrent writes corrupting memory.',
      'settings.subagentReadonly': 'Read-only',
      'settings.subagentOff': 'Off',
      'settings.subagentInherit': 'Inherit',
      'settings.subagentDescReadonly': 'Injects read-only guidance; can search and read, writes and settings changes are blocked.',
      'settings.subagentDescOff': 'No injection, and subagents cannot call Meta Memory tools.',
      'settings.subagentDescInherit': 'Same as the main session, including writes; use only if you understand concurrency risks.',
      'settings.tidyPrompt': 'Memory maintenance',
      'settings.tidyPromptHint': 'One entry for a full pass: the agent diagnoses memory, chooses distill, organize, classify, merge, clean or refine, then verifies and reports. Generates a prompt only; never runs by itself.',
      'settings.tidyFlowJudge': 'Diagnose',
      'settings.tidyFlowMaintain': 'Maintain',
      'settings.tidyFlowVerify': 'Verify',
      'settings.tidyFlowReport': 'Report',
      'settings.tidySmartTitle': 'Smart maintenance',
      'settings.tidyRecommend': 'Recommended',
      'settings.tidySmartHint': 'Diagnoses whether to distill, organize, classify, merge or clean; edits only what is needed and reports back.',
      'settings.tidySmartCopy': 'Copy maintenance prompt',
      'settings.tidyManualTitle': 'Choose an action',
      'settings.tidyManualHint': 'Expand only when you already know what to do.',
      'settings.tidyPresetCount': '{count} focused actions',
      'settings.tidyPresetStandard': 'Full tidy',
      'settings.tidyPresetStandardHint': 'Merge duplicates, remove activity logs and stale content, keep valid conclusions, constraints and next steps.',
      'settings.tidyPresetDistill': 'Distill',
      'settings.tidyPresetDistillHint': 'Condense logs, process notes and fragments into reusable stable conclusions.',
      'settings.tidyPresetSlim': 'Slim down',
      'settings.tidyPresetSlimHint': 'Compress long background and fragmented entries into actionable points.',
      'settings.tidyPresetConflict': 'Conflict check',
      'settings.tidyPresetConflictHint': 'Find contradictions, stale versions and duplicate rules; merge by the latest conclusion and ask about uncertain items.',
      'settings.tidyPresetHandoff': 'Rewrite handoff',
      'settings.tidyPresetHandoffHint': 'Trim the handoff to goal, key conventions, entry points/commands and next steps for quick takeover.',
      'settings.tidyCopy': 'Copy maintenance prompt',
      'settings.globalAppearance': 'Appearance & motion',
      'settings.globalAppearanceHint': 'Global look for the Meta Memory header button; applies to every project. Per-project density, accent and motion stay on each project\'s Project settings tab.',
      'settings.statusDisplay': 'Header button display',
      'settings.statusDisplayHint': 'Choose what the button shows at rest; the status dot always reflects memory state.',
      'settings.statusDisplayText': 'Meta Memory',
      'settings.statusDisplayKaomoji': 'Animated kaomoji',
      'settings.statusDisplayStatus': 'State-linked',
      'settings.statusDisplayDescText': 'Always shows “Meta Memory”: calm, clear and closest to the native toolbar.',
      'settings.statusDisplayDescKaomoji': 'The brackets stay still while only the eyes and mouth bounce inside them (e.g. (-v-), (=v=)), like a tiny robot changing expressions.',
      'settings.statusDisplayDescStatus': 'Shows “Meta Memory” normally and briefly switches to a matching kaomoji while writing, on success or on failure, then restores itself.',
      'settings.statusPreview': 'Button preview',
      'settings.statusDotLegend': 'Status dots',
      'settings.statusLegendReady': 'Enabled',
      'settings.statusLegendWriting': 'Writing',
      'settings.statusLegendSuccess': 'Saved',
      'settings.statusLegendFailed': 'Failed',
      'settings.statusLegendMissing': 'Not active',
      'settings.statusLegendEmpty': 'Empty memory',
      'settings.statusLegendDisabled': 'Off',
      'settings.prefsScope': 'UI preferences are saved for this project:',
      'settings.prefsNoProject': 'Density, accent, default tab and motion are saved per project; open a project and change them on its Project settings tab. The header button display is a global setting.',
      'settings.projectSettings': 'Project memory',
      'settings.projectSettingsHint': 'Change it on the project\'s Project settings tab; saved in .projectmemory/settings.json inside the project and affects this project\'s memory guidance, memory language, writing style and empty-project template.',
      'settings.projectSettingsNoProject': 'Project memory is saved per project; open a project and change it on its Project settings tab.',
      'settings.memoryPersonalization': 'Memory personalization',
      'settings.memoryPersonalizationHint': 'Affects only this project\'s record focus, writing style and write timing; never limits reasoning or replies, and never changes UI language. Saved in .projectmemory/settings.json.',
      'settings.memoryLanguage': 'Memory language',
      'settings.memoryLanguageHint': 'Affects future titles and body only; existing entries are not translated. New English projects use the Handoff heading.',
      'settings.memoryLanguageAuto': 'Follow conversation',
      'settings.memoryLanguageZh': '中文',
      'settings.memoryLanguageEn': 'English',
      'tidy.styleNote': 'Writing preference for this pass: {style}; it affects only the detail and compression of memory entries, not reasoning, replies or tool use. If it conflicts with the current task or safety, follow the current judgment.',
      'settings.memoryStyle': 'Memory writing style',
      'settings.memoryStyleHint': 'Controls how detailed or compressed memory entries are. Affects future writes only; existing entries are not rewritten (use memory maintenance). Commands, paths and numbers stay verbatim.',
      'settings.memoryStyleMinimal': 'Minimal',
      'settings.memoryStyleMinimalDesc': 'Keep conclusions, constraints and next steps in short phrases or keywords.',
      'settings.memoryStyleBrief': 'Brief',
      'settings.memoryStyleBriefDesc': 'Short sentences with the conclusion and key reason; skip expanded background.',
      'settings.memoryStyleCaveman': 'Caveman',
      'settings.memoryStyleCavemanDesc': 'Drop pleasantries, filler and full grammar; keep facts, reasons, commands, paths, numbers and negation. No role-play; use clear wording when compression hurts understanding.',
      'settings.memoryStyleStandard': 'Standard',
      'settings.memoryStyleStandardDesc': 'Clear entries with conclusions and necessary reasons; general default.',
      'settings.memoryStyleDetailed': 'Detailed',
      'settings.memoryStyleDetailedDesc': 'Keep background, trade-offs and rationale when useful; simple facts can stay short; no activity logs.',
      'settings.memoryStyleExampleLabel': 'Writing sample (neutral, illustrative only)',
      'settings.memoryStyleExampleMinimal': 'Sync Thu afternoon; room 3F; confirm attendees beforehand.',
      'settings.memoryStyleExampleBrief': 'Weekly sync moved to Thursday afternoon in room 3F; confirm attendees beforehand.',
      'settings.memoryStyleExampleCaveman': 'Sync=Thu afternoon. Room=3F. Before=confirm attendees.',
      'settings.memoryStyleExampleStandard': 'Weekly sync stays on Thursday afternoon; room on 3F; confirm attendees before the next meeting.',
      'settings.memoryStyleExampleDetailed': 'The weekly sync was originally on Wednesday; after it clashed with the review, we moved it to Thursday afternoon. The room stays on 3F. Confirm attendees before the next meeting.',
      'settings.extraGuidance': 'Extra notes',
      'settings.extraGuidanceHint': 'Appended in every scene, up to 240 chars; adds preferences or context rather than hard limits, e.g. "include module names; prioritize interface changes".',
      'settings.extraGuidancePlaceholder': 'e.g. include module names; prioritize interface changes (≤240 chars)',
      'settings.captureMode': 'When to write',
      'settings.captureModeHint': 'Standard: record useful conclusions and next steps by scene; Explicit only: do not write proactively unless the user asks or an important stable conclusion appears.',
      'settings.captureStandard': 'Standard',
      'settings.captureExplicit': 'Explicit only',
      'settings.projectEnabled': 'Enable Meta Memory for this project',
      'settings.projectEnabledHint': 'When off, this project receives no memory prompt; other projects are unaffected.',
      'settings.projectDisabledHint': 'Currently off: this project will not inject its memory.',
      'settings.initialize': 'Initialize project memory',
      'settings.initializeHint': 'Creates a minimal PROJECT_MEMORY.md handoff template; never overwrites an existing memory file.',
      'settings.initializing': 'Initializing…',
      'settings.scene': 'Memory scene',
      'settings.sceneHint': 'Only adjusts what the injection prompt usually prioritizes; never limits reasoning or replies. Combines freely with writing style.',
      'settings.sceneStandard': 'Standard',
      'settings.sceneDev': 'Dev',
      'settings.sceneChat': 'Chat',
      'settings.sceneDesign': 'Design',
      'settings.sceneCustom': 'Custom',
      'settings.sceneDescStandard': 'Usually prioritizes goals, facts, conventions, key references, stable preferences, open items and next steps; add other long-lived context when useful.',
      'settings.sceneDescDev': 'Usually prioritizes goals, decisions and reasons, interfaces/commands, conventions, pitfalls, collaboration preferences and next steps; add other execution context when useful.',
      'settings.sceneDescChat': 'Usually prioritizes people and relationships, user-stated stable preferences (likes/dislikes, forms of address and communication style), agreements, important events and open topics; important events may keep brief context, and preferences update when they change.',
      'settings.sceneDescDesign': 'Usually prioritizes visual/product rules, style and references, design decisions and reasons, component/asset conventions, constraints, review outcomes and open questions.',
      'settings.sceneDescCustom': 'Uses the custom focus below; falls back to Standard when empty.',
      'settings.sceneCustomLabel': 'Custom focus',
      'settings.sceneCustomPlaceholder': 'e.g. prioritize experiment parameters, asset paths and open findings (≤240 chars)',
      'settings.rules': 'Rule files (AGENTS.md)',
      'settings.rulesHint': 'Global and project AGENTS.md rules loaded by DSH; view and edit directly from the hub or project overview.',
      'settings.rulesGlobal': 'Global',
      'settings.rulesProject': 'Project',
      'settings.rulesPresent': 'Loaded',
      'settings.rulesMissing': 'Not created',
      'settings.rulesChars': '{chars} chars · {lines} lines',
      'settings.rulesShow': 'View content',
      'settings.rulesHide': 'Hide content',
      'settings.habitsStore': 'Habit store',
      'settings.habitsStoreOn': 'On · {chars} chars',
      'settings.habitsStoreEmpty': 'On · no entries yet',
      'settings.habitsStoreOff': 'Off',
      'settings.habitsPathHint': 'User habits live separately in ~/.dsh/meta-memory/USER_HABITS.md.',
      'settings.project': 'Current project',
      'settings.projectFile': 'Memory entry',
      'settings.projectDir': 'Project directory',
      'settings.reset': 'Reset preferences',
      'settings.back': 'Back',
      'settings.backToMemory': 'Back to memory',
      'settings.backToProjects': 'Back to projects',
      'empty.noMemory': 'This project has no PROJECT_MEMORY.md yet.',
      'empty.noMemoryHint': 'Tell the agent what to remember in chat; it writes via meta_memory_update. This panel is read-only.',
      'empty.copyPrompt': 'Copy write prompt',
      'empty.copyHint': 'Copy, then paste into the current conversation for the agent.',
      'empty.seedFromProject': 'Draft from project files',
      'empty.seedHint': 'Optional: copy a prompt so the agent reads README, AGENTS.md, package.json and drafts initial memory; not needed for empty folders.',
      'empty.seedPrompt': 'Read the project\'s README, AGENTS.md, package.json and other key files, then use Meta Memory to draft an initial PROJECT_MEMORY.md for agent handoff: keep only goal, key conventions, entry points and next steps in the handoff, plus 2–4 high-value topics; ask me when unsure; no reports or activity logs; never overwrite existing memory. Briefly tell me what was written when done.',
      'empty.seedCopied': 'Draft prompt copied; paste it into the current chat',
      'empty.promptText': 'Use Meta Memory to save long-lived conventions, key decisions, stable preferences and next steps to PROJECT_MEMORY.md; add other long-lived context when useful.',
      'empty.promptTextDev': 'Use Meta Memory to save long-lived goals, decisions and reasons, interfaces/commands, conventions, collaboration preferences, pitfalls and next steps to PROJECT_MEMORY.md; add other execution context when useful.',
      'empty.promptTextChat': 'Use Meta Memory to save this project\'s people, relationships, user-stated stable preferences (likes/dislikes, forms of address and communication style), agreements, important events and open topics to PROJECT_MEMORY.md; important events may keep brief context, and changed preferences update the old entry; skip small talk and private data.',
      'empty.promptTextDesign': 'Use Meta Memory to save long-lived visual/product rules, style references, design decisions and reasons, component/asset conventions, constraints and open questions to PROJECT_MEMORY.md.',
      'empty.promptTextCustom': 'Use Meta Memory to save long-lived project context to PROJECT_MEMORY.md. Prioritize: {guidance}; add other long-lived context when useful.',
      'onboard.title': 'Enable Meta Memory for this project?',
      'onboard.text': 'This project has no PROJECT_MEMORY.md yet (not active). Initialize a minimal memory, or copy a setup prompt so the agent can draft it from project files; future sessions will then carry the handoff prompt and focus.',
      'onboard.goSettings': 'Open project settings',
      'onboard.dismiss': 'Not now',
      'error.load': 'Failed to load: {message}',
      'error.auth': 'Session expired ({status}): reopen DSH or refresh the page.',
      'error.route': 'API not loaded (404): make sure the plugin is enabled and DSH was fully restarted.',
      'error.disabled': 'Meta Memory is disabled: enable the plugin in DSH settings and try again.',
      'error.settingsUnavailable': 'Cannot save settings: this DSH environment has no plugin settings write service.',
      'error.forbidden': 'You do not have access to this project\'s Meta Memory (owner session only).',
      'error.unreadable': 'The memory file exists but cannot be read: check file permissions or locks and try again.',
      'error.network': 'Network request failed: make sure DSH is still running and try again.',
      'error.timeout': 'Request timed out: try again later.',
      'loading': 'Loading…',
      'hint.readonly': 'Read-only memory view: writing and search are done by the agent via tools; plugin settings can be changed on this page.',
      'time.never': 'Never',
      'menu.label': 'Meta Memory menu',
      'menu.open': 'Open Meta Memory panel',
      'menu.sediment': 'Capture this turn',
      'menu.sedimentBlank': 'No conversation content yet',
      'menu.remember': 'Remember this…',
      'menu.rememberPlaceholder': 'Type a fact, Enter to copy prompt',
      'menu.rememberSubmit': 'Copy prompt',
      'menu.copiedSediment': 'Capture prompt copied; paste into the chat',
      'menu.copiedRemember': 'Memory prompt copied; paste into the chat',
      'menu.statusEmpty': 'Empty · no entries yet',
      'menu.statusMissing': 'Not active · no project memory yet',
      'menu.statusDisabled': 'Off for this project',
      'menu.statusReady': 'Enabled · {count} entries · Updated {time}',
      'menu.statusReadyNoTime': 'Enabled · {count} entries',
      'menu.statusWriting': 'Writing “{title}”…',
      'menu.statusSuccess': 'Saved “{title}”',
      'menu.statusFailed': 'Write failed; open panel for details',
      'menu.statusTidy': '{count} item(s) to tidy',
      'menu.tidy': 'Copy maintenance prompt',
      'menu.createHint': 'No PROJECT_MEMORY.md yet. Open the panel to initialize, or copy a prompt so the agent can create it from project files.',
      'menu.createOpen': 'Set up project memory',
      'menu.createCopy': 'Copy setup prompt',
      'menu.createCopied': 'Setup prompt copied; paste it into the chat',
      'menu.createPrompt': 'Please create Meta Memory for this project "{project}": review README, AGENTS.md, package.json and other key files first (skip for an empty folder), then initialize PROJECT_MEMORY.md with Meta Memory; keep only the goal, key conventions, entry points and next steps in the handoff, plus 2–4 high-value topics; ask me when unsure; no reports or activity logs; never overwrite existing memory. Briefly tell me what was written when done.',
      'menu.sedimentPrompt': 'Please capture stable, reusable conclusions from this turn into this project\'s Meta Memory: check duplicates first, keep only decisions, conventions, pitfalls and next steps that affect future work, no reports or activity logs; if something changed use meta_memory_update, otherwise tell me no update is needed.',
      'menu.rememberPrompt': 'Please record the following in this project\'s Meta Memory (first check duplicates with meta_memory_search / meta_memory_list; merge only when facts are truly duplicated, keep similar but distinct items with their applicability, otherwise create it with meta_memory_update; no reports or activity logs):\n{text}',
      'menu.rememberEmpty': 'Type something to remember first',
      'menu.reasonLabel': 'Meta Memory status',
      'menu.copied': 'Copied',
      'tab.history': 'History',
      'action.cancel': 'Cancel',
      'action.reload': 'Reload',
      'history.title': 'Memory history',
      'history.hint': 'The previous version is saved automatically before each write, import or restore (last 20 kept), with an optional auto-clean period. Compare it with current memory and restore in one click.',
      'history.empty': 'No history snapshots yet',
      'history.emptyHint': 'The first snapshot will be created automatically before the next write, import or restore.',
      'history.searchPlaceholder': 'Search snapshots: reason, detail, time or section title',
      'history.searchCount': 'Showing {shown} / {total} snapshots',
      'history.noMatch': 'No matching snapshots',
      'history.noMatchHint': 'Try another keyword or clear the search to see all snapshots.',
      'history.clearSearch': 'Clear search',
      'history.onlyChanges': 'Changes only',
      'history.showAllLines': 'Show all lines',
      'history.foldedLines': '{count} unchanged lines hidden',
      'history.allLinesShown': 'Showing all {count} unchanged lines',
      'history.errorTitle': 'Could not load history',
      'history.meta': '{entries} entries · {chars} chars',
      'history.viewDiff': 'View changes',
      'history.hideDiff': 'Hide changes',
      'history.retention': 'Auto-clean',
      'history.retention.0': 'Keep last 20',
      'history.retention.3': 'Clear after 3 days',
      'history.retention.7': 'Clear after 7 days',
      'history.retention.30': 'Clear after 30 days',
      'history.retentionSaved': 'History retention updated.',
      'history.clear': 'Clear history',
      'history.clearing': 'Clearing…',
      'history.clearConfirm': 'Confirm clear',
      'history.clearWarning': 'This removes all {count} history snapshots for this project and cannot be undone. Current memory is not affected.',
      'history.cleared': 'Cleared {count} history snapshots.',
      'history.detailTitle': 'Changes vs current memory',
      'history.restore': 'Restore this version',
      'history.restoring': 'Restoring…',
      'history.confirmRestore': 'Confirm restore',
      'history.restoreWarning': 'The selected snapshot will replace current memory; the current version is saved automatically so you can undo.',
      'history.restored': 'Restored the selected version; the previous version was saved automatically.',
      'history.conflict': 'Memory changed in the meantime. Refresh history and try again.',
      'history.sameAsCurrent': 'This snapshot matches the current memory.',
      'history.reason.write': 'Before write',
      'history.reason.import': 'Before import',
      'history.reason.restore': 'Before restore',
      'history.status.added': 'Added',
      'history.status.removed': 'Removed',
      'history.status.changed': 'Changed',
      'history.status.unchanged': 'Unchanged',
      'action.delete': 'Delete',
      'action.edit': 'Edit',
      'hub.removeProject': 'Remove from list',
      'hub.removeHint': 'Hides this project from Meta Memory only; memory files and the DSH workspace are not deleted. Restore in global settings.',
      'hub.removeDone': 'Removed from the hub list; use Restore hidden projects to bring it back.',
      'hub.restoreHidden': 'Restore hidden ({count})',
      'hub.restored': 'Hidden projects restored.',
      'hub.neuralFlow': 'Neural flow',
      'hub.neuralTitle': 'Neural flow',
      'hub.neuralHint': 'Read-only lanes connecting each project to its memory categories; click a project or category to jump.',
      'hub.neuralSummary': '{projects} projects · {groups} categories · {entries} entries',
      'hub.neuralNoSections': 'No memory categories to display yet',
      'hub.neuralOpenProject': 'Open project overview',
      'settings.neuralFlow': 'Neural flow page',
      'settings.neuralFlowHint': 'Show the Neural flow page button in the Meta Memory hub for browsing project → category links; on by default, global only.',
      'settings.rulesEdit': 'Edit rules',
      'settings.rulesSave': 'Save rules',
      'settings.rulesSaved': 'Rule file saved.',
      'settings.rulesEmpty': 'This rule file is empty. Use Edit rules to start writing.',
      'settings.rulesLimit': 'Up to {limit} chars',
      'settings.rulesMeta': '{chars} chars · {lines} lines',
      'settings.decayGroup': 'Memory freshness & decay',
      'settings.decayEnabled': 'Enable memory freshness & decay',
      'settings.decayHint': 'When on, marks memories as fresh / fading / dormant by update time and reminds you when stale; advisory only, never deletes or changes retrieval.',
      'settings.tidyReminderDays': 'Maintenance reminder interval',
      'settings.tidyReminderDaysHint': 'When freshness & decay is on, reminds you in Overview to copy the maintenance prompt after content stays unchanged for this interval.',
      'settings.tidyReminder.0': 'Off',
      'settings.tidyReminder.7': 'Every 7 days',
      'settings.tidyReminder.10': 'Every 10 days',
      'settings.tidyReminder.14': 'Every 14 days',
      'settings.tidyReminder.30': 'Every 30 days',
      'settings.dangerZone': 'Danger zone',
      'settings.deleteMemory': 'Delete project memory',
      'settings.deleteMemoryHint': 'Deletes this project\'s PROJECT_MEMORY.md and .projectmemory/ directory permanently; the DSH workspace itself is untouched.',
      'settings.deleteMemoryConfirm': 'Confirm delete memory',
      'settings.deleteMemoryWarning': 'This permanently deletes the memory entry and all memory files for this project.',
      'settings.deleteMemoryDone': 'Project memory deleted.',
      'overview.decayTitle': 'Memory freshness',
      'overview.decayFresh': '{count} fresh',
      'overview.decayFading': '{count} fading',
      'overview.decayDormant': '{count} dormant',
      'overview.decayOverdue': 'Content not tidied for {days} days',
      'overview.decayHealthy': 'Recently updated; nothing stale right now',
      'overview.decayHint': 'Estimated from each entry\'s last update: fresh under 14 days, fading 14–44 days, dormant 45+ days; click a segment to see which entries. Tidy reminder only; it never edits memory or changes local injection.',
      'overview.decayChipTitle': 'Click to see which entries are in this bucket',
      'overview.decayDetail': 'Entries (click to open in the directory)',
      'overview.decayNone': 'No entries in this bucket',
      'overview.decayCopy': 'Copy maintenance prompt',
      'overview.itemAge': '{days}d old',
      'overview.itemToday': 'Updated today',
      'overview.hitTitle': 'Title match',
      'overview.hitPreview': 'Summary match',
      'overview.hitBoth': 'Title & summary match',
      'overview.injectPreview': 'Injection preview',
      'overview.injectPreviewHint': 'Read-only preview of the exact text injected into new conversations for the chat agent (trimmed to budget, never recorded or sent); open the Handoff tab for the full original section in the memory file.',
      'overview.injectToggle': 'Show preview',
      'overview.injectHide': 'Hide preview',
      'overview.injectChars': '{chars} / {budget} chars',
      'overview.injectPercent': '{percent}% of budget used',
      'overview.injectBudget': 'Injection budget usage',
      'overview.injectCopy': 'Copy injection preview text',
      'overview.injectRefresh': 'Regenerate injection preview',
      'overview.injectEntries': '{count} entries',
      'overview.injectTruncated': 'Truncated to budget',
      'overview.injectBreakdown': 'Budget breakdown',
      'overview.injectRemaining': '{chars} chars left',
      'overview.injectDropped': 'Cut: {parts}',
      'overview.injectPart.header': 'Header',
      'overview.injectPart.rules': 'Rules & usage',
      'overview.injectPart.maintenance': 'Maintenance cue',
      'overview.injectPart.hygiene': 'Write hygiene',
      'overview.injectPart.habits_instruction': 'Habit rules',
      'overview.injectPart.habits': 'User habits',
      'overview.injectPart.handoff': 'Handoff',
      'overview.injectPart.titles': 'Title index',
      'overview.injectPart.truncated': '{chars} chars cut',
      'overview.injectMaintenanceDue': 'Memory maintenance: will prompt (debt {score}: {reasons})',
      'overview.injectMaintenanceCooling': 'Memory maintenance: cooling down (can prompt again in about {hours}h; debt {score})',
      'overview.injectMaintenanceWaiting': 'Memory maintenance: waiting (debt {score}; triggers after {writes}/{writeTarget} new writes or {chars}/{charTarget} chars)',
      'overview.injectMaintenanceOk': 'Memory maintenance: no action needed (debt {score})',
      'overview.injectMaintenanceLimitOnly': 'Memory maintenance: only prompts when over the limit ({memoryChars}/{limit} chars)',
      'overview.injectOffInject': 'Global injection is off, so agents will not receive this content.',
      'overview.injectOffProject': 'Meta memory injection is off for this project.',
      'overview.injectNoMemory': 'No memory file exists yet, so there is nothing to inject.',
      'overview.injectEmpty': 'Nothing to inject right now.',
      'overview.injectLoading': 'Loading…',
      'habits.manager': 'Manage global user habits',
      'habits.managerHint': 'View, edit or clear cross-project global user habits directly; secrets and size limits are checked before saving.',
      'habits.projectManager': 'Manage this project\'s user habits',
      'habits.projectManagerHint': 'View, edit or clear user habits for this project directly; secrets and size limits are checked before saving.',
      'habits.manage': 'View & edit',
      'habits.collapse': 'Collapse',
      'habits.editorLabel': 'User habits content',
      'habits.placeholder': 'Write long-term preferences, collaboration habits and things to avoid across all projects…',
      'habits.projectPlaceholder': 'Write preferences, collaboration habits and things to avoid that apply only to this project…',
      'habits.counter': '{count} / {limit} chars',
      'habits.unsaved': 'Unsaved changes',
      'habits.discard': 'Discard changes',
      'habits.saveShortcut': 'Ctrl / ⌘ + Enter to save',
      'habits.saving': 'Saving…',
      'habits.saved': 'User habits saved.',
      'habits.cleared': 'User habits cleared.',
      'habits.clear': 'Clear',
      'habits.confirmClear': 'Confirm clear',
      'habits.conflict': 'User habits changed elsewhere. Reload before saving.',
      'habits.emptyBody': 'Habits content cannot be empty; use Clear to remove it.',
      'habits.tooLong': 'User habits exceed the {limit}-character limit; shorten before saving.',
    }

function translateWith(dict, key, params) {
      const template = dict[key] ?? DICT_ZH[key] ?? key
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? `${params[name]}` : match))
    }

    function fallbackT(key, params) {
      return translateWith(DICT_ZH, key, params)
    }

    /** 元记忆自己的界面语言：auto 跟随 DSH；zh/en 只作用于本插件菜单和面板。 */
    function usePluginT(hostT) {
      const [pref, setPref] = useState(readUiLocalePref)
      const hostRef = useRef(hostT)
      hostRef.current = hostT
      const prefRef = useRef(pref)
      prefRef.current = pref
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const sync = () => setPref(readUiLocalePref())
        window.addEventListener(UI_LOCALE_EVENT, sync)
        window.addEventListener('storage', sync)
        return () => {
          window.removeEventListener?.(UI_LOCALE_EVENT, sync)
          window.removeEventListener?.('storage', sync)
        }
      }, [])
      const t = useCallback((key, params) => {
        const value = prefRef.current
        if (value === 'zh') return translateWith(DICT_ZH, key, params)
        if (value === 'en') return translateWith(DICT_EN, key, params)
        return (typeof hostRef.current === 'function' ? hostRef.current : fallbackT)(key, params)
      }, [pref])
      return [t, pref]
    }

    function normalizeStatusDisplay(value) {
      return STATUS_DISPLAYS.includes(value) ? value : 'text'
    }

    function globalUiStorage() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
      } catch { /* 忽略 */ }
      try {
        if (typeof localStorage !== 'undefined') return localStorage
      } catch { /* 忽略 */ }
      return null
    }

    function normalizeGlobalUiPrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      return {
        statusDisplay: normalizeStatusDisplay(value.statusDisplay),
        neuralFlow: value.neuralFlow !== false,
      }
    }

    function readGlobalUiPrefs() {
      try {
        const storage = globalUiStorage()
        const raw = storage ? storage.getItem(GLOBAL_UI_KEY) : null
        if (!raw) return { statusDisplay: 'text', neuralFlow: true }
        return normalizeGlobalUiPrefs(JSON.parse(raw))
      } catch {
        return { statusDisplay: 'text', neuralFlow: true }
      }
    }

    function writeGlobalUiPrefs(next) {
      const prefs = normalizeGlobalUiPrefs(next)
      try {
        const storage = globalUiStorage()
        if (storage) storage.setItem(GLOBAL_UI_KEY, JSON.stringify(prefs))
      } catch { /* 本地存储不可用时只在当前会话生效 */ }
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent(GLOBAL_UI_EVENT, { detail: prefs }))
        }
      } catch { /* 事件不可用时不影响保存 */ }
      return prefs
    }

    // 会话视图只拿得到 sessionId：缓存最近一次概览，重开面板时直接显示项目名与内容，再静默刷新。
    const SESSION_OVERVIEW_CACHE = new Map()
    function rememberSessionOverview(sessionId, overview) {
      if (typeof sessionId !== 'string' || sessionId === '' || overview === null || typeof overview !== 'object') return
      try {
        SESSION_OVERVIEW_CACHE.delete(sessionId)
        SESSION_OVERVIEW_CACHE.set(sessionId, overview)
        while (SESSION_OVERVIEW_CACHE.size > 24) {
          const oldest = SESSION_OVERVIEW_CACHE.keys().next().value
          SESSION_OVERVIEW_CACHE.delete(oldest)
        }
      } catch { /* 忽略缓存异常 */ }
    }
    function peekSessionOverview(sessionId) {
      if (typeof sessionId !== 'string' || sessionId === '') return null
      const hit = SESSION_OVERVIEW_CACHE.get(sessionId)
      return hit !== null && typeof hit === 'object' ? hit : null
    }

    // 总控切项目时直接用最近一次概览打底，再后台静默刷新；悬停/聚焦卡片时提前预取。
    const WORKSPACE_OVERVIEW_CACHE = new Map()
    const WORKSPACE_OVERVIEW_INFLIGHT = new Map()
    function rememberWorkspaceOverview(workspace, overview) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '' || overview === null || typeof overview !== 'object') return
      try {
        WORKSPACE_OVERVIEW_CACHE.delete(key)
        WORKSPACE_OVERVIEW_CACHE.set(key, overview)
        while (WORKSPACE_OVERVIEW_CACHE.size > 12) {
          const oldest = WORKSPACE_OVERVIEW_CACHE.keys().next().value
          WORKSPACE_OVERVIEW_CACHE.delete(oldest)
        }
      } catch { /* 忽略缓存异常 */ }
    }
    function peekWorkspaceOverview(workspace) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '') return null
      const hit = WORKSPACE_OVERVIEW_CACHE.get(key)
      return hit !== null && typeof hit === 'object' ? hit : null
    }
    function prefetchWorkspaceOverview(workspace) {
      const key = normalizedWorkspacePath(workspace)
      if (key === '') return
      const cached = peekWorkspaceOverview(workspace)
      if (cached !== null) return
      const running = WORKSPACE_OVERVIEW_INFLIGHT.get(key)
      if (running !== undefined) return
      let task
      try {
        task = request(`${API}/overview?workspace=${encodeURIComponent(workspace)}`, 15000)
      } catch {
        return
      }
      const guarded = Promise.resolve(task)
        .then((data) => {
          if (data !== null && typeof data === 'object') rememberWorkspaceOverview(workspace, data)
          return data
        })
        .catch(() => null)
        .finally(() => { WORKSPACE_OVERVIEW_INFLIGHT.delete(key) })
      WORKSPACE_OVERVIEW_INFLIGHT.set(key, guarded)
    }

    function normalizeAttentionRest(value) {
      const key = String(value ?? 'forever')
      return ATTENTION_REST_OPTIONS.includes(key) ? key : 'forever'
    }
    function normalizeHubViewPrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const until = Number(value.attentionSnoozeUntil)
      return {
        attentionOpen: value.attentionOpen === true,
        attentionRest: normalizeAttentionRest(value.attentionRest),
        attentionSnoozeUntil: Number.isFinite(until) && until > 0 ? until : 0,
      }
    }
    function readHubViewPrefs() {
      try {
        if (typeof localStorage === 'undefined') return normalizeHubViewPrefs(null)
        const raw = localStorage.getItem(HUB_VIEW_KEY)
        const prefs = normalizeHubViewPrefs(raw ? JSON.parse(raw) : null)
        if (prefs.attentionSnoozeUntil > 0 && prefs.attentionSnoozeUntil <= Date.now()) {
          const expired = { ...prefs, attentionSnoozeUntil: 0 }
          localStorage.setItem(HUB_VIEW_KEY, JSON.stringify(expired))
          return expired
        }
        return prefs
      } catch {
        return normalizeHubViewPrefs(null)
      }
    }
    function writeHubViewPrefs(patch) {
      const next = normalizeHubViewPrefs({ ...readHubViewPrefs(), ...(patch ?? {}) })
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_VIEW_KEY, JSON.stringify(next))
      } catch { /* 存储不可用时只在当前会话生效 */ }
      return next
    }

    /** 全局状态按钮显示方式：同一浏览器里的所有项目共享；默认固定显示「元记忆」。 */
    function useGlobalStatusDisplay() {
      const [value, setValue] = useState(() => readGlobalUiPrefs().statusDisplay)
      useEffect(() => {
        const sync = () => setValue(readGlobalUiPrefs().statusDisplay)
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        window.addEventListener(GLOBAL_UI_EVENT, sync)
        window.addEventListener('storage', sync)
        return () => {
          window.removeEventListener?.(GLOBAL_UI_EVENT, sync)
          window.removeEventListener?.('storage', sync)
        }
      }, [])
      return normalizeStatusDisplay(value)
    }

    const HEALTH_CODES = new Set([
      'duplicate_titles', 'duplicate_content', 'conflicting_values', 'no_handoff', 'handoff_too_long',
      'report_like', 'long_sections', 'long_memory', 'sensitive',
    ])

    function healthLabel(t, code, fallback = '') {
      return HEALTH_CODES.has(code) ? t(`health.code.${code}`) : (fallback || code || '')
    }

    function normalizePrefs(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      const defaultTab = ['overview', 'handoff', 'tree'].includes(value.defaultTab) ? value.defaultTab : UI_DEFAULTS.defaultTab
      const density = value.density === 'compact' ? 'compact' : 'comfortable'
      const motion = value.motion === 'reduced' ? 'reduced' : 'full'
      const accent = ['theme', 'violet', 'amber'].includes(value.accent) ? value.accent : UI_DEFAULTS.accent
      const autoRefresh = value.autoRefresh !== false
      const motionCards = value.motionCards !== false
      const motionTabs = value.motionTabs !== false
      const motionButtons = value.motionButtons !== false
      const motionLoading = value.motionLoading !== false
      const motionToast = value.motionToast !== false
      return { defaultTab, density, motion, accent, autoRefresh, motionCards, motionTabs, motionButtons, motionLoading, motionToast }
    }

    /** 项目路径的存储键归一化：统一斜杠、去尾斜杠、Windows 盘符路径转小写。 */
    function normalizedWorkspacePath(workspace) {
      let path = typeof workspace === 'string' ? workspace.trim().replace(/\\/g, '/') : ''
      if (path === '') return ''
      if (path.length > 1) path = path.replace(/\/+$/, '')
      if (/^[A-Za-z]:\//.test(path)) path = path.toLowerCase()
      return path
    }

    /** 按项目路径生成偏好存储键；没有项目路径时返回空串，只用内存默认值，不读写全局键。 */
    function prefsStorageKey(workspace) {
      return PREFS_KEY_PREFIX + normalizedWorkspacePath(workspace)
    }

    function onboardingSeen(workspace) {
      const path = normalizedWorkspacePath(workspace)
      if (path === '') return false
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(ONBOARDING_KEY_PREFIX + path) === '1'
      } catch {
        return false
      }
    }

    function markOnboardingSeen(workspace) {
      const path = normalizedWorkspacePath(workspace)
      if (path === '') return
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(ONBOARDING_KEY_PREFIX + path, '1')
      } catch { /* 存储不可用时只隐藏本次弹窗 */ }
    }

    /** 记住已经弹出过更新公告的版本；每次更新后只自动弹出一次。 */
    function readAnnouncementSeen() {
      try {
        if (typeof localStorage === 'undefined') return ''
        return String(localStorage.getItem(ANNOUNCEMENT_SEEN_KEY) ?? '')
      } catch {
        return ''
      }
    }

    function markAnnouncementSeen(version) {
      const value = String(version ?? '').trim()
      if (value === '') return
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(ANNOUNCEMENT_SEEN_KEY, value)
      } catch { /* 存储不可用时忽略 */ }
    }

    /** 弹窗按时间从旧到新展示全部公告：最新公告在最下方，打开时滚到底部，可向上滑动查看历史。 */
    function popupAnnouncements(items, current) {
      const list = Array.isArray(items) ? items.slice() : []
      const normalize = (value) => String(value ?? '').trim().replace(/^v/i, '')
      const currentIndex = list.findIndex((item) => normalize(item?.version) === normalize(current))
      if (currentIndex > 0) {
        const [latest] = list.splice(currentIndex, 1)
        list.unshift(latest)
      }
      return list.reverse()
    }

    /** 请求主面板打开指定项目的设置页；先记下意图，再通知已挂载的总控台。 */
    function requestProjectIntent(workspace, tab = 'settings') {
      const path = typeof workspace === 'string' ? workspace.trim() : ''
      if (path === '') return null
      const intent = { workspace: path, tab, nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
      pendingProjectIntent = intent
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: intent }))
        }
      } catch { /* 事件不可用时由挂载后的总控台读取 pending 意图 */ }
      return intent
    }

    function readPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key === '' || typeof localStorage === 'undefined') return { ...UI_DEFAULTS }
        const raw = localStorage.getItem(key)
        if (!raw) return { ...UI_DEFAULTS }
        return normalizePrefs(JSON.parse(raw))
      } catch {
        return { ...UI_DEFAULTS }
      }
    }

    function writePrefs(workspace, prefs) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(prefs))
      } catch { /* 存储不可用时只在当前会话生效 */ }
    }

    function clearPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      try {
        if (key !== '' && typeof localStorage !== 'undefined') localStorage.removeItem(key)
      } catch { /* 存储不可用时忽略 */ }
    }

    function useUiPrefs(workspace) {
      const key = prefsStorageKey(workspace)
      const [state, setState] = useState(() => ({ key, prefs: readPrefs(workspace) }))
      const current = state !== null && typeof state === 'object' && state.key === key ? state.prefs : readPrefs(workspace)
      useEffect(() => {
        setState((prev) => (prev !== null && typeof prev === 'object' && prev.key === key ? prev : { key, prefs: readPrefs(workspace) }))
      }, [key, workspace])
      const prefs = normalizePrefs(current)
      const updatePrefs = useCallback((patch) => {
        setState((prev) => {
          const base = prev !== null && typeof prev === 'object' && prev.key === key ? prev.prefs : readPrefs(workspace)
          const next = normalizePrefs({ ...normalizePrefs(base), ...(patch ?? {}) })
          writePrefs(workspace, next)
          return { key, prefs: next }
        })
      }, [key, workspace])
      const resetPrefs = useCallback(() => {
        clearPrefs(workspace)
        setState({ key, prefs: { ...UI_DEFAULTS } })
      }, [key, workspace])
      return [prefs, updatePrefs, resetPrefs]
    }

    function categoryOf(section) {
      const title = String(section?.title ?? '')
      for (const category of CATEGORIES) {
        if (category.re.test(title)) return category.id
      }
      return 'other'
    }

    function groupedSections(sections) {
      const buckets = new Map(CATEGORIES.map((category) => [category.id, []]))
      for (const section of Array.isArray(sections) ? sections : []) {
        const id = categoryOf(section)
        buckets.get(id).push(section)
      }
      return CATEGORIES
        .map((category) => ({ ...category, sections: buckets.get(category.id) }))
        .filter((group) => group.sections.length > 0)
    }

    function clockOf(ms) {
      try {
        const date = new Date(ms)
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      } catch {
        return ''
      }
    }

    function formatTime(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      try {
        return new Intl.DateTimeFormat(undefined, {
          year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(new Date(ms))
      } catch {
        try { return new Date(ms).toLocaleString() } catch { return '' }
      }
    }

    // 样式只用 --dsw-alias-* / --dsh-* 主题令牌（带主题回退值）；强调色可在设置里切换。
    // 动效只跟随交互与状态变化，不保留任何持续循环的装饰动画。
    const CSS = `
.fm-root{--fm-radius:14px;--fm-ease:cubic-bezier(.22,.8,.26,1);--fm-ease-out:cubic-bezier(.22,1,.36,1);
  --fm-dur-fast:.18s;--fm-dur-base:.28s;--fm-dur-slow:.46s;--fm-spring-soft:cubic-bezier(.3,1.25,.5,1);--fm-spring-pop:cubic-bezier(.34,1.56,.64,1);
  --fm-accent:var(--dsw-alias-state-business-primary,#4f6bed);
  --fm-accent-soft:rgba(79,107,237,.10);
  --fm-accent-soft:color-mix(in srgb,var(--fm-accent) 11%,transparent);
  --fm-accent-line:rgba(79,107,237,.38);
  --fm-accent-line:color-mix(in srgb,var(--fm-accent) 42%,var(--dsw-alias-border-l2,rgba(0,0,0,.14)));
  height:100%;width:100%;min-width:0;overflow:auto;box-sizing:border-box;position:relative;container:fm / inline-size;
  background:radial-gradient(1100px 360px at 50% -140px,var(--fm-accent-soft),transparent 72%),var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  padding:var(--dsh-frame-top-clearance,20px) 0 36px;font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit);
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.fm-root[data-accent="violet"]{--fm-accent:#6558d9;--fm-accent-soft:rgba(101,88,217,.11);--fm-accent-line:rgba(101,88,217,.42)}
.fm-root[data-accent="amber"]{--fm-accent:#c07a12;--fm-accent-soft:rgba(192,122,18,.12);--fm-accent-line:rgba(192,122,18,.42)}
.fm-root[data-density="compact"]{font-size:12.5px}
.fm-root[data-density="compact"] .fm-card{padding:11px 13px;margin-bottom:9px}
.fm-root[data-density="compact"] .fm-hero{padding:12px 15px;margin-bottom:10px}
.fm-root[data-density="compact"] .fm-item{padding:7px 9px}
.fm-root[data-density="compact"] .fm-pre{padding:10px 11px;line-height:1.58}
.fm-wrap{max-width:1020px;margin:0 auto;padding:0 24px}
.fm-hero{position:relative;display:flex;align-items:center;gap:13px;padding:16px 18px;border-radius:18px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 48%,var(--dsw-alias-bg-layer-2,#f6f8fa));
  margin-bottom:14px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 12px 30px -24px rgba(0,0,0,.28);
  animation:fm-rise .26s var(--fm-ease) backwards}
.fm-hero-icon{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;
  color:var(--fm-accent);background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--fm-accent-line);box-shadow:0 2px 8px rgba(0,0,0,.04);
  transition:transform .22s var(--fm-ease),border-color .2s ease}
.fm-hero:hover .fm-hero-icon{transform:translateY(-1px)}
.fm-grow{flex:1;min-width:0}
.fm-hero-actions{display:flex;align-items:center;gap:6px;flex:none}
.fm-title{margin:0;font-size:17px;font-weight:650;letter-spacing:.2px;line-height:1.35}
.fm-sub{margin:2px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.5;word-break:break-word}
.fm-hero-meta{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;margin-top:7px;min-height:22px;min-width:0}
.fm-refresh-note{display:inline-flex;align-items:center;gap:4px;min-width:0;flex:0 1 auto;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-refresh-note .fm-icon{color:var(--fm-accent);flex:none}
.fm-refresh-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-chip-status{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;font-weight:600;white-space:nowrap}
.fm-orb{position:relative;width:8px;height:8px;flex:none;border-radius:50%;box-sizing:border-box;
  background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft)}
[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="attention"] .fm-orb{background:var(--dsw-alias-label-primary,#1f2328);box-shadow:0 0 0 2px var(--dsw-alias-border-l2,rgba(0,0,0,.16))}
[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14)}
.fm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;box-sizing:border-box;
  padding:5px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12.5px;line-height:18px;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease),box-shadow .16s ease,opacity .16s ease}
.fm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));transform:translateY(-1px);box-shadow:0 2px 8px rgba(0,0,0,.07)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97);box-shadow:none}
.fm-btn:disabled{opacity:.58;cursor:default}
.fm-btn.fm-refresh{transform:none;transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.fm-btn.fm-refresh:hover:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:none;box-shadow:none}
.fm-btn.fm-refresh:hover:not(:disabled) .fm-icon-btn{transform:none}
.fm-btn.fm-refresh:disabled{opacity:1;cursor:progress}
.fm-btn-stack{display:inline-grid;align-items:center;justify-items:center;min-width:0}
.fm-btn-stack>span{grid-area:1/1;white-space:nowrap}
.fm-btn-stack>span.off{visibility:hidden}
.fm-btn.primary{border-color:transparent;background:var(--fm-accent);color:var(--dsw-alias-label-primary-foreground,#fff)}
.fm-btn.primary:hover:not(:disabled){background:var(--fm-accent);opacity:.9;border-color:transparent}
.fm-btn.ghost{border-color:transparent;background:transparent;min-height:26px;padding:2px 7px;font-size:12px;
  color:var(--dsw-alias-label-secondary,#57606a)}
.fm-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  color:var(--dsw-alias-label-primary,#1f2328);box-shadow:none}
.fm-btn.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-btn.done{background:var(--fm-accent-soft);color:var(--fm-accent);border-color:var(--fm-accent-line)}
.fm-btn.primary.done,.fm-btn.primary.done:hover:not(:disabled){background:var(--fm-accent-soft);color:var(--fm-accent);border-color:var(--fm-accent-line);opacity:1}
.fm-btn.subtle{background:transparent}
.fm-icon{display:inline-flex;align-items:center;justify-content:center;flex:none}
.fm-icon-btn{display:inline-flex;align-items:center;justify-content:center;transition:transform .28s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-spinning .fm-icon-btn{animation:fm-spin .8s linear infinite;transition:none}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:12px;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(0,0,0,.02)}
.fm-stat{border:0;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:0;
  padding:10px 14px;background:transparent;min-width:0;box-sizing:border-box;
  animation:fm-rise .24s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 35ms)}
.fm-stat:first-child{border-left:0}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-stat-top .fm-icon{opacity:.65}
.fm-stat .n{margin-top:3px;font-size:20px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:-.2px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12.5px;font-weight:600;padding-top:5px;letter-spacing:0}
.fm-health{display:flex;align-items:flex-start;gap:11px;margin-bottom:12px;padding:12px 14px;border-radius:14px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box}
.fm-health[data-tone="attention"]{border-color:var(--fm-accent-line)}
.fm-health-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-health[data-tone="ready"] .fm-health-icon{background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-health-body{min-width:0;flex:1}
.fm-health-title{font-size:13px;font-weight:650;line-height:1.45}
.fm-health-list{margin:5px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.65}
.fm-health-hint{margin-top:4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.55}
.fm-recipient{display:flex;align-items:center;gap:6px;margin-top:8px;padding:6px 9px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;line-height:1.45}
.fm-recipient .fm-icon{color:var(--fm-accent)}
.fm-health-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.fm-health-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
.fm-note{display:flex;align-items:center;gap:7px;margin-bottom:10px;padding:8px 11px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px}
.fm-tabs{position:relative;display:flex;gap:4px;margin:0 0 12px;padding:4px;border-radius:13px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-tab-ind{position:absolute;left:4px;top:4px;bottom:4px;width:var(--fm-tab-width,calc((100% - 20px) / 4));box-sizing:border-box;border-radius:9px;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 1px 4px rgba(0,0,0,.08);pointer-events:none;
  transform:translateX(calc(var(--fm-tab,0) * (100% + 3px)));transition:transform .28s var(--fm-ease)}
.fm-tab{position:relative;z-index:1;flex:1;min-width:0;min-height:31px;padding:6px 8px;border:0;border-radius:9px;background:transparent;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;
  transition:color .18s ease,transform .14s var(--fm-ease)}
.fm-tab .fm-icon{opacity:.7;transition:opacity .18s ease,color .18s ease}
.fm-tab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tab:active{transform:scale(.98)}
.fm-tab.on{color:var(--fm-accent);font-weight:650}
.fm-tab.on .fm-icon{opacity:1}
.fm-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.fm-layout.split{grid-template-columns:minmax(250px,.76fr) minmax(0,1.24fr)}
.fm-main{min-width:0}
.fm-side{min-width:0;position:sticky;top:56px;max-height:min(calc(72vh - 44px),700px);overflow:auto;box-sizing:border-box}
.fm-card{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;padding:14px 16px;
  margin-bottom:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  box-shadow:0 1px 2px rgba(0,0,0,.02);transition:border-color .18s ease,box-shadow .18s ease}
.fm-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.fm-card-title{display:flex;align-items:center;gap:7px;margin:0;font-size:13px;font-weight:650;min-width:0}
.fm-card-title .fm-icon{color:var(--fm-accent)}
.fm-card-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-detail-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-badge{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;box-sizing:border-box;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);
  font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-badge-state{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 11px}
.fm-filter{position:relative;flex:1 1 170px;min-width:120px}
.fm-filter>.fm-icon{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary,#8b949e);pointer-events:none}
.fm-filter .fm-input{padding-left:28px;padding-right:28px}
.fm-filter-clear{position:absolute;right:4px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;
  width:22px;height:22px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer}
.fm-filter-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-sel{flex:0 1 auto;max-width:100%}
.fm-input,.fm-select{height:31px;box-sizing:border-box;border-radius:9px;padding:0 9px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12px;outline:none;transition:border-color .16s ease,box-shadow .16s ease}
.fm-input{width:100%}
.fm-select{max-width:190px;padding-right:6px;cursor:pointer}
.fm-input::placeholder{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-input:focus,.fm-select:focus{border-color:var(--fm-accent-line);box-shadow:0 0 0 2px var(--fm-accent-soft)}
.fm-chips{display:flex;gap:6px;overflow-x:auto;padding:1px 0 3px;margin-bottom:9px;scrollbar-width:none}
.fm-chips::-webkit-scrollbar{display:none}
.fm-chip{display:inline-flex;align-items:center;gap:5px;flex:none;height:26px;padding:0 9px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-chip:hover{color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}
.fm-chip:active{transform:scale(.97)}
.fm-chip.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-chip-n{font-variant-numeric:tabular-nums;opacity:.72}
.fm-meta{display:flex;flex-wrap:wrap;gap:6px 10px;margin-bottom:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-pre{margin:0;padding:13px 14px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);white-space:pre-wrap;word-break:break-word;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.68;max-height:min(60vh,620px);overflow:auto}
.fm-list{display:flex;flex-direction:column;gap:4px}
.fm-outline-list{max-height:min(62vh,650px);overflow:auto;padding-right:3px;overscroll-behavior:contain}
.fm-item{position:relative;display:flex;flex-direction:column;gap:4px;width:100%;padding:9px 10px;box-sizing:border-box;
  border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;
  animation:fm-rise .22s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 16ms);
  transition:background-color .16s ease,border-color .16s ease,transform .16s var(--fm-ease)}
.fm-item:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,#f6f8fa));transform:translateX(2px)}
.fm-item:active{transform:translateX(2px) scale(.995)}
.fm-item.on{background:var(--fm-accent-soft);border-color:var(--fm-accent-line)}
.fm-item.on::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:2px;background:var(--fm-accent)}
.fm-item-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.fm-item-main{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.fm-item-title{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-item-side{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-item-arrow{display:inline-flex;transition:transform .18s var(--fm-ease)}
.fm-item:hover .fm-item-arrow{transform:translateX(2px)}
.fm-excerpt{color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:16px}
.fm-group{padding:3px 0}
.fm-group+.fm-group{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));margin-top:4px;padding-top:7px}
.fm-group-head{display:flex;align-items:center;gap:7px;width:100%;padding:5px 6px;border:0;border-radius:8px;background:transparent;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-align:left;
  transition:background-color .16s ease,color .16s ease}
.fm-group-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-group-head .fm-icon:first-child{color:var(--fm-accent)}
.fm-group-name{flex:1;min-width:0}
.fm-group-chevron{display:inline-flex;transition:transform .2s var(--fm-ease)}
.fm-group.collapsed .fm-group-chevron{transform:rotate(-90deg)}
.fm-group-items{display:flex;flex-direction:column;gap:3px;padding-top:2px}
.fm-cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px}
.fm-cat{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-radius:12px;box-sizing:border-box;text-align:left;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:inherit;font:inherit;cursor:pointer;
  transition:border-color .18s ease,transform .16s var(--fm-ease),box-shadow .18s ease,background-color .18s ease}
.fm-cat:hover{border-color:var(--fm-accent-line);transform:translateY(-2px);box-shadow:0 6px 16px -12px rgba(0,0,0,.35);background:var(--fm-accent-soft)}
.fm-cat:active{transform:translateY(0) scale(.99)}
.fm-cat-icon{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-cat-body{min-width:0;flex:1}
.fm-cat-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-cat-name{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-cat-count{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;font-variant-numeric:tabular-nums}
.fm-cat-titles{margin-top:2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
/* 概览流式轨迹：分类节点连线与底部留白流线 */
.fm-overview{position:relative;padding-bottom:64px;isolation:isolate}
.fm-overview>.fm-overview-stream{position:absolute;left:10px;right:10px;bottom:0;width:calc(100% - 20px);height:58px;z-index:0;pointer-events:none;opacity:.8;overflow:visible}
.fm-overview>*:not(.fm-overview-stream){position:relative;z-index:1}
.fm-flow-tail{fill:none;stroke:var(--fm-accent);stroke-width:1.15;stroke-linecap:round;opacity:.24;vector-effect:non-scaling-stroke;stroke-dasharray:3 11;animation:fm-stream-dash 6.4s linear infinite}
.fm-flow-tail.is-soft{stroke-width:.9;opacity:.13;stroke-dasharray:2 14;animation-duration:8.6s;animation-delay:-2.2s}
.fm-flow-tail.is-alt{stroke-dasharray:1 12;animation-duration:9.8s;animation-delay:-4.4s}
@keyframes fm-stream-dash{from{stroke-dashoffset:0}to{stroke-dashoffset:-56}}
.fm-flow-band{margin-bottom:12px;padding:10px 12px 4px;border-radius:14px;box-sizing:border-box;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 56%,var(--dsw-alias-bg-layer-2,#f6f8fa));
  box-shadow:0 1px 2px rgba(0,0,0,.02)}
.fm-flow-band-head{display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;margin-bottom:2px}
.fm-flow-band-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-flow-band-title .fm-icon{color:var(--fm-accent)}
.fm-flow-band-hint{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.4}
.fm-flow-band-scroll{overflow-x:auto;overflow-y:hidden;scrollbar-width:none;margin:0 -4px;padding:0 4px}
.fm-flow-band-scroll::-webkit-scrollbar{display:none}
.fm-flow-stage{position:relative;height:92px;min-width:100%}
.fm-flow-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.fm-flow-base{fill:none;stroke:var(--fm-accent);stroke-width:1.1;opacity:.18;vector-effect:non-scaling-stroke;stroke-linecap:round}
.fm-flow-base.is-soft{stroke-width:.85;opacity:.1}
.fm-flow-pulse{fill:none;stroke:var(--fm-accent);stroke-width:1.5;opacity:.5;vector-effect:non-scaling-stroke;stroke-linecap:round;
  stroke-dasharray:6 28;animation:fm-stream-dash 5.2s linear infinite}
.fm-flow-pulse.is-slow{stroke-width:1.1;opacity:.26;stroke-dasharray:3 24;animation-duration:7.6s;animation-delay:-2.4s}
.fm-flow-dot{fill:var(--fm-accent);opacity:.62;filter:drop-shadow(0 0 4px var(--fm-accent-soft))}
.fm-flow-node{position:absolute;transform:translate(-50%,-14px);display:flex;flex-direction:column;align-items:center;gap:4px;padding:0;border:0;border-radius:9px;
  background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;cursor:pointer;
  transition:transform .2s var(--fm-spring),color .16s ease}
.fm-flow-node:hover,.fm-flow-node:focus-visible{color:var(--fm-accent);transform:translate(-50%,-16px)}
.fm-flow-node:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-flow-node-dot{position:relative;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--fm-accent-line);color:var(--fm-accent);
  box-shadow:0 0 0 3px var(--fm-accent-soft);transition:box-shadow .2s ease,transform .2s var(--fm-spring)}
.fm-flow-node:hover .fm-flow-node-dot{box-shadow:0 0 0 5px var(--fm-accent-soft);transform:scale(1.06)}
.fm-flow-node-count{position:absolute;top:-6px;right:-7px;min-width:15px;height:15px;padding:0 3px;display:grid;place-items:center;box-sizing:border-box;
  border-radius:999px;background:var(--fm-accent);color:#fff;font-size:9.5px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums}
.fm-flow-node-label{max-width:88px;font-size:10.5px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-flow-band.is-static .fm-flow-pulse,.fm-overview-stream.is-static .fm-flow-tail{animation:none}
.fm-project .fm-item-main{gap:8px;min-width:0}
.fm-project .fm-item-title{flex:1;font-weight:650}
.fm-project .fm-item-side{gap:4px}
.fm-project-path{padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-project-meta{display:flex;flex-wrap:wrap;gap:2px 8px;padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-project-meta>span{position:relative}
.fm-project-meta>span+span::before{content:'·';position:absolute;left:-5px;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.6}
.fm-project-issue{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-project-open{color:var(--fm-accent);font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:2px}
.fm-prefs-scope{margin-top:5px;display:flex;flex-wrap:wrap;gap:3px 5px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-prefs-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.fm-scene-desc{margin-top:6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-set-warn{color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-set-row.fm-set-row-col{flex-direction:column;align-items:stretch;gap:8px}
.fm-set-row.fm-set-row-col>.fm-seg{align-self:flex-start;max-width:100%}
.fm-textarea{width:100%;min-height:56px;box-sizing:border-box;resize:vertical;font:inherit;font-size:12px;line-height:1.5}
.fm-scene-custom-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
.fm-rule-group{padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-rule-group:first-of-type{border-top:0;padding-top:2px}
.fm-rule-head{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.fm-rule-scope{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-rule-state{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:5px;padding:0 5px;line-height:16px}
.fm-rule-state.off{opacity:.72}
.fm-rule-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-rule-body{margin-top:5px}
.fm-rule-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-rule-details{margin-top:5px}
.fm-rule-details>summary{cursor:pointer;font-size:11.5px;color:var(--fm-accent);font-weight:600;width:max-content}
.fm-rule-pre{margin:6px 0 0;padding:8px 9px;max-height:180px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-l2,transparent);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-queue{border-color:var(--fm-accent-line)}
.fm-queue-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-queue-row:first-of-type{border-top:0;padding-top:2px}
.fm-queue-main{min-width:0;flex:1;background:transparent;border:0;padding:0;text-align:left;color:inherit;font:inherit;cursor:pointer}
.fm-queue-name{font-size:12.5px;font-weight:650;display:flex;align-items:center;gap:6px}
.fm-queue-name .fm-icon{color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .16s var(--fm-ease)}
.fm-queue-main:hover .fm-queue-name .fm-icon{transform:translateX(2px)}
.fm-queue-issues{margin-top:2px;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px}
.fm-empty{display:flex;flex-direction:column;align-items:center;gap:7px;padding:30px 16px;text-align:center;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-empty-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;margin-bottom:2px;
  background:var(--fm-accent-soft);border:1px solid var(--fm-accent-line);color:var(--fm-accent)}
.fm-empty-title{font-size:13px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-empty-hint{max-width:440px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-empty .fm-btn{margin-top:6px}
.fm-empty-guide{display:flex;flex-direction:column;align-items:center;gap:5px;padding:0 16px 16px;text-align:center}
.fm-empty-guide-hint{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-error{display:flex;align-items:center;justify-content:space-between;gap:10px;
  border-color:var(--dsw-alias-state-error-primary,#cf222e);color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-error-text{display:inline-flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere}
.fm-detail-actions{display:flex;align-items:center;gap:4px;flex:none}
.fm-detail-back{display:none}
.fm-skeleton{display:block;width:100%;height:12px;border-radius:6px;
  background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#f6f8fa) 25%,var(--dsw-alias-bg-layer-1,#fff) 37%,var(--dsw-alias-bg-layer-2,#f6f8fa) 63%);
  background-size:400% 100%;animation:fm-shimmer 1.3s ease infinite}
.fm-skeleton.block{height:76px;border-radius:12px;margin-bottom:12px}
.fm-skel-lines{display:flex;flex-direction:column;gap:8px}
.fm-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 12px;padding:8px 0 0;text-align:center;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-foot-hint{min-width:0}
.fm-foot-top{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;font-weight:550;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-foot-top:hover{background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-foot-top:active{transform:translateY(1px)}
.fm-foot-top:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-root[data-motion-buttons="off"] .fm-foot-top{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-foot-top:active{transform:none!important}
.fm-toast{position:fixed;left:50%;bottom:28px;z-index:30;transform:translateX(-50%);display:inline-flex;align-items:center;gap:7px;
  max-width:min(86vw,520px);padding:7px 14px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);
  animation:fm-pop .2s var(--fm-ease) backwards}
.fm-toast .fm-icon{color:var(--fm-accent)}
.fm-toast.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-toast.bad .fm-icon{color:currentColor}
.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-detail.fm-anim{animation:fm-pop .22s var(--fm-ease) backwards}
.fm-settings .fm-card-head{margin-bottom:4px}
.fm-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-set-row:first-of-type{border-top:0}
.fm-set-info{min-width:0;flex:1}
.fm-set-label{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-set-hint{margin-top:1px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-set-group{margin:8px 0 0;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-set-group-hint{margin:2px 0 2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-seg{display:inline-flex;flex:none;padding:3px;gap:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-seg button{min-height:25px;padding:3px 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-seg button:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-seg button:active{transform:scale(.97)}
.fm-seg button.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.fm-switch{position:relative;flex:none;width:38px;height:22px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);cursor:pointer;transition:background-color .18s ease,border-color .18s ease}
.fm-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  box-shadow:0 1px 2px rgba(0,0,0,.12);transition:transform .2s var(--fm-ease),background-color .18s ease}
.fm-switch[aria-checked="true"]{background:var(--fm-accent);border-color:var(--fm-accent)}
.fm-switch[aria-checked="true"]::after{transform:translateX(16px);border-color:transparent}
.fm-switch:disabled{opacity:.45;cursor:not-allowed}
.fm-switch:disabled::after{opacity:.8}
.fm-budget{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px}
.fm-num{width:84px;text-align:right;font-variant-numeric:tabular-nums}
.fm-budget-unit{color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-preset-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}
.fm-preset{height:24px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;cursor:pointer;
  font-variant-numeric:tabular-nums;transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-preset:hover:not(:disabled){color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--fm-accent-line)}
.fm-preset.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-preset:disabled,.fm-num:disabled{opacity:.55;cursor:not-allowed}
.fm-set-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:2px 0 6px}
.fm-setting-msg{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.5;margin-top:4px}
.fm-setting-msg.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
/* 全局设置：更新与公告栏 */
.fm-update-version{font-variant-numeric:tabular-nums}
.fm-update-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0 12px}
.fm-update-state.ok,.fm-update-install-state.ok{color:var(--fm-accent)}
.fm-update-state.bad,.fm-update-install-state.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-update-install-state.warn{color:var(--dsw-alias-state-warning-primary,#9a6700)}
.fm-update-command{margin:0;padding:8px 10px;overflow-x:auto;border:1px solid var(--dsw-alias-border-secondary,rgba(0,0,0,.12));border-radius:8px;background:var(--dsw-alias-bg-secondary,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;line-height:1.55;white-space:pre;user-select:text}
.fm-update-command-wrap{display:flex;align-items:flex-start;gap:6px;margin-top:6px;max-width:100%}
.fm-update-command-wrap .fm-update-command{flex:1 1 auto;min-width:0}
.fm-update-command-copy{flex:none;min-height:28px;padding:0 8px;font-size:11.5px;gap:4px}
.fm-update-progress{position:relative;width:min(100%,320px);height:5px;margin-top:7px;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-update-progress-bar{display:block;height:100%;min-width:8px;border-radius:inherit;background:linear-gradient(90deg,color-mix(in srgb,var(--fm-accent) 82%,#fff),var(--fm-accent));transition:width .28s var(--fm-ease,ease)}
.fm-update-progress.is-indeterminate .fm-update-progress-bar{width:38%;animation:fm-update-progress-slide 1.15s ease-in-out infinite}
.fm-update-progress-detail{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8b949e)}
@keyframes fm-update-progress-slide{0%{transform:translateX(-110%)}100%{transform:translateX(280%)}}
.fm-update-refresh-now{min-height:28px;padding:0 10px;font-size:12px;gap:4px}
.fm-update-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;flex:none}
.fm-update-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
.fm-update-last{font-variant-numeric:tabular-nums}
.fm-update-auto-row{padding:10px 0 12px}
.fm-update-auto-row .fm-select-wrap{flex:none}
.fm-update-auto-row .fm-select{min-width:168px;max-width:190px}
.fm-update-link{text-decoration:none}
.fm-announce-collapse{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),opacity .22s ease}
.fm-announce-collapse[data-open="false"]{grid-template-rows:0fr;opacity:0;pointer-events:none}
.fm-announce-collapse-inner{min-height:0;overflow:hidden}
.fm-announce-list{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-announce-collapse[data-open="false"] .fm-announce-list{visibility:hidden;transition:visibility 0s linear .34s}
.fm-announce-collapse[data-open="true"] .fm-announce-list{visibility:visible;transition:visibility 0s linear 0s}
.fm-announce-item{padding:10px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));animation:fm-rise .22s var(--fm-ease) backwards}
.fm-announce-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.fm-announce-title{font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}
.fm-announce-meta{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:10.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-announce-body{margin-top:4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.fm-announce-para{margin:0}
.fm-announce-para+.fm-announce-para,.fm-announce-para+.fm-announce-points,.fm-announce-points+.fm-announce-para,.fm-announce-points+.fm-announce-points{margin-top:5px}
.fm-announce-points{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.fm-announce-points>li{position:relative;padding-left:11px}
.fm-announce-points>li::before{content:"";position:absolute;left:1px;top:.66em;width:4px;height:4px;border-radius:50%;background:var(--fm-accent);opacity:.72}
.fm-announce-lead{color:var(--dsw-alias-label-primary,#1f2328);font-weight:650}
.fm-updates .fm-announce-item[data-current="true"]{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent-soft) 42%,var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-announce-count{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums}
.fm-announce-empty{padding:6px 0;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-announce-empty.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-habit-line{display:flex;align-items:center;gap:7px;margin-top:8px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.5}
.fm-habit-line .fm-icon{color:var(--fm-accent);flex:none}
.fm-swatches{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.fm-swatch{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:9px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-swatch:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-swatch.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-swatch-dot{width:10px;height:10px;border-radius:50%;background:var(--sw,var(--dsw-alias-state-business-primary,#4f6bed));box-shadow:0 0 0 1px rgba(0,0,0,.08) inset}
.fm-swatch[data-swatch="violet"] .fm-swatch-dot{--sw:#6558d9}
.fm-swatch[data-swatch="amber"] .fm-swatch-dot{--sw:#c07a12}
.fm-status-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.fm-status-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-size:12px}
.fm-status-value{display:inline-flex;align-items:center;gap:5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-status-value .fm-icon{color:var(--fm-accent)}
.fm-status-value.off{color:var(--dsw-alias-label-tertiary,#8b949e);font-weight:500}
.fm-status-value.off .fm-icon{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-path-box{display:flex;align-items:center;gap:8px;margin-top:7px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-path-text{min-width:0;flex:1;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.fm-settings-foot{display:flex;justify-content:flex-end;padding:2px 0 6px}
.fm-btn:focus-visible,.fm-tab:focus-visible,.fm-item:focus-visible,.fm-chip:focus-visible,.fm-cat:focus-visible,
.fm-group-head:focus-visible,.fm-seg button:focus-visible,.fm-switch:focus-visible,.fm-swatch:focus-visible,.fm-queue-main:focus-visible{
  outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:8px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease)}
.fm-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.16));transform:translateY(-1px)}
.fm-hbtn:active{transform:scale(.97)}
.fm-hbtn:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn-wrap{position:relative;display:inline-flex;align-items:center}
.fm-project-off{border-color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-badge-off{border-color:var(--dsw-alias-state-error-primary,#b42318);color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-onboard{position:absolute;top:calc(100% + 8px);right:0;z-index:1200;width:min(292px,calc(100vw - 24px));padding:12px 13px;border-radius:12px;
  background:var(--dsw-alias-bg-layer-2,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  box-shadow:0 10px 28px rgba(0,0,0,.16);text-align:left;white-space:normal;color:var(--dsw-alias-label-primary,#1f2328);
  animation:fm-pop .18s ease}
.fm-onboard-title{font-size:13px;font-weight:650;line-height:1.4}
.fm-onboard-text{margin-top:5px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-onboard-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:10px}
.fm-onboard-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
@keyframes fm-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes fm-pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}
@keyframes fm-spin{to{transform:rotate(360deg)}}
@keyframes fm-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
.fm-root[data-motion="reduced"] *,.fm-root[data-motion="reduced"] *::before,.fm-root[data-motion="reduced"] *::after{animation:none!important;transition:none!important}
.fm-root[data-motion-cards="off"] .fm-anim,.fm-root[data-motion-cards="off"] .fm-hero,.fm-root[data-motion-cards="off"] .fm-stat{animation:none!important}
.fm-root[data-motion-tabs="off"] .fm-tab-ind{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn,.fm-root[data-motion-buttons="off"] .fm-tab,.fm-root[data-motion-buttons="off"] .fm-item,
.fm-root[data-motion-buttons="off"] .fm-chip,.fm-root[data-motion-buttons="off"] .fm-cat,.fm-root[data-motion-buttons="off"] .fm-seg button,
.fm-root[data-motion-buttons="off"] .fm-switch,.fm-root[data-motion-buttons="off"] .fm-switch::after,.fm-root[data-motion-buttons="off"] .fm-swatch,
.fm-root[data-motion-buttons="off"] .fm-icon-btn,.fm-root[data-motion-buttons="off"] .fm-item-arrow,.fm-root[data-motion-buttons="off"] .fm-group-chevron{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn:hover:not(:disabled),.fm-root[data-motion-buttons="off"] .fm-item:hover,
.fm-root[data-motion-buttons="off"] .fm-cat:hover,.fm-root[data-motion-buttons="off"] .fm-btn:active:not(:disabled){transform:none!important}
.fm-root[data-motion-loading="off"] .fm-spinning .fm-icon-btn,.fm-root[data-motion-loading="off"] .fm-skeleton{animation:none!important}
.fm-root[data-motion-toast="off"] .fm-toast{animation:none!important}
@media (prefers-reduced-motion:reduce){.fm-root *,.fm-hbtn,.fm-hbtn *{animation:none!important;transition:none!important}}
@container fm (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:0}
  .fm-stat:nth-child(n+3){border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-layout.split{grid-template-columns:minmax(0,1fr)}
  .fm-side{position:static;max-height:none}
  .fm-layout.split.has-detail .fm-main{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;justify-content:flex-end;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-update-row{flex-direction:column;align-items:flex-start}
  .fm-update-actions{justify-content:flex-start}
  .fm-seg,.fm-swatches{align-self:stretch}
  .fm-seg{width:100%}
  .fm-seg button{flex:1}
  .fm-swatches{justify-content:flex-start}
  .fm-status-grid{grid-template-columns:minmax(0,1fr)}
  .fm-budget{justify-content:flex-start;align-self:stretch}
  .fm-num{flex:1;min-width:0;width:auto}
  .fm-set-actions{justify-content:flex-start}
  .fm-overview{padding-bottom:48px}
  .fm-overview>.fm-overview-stream{height:42px}
  .fm-flow-band{padding:9px 10px 2px}
}
@container fm (max-width:420px){
  .fm-wrap{padding:0 12px}
  .fm-stat{padding:9px 11px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11.5px;padding-top:4px}
  .fm-hero-icon{width:36px;height:36px;border-radius:11px}
  .fm-title{font-size:16px}
  .fm-sub{font-size:11.5px}
  .fm-card{padding:12px 12px}
  .fm-tab{font-size:12px;padding:6px 4px;gap:4px}
  .fm-cat-grid{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-detail-back{display:inline-flex}
}
/* 求 Star 卡片：轻量暖色渐变，不抢主设置区层级 */
.fm-star-card{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:13px 14px;border-color:rgba(230,161,92,.2);background:linear-gradient(135deg,rgba(230,161,92,.075),var(--dsw-alias-bg-layer-1,#fff) 54%,rgba(178,134,255,.045))}
.fm-star-main{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 190px}
.fm-star-icon{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(230,161,92,.13);color:#e6a15c;flex:none}
.fm-star-copy{min-width:0}
.fm-star-title{font-size:12.5px;font-weight:650;line-height:1.4;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}
.fm-star-desc{margin-top:3px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-star-btn{flex:none;min-height:28px;padding:0 11px;font-size:12px;text-decoration:none;white-space:nowrap}
@media (max-width:520px){
  .fm-star-card{padding:12px 12px}
  .fm-star-btn{width:100%}
}
/* 赞赏支持：默认折叠的一行，展开后是低饱和暖色卡片，不打扰主设置区 */
.fm-support{margin:2px 2px 6px}
.fm-support-summary{display:flex;align-items:center;justify-content:center;gap:6px;width:max-content;max-width:100%;margin:0 auto;padding:8px 12px;border-radius:999px;cursor:pointer;list-style:none;user-select:none;font-size:12px;line-height:1;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.82;transition:opacity .16s ease,color .16s ease,background .16s ease}
.fm-support-summary::-webkit-details-marker{display:none}
.fm-support-summary:hover{opacity:1;color:var(--dsw-alias-label-secondary,#c9d1d9);background:rgba(230,161,92,.07)}
.fm-support-summary:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#5aa7ff);outline-offset:2px}
.fm-support-heart{display:inline-flex;color:#e6a15c}
.fm-support-arrow{display:inline-flex;opacity:.65;transition:transform .18s ease}
.fm-support[open] .fm-support-arrow{transform:rotate(90deg)}
.fm-support[open] .fm-support-panel{animation:fm-rise .22s cubic-bezier(.2,.7,.2,1)}
.fm-support-panel{position:relative;display:flex;align-items:center;gap:16px;margin-top:8px;padding:14px 16px;border-radius:14px;border:1px solid rgba(230,161,92,.24);background:linear-gradient(135deg,rgba(230,161,92,.09),rgba(178,134,255,.055) 56%,rgba(86,190,255,.05));box-shadow:inset 0 1px 0 rgba(255,255,255,.04);overflow:hidden}
.fm-support-glow{position:absolute;right:-52px;top:-78px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,rgba(230,161,92,.2),rgba(230,161,92,0) 70%);pointer-events:none}
.fm-support-text{position:relative;flex:1;min-width:0}
.fm-support-title{font-size:13px;font-weight:600;letter-spacing:.01em;color:var(--dsw-alias-label-primary,#e6edf3)}
.fm-support-desc{margin-top:5px;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-support-qrs{position:relative;flex:0 0 auto;display:flex;align-items:flex-start;gap:10px}
.fm-support-qr-box{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 6px 5px;border-radius:12px;background:#fff;box-shadow:0 8px 22px rgba(0,0,0,.22)}
.fm-support-qr{display:block;width:112px;height:112px;object-fit:contain;border-radius:6px;background:#fff}
.fm-support-qr-empty{display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box;border:1px dashed #c8ced8;color:#6b7280;font-size:11px;text-align:center;line-height:1.5}
.fm-support-qr-cap{display:flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.1;font-weight:500;color:#4b5563;letter-spacing:.04em}
.fm-support-qr-dot{display:inline-block;width:6px;height:6px;border-radius:50%}
.fm-support-qr-dot-wechat{background:#07c160}
.fm-support-qr-dot-alipay{background:#1677ff}
@media (max-width:520px){
  .fm-support-panel{flex-direction:column;align-items:stretch}
  .fm-support-qrs{align-self:center}
}
/* 右上角元记忆菜单与状态圆点 */
.fm-hbtn{gap:6px;padding:0 8px 0 9px}
.fm-hbtn-chevron{display:inline-flex;opacity:.6;transition:transform .18s cubic-bezier(.2,.8,.2,1)}
.fm-hbtn[aria-expanded="true"] .fm-hbtn-chevron{transform:rotate(180deg);opacity:.9}
.fm-hbtn-dot{transition:background-color .18s ease,box-shadow .18s ease,border-color .18s ease}
.fm-hbtn-dot[data-state="empty"],.fm-hbtn-dot[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hbtn-dot[data-state="ready"]{background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn-dot[data-state="writing"]{width:9px;height:9px;background:transparent;border:2px solid rgba(217,119,6,.24);border-top-color:#d97706;animation:fm-spin .72s linear infinite}
.fm-hbtn-dot[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px rgba(79,107,237,.16)}
.fm-hbtn-dot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 3px rgba(207,34,46,.12)}
.fm-hmenu{position:fixed;z-index:1200;box-sizing:border-box;width:262px;padding:6px;border-radius:14px;
  background:var(--dsw-alias-bg-layer-2,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  box-shadow:0 14px 38px rgba(0,0,0,.16),0 2px 8px rgba(0,0,0,.06);text-align:left;white-space:normal;
  color:var(--dsw-alias-label-primary,#1f2328);transform-origin:top right;opacity:0;transform:translateY(-6px) scale(.965);
  transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1);pointer-events:none}
.fm-hmenu[data-open="true"]{opacity:1;transform:translateY(0) scale(1);pointer-events:auto}
.fm-hmenu[data-open="closing"]{opacity:0;transform:translateY(-4px) scale(.975);transition-duration:.12s;pointer-events:none}
.fm-hmenu-status{display:flex;align-items:flex-start;gap:8px;padding:8px 9px 7px;font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hmenu-status-dot{width:7px;height:7px;flex:none;margin-top:4px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hmenu-status-dot[data-state="empty"],.fm-hmenu-status-dot[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hmenu-status-dot[data-state="writing"]{background:#d97706;box-shadow:0 0 0 3px rgba(217,119,6,.14)}
.fm-hmenu-status-dot[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hmenu-status-dot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-hmenu-status-text{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fm-hmenu-sep{height:1px;margin:3px 5px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-hmenu-item{display:flex;align-items:center;gap:9px;width:100%;min-height:34px;padding:7px 9px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12.5px;line-height:1.35;text-align:left;cursor:pointer;transition:background-color .14s ease,color .14s ease,transform .12s var(--fm-ease)}
.fm-hmenu-item:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.fm-hmenu-item:active:not(:disabled){transform:scale(.985)}
.fm-hmenu-item:disabled{opacity:.45;cursor:not-allowed}
.fm-hmenu-item .fm-icon{flex:none;opacity:.78}
.fm-hmenu-item-label{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-hmenu-item-sub{display:block;margin-top:1px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:normal;line-height:1.35}
.fm-hmenu-tidy{margin:4px 4px 3px;padding:8px 9px;border-radius:10px;background:rgba(217,119,6,.06);border:1px solid rgba(217,119,6,.16)}
.fm-hmenu-tidy-row{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hmenu-tidy-row .fm-icon{color:#b45309;flex:none}
.fm-hmenu-tidy-btn{margin-top:6px;width:100%;justify-content:center;min-height:28px;padding:0 9px;font-size:11.5px}
.fm-hmenu-form{display:flex;gap:6px;padding:4px 4px 2px}
.fm-hmenu-input{min-width:0;flex:1;height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12px;outline:none}
.fm-hmenu-input:focus{border-color:var(--fm-accent,#4f6bed);box-shadow:0 0 0 2px rgba(79,107,237,.12)}
.fm-hmenu-submit{height:30px;padding:0 9px;border:0;border-radius:8px;background:var(--fm-accent,#4f6bed);color:#fff;font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.fm-hmenu-submit:hover{filter:brightness(1.05)}
.fm-hmenu-copied{padding:5px 9px 6px;font-size:11px;color:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn:focus-visible,.fm-hmenu-item:focus-visible,.fm-hmenu-submit:focus-visible{outline:2px solid var(--fm-accent,#4f6bed);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.fm-hmenu,.fm-hbtn-chevron{transition:none!important}.fm-hmenu{transform:none!important}}
/* === 1.2.1 外观与动效升级：原风格精修、状态按钮、Q 弹提示 === */
.fm-root{--fm-spring:cubic-bezier(.2,1.16,.3,1)}
.fm-root ::-webkit-scrollbar{width:8px;height:8px}
.fm-root ::-webkit-scrollbar-thumb{border-radius:999px;border:2px solid transparent;background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 28%,transparent);background-clip:padding-box}
.fm-root ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 46%,transparent);background-clip:padding-box}
.fm-wrap{max-width:1060px;padding:0 26px}
.fm-hero{padding:19px 20px;border-radius:20px;gap:14px;overflow:hidden;isolation:isolate;margin-bottom:14px;
  background:radial-gradient(120% 160% at 100% 0%,var(--fm-accent-soft),transparent 46%),linear-gradient(135deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f6f8fa) 88%);
  border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 1px 2px rgba(0,0,0,.025),0 22px 48px -36px rgba(0,0,0,.46)}
.fm-hero::before{content:'';position:absolute;inset:0 0 auto 0;height:2px;pointer-events:none;
  background:linear-gradient(90deg,transparent,var(--fm-accent) 22%,transparent 72%);opacity:.58}
.fm-hero::after{content:'';position:absolute;right:-52px;top:-74px;width:190px;height:190px;border-radius:50%;pointer-events:none;z-index:-1;
  background:radial-gradient(circle,var(--fm-accent-soft),transparent 68%)}
.fm-hero-icon{width:46px;height:46px;border-radius:14px;background:linear-gradient(145deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 78%);
  box-shadow:0 8px 20px -12px var(--fm-accent),inset 0 1px 0 rgba(255,255,255,.2);
  transition:transform .26s var(--fm-spring),border-color .2s ease}
.fm-hero:hover .fm-hero-icon{transform:translateY(-2px) rotate(-2deg)}
.fm-title{font-size:19px;font-weight:700;letter-spacing:.15px}
.fm-sub{margin-top:3px;font-size:12.5px;max-width:68ch}
.fm-hero-meta{gap:6px 8px;flex-wrap:wrap}
.fm-chip-status{height:24px;padding:0 9px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 86%,transparent);box-shadow:0 1px 2px rgba(0,0,0,.03)}
.fm-chip-tone{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px 0 9px;border-radius:999px;white-space:nowrap;
  border:1px solid rgba(217,154,43,.26);background:rgba(217,154,43,.09);color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;font-weight:600}
.fm-chip-tone>.fm-icon{color:#b7791f;flex:none}
.fm-chip-tone-n{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;border-radius:999px;
  background:rgba(217,154,43,.16);font-size:10.5px;font-variant-numeric:tabular-nums}
.fm-path-chip{display:inline-flex;align-items:center;gap:5px;max-width:min(46ch,52vw);height:24px;padding:0 9px;border-radius:8px;min-width:0;box-sizing:border-box;appearance:none;font:inherit;text-align:left;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 72%,transparent);
  color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;
  transition:border-color .18s ease,background-color .18s ease,color .18s ease,transform .2s var(--fm-spring),box-shadow .18s ease}
.fm-path-chip:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-path-chip:active{transform:scale(.985)}
.fm-path-chip:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-path-chip[data-copied="true"],.fm-path-chip[data-copied="true"]:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-path-chip[data-copied="true"] .fm-icon{opacity:1}
.fm-root[data-motion-buttons="off"] .fm-path-chip{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-path-chip:active{transform:none!important}
.fm-path-chip .fm-icon{flex:none;opacity:.8}
.fm-path-chip-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px;overflow:visible;border:0;border-radius:0;background:transparent;box-shadow:none}
.fm-stat{display:flex;align-items:center;gap:11px;min-width:0;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;cursor:default;
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f6f8fa));
  box-shadow:0 1px 2px rgba(0,0,0,.02),0 12px 28px -26px rgba(0,0,0,.36);
  transition:transform .22s var(--fm-spring),border-color .2s ease,box-shadow .22s ease}
.fm-stat:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--fm-accent) 28%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 2px 4px rgba(0,0,0,.025),0 18px 34px -26px rgba(0,0,0,.4)}
.fm-stat-icon{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;background:var(--fm-accent-soft);color:var(--fm-accent);
  border:1px solid color-mix(in srgb,var(--fm-accent) 16%,transparent)}
.fm-stat[data-tone="ready"] .fm-stat-icon{background:rgba(48,164,108,.12);color:#2c9a68;border-color:rgba(48,164,108,.16)}
.fm-stat[data-tone="attention"] .fm-stat-icon{background:rgba(217,154,43,.13);color:#b7791f;border-color:rgba(217,154,43,.2)}
.fm-stat[data-tone="muted"] .fm-stat-icon{background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 11%,transparent);color:var(--dsw-alias-label-secondary,#57606a);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-stat-body{display:flex;flex-direction:column;min-width:0;flex:1;gap:2px}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:4px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;font-weight:600;letter-spacing:.02em;line-height:1.4}
.fm-stat .n{font-size:21px;line-height:1.18;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12px;font-weight:600}
.fm-card{padding:16px 17px;margin-bottom:12px;border-radius:16px;background:var(--dsw-alias-bg-layer-1,#fff);
  border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-shadow:0 1px 2px rgba(0,0,0,.02),0 14px 34px -30px rgba(0,0,0,.36);
  transition:border-color .2s ease,box-shadow .22s ease}
.fm-card:hover{border-color:color-mix(in srgb,var(--fm-accent) 17%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 1px 2px rgba(0,0,0,.025),0 18px 38px -30px rgba(0,0,0,.4)}
.fm-card-head{align-items:flex-start;gap:10px;margin-bottom:10px}
.fm-card-title{font-size:13.5px;gap:8px;font-weight:700;letter-spacing:.01em}
.fm-card-title .fm-icon{width:26px;height:26px;padding:6px;box-sizing:border-box;border-radius:8px;background:var(--fm-accent-soft);color:var(--fm-accent);flex:none}
.fm-card-sub{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-card-head>.fm-badge,.fm-card-head>.fm-btn{flex:none;margin-top:1px}
.fm-tabs{gap:3px;padding:4px;margin-bottom:13px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 90%,var(--dsw-alias-bg-base,#fff));box-shadow:inset 0 1px 2px rgba(0,0,0,.035)}
.fm-tab-ind{top:4px;bottom:4px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 2px 8px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04);transition:transform .36s var(--fm-spring)}
.fm-tab{min-height:34px;padding:6px 10px;font-size:12.5px;font-weight:550;gap:6px;border-radius:10px}
.fm-tab.on{font-weight:650}
.fm-projects-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:2px 3px 2px 1px;max-height:min(70vh,720px);overflow:auto}
.fm-projects-grid>.fm-project{display:flex;flex-direction:column;align-items:stretch;gap:4px;width:100%;padding:12px 13px 11px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,var(--dsw-alias-bg-layer-1,#fff)));
  box-shadow:0 1px 2px rgba(0,0,0,.015);animation:fm-rise .3s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*16ms);
  transition:transform .22s var(--fm-spring),border-color .18s ease,box-shadow .22s ease,background-color .18s ease}
.fm-projects-grid>.fm-project:hover{transform:translateY(-2px);border-color:var(--fm-accent-line);box-shadow:0 12px 26px -20px rgba(0,0,0,.48);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-projects-grid>.fm-project:active{transform:translateY(0) scale(.994)}
.fm-projects-grid>.fm-project[data-state="attention"]{border-color:rgba(217,154,43,.32);background:linear-gradient(155deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 52%)}
.fm-projects-grid>.fm-project .fm-item-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%}
.fm-projects-grid>.fm-project .fm-item-main{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;flex:1}
.fm-projects-grid>.fm-project .fm-item-title{font-size:13px;font-weight:650;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
.fm-projects-grid>.fm-project .fm-item-side{display:inline-flex;align-items:center;gap:4px;flex:none;margin-top:1px}
.fm-projects-grid>.fm-project .fm-project-open{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-projects-grid>.fm-project .fm-item-arrow{opacity:.5;transition:transform .22s var(--fm-spring),opacity .18s ease}
.fm-projects-grid>.fm-project:hover .fm-item-arrow{transform:translateX(2px);opacity:1}
.fm-projects-grid>.fm-project .fm-project-path{display:block;padding:0 0 0 15px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-projects-grid>.fm-project .fm-project-meta{display:flex;flex-wrap:wrap;gap:3px 8px;padding:2px 0 0 15px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-projects-grid>.fm-project .fm-project-issue{padding:1px 5px;border-radius:5px;background:rgba(217,154,43,.12);color:var(--dsw-alias-label-primary,#1f2328);font-weight:550}
.fm-projects-grid>.fm-project[data-state="ready"] .fm-orb{background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-projects-grid>.fm-project[data-state="attention"] .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18);border:0}
.fm-projects-grid>.fm-project[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project[data-state="disabled"] .fm-orb,.fm-projects-grid>.fm-project[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14);border:0}
.fm-chip-status .fm-orb{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-root[data-state="attention"] .fm-chip-status .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18)}
.fm-root[data-state="empty"] .fm-chip-status .fm-orb,.fm-root[data-state="disabled"] .fm-chip-status .fm-orb{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root[data-state="missing"] .fm-chip-status .fm-orb{background:transparent;box-shadow:none;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root[data-state="error"] .fm-chip-status .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14)}
.fm-queue{border-color:rgba(217,154,43,.28);background:linear-gradient(135deg,rgba(217,154,43,.07),var(--dsw-alias-bg-layer-1,#fff) 46%)}
.fm-queue .fm-card-title .fm-icon{background:rgba(217,154,43,.14);color:#b7791f}
.fm-queue-main{padding:7px 8px;margin:0;border-radius:10px;transition:background-color .16s ease,transform .2s var(--fm-spring)}
.fm-queue-main:hover{background:rgba(217,154,43,.09);transform:translateX(2px)}
.fm-settings{display:flex;flex-direction:column}
.fm-settings-grid{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:14px;align-items:start;margin-bottom:12px}
.fm-settings-col{min-width:0;display:flex;flex-direction:column;gap:12px}
.fm-settings-col>.fm-card{margin-bottom:0}
/* 项目设置：双栏瀑布按内容高度自动平衡，窗口变化时由浏览器重新分栏，减少底部空白 */
.fm-settings-masonry{column-count:2;column-gap:14px;margin-bottom:12px}
.fm-settings-masonry>.fm-card{display:inline-block;width:100%;margin:0 0 12px;box-sizing:border-box;break-inside:avoid;-webkit-column-break-inside:avoid;page-break-inside:avoid;vertical-align:top}
.fm-settings .fm-card-head{margin-bottom:8px}
.fm-set-row{padding:12px 0;gap:18px}
.fm-set-label{font-size:12.5px;font-weight:650}
.fm-set-hint{font-size:11.5px;margin-top:2px}
.fm-seg{padding:3px;border-radius:11px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 88%,var(--dsw-alias-bg-base,#fff))}
.fm-seg button{min-height:27px;border-radius:8px;font-weight:500}
.fm-seg button.on{box-shadow:0 2px 7px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04)}
.fm-switch{width:40px;height:23px}
.fm-switch::after{width:17px;height:17px}
.fm-switch[aria-checked="true"]::after{transform:translateX(17px)}
.fm-btn{border-radius:9px;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .2s var(--fm-spring),box-shadow .2s ease}
.fm-btn:hover:not(:disabled){transform:translateY(-1px)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97)}
.fm-input,.fm-select,.fm-textarea{border-radius:10px;transition:border-color .18s ease,box-shadow .18s ease,background-color .18s ease}
.fm-input:focus,.fm-select:focus,.fm-textarea:focus{outline:none;border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-status-card .fm-card-head{margin-bottom:10px}
.fm-status-showcase{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:2px;padding:12px 13px;border-radius:12px;
  border:1px solid color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 76%,transparent) 72%)}
.fm-status-preview-pill{display:inline-flex;align-items:center;gap:7px;height:33px;padding:0 10px 0 11px;border-radius:10px;white-space:nowrap;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);
  font-size:12px;box-shadow:0 3px 10px -5px rgba(0,0,0,.28)}
.fm-status-preview-pill .fm-icon{opacity:.55}
.fm-status-preview-label{min-width:54px;text-align:center;color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-status-showcase[data-mode="kaomoji"] .fm-status-preview-label{font-variant-ligatures:none;letter-spacing:.02em}
.fm-status-preview-copy{flex:1;min-width:170px}
.fm-status-preview-title{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);line-height:1.5}
.fm-status-preview-sub{margin-top:2px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-status-scope-note{margin:9px 0 0}
.fm-status-dot-legend{display:flex;flex-wrap:wrap;gap:6px 13px;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-dot-legend-item{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.4}
.fm-status-dot-legend .fm-hbtn-dot{width:8px;height:8px}
.fm-status-dot-legend .fm-hbtn-dot[data-state="writing"]{width:9px;height:9px}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot){position:relative;box-sizing:border-box;flex:none;border-radius:50%;
  transition:background-color .2s ease,box-shadow .2s ease,border-color .2s ease,transform .2s var(--fm-spring)}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="empty"],:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="missing"]{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="ready"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px var(--fm-accent-soft);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="writing"]{background:transparent;border:2px solid rgba(217,154,43,.24);border-top-color:#d99a2b;box-shadow:none;animation:fm-spin .72s linear infinite}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px var(--fm-accent-soft);border:0;animation:fm-dot-pop .42s var(--fm-spring) both}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="failed"]{background:#c26b6b;box-shadow:0 0 0 3px rgba(194,107,107,.16);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:2.2px;
  border-left:1.4px solid #fff;border-bottom:1.4px solid #fff;border-radius:.5px;transform:translate(-52%,-58%) rotate(-45deg)}
.fm-hbtn-dot{width:7px;height:7px}
.fm-hbtn-dot[data-state="writing"]{width:9px;height:9px}
.fm-hmenu-status-dot{width:7px;height:7px;margin-top:4px}
.fm-hmenu-status-dot[data-state="writing"]{width:9px;height:9px;margin-top:3px}
.fm-hbtn-wrap,.fm-hmenu,.fm-onboard{--fm-hbtn-accent:var(--dsw-alias-state-business-primary,#4f6bed);--fm-hbtn-soft:color-mix(in srgb,var(--fm-hbtn-accent) 11%,transparent);--fm-hbtn-line:color-mix(in srgb,var(--fm-hbtn-accent) 42%,var(--dsw-alias-border-l2,rgba(0,0,0,.14)));--fm-spring:cubic-bezier(.2,1.16,.3,1)}
.fm-hbtn{height:30px;padding:0 9px;border-radius:9px;gap:7px;border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 45%,transparent);font-weight:550;
  transition:background-color .18s ease,color .18s ease,border-color .18s ease,transform .2s var(--fm-spring),box-shadow .2s ease}
.fm-hbtn:hover{transform:translateY(-1px);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));box-shadow:0 5px 14px -10px rgba(0,0,0,.45)}
.fm-hbtn:active{transform:scale(.955)}
.fm-hbtn[aria-expanded="true"]{border-color:var(--fm-hbtn-line);background:var(--fm-hbtn-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hbtn:focus-visible{outline:2px solid var(--fm-hbtn-accent);outline-offset:2px}
.fm-hbtn-label{display:inline-flex;align-items:center;justify-content:center;min-width:48px;max-width:118px;overflow:hidden;line-height:1.2;white-space:nowrap}
.fm-hbtn-label-in{display:inline-block;white-space:nowrap;animation:fm-hbtn-label-in .36s var(--fm-spring) both}
.fm-hbtn[data-display="kaomoji"]{padding:0 8px;gap:6px}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{min-width:68px;font-variant-ligatures:none;letter-spacing:.02em}
.fm-hbtn[data-display="status"] .fm-hbtn-label{min-width:56px}
.fm-hbtn-chevron{transition:transform .24s var(--fm-spring),opacity .18s ease}
.fm-hbtn[aria-expanded="true"] .fm-hbtn-chevron{transform:rotate(180deg)}
.fm-hmenu{width:286px;padding:7px;border-radius:16px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 88%,transparent);
  -webkit-backdrop-filter:blur(18px) saturate(1.15);backdrop-filter:blur(18px) saturate(1.15);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 24px 54px -16px rgba(0,0,0,.32),0 3px 10px rgba(0,0,0,.06);
  opacity:0;transform:translateY(-8px) scale(.94);transition:opacity .18s ease,transform .3s var(--fm-spring);transform-origin:top right}
.fm-hmenu[data-open="true"]{opacity:1;transform:translateY(0) scale(1)}
.fm-hmenu[data-open="closing"]{opacity:0;transform:translateY(-5px) scale(.965);transition-duration:.13s}
.fm-hmenu[data-open="true"]>*{animation:fm-menu-row-in .3s var(--fm-spring) both}
.fm-hmenu[data-open="true"]>*:nth-child(1){animation-delay:0ms}
.fm-hmenu[data-open="true"]>*:nth-child(2){animation-delay:26ms}
.fm-hmenu[data-open="true"]>*:nth-child(3){animation-delay:52ms}
.fm-hmenu[data-open="true"]>*:nth-child(4){animation-delay:78ms}
.fm-hmenu[data-open="true"]>*:nth-child(5){animation-delay:104ms}
.fm-hmenu[data-open="true"]>*:nth-child(6){animation-delay:130ms}
.fm-hmenu[data-open="true"]>*:nth-child(7){animation-delay:156ms}
.fm-hmenu[data-open="true"]>*:nth-child(8){animation-delay:182ms}
.fm-hmenu-status{padding:10px 10px 9px;margin-bottom:4px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 64%,transparent);font-size:12px}
.fm-hmenu-item{min-height:38px;padding:8px 10px;border-radius:10px;gap:10px;font-size:12.5px;transition:background-color .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-item:hover:not(:disabled){background:var(--fm-hbtn-soft);transform:translateX(1px)}
.fm-hmenu-item:active:not(:disabled){transform:scale(.985)}
.fm-hmenu-item .fm-icon{opacity:.72;transition:opacity .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-item:hover:not(:disabled) .fm-icon{opacity:1;color:var(--fm-hbtn-accent);transform:scale(1.06)}
.fm-hmenu-sep{margin:5px 7px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-hmenu-tidy{padding:10px;border-radius:12px;border:1px solid rgba(217,154,43,.2);background:rgba(217,154,43,.065)}
.fm-hmenu-tidy-btn{border-radius:9px;transition:background-color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-tidy-btn:hover:not(:disabled){background:rgba(217,154,43,.12)}
.fm-hmenu-tidy-btn:active:not(:disabled){transform:scale(.97)}
.fm-onboard{border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 92%,transparent);
  -webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  box-shadow:0 22px 48px -16px rgba(0,0,0,.28),0 3px 10px rgba(0,0,0,.06);animation:fm-pop-spring .42s var(--fm-spring) both}
.fm-anim{animation:fm-view-in .3s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .3s var(--fm-ease) backwards}
.fm-icon-btn{transition:transform .28s var(--fm-spring),color .16s ease}
.fm-toast{bottom:32px;padding:9px 16px;gap:8px;border-radius:999px;font-weight:550;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 92%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
  box-shadow:0 16px 38px -12px rgba(0,0,0,.32),0 3px 10px rgba(0,0,0,.07);animation:fm-toast-boing .58s var(--fm-spring) both}
.fm-toast .fm-icon{animation:fm-toast-icon-pop .52s var(--fm-spring) both}
@keyframes fm-view-in{from{opacity:0;transform:translateY(8px) scale(.996)}to{opacity:1;transform:none}}
@keyframes fm-hbtn-label-in{0%{opacity:0;transform:translateY(6px) scale(.86)}55%{opacity:1;transform:translateY(-1px) scale(1.035)}100%{opacity:1;transform:none}}
@keyframes fm-dot-pop{0%{transform:scale(.7)}55%{transform:scale(1.22)}100%{transform:scale(1)}}
@keyframes fm-menu-row-in{from{opacity:0;transform:translateY(-6px) scale(.975)}to{opacity:1;transform:none}}
@keyframes fm-pop-spring{0%{opacity:0;transform:translateY(-8px) scale(.94)}60%{opacity:1;transform:translateY(2px) scale(1.015)}100%{opacity:1;transform:none}}
@keyframes fm-toast-boing{0%{opacity:0;transform:translate(-50%,16px) scale(.78)}38%{opacity:1;transform:translate(-50%,-8px) scale(1.08)}58%{transform:translate(-50%,3px) scale(.965)}74%{transform:translate(-50%,-3px) scale(1.025)}87%{transform:translate(-50%,1px) scale(.992)}100%{opacity:1;transform:translate(-50%,0) scale(1)}}
@keyframes fm-toast-icon-pop{0%{opacity:0;transform:scale(.4) rotate(-22deg)}48%{opacity:1;transform:scale(1.22) rotate(7deg)}72%{transform:scale(.93) rotate(-2deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:hover,.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:active,
.fm-root[data-motion-buttons="off"] .fm-queue-main:hover,.fm-root[data-motion-buttons="off"] .fm-stat:hover,
.fm-root[data-motion-buttons="off"] .fm-btn:hover:not(:disabled),.fm-root[data-motion-buttons="off"] .fm-btn:active:not(:disabled){transform:none!important}
.fm-root[data-motion-cards="off"] .fm-projects-grid>.fm-project,.fm-root[data-motion-cards="off"] .fm-card.fm-anim{animation:none!important}
/* === 1.2.2 未启用引导、创建提示与多整理模板 === */
.fm-hmenu-create{margin:4px 4px 3px;padding:10px;border-radius:12px;border:1px solid var(--fm-hbtn-line);background:var(--fm-hbtn-soft)}
.fm-hmenu-create-row{display:flex;align-items:center;gap:7px;font-size:11.5px;font-weight:650;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hmenu-create-row .fm-icon{color:var(--fm-hbtn-accent);flex:none}
.fm-hmenu-create-hint{margin-top:4px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hmenu-create-actions{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.fm-hmenu-create-btn{width:100%;justify-content:center;min-height:29px;padding:0 9px;font-size:11.5px;border-radius:9px;transition:transform .2s var(--fm-spring),background-color .16s ease}
.fm-hmenu-create-btn:hover:not(:disabled){transform:translateY(-1px)}
.fm-hmenu-create-btn:active:not(:disabled){transform:scale(.97)}
.fm-tidy-card .fm-card-head{margin-bottom:8px}
.fm-tidy-flow{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:0 0 9px;font-size:10.5px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-flow span{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 78%,transparent)}
.fm-tidy-flow i{font-style:normal;opacity:.42;font-size:10px}
.fm-tidy-primary{display:flex;align-items:center;gap:12px;padding:12px;border-radius:13px;border:1px solid var(--fm-accent-line);background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent-soft) 35%,transparent) 58%,transparent),var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 10px 24px -20px var(--fm-accent)}
.fm-tidy-primary-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:12.5px;font-weight:700;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-primary-title .fm-icon{color:var(--fm-accent);flex:none}
.fm-tidy-recommend{display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:5px;font-size:9.5px;font-weight:650;letter-spacing:.06em;color:var(--fm-accent);background:var(--fm-accent-soft);border:1px solid var(--fm-accent-line)}
.fm-tidy-primary .fm-tidy-hint{margin-top:3px;font-size:11.5px;line-height:1.55}
.fm-tidy-smart-btn{min-height:31px;padding:0 11px;font-size:11.5px;font-weight:650}
.fm-tidy-manual{margin-top:10px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-tidy-manual-sum{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 6px;list-style:none;cursor:pointer;padding:2px 0;border-radius:7px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-tidy-manual-sum::-webkit-details-marker{display:none}
.fm-tidy-manual-sum:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-manual-sum:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-tidy-manual-sum>.fm-icon{grid-row:1 / span 2;color:var(--fm-accent);opacity:.8;transition:transform .2s var(--fm-spring)}
.fm-tidy-manual[open] .fm-tidy-manual-sum>.fm-icon{transform:rotate(180deg)}
.fm-tidy-manual-title{font-size:11.5px;font-weight:650;line-height:1.45}
.fm-tidy-manual-count{font-size:10.5px;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 78%,transparent);color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-manual-sub{grid-column:2 / -1;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-manual .fm-tidy-list{margin-top:8px}
.fm-tidy-list{display:flex;flex-direction:column;gap:6px}
.fm-tidy-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 70%,transparent);transition:border-color .18s ease,background-color .18s ease}
.fm-tidy-row:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-tidy-info{min-width:0;flex:1}
.fm-tidy-title{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:650;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-title .fm-icon{color:var(--fm-accent);opacity:.85;flex:none}
.fm-tidy-hint{margin-top:2px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-btn{flex:none;min-height:28px;padding:0 9px;font-size:11.5px;border-radius:8px}
@container fm (max-width:440px){
  .fm-tidy-row{flex-direction:column;align-items:stretch;gap:7px}
  .fm-tidy-btn{width:100%;justify-content:center}
  .fm-tidy-primary{flex-direction:column;align-items:stretch;gap:9px}
}
@container fm (max-width:860px){
  .fm-settings-grid,.fm-projects-grid{grid-template-columns:minmax(0,1fr)}
  .fm-settings-masonry{column-count:1}
}
@container fm (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:14px 14px;gap:7px 8px}
  .fm-hero::after{width:130px;height:130px;right:-42px;top:-58px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;justify-content:flex-end;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-path-chip{max-width:100%}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .fm-stat{padding:10px 11px}
  .fm-stat:nth-child(odd){border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-seg{width:100%;align-self:stretch}
  .fm-seg button{flex:1}
  .fm-update-row{flex-direction:column;align-items:flex-start}
  .fm-update-actions{justify-content:flex-start}
  .fm-status-grid{grid-template-columns:minmax(0,1fr)}
  .fm-budget{justify-content:flex-start;align-self:stretch}
  .fm-num{flex:1;min-width:0;width:100%}
  .fm-set-actions{justify-content:flex-start}
  .fm-status-showcase{align-items:flex-start}
}
@container fm (max-width:440px){
  .fm-wrap{padding:0 12px}
  .fm-hero{padding:13px 13px;border-radius:16px}
  .fm-title{font-size:17px}
  .fm-sub{font-size:11.5px}
  .fm-stats{gap:7px}
  .fm-stat{padding:9px 10px;gap:8px;border-radius:12px}
  .fm-stat-icon{width:29px;height:29px;border-radius:9px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11px;line-height:1.35;white-space:normal}
  .fm-card{padding:13px 13px;border-radius:14px}
  .fm-tab{font-size:12px;padding:6px 4px;gap:4px}
  .fm-cat-grid{grid-template-columns:minmax(0,1fr)}
  .fm-status-preview-pill{width:100%;justify-content:center}
  .fm-status-preview-label{flex:1}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:14px 14px;gap:7px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-settings-grid,.fm-projects-grid{grid-template-columns:minmax(0,1fr)}
  .fm-settings-masonry{column-count:1}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-seg{width:100%}
  .fm-seg button{flex:1}
}
/* === 1.2.3 颜文字分部位动效、待整理折叠、更新公告弹窗与公告折叠 === */
.fm-kao{display:inline-flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;letter-spacing:0;font-variant-numeric:tabular-nums}
.fm-kao-bracket{display:inline-block;flex:none;line-height:1;opacity:.82}
.fm-kao-slot{display:inline-grid;place-items:center;overflow:hidden;flex:none;height:1.22em;line-height:1}
.fm-kao-eye{width:.78em}
.fm-kao-mouth{width:1.1em}
.fm-kao-accent{display:inline-grid;place-items:center;min-width:.9em;margin-left:1px}
.fm-kao-glyph{display:inline-block;line-height:1;transform-origin:center 58%;animation:fm-kao-eye-pop .42s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both}
.fm-kao-mouth .fm-kao-glyph{animation-name:fm-kao-mouth-pop}
.fm-kao-accent .fm-kao-glyph{animation-name:fm-kao-accent-pop}
@keyframes fm-kao-eye-pop{0%{opacity:0;transform:scaleX(.75) scaleY(.3)}42%{opacity:1;transform:scaleX(.94) scaleY(1.15)}70%{transform:scaleX(1.04) scaleY(.93)}100%{opacity:1;transform:none}}
@keyframes fm-kao-mouth-pop{0%{opacity:0;transform:scaleX(.55) scaleY(.72)}46%{opacity:1;transform:scaleX(1.12) scaleY(1.05)}72%{transform:scaleX(.95) scaleY(.97)}100%{opacity:1;transform:none}}
@keyframes fm-kao-accent-pop{0%{opacity:0;transform:translateY(2px) scale(.6) rotate(-12deg)}50%{opacity:1;transform:translateY(-1px) scale(1.12) rotate(4deg)}100%{opacity:1;transform:none}}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{min-width:68px}
.fm-status-showcase[data-mode="kaomoji"] .fm-status-preview-label{display:inline-flex;align-items:center;justify-content:center;min-width:60px}
.fm-queue-head{margin-bottom:0}
.fm-queue-head + .fm-queue-row{border-top:0;padding-top:2px}
.fm-queue-toggle{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;width:100%;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:10px}
.fm-queue-head-text{min-width:0;flex:1}
.fm-queue-head-side{display:inline-flex;align-items:center;gap:7px;flex:none}
.fm-queue-caret{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:7px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .24s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),background-color .18s ease,color .18s ease}
.fm-queue-toggle:hover .fm-queue-caret,.fm-queue-toggle:focus-visible .fm-queue-caret{background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-queue.is-collapsed .fm-queue-caret{transform:rotate(-90deg)}
.fm-queue-toggle:focus-visible{outline:2px solid var(--fm-accent);outline-offset:4px}
.fm-queue-rest{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:1px 2px 8px}
.fm-queue-rest-label{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.4}
.fm-queue-rest-options{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.fm-queue-rest-chip{display:inline-flex;align-items:center;height:24px;padding:0 8px;border:1px solid transparent;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;line-height:1;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .16s var(--fm-spring)}
.fm-queue-rest-chip:hover{border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px)}
.fm-queue-rest-chip:active{transform:translateY(0) scale(.96)}
.fm-queue-rest-chip.is-active{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:650}
.fm-queue-rest + .fm-queue-row{border-top:0;padding-top:2px}
.fm-updates .fm-card-head{flex-wrap:wrap}
.fm-updates-head-side{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;flex:none}
.fm-announce-toggle{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:7px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap;transition:background-color .18s ease,border-color .18s ease,color .18s ease}
.fm-announce-toggle:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-announce-caret{display:inline-grid;place-items:center;transition:transform .24s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-updates[data-open="false"] .fm-announce-caret{transform:rotate(-90deg)}
.fm-updates[data-open="false"] .fm-update-row{padding-bottom:8px}
.fm-updates[data-open="false"] .fm-update-auto-row{padding-bottom:2px}
.fm-announce-root{position:fixed;inset:0;z-index:1400;display:grid;place-items:center;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:20px;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box;overflow:auto;font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit)}
.fm-announce-root[open]{display:grid}
.fm-announce-root::backdrop{background:transparent}
.fm-announce-scrim{position:absolute;inset:0;background:rgba(15,23,42,.30);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:fm-announce-fade .2s ease both}
.fm-announce-modal{position:relative;z-index:1;display:flex;flex-direction:column;width:min(520px,100%);max-height:min(76vh,620px);box-sizing:border-box;border-radius:18px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);box-shadow:0 24px 70px -24px rgba(0,0,0,.38),0 2px 8px rgba(0,0,0,.06);font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit);animation:fm-announce-in .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both;overflow:hidden}
.fm-announce-modal-head{display:flex;align-items:flex-start;gap:11px;padding:16px 16px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:linear-gradient(135deg,var(--fm-accent-soft),transparent 58%)}
.fm-announce-modal-mark{flex:none;display:inline-grid;place-items:center;width:34px;height:34px;border-radius:11px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--fm-accent-line);color:var(--fm-accent)}
.fm-announce-modal-title-wrap{min-width:0;flex:1}
.fm-announce-eyebrow{font-size:10.5px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:var(--fm-accent)}
.fm-announce-modal-title{margin:2px 0 0;font-size:15.5px;font-weight:650;line-height:1.35;overflow-wrap:anywhere}
.fm-announce-modal-hint{margin:4px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.55}
.fm-announce-close{flex:none;display:inline-grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;transition:background-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-announce-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-announce-close:active{transform:scale(.94)}
.fm-announce-modal-body{display:flex;flex-direction:column;gap:8px;padding:13px 16px;overflow-y:auto;overscroll-behavior:contain;min-height:0;flex:1 1 auto;scrollbar-gutter:stable;-webkit-overflow-scrolling:touch;outline:none}
.fm-announce-modal-body:focus-visible{outline:2px solid var(--fm-accent);outline-offset:-2px}
.fm-announce-modal-body .fm-announce-item{padding:11px 12px;flex:none}
.fm-announce-modal-body .fm-announce-item[data-current="true"]{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent-soft) 52%,var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-announce-modal-foot{display:flex;justify-content:flex-end;padding:10px 16px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-announce-modal-foot .fm-btn{min-height:30px;padding:0 14px}
@keyframes fm-announce-fade{from{opacity:0}to{opacity:1}}
@keyframes fm-announce-in{0%{opacity:0;transform:translateY(8px) scale(.96)}62%{opacity:1;transform:translateY(-1px) scale(1.012)}100%{opacity:1;transform:none}}
@media (max-width:520px){
  .fm-updates-head-side{flex-wrap:wrap;justify-content:flex-end}
  .fm-announce-toggle span:first-child{display:none}
  .fm-announce-root{padding:12px}
  .fm-announce-modal{max-height:84vh;border-radius:16px}
}
/* === 1.2.3 反馈修复：公告折叠双向动画、弹窗全量滚动、全局设置双栏平衡与按钮果冻反馈 === */
.fm-root .fm-btn,.fm-root .fm-tab,.fm-root .fm-seg button,.fm-root .fm-preset,.fm-root .fm-swatch,.fm-root .fm-announce-toggle,.fm-root .fm-switch,.fm-root .fm-queue-toggle,.fm-root .fm-hmenu-item,.fm-root .fm-hmenu-submit{-webkit-appearance:none;appearance:none}
.fm-btn,.fm-btn.fm-refresh{transform-origin:center;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .42s cubic-bezier(.34,1.56,.64,1),box-shadow .28s ease}
.fm-btn:hover:not(:disabled),.fm-btn.fm-refresh:hover:not(:disabled){transform:translateY(-2px) scale(1.025);box-shadow:0 7px 16px -10px rgba(0,0,0,.38)}
.fm-btn:active:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:translateY(1px) scaleX(1.05) scaleY(.92);box-shadow:0 1px 3px rgba(0,0,0,.1);transition-duration:.08s}
.fm-btn.primary:hover:not(:disabled){box-shadow:0 8px 18px -10px var(--fm-accent)}
.fm-tab{transition:color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-tab:active{transform:translateY(1px) scaleX(1.03) scaleY(.94);transition-duration:.08s}
.fm-seg button{display:inline-flex;align-items:center;justify-content:center;line-height:1.2;transition:background-color .18s ease,color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1),box-shadow .24s ease}
.fm-seg button:hover:not(.on):not(:disabled){transform:translateY(-1px) scale(1.025)}
.fm-seg button:active:not(:disabled){transform:translateY(1px) scaleX(1.04) scaleY(.92);transition-duration:.08s}
.fm-preset{display:inline-flex;align-items:center;justify-content:center;line-height:1.2;transition:border-color .16s ease,background-color .16s ease,color .16s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-preset:hover:not(:disabled){transform:translateY(-1px) scale(1.03)}
.fm-preset:active:not(:disabled){transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
.fm-swatch{line-height:1.2;transition:border-color .16s ease,background-color .16s ease,color .16s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-swatch:hover{transform:translateY(-1px) scale(1.025)}
.fm-swatch:active{transform:translateY(1px) scaleX(1.04) scaleY(.92);transition-duration:.08s}
.fm-announce-toggle{display:inline-flex;align-items:center;justify-content:center;line-height:1;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-announce-toggle:hover{transform:translateY(-1px) scale(1.03)}
.fm-announce-toggle:active{transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
.fm-switch{transition:background-color .18s ease,border-color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-switch:hover:not(:disabled){transform:scale(1.04)}
.fm-switch:active:not(:disabled){transform:scaleX(1.06) scaleY(.93);transition-duration:.08s}
.fm-switch::after{transition:transform .36s cubic-bezier(.34,1.56,.64,1),background-color .18s ease}
.fm-queue-toggle{transition:transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-queue-toggle:active{transform:scale(.995)}
.fm-hmenu-item{transition:background-color .14s ease,color .14s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-hmenu-item:hover:not(:disabled){transform:translateX(1px)}
.fm-hmenu-item:active:not(:disabled){transform:scale(.98)}
.fm-hmenu-submit{display:inline-flex;align-items:center;justify-content:center;line-height:1;transition:transform .38s cubic-bezier(.34,1.56,.64,1),filter .16s ease}
.fm-hmenu-submit:active{transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
/* === 补充优化：待整理折叠动画、公告版本时间轴、设置分区导航、下拉框与卡片/标签果冻反馈 === */
.fm-queue-collapse{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .34s var(--fm-spring),opacity .22s ease}
.fm-queue-collapse[data-open="false"]{grid-template-rows:0fr;opacity:0;pointer-events:none}
.fm-queue-collapse-inner{min-height:0;overflow:hidden}
.fm-queue-head + .fm-queue-collapse > .fm-queue-collapse-inner > .fm-queue-row:first-child{border-top:0;padding-top:2px}
.fm-queue-collapse .fm-queue-row{transition:opacity .24s ease,transform .32s var(--fm-spring),visibility 0s linear 0s}
.fm-queue-collapse[data-open="false"] .fm-queue-row{opacity:0;transform:translateY(-4px);visibility:hidden;transition:opacity .18s ease,transform .22s ease,visibility 0s linear .32s}
.fm-queue-collapse[data-open="true"] .fm-queue-row{opacity:1;transform:none;visibility:visible}
.fm-announce-layout{display:flex;flex:1 1 auto;min-height:0;overflow:hidden}
.fm-announce-layout .fm-announce-modal-body{flex:1 1 auto;min-width:0}
.fm-announce-title-wrap{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}
.fm-announce-latest{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:999px;border:1px solid var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:650;line-height:1;white-space:nowrap}
.fm-announce-modal-body .fm-announce-item{animation:fm-rise .26s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*24ms)}
.fm-announce-rail{display:flex;flex-direction:column;gap:3px;width:64px;flex:none;padding:10px 6px;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 68%,transparent);overflow-y:auto;overscroll-behavior:contain}
.fm-announce-rail-btn{display:flex;align-items:center;gap:5px;min-height:24px;padding:3px 4px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);font:inherit;font-size:10px;line-height:1;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-announce-rail-btn:hover{background:var(--fm-accent-soft);color:var(--fm-accent);transform:translateX(-1px) scale(1.03)}
.fm-announce-rail-btn:active{transform:scaleX(1.06) scaleY(.92);transition-duration:.08s}
.fm-announce-rail-btn.is-current{background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:650}
.fm-announce-rail-dot{width:6px;height:6px;flex:none;border-radius:50%;background:currentColor;opacity:.55}
.fm-announce-rail-btn.is-current .fm-announce-rail-dot{opacity:1;box-shadow:0 0 0 2px var(--fm-accent-soft)}
.fm-announce-rail-label{overflow:hidden;text-overflow:ellipsis}
.fm-root .fm-settings .fm-card[id]{scroll-margin-top:58px}
.fm-set-nav{position:sticky;top:8px;z-index:14;display:flex;align-items:center;gap:4px;margin:0 0 12px;padding:5px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 82%,transparent);-webkit-backdrop-filter:blur(14px) saturate(1.1);backdrop-filter:blur(14px) saturate(1.1);box-shadow:0 8px 22px -18px rgba(0,0,0,.35);overflow-x:auto;scrollbar-width:none}
.fm-set-nav::-webkit-scrollbar{display:none}
.fm-set-nav-link{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;height:28px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .18s ease,color .18s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-set-nav-link .fm-icon{color:var(--fm-accent);opacity:.82}
.fm-set-nav-link:hover{background:var(--fm-accent-soft);color:var(--fm-accent);transform:translateY(-1px)}
.fm-set-nav-link:active{transform:translateY(1px) scaleX(1.04) scaleY(.93);transition-duration:.08s}
.fm-select-wrap{position:relative;display:inline-flex;align-items:center;flex:0 1 auto;min-width:0;max-width:100%}
.fm-select-wrap>.fm-icon{position:absolute;right:9px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .34s cubic-bezier(.34,1.56,.64,1),color .18s ease}
.fm-select-wrap:hover>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) scale(1.12)}
.fm-select-wrap:focus-within>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) rotate(180deg)}
.fm-select{-webkit-appearance:none;appearance:none;-moz-appearance:none;height:32px;min-width:112px;max-width:190px;padding:0 28px 0 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 55%,var(--dsw-alias-bg-layer-1,#fff)));color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12px;font-weight:550;line-height:1.2;cursor:pointer;outline:none;text-overflow:ellipsis;box-shadow:0 1px 2px rgba(0,0,0,.03);transition:border-color .18s ease,box-shadow .22s ease,background-color .18s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-select:hover{border-color:var(--fm-accent-line);transform:translateY(-1px);box-shadow:0 6px 14px -10px rgba(0,0,0,.38)}
.fm-select:active{transform:translateY(1px) scaleX(1.02) scaleY(.95);transition-duration:.08s}
.fm-select:focus-visible{border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-select option{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-projects-grid>.fm-project{transition:transform .42s cubic-bezier(.34,1.56,.64,1),border-color .18s ease,box-shadow .26s ease,background-color .18s ease}
.fm-projects-grid>.fm-project:hover{transform:translateY(-2px) scale(1.008)}
.fm-projects-grid>.fm-project:active{transform:translateY(1px) scaleX(1.022) scaleY(.965);transition-duration:.09s}
.fm-tab-ind{transition:transform .46s cubic-bezier(.34,1.56,.64,1)}
@media (max-width:520px){
  .fm-announce-rail{width:36px;padding:8px 5px}
  .fm-announce-rail-btn{justify-content:center;padding:3px}
  .fm-announce-rail-label{display:none}
  .fm-select{min-width:104px;max-width:calc(50vw - 24px);height:31px}
  .fm-set-nav{top:6px}
}
/* === 通用动效基础、统计卡阴影稳定、分段滑块、状态预览与呼吸感 === */
.fm-stats{gap:12px 10px;margin-bottom:15px}
.fm-stat{position:relative;isolation:isolate;overflow:visible;box-shadow:0 1px 2px rgba(0,0,0,.02);
  transition:transform var(--fm-dur-slow) var(--fm-spring),border-color var(--fm-dur-base) ease,background-color var(--fm-dur-base) ease,box-shadow var(--fm-dur-base) ease}
.fm-stat::before{content:'';position:absolute;inset:0;z-index:0;border-radius:inherit;pointer-events:none;background:transparent;
  box-shadow:0 2px 4px rgba(0,0,0,.025),0 18px 34px -24px rgba(0,0,0,.32);opacity:0;
  transition:opacity var(--fm-dur-slow) var(--fm-ease-out)}
.fm-stat>*{position:relative;z-index:1}
.fm-stat:hover{transform:translateY(-2px);box-shadow:0 1px 2px rgba(0,0,0,.02);
  border-color:color-mix(in srgb,var(--fm-accent) 28%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)))}
.fm-stat:hover::before{opacity:.78}
.fm-seg{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0;padding:3px;overflow:hidden;isolation:isolate}
.fm-seg-ind{position:absolute;left:3px;top:3px;bottom:3px;width:calc((100% - 6px) / var(--fm-seg-count,2));z-index:0;pointer-events:none;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 2px 8px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04);
  transform:translateX(calc(var(--fm-seg-index,0) * 100%));transition:transform var(--fm-dur-slow) var(--fm-spring-pop)}
.fm-seg button{position:relative;z-index:1;min-width:0;padding:3px 12px;background:transparent!important;box-shadow:none!important;
  transition:color var(--fm-dur-fast) ease,transform var(--fm-dur-base) var(--fm-spring)}
.fm-seg button.on{color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-seg button:hover{transform:none}
.fm-seg button:active{transform:scale(.94);transition-duration:.08s}
.fm-status-preview-pill{min-width:106px}
.fm-status-preview-label{display:inline-flex;align-items:center;justify-content:center;min-width:60px;min-height:18px}
.fm-status-preview-label-in{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;animation:fm-status-label-in .34s var(--fm-spring) both}
@keyframes fm-status-label-in{0%{opacity:0;transform:translateY(4px) scale(.82)}58%{opacity:1;transform:translateY(-1px) scale(1.08)}100%{opacity:1;transform:none}}
.fm-status-copy-stack{display:grid;margin-top:2px}
.fm-status-copy-stack>.fm-status-preview-sub{grid-area:1/1;margin-top:0;opacity:0;transform:translateY(4px);pointer-events:none;
  transition:opacity var(--fm-dur-base) ease,transform var(--fm-dur-base) var(--fm-spring-soft)}
.fm-status-copy-stack>.fm-status-preview-sub.is-on{opacity:1;transform:none;pointer-events:auto}
/* 动态颜文字：固定括号只让眼睛与嘴轻弹，并加入自然眨眼 / 嘴部微动 */
.fm-kao-eye{transform-origin:center 55%;animation:fm-kao-blink 6.2s var(--fm-ease-out) infinite}
.fm-kao-eye-r{animation-delay:.07s}
.fm-kao-mouth{transform-origin:center 50%;animation:fm-kao-mouth-idle 5.8s ease-in-out infinite}
.fm-kao-glyph{animation-duration:.46s}
@keyframes fm-kao-blink{0%,86%,97%,100%{transform:scaleY(1)}88%{transform:scaleY(.14)}90%{transform:scaleY(1.06)}91.5%{transform:scaleY(1)}93%{transform:scaleY(.14)}95%{transform:scaleY(1.06)}}
@keyframes fm-kao-mouth-idle{0%,66%,100%{transform:translateY(0) scaleY(1)}72%{transform:translateY(.012em) scaleY(1.05)}78%{transform:translateY(0) scaleY(.98)}85%{transform:translateY(.008em) scaleY(1.03)}}
/* 轻量呼吸感：仅用于在线图标、待整理数量与最新标记 */
.fm-hero-icon{position:relative;isolation:isolate}
.fm-hero-icon::after{content:'';position:absolute;inset:-3px;z-index:-1;border-radius:14px;pointer-events:none;
  background:var(--fm-accent-soft);opacity:.55;animation:fm-ambient-halo 4.8s ease-in-out infinite}
.fm-queue-badge{color:#a36b12;background:rgba(217,154,43,.14);animation:fm-ambient-glow 4.6s ease-in-out infinite}
.fm-announce-latest{animation:fm-ambient-glow 4.4s ease-in-out infinite}
@keyframes fm-ambient-halo{0%,100%{opacity:.35;transform:scale(.94)}50%{opacity:.85;transform:scale(1.04)}}
@keyframes fm-ambient-glow{0%,100%{box-shadow:0 0 0 0 rgba(217,154,43,0)}50%{box-shadow:0 0 0 3px rgba(217,154,43,.12)}}
/* 历史快照、差异对比与回滚 */
.fm-btn.danger{color:#b84f4f;border-color:rgba(184,79,79,.28);background:rgba(184,79,79,.08)}
.fm-btn.danger:hover:not(:disabled){border-color:rgba(184,79,79,.44);background:rgba(184,79,79,.13)}
.fm-history-skeleton{display:flex;flex-direction:column;gap:8px;padding:4px 0}
.fm-hist-list{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.fm-hist-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:11px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  transition:border-color var(--fm-dur-fast) ease,background-color var(--fm-dur-fast) ease,box-shadow var(--fm-dur-base) ease}
.fm-hist-row:hover{border-color:var(--fm-accent-line);box-shadow:0 6px 16px -14px rgba(0,0,0,.3)}
.fm-hist-row.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft)}
.fm-hist-row-main{display:flex;flex-wrap:wrap;align-items:center;gap:4px 9px;min-width:0;flex:1}
.fm-hist-reason{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-hist-time{font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-hist-row-detail{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hist-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-hist-detail{margin-top:12px}
.fm-hist-note{margin-bottom:10px}
.fm-hist-warning{margin:0 0 10px}
.fm-hist-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:0 0 9px;padding:8px 10px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);box-sizing:border-box}
.fm-hist-retention{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.fm-hist-retention-label{font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap}
.fm-hist-retention .fm-select{height:28px;font-size:11.5px}
.fm-hist-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.fm-hist-actions .fm-btn{min-height:28px;padding:0 9px;font-size:11.5px}
.fm-hist-summary{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 10px}
.fm-hist-summary-chip{display:inline-flex;align-items:center;height:21px;padding:0 7px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-hist-summary-chip.is-added{background:rgba(48,164,108,.12);color:#237a50}
.fm-hist-summary-chip.is-changed{background:rgba(217,154,43,.13);color:#986510}
.fm-hist-summary-chip.is-removed{background:rgba(194,107,107,.12);color:#a34c4c}
.fm-hist-changes{display:flex;flex-direction:column;gap:9px}
.fm-hist-change{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-hist-change-head{display:flex;align-items:center;gap:6px;padding:6px 9px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-hist-status{display:inline-flex;align-items:center;height:18px;padding:0 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));color:var(--dsw-alias-label-secondary,#57606a);font-size:10px;font-weight:600;white-space:nowrap}
.fm-hist-status[data-status="added"]{color:#237a50;border-color:rgba(48,164,108,.28)}
.fm-hist-status[data-status="changed"]{color:#986510;border-color:rgba(217,154,43,.3)}
.fm-hist-status[data-status="removed"]{color:#a34c4c;border-color:rgba(194,107,107,.28)}
.fm-hist-change-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hist-diff{margin:0;padding:8px 9px;max-height:280px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hist-line{padding:0 3px;border-radius:3px}
.fm-hist-line-add{background:rgba(48,164,108,.11);color:#1e7a4d}
.fm-hist-line-del{background:rgba(194,107,107,.11);color:#a34c4c}
.fm-hist-line-same{color:var(--dsw-alias-label-tertiary,#8b949e)}
/* 跨项目用户习惯管理 */
.fm-habits-manager{margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-habits-manager-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.fm-habits-manager-info{min-width:0}
.fm-habits-manager-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-habits-editor{margin-top:9px}
.fm-habits-textarea{min-height:132px;line-height:1.65;font-size:11.5px;resize:vertical}
.fm-habits-editor-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;flex-wrap:wrap}
.fm-root[data-motion-cards="off"] .fm-hero-icon::after,.fm-root[data-motion-cards="off"] .fm-queue-badge,
.fm-root[data-motion-cards="off"] .fm-announce-latest,.fm-root[data-motion-cards="off"] .fm-kao-eye,
.fm-root[data-motion-cards="off"] .fm-kao-mouth,.fm-root[data-motion-cards="off"] .fm-status-preview-label-in{animation:none!important}
.fm-root[data-motion-cards="off"] .fm-stat::before,.fm-root[data-motion-cards="off"] .fm-status-copy-stack>.fm-status-preview-sub{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-tab,.fm-root[data-motion-buttons="off"] .fm-seg button,
.fm-root[data-motion-buttons="off"] .fm-preset,.fm-root[data-motion-buttons="off"] .fm-swatch,
.fm-root[data-motion-buttons="off"] .fm-announce-toggle,.fm-root[data-motion-buttons="off"] .fm-queue-toggle,
.fm-root[data-motion-buttons="off"] .fm-hmenu-item,.fm-root[data-motion-buttons="off"] .fm-hmenu-submit,
.fm-root[data-motion-buttons="off"] .fm-set-nav-link,.fm-root[data-motion-buttons="off"] .fm-announce-rail-btn,
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project,.fm-root[data-motion-buttons="off"] .fm-tab-ind,
.fm-root[data-motion-buttons="off"] .fm-seg-ind,.fm-root[data-motion-buttons="off"] .fm-select{transition:none!important;transform:none!important}
.fm-root[data-motion-buttons="off"] .fm-seg-ind{transform:translateX(calc(var(--fm-seg-index,0) * 100%))!important}
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:hover,.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:active{transform:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-hmenu *,.fm-onboard *,.fm-toast,.fm-toast *,.fm-hbtn-label-in,.fm-kao-glyph,.fm-kao-eye,.fm-kao-mouth,.fm-announce-root *,.fm-seg button,.fm-seg-ind,.fm-preset,.fm-announce-toggle,.fm-swatch,.fm-tab,.fm-switch,.fm-switch::after,.fm-select,.fm-set-nav-link,.fm-announce-rail-btn,.fm-queue-collapse,.fm-queue-collapse .fm-queue-row,.fm-projects-grid>.fm-project,.fm-tab-ind,.fm-status-preview-label-in,.fm-status-copy-stack>.fm-status-preview-sub,.fm-stat::before,.fm-hero-icon::after,.fm-queue-badge,.fm-announce-latest{animation:none!important;transition:none!important}
  .fm-hbtn:hover,.fm-hbtn:active,.fm-btn:hover:not(:disabled),.fm-btn:active:not(:disabled),.fm-projects-grid>.fm-project:hover,.fm-projects-grid>.fm-project:active,.fm-stat:hover,.fm-queue-main:hover,.fm-seg button:hover,.fm-seg button:active,.fm-preset:hover,.fm-preset:active,.fm-announce-toggle:hover,.fm-announce-toggle:active,.fm-swatch:hover,.fm-swatch:active,.fm-tab:active,.fm-switch:hover,.fm-switch:active,.fm-select:hover,.fm-select:active,.fm-set-nav-link:hover,.fm-set-nav-link:active,.fm-announce-rail-btn:hover,.fm-announce-rail-btn:active{transform:none!important}
}
/* === 反馈修复：全局习惯归位、圆角下拉菜单、刷新反馈、文字切换与开关对齐 === */
.fm-settings [id]{scroll-margin-top:58px}
.fm-set-subsection{margin-top:2px}
.fm-set-group-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-set-group-title{display:inline-flex;align-items:center;gap:6px;min-width:0}
.fm-set-group-title .fm-icon{color:var(--fm-accent);flex:none}
/* 自定义下拉：圆角菜单项替代原生 select 的方形弹层 */
.fm-select-menu-wrap{position:relative;vertical-align:middle}
.fm-select-trigger{display:inline-flex;align-items:center;justify-content:flex-start;gap:8px;text-align:left}
.fm-select-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-select-menu-wrap:not(.is-open)>.fm-icon{transform:translateY(-50%)}
.fm-select-menu-wrap.is-open>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) rotate(180deg)}
.fm-select-menu{position:absolute;top:calc(100% + 6px);left:0;right:auto;z-index:30;display:flex;flex-direction:column;gap:2px;
  min-width:100%;width:max-content;max-width:min(260px,78vw);max-height:min(280px,56vh);overflow:auto;padding:5px;box-sizing:border-box;
  border-radius:13px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff);
  box-shadow:0 18px 36px -16px rgba(0,0,0,.34),0 3px 10px rgba(0,0,0,.06);transform-origin:top left;
  animation:fm-select-menu-in .22s var(--fm-spring) both;overscroll-behavior:contain}
@keyframes fm-select-menu-in{from{opacity:0;transform:translateY(-6px) scale(.95)}to{opacity:1;transform:none}}
.fm-select-option{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:32px;padding:6px 9px;box-sizing:border-box;
  border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12px;font-weight:600;
  line-height:1.3;text-align:left;white-space:nowrap;cursor:pointer;
  transition:background-color .15s ease,color .15s ease,transform .28s var(--fm-spring)}
.fm-select-option-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.fm-select-option:hover,.fm-select-option.is-active{background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-select-option.is-selected{color:var(--fm-accent)}
.fm-select-option.is-selected .fm-icon{color:var(--fm-accent);flex:none}
.fm-select-option:active{transform:scale(.98);transition-duration:.08s}
/* 刷新按钮：标签交叉淡入、忙碌时禁用回弹，转圈动画稳定可见 */
.fm-btn-stack>span{opacity:0;transform:translateY(5px);visibility:visible;
  transition:opacity .16s ease,transform .24s var(--fm-spring)}
.fm-btn-stack>span.on{opacity:1;transform:none}
.fm-btn.fm-refresh:disabled,.fm-btn.fm-refresh:disabled:hover,.fm-btn.fm-refresh:disabled:active{transform:none!important;box-shadow:none!important;
  transition:background-color .18s ease,border-color .18s ease,color .18s ease}
.fm-btn.fm-refresh .fm-icon-btn{transform-origin:50% 50%}
@keyframes fm-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.fm-spinning .fm-icon-btn{animation:fm-spin .72s linear infinite;will-change:transform;transition:none}
/* 文本切换与按压：统一正圆角缩放，避免非等比挤压和字重变化造成整行抖动 */
.fm-main.fm-anim{animation:fm-view-fade .16s ease both}
@keyframes fm-view-fade{from{opacity:0}to{opacity:1}}
@keyframes fm-view-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.fm-tab,.fm-tab.on{font-weight:600}
.fm-tab:active{transform:none}
.fm-seg button,.fm-seg button.on{font-weight:600}
.fm-seg button:active:not(:disabled){transform:scale(.97)}
.fm-preset,.fm-preset.on{font-weight:600}
.fm-preset:active:not(:disabled){transform:scale(.97)}
.fm-swatch,.fm-swatch.on{font-weight:600}
.fm-swatch:active{transform:scale(.97)}
.fm-announce-toggle:active{transform:scale(.97)}
.fm-set-nav-link:active{transform:scale(.97)}
.fm-announce-rail-btn,.fm-announce-rail-btn.is-current{font-weight:600}
.fm-announce-rail-btn:active{transform:scale(.97)}
.fm-btn:hover:not(:disabled),.fm-btn.fm-refresh:hover:not(:disabled){transform:translateY(-1px) scale(1.015);box-shadow:0 7px 16px -10px rgba(0,0,0,.38)}
.fm-btn:active:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:translateY(1px) scale(.97);box-shadow:0 1px 3px rgba(0,0,0,.1);transition-duration:.08s}
.fm-select:active{transform:translateY(1px) scale(.98)}
.fm-status-preview-pill{min-width:106px}
.fm-status-preview-label{width:60px;min-width:60px;flex:none;overflow:hidden}
@keyframes fm-hbtn-label-in{0%{opacity:0;transform:translateY(3px)}100%{opacity:1;transform:none}}
@keyframes fm-status-label-in{0%{opacity:0;transform:translateY(3px)}100%{opacity:1;transform:none}}
/* 开关白点与分段滑块垂直居中 */
.fm-switch{box-sizing:border-box}
.fm-switch::after{box-sizing:border-box;border-radius:999px;top:50%;left:2px;margin-top:-8.5px}
.fm-switch[aria-checked="true"]::after{transform:translateX(17px)}
.fm-seg{box-sizing:border-box;align-items:stretch}
.fm-seg-ind{box-sizing:border-box;top:3px;bottom:3px}
.fm-root[data-motion-buttons="off"] .fm-select-menu{animation:none!important}
.fm-root[data-motion-buttons="off"] .fm-select-option{transition:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-select-menu,.fm-select-option,.fm-btn-stack>span{animation:none!important;transition:none!important}
  .fm-select-option:active,.fm-select:active{transform:none!important}
}
/* 裁切修复：滚动容器对称留白，分段滑块不再被父层裁边 */
.fm-root{overflow-x:hidden}
.fm-wrap{width:100%;box-sizing:border-box}
.fm-seg,.fm-tabs{overflow:visible}
.fm-projects-grid{padding:6px 8px 8px!important;margin:-4px -8px -8px!important;scrollbar-width:thin}
.fm-queue{overflow:visible;border-radius:16px}
.fm-side,.fm-outline-list{scrollbar-width:none;-ms-overflow-style:none}
.fm-side::-webkit-scrollbar,.fm-outline-list::-webkit-scrollbar{display:none}
.fm-projects-grid>.fm-project-shell{position:relative;display:flex;min-width:0}
.fm-projects-grid>.fm-project-shell>.fm-project{display:flex;flex-direction:column;align-items:stretch;gap:4px;width:100%;padding:12px 38px 11px 13px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,var(--dsw-alias-bg-layer-1,#fff)));
  box-shadow:0 1px 2px rgba(0,0,0,.015);animation:fm-rise .3s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*16ms);
  transition:transform .22s var(--fm-spring),border-color .18s ease,box-shadow .22s ease,background-color .18s ease}
.fm-projects-grid>.fm-project-shell:hover>.fm-project,.fm-projects-grid>.fm-project-shell:focus-within>.fm-project{transform:translateY(-2px);border-color:var(--fm-accent-line);box-shadow:0 12px 26px -20px rgba(0,0,0,.48);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-projects-grid>.fm-project-shell>.fm-project:active{transform:translateY(0) scale(.994)}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="attention"]{border-color:rgba(217,154,43,.32);background:linear-gradient(155deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 52%)}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-main{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;flex:1;padding-right:0}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-title{font-size:13px;font-weight:650;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-side{display:inline-flex;align-items:center;gap:4px;flex:none;margin-top:1px}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-project-path{display:block;padding:0 0 0 15px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-project-meta{display:flex;flex-wrap:wrap;gap:3px 8px;padding:2px 0 0 15px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="ready"] .fm-orb{background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="attention"] .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18);border:0}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="disabled"] .fm-orb,.fm-projects-grid>.fm-project-shell>.fm-project[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14);border:0}
.fm-project-remove{position:absolute;top:6px;right:6px;z-index:2;width:24px;height:24px;padding:0;display:grid;place-items:center;border:1px solid transparent;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;opacity:0;transform:scale(.94);
  transition:opacity .16s ease,transform .18s var(--fm-spring),color .16s ease,border-color .16s ease,background-color .16s ease}
.fm-project-shell:hover .fm-project-remove,.fm-project-shell:focus-within .fm-project-remove{opacity:1;transform:translateY(-2px)}
.fm-project-remove:hover{color:var(--dsw-alias-state-error-primary,#cf222e);border-color:rgba(207,34,46,.22);background:rgba(207,34,46,.06)}
.fm-project-remove:active{transform:scale(.92)}
@media (hover:none){.fm-project-remove{opacity:.78;transform:none}}
/* 设置导航定位后的边框闪烁 */
.fm-card.fm-set-flash{border-color:var(--fm-accent-line)!important;box-shadow:0 0 0 3px var(--fm-accent-soft),0 12px 30px -24px rgba(0,0,0,.42)!important}
/* 历史差异展开/收起过渡 */
.fm-hist-detail-wrap{display:grid;grid-template-rows:0fr;opacity:0;pointer-events:none;transition:grid-template-rows .34s var(--fm-spring),opacity .22s ease}
.fm-hist-detail-wrap[data-open="true"]{grid-template-rows:1fr;opacity:1;pointer-events:auto}
.fm-hist-detail-inner{min-height:0;overflow:hidden}
.fm-hist-detail-inner>.fm-hist-detail{margin-bottom:0}
.fm-root[data-motion-cards="off"] .fm-hist-detail-wrap{transition:none}
/* 概览：流线直接接在分类节点之间，跟随节点滚动与伸缩，不再用独立绝对定位 SVG 覆盖层 */
.fm-flow-card{overflow:hidden}
.fm-cat-flow{position:relative;margin:2px -4px 0;padding:2px 0 0;isolation:isolate;--fm-cat-gap:clamp(16px,3.2vw,42px)}
.fm-cat-rail{position:relative;z-index:1;display:flex;gap:var(--fm-cat-gap);overflow-x:auto;overflow-y:visible;padding:8px 12px 10px;scrollbar-width:none}
.fm-cat-rail::-webkit-scrollbar{display:none}
.fm-cat-node{flex:1 1 188px;max-width:270px;background:var(--dsw-alias-bg-layer-1,#fff);position:relative;z-index:1}
.fm-cat-node:hover{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 10px 22px -15px rgba(0,0,0,.38)}
.fm-cat-node::before{content:'';position:absolute;left:calc(100% + 1px);top:50%;width:calc(var(--fm-cat-gap) - 2px);height:1px;transform:translateY(-50%);pointer-events:none;
  background:linear-gradient(90deg,color-mix(in srgb,var(--fm-accent) 12%,transparent),color-mix(in srgb,var(--fm-accent) 36%,transparent) 50%,color-mix(in srgb,var(--fm-accent) 12%,transparent))}
.fm-cat-node::after{content:'';position:absolute;left:calc(100% + 1px);top:50%;width:calc(var(--fm-cat-gap) - 2px);height:2px;transform:translateY(-50%);pointer-events:none;border-radius:999px;opacity:.72;
  background-image:repeating-linear-gradient(90deg,var(--fm-accent) 0 6px,transparent 6px 15px);background-size:15px 100%;animation:fm-stream-dash 2.4s linear infinite}
.fm-cat-node:last-child::before,.fm-cat-node:last-child::after{display:none}
.fm-cat-flow[data-animated="false"] .fm-cat-node::after{animation:none}
.fm-cat-flow.is-pulsing .fm-cat-node::before{animation:fm-cat-burst 1.15s var(--fm-ease) both}
.fm-cat-flow.is-pulsing .fm-cat-node{animation:fm-cat-node-glow 1.05s var(--fm-ease) both}
@keyframes fm-stream-dash{from{background-position-x:0}to{background-position-x:15px}}
@keyframes fm-cat-burst{0%{opacity:.55;box-shadow:none}35%{opacity:1;box-shadow:0 0 7px 1px var(--fm-accent-soft)}100%{opacity:.55;box-shadow:none}}
@keyframes fm-cat-node-glow{0%{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}40%{border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}100%{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}}
/* 神经流（全局只读展示页） */
.fm-neural-board{padding:8px 17px 12px}
.fm-neural-lane{display:grid;grid-template-columns:minmax(170px,208px) minmax(0,1fr);gap:14px;align-items:center;padding:13px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-neural-lane:first-child{border-top:0}
.fm-neural-src{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:10px 11px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(155deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 66%);color:inherit;font:inherit;text-align:left;cursor:pointer;
  transition:border-color .18s ease,transform .18s var(--fm-spring),box-shadow .18s ease}
.fm-neural-src:hover{border-color:var(--fm-accent-line);transform:translateY(-1px);box-shadow:0 8px 20px -16px rgba(0,0,0,.4)}
.fm-neural-src-top{display:flex;align-items:center;gap:7px;min-width:0;width:100%}
.fm-neural-src-name{font-size:12.5px;font-weight:650;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-neural-src-meta{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.45;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.fm-neural-track{position:relative;min-width:0;overflow-x:auto;overflow-y:visible;scrollbar-width:none;padding:5px 2px 7px;isolation:isolate;--fm-neural-gap:12px}
.fm-neural-track::-webkit-scrollbar{display:none}
.fm-neural-nodes{position:relative;z-index:1;display:flex;align-items:stretch;gap:var(--fm-neural-gap);min-width:max-content}
.fm-neural-node{display:inline-flex;align-items:center;gap:6px;padding:7px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;position:relative;
  transition:border-color .16s ease,color .16s ease,transform .18s var(--fm-spring),box-shadow .16s ease}
.fm-neural-node::after{content:'';position:absolute;left:calc(100% + 1px);top:50%;width:calc(var(--fm-neural-gap) - 2px);height:2px;transform:translateY(-50%);pointer-events:none;border-radius:999px;opacity:.66;
  background-image:repeating-linear-gradient(90deg,var(--fm-accent) 0 6px,transparent 6px 15px);background-size:15px 100%;animation:fm-stream-dash 2.4s linear infinite}
.fm-neural-node:last-child::after{display:none}
.fm-cat-flow[data-animated="false"] .fm-neural-node::after{animation:none}
.fm-neural-node:hover{border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px);box-shadow:0 6px 16px -12px rgba(0,0,0,.35)}
.fm-neural-node .fm-icon{color:var(--fm-accent)}
.fm-neural-node-count{color:var(--dsw-alias-label-tertiary,#8b949e);font-variant-numeric:tabular-nums;font-size:10.5px}
.fm-neural-empty{display:flex;align-items:center;gap:7px;padding:8px 2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-neural-summary{display:flex;flex-wrap:wrap;gap:6px 10px;margin:0 0 10px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-neural-summary strong{color:var(--dsw-alias-label-primary,#1f2328);font-weight:650}
@container fm (max-width:640px){
  .fm-neural-lane{grid-template-columns:minmax(0,1fr);gap:2px}
}
/* 规则卡片（概览内展示与编辑） */
.fm-rules-card .fm-rule-tabs{display:inline-flex;gap:3px;padding:3px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-rule-tabs button{border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;padding:4px 9px;cursor:pointer}
.fm-rule-tabs button.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);font-weight:650;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.fm-rule-preview{margin:0;padding:10px 12px;height:180px;min-height:180px;max-height:180px;box-sizing:border-box;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-rule-edit-area{margin:0;height:180px;min-height:180px;max-height:180px;resize:none;box-sizing:border-box;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.65}
.fm-rule-reveal{display:grid;grid-template-rows:0fr;opacity:0;pointer-events:none;margin-top:0;
  transition:grid-template-rows .32s var(--fm-spring),opacity .2s ease,margin-top .32s var(--fm-spring)}
.fm-rule-reveal[data-open="true"]{grid-template-rows:1fr;opacity:1;pointer-events:auto;margin-top:8px}
.fm-rule-reveal-inner{min-height:0;overflow:hidden}
.fm-rule-reveal .fm-rule-empty{height:180px;box-sizing:border-box;display:flex;align-items:center}
.fm-rule-actions{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}
.fm-rule-head-actions{flex:none;display:inline-flex;align-items:center;gap:8px}
.fm-rule-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;flex-wrap:wrap}
.fm-rule-empty{padding:14px 12px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.16));background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;line-height:1.55}
.fm-rule-meta-line{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);margin-top:4px}
/* 本地注入预览 */
.fm-inject-card .fm-inject-body{margin-top:4px}
.fm-inject-pre{margin:8px 0 0;padding:10px 12px;max-height:250px;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-inject-empty{padding:12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;line-height:1.55}
.fm-inject-meta{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.5}
.fm-inject-warn{color:#9a6714}
/* 项目级记忆节律 / 衰退与整理提醒 */
.fm-decay{display:flex;flex-direction:column;padding:10px 12px;margin-bottom:12px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  transition:border-color .2s ease,background-color .2s ease}
.fm-decay.is-overdue{border-color:rgba(217,154,43,.34);background:linear-gradient(135deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 58%)}
.fm-decay-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;width:100%;min-width:0}
.fm-decay-main{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 240px}
.fm-decay-icon{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-decay.is-overdue .fm-decay-icon{background:rgba(217,154,43,.14);color:#b7791f}
.fm-decay-text{min-width:0}
.fm-decay-title{font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);line-height:1.4}
.fm-decay-sub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.5;margin-top:1px}
.fm-decay-side{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.fm-decay-chips{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
.fm-decay-chip{display:inline-flex;align-items:center;height:22px;padding:0 7px;border:1px solid transparent;border-radius:7px;font:inherit;font-size:10.5px;white-space:nowrap;cursor:pointer;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a);transition:border-color .16s ease,background-color .16s ease,transform .16s var(--fm-spring),color .16s ease}
.fm-decay-chip:hover:not(:disabled){border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px)}
.fm-decay-chip:active:not(:disabled){transform:translateY(0) scale(.96)}
.fm-decay-chip:disabled{opacity:.56;cursor:default}
.fm-decay-chip.is-fading{background:rgba(217,154,43,.12);color:#9a6714}
.fm-decay-chip.is-dormant{background:rgba(139,148,158,.14);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-decay-chip[aria-expanded="true"]{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:650}
.fm-decay-chip.is-fading[aria-expanded="true"]{border-color:rgba(217,154,43,.38);background:rgba(217,154,43,.2);color:#805610}
.fm-decay-detail{margin-top:9px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));width:100%;min-width:0}
.fm-decay-detail-label{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);margin-bottom:5px}
.fm-decay-detail-list{display:flex;flex-wrap:wrap;gap:5px}
.fm-decay-item{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11px;line-height:1.4;cursor:pointer;text-align:left;
  transition:border-color .16s ease,color .16s ease,transform .16s var(--fm-spring)}
.fm-decay-item:hover{border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px)}
.fm-decay-item-age{font-size:10px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-decay-detail-empty{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-decay .fm-btn{min-height:28px;padding:0 10px;font-size:11.5px;min-width:96px;justify-content:center}
.fm-hit-reason{display:inline-flex;align-items:center;height:18px;padding:0 5px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:600;white-space:nowrap}
.fm-item-age{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-item-row .fm-item-side{flex-wrap:wrap;justify-content:flex-end}
/* 写入成功脉冲 */
@keyframes fm-dot-burst{0%{box-shadow:0 0 0 3px var(--fm-accent-soft)}42%{box-shadow:0 0 0 7px var(--fm-accent-soft)}100%{box-shadow:0 0 0 3px var(--fm-accent-soft)}}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:fm-dot-pop .42s var(--fm-spring) both,fm-dot-burst .95s ease-out both}
.fm-root[data-motion="reduced"] .fm-cat-node::after,.fm-root[data-motion="reduced"] .fm-neural-node::after,.fm-root[data-motion="reduced"] .fm-cat-flow.is-pulsing .fm-cat-node::before,.fm-root[data-motion="reduced"] .fm-cat-flow.is-pulsing .fm-cat-node{animation:none!important}
.fm-root[data-motion="reduced"] .fm-rule-reveal{transition:none}
.fm-root[data-motion="reduced"] :is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-cat-node::after,.fm-neural-node::after,.fm-cat-flow.is-pulsing .fm-cat-node::before,.fm-cat-flow.is-pulsing .fm-cat-node{animation:none!important}
  :is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:none!important}
}
.fm-neural-src-top .fm-orb{flex:none}
.fm-rule-btn{min-width:96px;justify-content:center}
.fm-delete-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fm-hub .fm-hero-actions{flex-wrap:wrap;justify-content:flex-end}
.fm-card-head{flex-wrap:wrap}
.fm-rules-card .fm-card-head>div:first-child{min-width:0;flex:1 1 220px}
.fm-rule-tabs{flex:none}
.fm-rule-tabs button{white-space:nowrap}
.fm-cat-rail{gap:var(--fm-cat-gap);padding:8px 12px 10px}
.fm-cat-node{flex:1 1 188px;max-width:270px}
@container fm (max-width:640px){
  .fm-cat-flow{--fm-cat-gap:12px}
  .fm-cat-rail{gap:12px;padding:8px 2px 10px}
  .fm-cat-node{flex:1 0 172px}
}
/* 项目记忆会话视图由宿主 .scrollBody 负责滚动：插件根节点不再建立嵌套滚动容器，避免滚轮事件被吞。 */
:has(> .fm-root[data-fm-scroll="host"]){min-width:0;min-height:0}
.fm-root[data-fm-scroll="host"]{height:auto;max-height:none;min-height:0;overflow:visible;overflow-anchor:none}
/* 记忆写法：五种预设以卡片呈现，并实时展示当前写法的写入示例 */
.fm-style-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;width:100%;margin-top:7px}
.fm-style-option{display:flex;flex-direction:column;align-items:stretch;gap:3px;min-width:0;padding:8px 9px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,transparent);color:var(--dsw-alias-label-primary,#1f2328);text-align:left;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .18s ease,transform .26s var(--fm-spring)}
.fm-style-option:hover:not(:disabled){border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-style-option:active:not(:disabled){transform:scale(.98)}
.fm-style-option.on{border-color:var(--fm-accent-line);background:linear-gradient(145deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent-soft) 35%,transparent) 62%,transparent),var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 8px 18px -16px var(--fm-accent)}
.fm-style-option:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-style-option:disabled{opacity:.55;cursor:not-allowed}
.fm-style-head{display:flex;align-items:center;gap:6px;min-width:0;line-height:1.35}
.fm-style-dot{position:relative;flex:none;width:9px;height:9px;border-radius:50%;box-sizing:border-box;border:1.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));background:transparent;transition:background-color .16s ease,border-color .16s ease,box-shadow .16s ease}
.fm-style-option.on .fm-style-dot{border-color:var(--fm-accent);background:var(--fm-accent);box-shadow:inset 0 0 0 2px var(--dsw-alias-bg-layer-1,#fff)}
.fm-style-name{min-width:0;font-size:11.5px;font-weight:650;line-height:1.35;color:var(--dsw-alias-label-primary,#1f2328);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-style-option.on .fm-style-name{color:var(--fm-accent)}
.fm-style-desc{display:block;font-size:10.5px;line-height:1.48;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-style-option.on .fm-style-desc{color:var(--dsw-alias-label-secondary,#57606a)}
.fm-style-example{display:flex;align-items:baseline;gap:8px;width:100%;margin-top:8px;padding:8px 9px;border-radius:9px;border:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 48%,transparent)}
.fm-style-example-label{flex:none;font-size:9.5px;font-weight:650;letter-spacing:.05em;color:var(--dsw-alias-label-tertiary,#8b949e);text-transform:uppercase;white-space:nowrap}
.fm-style-example-text{min-width:0;font-size:10.5px;line-height:1.58;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
@container fm (max-width:360px){
  .fm-style-grid{grid-template-columns:1fr}
  .fm-style-example{flex-direction:column;gap:3px}
}
.fm-root[data-motion-buttons="off"] .fm-style-option{transition:none}
.fm-inject-card{overflow-anchor:none}
.fm-inject-card .fm-card-head>div:first-child{min-width:0;flex:1 1 180px}
.fm-inject-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;flex:none;max-width:100%}
.fm-inject-refresh{width:32px;min-width:32px;padding:0}
.fm-inject-meter{height:5px;margin-top:8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.08)) 75%,transparent);overflow:hidden}
.fm-inject-meter-fill{display:block;height:100%;border-radius:inherit;background:var(--fm-accent);transition:width .35s ease}
.fm-inject-meter.is-warn .fm-inject-meter-fill{background:var(--dsw-alias-state-warning-primary,#d29922)}
.fm-mark{padding:0 1px;border-radius:3px;background:color-mix(in srgb,var(--fm-accent) 22%,transparent);color:inherit;font-weight:650}
.fm-outline-head-side{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap}
.fm-dir-toggle-all{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-hub-clear{min-height:30px;height:30px;padding:0 9px;font-size:11px}
.fm-root[data-motion-buttons="off"] .fm-inject-meter-fill{transition:none}
.fm-hist-search-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}
.fm-hist-filter{flex:1 1 220px;max-width:480px}
.fm-hist-title-hit{display:inline-flex;align-items:center;max-width:220px;height:19px;padding:0 6px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-hist-fold-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 9px;padding:5px 7px 5px 9px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-hist-fold-note{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hist-fold-toggle{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-habits-meta{display:flex;align-items:center;gap:6px 9px;flex-wrap:wrap;min-width:0}
.fm-habits-dirty{display:inline-flex;align-items:center;height:19px;padding:0 6px;border-radius:6px;background:rgba(217,154,43,.13);color:#986510;font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-habits-shortcut{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-health-risks{margin-top:8px;padding-top:8px;border-top:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-health-subtitle{font-size:11.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-risk-list{margin-top:3px;color:#9a6714}
.fm-conflicts{margin-top:10px;padding:10px;border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflicts-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.fm-conflicts-title{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-conflicts-title .fm-icon{color:#b7791f}
.fm-conflicts-count{font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-list{display:flex;flex-direction:column;gap:8px}
.fm-conflict-item{padding:9px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflict-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-kind{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;background:rgba(217,154,43,.14);color:#986510;font-weight:600}
.fm-conflict-titles{font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-conflict-line{display:flex;align-items:flex-start;gap:6px;margin-top:4px;font-size:11.5px;line-height:1.55}
.fm-conflict-badge{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:700}
.fm-conflict-line code{min-width:0;padding:2px 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;white-space:pre-wrap;word-break:break-word}
.fm-conflict-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px}
.fm-conflict-actions .fm-btn{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-conflict-edit{margin-top:7px;padding-top:7px;border-top:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflict-textarea{width:100%;min-height:72px;box-sizing:border-box;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11.5px;line-height:1.55;resize:vertical}
.fm-conflict-hint{margin-top:4px;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-note{margin:0 0 8px}
.fm-inject-breakdown{margin-top:8px;padding:7px 9px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-inject-breakdown-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;font-size:10.5px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-inject-remaining{color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-inject-part-list{display:flex;flex-wrap:wrap;gap:5px}
.fm-inject-part{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));font-size:10.5px;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap}
.fm-inject-part.is-cut{border-color:rgba(210,153,34,.45);background:rgba(210,153,34,.10);color:#986510}
.fm-inject-part-num{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-inject-cut-note{margin-top:5px;font-size:10.5px;line-height:1.45;color:#986510}
/* 交互与视觉打磨：导航吸顶、阅读进度、可筛选统计卡与页脚回到顶部 */
.fm-tabs-anchor{display:block;width:0;height:0;padding:0;margin:0;overflow:hidden;pointer-events:none}
.fm-tabs{position:sticky;top:0;z-index:9;isolation:isolate;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 92%,transparent);
  -webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15);
  transition:border-color .2s ease,box-shadow .2s ease}
.fm-tabs[data-pinned="true"]{border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 10px 26px -16px rgba(0,0,0,.42),0 1px 2px rgba(0,0,0,.04)}
.fm-root[data-fm-tab="settings"] .fm-tabs{position:relative;top:auto}
.fm-tab-progress{position:absolute;left:9px;right:9px;bottom:1px;height:2px;border-radius:999px;pointer-events:none;z-index:2;
  background:linear-gradient(90deg,var(--fm-accent),color-mix(in srgb,var(--fm-accent) 55%,transparent));
  transform:scaleX(var(--fm-progress,0));transform-origin:left center;opacity:.9;transition:transform .12s linear}
.fm-root[data-motion="reduced"] .fm-tab-progress,.fm-root[data-motion-tabs="off"] .fm-tab-progress,.fm-root[data-motion-tabs="off"] .fm-tabs{transition:none!important}
.fm-stat .n{display:block}
.fm-stat[data-interactive="true"]{cursor:pointer;appearance:none;font:inherit;color:inherit;text-align:left;width:100%;box-sizing:border-box;margin:0}
.fm-stat[data-interactive="true"]:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-stat[data-active="true"]{border-color:var(--fm-accent-line);
  background:linear-gradient(155deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 68%);
  box-shadow:0 1px 2px rgba(0,0,0,.02),0 0 0 2px var(--fm-accent-soft)}
.fm-stat[data-active="true"] .fm-stat-icon{box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-root[data-motion-buttons="off"] .fm-stat[data-interactive="true"]:active{transform:none!important}
`

    async function request(url, timeout = 15000, init = {}) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          ...init,
          headers: { accept: 'application/json', ...(init.headers ?? {}) },
          signal: controller.signal,
        })
        let data = null
        try { data = await response.json() } catch { data = null }
        if (!response?.ok || data?.ok === false || data === null) {
          const reason = (data && (data.message || data.error || data.failure?.message)) || (response ? `HTTP ${response.status}` : 'network')
          const error = new Error(reason)
          error.status = response ? response.status : 0
          error.code = data?.code ?? data?.failure?.code ?? ''
          error.command = typeof data?.command === 'string' ? data.command : ''
          throw error
        }
        return data
      } catch (error) {
        if (error instanceof Error && error.status !== undefined) throw error
        const wrapped = new Error(error instanceof Error ? error.message : String(error))
        wrapped.status = 0
        wrapped.code = error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK'
        throw wrapped
      } finally {
        clearTimeout(timer)
      }
    }

    function errorTextFor(t, failure) {
      const status = Number(failure?.status ?? 0)
      if (failure?.code === 'DISABLED') return t('error.disabled')
      if (failure?.code === 'FORBIDDEN') return t('error.forbidden')
      if (failure?.code === 'SETTINGS_UNAVAILABLE') return t('error.settingsUnavailable')
      if (failure?.code === 'TIMEOUT') return t('error.timeout')
      if (failure?.code === 'NETWORK') return t('error.network')
      if (status === 401 || status === 403) return t('error.auth', { status })
      if (status === 404 && !failure?.code) return t('error.route')
      return t('error.load', { message: failure?.message ?? String(failure) })
    }

    async function copyText(value) {
      const text = String(value ?? '')
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch { /* 回退到选择复制 */ }
      try {
        if (typeof document === 'undefined' || !document.body) return false
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    // ---- DeepSeek 输入框桥接（官方 conversation.input.left 槽位）----
    // 宿主通过标准 props 把当前会话的 inputActions 与 useInput 注入槽位；
    // 这里只做捕获与转发，不修改宿主状态，也不直接操作输入框内部实现。
    const composerBridge = {
      actions: null,
      sessionId: '',
      draft: '',
      hasDraft: false,
    }

    function ComposerBridge(props) {
      const useInput = props?.useInput
      let draftValue
      if (typeof useInput === 'function') {
        try { draftValue = useInput((state) => state?.draft) } catch { draftValue = undefined }
      }
      const actions = props?.inputActions ?? null
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      if (actions !== null && typeof actions === 'object' && typeof actions.setDraft === 'function') {
        const changed = composerBridge.actions !== actions || composerBridge.sessionId !== sessionId
        composerBridge.actions = actions
        composerBridge.sessionId = sessionId
        if (typeof draftValue === 'string') {
          composerBridge.draft = draftValue
          composerBridge.hasDraft = true
        } else if (changed) {
          composerBridge.draft = ''
          composerBridge.hasDraft = false
        }
      }
      useEffect(() => () => {
        if (composerBridge.actions === actions) {
          composerBridge.actions = null
          composerBridge.sessionId = ''
          composerBridge.draft = ''
          composerBridge.hasDraft = false
        }
      }, [actions])
      return null
    }

    /**
     * 把提示词写进当前对话输入框并聚焦；已有草稿时追加而不是覆盖。
     * 返回 'filled' | 'appended' | 'exists' | false。
     */
    function insertPromptToComposer(value) {
      const clean = String(value ?? '')
      if (clean === '') return false
      const bridge = composerBridge
      const actions = bridge.actions
      if (actions === null || typeof actions !== 'object' || typeof actions.setDraft !== 'function') {
        noteHostComposerResult('failed', 'bridge-unavailable')
        return false
      }
      // 输入框已卸载或隐藏时不再写入宿主编辑器，避免对已销毁的编辑器更新导致空白页。
      const probe = hostComposerLookup(bridge.sessionId)
      const editor = probe.element
      if (editor === null) {
        noteHostComposerResult('failed', !probe.supported ? 'dom-unavailable' : probe.source === 'query-error' ? 'dom-query-failed' : 'editor-missing')
        return false
      }
      if (!isNodeVisible(editor)) {
        noteHostComposerResult('failed', 'editor-hidden')
        return false
      }
      const current = bridge.hasDraft && typeof bridge.draft === 'string' ? bridge.draft : ''
      let next = clean
      let mode = 'filled'
      if (current.trim() !== '') {
        if (current.includes(clean.trim())) {
          mode = 'exists'
          next = current
        } else {
          mode = 'appended'
          next = `${current.replace(/\s+$/, '')}\n\n${clean}`
        }
      }
      if (mode !== 'exists') {
        try { actions.setDraft(next) } catch {
          noteHostComposerResult('failed', 'set-draft-failed')
          return false
        }
        bridge.draft = next
        bridge.hasDraft = true
      }
      scheduleComposerFocus(bridge.sessionId)
      noteHostComposerResult(mode)
      return mode
    }

    /**
     * 提示词投放：优先填入并聚焦 DeepSeek 输入框，同时复制到剪贴板；输入框不可用时回退为单纯复制。
     * 返回 'filled' | 'appended' | 'exists' | 'copied' | 'failed'。
     */
    async function deliverPrompt(value) {
      const clean = String(value ?? '')
      if (clean === '') return 'failed'
      const inserted = insertPromptToComposer(clean)
      let copied = false
      try { copied = await copyText(clean) } catch { copied = false }
      if (inserted !== false) return inserted
      if (copied) {
        markHostComposerCopied()
        return 'copied'
      }
      noteHostComposerResult('failed', currentHostComposerIssue() || 'clipboard-failed')
      return 'failed'
    }

    function promptResultKey(t, mode, fallbackKey) {
      if (mode === 'filled') return t('toast.promptFilled')
      if (mode === 'appended') return t('toast.promptAppended')
      if (mode === 'exists') return t('toast.promptAlready')
      if (mode === 'copied') return t(fallbackKey)
      return t('toast.copyFailed')
    }

    function Icon(props) {
      const size = props?.size ?? 16
      const name = props?.name ?? 'file'
      let body
      switch (name) {
        case 'clock':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 7.5V12l3 2' })]
          break
        case 'refresh':
          body = [h('path', { key: 'a', d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('path', { key: 'b', d: 'M20 4v5h-5' })]
          break
        case 'close':
          body = [h('path', { key: 'a', d: 'M6 6l12 12M18 6L6 18' })]
          break
        case 'copy':
          body = [h('rect', { key: 'a', x: 9, y: 9, width: 11, height: 11, rx: 2 }), h('path', { key: 'b', d: 'M5 15V5a2 2 0 0 1 2-2h10' })]
          break
        case 'edit':
          body = [h('path', { key: 'a', d: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z' }), h('path', { key: 'b', d: 'M13.5 6.5l4 4' })]
          break
        case 'check':
          body = [h('path', { key: 'a', d: 'M5 12.5l4.5 4.5L19 6.5' })]
          break
        case 'home':
          body = [h('path', { key: 'a', d: 'M4 10.5L12 4l8 6.5' }), h('path', { key: 'b', d: 'M6.5 9.5V20h11V9.5' }), h('path', { key: 'c', d: 'M10 20v-5h4v5' })]
          break
        case 'settings':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 3 }), h('path', { key: 'b', d: 'M12 2.8v2.4M12 18.8v2.4M4.2 7.2l2 1.2M17.8 15.6l2 1.2M4.2 16.8l2-1.2M17.8 8.4l2-1.2' })]
          break
        case 'sliders':
          body = [h('path', { key: 'a', d: 'M5 7h14M5 12h14M5 17h14' }), h('circle', { key: 'b', cx: 9, cy: 7, r: 1.8 }), h('circle', { key: 'c', cx: 15, cy: 12, r: 1.8 }), h('circle', { key: 'd', cx: 10, cy: 17, r: 1.8 })]
          break
        case 'shield':
          body = [h('path', { key: 'a', d: 'M12 3.5l7 2.8v5.4c0 4.1-2.9 7.5-7 8.8-4.1-1.3-7-4.7-7-8.8V6.3z' }), h('path', { key: 'b', d: 'M9 12l2.2 2.2L15.2 10' })]
          break
        case 'flow':
          body = [h('rect', { key: 'a', x: 3.5, y: 4.5, width: 6, height: 5, rx: 1.5 }), h('rect', { key: 'b', x: 14.5, y: 14.5, width: 6, height: 5, rx: 1.5 }), h('path', { key: 'c', d: 'M9.5 7h3a2 2 0 0 1 2 2v5.5' })]
          break
        case 'wrench':
          body = [h('path', { key: 'a', d: 'M14.5 6.5a4 4 0 0 0 4.8 4.8l-8 8a2 2 0 0 1-2.8-2.8l8-8a4 4 0 0 0-2-2z' })]
          break
        case 'tag':
          body = [h('path', { key: 'a', d: 'M4 5.5h7.5L20 14l-6 6-8.5-8.5z' }), h('circle', { key: 'b', cx: 8.5, cy: 9.5, r: 1.2 })]
          break
        case 'layers':
          body = [h('path', { key: 'a', d: 'M12 3l9 5-9 5-9-5z' }), h('path', { key: 'b', d: 'M3 12l9 5 9-5' }), h('path', { key: 'c', d: 'M3 16l9 5 9-5' })]
          break
        case 'text':
          body = [h('path', { key: 'a', d: 'M5 7h14M5 12h10M5 17h7' })]
          break
        case 'list':
          body = [h('path', { key: 'a', d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' })]
          break
        case 'clock':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 7.5V12l3 2' })]
          break
        case 'chevron':
          body = [h('path', { key: 'a', d: 'M9 6l6 6-6 6' })]
          break
        case 'up':
          body = [h('path', { key: 'a', d: 'M12 19V5M6.5 10.5L12 5l5.5 5.5' })]
          break
        case 'down':
          body = [h('path', { key: 'a', d: 'M6 9l6 6 6-6' })]
          break
        case 'back':
          body = [h('path', { key: 'a', d: 'M15 6l-6 6 6 6' })]
          break
        case 'inbox':
          body = [h('path', { key: 'a', d: 'M4 13l2.5-7h11L20 13v6H4z' }), h('path', { key: 'b', d: 'M4 13h5l1 2h4l1-2h5' })]
          break
        case 'send':
          body = [h('path', { key: 'a', d: 'M20 4L3.5 10.5l6.2 2.4L12 19l3-5.2z' }), h('path', { key: 'b', d: 'M9.7 12.9L20 4' })]
          break
        case 'alert':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('path', { key: 'b', d: 'M12 8v5M12 16.5h.01' })]
          break
        case 'search':
          body = [h('circle', { key: 'a', cx: 11, cy: 11, r: 6.5 }), h('path', { key: 'b', d: 'M16 16l4 4' })]
          break
        case 'globe':
          body = [h('circle', { key: 'a', cx: 12, cy: 12, r: 8.5 }), h('ellipse', { key: 'b', cx: 12, cy: 12, rx: 3.8, ry: 8.5 }), h('path', { key: 'c', d: 'M3.8 12h16.4' })]
          break
        case 'heart':
          body = [h('path', { key: 'a', d: 'M12 20.2s-7.2-4.4-7.2-9.6a4.1 4.1 0 0 1 7.2-2.7 4.1 4.1 0 0 1 7.2 2.7c0 5.2-7.2 9.6-7.2 9.6z' })]
          break
        case 'star':
          body = [h('path', { key: 'a', d: 'M12 3.8l2.55 5.17 5.71.83-4.13 4.03.98 5.69L12 16.84l-5.11 2.68.98-5.69L3.74 9.8l5.71-.83z' })]
          break
        case 'bell':
          body = [h('path', { key: 'a', d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z' }), h('path', { key: 'b', d: 'M10 20.5a2.2 2.2 0 0 0 4 0' })]
          break
        case 'spark':
          body = [h('path', { key: 'a', d: 'M12 3.5l1.7 4.8L18.5 10l-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7z' }), h('path', { key: 'b', d: 'M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z' })]
          break
        case 'book':
        case 'file':
        default:
          body = [h('path', { key: 'a', d: 'M6 3.5h9.5L19 7v13.5H6z' }), h('path', { key: 'b', d: 'M15 3.5V7h4' }), h('path', { key: 'c', d: 'M9 12h7M9 15.5h7M9 18h4' })]
      }
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        className: `fm-icon fm-icon-${name}`,
      }, ...body)
    }

    // 插件根节点可能随宿主切换滚动责任：会话视图由 .scrollBody 滚动，总控台由 .fm-root 自身滚动。
    function isScrollableNode(node) {
      if (!node || node.nodeType !== 1 || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return false
      const view = window.getComputedStyle(node)
      if (!view || !/(auto|scroll|overlay)/.test(String(view.overflowY || ''))) return false
      return node.scrollHeight > node.clientHeight + 1
    }

    function findScrollContainer(node) {
      let current = node && node.nodeType === 1 ? node : null
      while (current) {
        if (isScrollableNode(current)) return current
        current = current.parentElement ?? null
      }
      return null
    }

    function prefersReducedMotion() {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
      try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch { return false }
    }

    function scrollToRootTop(root, motion) {
      if (!root) return
      const scroller = findScrollContainer(root) || root
      const behavior = motion === 'reduced' || prefersReducedMotion() ? 'auto' : 'smooth'
      if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0, behavior })
      else scroller.scrollTop = 0
    }

    // 只更新自己的 DOM 属性和 CSS 变量，避免滚动时触发整个面板重渲染。
    function ScrollProgressLine(props) {
      const barRef = useRef(null)
      const rootRef = props?.rootRef
      const anchorRef = props?.anchorRef
      const sticky = props?.sticky !== false
      useEffect(() => {
        const root = rootRef?.current
        if (!root || typeof window === 'undefined') return undefined
        let scroller = null
        let raf = 0
        let resizeObserver = null
        const scheduleFrame = typeof window.requestAnimationFrame === 'function'
          ? (fn) => window.requestAnimationFrame(fn)
          : (fn) => setTimeout(fn, 16)
        const cancelFrame = typeof window.cancelAnimationFrame === 'function'
          ? (id) => window.cancelAnimationFrame(id)
          : (id) => clearTimeout(id)
        const measure = () => {
          raf = 0
          const bar = barRef.current
          if (!bar) return
          const anchor = anchorRef?.current
          let progress = 0
          let pinned = false
          if (scroller && scroller.isConnected) {
            const max = scroller.scrollHeight - scroller.clientHeight
            if (max > 1) progress = Math.max(0, Math.min(1, scroller.scrollTop / max))
            if (anchor) {
              const scrollerRect = scroller.getBoundingClientRect()
              const anchorRect = anchor.getBoundingClientRect()
              pinned = sticky && scroller.scrollTop > 1 && anchorRect.top <= scrollerRect.top + 2 && anchorRect.bottom > scrollerRect.top + 1
            }
          }
          if (anchor) anchor.dataset.pinned = pinned ? 'true' : 'false'
          bar.style.setProperty('--fm-progress', progress.toFixed(3))
        }
        const schedule = () => { if (raf === 0) raf = scheduleFrame(measure) }
        const bind = () => {
          const next = findScrollContainer(root)
          if (next !== scroller) {
            if (scroller) scroller.removeEventListener('scroll', schedule)
            scroller = next
            if (scroller) {
              scroller.addEventListener('scroll', schedule, { passive: true })
              if (resizeObserver) resizeObserver.observe(scroller)
            }
          }
          schedule()
        }
        bind()
        if (typeof window.ResizeObserver === 'function') {
          resizeObserver = new window.ResizeObserver(bind)
          resizeObserver.observe(root)
          if (root.firstElementChild) resizeObserver.observe(root.firstElementChild)
          if (scroller) resizeObserver.observe(scroller)
        }
        window.addEventListener('resize', bind)
        return () => {
          if (raf !== 0) cancelFrame(raf)
          if (scroller) scroller.removeEventListener('scroll', schedule)
          if (resizeObserver) resizeObserver.disconnect()
          window.removeEventListener('resize', bind)
        }
      }, [rootRef, anchorRef, sticky])
      return h('span', { ref: barRef, className: 'fm-tab-progress', 'aria-hidden': 'true' })
    }

    function PluginFoot(props) {
      const { rootRef, motion, t } = props ?? {}
      const [canScroll, setCanScroll] = useState(false)
      useEffect(() => {
        const root = rootRef?.current
        if (!root || typeof window === 'undefined') return undefined
        let scroller = null
        let raf = 0
        let resizeObserver = null
        const scheduleFrame = typeof window.requestAnimationFrame === 'function'
          ? (fn) => window.requestAnimationFrame(fn)
          : (fn) => setTimeout(fn, 16)
        const cancelFrame = typeof window.cancelAnimationFrame === 'function'
          ? (id) => window.cancelAnimationFrame(id)
          : (id) => clearTimeout(id)
        const measure = () => {
          raf = 0
          const scrollable = Boolean(scroller && scroller.scrollHeight > scroller.clientHeight + 1)
          setCanScroll((prev) => (prev === scrollable ? prev : scrollable))
        }
        const schedule = () => { if (raf === 0) raf = scheduleFrame(measure) }
        const bind = () => {
          const next = findScrollContainer(root)
          if (next !== scroller) {
            scroller = next
            if (scroller && resizeObserver) resizeObserver.observe(scroller)
          }
          schedule()
        }
        bind()
        if (typeof window.ResizeObserver === 'function') {
          resizeObserver = new window.ResizeObserver(bind)
          resizeObserver.observe(root)
          if (root.firstElementChild) resizeObserver.observe(root.firstElementChild)
          if (scroller) resizeObserver.observe(scroller)
        }
        window.addEventListener('resize', bind)
        return () => {
          if (raf !== 0) cancelFrame(raf)
          if (resizeObserver) resizeObserver.disconnect()
          window.removeEventListener('resize', bind)
        }
      }, [rootRef])
      return h('div', { className: 'fm-foot' },
        h('span', { className: 'fm-foot-hint' }, t('hint.readonly')),
        canScroll
          ? h('button', {
            type: 'button',
            className: 'fm-foot-top',
            title: t('action.backToTop'),
            'aria-label': t('action.backToTop'),
            onClick: () => scrollToRootTop(rootRef?.current, motion),
          }, h(Icon, { name: 'up', size: 11 }), h('span', null, t('action.backToTop')))
          : null,
      )
    }

    function projectName(path) {
      const parts = String(path ?? '').split(/[\\/]+/).filter((part) => part !== '')
      return parts.length > 0 ? parts[parts.length - 1] : String(path ?? '')
    }

    function projectLabel(t, path) {
      return projectName(path) || t('panel.title')
    }

    function refreshMeta(t, note) {
      if (note === null || typeof note !== 'object') return ''
      const time = clockOf(note.at)
      const text = note.changed ? t('refresh.noteChanged') : t('refresh.noteSame')
      return time === '' ? text : `${text} · ${t('refresh.at', { time })}`
    }

    function tidyProjectLabel(t, projectPath) {
      const name = projectName(projectPath)
      return name === '' ? '' : t('tidy.projectLabel', { project: name })
    }

    function memoryStyleLabel(t, style) {
      if (typeof style !== 'string' || style === '') return ''
      const key = style === 'minimal' || style === 'classical'
        ? 'settings.memoryStyleMinimal'
        : style === 'brief' || style === 'compact'
          ? 'settings.memoryStyleBrief'
          : style === 'caveman'
            ? 'settings.memoryStyleCaveman'
            : style === 'detailed' || style === 'narrative'
              ? 'settings.memoryStyleDetailed'
              : 'settings.memoryStyleStandard'
      return t(key)
    }

    function withStyleNote(t, prompt, style) {
      const label = memoryStyleLabel(t, style)
      if (label === '') return prompt
      return `${prompt}\n\n${t('tidy.styleNote', { style: label })}`
    }

    function tidyPresetPrompt(t, presetId, projectPath, style = '') {
      const project = tidyProjectLabel(t, projectPath)
      const key = presetId === 'distill'
        ? 'tidy.promptDistill'
        : presetId === 'slim'
          ? 'tidy.promptSlim'
          : presetId === 'conflict'
            ? 'tidy.promptConflict'
            : presetId === 'handoff'
              ? 'tidy.promptHandoff'
              : 'tidy.genericPrompt'
      return withStyleNote(t, t(key, { project }), style)
    }

    function createPrompt(t, projectPath) {
      const project = projectName(projectPath) || t('panel.title')
      return t('menu.createPrompt', { project })
    }

    function tidyPrompt(t, projectPath, labels, style = '') {
      const list = Array.isArray(labels) ? labels.filter(Boolean) : []
      const project = tidyProjectLabel(t, projectPath)
      if (list.length === 0) return withStyleNote(t, t('tidy.genericPrompt', { project }), style)
      const issues = list.join('、')
      return withStyleNote(t, t('tidy.promptIssues', { project, count: list.length, issues }), style)
    }

// 宿主输入框适配层：集中维护 DOM 选择器、可见性判断、聚焦与诊断信息。
    // 宿主升级导致 DOM 结构变化时，只需调整这里的常量与探测逻辑。
    const HOST_COMPOSER_SELECTORS = Object.freeze({
      input: '[data-composer-input]',
      sessionScope: (escapedSessionId) => `[data-conversation-session="${escapedSessionId}"]`,
    })
    const hostComposerDiagnostics = {
      lastResult: '',
      lastIssue: '',
      updatedAt: 0,
    }

    function escapeCssAttributeValue(value) {
      return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '\\a ')
    }

    /** 判断输入框是否仍可见且连接在文档中；探测能力缺失时按可见处理，避免测试或旧宿主流失效。 */
    function isNodeVisible(node) {
      if (node === null || node === undefined) return false
      try {
        if (node.isConnected === false) return false
        if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) return false
        if (typeof node.getBoundingClientRect === 'function') {
          const rect = node.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) return false
        }
        if (node.ownerDocument?.defaultView && typeof node.ownerDocument.defaultView.getComputedStyle === 'function') {
          const style = node.ownerDocument.defaultView.getComputedStyle(node)
          if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
        }
      } catch { return false }
      return true
    }

    function hostComposerLookup(sessionId) {
      const result = {
        supported: false,
        scopedSupported: false,
        inputCount: 0,
        visibleCount: 0,
        scopedCount: 0,
        element: null,
        source: 'none',
      }
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return result
      result.supported = typeof document.querySelector === 'function' || typeof document.querySelectorAll === 'function'
      let all = []
      try {
        all = Array.from(document.querySelectorAll(HOST_COMPOSER_SELECTORS.input)).filter(Boolean)
      } catch {
        result.source = 'query-error'
        return result
      }
      const visible = all.filter(isNodeVisible)
      result.inputCount = all.length
      result.visibleCount = visible.length

      const sid = typeof sessionId === 'string' ? sessionId : ''
      if (typeof document.querySelector === 'function' && sid !== '') {
        result.scopedSupported = true
        const scopedSelector = `${HOST_COMPOSER_SELECTORS.sessionScope(escapeCssAttributeValue(sid))} ${HOST_COMPOSER_SELECTORS.input}`
        let scoped = []
        try {
          if (typeof document.querySelectorAll === 'function') {
            scoped = Array.from(document.querySelectorAll(scopedSelector)).filter(Boolean)
          }
        } catch { scoped = [] }
        if (scoped.length === 0) {
          try {
            const first = document.querySelector(scopedSelector)
            if (first !== null && first !== undefined) scoped = [first]
          } catch { scoped = [] }
        }
        if (scoped.length > 0) {
          result.scopedCount = scoped.length
          result.inputCount = Math.max(result.inputCount, scoped.length)
          const scopedVisible = scoped.filter(isNodeVisible)
          const picked = scopedVisible[0] ?? scoped[0]
          result.element = picked
          result.source = isNodeVisible(picked) ? 'session-scoped' : 'session-scoped-hidden'
          return result
        }
      }

      const picked = visible[0] ?? all[0] ?? null
      result.element = picked
      if (picked === null) result.source = 'none'
      else result.source = isNodeVisible(picked) ? 'visible-fallback' : 'hidden-fallback'
      return result
    }

    function findComposerInput(sessionId) {
      return hostComposerLookup(sessionId).element
    }

    function noteHostComposerResult(result, issue = '') {
      hostComposerDiagnostics.lastResult = result
      hostComposerDiagnostics.lastIssue = issue
      hostComposerDiagnostics.updatedAt = Date.now()
    }

    function markHostComposerCopied() {
      hostComposerDiagnostics.lastResult = 'copied'
      hostComposerDiagnostics.updatedAt = Date.now()
    }

    function currentHostComposerIssue() {
      return hostComposerDiagnostics.lastIssue
    }

    function focusComposerInput(sessionId) {
      const editor = findComposerInput(sessionId)
      if (editor === null) return false
      try { if (typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' }) } catch { /* 滚动失败只影响视口定位 */ }
      try { if (typeof editor.focus === 'function') editor.focus({ preventScroll: true }) } catch {
        try { if (typeof editor.focus === 'function') editor.focus() } catch { /* 聚焦失败时保留草稿 */ }
      }
      return true
    }

    function scheduleComposerFocus(sessionId) {
      const run = () => { focusComposerInput(sessionId) }
      run()
      try {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
        else if (typeof setTimeout === 'function') setTimeout(run, 0)
      } catch { /* 没有帧调度时只保留立即聚焦 */ }
    }

    /** 返回可读的宿主桥接诊断快照；不含会话 ID、提示词或记忆内容。 */
    function hostComposerDiagnose() {
      const probe = hostComposerLookup(composerBridge.sessionId)
      const selectedVisible = probe.element !== null && isNodeVisible(probe.element)
      return {
        version: PLUGIN_VERSION,
        domSupported: probe.supported,
        sessionScopedSupported: probe.scopedSupported,
        inputCount: probe.inputCount,
        visibleCount: probe.visibleCount,
        selected: probe.element !== null,
        selectedVisible,
        source: probe.source,
        bridgeReady: composerBridge.actions !== null && typeof composerBridge.actions?.setDraft === 'function',
        hasDraft: composerBridge.hasDraft === true,
        lastResult: hostComposerDiagnostics.lastResult,
        lastIssue: hostComposerDiagnostics.lastIssue,
        updatedAt: hostComposerDiagnostics.updatedAt,
      }
    }

    try {
      if (typeof window !== 'undefined' && window !== null) {
        Object.defineProperty(window, '__dshMetaMemoryDebug', {
          configurable: true,
          value: Object.freeze({ composer: () => hostComposerDiagnose() }),
        })
      }
    } catch { /* 调试入口不可用不影响输入框桥接 */ }/** 更新检查偏好：默认每次启动 DSH 自动检测一次；也可选择按天周期检测或关闭。自动检查只提醒，安装由用户手动触发。 */
    const UPDATE_CHECK_PREF_KEY = 'dsh-meta-memory:update-check'
    const UPDATE_CHECK_EVENT = 'dsh-meta-memory:update-check-change'
    const UPDATE_CHECK_DAY_MS = 24 * 60 * 60 * 1000
    const UPDATE_CHECK_MODES = ['startup', '1', '3', '7', '14', '30', 'off']

    let updateCheckSessionPrefs = {
      mode: 'startup',
      lastCheckedAt: 0,
      lastResult: null,
      lastAnnouncements: [],
    }
    let startupUpdateCheckAttempted = false
    let updateCheckRunning = false
    let updateCheckInFlight = null
    const updateCheckListeners = new Set()
    let autoUpdateCheckOwners = 0
    let autoUpdateCheckTimer = null
    let autoUpdateCheckListener = null
    let autoUpdateCheckTicking = false

    function normalizeUpdateCheckMode(value) {
      const text = typeof value === 'number' ? String(value) : value
      if (text === 'first') return 'startup'
      return UPDATE_CHECK_MODES.includes(text) ? text : 'startup'
    }

    function normalizeUpdateCheckResult(value) {
      if (value === null || typeof value !== 'object') return null
      if (value.ok === true) {
        return {
          ok: true,
          latest: typeof value.latest === 'string' ? value.latest : '',
          current: typeof value.current === 'string' ? value.current : '',
          hasUpdate: value.hasUpdate === true,
          url: typeof value.url === 'string' ? value.url : '',
        }
      }
      return {
        ok: false,
        code: typeof value.code === 'string' && value.code !== '' ? value.code : 'NETWORK',
        status: Number.isFinite(value.status) ? value.status : 0,
      }
    }

    function normalizeUpdateCheckPrefs(value) {
      const raw = value !== null && typeof value === 'object' ? value : {}
      const checkedAt = Number.isFinite(raw.lastCheckedAt) && raw.lastCheckedAt > 0 ? raw.lastCheckedAt : 0
      return {
        mode: normalizeUpdateCheckMode(raw.mode),
        lastCheckedAt: checkedAt,
        lastResult: checkedAt > 0 ? normalizeUpdateCheckResult(raw.lastResult) : null,
        lastAnnouncements: checkedAt > 0 && Array.isArray(raw.lastAnnouncements) ? raw.lastAnnouncements.slice(0, 30) : [],
      }
    }

    function updateCheckStorage() {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) return localStorage
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
      } catch { /* 本地存储不可用时退回内存状态 */ }
      return null
    }

    function readUpdateCheckPrefs() {
      let stored = null
      try {
        const storage = updateCheckStorage()
        if (storage) {
          const text = storage.getItem(UPDATE_CHECK_PREF_KEY)
          if (typeof text === 'string' && text !== '') stored = JSON.parse(text)
        }
      } catch { /* 本地存储不可用时退回内存状态 */ }
      if (stored !== null && typeof stored === 'object') return normalizeUpdateCheckPrefs(stored)
      return normalizeUpdateCheckPrefs(updateCheckSessionPrefs)
    }

    function updateCheckSnapshot() {
      return { ...readUpdateCheckPrefs(), running: updateCheckRunning }
    }

    function notifyUpdateCheck() {
      const snapshot = updateCheckSnapshot()
      updateCheckListeners.forEach((listener) => {
        try { listener(snapshot) } catch { /* 单个监听器异常不影响其它视图 */ }
      })
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent(UPDATE_CHECK_EVENT, { detail: snapshot }))
        }
      } catch { /* 自定义事件不可用时忽略 */ }
    }

    function writeUpdateCheckPrefs(value) {
      const normalized = normalizeUpdateCheckPrefs(value)
      updateCheckSessionPrefs = normalized
      try {
        const storage = updateCheckStorage()
        if (storage) storage.setItem(UPDATE_CHECK_PREF_KEY, JSON.stringify(normalized))
      } catch { /* 忽略存储写入失败 */ }
      notifyUpdateCheck()
      return normalized
    }

    function subscribeUpdateCheck(listener) {
      if (typeof listener !== 'function') return () => {}
      updateCheckListeners.add(listener)
      return () => { updateCheckListeners.delete(listener) }
    }

    function updateCheckIntervalDays(mode) {
      if (!['1', '3', '7', '14', '30'].includes(mode)) return 0
      const days = Number(mode)
      return Number.isFinite(days) && days > 0 ? days : 0
    }

    function updateCheckDue(prefs, now) {
      const value = prefs !== null && typeof prefs === 'object' ? prefs : normalizeUpdateCheckPrefs(prefs)
      const stamp = Number.isFinite(now) ? now : Date.now()
      if (value.mode === 'off') return false
      if (value.mode === 'startup') return !startupUpdateCheckAttempted
      const days = updateCheckIntervalDays(value.mode)
      if (days <= 0) return false
      if (!(value.lastCheckedAt > 0)) return true
      return stamp - value.lastCheckedAt >= days * UPDATE_CHECK_DAY_MS
    }

    function setUpdateCheckMode(mode) {
      const nextMode = normalizeUpdateCheckMode(mode)
      const current = readUpdateCheckPrefs()
      if (current.mode === nextMode) return current
      return writeUpdateCheckPrefs({ ...current, mode: nextMode })
    }

    function runUpdateCheck() {
      if (updateCheckInFlight !== null) return updateCheckInFlight
      startupUpdateCheckAttempted = true
      updateCheckRunning = true
      notifyUpdateCheck()
      const task = Promise.resolve().then(async () => {
        let result = null
        let announcements = null
        try {
          const data = await request(`${API}/update`, 12000)
          result = {
            ok: true,
            latest: typeof data?.latest === 'string' ? data.latest : '',
            current: typeof data?.current === 'string' ? data.current : '',
            hasUpdate: data?.hasUpdate === true,
            url: typeof data?.url === 'string' ? data.url : '',
          }
          if (Array.isArray(data?.announcements) && data.announcements.length > 0) announcements = data.announcements
        } catch (failure) {
          result = {
            ok: false,
            code: typeof failure?.code === 'string' ? failure.code : 'NETWORK',
            status: typeof failure?.status === 'number' ? failure.status : 0,
          }
        }
        const previous = readUpdateCheckPrefs()
        updateCheckRunning = false
        updateCheckInFlight = null
        writeUpdateCheckPrefs({
          ...previous,
          lastCheckedAt: Date.now(),
          lastResult: result,
          lastAnnouncements: announcements !== null ? announcements : previous.lastAnnouncements,
        })
        return result
      })
      updateCheckInFlight = task
      return task
    }

    function clearAutoUpdateCheckTimer() {
      if (autoUpdateCheckTimer !== null) {
        clearTimeout(autoUpdateCheckTimer)
        autoUpdateCheckTimer = null
      }
    }

    function scheduleAutoUpdateCheck() {
      clearAutoUpdateCheckTimer()
      if (autoUpdateCheckOwners <= 0) return
      const prefs = readUpdateCheckPrefs()
      const days = updateCheckIntervalDays(prefs.mode)
      if (days <= 0) return
      const base = prefs.lastCheckedAt > 0 ? prefs.lastCheckedAt : Date.now()
      const remaining = base + days * UPDATE_CHECK_DAY_MS - Date.now()
      const delay = Math.max(250, Math.min(remaining, 2147483647))
      autoUpdateCheckTimer = setTimeout(() => {
        autoUpdateCheckTimer = null
        void autoUpdateCheckTick()
      }, delay)
    }

    async function autoUpdateCheckTick() {
      if (autoUpdateCheckOwners <= 0 || autoUpdateCheckTicking) return
      if (!updateCheckDue(readUpdateCheckPrefs())) {
        scheduleAutoUpdateCheck()
        return
      }
      autoUpdateCheckTicking = true
      try {
        await runUpdateCheck()
      } finally {
        autoUpdateCheckTicking = false
      }
      scheduleAutoUpdateCheck()
    }

    function startAutoUpdateCheck() {
      if (autoUpdateCheckListener !== null) return
      autoUpdateCheckListener = () => {
        if (autoUpdateCheckTicking) return
        if (updateCheckDue(readUpdateCheckPrefs())) void autoUpdateCheckTick()
        else scheduleAutoUpdateCheck()
      }
      updateCheckListeners.add(autoUpdateCheckListener)
      if (updateCheckDue(readUpdateCheckPrefs())) void autoUpdateCheckTick()
      else scheduleAutoUpdateCheck()
    }

    function stopAutoUpdateCheck() {
      clearAutoUpdateCheckTimer()
      if (autoUpdateCheckListener !== null) {
        updateCheckListeners.delete(autoUpdateCheckListener)
        autoUpdateCheckListener = null
      }
    }

    function useAutoUpdateCheck() {
      useEffect(() => {
        autoUpdateCheckOwners += 1
        if (autoUpdateCheckOwners === 1) startAutoUpdateCheck()
        return () => {
          autoUpdateCheckOwners = Math.max(0, autoUpdateCheckOwners - 1)
          if (autoUpdateCheckOwners === 0) stopAutoUpdateCheck()
        }
      }, [])
    }

    function formatUpdateCheckTime(stamp) {
      if (!Number.isFinite(stamp) || stamp <= 0) return ''
      const date = new Date(stamp)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }    function SettingSegmented(props) {
      const options = Array.isArray(props.options) ? props.options : []
      const activeIndex = Math.max(0, options.findIndex((option) => option.value === props.value))
      return h('div', {
        className: 'fm-seg',
        role: 'radiogroup',
        'aria-label': props.label,
        style: { '--fm-seg-index': activeIndex, '--fm-seg-count': Math.max(1, options.length) },
      },
        options.length > 1
          ? h('span', { className: 'fm-seg-ind', 'aria-hidden': 'true' })
          : null,
        ...options.map((option) => h('button', {
          key: option.value,
          type: 'button',
          role: 'radio',
          'aria-checked': props.value === option.value ? 'true' : 'false',
          className: props.value === option.value ? 'on' : '',
          onClick: () => { if (typeof props.onChange === 'function') props.onChange(option.value) },
        }, option.label)),
      )
    }

    /** 自定义下拉选择：替代原生 select 的方形系统菜单，选项带圆角、悬停反馈与键盘导航。 */
    function SelectMenu(props) {
      const options = Array.isArray(props.options) ? props.options : []
      const value = typeof props.value === 'string' ? props.value : String(options[0]?.[0] ?? '')
      const label = typeof props.label === 'string' ? props.label : ''
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(-1)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const menuId = `fm-select-${String(props.id || 'menu')}`
      const selectedIndex = Math.max(0, options.findIndex((option) => option[0] === value))
      const selected = options[selectedIndex] ?? [value, '']
      const close = useCallback((restoreFocus = false) => {
        setOpen(false)
        setActiveIndex(-1)
        if (restoreFocus && triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
      }, [])
      useEffect(() => {
        if (!open) return undefined
        const onDocDown = (event) => {
          const root = rootRef.current
          if (root && typeof root.contains === 'function' && event?.target && root.contains(event.target)) return
          setOpen(false)
          setActiveIndex(-1)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('pointerdown', onDocDown, true)
          return () => document.removeEventListener('pointerdown', onDocDown, true)
        }
        return undefined
      }, [open])
      const choose = (next) => {
        close(true)
        if (next !== value && typeof props.onChange === 'function') props.onChange(next)
      }
      const openMenu = (index = selectedIndex) => {
        setOpen(true)
        setActiveIndex(options.length > 0 ? Math.max(0, Math.min(options.length - 1, index)) : -1)
      }
      const onTriggerKeyDown = (event) => {
        const key = event?.key
        if (key === 'Escape' && open) { event.preventDefault(); close(true); return }
        if (options.length === 0) return
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          if (!open) { openMenu(selectedIndex); return }
          const step = key === 'ArrowDown' ? 1 : -1
          setActiveIndex((index) => {
            const base = index < 0 ? selectedIndex : index
            return (base + step + options.length) % options.length
          })
          return
        }
        if (key === 'Home' || key === 'End') {
          if (!open) return
          event.preventDefault()
          setActiveIndex(key === 'Home' ? 0 : options.length - 1)
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (!open) openMenu(selectedIndex)
          else {
            const picked = options[activeIndex >= 0 ? activeIndex : selectedIndex]
            if (picked) choose(picked[0])
          }
        }
      }
      const onBlur = (event) => {
        const root = rootRef.current
        const next = event?.relatedTarget
        if (root && next && typeof root.contains === 'function' && !root.contains(next)) {
          setOpen(false)
          setActiveIndex(-1)
        }
      }
      return h('div', {
        className: `fm-select-wrap fm-sel fm-select-menu-wrap${open ? ' is-open' : ''}`,
        ref: rootRef,
        onBlur,
      },
        h('button', {
          type: 'button',
          ref: triggerRef,
          className: 'fm-select fm-select-trigger',
          role: 'combobox',
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': menuId,
          'aria-label': label,
          title: label,
          onClick: () => { if (open) close(false); else openMenu() },
          onKeyDown: onTriggerKeyDown,
        }, h('span', { className: 'fm-select-value' }, selected[1] ?? '')),
        h(Icon, { name: 'down', size: 12 }),
        open
          ? h('div', {
            className: 'fm-select-menu',
            id: menuId,
            role: 'listbox',
            'aria-label': label,
          }, ...options.map(([optionValue, optionLabel], index) => h('button', {
            key: optionValue,
            type: 'button',
            role: 'option',
            'aria-selected': optionValue === value ? 'true' : 'false',
            className: `fm-select-option${optionValue === value ? ' is-selected' : ''}${index === activeIndex ? ' is-active' : ''}`,
            onMouseEnter: () => setActiveIndex(index),
            onClick: () => choose(optionValue),
          }, h('span', { className: 'fm-select-option-label' }, optionLabel), optionValue === value ? h(Icon, { name: 'check', size: 12 }) : null)))
          : null,
      )
    }

    /** 用户习惯管理面板：scope=project 读写当前项目习惯，scope=global 读写跨项目习惯。 */
    function HabitsManager(props) {
      const t = props.t
      const limit = 1800
      const scope = props.scope === 'project' ? 'project' : 'global'
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const endpoint = scope === 'project' ? `${API}/habits${buildParams({ scope: 'project' })}` : `${API}/habits`
      const [open, setOpen] = useState(false)
      const [loading, setLoading] = useState(false)
      const [loaded, setLoaded] = useState(false)
      const [body, setBody] = useState('')
      const [savedBody, setSavedBody] = useState('')
      const [revision, setRevision] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [note, setNote] = useState('')
      const [confirmClear, setConfirmClear] = useState(false)

      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        setNote('')
        try {
          const data = await request(endpoint)
          const text = typeof data?.body === 'string' ? data.body : ''
          setBody(text)
          setSavedBody(text)
          setRevision(typeof data?.revision === 'string' ? data.revision : '')
          setLoaded(true)
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setLoading(false)
        }
      }, [endpoint, t])

      const openPanel = () => {
        if (open) {
          setOpen(false)
          return
        }
        setOpen(true)
        if (!loaded) load()
      }

      const bodyText = typeof body === 'string' ? body : ''
      const savedText = typeof savedBody === 'string' ? savedBody : ''
      const errorText = typeof error === 'string' ? error : ''
      const noteText = typeof note === 'string' ? note : ''

      const save = async (mode = 'upsert') => {
        if (busy) return
        if (mode !== 'delete' && bodyText.trim() === '') {
          setError(t('habits.emptyBody'))
          return
        }
        if (mode !== 'delete' && Array.from(bodyText).length > limit) {
          setError(t('habits.tooLong', { limit }))
          return
        }
        setBusy(true)
        setError('')
        setNote('')
        try {
          const payload = mode === 'delete'
            ? { mode: 'delete', expectedRevision: revision }
            : { mode: 'upsert', body: bodyText, expectedRevision: revision }
          const data = await request(endpoint, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          const text = typeof data?.body === 'string' ? data.body : ''
          setBody(text)
          setSavedBody(text)
          setRevision(typeof data?.revision === 'string' ? data.revision : '')
          setConfirmClear(false)
          setNote(mode === 'delete' ? t('habits.cleared') : t('habits.saved'))
          if (typeof props.onChanged === 'function') props.onChanged()
        } catch (failure) {
          setError(failure?.code === 'REVISION_CONFLICT' ? t('habits.conflict') : errorTextFor(t, failure))
        } finally {
          setBusy(false)
        }
      }

      const charCount = Array.from(bodyText).length
      const changed = bodyText !== savedText
      const overLimit = charCount > limit
      const discard = () => {
        if (busy || !changed) return
        setBody(savedText)
        setError('')
        setNote('')
        setConfirmClear(false)
      }
      const onEditorKeyDown = (event) => {
        if (event?.key === 'Escape' && confirmClear) {
          event.preventDefault()
          setConfirmClear(false)
          return
        }
        const key = String(event?.key ?? '').toLowerCase()
        if (!(event?.ctrlKey || event?.metaKey) || (key !== 'enter' && key !== 's')) return
        event.preventDefault()
        if (confirmClear || busy || loading || !changed || overLimit) return
        save('upsert')
      }
      const managerTitle = scope === 'project' ? t('habits.projectManager') : t('habits.manager')
      const managerHint = scope === 'project' ? t('habits.projectManagerHint') : t('habits.managerHint')
      const editorPlaceholder = scope === 'project' ? t('habits.projectPlaceholder') : t('habits.placeholder')

      return h('div', { className: `fm-habits-manager${open ? ' is-open' : ''}`, 'data-scope': scope },
        h('div', { className: 'fm-habits-manager-head' },
          h('div', { className: 'fm-habits-manager-info' },
            h('div', { className: 'fm-habits-manager-title' }, managerTitle),
            h('div', { className: 'fm-set-hint' }, managerHint),
          ),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            'aria-expanded': open ? 'true' : 'false',
            onClick: openPanel,
          }, h(Icon, { name: open ? 'down' : 'book', size: 13 }), h('span', { className: 'fm-btn-label' }, open ? t('habits.collapse') : t('habits.manage'))),
        ),
        open
          ? h('div', { className: 'fm-habits-editor' },
            loading && !loaded
              ? h('div', { className: 'fm-history-skeleton' },
                h('span', { className: 'fm-skeleton', style: { width: '46%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '92%', height: '62px', marginTop: '8px' } }),
              )
              : h('div', null,
                errorText !== ''
                  ? h('div', { className: 'fm-error', role: 'alert' },
                    h(Icon, { name: 'alert', size: 14 }),
                    h('span', { className: 'fm-error-text' }, errorText),
                    h('button', { type: 'button', className: 'fm-btn ghost', onClick: load, disabled: loading || busy }, t('action.reload')),
                  )
                  : null,
                noteText !== ''
                  ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), noteText)
                  : null,
                errorText !== '' && loaded && bodyText === savedText && savedText === ''
                  ? null
                  : h('div', null,
                    h('textarea', {
                      className: 'fm-input fm-textarea fm-habits-textarea',
                      rows: 8,
                      value: bodyText,
                      placeholder: editorPlaceholder,
                      'aria-label': t('habits.editorLabel'),
                      disabled: busy || loading,
                      onChange: (event) => { if (event?.target) setBody(String(event.target.value)) },
                      onKeyDown: onEditorKeyDown,
                    }),
                    h('div', { className: 'fm-habits-editor-foot' },
                      h('div', { className: 'fm-habits-meta' },
                        h('span', { className: overLimit ? 'fm-set-hint fm-set-warn' : 'fm-set-hint' }, t('habits.counter', { count: charCount, limit })),
                        changed ? h('span', { className: 'fm-habits-dirty' }, t('habits.unsaved')) : null,
                        h('span', { className: 'fm-habits-shortcut' }, t('habits.saveShortcut')),
                      ),
                      h('div', { className: 'fm-hero-actions' },
                        confirmClear
                          ? [
                            h('button', { key: 'cancel', type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => setConfirmClear(false) }, t('action.cancel')),
                            h('button', { key: 'confirm', type: 'button', className: 'fm-btn danger', disabled: busy || loading, onClick: () => save('delete') }, busy ? t('habits.saving') : t('habits.confirmClear')),
                          ]
                          : [
                            h('button', { key: 'discard', type: 'button', className: 'fm-btn ghost', disabled: busy || loading || !changed, onClick: discard }, t('habits.discard')),
                            h('button', { key: 'clear', type: 'button', className: 'fm-btn ghost', disabled: busy || loading || (savedText === '' && bodyText === ''), onClick: () => setConfirmClear(true) }, t('habits.clear')),
                            h('button', { key: 'save', type: 'button', className: 'fm-btn', title: t('habits.saveShortcut'), disabled: busy || loading || !changed || overLimit, onClick: () => save('upsert') }, busy ? t('habits.saving') : t('action.save')),
                          ],
                      ),
                    ),
                  ),
              ),
          )
          : null,
      )
    }

    function pickAnnouncementText(value, english) {
      const item = value !== null && typeof value === 'object' ? value : { zh: typeof value === 'string' ? value : '', en: '' }
      const zh = typeof item.zh === 'string' ? item.zh : ''
      const en = typeof item.en === 'string' ? item.en : ''
      return english ? (en || zh) : (zh || en)
    }

    const MARKET_UPDATE_API = '/dsh-market/api/v1'
    const MARKET_UPDATE_SCHEMA = 'dsh-market/update-api/v1'
    const MARKET_UPDATE_TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'rolled-back'])
    const MARKET_UPDATE_POLL_MS = 650

    function wait(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms))
    }

    /** 优先使用 DSH 插件市场提供的公共更新 API，让更新在当前宿主内完成，不再要求用户先完全退出 DSH。 */
    async function detectMarketUpdateApi() {
      try {
        const caps = await request(`${MARKET_UPDATE_API}/capabilities`, 4000)
        if (caps?.schema !== MARKET_UPDATE_SCHEMA || caps.features?.update !== true) return null
        return {
          updates: typeof caps.endpoints?.updates === 'string' && caps.endpoints.updates !== '' ? caps.endpoints.updates : `${MARKET_UPDATE_API}/updates`,
          operations: typeof caps.endpoints?.operations === 'string' && caps.endpoints.operations !== '' ? caps.endpoints.operations : `${MARKET_UPDATE_API}/operations`,
        }
      } catch {
        return null
      }
    }

    function normalizeMarketProgress(operation) {
      const progress = operation !== null && typeof operation === 'object' && operation.progress !== null && typeof operation.progress === 'object'
        ? operation.progress
        : null
      const rawPercent = progress === null ? NaN : Number(progress.percent)
      return {
        state: operation !== null && typeof operation === 'object' && typeof operation.state === 'string' ? operation.state : '',
        percent: Number.isFinite(rawPercent) ? Math.max(0, Math.min(100, Math.round(rawPercent))) : null,
        phase: progress !== null && typeof progress.phase === 'string' ? progress.phase : '',
        detail: progress !== null && typeof progress.detail === 'string' ? progress.detail.trim().slice(0, 120) : '',
      }
    }

    async function runMarketUpdate(api, force, onProgress) {
      let accepted
      try {
        accepted = await request(api.updates, 20000, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(force === true ? { packageName: PACKAGE, force: true } : { packageName: PACKAGE }),
        })
      } catch (failure) {
        if (failure?.status === 404 || failure?.status === 405) return { fallback: true }
        return {
          ok: false,
          code: typeof failure?.code === 'string' && failure.code !== '' ? failure.code : 'UPDATE_FAILED',
          message: typeof failure?.message === 'string' ? failure.message : '',
        }
      }
      let operation = accepted?.operation
      if (!operation || typeof operation !== 'object' || typeof operation.operationId !== 'string') return { fallback: true }
      if (typeof onProgress === 'function') onProgress(normalizeMarketProgress(operation))
      const deadline = Date.now() + 180000
      while (true) {
        const state = typeof operation.state === 'string' ? operation.state : ''
        if (MARKET_UPDATE_TERMINAL.has(state)) {
          if (state === 'succeeded') {
            return {
              ok: true,
              installedVersion: typeof operation.installedVersion === 'string' ? operation.installedVersion : '',
              outcome: operation.outcome !== null && typeof operation.outcome === 'object' ? operation.outcome : {},
            }
          }
          const failure = operation.failure !== null && typeof operation.failure === 'object' ? operation.failure : {}
          const code = typeof failure.code === 'string' && failure.code !== '' ? failure.code : state === 'cancelled' ? 'UPDATE_CANCELLED' : 'UPDATE_FAILED'
          return {
            ok: false,
            code,
            message: typeof failure.message === 'string' ? failure.message : '',
            canForce: code === 'RELEASE_TOO_FRESH' || code === 'VERSION_UNCHANGED',
          }
        }
        if (Date.now() >= deadline) return { ok: false, code: 'UPDATE_TIMEOUT', message: '' }
        await wait(MARKET_UPDATE_POLL_MS)
        try {
          const polled = await request(`${api.operations}?operationId=${encodeURIComponent(operation.operationId)}`, 10000)
          operation = polled?.operation
          if (!operation || typeof operation !== 'object') return { ok: false, code: 'UPDATE_BAD_RESPONSE', message: '' }
          if (typeof onProgress === 'function') onProgress(normalizeMarketProgress(operation))
        } catch (failure) {
          return {
            ok: false,
            code: typeof failure?.code === 'string' && failure.code !== '' ? failure.code : 'UPDATE_FAILED',
            message: typeof failure?.message === 'string' ? failure.message : '',
          }
        }
      }
    }

    const INSTALL_ERROR_KEYS = {
      UPDATE_INSTALL_BUSY: 'settings.updateErrBusy',
      LINKED_INSTALL: 'settings.updateErrLinked',
      INSTALL_PATH_MISMATCH: 'settings.updateErrPathMismatch',
      INSTALL_NOT_FOUND: 'settings.updateErrInstallNotFound',
      PROFILE_NOT_FOUND: 'settings.updateErrProfileNotFound',
      PROFILE_UNEXPECTED: 'settings.updateErrProfileInvalid',
      UPDATE_FETCH_FAILED: 'settings.updateErrFetch',
      NETWORK: 'settings.updateErrFetch',
      UPDATE_TIMEOUT: 'settings.updateErrTimeout',
      TIMEOUT: 'settings.updateErrTimeout',
      UPDATE_BAD_RESPONSE: 'settings.updateErrBadResponse',
      UPDATE_INTEGRITY_FAILED: 'settings.updateErrIntegrity',
      UPDATE_PACKAGE_INVALID: 'settings.updateErrPackageInvalid',
      PNPM_RESTART_REQUIRED: 'settings.updateErrPnpmRestart',
      OPERATION_BUSY: 'settings.updateErrBusy',
      AGENTS_RUNNING: 'settings.updateErrAgentsRunning',
      RELEASE_TOO_FRESH: 'settings.updateErrReleaseTooFresh',
      VERSION_UNCHANGED: 'settings.updateErrReleaseTooFresh',
      UPDATE_CANCELLED: 'settings.updateErrCancelled',
    }

    /** 把公告正文拆成段落与要点列表：兼容原有纯文本，同时支持以 - / * / • / 1. 开头的行更易扫读。 */
    function announcementBlocks(value) {
      const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let paragraph = []
      let list = []
      const flushParagraph = () => {
        if (paragraph.length > 0) {
          blocks.push({ type: 'p', text: paragraph.join('\n') })
          paragraph = []
        }
      }
      const flushList = () => {
        if (list.length > 0) {
          blocks.push({ type: 'list', items: list })
          list = []
        }
      }
      for (const raw of lines) {
        const line = raw.trim()
        if (line === '') {
          flushParagraph()
          flushList()
          continue
        }
        const bullet = /^(?:[-*•·]\s+|\d+[.、)]\s+)(.+)$/.exec(line)
        if (bullet !== null) {
          flushParagraph()
          list.push(bullet[1].trim())
          continue
        }
        flushList()
        paragraph.push(line)
      }
      flushParagraph()
      flushList()
      return blocks
    }

    /** 要点开头的“小标题：正文”加粗，提升公告与更新说明的可扫读性。 */
    function announcementBullet(item) {
      const text = String(item ?? '')
      const separator = /^([^：:\n]{1,18})[：:]\s*([\s\S]+)$/.exec(text)
      if (separator === null) return [text]
      return [h('strong', { className: 'fm-announce-lead' }, separator[1]), ` ${separator[2]}`]
    }

    function AnnouncementBody(props) {
      const blocks = announcementBlocks(props.text)
      return h('div', { className: 'fm-announce-body' },
        ...blocks.map((block, index) => block.type === 'list'
          ? h('ul', { className: 'fm-announce-points', key: `list-${index}` },
              ...block.items.map((item, itemIndex) => h('li', { key: `item-${itemIndex}` }, ...announcementBullet(item))),
            )
          : h('p', { className: 'fm-announce-para', key: `p-${index}` }, block.text)),
      )
    }

    /** 全局设置里的公告栏与版本更新：公告默认读取本地文件；更新可按周期自动检测，也可手动检测。 */
    function UpdatesCard(props) {
      const t = props.t
      const [annState, setAnnState] = useState(() => {
        const saved = readUpdateCheckPrefs()
        if (saved.lastAnnouncements.length > 0) {
          return {
            current: saved.lastResult?.ok === true && saved.lastResult.current !== '' ? saved.lastResult.current : PLUGIN_VERSION,
            items: saved.lastAnnouncements,
          }
        }
        return null
      })
      const [updating, setUpdating] = useState(() => updateCheckRunning)
      const [result, setResult] = useState(() => readUpdateCheckPrefs().lastResult)
      const installState = result !== null && typeof result === 'object' && result.install !== null && typeof result.install === 'object'
        ? result.install
        : { phase: 'idle', message: '', version: '' }
      // 公告默认收起，仅保留“版本更新 / 检测更新”一行；展开后才显示完整公告列表。
      const [annOpen, setAnnOpen] = useState(false)
      const [commandCopied, setCommandCopied] = useState(false)
      const [autoCheck, setAutoCheck] = useState(() => readUpdateCheckPrefs())
      const annExpanded = annOpen === true
      useEffect(() => {
        if (!commandCopied) return undefined
        const timer = setTimeout(() => setCommandCopied(false), 1800)
        return () => clearTimeout(timer)
      }, [commandCopied])
      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            if (readUpdateCheckPrefs().lastAnnouncements.length > 0) return
            const data = await request(`${API}/announcements`, 10000)
            if (alive) setAnnState({ current: typeof data?.current === 'string' && data.current !== '' ? data.current : PLUGIN_VERSION, items: Array.isArray(data?.items) ? data.items : [] })
          } catch {
            if (alive && readUpdateCheckPrefs().lastAnnouncements.length === 0) setAnnState({ current: PLUGIN_VERSION, items: [], failed: true })
          }
        })()
        return () => { alive = false }
      }, [])
      useEffect(() => {
        const apply = (snapshot) => {
          if (snapshot === null || typeof snapshot !== 'object') return
          setAutoCheck(snapshot)
          setUpdating(snapshot.running === true)
          setResult((previous) => {
            const next = snapshot.lastResult ?? null
            const install = previous !== null && typeof previous === 'object' ? previous.install : null
            if (next !== null && typeof next === 'object' && install !== null && typeof install === 'object'
              && typeof install.version === 'string' && install.version !== ''
              && (install.phase === 'installing' || install.phase === 'installed' || install.phase === 'failed')
              && next.latest === install.version) {
              return { ...next, install }
            }
            return next
          })
          if (Array.isArray(snapshot.lastAnnouncements) && snapshot.lastAnnouncements.length > 0) {
            const currentVersion = snapshot.lastResult?.ok === true && typeof snapshot.lastResult.current === 'string' && snapshot.lastResult.current !== ''
              ? snapshot.lastResult.current
              : PLUGIN_VERSION
            setAnnState((prev) => ({
              current: currentVersion || (prev !== null && typeof prev === 'object' ? prev.current : PLUGIN_VERSION),
              items: snapshot.lastAnnouncements,
            }))
          }
        }
        const unsubscribe = subscribeUpdateCheck(apply)
        apply(updateCheckSnapshot())
        return unsubscribe
      }, [])
      const checkUpdate = useCallback(async () => {
        if (updating) return
        await runUpdateCheck()
      }, [updating])
      const installUpdate = useCallback(async (force = false) => {
        if (installState.phase === 'installing') return
        const version = result !== null && result.ok === true && typeof result.latest === 'string' ? result.latest : ''
        const withInstall = (next) => setResult((prev) => (prev !== null && typeof prev === 'object' ? { ...prev, install: next } : prev))
        const reportInstall = (next) => withInstall({
          phase: 'installing',
          message: '',
          code: '',
          warningCode: '',
          command: '',
          version,
          canForce: false,
          refreshRequired: false,
          restartRequired: null,
          progress: { state: 'queued', percent: null, phase: '', detail: '' },
          ...next,
        })
        const reportProgress = (progress) => reportInstall({ progress })
        reportInstall({})
        setCommandCopied(false)
        const market = await detectMarketUpdateApi()
        if (market !== null) {
          const marketResult = await runMarketUpdate(market, force === true, reportProgress)
          if (!marketResult.fallback) {
            if (marketResult.ok) {
              const installed = typeof marketResult.installedVersion === 'string' && marketResult.installedVersion !== '' ? marketResult.installedVersion : version
              withInstall({
                phase: 'installed',
                message: '',
                code: '',
                warningCode: '',
                command: '',
                version: installed,
                refreshRequired: marketResult.outcome?.refreshRequired === true,
                restartRequired: marketResult.outcome?.restartRequired === true,
                canForce: false,
                progress: null,
              })
            } else {
              withInstall({
                phase: 'failed',
                message: typeof marketResult.message === 'string' ? marketResult.message : '',
                code: typeof marketResult.code === 'string' ? marketResult.code : '',
                warningCode: '',
                command: '',
                version,
                canForce: marketResult.canForce === true,
                progress: null,
              })
            }
            return
          }
        }
        try {
          const data = await request(`${API}/update-install`, 120000, { method: 'POST' })
          const installed = typeof data?.installedVersion === 'string' && data.installedVersion !== '' ? data.installedVersion : version
          withInstall({
            phase: 'installed',
            message: '',
            code: '',
            warningCode: typeof data?.warningCode === 'string' ? data.warningCode : '',
            command: '',
            version: installed,
            canForce: false,
            progress: null,
          })
        } catch (failure) {
          withInstall({
            phase: 'failed',
            message: typeof failure?.message === 'string' ? failure.message : '',
            code: typeof failure?.code === 'string' ? failure.code : '',
            warningCode: '',
            command: typeof failure?.command === 'string' ? failure.command : '',
            version,
            canForce: false,
            progress: null,
          })
        }
      }, [installState.phase, result])
      const autoPrefs = normalizeUpdateCheckPrefs(autoCheck !== null && typeof autoCheck === 'object' ? autoCheck : readUpdateCheckPrefs())
      const lastCheckedTime = formatUpdateCheckTime(autoPrefs.lastCheckedAt)
      const lastCheckedText = lastCheckedTime === ''
        ? t('settings.autoCheckNever')
        : t('settings.autoCheckLast', { time: lastCheckedTime })
      const ann = annState !== null && typeof annState === 'object' ? annState : {}
      const updateResult = result !== null && typeof result === 'object' ? result : null
      const annLoading = annState === null
      const annFailed = ann.failed === true
      const items = Array.isArray(ann.items) ? ann.items : []
      const current = updateResult !== null && updateResult.ok === true && typeof updateResult.current === 'string' && updateResult.current !== ''
        ? updateResult.current
        : (typeof ann.current === 'string' && ann.current !== '' ? ann.current : PLUGIN_VERSION)
      const english = props.uiLocale === 'en' || (props.uiLocale !== 'zh' && t('meta.title') === 'Meta Memory')
      let statusText = t('settings.updateIdle')
      if (updating) statusText = t('settings.checkingUpdate')
      else if (updateResult !== null && updateResult.ok === true) {
        statusText = updateResult.hasUpdate
          ? t('settings.updateAvailable', { version: updateResult.latest || '', current: updateResult.current || current || '' })
          : t('settings.updateLatest', { version: updateResult.latest || current || '' })
      } else if (updateResult !== null && updateResult.ok === false) {
        const code = updateResult.code
        statusText = code === 'UPDATE_TIMEOUT' || code === 'TIMEOUT'
          ? t('settings.updateTimeout')
          : (code === 'NOT_FOUND' || code === 'METHOD_NOT_ALLOWED' || updateResult.status === 404
            ? t('settings.updateRouteMissing')
            : t('settings.updateCheckFailed'))
      }
      const versionText = `${t('settings.currentVersion')} v${current}`
      const installPhase = installState !== null && typeof installState === 'object' ? installState.phase : 'idle'
      const installVersion = installState !== null && typeof installState === 'object' && typeof installState.version === 'string' && installState.version !== ''
        ? installState.version
        : (updateResult?.ok === true && typeof updateResult.latest === 'string' ? updateResult.latest : '')
      const installProgress = installPhase === 'installing' && installState.progress !== null && typeof installState.progress === 'object'
        ? installState.progress
        : null
      const progressPercent = installProgress !== null && Number.isFinite(Number(installProgress.percent))
        ? Math.max(0, Math.min(100, Math.round(Number(installProgress.percent))))
        : null
      const progressDetail = installProgress !== null && typeof installProgress.detail === 'string' ? installProgress.detail : ''
      let installText = ''
      let installWarning = ''
      if (installPhase === 'installing') installText = installVersion !== ''
        ? t('settings.updateInstalling', { version: installVersion })
        : t('settings.updateInstallingShort')
      else if (installPhase === 'installed') {
        const installedKey = installState.refreshRequired === true
          ? 'settings.updateInstalledRefresh'
          : (installState.restartRequired === false ? 'settings.updateInstalledLive' : 'settings.updateInstalled')
        installText = t(installedKey, { version: installVersion })
        if (installState.warningCode === 'PNPM_LOCKFILE_STALE') installWarning = t('settings.updatePnpmWarn')
      } else if (installPhase === 'failed') {
        const errorKey = INSTALL_ERROR_KEYS[installState.code]
        const message = errorKey !== undefined
          ? t(errorKey)
          : t('settings.updateInstallFailed', { message: installState.message || t('settings.updateCheckFailed') })
        installText = message
      }
      const installCommand = installPhase === 'failed' && typeof installState.command === 'string' && installState.command !== ''
        ? installState.command
        : ''
      const showRefreshAction = installPhase === 'installed' && installState.refreshRequired === true
      const forceUpdate = installPhase === 'failed' && installState.canForce === true
      const updateAvailable = updateResult !== null && updateResult.ok === true && updateResult.hasUpdate === true && updateResult.url !== ''
      const currentNorm = String(current).replace(/^v/i, '')
      let announceContent
      if (annLoading) announceContent = h('div', { className: 'fm-announce-empty' }, t('settings.announcementsLoading'))
      else if (annFailed) announceContent = h('div', { className: 'fm-announce-empty bad' }, t('settings.announcementsFailed'))
      else if (items.length === 0) announceContent = h('div', { className: 'fm-announce-empty' }, t('settings.announcementsEmpty'))
      else {
        announceContent = items.map((item, index) => {
          const key = item && typeof item.id === 'string' && item.id !== '' ? item.id : String(index)
          const title = pickAnnouncementText(item?.title, english)
          const body = pickAnnouncementText(item?.body, english)
          const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
          const isCurrent = itemVersion !== '' && itemVersion === currentNorm
          const meta = [
            itemVersion !== '' ? `v${itemVersion}` : '',
            typeof item?.date === 'string' ? item.date : '',
          ].filter(Boolean).join(' · ')
          return h('article', { className: 'fm-announce-item', key, 'data-current': isCurrent ? 'true' : 'false' },
            h('div', { className: 'fm-announce-top' },
              h('div', { className: 'fm-announce-title-wrap' },
                h('div', { className: 'fm-announce-title' }, title),
                isCurrent ? h('span', { className: 'fm-announce-latest' }, t('announce.latestTag')) : null,
              ),
              meta !== '' ? h('span', { className: 'fm-announce-meta' }, meta) : null,
            ),
            body !== '' ? h(AnnouncementBody, { text: body }) : null,
          )
        })
      }
      return h('div', { className: 'fm-card fm-anim fm-updates', 'data-open': annExpanded ? 'true' : 'false' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'bell', size: 14 }), t('settings.updates')),
            h('p', { className: 'fm-card-sub' }, t('settings.updatesHint')),
          ),
          h('div', { className: 'fm-updates-head-side' },
            h('span', { className: 'fm-badge fm-update-version' }, versionText),
            h('button', {
              type: 'button',
              className: 'fm-announce-toggle',
              'aria-expanded': annExpanded ? 'true' : 'false',
              'aria-controls': 'fm-announce-list',
              'aria-label': t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow'),
              title: t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow'),
              onClick: () => setAnnOpen(!annExpanded),
            },
              h('span', { className: 'fm-announce-toggle-text' }, t(annExpanded ? 'settings.announcementsHide' : 'settings.announcementsShow')),
              items.length > 0 ? h('span', { className: 'fm-announce-count', 'aria-hidden': 'true' }, String(items.length)) : null,
              h('span', { className: 'fm-announce-caret', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 11 })),
            ),
          ),
        ),
        h('div', { className: 'fm-update-row' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('settings.versionUpdate')),
            h('div', {
              className: `fm-set-hint fm-update-state${updateResult?.ok === true ? ' ok' : ''}${updateResult?.ok === false ? ' bad' : ''}`,
              role: 'status',
              'aria-live': 'polite',
            }, statusText),
            installText !== ''
              ? h('div', {
                className: `fm-set-hint fm-update-install-state${installPhase === 'installed' ? ' ok' : ''}${installPhase === 'failed' ? ' bad' : ''}`,
                role: 'status',
                'aria-live': 'polite',
              }, installText)
              : null,
            installPhase === 'installing'
              ? h('div', {
                className: `fm-update-progress${progressPercent === null ? ' is-indeterminate' : ''}`,
                role: 'progressbar',
                'aria-label': t('settings.updateProgressLabel'),
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                ...(progressPercent === null ? {} : { 'aria-valuenow': progressPercent }),
              }, h('span', {
                className: 'fm-update-progress-bar',
                style: progressPercent === null ? undefined : { width: `${progressPercent}%` },
              }))
              : null,
            progressDetail !== ''
              ? h('div', { className: 'fm-set-hint fm-update-progress-detail', role: 'status' }, progressDetail)
              : null,
            installWarning !== ''
              ? h('div', {
                className: 'fm-set-hint fm-update-install-state warn',
                role: 'status',
              }, installWarning)
              : null,
            installCommand !== ''
              ? h('div', { className: 'fm-update-command-wrap' },
                  h('pre', { className: 'fm-update-command', 'aria-label': t('settings.updatePnpmCommandLabel') }, installCommand),
                  h('button', {
                    type: 'button',
                    className: `fm-btn ghost fm-update-command-copy${commandCopied ? ' done' : ''}`,
                    'aria-label': commandCopied ? t('action.copied') : t('settings.updateCopyCommand'),
                    onClick: async () => {
                      const ok = await copyText(installCommand)
                      if (ok) setCommandCopied(true)
                    },
                  }, h(Icon, { name: commandCopied ? 'check' : 'copy', size: 12 }),
                  commandCopied ? t('action.copied') : t('settings.updateCopyCommand')),
                )
              : null,
            h('div', { className: 'fm-set-hint fm-update-last' }, lastCheckedText),
          ),
          h('div', { className: 'fm-update-actions' },
            updateAvailable
              ? h('a', {
                className: 'fm-btn ghost fm-update-link',
                href: updateResult.url,
                target: '_blank',
                rel: 'noopener noreferrer',
              }, t('settings.updateView'))
              : null,
            updateAvailable && installPhase !== 'installed'
              ? h('button', {
                type: 'button',
                className: 'fm-btn primary fm-update-install',
                disabled: updating || installPhase === 'installing',
                'aria-busy': installPhase === 'installing' ? 'true' : 'false',
                onClick: () => installUpdate(forceUpdate),
              }, forceUpdate ? t('settings.updateInstallForce') : (installPhase === 'installing' ? t('settings.updateInstallingShort') : t('settings.updateInstall')))
              : null,
            showRefreshAction
              ? h('button', {
                type: 'button',
                className: 'fm-btn primary fm-update-refresh-now',
                onClick: () => {
                  try {
                    if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') window.location.reload()
                  } catch { /* 无法自动刷新时由上方提示引导用户手动刷新 */ }
                },
              }, h(Icon, { name: 'refresh', size: 12 }), t('settings.updateRefreshNow'))
              : null,
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh fm-update-btn${updating ? ' fm-spinning' : ''}`,
              disabled: updating,
              'aria-busy': updating ? 'true' : 'false',
              onClick: checkUpdate,
            },
            h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 12 })),
            h('span', null, updating ? t('settings.checkingUpdate') : t('settings.checkUpdate')),
            ),
          ),
        ),
        h('div', { className: 'fm-set-row fm-update-auto-row' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('settings.autoCheckLabel')),
            h('div', { className: 'fm-set-hint' }, t('settings.autoCheckHint')),
          ),
          h(SelectMenu, {
            id: 'update-check-interval',
            label: t('settings.autoCheckLabel'),
            value: autoPrefs.mode,
            options: [
              ['startup', t('settings.autoCheckStartup')],
              ['1', t('settings.autoCheckEvery1')],
              ['3', t('settings.autoCheckEvery3')],
              ['7', t('settings.autoCheckEvery7')],
              ['14', t('settings.autoCheckEvery14')],
              ['30', t('settings.autoCheckEvery30')],
              ['off', t('settings.autoCheckOff')],
            ],
            onChange: (next) => setAutoCheck(setUpdateCheckMode(next)),
          }),
        ),
        h('div', {
          id: 'fm-announce-list',
          className: 'fm-announce-collapse',
          'data-open': annExpanded ? 'true' : 'false',
          'aria-hidden': annExpanded ? 'false' : 'true',
        },
          h('div', { className: 'fm-announce-collapse-inner' },
            h('div', { className: 'fm-announce-list', 'aria-label': t('settings.announcements') }, announceContent),
          ),
        ),
      )
    }

    /** 更新后首次打开插件视图时弹出的更新公告；每个版本只弹一次，关闭后可在全局设置公告栏查看。 */
    function AnnouncementPopup(props) {
      const [tr, uiLocale] = usePluginT(props?.t)
      const [popup, setPopup] = useState(null)
      const [activeRail, setActiveRail] = useState(-1)
      const dialogRef = useRef(null)
      const bodyRef = useRef(null)
      useEffect(() => {
        if (typeof localStorage === 'undefined') return undefined
        if (announcementPopupClaimed) return undefined
        if (readAnnouncementSeen() === PLUGIN_VERSION) return undefined
        announcementPopupClaimed = true
        let alive = true
        let settled = false
        ;(async () => {
          try {
            const data = await request(`${API}/announcements`, 10000)
            if (!alive) return
            const current = typeof data?.current === 'string' && data.current !== '' ? data.current : PLUGIN_VERSION
            const items = Array.isArray(data?.items) ? data.items : []
            settled = true
            if (readAnnouncementSeen() === current) return
            markAnnouncementSeen(current)
            setPopup({ current, items })
          } catch {
            settled = true
            announcementPopupClaimed = false
          }
        })()
        return () => {
          alive = false
          if (!settled) announcementPopupClaimed = false
        }
      }, [])
      const close = useCallback(() => {
        const dialog = dialogRef.current
        try {
          if (dialog && typeof dialog.close === 'function' && dialog.open === true) dialog.close()
        } catch { /* 忽略关闭异常 */ }
        setPopup(null)
      }, [])
      useEffect(() => {
        if (popup === null || popup === undefined || typeof document === 'undefined') return undefined
        const dialog = dialogRef.current
        try {
          if (dialog && typeof dialog.showModal === 'function' && dialog.open !== true) dialog.showModal()
        } catch { /* 无法进入顶层时仍由 CSS 固定定位兜底 */ }
        const body = bodyRef.current
        let onScroll = null
        if (body) {
          body.scrollTop = body.scrollHeight
          if (typeof body.addEventListener === 'function') {
            onScroll = () => {
              const nodes = typeof body.querySelectorAll === 'function' ? body.querySelectorAll('.fm-announce-item') : null
              const count = nodes ? nodes.length : 0
              if (count <= 1) return
              const maxScroll = Math.max(0, (body.scrollHeight || 0) - (body.clientHeight || 0))
              if (maxScroll <= 0) return
              const ratio = Math.max(0, Math.min(1, (body.scrollTop || 0) / maxScroll))
              setActiveRail(Math.round(ratio * (count - 1)))
            }
            body.addEventListener('scroll', onScroll, { passive: true })
            onScroll()
          }
        }
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          if (body && onScroll && typeof body.removeEventListener === 'function') body.removeEventListener('scroll', onScroll)
          try {
            if (dialog && typeof dialog.close === 'function' && dialog.open === true) dialog.close()
          } catch { /* 忽略关闭异常 */ }
        }
      }, [popup, close])
      if (popup === null || popup === undefined || typeof popup !== 'object') return null
      const english = uiLocale === 'en' || (uiLocale !== 'zh' && tr('meta.title') === 'Meta Memory')
      const current = typeof popup.current === 'string' && popup.current !== '' ? popup.current : PLUGIN_VERSION
      const items = popupAnnouncements(popup.items, current)
      const currentNorm = current.replace(/^v/i, '')
      const jumpToAnnouncement = (index) => {
        setActiveRail(index)
        const body = bodyRef.current
        const nodes = body && typeof body.querySelectorAll === 'function' ? body.querySelectorAll('.fm-announce-item') : null
        const target = nodes && nodes[index]
        if (!target || typeof target.scrollIntoView !== 'function') return
        let reduced = false
        try {
          reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        } catch { /* 无法读取媒体查询时使用默认平滑滚动 */ }
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
      }
      const timelineItems = items.map((item, index) => {
        const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
        return {
          index,
          label: itemVersion !== '' ? `v${itemVersion}` : `#${index + 1}`,
          isCurrent: itemVersion !== '' && itemVersion === currentNorm,
        }
      })
      const currentIndex = timelineItems.findIndex((entry) => entry.isCurrent)
      const highlightedIndex = activeRail >= 0 && activeRail < timelineItems.length
        ? activeRail
        : (currentIndex >= 0 ? currentIndex : Math.max(0, timelineItems.length - 1))
      return h('dialog', {
        ref: dialogRef,
        className: 'fm-announce-root',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': tr('announce.popupTitle', { version: current }),
        onCancel: (event) => {
          event?.preventDefault?.()
          close()
        },
      },
        h('div', { className: 'fm-announce-scrim', onClick: close, 'aria-hidden': 'true' }),
        h('div', {
          className: 'fm-announce-modal',
        },
          h('div', { className: 'fm-announce-modal-head' },
            h('div', { className: 'fm-announce-modal-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'bell', size: 17 })),
            h('div', { className: 'fm-announce-modal-title-wrap' },
              h('div', { className: 'fm-announce-eyebrow' }, tr('announce.badge')),
              h('h3', { className: 'fm-announce-modal-title' }, tr('announce.popupTitle', { version: current })),
              h('p', { className: 'fm-announce-modal-hint' }, tr('announce.popupHint')),
            ),
            h('button', {
              type: 'button',
              className: 'fm-announce-close',
              'aria-label': tr('announce.close'),
              title: tr('announce.close'),
              onClick: close,
            }, h(Icon, { name: 'close', size: 14 })),
          ),
          h('div', { className: 'fm-announce-layout' },
            h('div', { className: 'fm-announce-modal-body', ref: bodyRef, tabIndex: 0, role: 'region', 'aria-label': tr('announce.popupTitle', { version: current }) },
              items.length === 0
                ? h('div', { className: 'fm-announce-empty' }, tr('announce.popupEmpty', { version: current }))
                : items.map((item, index) => {
                  const key = item && typeof item.id === 'string' && item.id !== '' ? item.id : String(index)
                  const itemVersion = typeof item?.version === 'string' ? item.version.replace(/^v/i, '') : ''
                  const isCurrent = itemVersion !== '' && itemVersion === currentNorm
                  const title = pickAnnouncementText(item?.title, english)
                  const body = pickAnnouncementText(item?.body, english)
                  const meta = [
                    typeof item?.version === 'string' && item.version !== '' ? `v${item.version.replace(/^v/i, '')}` : '',
                    typeof item?.date === 'string' ? item.date : '',
                  ].filter(Boolean).join(' · ')
                  return h('article', { className: 'fm-announce-item', key, 'data-current': isCurrent ? 'true' : 'false', style: { '--fm-i': Math.min(index, 8) } },
                    h('div', { className: 'fm-announce-top' },
                      h('div', { className: 'fm-announce-title-wrap' },
                        h('div', { className: 'fm-announce-title' }, title),
                        isCurrent ? h('span', { className: 'fm-announce-latest' }, tr('announce.latestTag')) : null,
                      ),
                      meta !== '' ? h('span', { className: 'fm-announce-meta' }, meta) : null,
                    ),
                    body !== '' ? h(AnnouncementBody, { text: body }) : null,
                  )
                }),
            ),
            items.length > 1
              ? h('nav', { className: 'fm-announce-rail', 'aria-label': tr('announce.timeline') },
                ...timelineItems.map((entry) => h('button', {
                  key: `rail-${entry.index}`,
                  type: 'button',
                  className: `fm-announce-rail-btn${entry.index === highlightedIndex ? ' is-current' : ''}${entry.isCurrent ? ' is-latest' : ''}`,
                  'aria-current': entry.index === highlightedIndex ? 'true' : undefined,
                  'aria-label': tr('announce.jumpTo', { version: entry.label }),
                  title: tr('announce.jumpTo', { version: entry.label }),
                  onClick: () => jumpToAnnouncement(entry.index),
                },
                  h('span', { className: 'fm-announce-rail-dot', 'aria-hidden': 'true' }),
                  h('span', { className: 'fm-announce-rail-label' }, entry.label),
                )),
              )
              : null,
          ),
          h('div', { className: 'fm-announce-modal-foot' },
            h('button', { type: 'button', className: 'fm-btn primary', onClick: close }, tr('announce.close')),
          ),
        ),
      )
    }

    function SettingsView(props) {
      const t = props.t
      const prefs = normalizePrefs(props.prefs)
      const update = typeof props.updatePrefs === 'function' ? props.updatePrefs : () => {}
      const globalStatusDisplay = normalizeStatusDisplay(
        typeof props.globalStatusDisplay === 'string'
          ? props.globalStatusDisplay
          : readGlobalUiPrefs().statusDisplay,
      )
      const changeGlobalStatusDisplay = typeof props.onChangeGlobalStatusDisplay === 'function'
        ? props.onChangeGlobalStatusDisplay
        : () => {}
      const globalNeuralFlow = typeof props.globalNeuralFlow === 'boolean'
        ? props.globalNeuralFlow
        : readGlobalUiPrefs().neuralFlow !== false
      const changeGlobalNeuralFlow = typeof props.onChangeGlobalNeuralFlow === 'function'
        ? props.onChangeGlobalNeuralFlow
        : () => {}
      const saveSettings = typeof props.onSaveSettings === 'function' ? props.onSaveSettings : () => {}
      const saveProjectSettings = typeof props.onSaveProjectSettings === 'function' ? props.onSaveProjectSettings : () => {}
      const initializeProject = typeof props.onInitialize === 'function' ? props.onInitialize : () => {}
      const deleteProjectMemory = typeof props.onDeleteMemory === 'function' ? props.onDeleteMemory : () => {}
      const busy = props.settingsBusy === true
      const projectBusy = props.projectSettingsBusy === true
      const initializeBusy = props.initializeBusy === true
      const status = props.status ?? {}
      const habits = props.habits ?? {}
      const projectSettings = props.projectSettings && typeof props.projectSettings === 'object'
        ? props.projectSettings
        : { enabled: true, scene: 'standard', customGuidance: '', memoryLanguage: 'auto', memoryStyle: 'standard', extraGuidance: '', captureMode: 'standard', autoHabits: false, autoEvolve: false, memoryLimitChars: 0, decayEnabled: true, tidyReminderDays: 10, exists: false }
      const savedCustom = typeof projectSettings.customGuidance === 'string' ? projectSettings.customGuidance : ''
      const [customDraftState, setCustomDraft] = useState(savedCustom)
      useEffect(() => { setCustomDraft(savedCustom) }, [savedCustom, props.workspace])
      const customDraft = typeof customDraftState === 'string' ? customDraftState : savedCustom
      const savedExtra = typeof projectSettings.extraGuidance === 'string' ? projectSettings.extraGuidance : ''
      const [extraDraftState, setExtraDraft] = useState(savedExtra)
      useEffect(() => { setExtraDraft(savedExtra) }, [savedExtra, props.workspace])
      const extraDraft = typeof extraDraftState === 'string' ? extraDraftState : savedExtra
      const [tidyCopied, setTidyCopied] = useState('')
      useEffect(() => {
        if (!tidyCopied) return undefined
        const timer = setTimeout(() => setTidyCopied(''), 1800)
        return () => clearTimeout(timer)
      }, [tidyCopied])
      const flashTimerRef = useRef(null)
      useEffect(() => () => {
        if (flashTimerRef.current !== null) {
          clearTimeout(flashTimerRef.current)
          flashTimerRef.current = null
        }
      }, [])
      const uiLocale = props.uiLocale === 'zh' || props.uiLocale === 'en' ? props.uiLocale : 'auto'
      const changeUiLocale = typeof props.onChangeUiLocale === 'function' ? props.onChangeUiLocale : () => {}
      const memoryStylePresets = [
        ['minimal', 'settings.memoryStyleMinimal', 'settings.memoryStyleMinimalDesc', 'settings.memoryStyleExampleMinimal'],
        ['brief', 'settings.memoryStyleBrief', 'settings.memoryStyleBriefDesc', 'settings.memoryStyleExampleBrief'],
        ['caveman', 'settings.memoryStyleCaveman', 'settings.memoryStyleCavemanDesc', 'settings.memoryStyleExampleCaveman'],
        ['standard', 'settings.memoryStyleStandard', 'settings.memoryStyleStandardDesc', 'settings.memoryStyleExampleStandard'],
        ['detailed', 'settings.memoryStyleDetailed', 'settings.memoryStyleDetailedDesc', 'settings.memoryStyleExampleDetailed'],
      ]
      const legacyMemoryStyles = { compact: 'brief', structured: 'standard', narrative: 'detailed', action: 'standard', classical: 'minimal' }
      const styleValue = legacyMemoryStyles[projectSettings.memoryStyle] ?? projectSettings.memoryStyle
      const memoryStyle = memoryStylePresets.some(([value]) => value === styleValue) ? styleValue : 'standard'
      const currentStylePreset = memoryStylePresets.find(([value]) => value === memoryStyle) ?? memoryStylePresets[3]
      const memoryLanguage = ['auto', 'zh', 'en'].includes(projectSettings.memoryLanguage) ? projectSettings.memoryLanguage : 'auto'
      const captureMode = projectSettings.captureMode === 'explicit' ? 'explicit' : 'standard'
      const decayEnabled = projectSettings.decayEnabled !== false
      const tidyReminderDays = [0, 7, 10, 14, 30].includes(Number(projectSettings.tidyReminderDays))
        ? Number(projectSettings.tidyReminderDays)
        : 10
      const subagentMode = ['readonly', 'off', 'inherit'].includes(status.subagentMode) ? status.subagentMode : 'readonly'
      const on = (value) => value === true
      function row(key, label, hint, control) {
        return h('div', { className: 'fm-set-row', key },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, label),
            hint ? h('div', { className: 'fm-set-hint' }, hint) : null,
          ),
          control,
        )
      }
      function toggleRow(key, label, hint, checked, onChange, disabled = false) {
        return row(key, label, hint, h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          disabled: disabled || busy,
          onClick: () => { if (!disabled && !busy) onChange(!checked) },
        }))
      }
      function statusItem(key, label, enabled, textOn, textOff) {
        return h('div', { className: 'fm-status-item', key },
          h('span', null, label),
          h('span', { className: `fm-status-value${enabled ? '' : ' off'}` },
            h(Icon, { name: enabled ? 'check' : 'close', size: 12 }),
            enabled ? textOn : textOff,
          ),
        )
      }
      const accentOptions = [
        ['theme', 'settings.accentTheme'],
        ['violet', 'settings.accentViolet'],
        ['amber', 'settings.accentAmber'],
      ]
      const motionDetail = prefs.motion === 'full'
      const motionRows = [
        ['motionCards', 'settings.motionCards'],
        ['motionTabs', 'settings.motionTabs'],
        ['motionButtons', 'settings.motionButtons'],
        ['motionLoading', 'settings.motionLoading'],
        ['motionToast', 'settings.motionToast'],
      ]
      const budget = Number.isFinite(status.maxInjectChars) ? status.maxInjectChars : 600
      const budgetPresets = [400, 600, 800, 1200, 2000]
      const projectMemoryLimit = Number.isFinite(projectSettings.memoryLimitChars) ? projectSettings.memoryLimitChars : 0
      const memoryLimitPresets = [0, 4000, 8000, 16000]
      const scenePresets = [
        ['standard', 'settings.sceneStandard', 'settings.sceneDescStandard'],
        ['dev', 'settings.sceneDev', 'settings.sceneDescDev'],
        ['chat', 'settings.sceneChat', 'settings.sceneDescChat'],
        ['design', 'settings.sceneDesign', 'settings.sceneDescDesign'],
        ['custom', 'settings.sceneCustom', 'settings.sceneDescCustom'],
      ]
      const scene = scenePresets.some(([value]) => value === projectSettings.scene) ? projectSettings.scene : 'standard'
      const currentSceneDesc = scenePresets.find(([value]) => value === scene)?.[2] ?? 'settings.sceneDescStandard'
      const hasWorkspace = typeof props.workspace === 'string' && props.workspace !== ''
      const habitState = on(status.autoHabits)
        ? (habits.exists === true && habits.chars > 0
          ? t('settings.habitsStoreOn', { chars: habits.chars })
          : t('settings.habitsStoreEmpty'))
        : t('settings.habitsStoreOff')
      const projectAutoHabits = projectSettings.autoHabits === true
      const projectAutoEvolve = projectSettings.autoEvolve === true
      const projectHabitState = projectAutoHabits
        ? (habits.exists === true && habits.chars > 0
          ? t('settings.habitsStoreOn', { chars: habits.chars })
          : t('settings.habitsStoreEmpty'))
        : t('settings.habitsStoreOff')
      const projectCard = typeof props.workspace === 'string' && props.workspace !== ''
        ? h('div', { className: 'fm-card fm-anim' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), t('settings.project')),
          ),
          h('div', { className: 'fm-meta' },
            h('span', null, `${t('settings.projectFile')} ${props.file || 'PROJECT_MEMORY.md'}`),
          ),
          h('div', { className: 'fm-path-box' },
            h('span', { className: 'fm-path-text', title: props.workspace }, props.workspace),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${props.copiedKey === 'path' ? ' done' : ''}`,
              onClick: () => { if (typeof props.onCopyPath === 'function') props.onCopyPath() },
            }, h(Icon, { name: props.copiedKey === 'path' ? 'check' : 'copy', size: 12 }),
            props.copiedKey === 'path' ? t('action.copied') : t('action.copy')),
          ),
        )
        : null
      const budgetRow = h('div', { className: 'fm-set-row', key: 'budget' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.budget')),
          h('div', { className: 'fm-set-hint' }, t('settings.budgetHint')),
          h('div', { className: 'fm-preset-row' },
            ...budgetPresets.map((value) => h('button', {
              key: value,
              type: 'button',
              className: `fm-preset${budget === value ? ' on' : ''}`,
              disabled: busy,
              onClick: () => { if (!busy && budget !== value) saveSettings({ maxInjectChars: value }) },
            }, String(value))),
          ),
        ),
        h('div', { className: 'fm-budget' },
          h('input', {
            key: `budget-${budget}`,
            type: 'number',
            className: 'fm-input fm-num',
            min: 200,
            max: 4000,
            step: 50,
            defaultValue: String(budget),
            disabled: busy,
            'aria-label': t('settings.budget'),
            onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
            onBlur: (event) => {
              if (busy) return
              const raw = Number(event?.target?.value)
              const next = Number.isFinite(raw) ? Math.max(200, Math.min(4000, Math.round(raw))) : budget
              if (next !== budget) saveSettings({ maxInjectChars: next })
              else if (event?.target) event.target.value = String(next)
            },
          }),
          h('span', { className: 'fm-budget-unit' }, t('settings.charsUnit')),
        ),
      )
      const sceneRow = h('div', { className: 'fm-set-row', key: 'scene' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.scene')),
          h('div', { className: 'fm-set-hint' }, t('settings.sceneHint')),
          h('div', { className: 'fm-preset-row' },
            ...scenePresets.map(([value, labelKey]) => h('button', {
              key: value,
              type: 'button',
              className: `fm-preset${scene === value ? ' on' : ''}`,
              disabled: busy || projectBusy,
              onClick: () => { if (!busy && !projectBusy && scene !== value) saveProjectSettings({ scene: value }) },
            }, t(labelKey))),
          ),
          h('div', { className: 'fm-scene-desc' }, t(currentSceneDesc)),
        ),
      )
      const customDraftClean = customDraft.replace(/\s+/g, ' ').trim()
      const customChanged = customDraftClean !== savedCustom
      const customRow = scene === 'custom'
        ? h('div', { className: 'fm-set-row fm-set-row-col', key: 'customGuidance' },
            h('div', { className: 'fm-set-info' },
              h('div', { className: 'fm-set-label' }, t('settings.sceneCustomLabel')),
              h('div', { className: 'fm-set-hint' }, t('settings.sceneDescCustom')),
            ),
            h('textarea', {
              className: 'fm-input fm-textarea',
              rows: 2,
              maxLength: 240,
              value: customDraft,
              placeholder: t('settings.sceneCustomPlaceholder'),
              disabled: busy || projectBusy,
              'aria-label': t('settings.sceneCustomLabel'),
              onChange: (event) => { if (event?.target) setCustomDraft(String(event.target.value)) },
              onKeyDown: (event) => {
                if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey) && customChanged && !busy && !projectBusy) {
                  event.preventDefault()
                  saveProjectSettings({ customGuidance: customDraft })
                }
              },
            }),
            h('div', { className: 'fm-scene-custom-foot' },
              h('span', { className: 'fm-set-hint' }, `${Array.from(customDraftClean).length}/240`),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: busy || projectBusy || !customChanged,
                onClick: () => { if (!busy && !projectBusy && customChanged) saveProjectSettings({ customGuidance: customDraft }) },
              }, t('action.save')),
            ),
          )
        : null
      const projectEnabled = projectSettings.enabled !== false
      const enabledRow = h('div', { className: 'fm-set-row', key: 'projectEnabled' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.projectEnabled')),
          h('div', { className: 'fm-set-hint' }, t('settings.projectEnabledHint')),
          projectEnabled ? null : h('div', { className: 'fm-set-hint fm-set-warn' }, t('settings.projectDisabledHint')),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'fm-switch',
          'aria-checked': projectEnabled ? 'true' : 'false',
          'aria-label': t('settings.projectEnabled'),
          disabled: busy || projectBusy,
          onClick: () => { if (!busy && !projectBusy) saveProjectSettings({ enabled: !projectEnabled }) },
        }),
      )
      const initializeRow = props.hasMemory === false
        ? h('div', { className: 'fm-set-row', key: 'initialize' },
            h('div', { className: 'fm-set-info' },
              h('div', { className: 'fm-set-label' }, t('settings.initialize')),
              h('div', { className: 'fm-set-hint' }, t('settings.initializeHint')),
            ),
            h('button', {
              type: 'button',
              className: 'fm-btn',
              disabled: busy || projectBusy || initializeBusy,
              onClick: () => { if (!busy && !projectBusy && !initializeBusy) initializeProject() },
            }, initializeBusy ? t('settings.initializing') : t('settings.initialize')),
          )
        : null
      const extraDraftClean = extraDraft.replace(/\s+/g, ' ').trim()
      const extraChanged = extraDraftClean !== savedExtra
      const memoryLanguageRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'memoryLanguage' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.memoryLanguage')),
          h('div', { className: 'fm-set-hint' }, t('settings.memoryLanguageHint')),
        ),
        h(SettingSegmented, {
          label: t('settings.memoryLanguage'),
          value: memoryLanguage,
          options: [
            { value: 'auto', label: t('settings.memoryLanguageAuto') },
            { value: 'zh', label: t('settings.memoryLanguageZh') },
            { value: 'en', label: t('settings.memoryLanguageEn') },
          ],
          onChange: (value) => { if (!busy && !projectBusy && memoryLanguage !== value) saveProjectSettings({ memoryLanguage: value }) },
        }),
      )
      const memoryStyleRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'memoryStyle' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.memoryStyle')),
          h('div', { className: 'fm-set-hint' }, t('settings.memoryStyleHint')),
        ),
        h('div', { className: 'fm-style-grid', role: 'radiogroup', 'aria-label': t('settings.memoryStyle') },
          ...memoryStylePresets.map(([value, labelKey, descKey]) => {
            const selected = memoryStyle === value
            return h('button', {
              key: value,
              type: 'button',
              role: 'radio',
              'aria-checked': selected ? 'true' : 'false',
              className: `fm-style-option${selected ? ' on' : ''}`,
              disabled: busy || projectBusy,
              onClick: () => { if (!busy && !projectBusy && !selected) saveProjectSettings({ memoryStyle: value }) },
            },
              h('span', { className: 'fm-style-head' },
                h('span', { className: 'fm-style-dot', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-style-name' }, t(labelKey)),
              ),
              h('span', { className: 'fm-style-desc' }, t(descKey)),
            )
          }),
        ),
        h('div', { className: 'fm-style-example', 'aria-live': 'polite' },
          h('span', { className: 'fm-style-example-label' }, t('settings.memoryStyleExampleLabel')),
          h('span', { className: 'fm-style-example-text' }, t(currentStylePreset[3])),
        ),
      )
      const extraGuidanceRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'extraGuidance' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.extraGuidance')),
          h('div', { className: 'fm-set-hint' }, t('settings.extraGuidanceHint')),
        ),
        h('textarea', {
          className: 'fm-input fm-textarea',
          rows: 2,
          maxLength: 240,
          value: extraDraft,
          placeholder: t('settings.extraGuidancePlaceholder'),
          disabled: busy || projectBusy,
          'aria-label': t('settings.extraGuidance'),
          onChange: (event) => { if (event?.target) setExtraDraft(String(event.target.value)) },
          onKeyDown: (event) => {
            if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey) && extraChanged && !busy && !projectBusy) {
              event.preventDefault()
              saveProjectSettings({ extraGuidance: extraDraft })
            }
          },
        }),
        h('div', { className: 'fm-scene-custom-foot' },
          h('span', { className: 'fm-set-hint' }, `${Array.from(extraDraftClean).length}/240`),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            disabled: busy || projectBusy || !extraChanged,
            onClick: () => { if (!busy && !projectBusy && extraChanged) saveProjectSettings({ extraGuidance: extraDraft }) },
          }, t('action.save')),
        ),
      )
      const captureModeRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'captureMode' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.captureMode')),
          h('div', { className: 'fm-set-hint' }, t('settings.captureModeHint')),
        ),
        h(SettingSegmented, {
          label: t('settings.captureMode'),
          value: captureMode,
          options: [
            { value: 'standard', label: t('settings.captureStandard') },
            { value: 'explicit', label: t('settings.captureExplicit') },
          ],
          onChange: (value) => { if (!busy && !projectBusy && captureMode !== value) saveProjectSettings({ captureMode: value }) },
        }),
      )
      const subagentModeRow = h('div', { className: 'fm-set-row fm-set-row-col', key: 'subagentMode' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.subagent')),
          h('div', { className: 'fm-set-hint' }, t('settings.subagentHint')),
          h('div', { className: 'fm-set-hint' }, t(subagentMode === 'off'
            ? 'settings.subagentDescOff'
            : (subagentMode === 'inherit' ? 'settings.subagentDescInherit' : 'settings.subagentDescReadonly'))),
        ),
        h(SettingSegmented, {
          label: t('settings.subagent'),
          value: subagentMode,
          options: [
            { value: 'readonly', label: t('settings.subagentReadonly') },
            { value: 'off', label: t('settings.subagentOff') },
            { value: 'inherit', label: t('settings.subagentInherit') },
          ],
          onChange: (value) => { if (!busy && subagentMode !== value) saveSettings({ subagentMode: value }) },
        }),
      )
      const tidyPresets = [
        { id: 'standard', icon: 'wrench', title: t('settings.tidyPresetStandard'), hint: t('settings.tidyPresetStandardHint') },
        { id: 'distill', icon: 'flow', title: t('settings.tidyPresetDistill'), hint: t('settings.tidyPresetDistillHint') },
        { id: 'slim', icon: 'flow', title: t('settings.tidyPresetSlim'), hint: t('settings.tidyPresetSlimHint') },
        { id: 'conflict', icon: 'alert', title: t('settings.tidyPresetConflict'), hint: t('settings.tidyPresetConflictHint') },
        { id: 'handoff', icon: 'book', title: t('settings.tidyPresetHandoff'), hint: t('settings.tidyPresetHandoffHint') },
      ]
      const tidyWorkspace = props.workspace || ''
      const smartCopied = tidyCopied === 'smart'
      const tidyFlowSteps = [
        ['judge', 'settings.tidyFlowJudge'],
        ['maintain', 'settings.tidyFlowMaintain'],
        ['verify', 'settings.tidyFlowVerify'],
        ['report', 'settings.tidyFlowReport'],
      ]
      const tidyCopyCard = h('div', { className: 'fm-card fm-anim fm-tidy-card', id: 'fm-set-tidy' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'wrench', size: 14 }), t('settings.tidyPrompt')),
            h('p', { className: 'fm-card-sub' }, t('settings.tidyPromptHint')),
          ),
        ),
        h('div', { className: 'fm-tidy-flow', 'aria-hidden': 'true' },
          ...tidyFlowSteps.map(([id, key], index) => [
            h('span', { key: id }, t(key)),
            index < tidyFlowSteps.length - 1 ? h('i', { key: `${id}-sep` }, '→') : null,
          ]).flat().filter(Boolean),
        ),
        h('div', { className: 'fm-tidy-primary' },
          h('div', { className: 'fm-tidy-info' },
            h('div', { className: 'fm-tidy-primary-title' },
              h(Icon, { name: 'spark', size: 13 }),
              h('span', null, t('settings.tidySmartTitle')),
              h('span', { className: 'fm-tidy-recommend' }, t('settings.tidyRecommend')),
            ),
            h('div', { className: 'fm-tidy-hint' }, t('settings.tidySmartHint')),
          ),
          h('button', {
            type: 'button',
            className: `fm-btn primary fm-tidy-btn fm-tidy-smart-btn${smartCopied ? ' done' : ''}`,
            'aria-label': `${t('settings.tidySmartTitle')} · ${smartCopied ? t('action.copied') : t('settings.tidySmartCopy')}`,
            onClick: async () => {
              const mode = await deliverPrompt(tidyPrompt(t, tidyWorkspace, [], memoryStyle))
              if (mode !== 'failed') setTidyCopied('smart')
            },
          }, h(Icon, { name: smartCopied ? 'check' : 'copy', size: 12 }), smartCopied ? t('action.copied') : t('settings.tidySmartCopy')),
        ),
        h('details', { className: 'fm-tidy-manual' },
          h('summary', { className: 'fm-tidy-manual-sum' },
            h(Icon, { name: 'down', size: 12 }),
            h('span', { className: 'fm-tidy-manual-title' }, t('settings.tidyManualTitle')),
            h('span', { className: 'fm-tidy-manual-count' }, t('settings.tidyPresetCount', { count: tidyPresets.length })),
            h('span', { className: 'fm-tidy-manual-sub' }, t('settings.tidyManualHint')),
          ),
          h('div', { className: 'fm-tidy-list' },
            ...tidyPresets.map((preset) => {
              const copied = tidyCopied === preset.id
              return h('div', { className: 'fm-tidy-row', key: preset.id },
                h('div', { className: 'fm-tidy-info' },
                  h('div', { className: 'fm-tidy-title' }, h(Icon, { name: preset.icon, size: 12 }), preset.title),
                  h('div', { className: 'fm-tidy-hint' }, preset.hint),
                ),
                h('button', {
                  type: 'button',
                  className: `fm-btn ghost fm-tidy-btn${copied ? ' done' : ''}`,
                  'aria-label': `${preset.title} · ${copied ? t('action.copied') : t('action.copy')}`,
                  onClick: async () => {
                    const mode = await deliverPrompt(tidyPresetPrompt(t, preset.id, tidyWorkspace, memoryStyle))
                    if (mode !== 'failed') setTidyCopied(preset.id)
                  },
                }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }), copied ? t('action.copied') : t('action.copy')),
              )
            }),
          ),
        ),
      )
      const projectSettingsCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim fm-project-settings', id: 'fm-set-project' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), t('settings.projectSettings')),
                h('p', { className: 'fm-card-sub' }, t('settings.projectSettingsHint')),
              ),
            ),
            enabledRow,
            initializeRow,
            sceneRow,
            customRow,
            h('div', { className: 'fm-set-group', key: 'memory-personalization' }, t('settings.memoryPersonalization')),
            h('div', { className: 'fm-set-group-hint', key: 'memory-personalization-hint' }, t('settings.memoryPersonalizationHint')),
            memoryLanguageRow,
            memoryStyleRow,
            extraGuidanceRow,
            captureModeRow,
            h('div', { className: 'fm-set-group', key: 'decay' }, t('settings.decayGroup')),
            toggleRow('decayEnabled', t('settings.decayEnabled'), t('settings.decayHint'),
              decayEnabled,
              (value) => saveProjectSettings({ decayEnabled: value }),
              projectBusy,
            ),
            decayEnabled
              ? row('tidyReminderDays', t('settings.tidyReminderDays'), t('settings.tidyReminderDaysHint'),
                h(SettingSegmented, {
                  label: t('settings.tidyReminderDays'),
                  value: String(tidyReminderDays),
                  options: [0, 7, 10, 14, 30].map((value) => ({ value: String(value), label: t(`settings.tidyReminder.${value}`) })),
                  onChange: (value) => {
                    const next = Number(value)
                    if (!projectBusy && Number.isFinite(next) && next !== tidyReminderDays) saveProjectSettings({ tidyReminderDays: next })
                  },
                }),
              )
              : null,
            h('div', { className: 'fm-set-group', key: 'danger' }, t('settings.dangerZone')),
            h(DeleteMemoryRow, { key: 'deleteMemory', t, onDelete: deleteProjectMemory }),
          )
        : h('div', { className: 'fm-card fm-anim fm-project-settings', id: 'fm-set-project' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), t('settings.projectSettings')),
                h('p', { className: 'fm-card-sub' }, t('settings.projectSettingsHint')),
              ),
            ),
            h('p', { className: 'fm-card-sub' }, t('settings.projectSettingsNoProject')),
          )
      const projectHabitsCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim fm-project-habits', key: 'projectHabits', id: 'fm-set-project-habits' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('settings.projectHabits')),
                h('p', { className: 'fm-card-sub' }, t('settings.projectHabitsHint')),
              ),
              h('span', { className: 'fm-badge' }, projectHabitState),
            ),
            toggleRow('projectAutoHabits', t('settings.projectAutoHabits'), t('settings.projectAutoHabitsHint'),
              projectAutoHabits,
              (value) => saveProjectSettings({ autoHabits: value }),
              projectBusy,
            ),
            toggleRow('projectAutoEvolve', t('settings.projectAutoEvolve'), t('settings.projectAutoEvolveHint'),
              projectAutoEvolve,
              (value) => saveProjectSettings({ autoEvolve: value }),
              projectBusy,
            ),
            h('div', { className: 'fm-set-row', key: 'projectMemoryLimit' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.projectMemoryLimit')),
                h('div', { className: 'fm-set-hint' }, t('settings.projectMemoryLimitHint')),
                h('div', { className: 'fm-preset-row' },
                  ...memoryLimitPresets.map((value) => h('button', {
                    key: value,
                    type: 'button',
                    className: `fm-preset${projectMemoryLimit === value ? ' on' : ''}`,
                    disabled: busy || projectBusy,
                    onClick: () => { if (!busy && !projectBusy && projectMemoryLimit !== value) saveProjectSettings({ memoryLimitChars: value }) },
                  }, value === 0 ? t('settings.unlimited') : String(value))),
                ),
              ),
              h('div', { className: 'fm-budget' },
                h('input', {
                  key: `project-memory-limit-${projectMemoryLimit}`,
                  type: 'number',
                  className: 'fm-input fm-num',
                  min: 0,
                  max: 100000,
                  step: 1000,
                  defaultValue: String(projectMemoryLimit),
                  disabled: busy || projectBusy,
                  'aria-label': t('settings.projectMemoryLimit'),
                  onKeyDown: (event) => { if (event?.key === 'Enter' && event?.currentTarget?.blur) event.currentTarget.blur() },
                  onBlur: (event) => {
                    if (busy || projectBusy) return
                    const raw = Number(event?.target?.value)
                    const next = Number.isFinite(raw) ? Math.max(0, Math.min(100000, Math.round(raw))) : projectMemoryLimit
                    if (next !== projectMemoryLimit) saveProjectSettings({ memoryLimitChars: next })
                    else if (event?.target) event.target.value = String(next)
                  },
                }),
                h('span', { className: 'fm-budget-unit' }, t('settings.charsUnit')),
              ),
            ),
            h('div', { className: 'fm-habit-line' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, t('settings.projectHabitsPathHint')),
            ),
            h(HabitsManager, {
              t,
              scope: 'project',
              buildParams: props.buildParams,
              onChanged: props.onHabitsChanged,
            }),
          )
        : null
      const appearanceCard = hasWorkspace
        ? h('div', { className: 'fm-card fm-anim', id: 'fm-set-appearance', key: 'appearance' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance')),
                h('p', { className: 'fm-card-sub' }, props.subtitle || t('settings.subtitle')),
                h('div', { className: 'fm-prefs-scope', title: props.workspace }, t('settings.prefsScope'), h('span', { className: 'fm-prefs-path' }, props.workspace)),
              ),
            ),
            row('defaultTab', t('settings.defaultTab'), t('settings.defaultTabHint'),
              h(SettingSegmented, {
                label: t('settings.defaultTab'),
                value: prefs.defaultTab,
                options: [
                  { value: 'overview', label: t('tab.overview') },
                  { value: 'handoff', label: t('tab.handoff') },
                  { value: 'tree', label: t('tab.tree') },
                ],
                onChange: (value) => update({ defaultTab: value }),
              }),
            ),
            row('density', t('settings.density'), '',
              h(SettingSegmented, {
                label: t('settings.density'),
                value: prefs.density,
                options: [
                  { value: 'comfortable', label: t('settings.densityComfortable') },
                  { value: 'compact', label: t('settings.densityCompact') },
                ],
                onChange: (value) => update({ density: value }),
              }),
            ),
            row('motion', t('settings.motion'), t('settings.motionHint'),
              h(SettingSegmented, {
                label: t('settings.motion'),
                value: prefs.motion,
                options: [
                  { value: 'full', label: t('settings.motionFull') },
                  { value: 'reduced', label: t('settings.motionReduced') },
                ],
                onChange: (value) => update({ motion: value }),
              }),
            ),
            ...motionRows.map(([key, labelKey]) => toggleRow(
              key,
              t(labelKey),
              motionDetail ? '' : t('settings.motionDisabledHint'),
              prefs[key],
              (value) => update({ [key]: value }),
              !motionDetail,
            )),
            row('accent', t('settings.accent'), '',
              h('div', { className: 'fm-swatches', role: 'radiogroup', 'aria-label': t('settings.accent') },
                ...accentOptions.map(([value, key]) => h('button', {
                  key: value,
                  type: 'button',
                  role: 'radio',
                  'aria-checked': prefs.accent === value ? 'true' : 'false',
                  'data-swatch': value,
                  className: `fm-swatch${prefs.accent === value ? ' on' : ''}`,
                  onClick: () => update({ accent: value }),
                }, h('span', { className: 'fm-swatch-dot', 'aria-hidden': 'true' }), t(key))),
              ),
            ),
            row('autoRefresh', t('settings.autoRefresh'), t('settings.autoRefreshHint'),
              h('button', {
                type: 'button',
                role: 'switch',
                className: 'fm-switch',
                'aria-checked': prefs.autoRefresh ? 'true' : 'false',
                'aria-label': t('settings.autoRefresh'),
                onClick: () => update({ autoRefresh: !prefs.autoRefresh }),
              }),
            ),
          )
        : h('div', { className: 'fm-card fm-anim', id: 'fm-set-appearance', key: 'appearance' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'sliders', size: 14 }), t('settings.appearance')),
                h('p', { className: 'fm-card-sub' }, props.subtitle || t('settings.subtitle')),
              ),
            ),
            h('p', { className: 'fm-card-sub' }, t('settings.prefsNoProject')),
          )
      const languageCard = h('div', { className: 'fm-card fm-anim fm-lang-card', id: 'fm-set-language' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'globe', size: 14 }), t('settings.language')),
            h('p', { className: 'fm-card-sub' }, t('settings.languageHint')),
          ),
        ),
        row('language', t('settings.languageLabel'), '',
          h(SettingSegmented, {
            label: t('settings.languageLabel'),
            value: uiLocale,
            options: [
              { value: 'auto', label: t('settings.languageAuto') },
              { value: 'zh', label: t('settings.languageZh') },
              { value: 'en', label: t('settings.languageEn') },
            ],
            onChange: (value) => changeUiLocale(value),
          }),
        ),
      )
      const statusDisplayKey = globalStatusDisplay === 'kaomoji'
        ? 'settings.statusDisplayKaomoji'
        : (globalStatusDisplay === 'status' ? 'settings.statusDisplayStatus' : 'settings.statusDisplayText')
      const statusDescKey = globalStatusDisplay === 'kaomoji'
        ? 'settings.statusDisplayDescKaomoji'
        : (globalStatusDisplay === 'status' ? 'settings.statusDisplayDescStatus' : 'settings.statusDisplayDescText')
      const statusPreviewLabel = globalStatusDisplay === 'kaomoji'
        ? kaomojiFaceNode(KAOMOJI_FACES[0])
        : t('tab.memory')
      const statusPreviewCopies = ['text', 'kaomoji', 'status'].map((mode) => ({
        mode,
        text: t(mode === 'kaomoji'
          ? 'settings.statusDisplayDescKaomoji'
          : (mode === 'status' ? 'settings.statusDisplayDescStatus' : 'settings.statusDisplayDescText')),
      }))
      const statusDotLegendItems = [
        ['ready', 'settings.statusLegendReady'],
        ['writing', 'settings.statusLegendWriting'],
        ['success', 'settings.statusLegendSuccess'],
        ['failed', 'settings.statusLegendFailed'],
        ['missing', 'settings.statusLegendMissing'],
        ['empty', 'settings.statusLegendEmpty'],
        ['disabled', 'settings.statusLegendDisabled'],
      ]
      const globalAppearanceCard = props.globalMode === true
        ? h('div', { className: 'fm-card fm-anim fm-status-card', id: 'fm-set-appearance', key: 'globalAppearance' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'spark', size: 14 }), t('settings.globalAppearance')),
                h('p', { className: 'fm-card-sub' }, t('settings.globalAppearanceHint')),
              ),
              h('span', { className: 'fm-badge' }, t(statusDisplayKey)),
            ),
            h('div', { className: 'fm-set-row fm-set-row-col', key: 'statusDisplay' },
              h('div', { className: 'fm-set-info' },
                h('div', { className: 'fm-set-label' }, t('settings.statusDisplay')),
                h('div', { className: 'fm-set-hint' }, t('settings.statusDisplayHint')),
              ),
              h(SettingSegmented, {
                label: t('settings.statusDisplay'),
                value: globalStatusDisplay,
                options: [
                  { value: 'text', label: t('settings.statusDisplayText') },
                  { value: 'kaomoji', label: t('settings.statusDisplayKaomoji') },
                  { value: 'status', label: t('settings.statusDisplayStatus') },
                ],
                onChange: (value) => { if (globalStatusDisplay !== value) changeGlobalStatusDisplay(value) },
              }),
            ),
            h('div', { className: 'fm-status-showcase', 'data-mode': globalStatusDisplay },
              h('span', { className: 'fm-status-preview-pill' },
                h('span', { className: 'fm-hbtn-dot', 'data-state': 'ready', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-status-preview-label' },
                  h('span', {
                    key: `${globalStatusDisplay}:${globalStatusDisplay === 'kaomoji' ? '-v-' : 'text'}`,
                    className: 'fm-status-preview-label-in',
                  }, statusPreviewLabel),
                ),
                h(Icon, { name: 'down', size: 11 }),
              ),
              h('div', { className: 'fm-status-preview-copy' },
                h('div', { className: 'fm-status-preview-title' }, t('settings.statusPreview')),
                h('div', { className: 'fm-status-copy-stack' },
                  ...statusPreviewCopies.map((item) => h('div', {
                    key: item.mode,
                    className: `fm-status-preview-sub${item.mode === globalStatusDisplay ? ' is-on' : ''}`,
                    'aria-hidden': item.mode === globalStatusDisplay ? 'false' : 'true',
                  }, item.text)),
                ),
              ),
            ),
            h('p', { className: 'fm-card-sub fm-status-scope-note' }, t('settings.prefsNoProject')),
            h('div', { className: 'fm-status-dot-legend', role: 'list', 'aria-label': t('settings.statusDotLegend') },
              ...statusDotLegendItems.map(([state, labelKey]) => h('span', { className: 'fm-dot-legend-item', role: 'listitem', key: state },
                h('span', { className: 'fm-hbtn-dot', 'data-state': state, 'aria-hidden': 'true' }),
                t(labelKey),
              )),
            ),
          )
        : null
      const supportQrs = [
        { key: 'wechat', src: REWARD_QR_WECHAT_DATA_URL, label: t('settings.supportWechat'), alt: t('settings.supportWechatAlt') },
        { key: 'alipay', src: REWARD_QR_ALIPAY_DATA_URL, label: t('settings.supportAlipay'), alt: t('settings.supportAlipayAlt') },
      ]
      const supportCard = h('details', { className: 'fm-support', key: 'support' },
        h('summary', { className: 'fm-support-summary' },
          h('span', { className: 'fm-support-heart', 'aria-hidden': 'true' }, h(Icon, { name: 'heart', size: 13 })),
          h('span', { className: 'fm-support-label' }, t('settings.support')),
          h('span', { className: 'fm-support-arrow', 'aria-hidden': 'true' }, h(Icon, { name: 'chevron', size: 12 })),
        ),
        h('div', { className: 'fm-support-panel' },
          h('div', { className: 'fm-support-glow', 'aria-hidden': 'true' }),
          h('div', { className: 'fm-support-text' },
            h('div', { className: 'fm-support-title' }, t('settings.supportTitle')),
            h('div', { className: 'fm-support-desc' }, t('settings.supportDesc')),
          ),
          h('div', { className: 'fm-support-qrs' }, supportQrs.map((item) => h('div', { className: 'fm-support-qr-box', key: item.key },
            typeof item.src === 'string' && item.src !== ''
              ? h('img', { className: 'fm-support-qr', src: item.src, alt: item.alt, width: 112, height: 112, loading: 'lazy' })
              : h('div', { className: 'fm-support-qr fm-support-qr-empty', role: 'img', 'aria-label': item.alt }, item.alt),
            h('div', { className: 'fm-support-qr-cap' },
              h('span', { className: `fm-support-qr-dot fm-support-qr-dot-${item.key}`, 'aria-hidden': 'true' }),
              item.label,
            ),
          ))),
        ),
      )
      const globalMode = props.globalMode === true
      const updatesCard = globalMode ? h(UpdatesCard, { t, uiLocale }) : null
      const starCard = globalMode
        ? h('div', { className: 'fm-card fm-anim fm-star-card', key: 'star' },
            h('div', { className: 'fm-star-main' },
              h('span', { className: 'fm-star-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'star', size: 15 })),
              h('div', { className: 'fm-star-copy' },
                h('div', { className: 'fm-star-title' }, t('settings.starTitle')),
                h('div', { className: 'fm-star-desc' }, t('settings.starDesc')),
              ),
            ),
            h('a', {
              className: 'fm-btn primary fm-star-btn',
              href: GITHUB_REPO_URL,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
              h(Icon, { name: 'star', size: 12 }),
              h('span', null, t('settings.starAction')),
            ),
          )
        : null
      // 全局用户习惯不再单独占一栏，收进主栏「插件设置」卡片内部作为可选分组，默认折叠管理面板。
      const globalHabitsSection = globalMode
        ? h('div', { className: 'fm-set-subsection', id: 'fm-set-habits', key: 'globalHabits' },
            h('div', { className: 'fm-set-group fm-set-group-row' },
              h('span', { className: 'fm-set-group-title' }, h(Icon, { name: 'flow', size: 13 }), t('settings.habits')),
              h('span', { className: 'fm-badge' }, habitState),
            ),
            h('div', { className: 'fm-set-group-hint' }, t('settings.habitsHint')),
            toggleRow('autoHabits', t('settings.autoHabits'), t('settings.autoHabitsHint'),
              on(status.autoHabits),
              (value) => saveSettings({ autoHabits: value }),
            ),
            h('div', { className: 'fm-habit-line' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, t('settings.habitsPathHint')),
            ),
            h(HabitsManager, { t, scope: 'global', onChanged: props.onHabitsChanged }),
          )
        : null
      const pluginCard = h('div', { className: 'fm-card fm-anim', key: 'plugin', id: 'fm-set-plugin' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('settings.plugin')),
            h('p', { className: 'fm-card-sub' }, t('settings.pluginHint')),
          ),
        ),
        toggleRow('inject', t('settings.inject'), t('settings.injectHint'),
          on(status.inject),
          (value) => saveSettings({ inject: value }),
        ),
        toggleRow('tools', t('settings.tools'), t('settings.toolsHint'),
          on(status.tools),
          (value) => saveSettings({ tools: value }),
        ),
        budgetRow,
        subagentModeRow,
        globalHabitsSection,
        h('div', { className: 'fm-setting-msg' }, t('settings.enabledHint')),
      )
      const scrollToSettingsSection = (id, event) => {
        event?.preventDefault?.()
        const root = event?.currentTarget?.closest?.('.fm-root')
        const target = root && typeof root.querySelector === 'function' ? root.querySelector(`#${id}`) : null
        if (!target || typeof target.scrollIntoView !== 'function') return
        let reduced = false
        try {
          reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        } catch { /* 无法读取媒体查询时使用平滑滚动 */ }
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
        if (target.classList && typeof target.classList.add === 'function') {
          target.classList.remove('fm-set-flash')
          void target.offsetWidth
          target.classList.add('fm-set-flash')
          if (flashTimerRef.current !== null) clearTimeout(flashTimerRef.current)
          flashTimerRef.current = setTimeout(() => {
            flashTimerRef.current = null
            target.classList.remove('fm-set-flash')
          }, 1250)
        }
      }
      const globalSectionNav = globalMode
        ? h('nav', { className: 'fm-set-nav', 'aria-label': t('settings.sectionNav') },
          ...([
            ['fm-set-appearance', 'spark', 'settings.globalAppearance'],
            ['fm-set-language', 'globe', 'settings.language'],
            ['fm-set-plugin', 'shield', 'settings.plugin'],
            ['fm-set-habits', 'flow', 'settings.habits'],
            ['fm-set-project', 'book', 'settings.projectSettings'],
            ['fm-set-tidy', 'wrench', 'settings.tidyPrompt'],
          ]).map(([id, icon, labelKey]) => h('button', {
            key: id,
            type: 'button',
            className: 'fm-set-nav-link',
            onClick: (event) => scrollToSettingsSection(id, event),
          }, h(Icon, { name: icon, size: 12 }), h('span', null, t(labelKey)))),
        )
        : null
      const settingsNav = globalMode
        ? globalSectionNav
        : (hasWorkspace
          ? h('nav', { className: 'fm-set-nav', 'aria-label': t('settings.sectionNav') },
            ...([
              ['fm-set-project', 'book', 'settings.projectSettings'],
              ['fm-set-project-habits', 'flow', 'settings.projectHabits'],
              ['fm-set-plugin', 'shield', 'settings.plugin'],
              ['fm-set-language', 'globe', 'settings.language'],
              ['fm-set-appearance', 'sliders', 'settings.appearance'],
              ['fm-set-tidy', 'wrench', 'settings.tidyPrompt'],
            ]).map(([id, icon, labelKey]) => h('button', {
              key: id,
              type: 'button',
              className: 'fm-set-nav-link',
              onClick: (event) => scrollToSettingsSection(id, event),
            }, h(Icon, { name: icon, size: 12 }), h('span', null, t(labelKey)))),
          )
          : null)
      const settingsMain = globalMode
        ? [globalAppearanceCard, languageCard, tidyCopyCard]
        : [projectSettingsCard, projectHabitsCard, pluginCard]
      const settingsSide = globalMode
        ? [pluginCard, starCard, projectSettingsCard]
        : [languageCard, appearanceCard, tidyCopyCard, projectCard]
      const settingsActions = h('div', { className: 'fm-set-actions', key: 'actions' },
        typeof props.onBack === 'function'
          ? h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: props.onBack,
          }, h(Icon, { name: 'back', size: 12 }), props.backLabel || t('settings.back'))
          : null,
        h('button', {
          type: 'button',
          className: 'fm-btn ghost',
          onClick: () => { if (typeof props.onReset === 'function') props.onReset() },
        }, h(Icon, { name: 'refresh', size: 12 }), t('settings.reset')),
      )
      return h('div', { className: 'fm-settings' },
        updatesCard,
        settingsNav,
        globalMode
          ? h('div', { className: 'fm-settings-grid' },
            h('div', { className: 'fm-settings-col fm-settings-col-main' }, ...settingsMain),
            h('div', { className: 'fm-settings-col fm-settings-col-side' }, ...settingsSide),
          )
          : h('div', { className: 'fm-settings-masonry' }, ...settingsMain, ...settingsSide),
        settingsActions,
        supportCard,
      )
    }

    function formatHistoryTime(time, uiLocale) {
      const value = Number(time)
      if (!Number.isFinite(value) || value <= 0) return ''
      try {
        return new Date(value).toLocaleString(uiLocale === 'en' ? 'en-US' : 'zh-CN', {
          year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        })
      } catch {
        return ''
      }
    }

    /** 单项目「历史」标签页：列出快照、查看与当前记忆的差异，并可一键回滚。 */
    function HistoryPanel(props) {
      const t = props.t
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const revision = typeof props.revision === 'string' ? props.revision : ''
      const onRestored = typeof props.onRestored === 'function' ? props.onRestored : () => {}
      const onRetentionChange = typeof props.onRetentionChange === 'function' ? props.onRetentionChange : null
      const retentionProp = [0, 3, 7, 30].includes(props.retentionDays) ? props.retentionDays : 0
      const [entries, setEntries] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [selectedId, setSelectedId] = useState('')
      const [detail, setDetail] = useState(null)
      const [detailLoading, setDetailLoading] = useState(false)
      const [detailError, setDetailError] = useState('')
      const [confirmId, setConfirmId] = useState('')
      const [busy, setBusy] = useState(false)
      const [note, setNote] = useState('')
      const [refreshTick, setRefreshTick] = useState(0)
      const [retention, setRetention] = useState(String(retentionProp))
      const [retentionBusy, setRetentionBusy] = useState(false)
      const [clearConfirm, setClearConfirm] = useState(false)
      const [clearing, setClearing] = useState(false)
      const [query, setQuery] = useState('')
      const [onlyChanges, setOnlyChanges] = useState(true)
      const list = Array.isArray(entries) ? entries : null
      const selectedRef = useRef('')
      selectedRef.current = selectedId
      const detailSeq = useRef(0)
      useEffect(() => { setRetention(String(retentionProp)) }, [retentionProp])
      const loadingFlag = loading === true
      const errorText = typeof error === 'string' ? error : ''
      const selected = typeof selectedId === 'string' ? selectedId : ''
      const detailErrorText = typeof detailError === 'string' ? detailError : ''
      const detailBusy = detailLoading === true
      const noteText = typeof note === 'string' ? note : ''
      const confirmTarget = typeof confirmId === 'string' ? confirmId : ''
      const searchText = typeof query === 'string' ? query.trim().toLowerCase() : ''
      const reasonKeyOf = (value) => `history.reason.${['write', 'import', 'restore'].includes(value) ? value : 'write'}`
      const filteredList = list === null
        ? null
        : (searchText === ''
          ? list
          : list.filter((entry) => {
            const titleText = Array.isArray(entry.sectionTitles) ? entry.sectionTitles.join(' ') : ''
            const haystack = [
              t(reasonKeyOf(entry.reason)),
              entry.detail ?? '',
              formatHistoryTime(entry.time, props.uiLocale),
              titleText,
              entry.reason ?? '',
            ].join(' ').toLowerCase()
            return haystack.includes(searchText)
          }))

      const loadList = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/history${buildParams()}`)
          const next = Array.isArray(data?.entries) ? data.entries : []
          setEntries(next)
          setClearConfirm(false)
          if (selectedRef.current !== '' && !next.some((entry) => entry.id === selectedRef.current)) {
            detailSeq.current += 1
            setSelectedId('')
            setDetail(null)
            setDetailError('')
            setConfirmId('')
            setDetailLoading(false)
          }
        } catch (failure) {
          setError(errorTextFor(t, failure))
        } finally {
          setLoading(false)
        }
      }, [buildParams, t])
      useEffect(() => { loadList() }, [loadList, revision, refreshTick])

      useEffect(() => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey) return
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-hist-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [])

      const closeDetail = useCallback(() => {
        detailSeq.current += 1
        setSelectedId('')
        setDetailError('')
        setConfirmId('')
        setDetailLoading(false)
      }, [])

      const openDetail = useCallback(async (id) => {
        const mine = ++detailSeq.current
        setSelectedId(id)
        setDetail(null)
        setDetailError('')
        setConfirmId('')
        setNote('')
        setDetailLoading(true)
        try {
          const data = await request(`${API}/history${buildParams({ id })}`)
          if (mine !== detailSeq.current) return
          setDetail(data ?? null)
        } catch (failure) {
          if (mine === detailSeq.current) setDetailError(errorTextFor(t, failure))
        } finally {
          if (mine === detailSeq.current) setDetailLoading(false)
        }
      }, [buildParams, t])

      const toggleDetail = useCallback((id) => {
        if (selectedRef.current === id) closeDetail()
        else openDetail(id)
      }, [closeDetail, openDetail])

      const changeRetention = useCallback(async (next) => {
        if (retentionBusy || next === retention) return
        if (onRetentionChange === null) return
        const previous = retention
        setRetention(next)
        setRetentionBusy(true)
        setNote('')
        try {
          const ok = await onRetentionChange(Number(next))
          if (ok === false) {
            setRetention(previous)
            return
          }
          setNote(t('history.retentionSaved'))
          setRefreshTick((value) => value + 1)
        } catch {
          setRetention(previous)
        } finally {
          setRetentionBusy(false)
        }
      }, [onRetentionChange, retention, retentionBusy, t])

      const clearAllHistory = useCallback(async () => {
        if (clearing || busy) return
        setClearing(true)
        setNote('')
        setDetailError('')
        try {
          const data = await request(`${API}/history-clear${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          })
          const removed = Number.isFinite(Number(data?.removed)) ? Number(data.removed) : (list?.length ?? 0)
          detailSeq.current += 1
          setEntries([])
          setSelectedId('')
          setDetail(null)
          setConfirmId('')
          setDetailError('')
          setClearConfirm(false)
          setNote(t('history.cleared', { count: removed }))
        } catch (failure) {
          setDetailError(errorTextFor(t, failure))
        } finally {
          setClearing(false)
        }
      }, [busy, buildParams, clearing, list, t])

      const restoreSnapshot = useCallback(async (id) => {
        if (busy || id === '') return
        setBusy(true)
        setDetailError('')
        setNote('')
        try {
          await request(`${API}/history-restore${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id, expectedRevision: revision }),
          })
          setConfirmId('')
          detailSeq.current += 1
          setSelectedId('')
          setDetail(null)
          setNote(t('history.restored'))
          setRefreshTick((value) => value + 1)
          onRestored()
        } catch (failure) {
          setDetailError(failure?.code === 'REVISION_CONFLICT' ? t('history.conflict') : errorTextFor(t, failure))
        } finally {
          setBusy(false)
        }
      }, [busy, buildParams, onRestored, revision, t])

      const renderSummary = (diff) => {
        const summary = diff?.summary ?? {}
        return h('div', { className: 'fm-hist-summary' },
          summary.added > 0 ? h('span', { className: 'fm-hist-summary-chip is-added' }, `+${summary.added} ${t('history.status.added')}`) : null,
          summary.changed > 0 ? h('span', { className: 'fm-hist-summary-chip is-changed' }, `~${summary.changed} ${t('history.status.changed')}`) : null,
          summary.removed > 0 ? h('span', { className: 'fm-hist-summary-chip is-removed' }, `-${summary.removed} ${t('history.status.removed')}`) : null,
          summary.unchanged > 0 ? h('span', { className: 'fm-hist-summary-chip' }, `${summary.unchanged} ${t('history.status.unchanged')}`) : null,
        )
      }

      const renderList = () => {
        if (loadingFlag && list === null) {
          return h('div', { className: 'fm-history-skeleton' },
            h('span', { className: 'fm-skeleton', style: { width: '54%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '82%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '68%' } }),
          )
        }
        if (errorText !== '') {
          return h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'alert', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('history.errorTitle')),
            h('div', { className: 'fm-empty-hint' }, errorText),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => setRefreshTick((value) => value + 1) }, t('action.retry')),
          )
        }
        if (list === null || list.length === 0) {
          return h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'clock', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('history.empty')),
            h('div', { className: 'fm-empty-hint' }, t('history.emptyHint')),
          )
        }
        if (filteredList === null || filteredList.length === 0) {
          return h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'search', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('history.noMatch')),
            h('div', { className: 'fm-empty-hint' }, t('history.noMatchHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => setQuery(''),
            }, t('history.clearSearch')),
          )
        }
        return h('div', { className: 'fm-hist-list' },
          ...filteredList.map((entry) => {
            const isOpen = selected === entry.id
            const titleHits = searchText !== '' && Array.isArray(entry.sectionTitles)
              ? entry.sectionTitles.filter((title) => String(title).toLowerCase().includes(searchText)).slice(0, 3)
              : []
            return h('div', {
              key: entry.id,
              className: `fm-hist-row${isOpen ? ' on' : ''}`,
            },
            h('div', { className: 'fm-hist-row-main' },
              h('span', { className: 'fm-hist-reason' }, t(reasonKeyOf(entry.reason))),
              h('span', { className: 'fm-hist-time' }, formatHistoryTime(entry.time, props.uiLocale)),
              entry.detail !== '' ? h('span', { className: 'fm-hist-row-detail' }, highlightText(entry.detail, query)) : null,
              ...titleHits.map((title) => h('span', { key: title, className: 'fm-hist-title-hit' }, highlightText(title, query))),
              h('span', { className: 'fm-hist-meta' }, t('history.meta', { entries: entry.entries, chars: entry.chars })),
            ),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${isOpen ? ' on' : ''}`,
              'aria-expanded': isOpen ? 'true' : 'false',
              onClick: () => toggleDetail(entry.id),
            }, h(Icon, { name: isOpen ? 'close' : 'clock', size: 12 }), h('span', { className: 'fm-btn-label' }, isOpen ? t('history.hideDiff') : t('history.viewDiff'))),
            )
          }),
        )
      }

      const renderDetail = () => {
        if (detailBusy) {
          return h('div', { className: 'fm-card fm-hist-detail' },
            h('span', { className: 'fm-skeleton', style: { width: '42%', marginBottom: '10px' } }),
            h('span', { className: 'fm-skeleton', style: { width: '88%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '74%', marginTop: '8px' } }),
          )
        }
        if (detailErrorText !== '') {
          return h('div', { className: 'fm-card fm-hist-detail' },
            h('div', { className: 'fm-error', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, detailErrorText)),
          )
        }
        if (detail === null || detail === undefined) return null
        const diff = detail.diff ?? { summary: {}, entries: [] }
        const snapshot = detail.snapshot ?? {}
        const confirming = confirmTarget === selected && selected !== ''
        const changeEntries = Array.isArray(diff.entries) ? diff.entries : []
        const hiddenSameLines = changeEntries.reduce((total, entry) => {
          const lines = Array.isArray(entry.lines) ? entry.lines : []
          return total + lines.filter((line) => line.type === 'same').length
        }, 0)
        return h('div', { className: 'fm-card fm-hist-detail' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.detailTitle')),
              h('p', { className: 'fm-card-sub' }, `${formatHistoryTime(snapshot.time, props.uiLocale)} · ${t(`history.reason.${['write', 'import', 'restore'].includes(snapshot.reason) ? snapshot.reason : 'write'}`)}${snapshot.detail ? ` · ${snapshot.detail}` : ''}`),
            ),
            h('div', { className: 'fm-hero-actions' },
              confirming
                ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => setConfirmId('') }, t('action.cancel'))
                : h('button', { type: 'button', className: 'fm-btn', onClick: () => setConfirmId(selected) }, h(Icon, { name: 'refresh', size: 12 }), h('span', { className: 'fm-btn-label' }, t('history.restore'))),
              confirming
                ? h('button', { type: 'button', className: 'fm-btn danger', disabled: busy === true, onClick: () => restoreSnapshot(selected) }, busy === true ? t('history.restoring') : t('history.confirmRestore'))
                : null,
            ),
          ),
          confirming
            ? h('div', { className: 'fm-note fm-hist-warning' }, h(Icon, { name: 'alert', size: 13 }), t('history.restoreWarning'))
            : null,
          renderSummary(diff),
          hiddenSameLines > 0
            ? h('div', { className: 'fm-hist-fold-bar' },
              h('span', { className: 'fm-hist-fold-note' },
                h(Icon, { name: onlyChanges ? 'list' : 'text', size: 12 }),
                onlyChanges ? t('history.foldedLines', { count: hiddenSameLines }) : t('history.allLinesShown'),
              ),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-hist-fold-toggle',
                'aria-pressed': onlyChanges ? 'true' : 'false',
                onClick: () => setOnlyChanges((value) => !value),
              }, h(Icon, { name: onlyChanges ? 'file' : 'list', size: 12 }), onlyChanges ? t('history.showAllLines') : t('history.onlyChanges')),
            )
            : null,
          changeEntries.length > 0
            ? h('div', { className: 'fm-hist-changes' },
              ...changeEntries.map((entry, index) => {
                const rawLines = Array.isArray(entry.lines) ? entry.lines : []
                const visibleLines = onlyChanges ? rawLines.filter((line) => line.type !== 'same') : rawLines
                return h('div', { className: 'fm-hist-change', key: `${entry.title}-${index}` },
                  h('div', { className: 'fm-hist-change-head' },
                    h('span', { className: 'fm-hist-status', 'data-status': entry.status }, t(`history.status.${entry.status}`)),
                    h('span', { className: 'fm-hist-change-title' }, entry.title),
                  ),
                  h('pre', { className: 'fm-hist-diff' },
                    ...visibleLines.map((line, lineIndex) => h('div', {
                      key: lineIndex,
                      className: `fm-hist-line fm-hist-line-${line.type}`,
                    }, `${line.type === 'add' ? '+' : (line.type === 'del' ? '-' : ' ')} ${line.text}`)),
                  ),
                )
              }))
            : h('div', { className: 'fm-note' }, h(Icon, { name: 'check', size: 13 }), t('history.sameAsCurrent')),
        )
      }

      const hasEntries = list !== null && list.length > 0
      const retentionOptions = ['0', '3', '7', '30'].map((value) => [value, t(`history.retention.${value}`)])
      const searchBar = hasEntries
        ? h('div', { className: 'fm-hist-search-row' },
          h('div', { className: 'fm-filter fm-hist-filter' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              id: 'fm-hist-search',
              type: 'text',
              className: 'fm-input',
              value: query,
              placeholder: t('history.searchPlaceholder'),
              'aria-label': t('history.searchPlaceholder'),
              onChange: (event) => setQuery(String(event?.target?.value ?? '')),
              onKeyDown: (event) => {
                if (event?.key !== 'Escape') return
                if (query !== '') {
                  event.preventDefault()
                  setQuery('')
                } else if (typeof event?.currentTarget?.blur === 'function') {
                  event.currentTarget.blur()
                }
              },
            }),
            searchText !== ''
              ? h('button', {
                type: 'button',
                className: 'fm-filter-clear',
                title: t('history.clearSearch'),
                'aria-label': t('history.clearSearch'),
                onClick: () => setQuery(''),
              }, h(Icon, { name: 'close', size: 12 }))
              : null,
          ),
          searchText !== ''
            ? h('span', { className: 'fm-badge' }, t('history.searchCount', { shown: filteredList?.length ?? 0, total: list.length }))
            : null,
        )
        : null

      return h('div', {
        className: 'fm-main fm-anim',
        id: 'fm-panel-history',
        role: 'tabpanel',
        'aria-labelledby': 'fm-tab-history',
      },
        h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('history.title')),
              h('p', { className: 'fm-card-sub' }, t('history.hint')),
            ),
            h('button', {
              type: 'button',
              className: `fm-btn ghost${loadingFlag ? ' fm-spinning' : ''}`,
              disabled: loadingFlag,
              onClick: () => setRefreshTick((value) => value + 1),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 13 })), h('span', { className: 'fm-btn-label' }, t('action.refresh'))),
          ),
          h('div', { className: 'fm-hist-toolbar' },
            h('div', { className: 'fm-hist-retention' },
              h('span', { className: 'fm-hist-retention-label' }, t('history.retention')),
              h(SelectMenu, {
                id: 'history-retention',
                label: t('history.retention'),
                value: retention,
                options: retentionOptions,
                onChange: changeRetention,
              }),
            ),
            hasEntries
              ? h('div', { className: 'fm-hist-actions' },
                clearConfirm
                  ? [
                    h('button', {
                      key: 'cancel-clear',
                      type: 'button',
                      className: 'fm-btn ghost',
                      disabled: clearing,
                      onClick: () => setClearConfirm(false),
                    }, t('action.cancel')),
                    h('button', {
                      key: 'confirm-clear',
                      type: 'button',
                      className: 'fm-btn danger',
                      disabled: clearing,
                      onClick: clearAllHistory,
                    }, clearing ? t('history.clearing') : t('history.clearConfirm')),
                  ]
                  : h('button', {
                    type: 'button',
                    className: 'fm-btn ghost danger',
                    disabled: clearing,
                    onClick: () => { setClearConfirm(true); setNote('') },
                  }, h(Icon, { name: 'close', size: 12 }), h('span', { className: 'fm-btn-label' }, t('history.clear'))),
                )
              : null,
          ),
          clearConfirm && hasEntries
            ? h('div', { className: 'fm-note fm-hist-warning', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), t('history.clearWarning', { count: list.length }))
            : null,
          noteText !== ''
            ? h('div', { className: 'fm-note fm-hist-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), noteText)
            : null,
          selected === '' && detailErrorText !== ''
            ? h('div', { className: 'fm-error fm-hist-note', role: 'alert' }, h(Icon, { name: 'alert', size: 14 }), h('span', { className: 'fm-error-text' }, detailErrorText))
            : null,
          searchBar,
          renderList(),
        ),
        h('div', {
          className: 'fm-hist-detail-wrap',
          'data-open': selected !== '' ? 'true' : 'false',
          'aria-hidden': selected === '' ? 'true' : 'false',
        }, h('div', { className: 'fm-hist-detail-inner' }, renderDetail())),
      )
    }

    /** 概览流式轨迹：把分类节点用连续流线串起来，节点可点击进入对应目录；不依赖后端数据。 */
    function OverviewFlow(props) {
      const t = props.t
      const groups = Array.isArray(props.groups) ? props.groups : []
      const animated = props.animated !== false
      const onPick = typeof props.onPick === 'function' ? props.onPick : () => {}
      const width = 720
      const height = 92
      const count = groups.length
      const nodes = groups.map((group, index) => ({
        group,
        x: count <= 1 ? width / 2 : 52 + (index * (width - 104)) / (count - 1),
        y: 42 + (index % 2 === 0 ? -9 : 9),
      }))
      const curve = (points) => {
        if (points.length === 0) return ''
        if (points.length === 1) return `M ${points[0].x - 96} ${points[0].y + 4} C ${points[0].x - 46} ${points[0].y - 12}, ${points[0].x + 46} ${points[0].y - 12}, ${points[0].x + 96} ${points[0].y + 4}`
        let d = `M ${points[0].x} ${points[0].y}`
        for (let index = 0; index < points.length - 1; index += 1) {
          const a = points[index]
          const b = points[index + 1]
          const mid = (b.x - a.x) / 2
          d += ` C ${a.x + mid} ${a.y}, ${b.x - mid} ${b.y}, ${b.x} ${b.y}`
        }
        return d
      }
      const streamPoints = count <= 1
        ? [{ x: 28, y: 46 }, { x: width / 2, y: nodes[0]?.y ?? 46 }, { x: width - 28, y: 46 }]
        : [{ x: 22, y: 46 }, ...nodes.map((node) => ({ x: node.x, y: node.y })), { x: width - 22, y: 46 }]
      const mainPath = curve(streamPoints)
      const lowerPath = curve(streamPoints.map((point, index) => ({ x: point.x, y: Math.min(height - 12, point.y + 22 + (index % 2 === 0 ? 0 : 5)) })))
      const dotDuration = `${Math.max(7, count * 1.8)}s`
      return h('div', {
        className: `fm-flow-band${animated ? '' : ' is-static'}`,
        role: 'group',
        'aria-label': t('overview.flowAria'),
      },
        h('div', { className: 'fm-flow-band-head' },
          h('span', { className: 'fm-flow-band-title' }, h(Icon, { name: 'spark', size: 13 }), t('overview.flow')),
          h('span', { className: 'fm-flow-band-hint' }, t('overview.flowHint')),
        ),
        h('div', { className: 'fm-flow-band-scroll' },
          h('div', { className: 'fm-flow-stage', style: { minWidth: `${Math.max(320, count * 88)}px` } },
            h('svg', {
              className: 'fm-flow-svg',
              viewBox: `0 0 ${width} ${height}`,
              preserveAspectRatio: 'none',
              'aria-hidden': 'true',
            },
              h('path', { className: 'fm-flow-base', d: mainPath }),
              h('path', { className: 'fm-flow-pulse', d: mainPath }),
              h('path', { className: 'fm-flow-base is-soft', d: lowerPath }),
              h('path', { className: 'fm-flow-pulse is-slow', d: lowerPath }),
              animated && mainPath !== ''
                ? h('circle', { className: 'fm-flow-dot', r: '2.3' },
                  h('animateMotion', { dur: dotDuration, repeatCount: 'indefinite', path: mainPath }))
                : null,
            ),
            ...nodes.map((node) => h('button', {
              key: node.group.id,
              type: 'button',
              className: 'fm-flow-node',
              style: { left: `${(node.x / width) * 100}%`, top: `${node.y}px` },
              title: `${t(node.group.key)} · ${t('dir.groupCount', { count: node.group.sections.length })}`,
              onClick: () => onPick(node.group.id),
            },
              h('span', { className: 'fm-flow-node-dot' },
                h(Icon, { name: node.group.icon, size: 14 }),
                h('span', { className: 'fm-flow-node-count' }, node.group.sections.length),
              ),
              h('span', { className: 'fm-flow-node-label' }, t(node.group.key)),
            )),
          ),
        ),
      )
    }

    /** 概览底部留白里的轻量流线背景，随主题强调色变化；减少动态效果时保持静止。 */
    function OverviewStreamTail(props) {
      const animated = props.animated !== false
      return h('svg', {
        className: `fm-overview-stream${animated ? '' : ' is-static'}`,
        viewBox: '0 0 600 58',
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
      },
        h('path', { className: 'fm-flow-tail', d: 'M 12 20 C 110 2, 190 40, 300 22 S 500 4, 588 20' }),
        h('path', { className: 'fm-flow-tail is-soft', d: 'M 0 38 C 120 22, 210 50, 320 36 S 520 20, 600 34' }),
        h('path', { className: 'fm-flow-tail is-soft is-alt', d: 'M 60 48 C 160 36, 260 54, 360 42 S 520 30, 570 42' }),
      )
    }

    /** AGENTS.md 规则卡片：项目概览只读写项目级规则，总控只读写全局规则；默认收起，按需展开或编辑。 */
    function RulesCard(props) {
      const t = props.t
      const rules = props.rules && typeof props.rules === 'object' ? props.rules : {}
      const activeScope = props.scope === 'project' ? 'project' : 'global'
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const onSaved = typeof props.onSaved === 'function' ? props.onSaved : null
      const [previewOpen, setPreviewOpen] = useState(false)
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState('')
      const [busyState, setBusy] = useState(false)
      const [noteState, setNote] = useState(null)
      const busy = busyState === true
      const note = noteState && typeof noteState === 'object' ? noteState : null
      const draftText = typeof draft === 'string' ? draft : ''
      const editingActive = editing === true
      const previewVisible = previewOpen === true && !editingActive
      const current = rules[activeScope] && typeof rules[activeScope] === 'object' ? rules[activeScope] : {}
      const path = typeof current.path === 'string' ? current.path : ''
      const exists = current.exists === true
      const content = typeof current.content === 'string' ? current.content : ''
      const hasContent = content.trim() !== ''
      const revealOpen = editingActive || previewVisible
      const scopeLabelKey = activeScope === 'project' ? 'settings.rulesProject' : 'settings.rulesGlobal'
      const busyRef = useRef(false)
      busyRef.current = busy
      const beginEdit = () => {
        setDraft(content)
        setEditing(true)
        setPreviewOpen(false)
        setNote(null)
      }
      const cancelEdit = () => {
        if (busyRef.current) return
        setEditing(false)
        setDraft('')
      }
      const save = async () => {
        if (busyRef.current) return
        setBusy(true)
        setNote(null)
        try {
          await request(`${API}/rules${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ scope: activeScope, content: draftText }),
          })
          setEditing(false)
          setPreviewOpen(false)
          setNote({ text: t('settings.rulesSaved'), bad: false })
          if (onSaved) await onSaved()
        } catch (failure) {
          setNote({ text: failure?.message || t('error.network'), bad: true })
        } finally {
          setBusy(false)
        }
      }
      const noteNode = note !== null
        ? (note.bad ? h('span', { className: 'fm-set-warn', role: 'alert' }, note.text) : h('span', { role: 'status' }, note.text))
        : null
      const metaNode = editingActive
        ? h('span', { className: 'fm-rule-meta-line' },
          `${draftText.length} / 40000 · ${t('settings.rulesLimit', { limit: 40000 })}`,
          noteNode,
        )
        : (noteNode !== null
          ? h('span', { className: 'fm-rule-meta-line' }, noteNode)
          : (exists ? h('span', { className: 'fm-rule-meta-line' }, t('settings.rulesMeta', { chars: current.chars ?? content.length, lines: current.lines ?? 0 })) : h('span', { className: 'fm-rule-meta-line' }, '')))
      return h('div', { className: 'fm-card fm-anim fm-rules-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('settings.rules')),
            h('p', { className: 'fm-card-sub' }, t('settings.rulesHint')),
          ),
          h('div', { className: 'fm-rule-head-actions' },
            h('span', { className: 'fm-badge' }, t(scopeLabelKey)),
          ),
        ),
        path !== '' ? h('div', { className: 'fm-rule-path', title: path }, path) : null,
        h('div', {
          className: 'fm-rule-reveal',
          'data-open': revealOpen ? 'true' : 'false',
          'aria-hidden': revealOpen ? 'false' : 'true',
        },
          h('div', { className: 'fm-rule-reveal-inner' },
            editingActive
              ? h('textarea', {
                className: 'fm-input fm-textarea fm-rule-edit-area',
                value: draftText,
                maxLength: 40000,
                'aria-label': t('settings.rulesEdit'),
                onChange: (event) => { if (event?.target) setDraft(String(event.target.value)) },
              })
              : previewVisible
                ? (hasContent
                  ? h('pre', { className: 'fm-rule-preview' }, content)
                  : h('div', { className: 'fm-rule-empty' }, t('settings.rulesEmpty')))
                : null,
          ),
        ),
        h('div', { className: 'fm-rule-foot' },
          metaNode,
          editingActive
            ? h('div', { className: 'fm-rule-actions' },
              h('button', { type: 'button', className: 'fm-btn ghost fm-rule-btn', disabled: busy, onClick: cancelEdit }, t('action.cancel')),
              h('button', { type: 'button', className: 'fm-btn primary fm-rule-btn', disabled: busy, onClick: save }, t('settings.rulesSave')),
            )
            : h('div', { className: 'fm-rule-actions' },
              hasContent
                ? h('button', {
                  type: 'button',
                  className: 'fm-btn ghost fm-rule-btn',
                  disabled: busy,
                  'aria-expanded': previewVisible ? 'true' : 'false',
                  onClick: () => setPreviewOpen(!previewVisible),
                }, t(previewVisible ? 'settings.rulesHide' : 'settings.rulesShow'))
                : null,
              h('button', { type: 'button', className: 'fm-btn fm-rule-btn', disabled: busy, onClick: beginEdit },
                h(Icon, { name: 'edit', size: 12 }), t('settings.rulesEdit')),
            ),
        ),
      )
    }

    /** 本地注入预览：只读展示当前配置下会拼进智能体上下文的完整文本。 */
    /** 概览里的记忆新鲜度条：按最近更新时间分档，可点击分段查看具体条目并在目录中打开。 */
    function DecayBar(props) {
      const t = props.t
      const [openState, setOpen] = useState('')
      const open = openState === 'fresh' || openState === 'fading' || openState === 'dormant' ? openState : ''
      const buckets = Array.isArray(props.buckets) ? props.buckets : []
      const active = open !== '' ? (buckets.find((bucket) => bucket.id === open) ?? null) : null
      const overdue = props.overdue === true
      const latestAge = Number.isFinite(props.latestAge) ? props.latestAge : 0
      const copied = props.copied === true
      const onCopy = typeof props.onCopy === 'function' ? props.onCopy : () => {}
      const onOpenItem = typeof props.onOpenItem === 'function' ? props.onOpenItem : () => {}
      const subText = overdue
        ? `${t('overview.decayOverdue', { days: latestAge })} · ${t('overview.decayHint')}`
        : (latestAge > 0 && latestAge < 14 ? `${t('overview.decayHealthy')} · ${t('overview.decayHint')}` : t('overview.decayHint'))
      const toggle = (id) => setOpen(open === id ? '' : id)
      return h('div', { className: `fm-decay${overdue ? ' is-overdue' : ''}`, role: 'status' },
        h('div', { className: 'fm-decay-head' },
          h('div', { className: 'fm-decay-main' },
            h('span', { className: 'fm-decay-icon' }, h(Icon, { name: overdue ? 'alert' : 'clock', size: 14 })),
            h('div', { className: 'fm-decay-text' },
              h('div', { className: 'fm-decay-title' }, t('overview.decayTitle')),
              h('div', { className: 'fm-decay-sub' }, subText),
            ),
          ),
          h('div', { className: 'fm-decay-side' },
            h('div', { className: 'fm-decay-chips', role: 'group', 'aria-label': t('overview.decayTitle') },
              ...buckets.map((bucket) => {
                const count = Array.isArray(bucket.items) ? bucket.items.length : 0
                const expanded = open === bucket.id
                return h('button', {
                  key: bucket.id,
                  type: 'button',
                  className: `fm-decay-chip${bucket.className ? ` ${bucket.className}` : ''}`,
                  disabled: count === 0,
                  'aria-expanded': expanded ? 'true' : 'false',
                  title: t('overview.decayChipTitle'),
                  onClick: () => toggle(bucket.id),
                }, t(bucket.labelKey, { count }))
              }),
            ),
            overdue
              ? h('button', {
                type: 'button',
                className: `fm-btn primary fm-decay-btn${copied ? ' done' : ''}`,
                onClick: onCopy,
              }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }),
              copied ? t('action.copied') : t('overview.decayCopy'))
              : null,
          ),
        ),
        active
          ? h('div', { className: 'fm-decay-detail' },
            h('div', { className: 'fm-decay-detail-label' }, t('overview.decayDetail')),
            active.items.length > 0
              ? h('div', { className: 'fm-decay-detail-list' },
                ...active.items.map((item, index) => h('button', {
                  key: `${item.title}-${index}`,
                  type: 'button',
                  className: 'fm-decay-item',
                  title: item.title,
                  onClick: () => onOpenItem(item.title),
                },
                h('span', null, item.title),
                h('span', { className: 'fm-decay-item-age' }, item.age === 0 ? t('overview.itemToday') : t('overview.itemAge', { days: item.age })),
                )),
              )
              : h('div', { className: 'fm-decay-detail-empty' }, t('overview.decayNone')),
          )
          : null,
      )
    }

    function ConflictPanel(props) {
      const t = props.t
      const conflicts = Array.isArray(props.conflicts)
        ? props.conflicts.filter((item) => item !== null && typeof item === 'object' && typeof item.aLine === 'string' && typeof item.bLine === 'string')
        : []
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const onResolved = typeof props.onResolved === 'function' ? props.onResolved : () => {}
      const revision = typeof props.revision === 'string' ? props.revision : ''
      const [editingState, setEditing] = useState('')
      const [draftState, setDraft] = useState('')
      const [busyState, setBusy] = useState('')
      const [noteState, setNote] = useState('')
      const [errorState, setError] = useState('')
      const editingKey = typeof editingState === 'string' ? editingState : ''
      const draft = typeof draftState === 'string' ? draftState : ''
      const busyKey = typeof busyState === 'string' ? busyState : ''
      const note = typeof noteState === 'string' ? noteState : ''
      const error = typeof errorState === 'string' ? errorState : ''
      if (conflicts.length === 0) return null
      const keyOf = (item, index) => `${item.sameEntry === true ? 'same' : 'cross'}|${(Array.isArray(item.titles) ? item.titles : []).join('|')}|${item.aLine}|${item.bLine}|${index}`
      const resolve = async (item, index, action, replacement = '') => {
        const key = keyOf(item, index)
        if (busyKey !== '') return
        const titles = Array.isArray(item.titles) ? item.titles : []
        const aTitle = typeof titles[0] === 'string' ? titles[0] : ''
        const bTitle = typeof titles[1] === 'string' ? titles[1] : aTitle
        setBusy(key)
        setError('')
        setNote('')
        try {
          const result = await request(`${API}/conflict-resolve${buildParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action,
              aTitle,
              bTitle,
              aLine: item.aLine,
              bLine: item.bLine,
              replacement,
              expectedRevision: revision,
            }),
          })
          if (result !== null && typeof result === 'object' && result.ok === false) {
            throw new Error(result.message || t('error.network'))
          }
          setNote(t('conflict.done'))
          setEditing('')
          setDraft('')
          onResolved()
        } catch (failure) {
          setError(failure?.message || t('error.network'))
        } finally {
          setBusy('')
        }
      }
      return h('div', { className: 'fm-conflicts' },
        h('div', { className: 'fm-conflicts-head' },
          h('div', { className: 'fm-conflicts-title' }, h(Icon, { name: 'alert', size: 13 }), t('conflict.title')),
          h('span', { className: 'fm-conflicts-count' }, t('conflict.count', { count: conflicts.length })),
        ),
        note !== ''
          ? h('div', { className: 'fm-note fm-conflict-note', role: 'status' }, h(Icon, { name: 'check', size: 13 }), note)
          : null,
        error !== ''
          ? h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error)
          : null,
        h('div', { className: 'fm-conflict-list' }, ...conflicts.map((item, index) => {
          const key = keyOf(item, index)
          const titles = Array.isArray(item.titles) ? item.titles : []
          const editing = editingKey === key
          const busy = busyKey === key
          return h('div', { className: 'fm-conflict-item', key },
            h('div', { className: 'fm-conflict-meta' },
              h('span', { className: 'fm-conflict-kind' }, t(item.sameEntry === true ? 'conflict.sameEntry' : 'conflict.crossEntry')),
              h('span', { className: 'fm-conflict-titles' }, titles.join(' ↔ ')),
            ),
            h('div', { className: 'fm-conflict-line' },
              h('span', { className: 'fm-conflict-badge' }, 'A'),
              h('code', null, item.aLine),
            ),
            h('div', { className: 'fm-conflict-line' },
              h('span', { className: 'fm-conflict-badge' }, 'B'),
              h('code', null, item.bLine),
            ),
            h('div', { className: 'fm-conflict-actions' },
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => resolve(item, index, 'keepA') }, t('conflict.keepA')),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, onClick: () => resolve(item, index, 'keepB') }, t('conflict.keepB')),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: busy,
                onClick: () => {
                  if (editing) { setEditing(''); setDraft('') }
                  else { setEditing(key); setDraft(`${item.aLine}\n${item.bLine}`) }
                },
              }, t(editing ? 'conflict.cancel' : 'conflict.edit')),
            ),
            editing
              ? h('div', { className: 'fm-conflict-edit' },
                h('textarea', {
                  className: 'fm-conflict-textarea',
                  rows: 3,
                  value: draft,
                  'aria-label': t('conflict.edit'),
                  onChange: (event) => setDraft(event?.target?.value ?? ''),
                }),
                h('div', { className: 'fm-conflict-hint' }, t('conflict.keepBothHint')),
                h('div', { className: 'fm-conflict-actions' },
                  h('button', {
                    type: 'button',
                    className: 'fm-btn primary',
                    disabled: busy || draft.trim() === '',
                    onClick: () => resolve(item, index, 'replace', draft),
                  }, busy ? t('conflict.busy') : t('conflict.save')),
                ),
              )
              : null,
          )
        })),
      )
    }

    function InjectionPreviewCard(props) {
      const t = props.t
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const [openState, setOpen] = useState(false)
      const [loadingState, setLoading] = useState(false)
      const [dataState, setData] = useState(null)
      const [errorState, setError] = useState('')
      const [copiedState, setCopied] = useState(false)
      const open = openState === true
      const loading = loadingState === true
      const data = dataState !== null && typeof dataState === 'object' ? dataState : null
      const error = typeof errorState === 'string' ? errorState : ''
      const copied = copiedState === true
      const seq = useRef(0)
      const copyTimer = useRef(null)
      const toggleRef = useRef(null)
      useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])
      const previewText = data !== null && typeof data.text === 'string' ? data.text : ''
      const load = useCallback(async () => {
        const mine = ++seq.current
        setLoading(true)
        setError('')
        try {
          const next = await request(`${API}/injection-preview${buildParams()}`)
          if (mine === seq.current) setData(next)
        } catch (failure) {
          if (mine === seq.current) setError(failure?.message || t('error.network'))
        } finally {
          if (mine === seq.current) setLoading(false)
        }
      }, [buildParams, t])
      const keepToggleVisible = useCallback(() => {
        // 展开/收起或异步内容撑高卡片后，宿主滚动容器可能改变视口位置；把按钮拉回视野，避免它看起来凭空消失。
        const node = toggleRef.current
        if (node && typeof node.scrollIntoView === 'function') {
          try { node.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* 忽略滚动失败 */ }
        }
      }, [])
      const scheduleKeepVisible = useCallback(() => {
        if (typeof requestAnimationFrame === 'function') {
          let second = 0
          const first = requestAnimationFrame(() => { second = requestAnimationFrame(keepToggleVisible) })
          return () => {
            cancelAnimationFrame(first)
            if (second !== 0) cancelAnimationFrame(second)
          }
        }
        const timer = setTimeout(keepToggleVisible, 0)
        return () => clearTimeout(timer)
      }, [keepToggleVisible])
      useEffect(() => {
        if (!open) return undefined
        return scheduleKeepVisible()
      }, [open, loading, data, error, scheduleKeepVisible])
      const toggle = () => {
        const next = !open
        setOpen(next)
        if (next) load()
        scheduleKeepVisible()
      }
      const copyPreview = async () => {
        if (previewText.trim() === '') return
        const ok = await copyText(previewText)
        if (!ok) return
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
        setCopied(true)
        copyTimer.current = setTimeout(() => {
          copyTimer.current = null
          setCopied(false)
        }, 1800)
      }
      let body = null
      if (open) {
        if (loading && data === null) {
          body = h('div', { className: 'fm-inject-empty', role: 'status' }, t('overview.injectLoading'))
        } else if (error !== '') {
          body = h('div', { className: 'fm-note fm-set-warn', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), error)
        } else if (data !== null) {
          const text = typeof data.text === 'string' ? data.text : ''
          const chars = Number.isFinite(data.chars) ? data.chars : text.length
          const budget = Number.isFinite(data.budget) ? data.budget : 0
          const entries = Number.isFinite(data.entries) ? data.entries : 0
          const percent = budget > 0 ? Math.min(100, Math.round((chars / budget) * 100)) : 0
          const meterWarn = data.truncated === true || (budget > 0 && chars >= budget)
          const parts = Array.isArray(data.parts)
            ? data.parts.filter((part) => part !== null && typeof part === 'object' && typeof part.id === 'string' && part.id !== 'spacer' && Number.isFinite(part.chars) && part.chars > 0)
            : []
          const cutParts = parts.filter((part) => part.truncated === true)
          const remaining = budget > 0 ? Math.max(0, budget - chars) : 0
          const warnings = []
          if (data.injectEnabled === false) warnings.push(t('overview.injectOffInject'))
          if (data.projectEnabled === false) warnings.push(t('overview.injectOffProject'))
          if (data.memoryExists === false) warnings.push(t('overview.injectNoMemory'))
          const maintenance = data.maintenance !== null && typeof data.maintenance === 'object' ? data.maintenance : null
          let maintenanceLine = ''
          let maintenanceWarn = false
          if (maintenance !== null && data.memoryExists !== false) {
            const mode = maintenance.mode === 'auto' || maintenance.mode === 'limit'
              ? maintenance.mode
              : (data.autoEvolve === true ? 'auto' : 'off')
            const score = Number.isFinite(maintenance.score) ? maintenance.score : 0
            const reasons = Array.isArray(maintenance.reasons)
              ? maintenance.reasons.filter((item) => typeof item === 'string' && item.trim() !== '')
              : []
            const writes = Number.isFinite(maintenance.dirtyWrites) ? maintenance.dirtyWrites : 0
            const chars = Number.isFinite(maintenance.dirtyChars) ? maintenance.dirtyChars : 0
            const writeTarget = Number.isFinite(maintenance.dirtyThresholdWrites) ? maintenance.dirtyThresholdWrites : 3
            const charTarget = Number.isFinite(maintenance.dirtyThresholdChars) ? maintenance.dirtyThresholdChars : 600
            const memoryChars = Number.isFinite(data.memoryChars) ? data.memoryChars : 0
            const limit = Number.isFinite(data.memoryLimitChars) ? data.memoryLimitChars : 0
            const hours = Math.max(1, Math.ceil((Number.isFinite(maintenance.cooldownRemainingMs) ? maintenance.cooldownRemainingMs : 0) / 3600000))
            if (maintenance.due === true) {
              maintenanceLine = t('overview.injectMaintenanceDue', { score, reasons: reasons.join(' / ') || '-' })
              maintenanceWarn = true
            } else if (mode === 'auto') {
              if (maintenance.cooldownActive === true) {
                maintenanceLine = t('overview.injectMaintenanceCooling', { hours, score })
              } else if (maintenance.debtEnough === true) {
                maintenanceLine = t('overview.injectMaintenanceWaiting', { score, writes, chars, writeTarget, charTarget })
              } else {
                maintenanceLine = t('overview.injectMaintenanceOk', { score })
              }
            } else if (mode === 'limit' && maintenance.overLimit !== true) {
              maintenanceLine = t('overview.injectMaintenanceLimitOnly', { memoryChars, limit })
            } else if (mode === 'limit' && maintenance.cooldownActive === true) {
              maintenanceLine = t('overview.injectMaintenanceCooling', { hours, score })
            }
          }
          body = h('div', null,
            h('div', { className: 'fm-inject-meta' },
              h('span', null, t('overview.injectChars', { chars, budget })),
              h('span', null, t('overview.injectPercent', { percent })),
              h('span', null, t('overview.injectEntries', { count: entries })),
              data.truncated === true ? h('span', { className: 'fm-inject-warn' }, t('overview.injectTruncated')) : null,
              maintenanceLine !== '' ? h('span', { className: maintenanceWarn ? 'fm-inject-warn' : '' }, maintenanceLine) : null,
            ),
            budget > 0
              ? h('div', {
                className: `fm-inject-meter${meterWarn ? ' is-warn' : ''}`,
                role: 'progressbar',
                'aria-label': t('overview.injectBudget'),
                'aria-valuemin': 0,
                'aria-valuemax': budget,
                'aria-valuenow': Math.min(chars, budget),
                title: t('overview.injectPercent', { percent }),
              }, h('span', { className: 'fm-inject-meter-fill', style: { width: `${percent}%` } }))
              : null,
            parts.length > 0
              ? h('div', { className: 'fm-inject-breakdown' },
                h('div', { className: 'fm-inject-breakdown-head' },
                  h('span', null, t('overview.injectBreakdown')),
                  budget > 0 ? h('span', { className: 'fm-inject-remaining' }, t('overview.injectRemaining', { chars: remaining })) : null,
                ),
                h('div', { className: 'fm-inject-part-list' }, ...parts.map((part) => {
                  const label = t(`overview.injectPart.${part.id}`)
                  const visibleChars = Number.isFinite(part.visibleChars) ? part.visibleChars : part.chars
                  const cut = Math.max(0, part.chars - visibleChars)
                  return h('span', {
                    key: part.id,
                    className: `fm-inject-part${part.truncated === true ? ' is-cut' : ''}`,
                    title: part.truncated === true ? t('overview.injectPart.truncated', { chars: cut }) : label,
                  },
                  h('span', { className: 'fm-inject-part-name' }, label),
                  h('span', { className: 'fm-inject-part-num' }, `${visibleChars}/${part.chars}`),
                  )
                })),
                cutParts.length > 0
                  ? h('div', { className: 'fm-inject-cut-note' }, t('overview.injectDropped', {
                    parts: cutParts.map((part) => t(`overview.injectPart.${part.id}`)).join('、'),
                  }))
                  : null,
              )
              : null,
            ...warnings.map((textLine, index) => h('div', { className: 'fm-note fm-inject-warn', key: index }, h(Icon, { name: 'alert', size: 13 }), textLine)),
            text.trim() !== ''
              ? h('pre', { className: 'fm-inject-pre' }, text)
              : h('div', { className: 'fm-inject-empty' }, t('overview.injectEmpty')),
          )
        }
      }
      return h('div', { className: 'fm-card fm-anim fm-inject-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'send', size: 14 }), t('overview.injectPreview')),
            h('p', { className: 'fm-card-sub' }, t('overview.injectPreviewHint')),
          ),
          h('div', { className: 'fm-inject-actions' },
            open
              ? h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-inject-refresh',
                disabled: loading,
                title: t('overview.injectRefresh'),
                'aria-label': t('overview.injectRefresh'),
                onClick: load,
              }, h('span', { className: `fm-icon-btn${loading ? ' fm-spinning' : ''}` }, h(Icon, { name: 'refresh', size: 12 })))
              : null,
            open && previewText.trim() !== ''
              ? h('button', {
                type: 'button',
                className: `fm-btn ghost fm-inject-copy${copied ? ' done' : ''}`,
                title: t('overview.injectCopy'),
                'aria-label': t('overview.injectCopy'),
                onClick: copyPreview,
              }, h(Icon, { name: copied ? 'check' : 'copy', size: 12 }), h('span', { className: 'fm-btn-label' }, copied ? t('action.copied') : t('detail.copy')))
              : null,
            h('button', {
              type: 'button',
              ref: toggleRef,
              className: 'fm-btn ghost fm-inject-toggle',
              'aria-expanded': open ? 'true' : 'false',
              onClick: toggle,
            }, h(Icon, { name: open ? 'down' : 'chevron', size: 12 }), t(open ? 'overview.injectHide' : 'overview.injectToggle')),
          ),
        ),
        body,
      )
    }

    /** 神经流：只读展示项目 → 分类泳道，点击即可跳转项目概览或对应目录分类。 */
    function NeuralFlowView(props) {
      const t = props.t
      const projects = Array.isArray(props.projects) ? props.projects : []
      const loading = props.loading === true
      const animated = props.animated !== false
      const onOpenProject = typeof props.onOpenProject === 'function' ? props.onOpenProject : () => {}
      const onOpenCategory = typeof props.onOpenCategory === 'function' ? props.onOpenCategory : () => {}
      if (loading) {
        return h('div', { className: 'fm-main fm-anim' },
          h('div', { className: 'fm-card fm-anim' },
            h('div', { className: 'fm-skeleton block' }),
            h('div', { className: 'fm-skel-lines' },
              h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
              h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
            ),
          ),
        )
      }
      if (projects.length === 0) {
        return h('div', { className: 'fm-main fm-anim' },
          h('div', { className: 'fm-card' }, h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'flow', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('hub.empty')),
            h('div', { className: 'fm-empty-hint' }, t('hub.emptyHint')),
          )),
        )
      }
      const lanes = projects.map((project) => {
        const sections = Array.isArray(project.sections) ? project.sections : []
        return { project, groups: groupedSections(sections) }
      })
      const totalGroups = lanes.reduce((sum, lane) => sum + lane.groups.length, 0)
      const totalEntries = projects.reduce((sum, project) => sum + (Number.isFinite(project.entries) ? project.entries : 0), 0)
      return h('div', { className: 'fm-main fm-anim' },
        h('div', { className: 'fm-card fm-anim fm-neural-board' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('hub.neuralTitle')),
              h('p', { className: 'fm-card-sub' }, t('hub.neuralHint')),
            ),
            h('span', { className: 'fm-badge' }, t('hub.projectCount', { count: projects.length })),
          ),
          h('div', { className: 'fm-neural-summary' },
            h('span', null, h('strong', null, projects.length), ` ${t('hub.projects')}`),
            h('span', null, h('strong', null, totalGroups), ` ${t('overview.categories')}`),
            h('span', null, h('strong', null, totalEntries), ` ${t('status.entries')}`),
          ),
          ...lanes.map(({ project, groups }) => {
            const path = project.workspace ?? ''
            const name = projectName(path) || path
            const exists = project.exists === true
            return h('div', { className: 'fm-neural-lane', key: path },
              h('button', {
                type: 'button',
                className: 'fm-neural-src',
                title: `${t('hub.neuralOpenProject')} · ${path}`,
                onClick: () => onOpenProject(path),
              },
              h('span', { className: 'fm-neural-src-top' },
                h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-neural-src-name' }, name),
                h('span', { className: 'fm-badge' }, t('hub.projectEntries', { count: project.entries ?? 0 })),
              ),
              h('span', { className: 'fm-neural-src-meta' }, exists ? path : `${path} · ${t('hub.filterMissing')}`),
              ),
              h('div', { className: 'fm-neural-track' },
                groups.length > 0
                  ? h('div', { className: 'fm-cat-flow fm-neural-flow', 'data-animated': animated ? 'true' : 'false' },
                    h('div', { className: 'fm-neural-nodes' },
                      ...groups.map((group) => h('button', {
                        key: group.id,
                        type: 'button',
                        className: 'fm-neural-node',
                        onClick: () => onOpenCategory(path, group.id),
                      },
                      h(Icon, { name: group.icon, size: 12 }),
                      h('span', null, t(group.key)),
                      h('span', { className: 'fm-neural-node-count' }, group.sections.length),
                      )),
                    ),
                  )
                  : h('div', { className: 'fm-neural-empty' },
                    h(Icon, { name: 'inbox', size: 13 }),
                    h('span', null, t('hub.neuralNoSections')),
                  ),
              ),
            )
          }),
        ),
      )
    }

    /** 概览「内容分类」卡片：分类节点与流线同层融合；监听本地 SSE 写入事件触发一次脉冲。 */
    function OverviewCategories(props) {
      const t = props.t
      const groups = Array.isArray(props.groups) ? props.groups : []
      const animated = props.animated !== false
      const onOpenCategory = typeof props.onOpenCategory === 'function' ? props.onOpenCategory : () => {}
      const buildParams = typeof props.buildParams === 'function' ? props.buildParams : () => ''
      const workspace = typeof props.workspace === 'string' ? props.workspace : ''
      const onWrite = typeof props.onWrite === 'function' ? props.onWrite : null
      const [pulseState, setPulse] = useState(0)
      const pulse = Number.isFinite(pulseState) ? pulseState : 0
      const timerRef = useRef(null)
      useEffect(() => () => {
        if (timerRef.current !== null) clearTimeout(timerRef.current)
      }, [])
      useEffect(() => {
        if (typeof EventSource === 'undefined') return undefined
        let source = null
        try {
          source = new EventSource(`${API}/events${buildParams()}`)
        } catch { return undefined }
        source.onmessage = (event) => {
          let payload = null
          try { payload = JSON.parse(String(event?.data ?? '')) } catch { return }
          if (payload === null || typeof payload !== 'object' || payload.type !== 'write-end' || payload.ok !== true) return
          if (workspace !== '' && payload.workspace && normalizedWorkspacePath(String(payload.workspace)) !== normalizedWorkspacePath(workspace)) return
          setPulse((value) => (Number.isFinite(value) ? value : 0) + 1)
          if (timerRef.current !== null) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => {
            timerRef.current = null
            setPulse(0)
          }, 1250)
          if (onWrite) onWrite()
        }
        source.onerror = () => {
          try { source?.close?.() } catch { /* 忽略 */ }
        }
        return () => {
          if (timerRef.current !== null) clearTimeout(timerRef.current)
          try { source?.close?.() } catch { /* 忽略 */ }
        }
      }, [buildParams, workspace, onWrite])
      return h('div', { className: 'fm-card fm-anim fm-flow-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('overview.categories')),
            h('p', { className: 'fm-card-sub' }, t('overview.categoriesHint')),
          ),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: () => onOpenCategory('all'),
          }, t('overview.viewAll'), h(Icon, { name: 'chevron', size: 12 })),
        ),
        h('div', {
          className: `fm-cat-flow${pulse > 0 ? ' is-pulsing' : ''}`,
          'data-animated': animated ? 'true' : 'false',
          'data-pulse': pulse > 0 ? 'true' : 'false',
        },
        h('div', { className: 'fm-cat-rail', role: 'list' },
          ...groups.map((group) => h('button', {
            key: group.id,
            type: 'button',
            role: 'listitem',
            className: 'fm-cat fm-cat-node',
            onClick: () => onOpenCategory(group.id),
          },
          h('span', { className: 'fm-cat-icon' }, h(Icon, { name: group.icon, size: 15 })),
          h('span', { className: 'fm-cat-body' },
            h('span', { className: 'fm-cat-top' },
              h('span', { className: 'fm-cat-name' }, t(group.key)),
              h('span', { className: 'fm-cat-count' }, t('dir.groupCount', { count: group.sections.length })),
            ),
            h('span', { className: 'fm-cat-titles' }, group.sections.slice(0, 3).map((section) => section.title).join(' · ')),
          ),
          )),
        ),
        ),
      )
    }

    /** 项目设置危险区：删除项目记忆的二次确认行。 */
    function DeleteMemoryRow(props) {
      const t = props.t
      const onDelete = typeof props.onDelete === 'function' ? props.onDelete : () => false
      const [confirmState, setConfirm] = useState(false)
      const [busyState, setBusy] = useState(false)
      const confirm = confirmState === true
      const busy = busyState === true
      const busyRef = useRef(false)
      busyRef.current = busy
      const runDelete = async () => {
        if (busyRef.current) return
        setBusy(true)
        try {
          const ok = await onDelete()
          if (ok !== false) setConfirm(false)
        } finally {
          setBusy(false)
        }
      }
      return h('div', { className: 'fm-set-row fm-set-row-col', key: 'deleteMemory' },
        h('div', { className: 'fm-set-info' },
          h('div', { className: 'fm-set-label' }, t('settings.deleteMemory')),
          h('div', { className: 'fm-set-hint' }, t('settings.deleteMemoryHint')),
          confirm
            ? h('div', { className: 'fm-set-hint fm-set-warn', role: 'alert' }, t('settings.deleteMemoryWarning'))
            : null,
        ),
        h('div', { className: 'fm-delete-actions' },
          confirm
            ? [
              h('button', {
                key: 'cancel-delete',
                type: 'button',
                className: 'fm-btn ghost fm-rule-btn',
                disabled: busy,
                onClick: () => setConfirm(false),
              }, t('action.cancel')),
              h('button', {
                key: 'confirm-delete',
                type: 'button',
                className: 'fm-btn danger fm-rule-btn',
                disabled: busy,
                onClick: runDelete,
              }, t('settings.deleteMemoryConfirm')),
            ]
            : h('button', {
              type: 'button',
              className: 'fm-btn danger',
              disabled: busy,
              onClick: () => setConfirm(true),
            }, h(Icon, { name: 'close', size: 12 }), t('settings.deleteMemory')),
        ),
      )
    }

    function Panel(props) {
      const sessionId = props?.sessionId
      const useSessionsHook = typeof props?.useSessions === 'function' ? props.useSessions : noSessions
      const sessionCwd = useSessionsHook((state) => {
        const row = state?.byId?.[sessionId]
        const value = row?.cwd ?? row?.projectionValues?.workingDirectory ?? row?.header?.cwd
        return typeof value === 'string' ? value : ''
      }) || ''
      const workspaceFromProps = typeof props?.workspace === 'string' ? props.workspace : ''
      const workspace = workspaceFromProps !== '' ? workspaceFromProps : sessionCwd
      const canUseSessionCache = workspaceFromProps === '' && typeof sessionId === 'string' && sessionId !== ''
      const onBack = typeof props?.onBack === 'function' ? props.onBack : null
      const [t, uiLocale] = usePluginT(props?.t)

      const [tab, setTab] = useState(() => TAB_IDS.includes(props?.initialTab) ? props.initialTab : readPrefs(workspace).defaultTab)
      const tabTouchedRef = useRef(false)
      const sessionCachedOverview = canUseSessionCache ? peekSessionOverview(sessionId) : null
      const workspaceCachedOverview = workspace !== '' ? peekWorkspaceOverview(workspace) : null
      const cachedOverview = sessionCachedOverview ?? workspaceCachedOverview
      const [overview, setOverview] = useState(cachedOverview)
      const overviewRef = useRef(null)
      overviewRef.current = overview
      const [loading, setLoading] = useState(cachedOverview === null)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [detail, setDetail] = useState(null)
      const detailRef = useRef(null)
      detailRef.current = detail
      const [detailLoading, setDetailLoading] = useState(null)
      const [toast, setToast] = useState(null)
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const resolvedWorkspace = workspace || (typeof overview?.workspace === 'string' ? overview.workspace : '')
      const resolvedWorkspaceRef = useRef('')
      resolvedWorkspaceRef.current = resolvedWorkspace
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(resolvedWorkspace)
      const [catFilter, setCatFilter] = useState('all')
      const [dirQuery, setDirQuery] = useState('')
      const [collapsed, setCollapsed] = useState({})
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [projectSettingsBusy, setProjectSettingsBusy] = useState(false)
      const [initializeBusy, setInitializeBusy] = useState(false)
      const lastTabRef = useRef(readPrefs(workspace).defaultTab)
      useEffect(() => {
        const nonce = props?.navigationNonce
        if (nonce === undefined || nonce === null || nonce === 0) return
        if (TAB_IDS.includes(props?.initialTab)) {
          tabTouchedRef.current = true
          setTab(props.initialTab)
        }
        if (typeof props?.initialCategory === 'string' && props.initialCategory !== '') {
          setCatFilter(props.initialCategory === 'all' ? 'all' : props.initialCategory)
          setDirQuery('')
        }
      }, [props?.navigationNonce])
      const seq = useRef(0)
      const detailSeq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)
      const deleteBusyRef = useRef(false)
      const rootRef = useRef(null)
      const tabsRef = useRef(null)
      const tabsAnchorRef = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])

      const withParams = useCallback((extra = {}) => {
        const params = new URLSearchParams()
        if (typeof sessionId === 'string' && sessionId !== '') params.set('session', sessionId)
        else if (workspace !== '') params.set('workspace', workspace)
        for (const [key, value] of Object.entries(extra)) {
          if (value !== undefined && value !== null && value !== '') params.set(key, value)
        }
        const text = params.toString()
        return text === '' ? '' : `?${text}`
      }, [sessionId, workspace])

      const showToast = useCallback((text, bad = false) => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        setToast({ text, bad, id: Date.now() })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 2200)
      }, [])

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const saveSettings = useCallback(async (patch) => {
        if (settingsBusy) return false
        const before = overviewRef.current?.status
        setSettingsBusy(true)
        setOverview((prev) => prev === null ? prev : { ...prev, status: { ...(prev.status ?? {}), ...patch } })
        try {
          const data = await request(`${API}/settings`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setOverview((prev) => prev === null
            ? prev
            : { ...prev, status: { ...(prev.status ?? {}), ...(data.status ?? patch) }, habits: data.habits ?? prev.habits })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          setOverview((prev) => prev === null ? prev : { ...prev, status: before ?? prev.status })
          const message = failure?.code === 'SETTINGS_UNAVAILABLE'
            ? t('error.settingsUnavailable')
            : (failure?.message || t('error.network'))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const saveProjectSettings = useCallback(async (patch) => {
        if (projectSettingsBusy) return false
        const before = overviewRef.current?.projectSettings
        setProjectSettingsBusy(true)
        setOverview((prev) => prev === null
          ? prev
          : { ...prev, projectSettings: { ...(prev.projectSettings ?? {}), ...patch, exists: true } })
        try {
          const data = await request(`${API}/project-settings${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setOverview((prev) => prev === null
            ? prev
            : { ...prev, projectSettings: data.projectSettings ?? { ...(prev.projectSettings ?? {}), ...patch, exists: true } })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          setOverview((prev) => prev === null ? prev : { ...prev, projectSettings: before ?? prev.projectSettings })
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          setProjectSettingsBusy(false)
        }
      }, [projectSettingsBusy, showToast, t, withParams])

      const load = useCallback(async (silent = false, announce = false, quiet = false) => {
        const mine = ++seq.current
        const hasData = overviewRef.current !== null
        const startedAt = Date.now()
        if (silent && hasData) {
          if (!quiet) setRefreshing(true)
        } else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview${withParams()}`)
          if (mine !== seq.current) return
          const prev = overviewRef.current
          const changed = prev !== null && JSON.stringify(prev) !== JSON.stringify(data)
          setOverview(data)
          if (typeof data?.workspace === 'string' && data.workspace !== '') rememberWorkspaceOverview(data.workspace, data)
          if (silent && prev !== null) {
            setRefreshNote({ at: Date.now(), changed })
            if (announce) showToast(changed ? t('toast.refreshedChanged') : t('toast.refreshedSame'))
          }
          const openDetail = detailRef.current
          if (openDetail !== null) {
            try {
              const fresh = await request(`${API}/section${withParams({ title: openDetail.title })}`)
              if (mine === seq.current) setDetail({
                title: fresh.title ?? openDetail.title,
                file: fresh.file ?? '',
                content: fresh.content ?? '',
                lines: fresh.lines ?? 0,
                chars: fresh.chars ?? (fresh.content ?? '').length,
                revision: fresh.revision ?? '',
                updatedAt: fresh.updatedAt ?? 0,
              })
            } catch { /* 条目可能已被整理删除，保留旧内容直到用户返回目录 */ }
          }
        } catch (failure) {
          if (mine === seq.current) {
            if (hasData && silent && !announce) {
              // 已有缓存内容时静默刷新失败不打断阅读，保留旧数据
            } else {
              setError(errorText(failure))
              if (announce) showToast(errorText(failure), true)
            }
          }
        } finally {
          if (announce) {
            const remain = MIN_REFRESH_FEEDBACK_MS - (Date.now() - startedAt)
            if (remain > 0) await new Promise((resolve) => setTimeout(resolve, remain))
          }
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [withParams, errorText, showToast, t])

      const initializeMemory = useCallback(async () => {
        if (initializeBusy) return false
        setInitializeBusy(true)
        try {
          await request(`${API}/initialize${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          showToast(t('toast.memoryInitialized'))
          await load(true, false)
          return true
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          setInitializeBusy(false)
        }
      }, [initializeBusy, load, showToast, t, withParams])

      const deleteProjectMemory = useCallback(async () => {
        if (deleteBusyRef.current) return false
        deleteBusyRef.current = true
        try {
          await request(`${API}/memory-delete${withParams()}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          showToast(t('settings.deleteMemoryDone'))
          setDetail(null)
          setDetailLoading(null)
          await load(true, false)
          return true
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
          return false
        } finally {
          deleteBusyRef.current = false
        }
      }, [load, showToast, t, withParams])

      useEffect(() => {
        if (tabTouchedRef.current) return
        const preferred = readPrefs(resolvedWorkspace).defaultTab
        lastTabRef.current = preferred
        setTab(preferred)
      }, [resolvedWorkspace])

      useEffect(() => {
        setDetail(null)
        setDetailLoading(null)
        const hasCached = overviewRef.current !== null
        load(hasCached, false, hasCached)
      }, [load])

      useEffect(() => {
        if (canUseSessionCache && overview !== null) {
          rememberSessionOverview(sessionId, overview)
        }
        if (overview !== null) {
          const cacheWorkspace = typeof overview.workspace === 'string' && overview.workspace !== ''
            ? overview.workspace
            : (typeof workspace === 'string' ? workspace : '')
          if (cacheWorkspace !== '') rememberWorkspaceOverview(cacheWorkspace, overview)
        }
      }, [overview, sessionId, canUseSessionCache, workspace])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && overviewRef.current !== null) load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, prefs.autoRefresh])

      const refreshQuiet = useCallback(() => { load(true, false) }, [load])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied', toComposer = false) => {
        const mode = toComposer ? await deliverPrompt(text) : ((await copyText(text)) ? 'copied' : 'failed')
        const ok = mode !== 'failed'
        showToast(ok ? promptResultKey(t, mode, messageKey) : t('toast.copyFailed'), !ok)
        if (ok && key !== '') {
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          setCopiedKey(key)
          copyTimer.current = setTimeout(() => {
            copyTimer.current = null
            setCopiedKey('')
          }, 1800)
        }
      }, [showToast, t])

      const selectTab = useCallback((id, focus = false) => {
        tabTouchedRef.current = true
        if (id !== 'settings') lastTabRef.current = id
        const root = rootRef.current
        const anchor = tabsAnchorRef.current
        const scroller = findScrollContainer(root)
        if (root && anchor && scroller) {
          const scrollerRect = scroller.getBoundingClientRect()
          const anchorRect = anchor.getBoundingClientRect()
          const tabsStart = anchorRect.top - scrollerRect.top + scroller.scrollTop
          if (scroller.scrollTop > tabsStart + 2) {
            const behavior = prefs?.motion === 'reduced' || prefersReducedMotion() ? 'auto' : 'smooth'
            if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: tabsStart, behavior })
            else scroller.scrollTop = tabsStart
          }
        }
        setTab(id)
        if (focus && typeof document !== 'undefined') {
          setTimeout(() => {
            const node = document.getElementById(`fm-tab-${id}`)
            if (node && typeof node.focus === 'function') node.focus()
          }, 0)
        }
      }, [prefs?.motion])

      useEffect(() => {
        if (tab !== 'tree' || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey) return
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-dir-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [tab])

      const onTabKeyDown = useCallback((event) => {
        const current = TAB_IDS.indexOf(tab)
        let next = -1
        if (event.key === 'ArrowRight') next = (current + 1) % TAB_IDS.length
        else if (event.key === 'ArrowLeft') next = (current + TAB_IDS.length - 1) % TAB_IDS.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = TAB_IDS.length - 1
        if (next < 0) return
        event.preventDefault()
        selectTab(TAB_IDS[next], true)
      }, [tab, selectTab])

      const openSection = useCallback(async (title) => {
        const mine = ++detailSeq.current
        setDetailLoading(title)
        setError('')
        try {
          const data = await request(`${API}/section${withParams({ title })}`)
          if (mine !== detailSeq.current) return
          setDetail({
            title: data.title ?? title,
            file: data.file ?? '',
            content: data.content ?? '',
            lines: data.lines ?? 0,
            chars: data.chars ?? (data.content ?? '').length,
            revision: data.revision ?? '',
            updatedAt: data.updatedAt ?? 0,
          })
        } catch (failure) {
          if (mine === detailSeq.current) setError(errorText(failure))
        } finally {
          if (mine === detailSeq.current) setDetailLoading(null)
        }
      }, [withParams, errorText])

      const closeDetail = useCallback(() => {
        detailSeq.current += 1
        setDetail(null)
        setDetailLoading(null)
      }, [])

      const tree = overview?.tree ?? { exists: false, unreadable: false, entries: 0, chars: 0, totalLines: 0, updatedAt: 0, sections: [] }
      const status = overview?.status ?? {}
      const hasSections = Number.isFinite(tree.entries) ? tree.entries > 0 : (Array.isArray(tree.sections) && tree.sections.length > 0)
      const state = overview === null
        ? 'missing'
        : (overview.projectSettings?.enabled === false
          ? 'disabled'
          : (tree.unreadable ? 'error' : (!tree.exists ? 'missing' : (hasSections ? 'ready' : 'empty'))))
      const review = overview?.review && typeof overview.review === 'object' ? overview.review : { issues: [] }
      const reviewIssues = Array.isArray(review.issues) ? review.issues : []
      const healthCodes = reviewIssues.length > 0
        ? reviewIssues.map((issue) => issue?.code).filter(Boolean)
        : (Array.isArray(overview?.issues) ? overview.issues : [])
      const busy = loading || refreshing
      const firstLoad = loading && overview === null
      const sections = Array.isArray(tree.sections) ? tree.sections : []
      const groups = groupedSections(sections)
      const activeCat = CATEGORIES.some((category) => category.id === catFilter) ? catFilter : 'all'
      const query = String(dirQuery ?? '').trim().toLowerCase()
      const filteredGroups = groups
        .filter((group) => activeCat === 'all' || group.id === activeCat)
        .map((group) => ({
          ...group,
          sections: group.sections.filter((section) => {
            if (query === '') return true
            const haystack = `${section.title ?? ''} ${section.preview ?? ''}`.toLowerCase()
            return haystack.includes(query)
          }),
        }))
        .filter((group) => group.sections.length > 0)
      const hasDirFilter = query !== '' || activeCat !== 'all'
      const matchedCount = filteredGroups.reduce((total, group) => total + group.sections.length, 0)
      const collapsedMap = collapsed !== null && typeof collapsed === 'object' ? collapsed : {}
      const panelContext = {
        overview, t, tree, status, prefs, copiedKey, workspace, resolvedWorkspaceRef, withParams,
        handleCopy, load, refreshQuiet, selectTab, openSection, setCatFilter, setDirQuery,
        initializeBusy, initializeMemory, closeDetail,
        firstLoad, groups, sections, healthCodes, reviewIssues,
        activeCat, dirQuery, filteredGroups, detail, collapsedMap, setCollapsed, hasDirFilter, matchedCount,
      }
      const split = tab === 'tree'
      const tabIndex = Math.max(0, TAB_IDS.indexOf(tab))
      const stateLabel = healthCodes.length > 0 && state === 'ready'
        ? t('state.attentionCount', { count: healthCodes.length })
        : t(STATES[state] ?? 'state.missing')
      const fileState = overview === null ? 'missing' : state
      const noteText = refreshMeta(t, refreshNote)
      const title = projectName(workspace || overview?.workspace || '') || t('panel.title')
      const displayPath = resolvedWorkspace || workspace || overview?.workspace || ''

      let content
      if (firstLoad) {
        content = h('div', null,
          h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
            h('span', { className: 'fm-skeleton', style: { width: '84%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '66%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '74%' } }),
          )),
          h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skel-lines' },
            h('span', { className: 'fm-skeleton', style: { width: '52%' } }),
            h('span', { className: 'fm-skeleton', style: { width: '88%' } }),
          )),
        )
      } else if (tab === 'settings') {
        content = h('div', { className: 'fm-main fm-anim' },
          h(SettingsView, {
            t,
            uiLocale,
            onChangeUiLocale: writeUiLocalePref,
            prefs,
            updatePrefs,
            status: overview?.status ?? {},
            habits: overview?.projectHabits ?? {},
            projectSettings: overview?.projectSettings ?? null,
            hasMemory: overview === null ? true : overview.tree?.exists === true,
            settingsBusy,
            projectSettingsBusy,
            initializeBusy,
            buildParams: withParams,
            onHabitsChanged: () => { load(true, false) },
            onSaveSettings: saveSettings,
            onSaveProjectSettings: saveProjectSettings,
            onInitialize: initializeMemory,
            onDeleteMemory: deleteProjectMemory,
            onBack: () => selectTab(lastTabRef.current === 'settings' ? 'overview' : lastTabRef.current),
            backLabel: t('settings.backToMemory'),
            workspace: workspace || overview?.workspace || '',
            file: overview?.file ?? 'PROJECT_MEMORY.md',
            rules: overview?.rules ?? null,
            copiedKey,
            onCopyPath: () => handleCopy(workspace || overview?.workspace || '', 'path', 'toast.pathCopied', false),
            onReset: () => {
              resetPrefs()
              showToast(t('toast.preferencesReset'))
            },
          }),
        )
      } else if (tab === 'history') {
        content = h(HistoryPanel, {
          t,
          uiLocale,
          buildParams: withParams,
          revision: overview?.revision ?? '',
          retentionDays: overview?.projectSettings?.historyRetentionDays ?? 0,
          onRetentionChange: (days) => saveProjectSettings({ historyRetentionDays: days }),
          onRestored: () => { load(true, false) },
        })
      } else if (split) {
        content = h('div', { className: `fm-layout split${detail !== null || detailLoading !== null ? ' has-detail' : ''}` },
          h('div', {
            key: tab,
            className: 'fm-main fm-anim',
            id: `fm-panel-${tab}`,
            role: 'tabpanel',
            'aria-labelledby': `fm-tab-${tab}`,
          }, panelOutlineTab(panelContext)),
          h('div', { className: 'fm-side' },
            detailLoading !== null ? panelSkeletonCard(6) : panelDetailCard(panelContext),
          ),
        )
      } else {
        content = h('div', {
          key: tab,
          className: 'fm-main fm-anim',
          id: `fm-panel-${tab}`,
          role: 'tabpanel',
          'aria-labelledby': `fm-tab-${tab}`,
        }, tab === 'overview' ? panelOverviewTab(panelContext) : panelHandoffTab(panelContext))
      }

      return h('div', {
        ref: rootRef,
        className: 'fm-root',
        'data-dsh-meta-memory': '1',
        'data-fm-scroll': 'host',
        'data-fm-tab': tab,
        'data-state': fileState,
        'data-density': prefs.density,
        'data-motion': prefs.motion,
        'data-motion-cards': prefs.motionCards ? 'on' : 'off',
        'data-motion-tabs': prefs.motionTabs ? 'on' : 'off',
        'data-motion-buttons': prefs.motionButtons ? 'on' : 'off',
        'data-motion-loading': prefs.motionLoading ? 'on' : 'off',
        'data-motion-toast': prefs.motionToast ? 'on' : 'off',
        'data-accent': prefs.accent,
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, title),
            h('p', { className: 'fm-sub' }, t('panel.subtitle')),
            overview !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' }, h('span', { className: 'fm-orb', 'aria-hidden': 'true' }), stateLabel),
                displayPath !== ''
                  ? h('button', {
                    type: 'button',
                    className: 'fm-path-chip',
                    'data-copied': copiedKey === 'path' ? 'true' : 'false',
                    title: copiedKey === 'path' ? t('toast.pathCopied') : `${t('panel.copyPath')} · ${displayPath}`,
                    'aria-label': copiedKey === 'path' ? t('toast.pathCopied') : `${t('panel.copyPath')} ${displayPath}`,
                    onClick: () => handleCopy(displayPath, 'path', 'toast.pathCopied'),
                  },
                    h(Icon, { name: copiedKey === 'path' ? 'check' : 'file', size: 11 }),
                    h('span', { className: 'fm-path-chip-text' }, displayPath),
                  )
                  : null,
                noteText !== '' ? h('span', { className: 'fm-refresh-note' }, h(Icon, { name: 'check', size: 12 }), h('span', { className: 'fm-refresh-text' }, noteText)) : null,
              )
              : null,
          ),
          h('div', { className: 'fm-hero-actions' },
            onBack !== null
              ? h('button', {
                type: 'button',
                className: 'fm-btn',
                title: t('hub.back'),
                'aria-label': t('hub.back'),
                onClick: onBack,
              }, h(Icon, { name: 'back', size: 14 }), h('span', { className: 'fm-btn-label' }, t('hub.back')))
              : null,
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh${busy ? ' fm-spinning' : ''}`,
              disabled: busy,
              'aria-busy': busy ? 'true' : 'false',
              'aria-label': t('action.refresh'),
              title: t('action.refresh'),
              onClick: () => load(true, true),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })),
            h('span', { className: 'fm-btn-label fm-btn-stack' },
              h('span', { className: busy && refreshing ? 'on' : 'off' }, t('refresh.refreshing')),
              h('span', { className: busy && refreshing ? 'off' : 'on' }, t('action.refresh')),
            )),
          ),
        ),

        error !== ''
          ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
            h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(overviewRef.current !== null, false) }, t('action.retry')),
          )
          : null,

        h('span', { ref: tabsAnchorRef, className: 'fm-tabs-anchor', 'aria-hidden': 'true' }),

        h('div', {
          ref: tabsRef,
          className: 'fm-tabs',
          role: 'tablist',
          'aria-label': t('tab.listLabel'),
          style: {
          '--fm-tab': tabIndex,
          '--fm-tab-width': `calc((100% - ${8 + (TAB_IDS.length - 1) * 3}px) / ${TAB_IDS.length})`,
        },
          onKeyDown: onTabKeyDown,
        },
        h('span', { className: 'fm-tab-ind', 'aria-hidden': 'true' }),
        h(ScrollProgressLine, { rootRef, anchorRef: tabsRef, sticky: tab !== 'settings' }),
        ...TAB_IDS.map((id) => h('button', {
          key: id,
          id: `fm-tab-${id}`,
          type: 'button',
          role: 'tab',
          className: `fm-tab${tab === id ? ' on' : ''}`,
          'aria-selected': tab === id ? 'true' : 'false',
          'aria-controls': `fm-panel-${id}`,
          tabIndex: tab === id ? 0 : -1,
          onClick: () => selectTab(id),
        },
        h(Icon, {
          name: id === 'overview' ? 'home' : id === 'handoff' ? 'book' : id === 'tree' ? 'layers' : id === 'history' ? 'clock' : 'settings',
          size: 13,
        }),
        h('span', null, t(`tab.${id}`)))),
        ),

        content,

        h(PluginFoot, { rootRef, motion: prefs.motion, t }),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      h(AnnouncementPopup, { t }),
      )
    }

    // 单项目面板的纯展示辅助函数：不持有状态，由 Panel 传入当前渲染数据。

    function panelStatCard(opts, firstLoad) {
      const value = firstLoad ? null : opts.value
      const interactive = !firstLoad && typeof opts.onClick === 'function'
      const tag = interactive ? 'button' : 'div'
      const attrs = {
        className: 'fm-stat',
        'data-tone': opts.tone || 'accent',
        style: { '--fm-i': opts.index },
        title: opts.title,
      }
      if (interactive) {
        attrs.type = 'button'
        attrs.onClick = opts.onClick
        attrs['data-interactive'] = 'true'
        attrs['aria-pressed'] = opts.active === true ? 'true' : 'false'
      }
      if (interactive || opts.active === true) attrs['data-active'] = opts.active === true ? 'true' : 'false'
      return h(tag, attrs,
        h('span', { className: 'fm-stat-icon' }, h(Icon, { name: opts.icon, size: 15 })),
        h('span', { className: 'fm-stat-body' },
          h('span', { className: 'fm-stat-top' }, h('span', null, opts.label)),
          firstLoad
            ? h('span', { className: 'fm-skel-lines', style: { marginTop: '6px' } }, h('span', { className: 'fm-skeleton', style: { width: '58%' } }))
            : h('span', { className: `n${opts.small ? ' small' : ''}` }, value),
        ),
      )
    }

    function panelEmptyState(icon, title, hint) {
      return h('div', { className: 'fm-empty' },
        h('div', { className: 'fm-empty-icon' }, h(Icon, { name: icon, size: 18 })),
        h('div', { className: 'fm-empty-title' }, title),
        hint ? h('div', { className: 'fm-empty-hint' }, hint) : null,
      )
    }

    function panelCopyButton(c, key, label, onClick, extraClass = '') {
      const { copiedKey, t } = c
      const done = copiedKey === key
      return h('button', {
        type: 'button',
        key,
        className: `fm-btn${extraClass ? ` ${extraClass}` : ''}${done ? ' done' : ''}`,
        onClick,
      }, h(Icon, { name: done ? 'check' : 'copy', size: done ? 13 : 13 }), done ? t('action.copied') : label)
    }

    function panelEmptyPromptText(overview, t) {
      const ps = overview?.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
      const scene = ps.scene === 'dev' || ps.scene === 'chat' || ps.scene === 'design' || ps.scene === 'custom' ? ps.scene : 'standard'
      if (scene === 'custom') {
        const guidance = typeof ps.customGuidance === 'string' ? ps.customGuidance.trim() : ''
        return guidance !== '' ? t('empty.promptTextCustom', { guidance }) : t('empty.promptText')
      }
      if (scene === 'dev') return t('empty.promptTextDev')
      if (scene === 'chat') return t('empty.promptTextChat')
      if (scene === 'design') return t('empty.promptTextDesign')
      return t('empty.promptText')
    }

    function panelSkeletonCard(lines) {
      return h('div', { className: 'fm-card fm-anim' },
        h('div', { className: 'fm-skeleton', style: { width: '38%', marginBottom: '14px', height: '14px' } }),
        h('div', { className: 'fm-skel-lines' },
          Array.from({ length: lines }, (_, index) => h('span', {
            key: index,
            className: 'fm-skeleton',
            style: { width: `${92 - (index % 3) * 14}%` },
          })),
        ),
      )
    }
    // 单项目面板的标签页与详情渲染：通过 c 读取 Panel 当前状态与回调，避免嵌套大函数。

    function panelMissingGuide(c) {
      const { overview, t, initializeBusy, initializeMemory, copiedKey, handleCopy } = c
      const emptyState = panelEmptyState
      const emptyPromptText = () => panelEmptyPromptText(overview, t)
      const hasFiles = overview?.hasProjectFiles === true
      return h('div', { className: 'fm-card fm-anim' },
        emptyState('inbox', t('empty.noMemory'), t('empty.noMemoryHint')),
        h('div', { style: { display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap', paddingBottom: '6px' } },
          h('button', {
            type: 'button',
            className: 'fm-btn primary',
            disabled: initializeBusy,
            onClick: () => { if (!initializeBusy) initializeMemory() },
          }, h(Icon, { name: initializeBusy ? 'refresh' : 'book', size: 13 }),
          initializeBusy ? t('settings.initializing') : t('settings.initialize')),
          h('button', {
            type: 'button',
            className: `fm-btn${copiedKey === 'writePrompt' ? ' done' : ''}`,
            onClick: () => handleCopy(emptyPromptText(), 'writePrompt', 'toast.writePromptCopied', true),
          }, h(Icon, { name: copiedKey === 'writePrompt' ? 'check' : 'copy', size: 13 }),
          copiedKey === 'writePrompt' ? t('action.copied') : t('empty.copyPrompt')),
          hasFiles
            ? h('button', {
              type: 'button',
              className: `fm-btn${copiedKey === 'seedPrompt' ? ' done' : ''}`,
              onClick: () => handleCopy(t('empty.seedPrompt'), 'seedPrompt', 'empty.seedCopied'),
            }, h(Icon, { name: copiedKey === 'seedPrompt' ? 'check' : 'spark', size: 13 }),
            copiedKey === 'seedPrompt' ? t('action.copied') : t('empty.seedFromProject'))
            : null,
        ),
        hasFiles
          ? h('div', { style: { textAlign: 'center', color: 'var(--dsw-alias-label-tertiary,#8b949e)', fontSize: '11.5px', paddingBottom: '8px' } }, t('empty.seedHint'))
          : h('div', { style: { textAlign: 'center', color: 'var(--dsw-alias-label-tertiary,#8b949e)', fontSize: '11.5px', paddingBottom: '8px' } }, t('empty.copyHint')),
      )
    }

    function panelHealthCard(c) {
      const { overview, healthCodes, reviewIssues, t, workspace, handleCopy, copiedKey, withParams, load } = c
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (overview === null) return null
      const conflicts = Array.isArray(overview.review?.conflicts) ? overview.review.conflicts : []
      const status = overview.status !== null && typeof overview.status === 'object' ? overview.status : {}
      const risks = []
      if (status.enabled === false || status.inject === false) risks.push(t('health.risk.injectOff'))
      if (status.tools === false) risks.push(t('health.risk.toolsOff'))
      if (overview.projectSettings?.enabled === false) risks.push(t('health.risk.projectOff'))
      if (healthCodes.length === 0 && risks.length === 0 && conflicts.length === 0) return null
      const labels = [...new Set(healthCodes)].map((code) => {
        const item = reviewIssues.find((issue) => issue?.code === code)
        return healthLabel(t, code, item?.label ?? '')
      })
      const totalCount = labels.length + risks.length
      return h('div', { className: 'fm-health', 'data-tone': 'attention' },
        h('span', { className: 'fm-health-icon' }, h(Icon, { name: 'alert', size: 15 })),
        h('div', { className: 'fm-health-body' },
          h('div', { className: 'fm-health-title' }, t('health.attention', { count: totalCount })),
          labels.length > 0
            ? h('ul', { className: 'fm-health-list' }, ...labels.map((label, index) => h('li', { key: `${label}-${index}` }, label)))
            : null,
          risks.length > 0
            ? h('div', { className: 'fm-health-risks' },
              h('div', { className: 'fm-health-subtitle' }, t('health.riskTitle')),
              h('ul', { className: 'fm-health-list fm-risk-list' }, ...risks.map((risk, index) => h('li', { key: `${risk}-${index}` }, risk))),
            )
            : null,
          conflicts.length > 0
            ? h(ConflictPanel, {
              key: 'conflicts',
              t,
              conflicts,
              revision: overview.revision,
              buildParams: typeof withParams === 'function' ? withParams : () => '',
              onResolved: () => { if (typeof load === 'function') load(true, false) },
            })
            : null,
          h('div', { className: 'fm-health-hint' }, t('health.attentionHint')),
          h('div', { className: 'fm-recipient' },
            h(Icon, { name: 'send', size: 13 }),
            h('span', null, t('health.recipient')),
          ),
          h('div', { className: 'fm-health-actions' },
            copyButton('healthPrompt', t('health.copyPrompt'), '', () => handleCopy(
              tidyPrompt(t, overview.workspace ?? workspace, labels, overview.projectSettings?.memoryStyle), 'healthPrompt', 'toast.promptCopied',
            ), 'primary'),
          ),
          h('div', { className: 'fm-health-hint' }, t('health.copyHint')),
        ),
      )
    }

    function panelOverviewTab(c) {
      const { overview, t, tree, prefs, copiedKey, workspace, resolvedWorkspaceRef, withParams, handleCopy, load, refreshQuiet, selectTab, openSection, setCatFilter, setDirQuery, firstLoad, groups, sections } = c
      const statCard = (opts) => panelStatCard(opts, firstLoad)
      const emptyState = panelEmptyState
      const missingGuide = () => panelMissingGuide(c)
      const healthCard = () => panelHealthCard(c)
      if (overview === null) return null
      const flowAnimated = prefs.motion !== 'reduced'
      const wrapOverview = (...children) => h('div', { className: 'fm-main fm-anim' }, ...children)
      if (tree.unreadable) return wrapOverview(h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable'))))
      const updatedTitle = tree.updatedAt > 0 ? new Date(tree.updatedAt).toLocaleString() : undefined
      const projectDisabled = overview.projectSettings?.enabled === false
      const disabledNotice = projectDisabled
        ? h('div', { className: 'fm-card fm-anim fm-project-off', role: 'status' },
            h('div', { className: 'fm-card-head' },
              h('div', null,
                h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('settings.projectDisabledHint')),
              ),
              h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => selectTab('settings') }, t('onboard.goSettings')),
            ),
          )
        : null
      const statsBar = h('div', { className: 'fm-stats' },
        statCard({ index: 0, icon: 'layers', label: t('status.entries'), value: tree.entries }),
        statCard({ index: 1, icon: 'text', label: t('status.chars'), value: tree.chars }),
        statCard({ index: 2, icon: 'list', label: t('status.lines'), value: tree.totalLines }),
        statCard({
          index: 3,
          icon: 'clock',
          label: t('status.updatedAt'),
          value: tree.exists ? (formatTime(tree.updatedAt) || t('time.never')) : t('time.never'),
          small: true,
          title: updatedTitle,
        }),
      )
      if (!tree.exists && sections.length === 0) {
        return wrapOverview(statsBar, disabledNotice, missingGuide())
      }
      const healthBlock = healthCard()
      if (sections.length === 0) {
        return wrapOverview(
          statsBar,
          disabledNotice,
          healthBlock,
          h(InjectionPreviewCard, { key: 'inject', t, buildParams: withParams }),
          h('div', { className: 'fm-card fm-anim' }, emptyState('layers', t('overview.noSections'), t('outline.hint'))),
          h(RulesCard, { key: 'rules', t, scope: 'project', rules: overview.rules ?? {}, buildParams: withParams, onSaved: () => load(true, false) }),
        )
      }
      const ps = overview.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
      const decayEnabled = ps.decayEnabled !== false
      const tidyRaw = Number(ps.tidyReminderDays)
      const tidyDays = Number.isFinite(tidyRaw) && tidyRaw >= 0 ? tidyRaw : 10
      const fallbackUpdated = Number.isFinite(tree.updatedAt) ? tree.updatedAt : 0
      const now = Date.now()
      const decayItems = sections.map((section) => {
        const base = Number(section?.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
        const age = base > 0 ? Math.max(0, Math.floor((now - base) / 86400000)) : 0
        return { title: String(section?.title ?? '').trim() || '—', age }
      })
      const ages = decayItems.map((item) => item.age)
      const freshItems = decayItems.filter((item) => item.age < 14)
      const fadingItems = decayItems.filter((item) => item.age >= 14 && item.age < 45)
      const dormantItems = decayItems.filter((item) => item.age >= 45)
      const latestAge = ages.length > 0 ? Math.min(...ages) : 0
      const decayOverdue = tidyDays > 0 && ages.length > 0 && latestAge >= tidyDays
      const openDecayItem = (title) => {
        setCatFilter('all')
        setDirQuery('')
        selectTab('tree')
        openSection(title)
      }
      const decayBar = decayEnabled
        ? h(DecayBar, {
          key: 'decay',
          t,
          latestAge,
          overdue: decayOverdue,
          copied: copiedKey === 'decayPrompt',
          buckets: [
            { id: 'fresh', labelKey: 'overview.decayFresh', className: '', items: freshItems },
            { id: 'fading', labelKey: 'overview.decayFading', className: 'is-fading', items: fadingItems },
            { id: 'dormant', labelKey: 'overview.decayDormant', className: 'is-dormant', items: dormantItems },
          ],
          onOpenItem: openDecayItem,
          onCopy: () => handleCopy(
            tidyPrompt(t, overview.workspace ?? workspace, [t('overview.decayOverdue', { days: latestAge })], overview.projectSettings?.memoryStyle),
            'decayPrompt',
            'toast.promptCopied',
          ),
        })
        : null
      const openCategory = (id) => {
        setCatFilter(id)
        setDirQuery('')
        selectTab('tree')
      }
      const categoryFlow = h(OverviewCategories, {
        key: 'flow',
        t,
        groups,
        animated: flowAnimated,
        onOpenCategory: openCategory,
        buildParams: withParams,
        workspace: typeof resolvedWorkspaceRef.current === 'string' && resolvedWorkspaceRef.current !== ''
          ? resolvedWorkspaceRef.current
          : (typeof overview.workspace === 'string' ? overview.workspace : workspace),
        onWrite: refreshQuiet,
      })
      return wrapOverview(
        statsBar,
        disabledNotice,
        healthBlock,
        decayBar,
        h(InjectionPreviewCard, { key: 'inject', t, buildParams: withParams }),
        categoryFlow,
        h(RulesCard, { key: 'rules', t, scope: 'project', rules: overview.rules ?? {}, buildParams: withParams, onSaved: refreshQuiet }),
      )
    }

    function panelHandoffTab(c) {
      const { overview, tree, t, status, copiedKey, handleCopy } = c
      const emptyState = panelEmptyState
      const missingGuide = () => panelMissingGuide(c)
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (overview === null) return null
      if (tree.unreadable) return h('div', { className: 'fm-main fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
      const handoff = overview.handoff ?? ''
      if (handoff.trim() === '') {
        return tree.entries > 0
          ? h('div', { className: 'fm-main fm-anim' }, h('div', { className: 'fm-card' }, emptyState('inbox', t('tab.handoff'), t('outline.hint'))))
          : h('div', { className: 'fm-main fm-anim' }, missingGuide())
      }
      const note = status.maxInjectChars !== undefined
        ? h('div', { className: 'fm-note' }, h(Icon, { name: 'send', size: 13 }), t('handoff.injectNote', { count: status.maxInjectChars }))
        : null
      return h('div', { className: 'fm-main fm-anim' },
        note,
        h('div', { className: 'fm-card' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), (overview.file ?? 'PROJECT_MEMORY.md') + ' · ' + t('tab.handoff')),
            copyButton('handoff', t('detail.copy'), '', () => handleCopy(handoff, 'handoff', 'toast.detailCopied'), 'ghost'),
          ),
          h('pre', { className: 'fm-pre' }, handoff),
        ),
      )
    }

    function highlightText(text, query) {
      const value = String(text ?? '')
      const needle = String(query ?? '').trim()
      if (needle === '') return value
      const lower = value.toLowerCase()
      const target = needle.toLowerCase()
      if (!lower.includes(target)) return value
      const parts = []
      let start = 0
      let hit = lower.indexOf(target)
      let guard = 0
      while (hit >= 0 && guard < 40) {
        if (hit > start) parts.push(value.slice(start, hit))
        parts.push(h('mark', { key: `hl-${hit}-${guard}`, className: 'fm-mark' }, value.slice(hit, hit + target.length)))
        start = hit + target.length
        hit = lower.indexOf(target, start)
        guard += 1
      }
      if (start < value.length) parts.push(value.slice(start))
      return parts.length > 0 ? parts : value
    }

    function panelOutlineTab(c) {
      const { tree, sections, groups, t, activeCat, dirQuery, setDirQuery, setCatFilter, filteredGroups, detail, openSection, overview, collapsedMap, setCollapsed, hasDirFilter, matchedCount } = c
      const emptyState = panelEmptyState
      const missingGuide = () => panelMissingGuide(c)
      if (tree.unreadable) return h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
      if (sections.length === 0) return missingGuide()
      const chips = [
        { id: 'all', name: t('cat.all'), count: sections.length },
        ...groups.map((group) => ({ id: group.id, name: t(group.key), count: group.sections.length })),
      ]
      const filterBar = h('div', null,
        h('div', { className: 'fm-filter', style: { marginBottom: '8px' } },
          h(Icon, { name: 'search', size: 13 }),
          h('input', {
            id: 'fm-dir-search',
            type: 'text',
            className: 'fm-input',
            value: dirQuery ?? '',
            placeholder: t('dir.filterPlaceholder'),
            'aria-label': t('dir.filterPlaceholder'),
            onChange: (event) => setDirQuery(String(event?.target?.value ?? '')),
            onKeyDown: (event) => {
              if (event?.key !== 'Escape') return
              if ((dirQuery ?? '') !== '') {
                event.preventDefault()
                setDirQuery('')
              } else if (typeof event?.currentTarget?.blur === 'function') {
                event.currentTarget.blur()
              }
            },
          }),
          (dirQuery ?? '') !== ''
            ? h('button', {
              type: 'button',
              className: 'fm-filter-clear',
              title: t('dir.clear'),
              'aria-label': t('dir.clear'),
              onClick: () => setDirQuery(''),
            }, h(Icon, { name: 'close', size: 12 }))
            : null,
        ),
        h('div', { className: 'fm-chips', role: 'tablist', 'aria-label': t('tab.tree') },
          ...chips.map((chip) => h('button', {
            key: chip.id,
            type: 'button',
            role: 'tab',
            'aria-selected': activeCat === chip.id ? 'true' : 'false',
            className: `fm-chip${activeCat === chip.id ? ' on' : ''}`,
            onClick: () => setCatFilter(chip.id),
          }, chip.name, h('span', { className: 'fm-chip-n' }, chip.count))),
        ),
      )
      let body
      if (filteredGroups.length === 0) {
        body = h('div', { className: 'fm-empty' },
          h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'search', size: 18 })),
          h('div', { className: 'fm-empty-title' }, t('dir.noMatch')),
          h('div', { className: 'fm-empty-hint' }, t('dir.noMatchHint')),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: () => { setCatFilter('all'); setDirQuery('') },
          }, t('dir.clear')),
        )
      } else {
        let counter = 0
        const searchQ = (dirQuery ?? '').trim().toLowerCase()
        const decayOn = overview?.projectSettings?.decayEnabled !== false
        const fallbackUpdated = Number.isFinite(tree?.updatedAt) ? tree.updatedAt : 0
        body = h('div', { className: 'fm-outline-list' },
          ...filteredGroups.map((group) => {
            const isCollapsed = collapsedMap[group.id] === true
            return h('div', { key: group.id, className: `fm-group${isCollapsed ? ' collapsed' : ''}` },
              h('button', {
                type: 'button',
                className: 'fm-group-head',
                'aria-expanded': isCollapsed ? 'false' : 'true',
                onClick: () => setCollapsed((prev) => ({ ...(prev !== null && typeof prev === 'object' ? prev : {}), [group.id]: !(prev?.[group.id] === true) })),
              },
              h(Icon, { name: group.icon, size: 13 }),
              h('span', { className: 'fm-group-name' }, t(group.key)),
              h('span', { className: 'fm-badge' }, t('dir.groupCount', { count: group.sections.length })),
              h('span', { className: 'fm-group-chevron' }, h(Icon, { name: 'down', size: 12 })),
              ),
              isCollapsed
                ? null
                : h('div', { className: 'fm-group-items' },
                  ...group.sections.map((section) => {
                    const index = counter
                    counter += 1
                    const titleHit = searchQ !== '' && String(section.title ?? '').toLowerCase().includes(searchQ)
                    const previewHit = searchQ !== '' && String(section.preview ?? '').toLowerCase().includes(searchQ)
                    const hitKey = titleHit && previewHit ? 'overview.hitBoth' : (titleHit ? 'overview.hitTitle' : (previewHit ? 'overview.hitPreview' : ''))
                    const ageBase = Number(section.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
                    const ageDays = decayOn && ageBase > 0 ? Math.max(0, Math.floor((Date.now() - ageBase) / 86400000)) : 0
                    return h('button', {
                      key: `${section.title}-${index}`,
                      type: 'button',
                      className: `fm-item${detail?.title === section.title ? ' on' : ''}`,
                      style: { '--fm-i': Math.min(index, 12) },
                      onClick: () => openSection(section.title),
                    },
                    h('span', { className: 'fm-item-row' },
                      h('span', { className: 'fm-item-main' },
                        h('span', { className: 'fm-item-title' }, highlightText(section.title, dirQuery)),
                      ),
                      h('span', { className: 'fm-item-side' },
                        hitKey !== '' ? h('span', { className: 'fm-hit-reason', title: t(hitKey) }, t(hitKey)) : null,
                        ageDays >= 14 ? h('span', { className: 'fm-item-age' }, t('overview.itemAge', { days: ageDays })) : null,
                        h('span', { className: 'fm-badge' }, t('detail.lines', { count: section.lines })),
                        h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
                      ),
                    ),
                    section.preview ? h('span', { className: 'fm-excerpt' }, highlightText(section.preview, dirQuery)) : null,
                    )
                  }),
                ),
            )
          }),
        )
      }
      const allCollapsed = groups.length > 0 && groups.every((group) => collapsedMap[group.id] === true)
      const toggleAllGroups = () => setCollapsed(() => {
        if (allCollapsed) return {}
        const next = {}
        for (const group of groups) next[group.id] = true
        return next
      })
      return h('div', { className: 'fm-card fm-anim' },
        h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('tab.tree')),
          h('div', { className: 'fm-outline-head-side' },
            sections.length > 1
              ? h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-dir-toggle-all',
                title: t(allCollapsed ? 'dir.expandAll' : 'dir.collapseAll'),
                onClick: toggleAllGroups,
              }, h(Icon, { name: allCollapsed ? 'down' : 'chevron', size: 11 }), t(allCollapsed ? 'dir.expandAll' : 'dir.collapseAll'))
              : null,
            h('span', { className: 'fm-badge' }, hasDirFilter
              ? t('dir.showingCount', { shown: matchedCount, total: sections.length })
              : t('outline.count', { count: sections.length })),
          ),
        ),
        filterBar,
        body,
      )
    }

    function panelDetailCard(c) {
      const { detail, overview, t, closeDetail, handleCopy, copiedKey } = c
      const emptyState = panelEmptyState
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (detail === null) {
        return h('div', { className: 'fm-card' }, emptyState('list', t('tab.tree'), t('outline.hint')))
      }
      return h('div', { className: 'fm-card fm-detail fm-anim', key: `detail-${detail.title}` },
        h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), h('span', { className: 'fm-detail-title' }, detail.title)),
          h('div', { className: 'fm-detail-actions' },
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-detail-back',
              title: t('detail.close'),
              onClick: closeDetail,
            }, h(Icon, { name: 'back', size: 13 }), t('tab.tree')),
            copyButton(`detail-${detail.title}`, t('detail.copy'), '', () => handleCopy(detail.content, `detail-${detail.title}`, 'toast.detailCopied'), 'ghost'),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              title: t('detail.close'),
              'aria-label': t('detail.close'),
              onClick: closeDetail,
            }, h(Icon, { name: 'close', size: 13 })),
          ),
        ),
        h('div', { className: 'fm-meta' },
          h('span', null, t('detail.file') + ' ' + (detail.file || overview?.file || 'PROJECT_MEMORY.md')),
          h('span', null, t('detail.lines', { count: detail.lines })),
          h('span', null, t('detail.chars', { count: detail.chars })),
        ),
        h('pre', { className: 'fm-pre' }, detail.content),
      )
    }
    /** 左侧栏主面板：项目级总控台 + 设置。 */
    function HubPanel(props) {
      const [t, uiLocale] = usePluginT(props?.t)

      const [catalog, setCatalog] = useState(null)
      const catalogRef = useRef(null)
      catalogRef.current = catalog
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [selected, setSelected] = useState('')
      const [viewPrefs, setViewPrefs] = useState(() => ({
        ...readHubViewPrefs(),
        query: '',
        filter: 'all',
        sort: 'default',
      }))
      const [copiedKey, setCopiedKey] = useState('')
      const [refreshNote, setRefreshNote] = useState(null)
      const [prefs, updatePrefs, resetPrefs] = useUiPrefs(selected)
      const [hubView, setHubView] = useState('projects')
      const [openIntent, setOpenIntent] = useState(null)
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [toast, setToast] = useState(null)
      const seq = useRef(0)
      const toastTimer = useRef(null)
      const copyTimer = useRef(null)
      const rootRef = useRef(null)

      useEffect(() => () => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      }, [])

      const errorText = useCallback((failure) => errorTextFor(t, failure), [t])

      const showToast = useCallback((text, bad = false) => {
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        setToast({ text, bad, id: Date.now() })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, 2200)
      }, [])

      const handleCopy = useCallback(async (text, key = '', messageKey = 'toast.copied') => {
        const mode = await deliverPrompt(text)
        const ok = mode !== 'failed'
        showToast(ok ? promptResultKey(t, mode, messageKey) : t('toast.copyFailed'), !ok)
        if (ok && key !== '') {
          if (copyTimer.current !== null) clearTimeout(copyTimer.current)
          setCopiedKey(key)
          copyTimer.current = setTimeout(() => {
            copyTimer.current = null
            setCopiedKey('')
          }, 1800)
        }
      }, [showToast, t])

      const saveSettings = useCallback(async (patch) => {
        if (settingsBusy) return false
        setSettingsBusy(true)
        try {
          const data = await request(`${API}/settings`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          setCatalog((prev) => prev === null
            ? prev
            : { ...prev, status: { ...(prev.status ?? {}), ...(data.status ?? patch) }, habits: data.habits ?? prev.habits })
          showToast(t('toast.settingsSaved'))
          return true
        } catch (failure) {
          const message = failure?.code === 'SETTINGS_UNAVAILABLE'
            ? t('error.settingsUnavailable')
            : (failure?.message || t('error.network'))
          showToast(message, true)
          return false
        } finally {
          setSettingsBusy(false)
        }
      }, [settingsBusy, showToast, t])

      const load = useCallback(async (silent = false, announce = false) => {
        const mine = ++seq.current
        const hasData = catalogRef.current !== null
        const startedAt = Date.now()
        if (silent && hasData) setRefreshing(true)
        else setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/overview?scope=hub`)
          if (mine !== seq.current) return
          const prev = catalogRef.current
          const changed = prev !== null && JSON.stringify(prev) !== JSON.stringify(data)
          setCatalog(data)
          if (silent && prev !== null) {
            setRefreshNote({ at: Date.now(), changed })
            if (announce) showToast(changed ? t('toast.refreshedChanged') : t('toast.refreshedSame'))
          }
        } catch (failure) {
          if (mine === seq.current) {
            setError(errorText(failure))
            if (announce) showToast(errorText(failure), true)
          }
        } finally {
          if (announce) {
            const remain = MIN_REFRESH_FEEDBACK_MS - (Date.now() - startedAt)
            if (remain > 0) await new Promise((resolve) => setTimeout(resolve, remain))
          }
          if (mine === seq.current) { setLoading(false); setRefreshing(false) }
        }
      }, [errorText, showToast, t])

      const hideWorkspace = useCallback(async (path) => {
        if (typeof path !== 'string' || path === '') return
        try {
          await request(`${API}/workspace-hide`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ workspace: path, hidden: true }),
          })
          showToast(t('hub.removeDone'))
          load(true, false)
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
        }
      }, [load, showToast, t])

      const restoreHidden = useCallback(async () => {
        try {
          await request(`${API}/workspace-hide`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ restoreAll: true }),
          })
          showToast(t('hub.restored'))
          load(true, false)
        } catch (failure) {
          showToast(failure?.message || t('error.network'), true)
        }
      }, [load, showToast, t])

      useEffect(() => { load() }, [load])

      useEffect(() => {
        if (typeof document === 'undefined' || !prefs.autoRefresh) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible' && catalogRef.current !== null && selected === '' && hubView === 'projects') load(true, false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load, selected, prefs.autoRefresh, hubView])

      useEffect(() => {
        if (selected !== '' || hubView !== 'projects' || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey) return
          const target = event?.target
          const tag = target && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          const node = typeof document.getElementById === 'function' ? document.getElementById('fm-hub-search') : null
          if (!node || typeof node.focus !== 'function') return
          event.preventDefault()
          node.focus()
          if (typeof node.select === 'function') node.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [hubView, selected])

      useEffect(() => {
        const applyIntent = (intent) => {
          if (!intent || typeof intent !== 'object' || typeof intent.workspace !== 'string' || intent.workspace.trim() === '') return
          const path = intent.workspace.trim()
          setHubView('projects')
          setOpenIntent({
            workspace: path,
            tab: intent.tab === 'settings' ? 'settings' : (intent.tab === 'overview' ? 'overview' : (intent.tab === 'tree' ? 'tree' : '')),
            category: typeof intent.category === 'string' ? intent.category : '',
            nonce: intent.nonce || `${Date.now()}-${Math.random()}`,
          })
          setSelected(path)
        }
        const pending = pendingProjectIntent
        if (pending) {
          pendingProjectIntent = null
          applyIntent(pending)
        }
        const onOpen = (event) => {
          const detail = event?.detail
          if (detail && detail === pendingProjectIntent) pendingProjectIntent = null
          applyIntent(detail)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener(OPEN_SETTINGS_EVENT, onOpen)
          return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen)
        }
        return undefined
      }, [])

      if (selected !== '') {
        const intentForSelected = openIntent !== null && openIntent.workspace === selected ? openIntent : null
        return h(Panel, {
          ...(props ?? {}),
          workspace: selected,
          initialTab: intentForSelected !== null ? intentForSelected.tab : '',
          initialCategory: intentForSelected !== null ? (intentForSelected.category || 'all') : 'all',
          navigationNonce: intentForSelected !== null ? intentForSelected.nonce : 0,
          onBack: () => {
            setSelected('')
            setOpenIntent(null)
            load(true, false)
          },
        })
      }

      const projects = Array.isArray(catalog?.projects) ? catalog.projects : []
      const status = catalog?.status ?? {}
      const globalStatusDisplay = normalizeStatusDisplay(
        viewPrefs !== null && typeof viewPrefs === 'object' && typeof viewPrefs.statusDisplay === 'string'
          ? viewPrefs.statusDisplay
          : readGlobalUiPrefs().statusDisplay,
      )
      const globalNeuralFlow = viewPrefs !== null && typeof viewPrefs === 'object' && typeof viewPrefs.neuralFlow === 'boolean'
        ? viewPrefs.neuralFlow
        : readGlobalUiPrefs().neuralFlow !== false
      const hubPrefs = normalizeHubViewPrefs(viewPrefs)
      const prefsView = {
        query: typeof viewPrefs?.query === 'string' ? viewPrefs.query : '',
        filter: typeof viewPrefs?.filter === 'string' ? viewPrefs.filter : 'all',
        sort: typeof viewPrefs?.sort === 'string' ? viewPrefs.sort : 'default',
        attentionOpen: hubPrefs.attentionOpen,
        attentionRest: hubPrefs.attentionRest,
        attentionSnoozeUntil: hubPrefs.attentionSnoozeUntil,
        statusDisplay: globalStatusDisplay,
        neuralFlow: globalNeuralFlow,
      }
      const updateViewPrefs = (patch) => setViewPrefs((prev) => {
        const base = prev !== null && typeof prev === 'object'
          ? prev
          : { ...normalizeHubViewPrefs(null), query: '', filter: 'all', sort: 'default' }
        const next = { ...base, ...(patch ?? {}) }
        writeHubViewPrefs({
          attentionOpen: next.attentionOpen === true,
          attentionRest: normalizeAttentionRest(next.attentionRest),
          attentionSnoozeUntil: Number(next.attentionSnoozeUntil) > 0 ? Number(next.attentionSnoozeUntil) : 0,
        })
        return next
      })
      const updateGlobalStatusDisplay = (value) => {
        const next = normalizeStatusDisplay(value)
        writeGlobalUiPrefs({ ...readGlobalUiPrefs(), statusDisplay: next })
        setViewPrefs({ ...prefsView, statusDisplay: next })
      }
      const updateGlobalNeuralFlow = (value) => {
        const next = value === true
        writeGlobalUiPrefs({ ...readGlobalUiPrefs(), neuralFlow: next })
        setViewPrefs({ ...prefsView, neuralFlow: next })
      }
      const openFromNeural = (path) => {
        setOpenIntent({ workspace: path, tab: 'overview', category: '', nonce: `neural-${Date.now()}-${Math.random()}` })
        setSelected(path)
      }
      const openCategoryFromNeural = (path, category) => {
        setOpenIntent({ workspace: path, tab: 'tree', category, nonce: `neural-${Date.now()}-${Math.random()}` })
        setSelected(path)
      }
      const issueCodesOf = (project) => {
        const reviewItems = Array.isArray(project?.review?.issues) ? project.review.issues : null
        if (reviewItems !== null) return reviewItems.map((item) => (typeof item === 'string' ? item : item?.code)).filter(Boolean)
        return Array.isArray(project?.issues) ? project.issues.filter(Boolean) : []
      }
      const stateOf = (project) => {
        if (project?.projectSettings?.enabled === false) return 'disabled'
        const codes = issueCodesOf(project)
        if (codes.length > 0 && project?.exists === true) return 'attention'
        return project?.state ?? 'missing'
      }
      const query = prefsView.query.trim().toLowerCase()
      const filteredProjects = projects.filter((project) => {
        const rowState = stateOf(project)
        if (query !== '') {
          const path = String(project.workspace ?? '').toLowerCase()
          const name = projectName(project.workspace ?? '').toLowerCase()
          const sceneValue = project?.projectSettings?.scene ?? 'standard'
          const sceneLabel = sceneValue === 'dev' ? t('settings.sceneDev')
            : sceneValue === 'chat' ? t('settings.sceneChat')
              : sceneValue === 'design' ? t('settings.sceneDesign')
                : sceneValue === 'custom' ? t('settings.sceneCustom')
                  : t('settings.sceneStandard')
          const issueLabels = issueCodesOf(project).map((code) => healthLabel(t, code)).filter(Boolean)
          const haystack = [path, name, t(STATES[rowState] ?? 'state.missing'), sceneLabel, ...issueLabels].join(' ').toLowerCase()
          if (!haystack.includes(query)) return false
        }
        if (prefsView.filter === 'attention') return rowState === 'attention'
        if (prefsView.filter === 'ready') return rowState === 'ready'
        if (prefsView.filter === 'missing') return rowState === 'missing' || rowState === 'empty'
        if (prefsView.filter === 'disabled') return rowState === 'disabled'
        if (prefsView.filter === 'other') return !['attention', 'ready', 'missing', 'empty', 'disabled'].includes(rowState)
        return true
      })
      const stateRank = { attention: 0, error: 1, missing: 2, empty: 3, ready: 4, disabled: 5 }
      const sortedProjects = [...filteredProjects].sort((a, b) => {
        if (prefsView.sort === 'recent') return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        if (prefsView.sort === 'name') {
          const an = projectName(a.workspace ?? '') || a.workspace || ''
          const bn = projectName(b.workspace ?? '') || b.workspace || ''
          return an.localeCompare(bn, 'zh-Hans-CN')
        }
        if (prefsView.sort === 'attention') {
          const ar = stateRank[stateOf(a)] ?? 9
          const br = stateRank[stateOf(b)] ?? 9
          return ar - br || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        }
        return 0
      })
      const hasActiveFilter = query !== '' || prefsView.filter !== 'all'
      const busy = loading || refreshing
      const firstLoad = loading && catalog === null
      const attentionProjects = projects.filter((project) => stateOf(project) === 'attention')
      const attentionCount = attentionProjects.length
      const readyCount = projects.filter((project) => stateOf(project) === 'ready').length
      const missingCount = projects.filter((project) => {
        const value = stateOf(project)
        return value === 'missing' || value === 'empty'
      }).length
      const hubState = catalog === null || projects.length === 0
        ? 'missing'
        : attentionCount > 0
          ? 'attention'
          : projects.some((project) => stateOf(project) === 'error')
            ? 'error'
            : projects.some((project) => stateOf(project) === 'ready')
              ? 'ready'
              : projects.some((project) => stateOf(project) === 'empty')
                ? 'empty'
                : stateOf(projects[0])

      const queueProjects = sortedProjects.filter((project) => stateOf(project) === 'attention')
      const statCard = (opts) => panelStatCard(opts, firstLoad)
      const hubContext = {
        t, prefsView, updateViewPrefs, hubView, catalog, projects, sortedProjects, queueProjects,
        hasActiveFilter, stateOf, issueCodesOf, restoreHidden, hideWorkspace, setOpenIntent, setSelected,
        copiedKey, handleCopy,
      }

      const noteText = refreshMeta(t, refreshNote)
      const noteNode = noteText !== ''
        ? h('span', { className: 'fm-refresh-note' }, h(Icon, { name: 'check', size: 12 }), h('span', { className: 'fm-refresh-text' }, noteText))
        : null
      const toggleStatFilter = (value) => updateViewPrefs({ filter: prefsView.filter === value ? 'all' : value })
      const allStatActive = prefsView.filter === 'all' && String(prefsView.query ?? '').trim() === ''

      return h('div', {
        ref: rootRef,
        className: 'fm-root fm-hub',
        'data-dsh-meta-memory': '1',
        'data-view': 'hub',
        'data-state': hubState,
        'data-density': prefs.density,
        'data-motion': prefs.motion,
        'data-motion-cards': prefs.motionCards ? 'on' : 'off',
        'data-motion-tabs': prefs.motionTabs ? 'on' : 'off',
        'data-motion-buttons': prefs.motionButtons ? 'on' : 'off',
        'data-motion-loading': prefs.motionLoading ? 'on' : 'off',
        'data-motion-toast': prefs.motionToast ? 'on' : 'off',
        'data-accent': prefs.accent,
        'data-status-display': globalStatusDisplay,
      },
      h('div', { className: 'fm-wrap' },
        h('div', { className: 'fm-hero' },
          h('div', { className: 'fm-hero-icon' }, h(Icon, { name: 'book', size: 20 })),
          h('div', { className: 'fm-grow' },
            h('h2', { className: 'fm-title' }, t('hub.title')),
            h('p', { className: 'fm-sub' }, t('hub.subtitle')),
            catalog !== null
              ? h('div', { className: 'fm-hero-meta' },
                h('span', { className: 'fm-chip-status' },
                  h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                  t('hub.projectCount', { count: projects.length })),
                attentionCount > 0
                  ? h('span', { className: 'fm-chip-tone attention' },
                    h(Icon, { name: 'alert', size: 11 }),
                    t('hub.statAttention'),
                    h('span', { className: 'fm-chip-tone-n' }, attentionCount))
                  : null,
                noteNode,
              )
              : (noteNode !== null ? h('div', { className: 'fm-hero-meta' }, noteNode) : null),
          ),
          h('div', { className: 'fm-hero-actions' },
            h('button', {
              type: 'button',
              className: `fm-btn${hubView === 'settings' ? ' on' : ''}`,
              title: t('action.settings'),
              'aria-label': t('action.settings'),
              'aria-pressed': hubView === 'settings' ? 'true' : 'false',
              onClick: () => setHubView(hubView === 'settings' ? 'projects' : 'settings'),
            }, h(Icon, { name: 'settings', size: 14 }), h('span', { className: 'fm-btn-label' }, t('action.settings'))),
            h('button', {
              type: 'button',
              className: `fm-btn fm-refresh${busy ? ' fm-spinning' : ''}`,
              disabled: busy,
              'aria-busy': busy ? 'true' : 'false',
              'aria-label': t('action.refresh'),
              title: t('action.refresh'),
              onClick: () => load(true, true),
            }, h('span', { className: 'fm-icon-btn' }, h(Icon, { name: 'refresh', size: 14 })),
            h('span', { className: 'fm-btn-label fm-btn-stack' },
              h('span', { className: busy && refreshing ? 'on' : 'off' }, t('refresh.refreshing')),
              h('span', { className: busy && refreshing ? 'off' : 'on' }, t('action.refresh')),
            )),
          ),
        ),

        error !== ''
          ? h('div', { className: 'fm-card fm-error fm-anim', role: 'alert' },
            h('span', { className: 'fm-error-text' }, h(Icon, { name: 'alert', size: 15 }), error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: () => load(catalogRef.current !== null, false) }, t('action.retry')),
          )
          : null,

        hubView === 'settings'
          ? h('div', { className: 'fm-main fm-anim' },
            h(SettingsView, {
              t,
              uiLocale,
              onChangeUiLocale: writeUiLocalePref,
              prefs,
              updatePrefs,
              status,
              globalStatusDisplay,
              onChangeGlobalStatusDisplay: updateGlobalStatusDisplay,
              globalNeuralFlow,
              onChangeGlobalNeuralFlow: updateGlobalNeuralFlow,
              habits: catalog?.habits ?? {},
              settingsBusy,
              globalMode: true,
              onSaveSettings: saveSettings,
              onHabitsChanged: () => { load(true, false) },
              onBack: () => setHubView('projects'),
              backLabel: t('settings.backToProjects'),
              copiedKey,
              onReset: () => {
                resetPrefs()
                showToast(t('toast.preferencesReset'))
              },
            }),
          )
          : h('div', { key: 'projects', className: 'fm-main fm-anim' },
            catalog !== null || firstLoad
              ? h('div', { className: 'fm-stats' },
                statCard({
                  index: 0, icon: 'layers', label: t('hub.projects'), value: projects.length, tone: 'accent',
                  active: allStatActive,
                  title: `${t('hub.projects')} · ${t('hub.statFilterAll')}`,
                  onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
                }),
                statCard({
                  index: 1, icon: 'file', label: t('hub.statReady'), value: readyCount, tone: 'ready',
                  active: prefsView.filter === 'ready',
                  title: `${t('hub.statReady')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('ready'),
                }),
                statCard({
                  index: 2, icon: 'alert', label: t('hub.statAttention'), value: attentionCount, tone: 'attention',
                  active: prefsView.filter === 'attention',
                  title: `${t('hub.statAttention')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('attention'),
                }),
                statCard({
                  index: 3, icon: 'inbox', label: t('hub.statMissing'), value: missingCount, tone: 'muted',
                  active: prefsView.filter === 'missing',
                  title: `${t('hub.statMissing')} · ${t('hub.statFilter')}`,
                  onClick: () => toggleStatFilter('missing'),
                }),
              )
              : null,
            firstLoad
              ? h('div', { className: 'fm-card fm-anim' }, h('div', { className: 'fm-skeleton block' }), h('div', { className: 'fm-skel-lines' },
                h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
                h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
              ))
              : catalog !== null
                ? h('div', null,
                  hubAttentionQueue(hubContext),
                  hubProjectsCard(hubContext),
                  h(RulesCard, {
                    key: 'hubRules',
                    t,
                    rules: catalog?.rules ?? {},
                    scope: 'global',
                    onSaved: () => load(true, false),
                  }),
                )
                : null,
          ),

        h(PluginFoot, { rootRef, motion: prefs.motion, t }),
        toast !== null && toast !== undefined
          ? h('div', { key: toast.id ?? 0, className: `fm-toast${toast.bad ? ' bad' : ''}`, role: 'status', 'aria-live': 'polite' },
            h(Icon, { name: toast.bad ? 'alert' : 'check', size: 13 }), toast.text)
          : null,
      ),
      h(AnnouncementPopup, { t }),
      )
    }

    // 总控台卡片：通过 c 读取 HubPanel 当前数据与回调。

    function hubAttentionQueue(c) {
      const { queueProjects, hubView, prefsView, updateViewPrefs, t, copiedKey, handleCopy, setOpenIntent, setSelected, issueCodesOf } = c
      if (queueProjects.length === 0 || hubView !== 'projects') return null
      if (Number(prefsView.attentionSnoozeUntil) > Date.now()) return null
      const attentionOpen = prefsView.attentionOpen === true
      const attentionRest = normalizeAttentionRest(prefsView.attentionRest)
      const toggleAttention = () => {
        if (attentionOpen) {
          const days = attentionRest === 'forever' ? 0 : Number(attentionRest)
          const snoozeUntil = Number.isFinite(days) && days > 0 ? Date.now() + days * DAY_MS : 0
          updateViewPrefs({ attentionOpen: false, attentionSnoozeUntil: snoozeUntil })
        } else {
          updateViewPrefs({ attentionOpen: true, attentionSnoozeUntil: 0 })
        }
      }
      const restOptions = [
        ['forever', t('hub.attentionRestForever'), t('hub.attentionRestForever')],
        ...ATTENTION_REST_OPTIONS.filter((value) => value !== 'forever')
          .map((value) => [value, t('hub.attentionRestDayChip', { days: Number(value) }), t('hub.attentionRestDays', { days: Number(value) })]),
      ]
      return h('div', { className: `fm-card fm-queue fm-anim${attentionOpen ? '' : ' is-collapsed'}`, 'data-open': attentionOpen ? 'true' : 'false' },
        h('div', { className: 'fm-card-head fm-queue-head' },
          h('button', {
            type: 'button',
            className: 'fm-queue-toggle',
            'aria-expanded': attentionOpen ? 'true' : 'false',
            'aria-label': t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
            title: t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
            onClick: toggleAttention,
          },
            h('span', { className: 'fm-queue-head-text' },
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('hub.attentionTitle')),
              h('p', { className: 'fm-card-sub' }, t('hub.attentionHint')),
            ),
            h('span', { className: 'fm-queue-head-side' },
              h('span', { className: 'fm-badge fm-queue-badge' }, t('hub.attentionBadge', { count: queueProjects.length })),
              h('span', { className: 'fm-queue-caret', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
            ),
          ),
        ),
        h('div', {
          className: 'fm-queue-collapse',
          'data-open': attentionOpen ? 'true' : 'false',
          'aria-hidden': attentionOpen ? 'false' : 'true',
        },
          h('div', { className: 'fm-queue-collapse-inner' },
            h('div', { className: 'fm-queue-rest' },
              h('span', { className: 'fm-queue-rest-label' }, t('hub.attentionRestLabel')),
              h('div', { className: 'fm-queue-rest-options', role: 'group', 'aria-label': t('hub.attentionRestLabel') },
                ...restOptions.map(([value, label, title]) => h('button', {
                  key: value,
                  type: 'button',
                  className: `fm-queue-rest-chip${attentionRest === value ? ' is-active' : ''}`,
                  'aria-pressed': attentionRest === value ? 'true' : 'false',
                  title,
                  onClick: () => updateViewPrefs({ attentionRest: value }),
                }, label)),
              ),
            ),
            ...queueProjects.map((project) => {
              const path = project.workspace ?? ''
              const codes = issueCodesOf(project)
              const labels = codes.map((code) => healthLabel(t, code)).filter(Boolean)
              const key = `hub-copy-${path}`
              const done = copiedKey === key
              const prefetch = () => prefetchWorkspaceOverview(path)
              return h('div', { className: 'fm-queue-row', key: path },
                h('button', {
                  type: 'button',
                  className: 'fm-queue-main',
                  title: path,
                  onMouseEnter: prefetch,
                  onFocus: prefetch,
                  onPointerDown: prefetch,
                  onClick: () => { setOpenIntent(null); setSelected(path) },
                },
                  h('span', { className: 'fm-queue-name' }, projectName(path) || path, h(Icon, { name: 'chevron', size: 12 })),
                  h('span', { className: 'fm-queue-issues' }, labels.length > 0 ? labels.join(' · ') : t('hub.attentionUnlabeled')),
                ),
                h('button', {
                  type: 'button',
                  className: `fm-btn${done ? ' done' : ''}`,
                  onClick: () => handleCopy(tidyPrompt(t, path, labels), key, 'toast.promptCopied'),
                }, h(Icon, { name: done ? 'check' : 'copy', size: 13 }), done ? t('action.copied') : t('health.copyPrompt')),
              )
            }),
          ),
        ),
      )
    }

    function hubProjectsCard(c) {
      const { catalog, restoreHidden, hasActiveFilter, sortedProjects, projects, t, prefsView, updateViewPrefs, stateOf, setOpenIntent, setSelected, hideWorkspace, issueCodesOf } = c
      const hiddenCount = Number.isFinite(catalog?.hiddenCount) ? catalog.hiddenCount : 0
      const head = h('div', { className: 'fm-card-head' },
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('hub.projects')),
        h('div', { className: 'fm-hero-actions' },
          hiddenCount > 0
            ? h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-restore-hidden',
              onClick: restoreHidden,
            }, h(Icon, { name: 'refresh', size: 12 }), t('hub.restoreHidden', { count: hiddenCount }))
            : null,
          h('span', { className: 'fm-badge' }, hasActiveFilter
            ? t('hub.showingCount', { shown: sortedProjects.length, total: projects.length })
            : t('hub.projectCount', { count: projects.length })),
        ),
      )
      if (projects.length === 0) {
        return h('div', { className: 'fm-card fm-anim' }, head,
          h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'inbox', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('hub.empty')),
            h('div', { className: 'fm-empty-hint' }, t('hub.emptyHint')),
          ),
        )
      }
      const stateOptions = [
        ['all', t('hub.filterAll')],
        ['attention', t('hub.filterAttention')],
        ['ready', t('hub.filterReady')],
        ['missing', t('hub.filterMissing')],
        ['disabled', t('hub.filterDisabled')],
        ['other', t('hub.filterOther')],
      ]
      const sortOptions = [
        ['default', t('hub.sortDefault')],
        ['recent', t('hub.sortRecent')],
        ['attention', t('hub.sortAttention')],
        ['name', t('hub.sortName')],
      ]
      const toolbar = projects.length > 1 || hasActiveFilter
        ? h('div', { className: 'fm-toolbar' },
          h('div', { className: 'fm-filter' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              id: 'fm-hub-search',
              type: 'text',
              className: 'fm-input',
              value: prefsView.query,
              placeholder: t('hub.filterPlaceholder'),
              'aria-label': t('hub.filterPlaceholder'),
              onChange: (event) => updateViewPrefs({ query: String(event?.target?.value ?? '') }),
              onKeyDown: (event) => {
                if (event?.key !== 'Escape') return
                if (prefsView.query !== '') {
                  event.preventDefault()
                  updateViewPrefs({ query: '' })
                } else if (typeof event?.currentTarget?.blur === 'function') {
                  event.currentTarget.blur()
                }
              },
            }),
            prefsView.query !== ''
              ? h('button', {
                type: 'button',
                className: 'fm-filter-clear',
                title: t('hub.clearFilters'),
                'aria-label': t('hub.clearFilters'),
                onClick: () => updateViewPrefs({ query: '' }),
              }, h(Icon, { name: 'close', size: 12 }))
              : null,
          ),
          h(SelectMenu, {
            id: 'filter',
            label: t('hub.filterLabel'),
            value: prefsView.filter,
            options: stateOptions,
            onChange: (next) => updateViewPrefs({ filter: String(next ?? 'all') }),
          }),
          h(SelectMenu, {
            id: 'sort',
            label: t('hub.sortLabel'),
            value: prefsView.sort,
            options: sortOptions,
            onChange: (next) => updateViewPrefs({ sort: String(next ?? 'default') }),
          }),
          hasActiveFilter
            ? h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-hub-clear',
              title: t('hub.clearFilters'),
              onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
            }, h(Icon, { name: 'close', size: 11 }), t('hub.clearFilters'))
            : null,
        )
        : null
      if (sortedProjects.length === 0) {
        return h('div', { className: 'fm-card fm-anim' }, head, toolbar,
          h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'search', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('hub.noMatch')),
            h('div', { className: 'fm-empty-hint' }, t('hub.noMatchHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
            }, t('hub.clearFilters')),
          ),
        )
      }
      return h('div', { className: 'fm-card fm-anim' }, head, toolbar,
        h('div', { className: 'fm-projects-grid' },
          ...sortedProjects.map((project, index) => {
            const path = project.workspace ?? ''
            const rowState = stateOf(project)
            const projectDisabled = project.projectSettings?.enabled === false
            const projectScene = project.projectSettings?.scene ?? 'standard'
            const sceneLabel = projectScene === 'dev' ? t('settings.sceneDev')
              : projectScene === 'chat' ? t('settings.sceneChat')
                : projectScene === 'design' ? t('settings.sceneDesign')
                  : projectScene === 'custom' ? t('settings.sceneCustom')
                    : t('settings.sceneStandard')
            const updated = project.updatedAt > 0 ? formatTime(project.updatedAt) : ''
            const issueCodes = issueCodesOf(project)
            const issueLabels = issueCodes.map((code) => healthLabel(t, code))
            const issueText = issueLabels.length > 0
              ? `${t('hub.issuePrefix')}${issueLabels.slice(0, 2).join('、')}${issueLabels.length > 2 ? '…' : ''}`
              : ''
            return h('div', {
              key: path || String(index),
              className: 'fm-project-shell',
              style: { '--fm-i': Math.min(index, 12) },
            },
            h('button', {
              type: 'button',
              className: 'fm-item fm-project',
              'data-state': rowState,
              title: path,
              onMouseEnter: () => prefetchWorkspaceOverview(path),
              onFocus: () => prefetchWorkspaceOverview(path),
              onPointerDown: () => prefetchWorkspaceOverview(path),
              onClick: () => { setOpenIntent(null); setSelected(path) },
            },
            h('span', { className: 'fm-item-row' },
              h('span', { className: 'fm-item-main' },
                h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-item-title' }, projectName(path) || path),
                h('span', { className: 'fm-badge fm-badge-state' }, t(STATES[rowState] ?? 'state.missing')),
                projectDisabled ? h('span', { className: 'fm-badge fm-badge-off' }, t('hub.disabledBadge')) : null,
              ),
              h('span', { className: 'fm-item-side' },
                rowState === 'attention' ? h('span', { className: 'fm-project-open' }, t('action.open')) : null,
                h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
              ),
            ),
            h('span', { className: 'fm-project-path', title: path }, path),
            h('span', { className: 'fm-project-meta' },
              issueText !== ''
                ? h('span', { className: 'fm-project-issue' }, issueText)
                : null,
              h('span', null, t('hub.projectEntries', { count: project.entries ?? 0 })),
              h('span', null, t('hub.projectChars', { count: project.chars ?? 0 })),
              projectScene !== 'standard' && projectScene !== 'general' ? h('span', null, t('hub.projectScene', { scene: sceneLabel })) : null,
              updated === ''
                ? null
                : h('span', null, updated),
            ),
            ),
            h('button', {
              type: 'button',
              className: 'fm-project-remove',
              title: t('hub.removeHint'),
              'aria-label': `${t('hub.removeProject')} ${projectName(path) || path}`,
              onClick: (event) => {
                event?.stopPropagation?.()
                event?.preventDefault?.()
                hideWorkspace(path)
              },
            }, h(Icon, { name: 'close', size: 12 })),
          )
          }),
        ),
      )
    }
    function MemoryView(props) {
      useAutoUpdateCheck()
      const sessionId = props?.sessionId
      if (typeof sessionId === 'string' && sessionId !== '') return h(Panel, props ?? {})
      return h(HubPanel, props ?? {})
    }

    function noSessions() { return undefined }
    function noPortal() { return null }
    /** 当前对话页右上角的「元记忆」按钮：点击展开丝滑菜单，圆点显示状态，带主动沉淀入口。 */
    function MemoryHeaderButton(props) {
      useAutoUpdateCheck()
      const [tr, uiLocale] = usePluginT(props?.t)
      const open = props?.open
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      const useSessionsHook = typeof props?.useSessions === 'function' ? props.useSessions : noSessions
      const sessionBlank = useSessionsHook((state) => state?.byId?.[sessionId]?.blank === true) === true
      const sessionCwd = useSessionsHook((state) => {
        const row = state?.byId?.[sessionId]
        const value = row?.cwd ?? row?.projectionValues?.workingDirectory
        return typeof value === 'string' ? value : ''
      }) || ''
      const usePortalHook = typeof props?.useDocumentPortal === 'function' ? props.useDocumentPortal : noPortal
      const Portal = usePortalHook()
      const anchorRef = useRef(null)
      const menuRef = useRef(null)
      const inputRef = useRef(null)
      const menuTimer = useRef(null)
      const writeTimer = useRef(null)
      const copiedTimer = useRef(null)
      const [guideOpen, setGuideOpen] = useState(false)
      const [dismissed, setDismissed] = useState(false)
      const [portalPos, setPortalPos] = useState(null)
      const [menuPhase, setMenuPhase] = useState('closed')
      const [menuPos, setMenuPos] = useState(null)
      const [status, setStatus] = useState({ phase: 'loading', enabled: true, projectEnabled: true, exists: false, entries: 0, updatedAt: 0, reviewCodes: [], workspace: '', memoryStyle: 'standard' })
      const statusRef = useRef(status)
      statusRef.current = status
      const [write, setWrite] = useState(null)
      const [rememberOpen, setRememberOpen] = useState(false)
      const [rememberText, setRememberText] = useState('')
      const [rememberError, setRememberError] = useState('')
      const [copiedHint, setCopiedHint] = useState('')

      const placeMenu = useCallback(() => {
        try {
          const rect = anchorRef.current?.getBoundingClientRect?.()
          if (!rect) return
          const width = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : rect.right
          setMenuPos({
            top: Math.max(8, Math.round(rect.bottom + 8)),
            right: Math.max(8, Math.round(width - rect.right)),
          })
        } catch { /* 位置算不出来时使用默认 fixed 坐标 */ }
      }, [])

      const refreshStatus = useCallback(async () => {
        if (sessionId === '') return
        const params = new URLSearchParams({ session: sessionId })
        if (sessionCwd !== '') params.set('workspace', sessionCwd)
        try {
          const data = await request(`${API}/overview?${params.toString()}`)
          const issues = Array.isArray(data?.review?.issues) ? data.review.issues : []
          setStatus({
            phase: 'ready',
            enabled: data?.projectSettings?.enabled !== false,
            projectEnabled: data?.projectSettings?.enabled !== false,
            exists: data?.tree?.exists === true,
            entries: Number.isFinite(data?.tree?.entries) ? data.tree.entries : 0,
            updatedAt: Number.isFinite(data?.tree?.updatedAt) ? data.tree.updatedAt : 0,
            reviewCodes: issues.map((item) => (typeof item === 'string' ? item : item?.code)).filter(Boolean),
            workspace: typeof data?.workspace === 'string' ? data.workspace : sessionCwd,
            memoryStyle: typeof data?.projectSettings?.memoryStyle === 'string' ? data.projectSettings.memoryStyle : 'standard',
          })
        } catch {
          setStatus((prev) => prev.phase === 'ready' ? prev : { ...prev, phase: 'error' })
        }
      }, [sessionId, sessionCwd])

      useEffect(() => {
        if (sessionId === '') return undefined
        let cancelled = false
        refreshStatus().then(() => { if (cancelled) return })
        return () => { cancelled = true }
      }, [sessionId, sessionCwd, refreshStatus])

      const activeWorkspace = status.workspace || sessionCwd

      // 写入状态事件：本地 SSE 推送，不轮询；SSE 不可用时保持普通状态刷新。
      useEffect(() => {
        if (sessionId === '' || typeof EventSource === 'undefined') return undefined
        let source = null
        try {
          source = new EventSource(`${API}/events?session=${encodeURIComponent(sessionId)}`)
        } catch { return undefined }
        const matches = (workspace) => {
          const current = statusRef.current.workspace || sessionCwd
          if (current === '') return true
          return normalizedWorkspacePath(String(workspace ?? '')) === normalizedWorkspacePath(current)
        }
        const clearWriteTimer = () => {
          if (writeTimer.current !== null) {
            clearTimeout(writeTimer.current)
            writeTimer.current = null
          }
        }
        source.onmessage = (event) => {
          let payload = null
          try { payload = JSON.parse(String(event?.data ?? '')) } catch { return }
          if (payload === null || typeof payload !== 'object' || !matches(payload.workspace)) return
          if (payload.type === 'write-start') {
            clearWriteTimer()
            setWrite({ phase: 'writing', title: typeof payload.title === 'string' ? payload.title : '' })
          } else if (payload.type === 'write-end') {
            clearWriteTimer()
            const title = typeof payload.title === 'string' ? payload.title : ''
            if (payload.ok === true) {
              setWrite({ phase: 'success', title })
              writeTimer.current = setTimeout(() => { writeTimer.current = null; setWrite(null) }, 1600)
            } else {
              setWrite({ phase: 'failed', title })
              writeTimer.current = setTimeout(() => { writeTimer.current = null; setWrite(null) }, 2800)
            }
            refreshStatus()
          }
        }
        source.onerror = () => {
          // 宿主不支持长连接时不重连、不退化成轮询。
          try { source?.close?.() } catch { /* 忽略 */ }
        }
        return () => {
          try { source?.close?.() } catch { /* 忽略 */ }
        }
      }, [sessionId, sessionCwd, refreshStatus])

      useEffect(() => () => {
        if (menuTimer.current !== null) clearTimeout(menuTimer.current)
        if (writeTimer.current !== null) clearTimeout(writeTimer.current)
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current)
      }, [])

      const closeMenu = useCallback(() => {
        setRememberOpen(false)
        setRememberError('')
        setMenuPhase((prev) => {
          if (prev === 'closed' || prev === 'closing') return prev
          if (menuTimer.current !== null) clearTimeout(menuTimer.current)
          menuTimer.current = setTimeout(() => {
            menuTimer.current = null
            setMenuPhase('closed')
          }, 130)
          return 'closing'
        })
      }, [])

      const toggleMenu = useCallback(() => {
        if (menuPhase === 'open' || menuPhase === 'opening') {
          closeMenu()
          return
        }
        if (menuTimer.current !== null) { clearTimeout(menuTimer.current); menuTimer.current = null }
        placeMenu()
        refreshStatus()
        setGuideOpen(false)
        setDismissed(true)
        if (sessionCwd !== '') markOnboardingSeen(sessionCwd)
        setMenuPhase('opening')
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(() => setMenuPhase('open')))
        } else {
          setTimeout(() => setMenuPhase('open'), 0)
        }
      }, [menuPhase, closeMenu, placeMenu, refreshStatus, sessionCwd])

      useEffect(() => {
        if (menuPhase === 'closed' || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          const target = event?.target
          if (anchorRef.current?.contains?.(target) || menuRef.current?.contains?.(target)) return
          closeMenu()
        }
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            event.preventDefault()
            closeMenu()
            if (anchorRef.current?.querySelector?.('button')) anchorRef.current.querySelector('button').focus()
          }
        }
        const onLayout = () => placeMenu()
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('resize', onLayout)
        window.addEventListener('scroll', onLayout, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('resize', onLayout)
          window.removeEventListener('scroll', onLayout, true)
        }
      }, [menuPhase, closeMenu, placeMenu])

      useEffect(() => {
        if (rememberOpen && menuPhase === 'open' && inputRef.current && typeof inputRef.current.focus === 'function') {
          inputRef.current.focus()
        }
      }, [rememberOpen, menuPhase])

      useEffect(() => {
        if (copiedHint === '') return undefined
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current)
        copiedTimer.current = setTimeout(() => { copiedTimer.current = null; setCopiedHint('') }, 2600)
        return () => { if (copiedTimer.current !== null) clearTimeout(copiedTimer.current) }
      }, [copiedHint])

      function flashCopied(key) {
        setCopiedHint(key)
      }

      const copyAndFlash = useCallback(async (text, messageKey) => {
        const mode = await deliverPrompt(text)
        if (mode !== 'failed') {
          const hintKey = mode === 'copied'
            ? messageKey
            : (mode === 'appended' ? 'toast.promptAppended' : (mode === 'exists' ? 'toast.promptAlready' : 'toast.promptFilled'))
          if (menuPhase !== 'open' && menuPhase !== 'opening') {
            const prev = copiedHint
            setCopiedHint(hintKey)
            if (prev === hintKey && copiedTimer.current !== null) clearTimeout(copiedTimer.current)
          } else {
            flashCopied(hintKey)
          }
        }
        return mode !== 'failed'
      }, [menuPhase, copiedHint])

      const placePopup = () => {
        try {
          const rect = anchorRef.current?.getBoundingClientRect?.()
          if (!rect) return
          const width = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : rect.right
          setPortalPos({
            top: Math.max(8, Math.round(rect.bottom + 8)),
            right: Math.max(8, Math.round(width - rect.right)),
          })
        } catch { /* 位置算不出来时使用默认 fixed 坐标 */ }
      }

      useEffect(() => {
        if (sessionId === '' || sessionCwd === '' || dismissed || onboardingSeen(sessionCwd)) {
          setGuideOpen(false)
          return undefined
        }
        if (status.phase === 'loading') return undefined
        if (status.phase === 'ready' && status.exists !== true && status.projectEnabled !== false) {
          placePopup()
          setGuideOpen(true)
        } else {
          setGuideOpen(false)
        }
        return undefined
      }, [sessionId, sessionCwd, dismissed, status.phase, status.exists, status.projectEnabled, status.workspace])
      useEffect(() => {
        if (!guideOpen || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onResize = () => placePopup()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [guideOpen])

      const statusDisplay = useGlobalStatusDisplay()
      const [kaoStep, setKaoStep] = useState(0)
      const writePhase = write !== null && typeof write.phase === 'string' ? write.phase : ''
      const kaomojiPhaseActive = statusDisplay === 'kaomoji' && KAOMOJI_BY_PHASE[writePhase] !== undefined
      useEffect(() => {
        if (statusDisplay !== 'kaomoji' || kaomojiPhaseActive) return undefined
        const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduce) return undefined
        let cancelled = false
        let timer = null
        let step = 0
        setKaoStep(0)
        const tick = () => {
          const hold = KAOMOJI_HOLD_MS[step % KAOMOJI_HOLD_MS.length]
          timer = setTimeout(() => {
            if (cancelled) return
            step = (step + 1) % KAOMOJI_FACES.length
            setKaoStep(step)
            tick()
          }, hold)
          if (timer && typeof timer.unref === 'function') timer.unref()
        }
        tick()
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [statusDisplay, kaomojiPhaseActive])

      const dismiss = () => {
        setDismissed(true)
        setGuideOpen(false)
        markOnboardingSeen(sessionCwd)
      }
      const goSettings = () => {
        setDismissed(true)
        setGuideOpen(false)
        markOnboardingSeen(sessionCwd)
        requestProjectIntent(sessionCwd, 'settings')
        if (typeof open === 'function') open()
      }

      let dotState = 'empty'
      if (status.phase === 'ready') {
        if (!status.enabled) dotState = 'disabled'
        else if (!status.exists) dotState = 'missing'
        else if (status.entries > 0) dotState = 'ready'
        else dotState = 'empty'
      }
      if (write !== null && typeof write.phase === 'string') dotState = write.phase
      const canCreate = status.phase === 'ready' && status.enabled !== false && status.projectEnabled !== false && status.exists !== true

      const safeKaoStep = Number.isFinite(Number(kaoStep)) ? Math.abs(Math.trunc(Number(kaoStep))) : 0
      const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      let buttonLabel = tr('tab.memory')
      let buttonFace = null
      let buttonPhase = 'text'
      if (statusDisplay === 'kaomoji') {
        const phasePool = writePhase !== '' ? KAOMOJI_BY_PHASE[writePhase] : null
        if (Array.isArray(phasePool) && phasePool.length > 0) {
          buttonFace = phasePool[0]
          buttonPhase = writePhase
        } else {
          buttonFace = KAOMOJI_FACES[reducedMotion ? 0 : safeKaoStep % KAOMOJI_FACES.length]
          buttonPhase = 'cycle'
        }
        buttonLabel = formatKaomoji(buttonFace)
      } else if (statusDisplay === 'status' && writePhase !== '') {
        const phasePool = KAOMOJI_BY_PHASE[writePhase]
        if (Array.isArray(phasePool) && phasePool.length > 0) {
          buttonFace = phasePool[0]
          buttonLabel = formatKaomoji(buttonFace)
          buttonPhase = writePhase
        }
      }
      const buttonLabelKey = `${statusDisplay}:${buttonLabel}`

      const reviewLabels = (status.reviewCodes ?? []).map((code) => healthLabel(tr, code)).filter(Boolean)
      let statusText = tr('menu.statusEmpty')
      if (write?.phase === 'writing') statusText = tr('menu.statusWriting', { title: write.title || '…' })
      else if (write?.phase === 'success') statusText = tr('menu.statusSuccess', { title: write.title || '…' })
      else if (write?.phase === 'failed') statusText = tr('menu.statusFailed')
      else if (status.phase === 'loading') statusText = tr('loading')
      else if (status.phase === 'error') statusText = tr('menu.statusFailed')
      else if (status.enabled === false) statusText = tr('menu.statusDisabled')
      else if (!status.exists) statusText = tr('menu.statusMissing')
      else if (status.entries === 0) statusText = tr('menu.statusEmpty')
      else {
        const time = formatTime(status.updatedAt)
        statusText = time === ''
          ? tr('menu.statusReadyNoTime', { count: status.entries })
          : tr('menu.statusReady', { count: status.entries, time })
      }

      const submitRemember = async () => {
        const value = rememberText.replace(/\s+/g, ' ').trim()
        if (value === '') {
          setRememberError(tr('menu.rememberEmpty'))
          return
        }
        setRememberError('')
        const ok = await copyAndFlash(tr('menu.rememberPrompt', { text: value }), 'menu.copiedRemember')
        if (ok) {
          setRememberText('')
          setRememberOpen(false)
        }
      }

      const closeThenOpen = () => {
        closeMenu()
        if (typeof open === 'function') open()
      }

      const menuNode = menuPhase === 'closed'
        ? null
        : h('div', {
          ref: menuRef,
          className: 'fm-hmenu',
          role: 'menu',
          'aria-label': tr('menu.label'),
          'data-open': menuPhase === 'open' ? 'true' : (menuPhase === 'closing' ? 'closing' : 'false'),
          style: menuPos !== null
            ? { position: 'fixed', top: `${menuPos.top}px`, right: `${menuPos.right}px`, zIndex: 1200 }
            : undefined,
          onKeyDown: (event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event?.key)) return
            const root = menuRef.current
            const items = root && typeof root.querySelectorAll === 'function'
              ? Array.from(root.querySelectorAll('button:not(:disabled), input'))
              : []
            if (items.length === 0) return
            event.preventDefault()
            const currentIndex = items.indexOf(event.target)
            let nextIndex = 0
            if (event.key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length
            else if (event.key === 'ArrowUp') nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1
            else if (event.key === 'End') nextIndex = items.length - 1
            if (typeof items[nextIndex]?.focus === 'function') items[nextIndex].focus()
          },
        },
        h('div', { className: 'fm-hmenu-status', role: 'status', 'aria-live': 'polite' },
          h('span', { className: `fm-hmenu-status-dot`, 'data-state': dotState, 'aria-hidden': 'true' }),
          h('span', { className: 'fm-hmenu-status-text' }, statusText),
        ),
        h('div', { className: 'fm-hmenu-sep', role: 'separator' }),
        h('button', { type: 'button', role: 'menuitem', className: 'fm-hmenu-item', onClick: closeThenOpen },
          h(Icon, { name: 'layers', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr('menu.open')),
        ),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'fm-hmenu-item',
          disabled: sessionBlank,
          title: sessionBlank ? tr('menu.sedimentBlank') : undefined,
          onClick: async () => {
            if (sessionBlank) return
            await copyAndFlash(tr('menu.sedimentPrompt'), 'menu.copiedSediment')
          },
        },
          h(Icon, { name: 'send', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' },
            tr('menu.sediment'),
            sessionBlank ? h('span', { className: 'fm-hmenu-item-sub' }, tr('menu.sedimentBlank')) : null,
          ),
        ),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'fm-hmenu-item',
          'aria-expanded': rememberOpen ? 'true' : 'false',
          onClick: () => { setRememberOpen((value) => !value); setRememberError('') },
        },
          h(Icon, { name: 'copy', size: 14 }),
          h('span', { className: 'fm-hmenu-item-label' }, tr('menu.remember')),
        ),
        rememberOpen
          ? h('div', { className: 'fm-hmenu-form' },
            h('input', {
              ref: inputRef,
              type: 'text',
              className: 'fm-hmenu-input',
              value: rememberText,
              placeholder: tr('menu.rememberPlaceholder'),
              'aria-label': tr('menu.rememberPlaceholder'),
              onChange: (event) => { setRememberText(String(event?.target?.value ?? '')); if (rememberError !== '') setRememberError('') },
              onKeyDown: (event) => {
                if (event?.key === 'Enter') {
                  event.preventDefault()
                  submitRemember()
                }
              },
            }),
            h('button', { type: 'button', className: 'fm-hmenu-submit', onClick: submitRemember }, tr('menu.rememberSubmit')),
          )
          : null,
        rememberOpen && rememberError !== ''
          ? h('div', { className: 'fm-hmenu-copied', style: { color: 'var(--dsw-alias-state-error-primary,#cf222e)' }, role: 'alert' }, rememberError)
          : null,
        canCreate
          ? h('div', { className: 'fm-hmenu-create' },
            h('div', { className: 'fm-hmenu-create-row' },
              h(Icon, { name: 'book', size: 13 }),
              h('span', null, tr('menu.statusMissing')),
            ),
            h('div', { className: 'fm-hmenu-create-hint' }, tr('menu.createHint')),
            h('div', { className: 'fm-hmenu-create-actions' },
              h('button', {
                type: 'button',
                className: 'fm-btn primary fm-hmenu-create-btn',
                onClick: closeThenOpen,
              }, h(Icon, { name: 'book', size: 12 }), tr('menu.createOpen')),
              h('button', {
                type: 'button',
                className: 'fm-btn ghost fm-hmenu-create-btn',
                onClick: async () => {
                  await copyAndFlash(createPrompt(tr, activeWorkspace), 'menu.createCopied')
                },
              }, h(Icon, { name: 'copy', size: 12 }), tr('menu.createCopy')),
            ),
          )
          : null,
        status.reviewCodes.length > 0
          ? h('div', { className: 'fm-hmenu-tidy' },
            h('div', { className: 'fm-hmenu-tidy-row' },
              h(Icon, { name: 'alert', size: 13 }),
              h('span', null, tr('menu.statusTidy', { count: status.reviewCodes.length })),
            ),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-hmenu-tidy-btn',
              onClick: async () => {
                await copyAndFlash(tidyPrompt(tr, activeWorkspace, reviewLabels, status.memoryStyle), 'tidy.copied')
              },
            }, h(Icon, { name: 'copy', size: 12 }), tr('menu.tidy')),
          )
          : null,
        copiedHint !== ''
          ? h('div', { className: 'fm-hmenu-copied', role: 'status', 'aria-live': 'polite' }, tr(copiedHint))
          : null,
        )

      const popup = guideOpen
        ? h('div', {
          className: 'fm-onboard',
          role: 'dialog',
          'aria-label': tr('onboard.title'),
          style: Portal !== null ? { position: 'fixed', top: `${portalPos?.top ?? 64}px`, right: `${portalPos?.right ?? 24}px`, zIndex: 1200 } : undefined,
        },
        h('div', { className: 'fm-onboard-title' }, tr('onboard.title')),
        h('div', { className: 'fm-onboard-text' }, tr('onboard.text')),
        h('div', { className: 'fm-onboard-actions' },
          h('button', { type: 'button', className: 'fm-btn', onClick: goSettings }, tr('onboard.goSettings')),
          h('button', { type: 'button', className: 'fm-btn ghost', onClick: dismiss }, tr('onboard.dismiss')),
        ),
        )
        : null
      return h('span', { className: 'fm-hbtn-wrap', ref: anchorRef },
        h('button', {
          type: 'button',
          className: 'fm-hbtn',
          title: tr('menu.label'),
          'aria-label': tr('menu.label'),
          'aria-haspopup': 'menu',
          'aria-expanded': menuPhase === 'open' || menuPhase === 'opening' ? 'true' : 'false',
          'data-display': statusDisplay,
          'data-phase': buttonPhase,
          'data-label': buttonLabel,
          onClick: toggleMenu,
        },
        h('span', { className: 'fm-hbtn-dot', 'data-state': dotState, 'aria-hidden': 'true' }),
        h('span', { className: 'fm-hbtn-label' },
          buttonFace !== null
            ? kaomojiFaceNode(buttonFace)
            : h('span', { key: buttonLabelKey, className: 'fm-hbtn-label-in' }, buttonLabel),
        ),
        h('span', { className: 'fm-hbtn-chevron', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
        ),
        Portal !== null && popup !== null ? h(Portal, null, popup) : popup,
        menuNode !== null ? (Portal !== null ? h(Portal, null, menuNode) : menuNode) : null,
      )
    }
    /** 侧栏入口图标：书签式记忆图标，跟随主题前景色。 */
    function MemoryIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M6 3.5h9.5L19 7v13.5H6z' }),
      h('path', { d: 'M15 3.5V7h4' }),
      h('path', { d: 'M9 12h7M9 15.5h7M9 18h4' }),
      )
    }
    const inject = ['slots', 'locale', 'layout']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT_ZH, en: DICT_EN }), 'dsh-meta-memory: dictionaries')
      ctx.effect(() => {
        const tag = document.createElement('style')
        tag.dataset.plugin = 'dsh-meta-memory'
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => tag.remove()
      }, 'dsh-meta-memory: styles')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE,
        locale: NS,
      }, MemoryView))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL,
        order: 20,
        locale: NS,
        label: () => t('tab.memory'),
      }, MemoryIcon))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL,
        locale: NS,
      }, MemoryView))
      ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: PANEL,
        order: 45,
        locale: NS,
        label: () => t('tab.memory'),
        inject: (sessionId) => ({ sessionId }),
      }, MemoryView))
      ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'meta-memory',
        order: -4,
        locale: NS,
        inject: () => ({
          open: () => {
            try {
              if (typeof ctx.layout?.selectPanel === 'function') ctx.layout.selectPanel(PANEL)
            } catch { /* 面板不可用时保持安静，不打断对话 */ }
          },
        }),
      }, MemoryHeaderButton))
      // 仅用于捕获当前会话的 inputActions/useInput，不渲染可见 DOM。
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'meta-memory-composer-bridge',
        order: 90,
        locale: NS,
      }, ComposerBridge))
    }

    module.exports.name = 'dsh-meta-memory'
    module.exports.inject = inject
    module.exports.apply = apply
    return module.exports
  },
})