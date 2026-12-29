// 记忆关系图：按目录页的可选视图展示，默认折叠，不占主界面。
    // 边只来自服务端算好的显式替代与词面相关；前端不自行猜测关系。

    const GRAPH_W = 820
    const GRAPH_H = 480
    // 单色克制：所有节点统一用雾蓝，不再按分类堆多种颜色；已替代节点在样式里转灰。
    const GRAPH_NODE_COLOR = 'var(--fm-g-node, #4f6df5)'
    const GRAPH_KIND_KEYS = Object.freeze({
      fact: 'graph.kind.fact',
      decision: 'graph.kind.decision',
      preference: 'graph.kind.preference',
      constraint: 'graph.kind.constraint',
      task: 'graph.kind.task',
    })

    function graphTruncate(text, max = 10) {
      const chars = Array.from(String(text ?? ''))
      return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('')
    }

    
    /** 确定性力导向布局：只算一次，不起动画循环；节点多时也能稳定落位。 */
    function graphLayout(graph) {
      const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
      const edges = Array.isArray(graph?.edges) ? graph.edges : []
      const pos = new Map()
      nodes.forEach((node, index) => {
        const angle = index * 2.399963229728653
        const radius = nodes.length === 1 ? 0 : 56 + 24 * Math.sqrt(index)
        pos.set(node.id, {
          x: GRAPH_W / 2 + Math.cos(angle) * radius,
          y: GRAPH_H / 2 + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        })
      })
      const ideal = nodes.length > 14 ? 96 : 146
      const iterations = nodes.length > 40 ? 140 : 200
      for (let step = 0; step < iterations; step += 1) {
        for (let i = 0; i < nodes.length; i += 1) {
          const a = pos.get(nodes[i].id)
          for (let j = i + 1; j < nodes.length; j += 1) {
            const b = pos.get(nodes[j].id)
            let dx = b.x - a.x
            let dy = b.y - a.y
            let dist = Math.hypot(dx, dy)
            if (dist < 0.01) { dx = 0.7; dy = 0.7; dist = 1 }
            const force = Math.min(18, 4800 / (dist * dist))
            const fx = (dx / dist) * force
            const fy = (dy / dist) * force
            a.vx -= fx; a.vy -= fy
            b.vx += fx; b.vy += fy
          }
        }
        for (const edge of edges) {
          const a = pos.get(edge.source)
          const b = pos.get(edge.target)
          if (!a || !b) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.max(1, Math.hypot(dx, dy))
          const pull = (dist - ideal) * (edge.type === 'superseded' ? 0.02 : 0.012)
          const fx = (dx / dist) * pull
          const fy = (dy / dist) * pull
          a.vx += fx; a.vy += fy
          b.vx -= fx; b.vy -= fy
        }
        for (const node of nodes) {
          const p = pos.get(node.id)
          p.vx += (GRAPH_W / 2 - p.x) * 0.004
          p.vy += (GRAPH_H / 2 - p.y) * 0.005
          p.vx *= 0.6; p.vy *= 0.6
          p.x = Math.max(54, Math.min(GRAPH_W - 54, p.x + p.vx))
          p.y = Math.max(46, Math.min(GRAPH_H - 46, p.y + p.vy))
        }
      }
      return pos
    }

    function graphEdgePath(a, b) {
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const bend = Math.min(30, dist * 0.12)
      const mx = (a.x + b.x) / 2 - (dy / dist) * bend
      const my = (a.y + b.y) / 2 + (dx / dist) * bend
      return {
        d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
        lx: (a.x + 2 * mx + b.x) / 4,
        ly: (a.y + 2 * my + b.y) / 4,
      }
    }

    function MemoryGraphPanel({ c, standalone = false, embedded = false }) {
      const { t, withParams, openSection, prefs } = c
      const openEntry = typeof c.openEntry === 'function' ? c.openEntry : openSection
      const workspaceKey = c.workspace || c.overview?.workspace || ''
      const revision = c.overview?.revision ?? ''
      const [open, setOpen] = useState(standalone === true || embedded === true)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [graph, setGraph] = useState(null)
      const [positions, setPositions] = useState(null)
      const [query, setQuery] = useState('')
      const [selected, setSelected] = useState('')
      const [hovered, setHovered] = useState('')
      const [view, setView] = useState({ x: 0, y: 0, k: 1 })
      const svgRef = useRef(null)
      const dragRef = useRef(null)
      const movedRef = useRef(false)
      const seqRef = useRef(0)
      const reduced = prefs?.motion === 'reduced'

      const loadGraph = useCallback(async () => {
        const id = ++seqRef.current
        setLoading(true)
        setError('')
        try {
          const data = await request(`${API}/graph${withParams()}`, 10000)
          if (id !== seqRef.current) return
          const next = data && Array.isArray(data.nodes) ? data : { nodes: [], edges: [], stats: {} }
          setGraph(next)
          setPositions(graphLayout(next))
          setQuery('')
          setSelected('')
          setHovered('')
          setView({ x: 0, y: 0, k: 1 })
        } catch (err) {
          if (id !== seqRef.current) return
          setError(errorTextFor(t, err))
        } finally {
          if (id === seqRef.current) setLoading(false)
        }
      }, [t, withParams])

      useEffect(() => {
        if (!open) return
        if (graph !== null && graph.revision === revision) return
        loadGraph()
      }, [open, revision, workspaceKey, graph, loadGraph])

      useEffect(() => () => { seqRef.current += 1 }, [])

      const toggleOpen = () => {
        setOpen((value) => !value)
      }

      const resetView = () => {
        if (graph) setPositions(graphLayout(graph))
        setView({ x: 0, y: 0, k: 1 })
        setSelected('')
        setHovered('')
      }

      const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
      const edges = Array.isArray(graph?.edges) ? graph.edges : []
      const stats = graph?.stats && typeof graph.stats === 'object' ? graph.stats : {}
      const normalizedQuery = query.trim().toLowerCase()
      const matched = new Set(
        normalizedQuery === ''
          ? nodes.map((node) => node.id)
          : nodes.filter((node) => `${node.title} ${node.kind} ${node.status}`.toLowerCase().includes(normalizedQuery)).map((node) => node.id),
      )
      const focusId = hovered || selected
      const neighbors = new Set()
      if (focusId !== '') {
        neighbors.add(focusId)
        for (const edge of edges) {
          if (edge.source === focusId) neighbors.add(edge.target)
          if (edge.target === focusId) neighbors.add(edge.source)
        }
      }

      const beginNodeDrag = (event, node) => {
        if (event.button !== undefined && event.button !== 0) return
        event.stopPropagation()
        const pos = positions?.get(node.id)
        if (!pos) return
        movedRef.current = false
        dragRef.current = {
          type: 'node', id: node.id, startX: event.clientX, startY: event.clientY, origX: pos.x, origY: pos.y,
        }
        if (event.currentTarget.setPointerCapture) {
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* ignore */ }
        }
      }

      const beginPan = (event) => {
        if (event.button !== undefined && event.button !== 0) return
        dragRef.current = { type: 'pan', startX: event.clientX, startY: event.clientY, origX: view.x, origY: view.y }
        if (event.currentTarget.setPointerCapture) {
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* ignore */ }
        }
      }

      const onPointerMove = (event) => {
        const drag = dragRef.current
        if (!drag || !svgRef.current) return
        const rect = svgRef.current.getBoundingClientRect()
        const scaleX = rect.width > 0 ? GRAPH_W / rect.width : 1
        const scaleY = rect.height > 0 ? GRAPH_H / rect.height : 1
        if (drag.type === 'pan') {
          setView((prev) => ({
            ...prev,
            x: drag.origX + (event.clientX - drag.startX) * scaleX,
            y: drag.origY + (event.clientY - drag.startY) * scaleY,
          }))
          return
        }
        if (drag.type === 'node' && positions) {
          if (Math.abs(event.clientX - drag.startX) > 3 || Math.abs(event.clientY - drag.startY) > 3) movedRef.current = true
          const k = Math.max(0.55, Math.min(2.2, view.k))
          const nx = drag.origX + (event.clientX - drag.startX) * scaleX / k
          const ny = drag.origY + (event.clientY - drag.startY) * scaleY / k
          setPositions((prev) => {
            if (!prev) return prev
            const next = new Map(prev)
            const current = next.get(drag.id)
            if (!current) return prev
            next.set(drag.id, { ...current, x: Math.max(54, Math.min(GRAPH_W - 54, nx)), y: Math.max(46, Math.min(GRAPH_H - 46, ny)), vx: 0, vy: 0 })
            return next
          })
        }
      }

      const endDrag = () => {
        dragRef.current = null
        if (movedRef.current) window.setTimeout(() => { movedRef.current = false }, 0)
      }

      const zoomAt = useCallback((factor, clientX, clientY) => {
        const el = svgRef.current
        const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
        const hasRect = Boolean(rect && rect.width > 0 && rect.height > 0)
        const anchorX = Number.isFinite(clientX) ? clientX : (hasRect ? rect.left + rect.width / 2 : NaN)
        const anchorY = Number.isFinite(clientY) ? clientY : (hasRect ? rect.top + rect.height / 2 : NaN)
        setView((prev) => {
          const nextK = Math.max(0.55, Math.min(2.4, prev.k * factor))
          if (Math.abs(nextK - prev.k) < 0.0001) return prev
          if (!hasRect || !Number.isFinite(anchorX) || !Number.isFinite(anchorY)) {
            return { ...prev, k: nextK }
          }
          const px = ((anchorX - rect.left) / rect.width) * GRAPH_W
          const py = ((anchorY - rect.top) / rect.height) * GRAPH_H
          const gx = (px - prev.x) / prev.k
          const gy = (py - prev.y) / prev.k
          return { x: px - gx * nextK, y: py - gy * nextK, k: nextK }
        })
      }, [])

      // React 的 onWheel 在根节点是 passive，preventDefault 无效会导致页面跟着滚；这里用原生非 passive 监听。
      useEffect(() => {
        if (!open || graph === null) return undefined
        const el = (svgRef.current && svgRef.current.parentElement) || svgRef.current
        if (!el || typeof el.addEventListener !== 'function') return undefined
        const handler = (event) => {
          event.preventDefault()
          const delta = Number(event.deltaY) || 0
          if (delta === 0) return
          const factor = delta < 0 ? 1.12 : 0.89
          zoomAt(factor, event.clientX, event.clientY)
        }
        el.addEventListener('wheel', handler, { passive: false })
        return () => el.removeEventListener('wheel', handler)
      }, [open, graph, loading, error, zoomAt])

      const renderGraph = () => {
        if (loading && graph === null) {
          return h('div', { className: 'fm-graph-state' }, h('span', { className: 'fm-graph-spinner', 'aria-hidden': 'true' }), t('graph.loading'))
        }
        if (error !== '') {
          return h('div', { className: 'fm-graph-state fm-graph-error' },
            h('span', null, error),
            h('button', { type: 'button', className: 'fm-btn ghost', onClick: loadGraph }, h(Icon, { name: 'refresh', size: 12 }), t('action.retry')),
          )
        }
        if (!graph) return h('div', { className: 'fm-graph-state' }, t('graph.loading'))
        if (nodes.length === 0) return h('div', { className: 'fm-graph-state' }, t('graph.empty'))

                const edgeElements = []
        const nodeElements = []
        if (positions) {
          for (const edge of edges) {
            const a = positions.get(edge.source)
            const b = positions.get(edge.target)
            if (!a || !b) continue
            const path = graphEdgePath(a, b)
            const dimBySearch = normalizedQuery !== '' && !(matched.has(edge.source) && matched.has(edge.target))
            const dimByFocus = focusId !== '' && edge.source !== focusId && edge.target !== focusId
            const focused = focusId !== '' && (edge.source === focusId || edge.target === focusId)
            edgeElements.push(h('g', {
              key: edge.id,
              className: `fm-graph-edge${edge.type === 'superseded' ? ' is-superseded' : (edge.type === 'reference' ? ' is-reference' : ' is-related')}${focused ? ' is-focused' : ''}${dimBySearch || dimByFocus ? ' is-dim' : ''}`,
            },
            h('path', { d: path.d, 'marker-end': edge.type === 'superseded' || edge.type === 'reference' ? 'url(#fm-graph-arrow)' : undefined }),
            h('text', { x: path.lx, y: path.ly, className: 'fm-graph-edge-label', textAnchor: 'middle' },
              edge.type === 'superseded' ? t('graph.edge.superseded') : (edge.type === 'reference' ? t('graph.edge.reference') : t('graph.edge.related'))),
            ))
          }
          for (const node of nodes) {
            const pos = positions.get(node.id)
            if (!pos) continue
            const radius = 12 + Math.min(8, node.degree * 2)
            const dimBySearch = normalizedQuery !== '' && !matched.has(node.id)
            const dimByFocus = focusId !== '' && !neighbors.has(node.id)
            const isFocus = focusId === node.id
            const kindLabel = node.kind && GRAPH_KIND_KEYS[node.kind] ? t(GRAPH_KIND_KEYS[node.kind]) : t('graph.kind.none')
            nodeElements.push(h('g', {
              key: node.id,
              style: { '--fm-graph-i': Math.min(14, nodeElements.length) },
              className: `fm-graph-node${isFocus ? ' is-focused' : ''}${dimBySearch || dimByFocus ? ' is-dim' : ''}${node.status === 'superseded' ? ' is-superseded' : ''}${node.reviewDue ? ' is-review-due' : ''}`,
              transform: `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`,
              tabIndex: 0,
              role: 'button',
              'aria-label': `${node.title} · ${kindLabel}`,
              onMouseEnter: () => setHovered(node.id),
              onMouseLeave: () => setHovered((current) => current === node.id ? '' : current),
              onFocus: () => setHovered(node.id),
              onBlur: () => setHovered((current) => current === node.id ? '' : current),
              onPointerDown: (event) => beginNodeDrag(event, node),
              onClick: (event) => {
                event.stopPropagation()
                if (movedRef.current) { movedRef.current = false; return }
                setSelected(node.id)
                if (typeof openEntry === 'function') openEntry(node.title)
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setSelected(node.id)
                  if (typeof openEntry === 'function') openEntry(node.title)
                }
              },
            },
            h('circle', {
              r: radius,
              fill: GRAPH_NODE_COLOR,
              stroke: node.status === 'superseded' ? 'var(--dsw-alias-border-l2, rgba(128,128,128,.5))' : 'var(--dsw-alias-bg-base, #fff)',
              strokeDasharray: node.status === 'superseded' ? '3 3' : undefined,
            }),
            h('text', { className: 'fm-graph-node-label', y: radius + 15, textAnchor: 'middle' }, graphTruncate(node.title)),
            h('title', null, `${node.title} · ${kindLabel}${node.status === 'resolved' ? ' · 已解决' : (node.status === 'superseded' ? ' · 已替代' : '')}`),
            ))
          }
        }

        return h('div', { className: 'fm-graph-body' },
          h('div', { className: 'fm-graph-toolbar' },
            h('div', { className: 'fm-graph-search' },
              h(Icon, { name: 'search', size: 13 }),
              h('input', {
                type: 'search',
                className: 'fm-input fm-graph-search-input',
                value: query,
                placeholder: t('graph.search'),
                'aria-label': t('graph.search'),
                onChange: (event) => setQuery(String(event?.target?.value ?? '')),
              }),
            ),
                        h('div', { className: 'fm-graph-zoom', role: 'group', 'aria-label': t('graph.title') },
              h('button', { type: 'button', className: 'fm-btn ghost fm-graph-zoom-btn', onClick: () => zoomAt(0.86, NaN, NaN), title: t('graph.zoomOut'), 'aria-label': t('graph.zoomOut') }, '−'),
              h('span', { className: 'fm-graph-zoom-value' }, `${Math.round(view.k * 100)}%`),
              h('button', { type: 'button', className: 'fm-btn ghost fm-graph-zoom-btn', onClick: () => zoomAt(1.16, NaN, NaN), title: t('graph.zoomIn'), 'aria-label': t('graph.zoomIn') }, '+'),
            ),
            h('button', { type: 'button', className: 'fm-btn ghost fm-graph-reset', onClick: resetView },
              h(Icon, { name: 'refresh', size: 12 }), t('graph.reset')),
          ),
          h('div', { className: 'fm-graph-canvas-wrap' },
            h('svg', {
              ref: svgRef,
              className: `fm-graph-svg${reduced ? ' is-reduced' : ''}`,
              viewBox: `0 0 ${GRAPH_W} ${GRAPH_H}`,
              role: 'group',
              'aria-label': t('graph.title'),
              onPointerDown: beginPan,
              onPointerMove,
              onPointerUp: endDrag,
              onPointerCancel: endDrag,
              onPointerLeave: endDrag,
              onDoubleClick: (event) => {
                const target = event?.target
                if (target === svgRef.current || target?.classList?.contains?.('fm-graph-backdrop')) resetView()
              },
            },
            h('defs', null,
              h('pattern', { id: 'fm-graph-dots', width: 22, height: 22, patternUnits: 'userSpaceOnUse' },
                h('circle', { cx: 1.5, cy: 1.5, r: 1, fill: 'var(--fm-graph-grid, rgba(100,116,139,.16))' }),
              ),
              h('marker', { id: 'fm-graph-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' },
                h('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'var(--fm-graph-arrow, #8a8f98)' }),
              ),
            ),
            h('rect', { x: 0, y: 0, width: GRAPH_W, height: GRAPH_H, fill: 'url(#fm-graph-dots)', className: 'fm-graph-backdrop' }),
            h('g', { transform: `translate(${view.x.toFixed(1)} ${view.y.toFixed(1)}) scale(${view.k.toFixed(3)})` },
              ...edgeElements,
              ...nodeElements,
            ),
            ),
          ),
          h('div', { className: 'fm-graph-foot' },
            h('span', null, t('graph.hint')),
            h('span', { className: 'fm-graph-stats' },
              [
                stats.superseded ? t('graph.statSuperseded', { count: stats.superseded }) : '',
                stats.related ? t('graph.statRelated', { count: stats.related }) : '',
                stats.truncated ? t('graph.truncated', { count: stats.total }) : '',
              ].filter(Boolean).join(' · ')),
          ),
        )
      }

      const headerContent = [
        h('span', { key: 'graph-icon', className: 'fm-graph-toggle-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'flow', size: 14 })),
        h('span', { key: 'graph-copy', className: 'fm-graph-toggle-copy' },
          h('span', { className: 'fm-graph-toggle-title' }, t('graph.title')),
          h('span', { className: 'fm-graph-toggle-sub' }, t('graph.subtitle')),
        ),
        graph ? h('span', { key: 'graph-badge', className: 'fm-badge' }, t('graph.summary', { nodes: nodes.length, edges: edges.length })) : null,
      ]
      const header = standalone
        ? h('div', { className: `fm-graph-head${embedded ? ' fm-graph-head-embedded' : ''}` }, ...headerContent)
        : h('button', {
          type: 'button',
          className: 'fm-graph-toggle',
          'aria-expanded': open ? 'true' : 'false',
          onClick: toggleOpen,
        },
        ...headerContent,
        h('span', { className: `fm-graph-chevron${open ? ' is-open' : ''}`, 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 13 })),
        )
      return h('div', { className: `fm-card fm-anim fm-graph-card${standalone ? ' is-standalone' : ''}${embedded ? ' is-embedded fm-graph-embedded' : ''}`, id: embedded ? 'fm-graph-embedded' : (standalone ? 'fm-graph-page' : 'fm-graph') },
        header,
        standalone || open ? renderGraph() : null,
      )
    }