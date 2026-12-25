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
      const embedded = props.embedded === true
      return h('div', { className: `${embedded ? 'fm-rules-embed' : 'fm-card fm-anim'} fm-rules-card` },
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

