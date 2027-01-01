// 记忆关系图：按目录页的可选视图展示，默认折叠，不占主界面。
    // 边只来自服务端算好的显式替代与词面相关；前端不自行猜测关系。

    const GRAPH_W = 820
    const GRAPH_H = 480
    // 单色克制：节点跟随全局强调色，不再按分类堆多种颜色；已替代节点在样式里转灰。
    const GRAPH_NODE_COLOR = 'var(--fm-g-node, var(--fm-accent, #4f6bed))'
    const GRAPH_PROJECT_ID = '__project__'

    function graphNodeRadius(node) {
      const degree = Math.max(0, Number(node?.degree) || 0)
      return 12 + Math.min(8, degree * 2)
    }

    function withProjectGraph(graph) {
      const list = Array.isArray(graph?.nodes) ? graph.nodes : []
      if (list.length === 0) return graph
      const project = { id: GRAPH_PROJECT_ID, title: 'PROJECT', kind: 'project', status: 'active', degree: 0, isProject: true }
      const projectEdges = list.map((node) => ({ id: `project:${node.id}`, source: GRAPH_PROJECT_ID, target: node.id, type: 'project' }))
      return { ...graph, nodes: [project, ...list], edges: [...projectEdges, ...(Array.isArray(graph?.edges) ? graph.edges : [])] }
    }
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
        const isProject = node.kind === 'project' || node.isProject === true
        const ringIndex = isProject ? 0 : Math.max(0, index - (nodes.some((n) => n.kind === 'project' || n.isProject) ? 1 : 0))
        const angle = ringIndex * 2.399963229728653
        const radius = isProject ? 0 : (nodes.length <= 2 ? 0 : 104 + 22 * Math.sqrt(ringIndex))
        pos.set(node.id, {
          x: GRAPH_W / 2 + Math.cos(angle) * radius,
          y: GRAPH_H / 2 + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        })
      })
      const ideal = nodes.length > 14 ? 92 : 132
      const iterations = nodes.length > 40 ? 140 : 200
      for (let step = 0; step < iterations; step += 1) {
        for (let i = 0; i < nodes.length; i += 1) {
          if (nodes[i].kind === 'project' || nodes[i].isProject) continue
          const a = pos.get(nodes[i].id)
          for (let j = i + 1; j < nodes.length; j += 1) {
            if (nodes[j].kind === 'project' || nodes[j].isProject) continue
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
          const pull = (dist - (edge.type === 'project' ? 118 : ideal)) * (edge.type === 'superseded' ? 0.02 : (edge.type === 'project' ? 0.014 : 0.012))
          const fx = (dx / dist) * pull
          const fy = (dy / dist) * pull
          if (!(a.isProject || nodes.find((n) => n.id === edge.source)?.kind === 'project')) { a.vx += fx; a.vy += fy }
          if (!(b.isProject || nodes.find((n) => n.id === edge.target)?.kind === 'project')) { b.vx -= fx; b.vy -= fy }
        }
        for (const node of nodes) {
          const p = pos.get(node.id)
          if (node.kind === 'project' || node.isProject) {
            p.x = GRAPH_W / 2
            p.y = GRAPH_H / 2
            p.vx = 0
            p.vy = 0
            continue
          }
          p.vx += (GRAPH_W / 2 - p.x) * 0.004
          p.vy += (GRAPH_H / 2 - p.y) * 0.005
          p.vx *= 0.6; p.vy *= 0.6
          p.x = Math.max(54, Math.min(GRAPH_W - 54, p.x + p.vx))
          p.y = Math.max(46, Math.min(GRAPH_H - 46, p.y + p.vy))
        }
      }
      return pos
    }

    function graphEdgePath(a, b, ra = 0, rb = 0) {
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const ux = dx / dist
      const uy = dy / dist
      const sa = { x: a.x + ux * ra, y: a.y + uy * ra }
      const sb = { x: b.x - ux * rb, y: b.y - uy * rb }
      const visibleDist = Math.max(1, Math.hypot(sb.x - sa.x, sb.y - sa.y))
      const bend = Math.min(30, visibleDist * 0.12)
      const mx = (sa.x + sb.x) / 2 - uy * bend
      const my = (sa.y + sb.y) / 2 + ux * bend
      return {
        d: `M ${sa.x.toFixed(1)} ${sa.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${sb.x.toFixed(1)} ${sb.y.toFixed(1)}`,
        lx: (sa.x + 2 * mx + sb.x) / 4,
        ly: (sa.y + 2 * my + sb.y) / 4,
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
          setPositions(graphLayout(withProjectGraph(next)))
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
        if (graph) setPositions(graphLayout(withProjectGraph(graph)))
        setView({ x: 0, y: 0, k: 1 })
        setSelected('')
        setHovered('')
      }

      const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
      const edges = Array.isArray(graph?.edges) ? graph.edges : []
      const displayGraph = withProjectGraph(graph)
      const displayNodes = Array.isArray(displayGraph?.nodes) ? displayGraph.nodes : nodes
      const tabStopId = displayNodes.some((item) => item.id === selected) ? selected : (displayNodes[0]?.id ?? '')
      const nodeStatusText = (node) => {
        const status = node?.status
        const statusPart = status === 'resolved' ? ` · ${t('graph.status.resolved')}` : (status === 'superseded' ? ` · ${t('graph.status.superseded')}` : '')
        return node?.reviewDue ? `${statusPart} · ${t('graph.status.reviewDue')}` : statusPart
      }
      const displayEdges = Array.isArray(displayGraph?.edges) ? displayGraph.edges : edges
      const projectLabel = projectName(workspaceKey) || 'PROJECT'
      const stats = graph?.stats && typeof graph.stats === 'object' ? graph.stats : {}
      const normalizedQuery = query.trim().toLowerCase()
      const matched = new Set(
        normalizedQuery === ''
          ? displayNodes.map((node) => node.id)
          : displayNodes.filter((node) => `${node.title} ${node.kind} ${node.status}`.toLowerCase().includes(normalizedQuery)).map((node) => node.id),
      )
      const focusId = hovered || selected
      const neighbors = new Set()
      if (focusId !== '') {
        neighbors.add(focusId)
        for (const edge of displayEdges) {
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

      // 画布内滚轮直接缩放（保留 Ctrl/⌘ 兼容旧习惯），避免必须按修饰键才发现能放大。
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
      useEffect(() => {
        if (!open || graph === null) return undefined
        const onKey = (event) => {
          const target = event?.target
          const tag = String(target?.tagName ?? '').toLowerCase()
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return
          if (event?.key === '+' || event?.key === '=') { event.preventDefault(); zoomAt(1.16, NaN, NaN) }
          else if (event?.key === '-' || event?.key === '_') { event.preventDefault(); zoomAt(.86, NaN, NaN) }
          else if (event?.key === '0') { event.preventDefault(); resetView() }
          else if (event?.key === '/') {
            const input = event.currentTarget?.querySelector?.('.fm-graph-search-input')
            if (input && typeof input.focus === 'function') { event.preventDefault(); input.focus() }
          }
        }
        const root = svgRef.current?.closest?.('.fm-graph-card')
        root?.addEventListener?.('keydown', onKey)
        return () => root?.removeEventListener?.('keydown', onKey)
      }, [open, graph, resetView, zoomAt])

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
          for (const edge of displayEdges) {
            const sourceNode = displayNodes.find((node) => node.id === edge.source)
            const targetNode = displayNodes.find((node) => node.id === edge.target)
            const a = positions.get(edge.source)
            const b = positions.get(edge.target)
            if (!a || !b) continue
            const isProjectEdge = edge.type === 'project'
            const path = graphEdgePath(a, b, graphNodeRadius(sourceNode), graphNodeRadius(targetNode) + (isProjectEdge ? 0 : 2))
            const dimBySearch = normalizedQuery !== '' && !(matched.has(edge.source) && matched.has(edge.target))
            const dimByFocus = focusId !== '' && edge.source !== focusId && edge.target !== focusId
            const focused = focusId !== '' && (edge.source === focusId || edge.target === focusId)
            edgeElements.push(h('g', {
              key: edge.id,
              className: `fm-graph-edge${edge.type === 'superseded' ? ' is-superseded' : (edge.type === 'reference' ? ' is-reference' : (isProjectEdge ? ' is-project' : ' is-related'))}${focused ? ' is-focused' : ''}${dimBySearch || dimByFocus ? ' is-dim' : ''}`,
            },
            h('path', { d: path.d, 'marker-end': !isProjectEdge && (edge.type === 'superseded' || edge.type === 'reference') ? 'url(#fm-graph-arrow)' : undefined }),
            isProjectEdge ? null : h('text', { x: path.lx, y: path.ly, className: 'fm-graph-edge-label', textAnchor: 'middle' },
              edge.type === 'superseded' ? t('graph.edge.superseded') : (edge.type === 'reference' ? t('graph.edge.reference') : t('graph.edge.related'))),
            ))
          }
          for (const node of displayNodes) {
            const pos = positions.get(node.id)
            if (!pos) continue
            const isProject = node.kind === 'project' || node.isProject === true
            const radius = isProject ? 20 : graphNodeRadius(node)
            const dimBySearch = normalizedQuery !== '' && !matched.has(node.id)
            const dimByFocus = focusId !== '' && !neighbors.has(node.id)
            const isFocus = focusId === node.id
            const kindLabel = isProject ? 'PROJECT' : (node.kind && GRAPH_KIND_KEYS[node.kind] ? t(GRAPH_KIND_KEYS[node.kind]) : t('graph.kind.none'))
            const projectTitle = isProject ? projectLabel : ''
            nodeElements.push(h('g', {
              key: node.id,
              style: { '--fm-graph-i': Math.min(14, nodeElements.length) },
              className: `fm-graph-node${isProject ? ' is-project' : ''}${isFocus ? ' is-focused' : ''}${dimBySearch || dimByFocus ? ' is-dim' : ''}${node.status === 'superseded' ? ' is-superseded' : ''}${node.reviewDue ? ' is-review-due' : ''}`,
              transform: `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`,
              tabIndex: node.id === tabStopId ? 0 : -1,
              role: 'button',
              'aria-label': isProject ? `${projectTitle} · PROJECT` : `${node.title} · ${kindLabel}${nodeStatusText(node)}`,
              'aria-pressed': selected === node.id ? 'true' : undefined,
              onMouseEnter: () => setHovered(node.id),
              onMouseLeave: () => setHovered((current) => current === node.id ? '' : current),
              onFocus: () => setHovered(node.id),
              onBlur: () => setHovered((current) => current === node.id ? '' : current),
              onPointerDown: (event) => beginNodeDrag(event, node),
              onClick: (event) => {
                event.stopPropagation()
                if (movedRef.current) { movedRef.current = false; return }
                // 单击只选中高亮，不在点击瞬间重排/打开详情，避免整个界面抖动。
                setSelected(node.id)
              },
              onDoubleClick: (event) => {
                event.stopPropagation()
                if (!isProject && typeof openEntry === 'function') openEntry(node.title)
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setSelected(node.id)
                  if (!isProject && typeof openEntry === 'function') openEntry(node.title)
                  return
                }
                if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                  event.preventDefault()
                  const all = Array.from(event.currentTarget?.parentNode?.querySelectorAll?.('[role="button"]') ?? [])
                  const at = all.indexOf(event.currentTarget)
                  if (at < 0 || all.length === 0) return
                  const next = event.key === 'Home' ? 0 : (event.key === 'End' ? all.length - 1 : (at + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + all.length) % all.length)
                  if (typeof all[next]?.focus === 'function') all[next].focus()
                }
              },
            },
            h('g', { className: 'fm-graph-node-core', 'aria-hidden': 'true' },
              h('circle', {
                className: 'fm-graph-node-halo',
                r: radius + 6,
              }),
              h('circle', {
                className: 'fm-graph-node-dot',
                r: radius,
                fill: GRAPH_NODE_COLOR,
                stroke: node.status === 'superseded' ? 'var(--dsw-alias-border-l2, rgba(128,128,128,.5))' : (isProject ? 'var(--dsw-alias-bg-base, #fff)' : 'var(--dsw-alias-bg-base, #fff)'),
                strokeWidth: isProject ? 3 : undefined,
                strokeDasharray: node.status === 'superseded' ? '3 3' : undefined,
              }),
              isProject ? h('text', { className: 'fm-graph-node-mark', y: 4, textAnchor: 'middle' }, 'P') : null,
            ),
            h('text', { className: 'fm-graph-node-label', y: radius + 15, textAnchor: 'middle' }, graphTruncate(isProject ? 'PROJECT' : node.title)),
            node.reviewDue || (node.status && node.status !== 'active')
              ? h('text', { className: 'fm-graph-node-badge', y: -radius - 6, textAnchor: 'middle' },
                node.reviewDue ? t('graph.status.reviewDue') : (node.status === 'superseded' ? t('graph.status.superseded') : t('graph.status.resolved')))
              : null,
            h('title', null, isProject ? `${projectTitle} · PROJECT` : `${node.title} · ${kindLabel}${nodeStatusText(node)}`),
            ))
          }
        }

        // 关系图的可视样式是唯一视觉载体，这里补一份文字版给读屏，等价列出每个节点与每条边。
        const titleById = new Map(displayNodes.map((node) => {
          const isProject = node.kind === 'project' || node.isProject === true
          return [node.id, isProject ? (projectLabel || 'PROJECT') : node.title]
        }))
        const kindTextOf = (node) => {
          const isProject = node.kind === 'project' || node.isProject === true
          return isProject ? 'PROJECT' : (node.kind && GRAPH_KIND_KEYS[node.kind] ? t(GRAPH_KIND_KEYS[node.kind]) : t('graph.kind.none'))
        }
        const edgeTextOf = (type) => type === 'superseded' ? t('graph.edge.superseded')
          : (type === 'reference' ? t('graph.edge.reference') : (type === 'project' ? t('graph.edge.project') : t('graph.edge.related')))
        const textList = h('div', { className: 'fm-visually-hidden', role: 'group', 'aria-label': t('graph.a11yTitle') },
          ...displayNodes.map((node) => {
            const isProject = node.kind === 'project' || node.isProject === true
            return h('div', { key: `graph-a11y-n-${node.id}` },
              isProject ? `${titleById.get(node.id)} · PROJECT` : `${node.title} · ${kindTextOf(node)}${nodeStatusText(node)}`)
          }),
          ...displayEdges.map((edge, index) => h('div', { key: `graph-a11y-e-${edge.source}-${edge.target}-${index}` },
            `${titleById.get(edge.source) ?? edge.source} → ${titleById.get(edge.target) ?? edge.target} · ${edgeTextOf(edge.type)}`)))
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
            selected !== '' && selected !== GRAPH_PROJECT_ID && typeof openEntry === 'function'
              ? h('button', {
                type: 'button',
                className: 'fm-btn fm-graph-open-selected',
                onClick: () => {
                  const node = displayNodes.find((item) => item.id === selected)
                  if (node && !(node.kind === 'project' || node.isProject === true)) openEntry(node.title)
                },
              }, t('graph.openSelected'))
              : null,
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
            textList,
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
