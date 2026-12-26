    function LearningDecisions({ data, act, busy, t, uiLocale, onHistory }) {
      const l = (key, fields) => t('learn.' + key, fields)
      const [undo, setUndo] = useState('')
      const { questions, activity, waiting, held, ready, regressions } = data.managed
      const failing = data.cases.filter(c => regressions.includes(c.id))
      const button = (text, onClick, extra = '') => h('button', { type: 'button', disabled: busy, className: 'fm-btn ' + extra, onClick }, text)
      return h('section', { className: 'fm-card fm-learn-decisions' },
        h('div', { className: 'fm-learn-row' },
          h('h3', { className: 'fm-learn-heading' }, h(Icon, { name: 'check', size: 16 }), l('decisions')),
          activity.length > 0 && button(l('historyLink'), onHistory, 'ghost')),
        h('p', { className: 'fm-sub' }, l('smartStats', data.stats)),
        !questions.length && !ready && (data.mode !== 'off' || data.background) && h('div', { className: 'fm-learn-empty' },
          h(Icon, { name: 'shield', size: 16 }), h('strong', null, l('noAction')), h('span', { className: 'fm-sub' }, l('noActionHint'))),
        ...questions.map(question => {
          const name = question.field ? [question.scope, question.field].filter(Boolean).join(' · ') : question.title
          const first = question.options[0].id
          return h('div', { className: 'fm-learn-draft', key: first },
            h('strong', null, l('askValue', { name })),
            h('p', { className: 'fm-sub' }, l('unchanged')),
            h('div', { className: 'fm-learn-inline fm-learn-actions' },
              button(question.old ? l('keepOld', { value: question.old }) : l('neither'),
                () => act('reject', { id: first, resolveSlot: true })),
              ...question.options.map(option => h('button', { type: 'button', key: option.id, className: 'fm-btn on', disabled: busy,
                onClick: () => act('approve', { id: option.id, resolveSlot: true }) }, l('choose', option)))))
        }),
        !!failing.length && h('div', { className: 'fm-learn-tip' }, l('heldChecks'),
          ...failing.map(c => h('div', { key: c.id }, c.query))),
        ready > 0 && h('div', { className: 'fm-learn-actions' }, button(l('ready'), () => act('process'), 'primary')),
        (waiting > 0 || held > 0) && h('p', { className: 'fm-sub' }, l('waiting', { waiting, held })),
        data.stats.overflow > 0 && h('p', { className: 'fm-learn-caution' }, l('overflow', data.stats)),
        !!activity.length && h('details', { key: 'receipts', className: 'fm-learn-fold' },
          h('summary', null, l('receipts')),
          ...activity.map((row, i) => h('div', { key: i, className: 'fm-learn-row fm-learn-receipt' },
            h('div', { className: 'fm-learn-inline' },
              h('span', { className: 'fm-learn-pill' }, l(row.action)),
              h('strong', null, row.title || l('renamed')),
              h('span', { className: 'fm-sub' }, l('decision.' + row.reason))),
            h('div', { className: 'fm-learn-inline' },
              h('time', { className: 'fm-sub' }, formatHistoryTime(row.at, uiLocale)),
              row.undone && h('span', { className: 'fm-sub' }, l('undone')),
              row.canUndo && (undo === row.id
                ? h('div', { className: 'fm-learn-inline' },
                  button(l('cancel'), () => setUndo(''), 'ghost'),
                  button(l('confirmUndo'), async () => { await act('undo', { id: row.id }); setUndo('') }, 'fm-learn-danger'))
                : button(l('undo'), () => setUndo(row.id), 'ghost')))))),
        (data.mode !== 'off' || data.background) && h('details', { key: 'why', className: 'fm-learn-fold' },
          h('summary', null, l('why')),
          h('p', { className: 'fm-sub' }, l('managedFoot')),
          h('p', { className: 'fm-sub' }, l('autoDetails'))))
    }

