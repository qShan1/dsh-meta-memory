/** 侧栏入口图标：无嘴小脸，圆角身体加两只眼睛，跟随主题前景色。 */
    function MemoryIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
      },
      h('rect', { x: 3.5, y: 3.5, width: 17, height: 17, rx: 5.6, stroke: 'currentColor', strokeWidth: 1.8 }),
      h('rect', { x: 7.9, y: 8.2, width: 2.4, height: 5.8, rx: 1.2, fill: 'currentColor' }),
      h('rect', { x: 13.7, y: 8.2, width: 2.4, height: 5.8, rx: 1.2, fill: 'currentColor' }),
      )
    }