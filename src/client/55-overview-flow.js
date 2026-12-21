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

