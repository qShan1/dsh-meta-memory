    // 单项目面板的标签页与详情渲染：通过 c 读取 Panel 当前状态与回调，避免嵌套大函数。
    // 条目元信息编辑器的未保存状态登记处：详情卡关闭按钮据此先触发“继续编辑 / 放弃”。
    let detailLeaveGuard = null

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

    function panelHealthCard(c, extras = {}) {
      const { overview, healthCodes, reviewIssues, t, workspace, handleCopy, copiedKey, withParams, load, selectTab, setWorkspaceTrust, trustBusy } = c
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (overview === null) return null
      const conflicts = Array.isArray(overview.review?.conflicts) ? overview.review.conflicts : []
      const conflictNotes = Array.isArray(overview.conflictNotes) ? overview.conflictNotes : []
      const quarantineBad = Array.isArray(overview.quarantine?.items) ? overview.quarantine.items : []
      const quarantineStored = Array.isArray(overview.quarantine?.stored) ? overview.quarantine.stored : []
      const ledger = overview.recallLedger !== null && typeof overview.recallLedger === 'object' ? overview.recallLedger : null
      const ledgerTotal = Number(ledger?.total) || 0
      const ledgerTop = Array.isArray(ledger?.topTitles) ? ledger.topTitles : []
      const quarantineAction = async (payload) => {
        try {
          await request(`${API}/memory-quarantine${typeof withParams === 'function' ? withParams({}) : ''}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (typeof load === 'function') load(true, false)
        } catch { /* 失败时保留当前界面，等待用户重试 */ }
      }
      const status = overview.status !== null && typeof overview.status === 'object' ? overview.status : {}
      const risks = []
      if (status.enabled === false || status.inject === false) risks.push(t('health.risk.injectOff'))
      if (status.tools === false) risks.push(t('health.risk.toolsOff'))
      if (overview.projectSettings?.enabled === false) risks.push(t('health.risk.projectOff'))
      const labels = [...new Set(healthCodes)].map((code) => {
        const item = reviewIssues.find((issue) => issue?.code === code)
        return healthLabel(t, code, item?.label ?? '')
      })
      const issueTotal = labels.length + risks.length + conflicts.length
      // 不展示主观分数，只用问题项数量映射状态色和一句人话摘要。
      const tone = issueTotal === 0 ? 'good' : (issueTotal <= 2 ? 'warn' : 'bad')
      const stateLabel = tone === 'good' ? t('health.stateGood') : (tone === 'warn' ? t('health.stateWarn') : t('health.stateBad'))
      const freshness = extras.freshness ?? null
      const goMaintenance = () => {
        if (typeof selectTab !== 'function') return
        selectTab('settings')
        try {
          setTimeout(() => {
            const target = typeof document !== 'undefined' ? document.getElementById('fm-set-tidy') : null
            if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 140)
        } catch { /* 滚动失败不影响切页 */ }
      }
      const summaryTitle = issueTotal > 0 ? t('health.attention', { count: issueTotal }) : t('overview.healthGood')
      const summarySub = issueTotal > 0 ? t('overview.healthSummarySub') : t('overview.healthHealthyHint')
      const actionItems = [
        ...labels.map((label) => t('health.actionItem', { label })),
        ...(conflicts.length > 0 ? [t('health.actionConflict', { count: conflicts.length })] : []),
        ...risks,
      ].slice(0, 3)
      const trustNotice = overview.workspaceTrusted === false
        ? h('div', { className: 'fm-trust-notice', role: 'status' },
          h('span', { className: 'fm-trust-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield', size: 15 })),
          h('div', { className: 'fm-trust-copy' },
            h('strong', null, t('trust.untrustedTitle')),
            h('span', null, t('trust.untrustedHint')),
          ),
          h('button', {
            type: 'button',
            className: 'fm-btn primary',
            disabled: trustBusy,
            onClick: () => { if (typeof setWorkspaceTrust === 'function') setWorkspaceTrust(true) },
          }, trustBusy ? t('trust.working') : t('trust.enable')),
        )
        : h('div', { className: 'fm-trust-notice is-trusted', role: 'status' },
          h('span', { className: 'fm-trust-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield', size: 13 })),
          h('span', { className: 'fm-trust-copy' }, t('trust.trustedHint')),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost fm-trust-action',
            disabled: trustBusy,
            onClick: () => { if (typeof setWorkspaceTrust === 'function') setWorkspaceTrust(false) },
          }, trustBusy ? t('trust.working') : t('trust.disable')),
        )
      const feedbackNode = overview.usageFeedback !== null && typeof overview.usageFeedback === 'object'
        ? h(FeedbackHeatmapCard, { key: 'usageFeedback', t, data: overview.usageFeedback })
        : null
      const ledgerNode = ledgerTotal > 0
        ? h('div', { className: 'fm-health-risks fm-recall-ledger' },
          h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'clock', size: 12 }), t('ledger.title')),
          h('div', { className: 'fm-health-hint' }, t('ledger.summary', { total: ledgerTotal, hit: Number(ledger.hit) || 0, avg: Number(ledger.usedAvg) || 0 })),
          ledger.trend && ledger.persisted === true
            ? h('div', { className: 'fm-health-hint' }, t('ledger.trend', { d7: Number(ledger.trend?.d7?.total) || 0, d30: Number(ledger.trend?.d30?.total) || 0 }))
            : null,
          ledgerTop.length > 0 ? h('div', { className: 'fm-quarantine-row' },
            ...ledgerTop.map((item, index) => h('span', { key: `ledger-${item.title}-${index}`, className: 'fm-badge' }, `${item.title} ×${item.count}`)),
          ) : null,
        )
        : null
      const ledgerStatsNode = overview.ledger !== null && typeof overview.ledger === 'object'
        ? h(LedgerStatsCard, { key: 'ledgerStats', t, ledger: overview.ledger })
        : null
      const lowerNodes = []
      lowerNodes.push(h(MergePreviewLauncher, {
        key: 'mergePreview',
        t,
        buildParams: typeof withParams === 'function' ? withParams : () => '',
        revision: overview.revision,
        onApplied: () => { if (typeof load === 'function') load(true, false) },
        onRefresh: () => { if (typeof load === 'function') load(true, false) },
      }))
      if (conflicts.length > 0 || conflictNotes.length > 0) {
        lowerNodes.push(h(ConflictPanel, {
          key: 'conflicts',
          t,
          conflicts,
          conflictNotes,
          revision: overview.revision,
          buildParams: typeof withParams === 'function' ? withParams : () => '',
          onResolved: () => { if (typeof load === 'function') load(true, false) },
        }))
      }
      if (overview.tidyReport !== null && typeof overview.tidyReport === 'object') {
        lowerNodes.push(h(TidyReportCard, {
          key: 'tidyReport',
          t,
          report: overview.tidyReport,
          buildParams: typeof withParams === 'function' ? withParams : () => '',
          onChanged: () => { if (typeof load === 'function') load(true, false) },
        }))
      }
      const postWriteNode = overview.postWriteCheck !== null && typeof overview.postWriteCheck === 'object'
        ? h(PostWriteCheckCard, {
          key: 'postWriteCheck',
          t,
          data: overview.postWriteCheck,
          buildParams: typeof withParams === 'function' ? withParams : () => '',
          onChanged: () => { if (typeof load === 'function') load(true, false) },
        })
        : null
      return h('div', { className: 'fm-card fm-anim fm-health-card fm-hf-card', 'data-tone': tone },
        trustNotice,
        h('div', { className: 'fm-card-head fm-hf-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'shield', size: 14 }), t('overview.healthTitle'), fmHelpTip(t('overview.healthSub'))),
          ),
          h('span', { className: `fm-badge fm-hf-badge is-${tone}` }, summaryTitle),
        ),
        h('div', { className: `fm-hf-grid${freshness ? '' : ' is-solo'}` },
          h('div', { className: 'fm-hf-health' },
            h('div', { className: 'fm-hf-overview' },
              h('div', {
                className: `fm-hf-emblem is-${tone}`,
                role: 'img',
                'aria-label': `${t('overview.healthTitle')} · ${stateLabel}`,
              },
              h('span', { className: 'fm-hf-emblem-halo', 'aria-hidden': 'true' }),
              h('span', { className: 'fm-hf-emblem-icon', 'aria-hidden': 'true' },
                h(Icon, { name: tone === 'good' ? 'check' : 'alert', size: 24 }),
              ),
              h('span', { className: 'fm-hf-emblem-cap' }, stateLabel),
              ),
              h('div', { className: 'fm-hf-summary' },
                h('div', { className: 'fm-hf-summary-title' }, summaryTitle),
                h('div', { className: 'fm-hf-summary-sub' }, summarySub),
                h('button', { type: 'button', className: 'fm-hf-link', onClick: goMaintenance }, t('overview.healthGoTidy'), h(Icon, { name: 'chevron', size: 11 })),
                h('div', { className: 'fm-hf-disclaimer' }, t('overview.healthDisclaimer')),
              ),
            ),
            labels.length > 0
              ? h('div', { className: 'fm-health-issues' },
                ...labels.map((label, index) => h('button', {
                  key: `${label}-${index}`,
                  type: 'button',
                  className: 'fm-health-issue',
                  onClick: goMaintenance,
                }, h(Icon, { name: 'alert', size: 12 }), h('span', null, label), h(Icon, { name: 'chevron', size: 11 }))),
              )
              : null,
            risks.length > 0
              ? h('div', { className: 'fm-health-risks' },
                h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'alert', size: 12 }), t('health.riskTitle')),
                h('ul', { className: 'fm-health-list fm-risk-list' }, ...risks.map((risk, index) => h('li', { key: `${risk}-${index}` }, risk))),
              )
              : null,
            quarantineBad.length > 0 || quarantineStored.length > 0
              ? h('div', { className: 'fm-health-risks fm-quarantine' },
                h('div', { className: 'fm-health-subtitle' }, h(Icon, { name: 'shield', size: 12 }), t('quarantine.title'), fmHelpTip(t('quarantine.hint'))),
                ...quarantineBad.slice(0, 6).map((item, index) => h('div', { key: `q-${item.title}-${index}`, className: 'fm-quarantine-row' },
                  h('span', { className: 'fm-quarantine-name' }, item.title),
                  h('span', { className: 'fm-badge' }, item.label ?? item.reason ?? ''),
                  h('button', { type: 'button', className: 'fm-btn ghost fm-preset-tool', onClick: () => quarantineAction({ action: 'quarantine', title: item.title }) }, t('quarantine.quarantine')),
                )),
                ...quarantineStored.slice(0, 6).map((item) => h('div', { key: `qs-${item.id}`, className: 'fm-quarantine-row' },
                  h('span', { className: 'fm-quarantine-name' }, item.title),
                  h('span', { className: 'fm-badge' }, item.label ?? item.reason ?? ''),
                  h('button', { type: 'button', className: 'fm-btn ghost fm-preset-tool', onClick: () => quarantineAction({ action: 'restore', id: item.id }) }, t('quarantine.restore')),
                )),
              )
              : null,
            postWriteNode,
            actionItems.length > 0
              ? h('div', { className: 'fm-health-next' },
                h('div', { className: 'fm-health-subtitle' }, t('health.actionTitle', { count: actionItems.length })),
                h('ol', { className: 'fm-health-next-list' },
                  ...actionItems.map((item, index) => h('li', { key: `next-${index}` }, item)),
                ),
              )
              : null,
            h('div', { className: 'fm-health-actions' },
              copyButton('healthPrompt', t('health.copyPrompt'), '', () => handleCopy(
                tidyPrompt(t, overview.workspace ?? workspace, labels, overview.projectSettings?.memoryStyle), 'healthPrompt', 'toast.promptCopied',
              ), 'primary'),
            ),
            h('div', { className: 'fm-hf-copy-meta' },
              h('div', { className: 'fm-recipient' },
                h(Icon, { name: 'send', size: 13 }),
                h('span', null, t('health.recipient')),
              ),
              fmHelpTip(`${t('health.copyHint')} ${t('health.attentionHint')}`),
            ),
          ),
          h('div', { className: 'fm-hf-fresh fm-hf-side' },
            freshness,
            feedbackNode,
            ledgerNode,
            ledgerStatsNode,
          ),
        ),
        lowerNodes.length > 0
          ? h('div', { className: 'fm-hf-lower' }, ...lowerNodes)
          : null,
      )
    }

    function panelOverviewTab(c) {
      const { overview, t, tree, prefs, copiedKey, workspace, resolvedWorkspaceRef, withParams, handleCopy, load, refreshQuiet, selectTab, openSection, setCatFilter, setDirQuery, setTreeView, firstLoad, groups, sections } = c
      const statCard = (opts) => panelStatCard(opts, firstLoad)
      const emptyState = panelEmptyState
      const missingGuide = () => panelMissingGuide(c)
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
        statCard({ index: 0, icon: 'layers', label: t('status.entries'), value: tree.entries, sub: t('overview.statEntriesSub', { count: groups.length }) }),
        statCard({ index: 1, icon: 'text', label: t('status.chars'), value: tree.chars, sub: t('overview.statCharsSub') }),
        statCard({ index: 2, icon: 'list', label: t('status.lines'), value: tree.totalLines, sub: t('overview.statLinesSub') }),
        statCard({
          index: 3,
          icon: 'clock',
          label: t('status.updatedAt'),
          value: tree.exists ? (formatTime(tree.updatedAt) || t('time.never')) : t('time.never'),
          sub: t('overview.statUpdatedSub'),
          small: true,
          title: updatedTitle,
        }),
      )
      const ps = overview.projectSettings && typeof overview.projectSettings === 'object' ? overview.projectSettings : {}
      const decayEnabled = ps.decayEnabled !== false
      const tidyRaw = Number(ps.tidyReminderDays)
      const tidyDays = Number.isFinite(tidyRaw) && tidyRaw >= 0 ? tidyRaw : 10
      const fallbackUpdated = Number.isFinite(tree.updatedAt) ? tree.updatedAt : 0
      const now = Date.now()
      const decayItems = sections.map((section) => {
        const base = Number(section?.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
        const age = base > 0 ? Math.max(0, Math.floor((now - base) / 86400000)) : 0
        return { title: String(section?.title ?? '').trim() || '—', age, kind: section?.kind ?? '', retention: Number.isFinite(section?.retention) ? section.retention : null }
      })
      const ages = decayItems.map((item) => item.age)
      const freshItems = decayItems.filter((item) => item.age < 14)
      const fadingItems = decayItems.filter((item) => item.age >= 14 && item.age < 45)
      const dormantItems = decayItems.filter((item) => item.age >= 45)
      const latestAge = ages.length > 0 ? Math.min(...ages) : 0
      const decayOverdue = tidyDays > 0 && ages.length > 0 && latestAge >= tidyDays
      const openOutline = (title, all = true) => {
        if (all) setCatFilter('all')
        setDirQuery('')
        if (typeof setTreeView === 'function') setTreeView('list')
        selectTab('tree')
        openSection(title)
      }
      const openDecayItem = (title) => {
        openOutline(title)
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
      const healthBlock = panelHealthCard(c, { freshness: decayBar })
      const openRecentItem = (title) => {
        openOutline(title)
      }
      const recentSections = sections
        .filter((section) => Number(section?.updatedAt) > 0)
        .slice()
        .sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt))
        .slice(0, 5)
      const recentCard = h('div', { key: 'recentRules', className: 'fm-card fm-anim fm-cr-card' },
        h('div', { className: 'fm-card-head' },
          h('div', null,
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'clock', size: 14 }), t('overview.recentTitle'), fmHelpTip(t('overview.recentSub'))),
          ),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: () => { setCatFilter('all'); setDirQuery(''); if (typeof setTreeView === 'function') setTreeView('list'); selectTab('tree') },
          }, t('overview.recentAll'), h(Icon, { name: 'chevron', size: 12 })),
        ),
        h('div', { className: 'fm-cr-split' },
          h('div', { className: 'fm-recent-pane' },
            recentSections.length > 0
              ? h('div', { className: 'fm-recent-list' },
                ...recentSections.map((section, index) => {
                  const base = Number(section.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
                  const age = base > 0 ? Math.max(0, Math.floor((Date.now() - base) / 86400000)) : 0
                  const lines = Number.isFinite(section.lines) ? section.lines : null
                  return h('button', {
                    key: `${section.title}-${index}`,
                    type: 'button',
                    className: 'fm-recent-item',
                    title: section.title,
                    onClick: () => openRecentItem(section.title),
                  },
                  h('span', { className: `fm-recent-dot${index === 0 ? ' is-new' : ''}`, 'aria-hidden': 'true' }),
                  h('span', { className: 'fm-recent-body' },
                    h('span', { className: 'fm-recent-title' }, section.title),
                    h('span', { className: 'fm-recent-meta' },
                      lines !== null ? t('detail.lines', { count: lines }) : '',
                    ),
                  ),
                  h('span', { className: 'fm-recent-age' }, age === 0 ? t('overview.itemToday') : t('overview.itemAge', { days: age })),
                  )
                }),
              )
              : h('div', { className: 'fm-recent-empty' }, t('overview.recentEmpty')),
          ),
          h(RulesCard, { key: 'rules', embedded: true, t, scope: 'project', rules: overview.rules ?? {}, buildParams: withParams, onSaved: refreshQuiet }),
        ),
      )
      if (!tree.exists && sections.length === 0) {
        return wrapOverview(statsBar, disabledNotice, missingGuide())
      }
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
      const openCategory = (id) => {
        setCatFilter(id)
        setDirQuery('')
        if (typeof setTreeView === 'function') setTreeView('list')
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
        h(InjectionPreviewCard, { key: 'inject', t, buildParams: withParams }),
        categoryFlow,
        recentCard,
      )
    }

    function panelHandoffTab(c) {
      const { overview, tree, t, status, workspace, copiedKey, handleCopy } = c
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
      const handoffPath = typeof overview.workspace === 'string' && overview.workspace !== '' ? overview.workspace : (workspace || '')
      return h('div', { className: 'fm-main fm-anim' },
        note,
        h('div', { className: 'fm-card fm-handoff-card' },
          h('div', { className: 'fm-card-head' },
            h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'book', size: 14 }), (overview.file ?? 'PROJECT_MEMORY.md') + ' · ' + t('tab.handoff')),
            copyButton('handoff', t('detail.copy'), '', () => handleCopy(handoff, 'handoff', 'toast.detailCopied'), 'ghost'),
          ),
          h('pre', { className: 'fm-pre' }, handoff),
          handoffPath !== ''
            ? h('div', { className: 'fm-path-box fm-handoff-path' },
              h(Icon, { name: 'file', size: 12 }),
              h('span', { className: 'fm-path-text', title: handoffPath }, handoffPath),
              copyButton('handoffPath', copiedKey === 'handoffPath' ? t('action.copied') : t('action.copy'), '', () => handleCopy(handoffPath, 'handoffPath', 'toast.pathCopied'), 'ghost fm-path-copy'),
            )
            : null,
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
      const { tree, sections, groups, t, activeCat, dirQuery, setDirQuery, setCatFilter, filteredGroups, detail, openSection, overview, workspace, copiedKey, handleCopy, collapsedMap, setCollapsed, hasDirFilter, matchedCount, withParams, refreshQuiet } = c
      const emptyState = panelEmptyState
      const missingGuide = () => panelMissingGuide(c)
      const treePath = overview?.workspace || workspace || ''
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (tree.unreadable) return h('div', { className: 'fm-card fm-anim' }, emptyState('alert', t('state.error'), t('error.unreadable')))
      if (sections.length === 0) return missingGuide()
      const chips = [
        { id: 'all', name: t('cat.all'), count: sections.length },
        ...groups.map((group) => ({ id: group.id, name: t(group.key), count: group.sections.length })),
      ]
      const { fullText, setFullText, scope, setScopeFilter, scopes, searching, page } = c
      const filterBar = h('div', { style: { position: 'relative', zIndex: 6 } },
        h('div', { className: 'fm-search-mode' },
          h('button', {
            type: 'button', className: 'fm-chip' + (fullText ? ' on' : ''),
            'aria-pressed': fullText, onClick: () => setFullText((value) => !value),
          }, t('dir.full')),
          scopes.length ? h(SelectMenu, { t,
            id: 'dir-scope', value: scope, label: t('dir.scope'), onChange: setScopeFilter,
            options: [['', t('dir.scope')], ...scopes.map((value) => [value, value])],
          }) : null,
        ),
        h('div', { className: 'fm-filter', style: { marginBottom: '8px' } },
          h(Icon, { name: 'search', size: 13 }),
          h('input', {
            id: 'fm-dir-search',
            type: 'text',
            className: 'fm-input',
            value: dirQuery ?? '',
            placeholder: t(fullText ? 'dir.fullHint' : 'dir.filterPlaceholder'),
            'aria-label': t(fullText ? 'dir.fullHint' : 'dir.filterPlaceholder'),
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
        searching ? h('div', { className: 'fm-search-note', role: 'status' },
          !page ? t('dir.wait') : (page.failed ? t('dir.failed') : [
            t('dir.stats', {
              count: page.result?.explanation?.matched ?? 0, excluded: page.result?.explanation?.excluded ?? 0,
            }),
            Number(page.result?.explanation?.matched ?? 0) > Number(page.result?.explanation?.returned ?? 0)
              ? ` · ${t('dir.statsMore', { count: Number(page.result.explanation.matched) - Number(page.result.explanation.returned ?? 0) })}`
              : '',
            (() => {
              const totalTokens = (Array.isArray(page.result?.items) ? page.result.items : [])
                .reduce((sum, item) => sum + (Number.isFinite(Number(item?.tokens)) ? Number(item.tokens) : 0), 0)
              return totalTokens > 0 ? ` · ${t('dir.tokensTotal', { tokens: totalTokens })}` : ''
            })(),
            ['fallback', 'error', 'failed'].includes(page.result?.explanation?.retrieval?.semantic?.status)
              ? ` · ${t('dir.degraded')}`
              : '',
          ])) : h('div', { className: 'fm-chips', role: 'tablist', 'aria-label': t('tab.tree') },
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
      if (searching && (!page || page.failed)) {
        body = null
      } else if (filteredGroups.length === 0) {
        body = h('div', { className: 'fm-empty' },
          ...panelEmptyVisual('search', 'missing'),
          h('div', { className: 'fm-empty-title' }, t('dir.noMatch')),
          h('div', { className: 'fm-empty-hint' }, t('dir.noMatchHint')),
          h('button', {
            type: 'button',
            className: 'fm-btn ghost',
            onClick: () => { setCatFilter('all'); setDirQuery(''); setScopeFilter('') },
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
              h('div', {
                key: 'group-body',
                className: 'fm-group-body',
                'data-open': isCollapsed ? 'false' : 'true',
                'aria-hidden': isCollapsed ? 'true' : 'false',
              }, h('div', { className: 'fm-group-body-inner' },
                h('div', { className: 'fm-group-items' },
                  ...group.sections.map((section) => {
                    const index = counter
                    counter += 1
                    const titleHit = searchQ !== '' && String(section.title ?? '').toLowerCase().includes(searchQ)
                    const previewHit = searchQ !== '' && String(section.preview ?? '').toLowerCase().includes(searchQ)
                    const hitKey = titleHit && previewHit ? 'overview.hitBoth' : (titleHit ? 'overview.hitTitle' : (previewHit ? 'overview.hitPreview' : ''))
                    const ageBase = Number(section.updatedAt) > 0 ? Number(section.updatedAt) : fallbackUpdated
                    const ageDays = decayOn && ageBase > 0 ? Math.max(0, Math.floor((Date.now() - ageBase) / 86400000)) : 0
                    const status = section.status || (section.superseded ? 'superseded' : 'active')
                    const inactive = status !== 'active'
                    return h('button', {
                      key: `${section.title}-${index}`,
                      type: 'button',
                      className: `fm-item${detail?.title === section.title ? ' on' : ''}${status === 'superseded' ? ' is-superseded' : (status === 'resolved' ? ' is-resolved' : (section.reviewDue ? ' is-review-due' : ''))}`,
                      title: searching && section.excerptOnly ? t('dir.openFull') : undefined,
                      style: { '--fm-i': Math.min(index, 12) },
                      tabIndex: isCollapsed ? -1 : 0,
                      onClick: () => openSection(section.title),
                    },
                    h('span', { className: 'fm-item-row' },
                      h('span', { className: 'fm-item-main' },
                        (() => {
                          const kindMeta = memoryKindMeta(section.kind)
                          return h('span', { className: 'fm-item-kind', 'data-kind': kindMeta.other ? 'other' : String(section.kind || '').toLowerCase(), title: t(kindMeta.key), style: { '--fm-kind-tone': kindMeta.tone } },
                            h('span', { className: 'fm-kind-symbol', 'aria-hidden': 'true' }, kindMeta.symbol))
                        })(),
                        h('span', { className: 'fm-item-title' }, highlightText(section.title, dirQuery)),
                      ),
                      h('span', { className: 'fm-item-side' },
                        hitKey !== '' ? h('span', { className: 'fm-hit-reason', title: t(hitKey) }, t(hitKey)) : null,
                        section.source && !['manual', 'legacy', 'meta'].includes(section.source)
                          ? h('span', { className: 'fm-item-chip fm-item-source', 'data-source': section.source, title: t('detail.provenance') }, t(`detail.source.${section.source}`))
                          : null,
                        section.mastery ? (() => {
                          const masteryMeta = memoryMasteryMeta(section.mastery)
                          return h('span', { className: `fm-item-chip fm-item-mastery is-${masteryMeta.key}`, 'data-mastery': masteryMeta.key, title: t('detail.mastery'), style: { '--fm-mastery-tone': masteryMeta.tone } },
                            h('span', { className: 'fm-mastery-symbol', 'aria-hidden': 'true' }, masteryMeta.symbol), t(masteryMeta.labelKey))
                        })() : null,
                        status === 'superseded'
                          ? h('span', { className: 'fm-item-chip is-superseded', title: section.supersededBy ? `${t('detail.supersededBy')}: ${section.supersededBy}` : t('detail.supersededHint') }, t('detail.superseded'))
                          : (status === 'resolved'
                            ? h('span', { className: 'fm-item-chip is-resolved', title: t('detail.statusHint') }, t('detail.resolved'))
                            : (section.reviewDue
                              ? h('span', { className: 'fm-item-chip is-review', title: t('detail.reviewAtHint') }, t('detail.reviewDue'))
                              : (section.autoRecallMuted
                                ? h('span', { className: 'fm-item-chip is-muted', title: t('detail.autoRecallHint') }, t('detail.autoRecall'))
                                : null))),
                        ageDays >= 14 && !inactive && !section.reviewDue ? h('span', { className: 'fm-item-age' }, t('overview.itemAge', { days: ageDays })) : null,
                        h('span', { className: 'fm-badge' }, t('detail.lines', { count: section.lines })),
                        h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
                      ),
                    ),
                    section.preview ? h('span', { className: 'fm-excerpt' }, highlightText(section.preview, dirQuery)) : null,
                    searching || section.appliesTo ? h('span', { className: 'fm-search-source', title: section.reason || section.file },
                      [section.appliesTo, searching ? 'BM25 · ' + section.score : '', searching && Number(section.tokens) > 0 ? t('dir.tokens', { tokens: Math.round(Number(section.tokens)) }) : ''].filter(Boolean).join('  /  '),
                      searching ? h('span', { style: { display: 'block' } }, [section.file, t('dir.openFull')].filter(Boolean).join(' · ')) : null) : null,
                    )
                  }),
                ),
              )),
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
      const treeEmpty = filteredGroups.length === 0 && hasDirFilter
      const listCard = h('div', { className: 'fm-card fm-anim fm-tree-card' },
        treeEmpty
          ? null
          : h('div', { className: 'fm-tree-watermark', 'aria-hidden': 'true' },
            h(BotFace, { state: 'idle', size: 240, variant: 'watermark', follow: false }),
          ),
        h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('tab.tree')),
          h('div', { className: 'fm-outline-head-side' },
            h(MemoryImportLauncher, {
              t,
              buildParams: typeof withParams === 'function' ? withParams : () => '',
              onImported: typeof refreshQuiet === 'function' ? refreshQuiet : undefined,
            }),
            !searching && sections.length > 1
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
        treePath !== ''
          ? h('div', { className: 'fm-path-box fm-tree-path' },
            h(Icon, { name: 'file', size: 12 }),
            h('span', { className: 'fm-path-text', title: treePath }, treePath),
            copyButton('treePath', copiedKey === 'treePath' ? t('action.copied') : t('action.copy'), '', () => handleCopy(treePath, 'treePath', 'toast.pathCopied'), 'ghost fm-path-copy'),
          )
          : null,
        filterBar,
        body,
      )
      return listCard
    }

    function DetailMetaEditor(c) {
      const { detail, overview, sections, t, metaBusy, projectSettingsBusy, saveDetailMeta, setDetailAutoRecall, openSection, withParams, load, closeDetail } = c
      const [forgetConfirm, setForgetConfirm] = useState(false)
      const [forgetBusy, setForgetBusy] = useState(false)
      const [forgetError, setForgetError] = useState('')
      const [leaveConfirm, setLeaveConfirm] = useState(false)
      const forgetEntry = async () => {
        if (forgetBusy) return
        setForgetBusy(true)
        setForgetError('')
        try {
          const data = await request(`${API}/memory-forget${typeof withParams === 'function' ? withParams({}) : ''}`, 15000, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: detail.title, expectedRevision: detail.revision }),
          })
          if (!data?.ok) throw new Error(data?.message || t('detail.forgetError'))
          setForgetConfirm(false)
          if (typeof closeDetail === 'function') closeDetail()
          if (typeof load === 'function') load(true, false)
        } catch (error) {
          setForgetError(error?.message || t('detail.forgetError'))
        } finally {
          setForgetBusy(false)
        }
      }
      const savedReviewAt = typeof detail.reviewAt === 'string' ? detail.reviewAt : ''
      const savedOccurredAt = typeof detail.occurredAt === 'string' ? detail.occurredAt : ''
      const writtenAt = typeof detail.writtenAt === 'string' ? detail.writtenAt : ''
      const savedSupersededBy = typeof detail.supersededBy === 'string' ? detail.supersededBy : ''
      const savedStatus = detail.status === 'resolved' || detail.status === 'superseded'
        ? detail.status
        : (savedSupersededBy !== '' ? 'superseded' : 'active')
      const savedMastery = ['new', 'learning', 'mastered'].includes(detail.mastery) ? detail.mastery : ''
      const [reviewAt, setReviewAt] = useState(savedReviewAt)
      const [occurredAt, setOccurredAt] = useState(savedOccurredAt)
      const [supersededBy, setSupersededBy] = useState(savedSupersededBy)
      const [status, setStatus] = useState(savedStatus)
      const [mastery, setMastery] = useState(savedMastery)
      useEffect(() => {
        setReviewAt(savedReviewAt)
        setOccurredAt(savedOccurredAt)
        setSupersededBy(savedSupersededBy)
        setStatus(savedStatus)
        setMastery(savedMastery)
        setLeaveConfirm(false)
      }, [detail.title, detail.revision, savedReviewAt, savedOccurredAt, savedSupersededBy, savedStatus, savedMastery])
      const mutedTitles = Array.isArray(overview?.projectSettings?.autoRecallMutedTitles) ? overview.projectSettings.autoRecallMutedTitles : []
      const muted = mutedTitles.includes(detail.title)
      const dirty = reviewAt !== savedReviewAt || occurredAt !== savedOccurredAt || supersededBy !== savedSupersededBy || status !== savedStatus || mastery !== savedMastery
      detailLeaveGuard = dirty ? { confirm: () => setLeaveConfirm(true) } : null
      useEffect(() => {
        if (!dirty) return undefined
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const warn = (event) => {
          if (typeof event?.preventDefault === 'function') event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
      }, [dirty])
      useEffect(() => () => { detailLeaveGuard = null }, [])
      const choices = (Array.isArray(sections) ? sections : [])
        .filter((item) => item && item.title !== detail.title && !/^(接手|handoff)$/i.test(item.title))
      const related = Array.isArray(detail.related) ? detail.related : []
      const tags = []
      if (detail.kind) {
        const kindMeta = memoryKindMeta(detail.kind)
        tags.push(h('span', { key: 'tag-kind', className: 'fm-badge fm-kind-badge', 'data-kind': kindMeta.other ? 'other' : String(detail.kind).toLowerCase(), style: { '--fm-kind-tone': kindMeta.tone } },
          h('span', { className: 'fm-kind-symbol', 'aria-hidden': 'true' }, kindMeta.symbol), t(kindMeta.key)))
      }
      if (savedMastery !== '') {
        const masteryMeta = memoryMasteryMeta(savedMastery)
        tags.push(h('span', { key: 'tag-mastery', className: `fm-badge fm-mastery-badge is-${masteryMeta.key}`, 'data-mastery': masteryMeta.key, style: { '--fm-mastery-tone': masteryMeta.tone } },
          h('span', { className: 'fm-mastery-symbol', 'aria-hidden': 'true' }, masteryMeta.symbol), t(masteryMeta.labelKey)))
      }
      if (detail.appliesTo) tags.push(h('span', { key: 'tag-applies', className: 'fm-badge' }, detail.appliesTo))
      if (detail.reviewAt) tags.push(h('span', { key: 'tag-review', className: `fm-badge${detail.reviewDue ? ' is-warn' : ''}` }, `${t('detail.reviewAt')} ${detail.reviewAt}`))
      if (detail.occurredAt) tags.push(h('span', { key: 'tag-occurred', className: 'fm-badge' }, `${t('detail.occurredAt')} ${detail.occurredAt}`))
      if (writtenAt) tags.push(h('span', { key: 'tag-written', className: 'fm-badge', title: t('detail.writtenHint') }, `${t('detail.writtenAt')} ${writtenAt}`))
      if (savedStatus === 'resolved') tags.push(h('span', { key: 'tag-resolved', className: 'fm-badge' }, t('detail.resolved')))
      if (savedStatus === 'superseded') tags.push(h('span', { key: 'tag-superseded', className: 'fm-badge is-warn', title: detail.supersededBy || '' }, t('detail.superseded')))
      if (detail.supersededBy) tags.push(h('span', { key: 'tag-superseded-by', className: 'fm-badge is-warn', title: detail.supersededBy }, `${t('detail.supersededBy')} · ${detail.supersededBy}`))
      const provenance = detail.provenance !== null && typeof detail.provenance === 'object' ? detail.provenance : null
      const provenanceSource = provenance && typeof provenance.source === 'string' ? provenance.source : ''
      const provenanceHistory = provenance && Array.isArray(provenance.history) ? provenance.history.slice().reverse() : []
      const provenanceTime = (ms) => {
        const n = Number(ms)
        if (!Number.isFinite(n) || n <= 0) return ''
        try { return new Date(n).toLocaleString() } catch { return '' }
      }
      return h('div', { className: 'fm-detail-meta' },
        h('div', { className: 'fm-detail-meta-head' },
          h(Icon, { name: 'settings', size: 13 }),
          h('span', { className: 'fm-set-label' }, t('detail.metaTitle')),
        ),
        tags.length > 0 ? h('div', { className: 'fm-meta fm-detail-tags' }, ...tags) : null,
        h('div', { className: 'fm-detail-provenance' },
          h('div', { className: 'fm-detail-meta-head' },
            h(Icon, { name: 'book', size: 13 }),
            h('span', { className: 'fm-set-label' }, t('detail.provenance')),
          ),
          provenance === null
            ? h('div', { className: 'fm-set-hint' }, t('detail.provenanceEmpty'))
            : [
              h('div', { key: 'prov-summary', className: 'fm-prov-summary' },
                provenanceSource !== ''
                  ? h('span', { className: 'fm-badge fm-prov-source', 'data-source': provenanceSource }, t(`detail.source.${provenanceSource}`))
                  : null,
                provenance.sourceName ? h('span', { className: 'fm-prov-time' }, t('detail.provenanceFrom', { name: provenance.sourceName })) : null,
                provenance.revoked === true ? h('span', { className: 'fm-badge is-warn' }, t('detail.provenanceRevoked')) : null,
                provenance.createdAt > 0 ? h('span', { className: 'fm-prov-time' }, t('detail.provenanceCreated', { time: provenanceTime(provenance.createdAt) })) : null,
                provenance.updatedAt > 0 ? h('span', { className: 'fm-prov-time' }, t('detail.provenanceUpdated', { time: provenanceTime(provenance.updatedAt) })) : null,
              ),
              provenanceHistory.length > 0
                ? h('details', { key: 'prov-history', className: 'fm-prov-history' },
                  h('summary', null, t('detail.provenanceHistory', { count: provenanceHistory.length })),
                  h('ol', { className: 'fm-prov-list' },
                    ...provenanceHistory.map((event, index) => h('li', { key: `prov-${index}`, className: 'fm-prov-event', 'data-action': event.action || '' },
                      h('span', { className: 'fm-prov-event-main' },
                        h('span', { className: 'fm-prov-event-action' }, t(`detail.action.${event.action}`)),
                        ' · ',
                        t(`detail.source.${event.source}`),
                      ),
                      h('span', { className: 'fm-prov-event-meta' },
                        [provenanceTime(event.at), Number(event.lines) > 0 ? t('detail.lines', { count: event.lines }) : ''].filter(Boolean).join(' · '),
                      ),
                    )),
                  ),
                  provenanceHistory.length >= 12 ? h('div', { className: 'fm-set-hint' }, t('detail.provenanceMore')) : null,
                )
                : null,
            ],
        ),
        h('div', { className: 'fm-detail-meta-grid' },
          h('label', { className: 'fm-detail-field' },
            h('span', { className: 'fm-set-label' }, t('detail.status')),
            h('select', {
              className: 'fm-select',
              value: status,
              disabled: metaBusy,
              'aria-label': t('detail.status'),
              onChange: (event) => {
                const next = event.target.value
                setStatus(next)
                if (next !== 'superseded') setSupersededBy('')
              },
            },
              h('option', { value: 'active' }, t('detail.statusActive')),
              h('option', { value: 'resolved' }, t('detail.statusResolved')),
              h('option', { value: 'superseded' }, t('detail.statusSuperseded')),
            ),
            fmHelpTip(t('detail.statusHint')),
          ),
          h('label', { className: 'fm-detail-field' },
            h('span', { className: 'fm-set-label' }, t('detail.mastery'), fmHelpTip(t('detail.masteryHint'))),
            h('select', {
              className: 'fm-select fm-detail-mastery',
              value: mastery,
              disabled: metaBusy,
              'aria-label': t('detail.mastery'),
              onChange: (event) => setMastery(['new', 'learning', 'mastered'].includes(event.target.value) ? event.target.value : ''),
            },
              h('option', { value: '' }, t('detail.masteryNone')),
              h('option', { value: 'new' }, t('detail.mastery.new')),
              h('option', { value: 'learning' }, t('detail.mastery.learning')),
              h('option', { value: 'mastered' }, t('detail.mastery.mastered')),
            ),
          ),
          h('label', { className: 'fm-detail-field' },
            h('span', { className: 'fm-set-label' }, t('detail.occurredAt'), fmHelpTip(t('detail.occurredHint'))),
            h('div', { className: 'fm-detail-date-row' },
              h('input', {
                type: 'date',
                className: 'fm-input',
                value: occurredAt,
                disabled: metaBusy,
                'aria-label': t('detail.occurredAt'),
                onChange: (event) => setOccurredAt(event.target.value),
              }),
              occurredAt !== '' ? h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: metaBusy,
                onClick: () => setOccurredAt(''),
              }, t('detail.clear')) : null,
            ),
          ),
          h('label', { className: 'fm-detail-field' },
            h('span', { className: 'fm-set-label' }, t('detail.reviewAt'), fmHelpTip(t('detail.reviewAtHint'))),
            h('div', { className: 'fm-detail-date-row' },
              h('input', {
                type: 'date',
                className: 'fm-input',
                value: reviewAt,
                disabled: metaBusy,
                'aria-label': t('detail.reviewAt'),
                onChange: (event) => setReviewAt(event.target.value),
              }),
              reviewAt !== '' ? h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: metaBusy,
                onClick: () => setReviewAt(''),
              }, t('detail.clear')) : null,
            ),
          ),
          h('label', { className: 'fm-detail-field' },
            h('span', { className: 'fm-set-label' }, t('detail.supersededBy'), fmHelpTip(t('detail.supersededHint'))),
            h('select', {
              className: 'fm-select',
              value: supersededBy,
              disabled: metaBusy,
              'aria-label': t('detail.supersededBy'),
              onChange: (event) => setSupersededBy(event.target.value),
            },
              h('option', { value: '' }, t('detail.supersededNone')),
              ...(!choices.some((item) => item.title === supersededBy) && supersededBy
                ? [h('option', { key: 'superseded-current', value: supersededBy }, supersededBy)]
                : []),
              ...choices.map((item) => h('option', {
                key: `superseded-${item.title}`,
                value: item.title,
                disabled: Boolean(item.supersededBy),
              }, item.title)),
            ),
        ),
        ),
        !detail.kind ? h('div', { className: 'fm-set-hint' }, t('detail.metaKindHint')) : null,
        h('div', { className: 'fm-detail-meta-actions' },
          leaveConfirm
            ? h('div', { className: 'fm-unsaved-confirm', role: 'alertdialog', 'aria-label': t('unsaved.title') },
              h('span', { className: 'fm-unsaved-confirm-text' }, t('unsaved.title')),
              h('div', { className: 'fm-unsaved-confirm-actions' },
                h('button', { type: 'button', className: 'fm-btn ghost fm-unsaved-keep', onClick: () => setLeaveConfirm(false) }, t('unsaved.keep')),
                h('button', {
                  type: 'button',
                  className: 'fm-btn danger fm-unsaved-discard',
                  onClick: () => {
                    setLeaveConfirm(false)
                    detailLeaveGuard = null
                    if (typeof closeDetail === 'function') closeDetail()
                  },
                }, t('unsaved.discard')),
              ),
            )
            : null,
          h('button', {
            type: 'button',
            className: 'fm-btn',
            disabled: metaBusy || !dirty,
            onClick: () => { if (dirty && !metaBusy) saveDetailMeta({ reviewAt, occurredAt, supersededBy, status, mastery }) },
          }, metaBusy ? t('detail.saving') : t('detail.saveMeta')),
          forgetConfirm
            ? h('button', { type: 'button', className: 'fm-btn danger', disabled: forgetBusy, onClick: forgetEntry }, forgetBusy ? t('detail.forgetting') : t('detail.forgetConfirm'))
            : h('button', { type: 'button', className: 'fm-btn ghost danger', disabled: forgetBusy, onClick: () => { setForgetError(''); setForgetConfirm(true) } }, t('detail.forget')),
          fmHelpTip(t('detail.forgetHint')),
          forgetConfirm
            ? h('button', { type: 'button', className: 'fm-btn ghost', disabled: forgetBusy, onClick: () => setForgetConfirm(false) }, t('action.cancel'))
            : null,
        ),
        forgetError !== '' ? h('div', { className: 'fm-error', role: 'alert' }, h(Icon, { name: 'alert', size: 13 }), h('span', { className: 'fm-error-text' }, forgetError)) : null,
        h('div', { className: 'fm-set-row fm-detail-auto-recall' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('detail.autoRecall'), fmHelpTip(t('detail.autoRecallHint'))),
          ),
          h('button', {
            type: 'button',
            role: 'switch',
            className: 'fm-switch',
            disabled: projectSettingsBusy,
            'aria-label': t('detail.autoRecall'),
            'aria-checked': String(!muted),
            onClick: () => setDetailAutoRecall(muted),
          }),
        ),
        h('div', { className: 'fm-related' },
          h('div', { className: 'fm-detail-meta-head' },
            h(Icon, { name: 'search', size: 13 }),
            h('span', { className: 'fm-set-label' }, t('detail.related')),
          ),
          related.length === 0
            ? h('div', { className: 'fm-set-hint' }, t('detail.relatedEmpty'))
            : h('div', { className: 'fm-related-list' },
              ...related.map((item, index) => h('button', {
                key: `related-${index}-${item.title}`,
                type: 'button',
                className: 'fm-related-item',
                onClick: () => openSection(item.title),
              },
                h('span', { className: 'fm-related-title' }, item.title),
                item.excerpt ? h('span', { className: 'fm-related-excerpt' }, item.excerpt) : null,
                h('span', { className: 'fm-related-meta' }, [
                  item.appliesTo,
                  typeof item.score === 'number' ? t('detail.relatedScore', { score: item.score }) : '',
                ].filter(Boolean).join(' · ')),
              )),
            ),
        ),
      )
    }

    function panelDetailCard(c) {
      const { detail, overview, t, closeDetail, handleCopy, copiedKey } = c
      const emptyState = panelEmptyState
      const copyButton = (key, label, _promptKey, onClick, extraClass = '') => panelCopyButton(c, key, label, onClick, extraClass)
      if (detail === null) {
        return h('div', { className: 'fm-card' }, emptyState('list', t('tab.tree'), t('outline.hint')))
      }
      // 有未保存的元信息修改时，关闭详情不直接丢掉草稿，先由编辑器弹出“继续编辑 / 放弃”。
      const requestCloseDetail = () => {
        if (detailLeaveGuard !== null && typeof detailLeaveGuard.confirm === 'function') { detailLeaveGuard.confirm(); return }
        if (typeof closeDetail === 'function') closeDetail()
      }
      const handoff = /^(接手|handoff)$/i.test(detail.title)
      const locked = (overview?.projectSettings?.protectedTitles ?? []).some(name => name === detail.title ||
        (/^(接手|handoff)$/i.test(name) && /^(接手|handoff)$/i.test(detail.title)))
      const muted = (overview?.projectSettings?.autoRecallMutedTitles ?? []).includes(detail.title)
      const pinned = !handoff && (overview?.projectSettings?.pinnedTitles ?? []).includes(detail.title)
      return h('div', { className: 'fm-card fm-detail fm-anim', key: `detail-${detail.title}` },
        h('div', { className: 'fm-card-head' },
          h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'file', size: 14 }), h('span', { className: 'fm-detail-title' }, detail.title)),
          h('div', { className: 'fm-detail-actions' },
            h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-detail-back',
              title: t('detail.close'),
              onClick: requestCloseDetail,
            }, h(Icon, { name: 'back', size: 13 }), t('tab.tree')),
            copyButton(`detail-${detail.title}`, t('detail.copy'), '', () => handleCopy(detail.content, `detail-${detail.title}`, 'toast.detailCopied'), 'ghost'),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              title: t('detail.close'),
              'aria-label': t('detail.close'),
              onClick: requestCloseDetail,
            }, h(Icon, { name: 'close', size: 13 })),
          ),
        ),
        h('div', { className: 'fm-meta' },
          h('span', null, t('detail.file') + ' ' + (detail.file || overview?.file || 'PROJECT_MEMORY.md')),
          h('span', null, t('detail.lines', { count: detail.lines })),
          h('span', null, t('detail.chars', { count: detail.chars })),
          detail.updatedAt > 0 ? h('span', null, t('detail.updated', { time: new Date(detail.updatedAt).toLocaleDateString() })) : null,
          detail.superseded ? h('span', { className: 'fm-badge is-warn' }, t('detail.superseded')) : null,
          detail.status === 'resolved' ? h('span', { className: 'fm-badge' }, t('detail.resolved')) : null,
          !detail.superseded && detail.status !== 'resolved' && detail.reviewDue ? h('span', { className: 'fm-badge is-warn' }, t('detail.reviewDue')) : null,
          muted ? h('span', { className: 'fm-badge' }, t('detail.autoRecallOff')) : null,
          pinned ? h('span', { className: 'fm-badge is-warn' }, t('detail.pinned')) : null,
        ),
        h('pre', { className: 'fm-pre' }, detail.content),
        !handoff && detail.revision ? h(DetailMetaEditor, c) : null,
        detail.revision ? h('div', { className: 'fm-set-row' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('protection.title'), fmHelpTip(t('protection.hint'))),
          ),
          h('button', {
            type: 'button', role: 'switch', className: 'fm-switch',
            disabled: c.projectSettingsBusy, 'aria-label': t('protection.title'), 'aria-checked': String(locked),
            onClick: () => c.saveProjectSettings({ entryProtection: { title: detail.title, revision: detail.revision, locked: !locked } }),
          })) : null,
        !handoff && detail.revision ? h('div', { className: 'fm-set-row' },
          h('div', { className: 'fm-set-info' },
            h('div', { className: 'fm-set-label' }, t('pinned.title'), fmHelpTip(t('pinned.hint'))),
          ),
          h('button', {
            type: 'button', role: 'switch', className: 'fm-switch',
            disabled: c.projectSettingsBusy, 'aria-label': t('pinned.title'), 'aria-checked': String(pinned),
            onClick: () => c.saveProjectSettings({ entryPin: { title: detail.title, revision: detail.revision, pinned: !pinned } }),
          })) : null,
      )
    }
