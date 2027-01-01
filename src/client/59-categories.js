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
          if (payload === null || typeof payload !== 'object' || !(payload.type === 'write-end' && payload.ok === true || payload.type === 'learning-end' && payload.changed === true)) return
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
          if (timerRef.current !== null) {
            clearTimeout(timerRef.current)
            timerRef.current = null
          }
          try { source?.close?.() } catch { /* 忽略 */ }
        }
      }, [buildParams, workspace, onWrite])
      return h('div', { className: 'fm-card fm-anim fm-flow-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('overview.categories'), fmHelpTip(t('overview.categoriesHint'))),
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
          ...groups.map((group, index) => {
            // 分类模板包：按组内条目的实际分类（kind）统计出主色调与符号分布，未知类型归入 other。
            const kindCounts = new Map()
            for (const section of Array.isArray(group.sections) ? group.sections : []) {
              const kind = String(section?.kind ?? '').trim().toLowerCase()
              const id = MEMORY_KIND_ORDER.includes(kind) ? kind : 'other'
              kindCounts.set(id, (kindCounts.get(id) ?? 0) + 1)
            }
            const dominant = MEMORY_KIND_ORDER.slice().sort((a, b) => (kindCounts.get(b) ?? 0) - (kindCounts.get(a) ?? 0))[0]
            const toneKind = (kindCounts.get(dominant) ?? 0) > 0 ? dominant : 'other'
            const toneMeta = memoryKindMeta(toneKind === 'other' ? '' : toneKind)
            const kindChips = kindCounts.size > 1
              ? [...MEMORY_KIND_ORDER, 'other']
                .filter((id) => (kindCounts.get(id) ?? 0) > 0)
                .map((id) => {
                  const meta = memoryKindMeta(id === 'other' ? '' : id)
                  return h('span', {
                    key: `kind-${id}`,
                    className: 'fm-cat-kind',
                    'data-kind': id,
                    title: `${t(meta.key)} · ${kindCounts.get(id)}`,
                    style: { '--fm-kind-tone': meta.tone },
                  }, h('span', { className: 'fm-kind-symbol', 'aria-hidden': 'true' }, meta.symbol), h('span', { className: 'fm-cat-kind-count' }, String(kindCounts.get(id))))
                })
              : []
            return h('button', {
              key: group.id,
              type: 'button',
              role: 'listitem',
              className: 'fm-cat fm-cat-node',
              'data-cat': group.id,
              'data-tone': String(index % 6),
              'data-kind': toneKind,
              style: { '--fm-cat-i': String(index % 6), '--fm-kind-tone': toneMeta.tone },
              onClick: () => onOpenCategory(group.id),
            },
            h('span', { className: 'fm-cat-top' },
              h('span', { className: 'fm-cat-icon' }, h(Icon, { name: group.icon, size: 15 })),
              h('span', { className: 'fm-cat-arrow', 'aria-hidden': 'true' }, h(Icon, { name: 'chevron', size: 12 })),
            ),
            h('span', { className: 'fm-cat-body' },
              h('span', { className: 'fm-cat-name' }, t(group.key)),
              h('span', { className: 'fm-cat-count' }, t('dir.groupCount', { count: group.sections.length })),
              kindChips.length > 0 ? h('span', { className: 'fm-cat-kinds' }, ...kindChips) : null,
              h('span', { className: 'fm-cat-titles' }, group.sections.slice(0, 3).map((section) => section.title).join(' · ')),
            ),
            )
          }),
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
          h('div', { className: 'fm-set-label' }, t('settings.deleteMemory'), fmHelpTip(t('settings.deleteMemoryHint'))),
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

