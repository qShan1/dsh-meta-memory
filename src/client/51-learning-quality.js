    function LearningQuality({ data, t, uiLocale, busy, act, seed, onSeed }) {
      const q = data.quality
      const [query, setQuery] = useState('')
      const [title, setTitle] = useState('')
      const [contains, setContains] = useState('')
      const [negative, setNegative] = useState(false)
      const [editing, setEditing] = useState('')
      const form = useRef(null)
      const l = (key, args) => t('learn.' + key, args)
      const time = n => formatHistoryTime(n, uiLocale)
      const rate = (a, b) => b > 0 ? a + ' / ' + b : '—'
      useEffect(() => {
        if (!seed || !form.current) return
        setEditing('')
        setQuery('')
        setTitle(seed)
        setContains('')
        setNegative(false)
        form.current.open = true
        form.current.querySelector('input')?.focus()
        onSeed('')
      }, [seed, onSeed])
      function startEdit(c) {
        setEditing(c?.id || '')
        setQuery(c?.query || '')
        setTitle(c?.title || '')
        setContains(c?.contains || '')
        setNegative(c?.negative || false)
        if (form.current && c) {
          form.current.open = true
          form.current.querySelector('input')?.focus()
        }
      }
      if (!q) return null
      const recent = data.runs.slice().reverse()
      const last = recent[0]
      const checkText = r => l('delta', { compared: r.compared, up: r.improved.length, down: r.regressed.length })
      const submit = async e => {
        e.preventDefault()
        if (!query.trim() || (!negative && !title.trim())) return
        const result = await act(editing ? 'editCase' : 'addCase', { id: editing || undefined, case: { query, negative, title: negative ? '' : title, contains: negative ? '' : contains } })
        if (result) {
          startEdit(null)
        }
      }
      const stat = (name, value) => h('div', { className: 'fm-learn-stat', key: name },
        h('span', null, l(name)), h('strong', null, value))
      const input = (name, value, setter, extra) => h('label', { className: 'fm-learn-field', key: name },
        h('span', null, l(name)), h('input', { value, onChange: e => setter(e.target.value), placeholder: l(name),
          autoComplete: 'off', 'aria-label': l(name), ...extra }))
      return h('section', { className: 'fm-card fm-learn-quality' },
        h('div', { className: 'fm-learn-row' },
          h('h3', { className: 'fm-learn-heading' }, h(Icon, { name: 'shield', size: 16 }), l('quality')),
          h('button', { type: 'button', className: 'fm-btn', disabled: busy, onClick: () => act('evaluate') }, l('test'))),
        h('p', { className: 'fm-sub' }, l('qualityHint')),
        h('div', { className: 'fm-learn-stats' },
          stat('top1', rate(q.top1, q.positive)), stat('hit', rate(q.hit, q.positive)),
          stat('fp', rate(q.falsePositive, q.negative)), stat('mean', q.total ? q.meanChars : '—')),
        h('p', { className: 'fm-sub' }, l('health', q.indicators)),
        q.delivery.attempts > 0 && h('p', { className: 'fm-sub' }, l('delivery', q.delivery)),
        q.total === 0 && h('p', { className: 'fm-learn-tip' }, l('sample')),
        h('details', { className: 'fm-learn-fold', ref: form, open: !q.total ? true : undefined },
          h('summary', null, l(editing ? 'editCase' : 'newCheck')),
          editing && h('p', { className: 'fm-sub' }, l('editHint')),
          h('form', { className: 'fm-learn-form', onSubmit: submit },
            input('query', query, setQuery, { required: true, minLength: 2, maxLength: 300, placeholder: l('queryExample') }),
            h('label', { className: 'fm-learn-check' }, h('input', { type: 'checkbox', checked: negative,
              onChange: e => setNegative(e.target.checked) }), l('negative')),
            !negative && h('div', { className: 'fm-learn-cols' },
              input('expected', title, setTitle, { list: 'fm-learn-titles', required: true, maxLength: 200 }),
              input('contains', contains, setContains, { maxLength: 120 })),
            h('datalist', { id: 'fm-learn-titles' }, ...data.titles.map((s, i) => h('option', { key: i, value: s }))),
            h('div', { className: 'fm-learn-inline' },
              h('button', { type: 'submit', className: 'fm-btn primary', disabled: busy || query.trim().length < 2 || !negative && !title.trim() }, l('addCase')),
              editing && h('button', { type: 'button', className: 'fm-btn', disabled: busy, onClick: () => startEdit(null) }, l('cancel'))))),
        !!q.total && h('div', { className: 'fm-learn-checks' },
          h('div', { className: 'fm-learn-row' }, h('strong', null, l('checks', { n: q.total })),
            h('span', { className: 'fm-sub' }, l('rate', q))),
          ...data.cases.map((c, i) => {
            const r = q.results[i]
            return h('div', { key: c.id, className: 'fm-learn-case' },
              h('span', { className: 'fm-learn-pill' + (r.passed ? ' pass' : ' warn') }, l(r.passed ? 'pass' : 'failed')),
              h('div', { className: 'fm-grow' }, h('strong', null, c.query),
                h('p', { className: 'fm-sub' }, c.negative ? l('abstain') : [c.title, c.contains].filter(Boolean).join(' · ')),
                h('p', { className: 'fm-sub' }, l('result'), '  ', r.titles.join(' · ') || l('noRecall'))),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, title: l('editCase'),
                'aria-label': l('editCase') + ' ' + c.query, onClick: () => startEdit(c) }, h(Icon, { name: 'edit', size: 15 })),
              h('button', { type: 'button', className: 'fm-btn ghost', disabled: busy, title: l('deleteCase'),
                'aria-label': l('deleteCase') + ' ' + c.query, onClick: async () => { if (await act('removeCase', { id: c.id }) && editing === c.id) startEdit(null) } }, h(Icon, { name: 'trash', size: 15 })))
          })),
        last && h('details', { className: 'fm-learn-fold' },
          h('summary', null, l('history', { n: recent.length }), h('span', { className: 'fm-sub' }, checkText(last))),
          h('p', { className: 'fm-sub' }, l('historyHint')),
          ...recent.map((r, i) => h('div', { key: i, className: 'fm-learn-run' },
            h('time', null, time(r.at)),
            h('div', { className: 'fm-learn-meter', 'aria-hidden': true },
              h('span', { style: { width: (r.total ? 100 * r.passed / r.total : 0) + '%' } })),
            h('strong', null, rate(r.passed, r.total)),
            h('span', { className: 'fm-sub' }, checkText(r))))),
        h('details', { className: 'fm-learn-fold' },
          h('summary', null, l('retention')),
          h('p', { className: 'fm-sub' }, l('cohortHint')),
          ...q.retention.map(r => h('p', { className: 'fm-sub', key: r.days }, l('cohort', r)))))
    }

