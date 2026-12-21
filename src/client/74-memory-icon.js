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
