    // 总控台卡片：通过 c 读取 HubPanel 当前数据与回调。

    /** 项目操作菜单：非模态对话框，支持 Esc 关闭、Tab 焦点循环，关闭后把焦点还给触发按钮。 */
    function HubProjectMenu({ t, open, label, confirming, busy, onClose, onConfirm, onHide, onDelete }) {
      const ref = useRef(null)
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        if (!open) return undefined
        const previous = typeof document !== 'undefined' ? document.activeElement : null
        const focusables = () => {
          const root = ref.current
          if (!root || typeof root.querySelectorAll !== 'function') return []
          return Array.from(root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        }
        const first = focusables()[0]
        if (first && typeof first.focus === 'function') first.focus()
        const onKey = (event) => {
          if (event?.key === 'Escape') {
            event.preventDefault?.()
            event.stopPropagation?.()
            closeRef.current?.()
            return
          }
          if (event?.key !== 'Tab') return
          const list = focusables()
          if (list.length === 0) { event.preventDefault?.(); return }
          const firstEl = list[0]
          const lastEl = list[list.length - 1]
          const active = typeof document !== 'undefined' ? document.activeElement : null
          if (event.shiftKey && active === firstEl) { event.preventDefault?.(); lastEl.focus?.() }
          else if (!event.shiftKey && active === lastEl) { event.preventDefault?.(); firstEl.focus?.() }
        }
        if (typeof document !== 'undefined') document.addEventListener('keydown', onKey, true)
        return () => {
          if (typeof document !== 'undefined') document.removeEventListener('keydown', onKey, true)
          if (previous && typeof previous.focus === 'function') { try { previous.focus() } catch { /* 忽略 */ } }
        }
      }, [open, confirming])
      if (!open) return null
      return h('div', {
        className: 'fm-project-menu',
        role: 'dialog',
        'aria-modal': 'false',
        'aria-label': label,
        ref,
        onClick: (event) => { event?.stopPropagation?.() },
      },
        confirming
          ? h('div', { className: 'fm-project-menu-confirm' },
            h('div', { className: 'fm-project-menu-warn' }, t('hub.deleteConfirmTitle')),
            h('p', { className: 'fm-project-menu-desc' }, t('hub.deleteConfirmDesc')),
            h('div', { className: 'fm-project-menu-actions' },
              h('button', {
                type: 'button',
                className: 'fm-btn ghost',
                disabled: busy,
                onClick: () => onConfirm(false),
              }, t('action.cancel')),
              h('button', {
                type: 'button',
                className: 'fm-btn fm-project-menu-danger',
                disabled: busy,
                onClick: () => { onDelete?.() },
              }, busy ? t('settings.deleting') : t('hub.deleteConfirmAction')),
            ),
          )
          : h('div', { className: 'fm-project-menu-list' },
            h('button', {
              type: 'button',
              className: 'fm-project-menu-item',
              onClick: () => { onHide?.() },
            }, h(Icon, { name: 'eyeOff', size: 13 }), h('span', null,
              h('span', { className: 'fm-project-menu-title' }, t('hub.menuHide')),
              h('span', { className: 'fm-project-menu-sub' }, t('hub.menuHideDesc')),
            )),
            h('button', {
              type: 'button',
              className: 'fm-project-menu-item is-danger',
              onClick: () => { onConfirm(true) },
            }, h(Icon, { name: 'trash', size: 13 }), h('span', null,
              h('span', { className: 'fm-project-menu-title' }, t('hub.menuDelete')),
              h('span', { className: 'fm-project-menu-sub' }, t('hub.menuDeleteDesc')),
            )),
          ),
      )
    }

    function hubAttentionQueue(c) {
      const { queueProjects, hubView, prefsView, updateViewPrefs, t, copiedKey, handleCopy, setOpenIntent, setSelected, issueCodesOf } = c
      if (queueProjects.length === 0 || hubView !== 'projects') return null
      if (Number(prefsView.attentionSnoozeUntil) > Date.now()) return null
      const attentionOpen = prefsView.attentionOpen === true
      const attentionRest = normalizeAttentionRest(prefsView.attentionRest)
      const toggleAttention = () => {
        if (attentionOpen) {
          const days = attentionRest === 'forever' ? 0 : Number(attentionRest)
          const snoozeUntil = Number.isFinite(days) && days > 0 ? Date.now() + days * DAY_MS : 0
          updateViewPrefs({ attentionOpen: false, attentionSnoozeUntil: snoozeUntil })
        } else {
          updateViewPrefs({ attentionOpen: true, attentionSnoozeUntil: 0 })
        }
      }
      const restOptions = [
        ['forever', t('hub.attentionRestForever'), t('hub.attentionRestForever')],
        ...ATTENTION_REST_OPTIONS.filter((value) => value !== 'forever')
          .map((value) => [value, t('hub.attentionRestDayChip', { days: Number(value) }), t('hub.attentionRestDays', { days: Number(value) })]),
      ]
      return h('div', { className: `fm-card fm-queue fm-anim${attentionOpen ? '' : ' is-collapsed'}`, 'data-open': attentionOpen ? 'true' : 'false' },
        h('div', { className: 'fm-card-head fm-queue-head' },
          h('button', {
            type: 'button',
            className: 'fm-queue-toggle',
            'aria-expanded': attentionOpen ? 'true' : 'false',
            'aria-label': t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
            title: t(attentionOpen ? 'hub.attentionCollapse' : 'hub.attentionExpand'),
            onClick: toggleAttention,
          },
            h('span', { className: 'fm-queue-head-text' },
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'alert', size: 14 }), t('hub.attentionTitle'), fmHelpTip(t('hub.attentionHint'))),
            ),
            h('span', { className: 'fm-queue-head-side' },
              h('span', { className: 'fm-badge fm-queue-badge' }, t('hub.attentionBadge', { count: queueProjects.length })),
              h('span', { className: 'fm-queue-caret', 'aria-hidden': 'true' }, h(Icon, { name: 'down', size: 12 })),
            ),
          ),
        ),
        h('div', {
          className: 'fm-queue-collapse',
          'data-open': attentionOpen ? 'true' : 'false',
          'aria-hidden': attentionOpen ? 'false' : 'true',
        },
          h('div', { className: 'fm-queue-collapse-inner' },
            h('div', { className: 'fm-queue-rest' },
              h('span', { className: 'fm-queue-rest-label' }, t('hub.attentionRestLabel')),
              h('div', { className: 'fm-queue-rest-options', role: 'group', 'aria-label': t('hub.attentionRestLabel') },
                ...restOptions.map(([value, label, title]) => h('button', {
                  key: value,
                  type: 'button',
                  className: `fm-queue-rest-chip${attentionRest === value ? ' is-active' : ''}`,
                  'aria-pressed': attentionRest === value ? 'true' : 'false',
                  title,
                  onClick: () => updateViewPrefs({ attentionRest: value }),
                }, label)),
              ),
            ),
            ...queueProjects.map((project) => {
              const path = project.workspace ?? ''
              const codes = issueCodesOf(project)
              const labels = codes.map((code) => healthLabel(t, code)).filter(Boolean)
              const key = `hub-copy-${path}`
              const done = copiedKey === key
              const prefetch = () => prefetchWorkspaceOverview(path)
              return h('div', { className: 'fm-queue-row', key: path },
                h('button', {
                  type: 'button',
                  className: 'fm-queue-main',
                  title: path,
                  onMouseEnter: prefetch,
                  onFocus: prefetch,
                  onPointerDown: prefetch,
                  onClick: () => { setOpenIntent(null); setSelected(path) },
                },
                  h('span', { className: 'fm-queue-name' }, projectName(path) || path, h(Icon, { name: 'chevron', size: 12 })),
                  h('span', { className: 'fm-queue-issues' }, labels.length > 0 ? labels.join(' · ') : t('hub.attentionUnlabeled')),
                ),
                h('button', {
                  type: 'button',
                  className: `fm-btn${done ? ' done' : ''}`,
                  onClick: () => handleCopy(tidyPrompt(t, path, labels), key, 'toast.promptCopied', path),
                }, h(Icon, { name: done ? 'check' : 'copy', size: 13 }), done ? t('action.copied') : t('health.copyPrompt')),
              )
            }),
          ),
        ),
      )
    }

    function hubProjectsCard(c) {
      const { catalog, restoreHidden, hasActiveFilter, sortedProjects, projects, t, prefsView, updateViewPrefs, stateOf, openProject, flashProject, lastOpenedProject, hideWorkspace, issueCodesOf, projectMenu, setProjectMenu, deleteWorkspace, projectBusy } = c
      const hiddenCount = Number.isFinite(catalog?.hiddenCount) ? catalog.hiddenCount : 0
      const projectsOpen = prefsView?.projectsOpen !== false
      const toggleProjects = () => updateViewPrefs({ projectsOpen: !projectsOpen })
      const head = h('div', {
        className: 'fm-card-head fm-fold-head fm-projects-head',
        onClick: (event) => {
          const target = event?.target
          if (target && typeof target.closest === 'function' && target.closest('button,a,input,select,textarea')) return
          toggleProjects()
        },
      },
        h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'layers', size: 14 }), t('hub.projects')),
        h('div', { className: 'fm-hero-actions' },
          hiddenCount > 0
            ? h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-restore-hidden',
              onClick: restoreHidden,
            }, h(Icon, { name: 'refresh', size: 12 }), t('hub.restoreHidden', { count: hiddenCount }))
            : null,
          h('span', { className: 'fm-badge' }, hasActiveFilter
            ? t('hub.showingCount', { shown: sortedProjects.length, total: projects.length })
            : t('hub.projectCount', { count: projects.length })),
          h('button', {
            type: 'button',
            className: `fm-queue-toggle fm-projects-toggle${projectsOpen ? ' is-open' : ''}`,
            'aria-expanded': projectsOpen ? 'true' : 'false',
            'aria-controls': 'fm-projects-body',
            title: t(projectsOpen ? 'hub.collapseProjects' : 'hub.expandProjects'),
            onClick: (event) => { event?.stopPropagation?.(); toggleProjects() },
          }, h(Icon, { name: 'chevron', size: 13 })),
        ),
      )
      if (projects.length === 0) {
        return h('div', { className: 'fm-card fm-anim' }, head,
          h('div', { className: 'fm-empty' },
            ...panelEmptyVisual('inbox', 'empty'),
            h('div', { className: 'fm-empty-title' }, t('hub.empty')),
            h('div', { className: 'fm-empty-hint' }, t('hub.emptyHint')),
          ),
        )
      }
      const stateOptions = [
        ['all', t('hub.filterAll')],
        ['attention', t('hub.filterAttention')],
        ['ready', t('hub.filterReady')],
        ['missing', t('hub.filterMissing')],
        ['disabled', t('hub.filterDisabled')],
        ['other', t('hub.filterOther')],
      ]
      const sortOptions = [
        ['default', t('hub.sortDefault')],
        ['recent', t('hub.sortRecent')],
        ['attention', t('hub.sortAttention')],
        ['name', t('hub.sortName')],
      ]
      const toolbar = projects.length > 1 || hasActiveFilter
        ? h('div', { className: 'fm-toolbar' },
          h('div', { className: 'fm-filter' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              id: 'fm-hub-search',
              type: 'text',
              className: 'fm-input',
              value: prefsView.query,
              placeholder: t('hub.filterPlaceholder'),
              'aria-label': t('hub.filterPlaceholder'),
              onChange: (event) => updateViewPrefs({ query: String(event?.target?.value ?? '') }),
              onKeyDown: (event) => {
                if (event?.key !== 'Escape') return
                if (prefsView.query !== '') {
                  event.preventDefault()
                  updateViewPrefs({ query: '' })
                } else if (typeof event?.currentTarget?.blur === 'function') {
                  event.currentTarget.blur()
                }
              },
            }),
            prefsView.query !== ''
              ? h('button', {
                type: 'button',
                className: 'fm-filter-clear',
                title: t('hub.clearFilters'),
                'aria-label': t('hub.clearFilters'),
                onClick: () => updateViewPrefs({ query: '' }),
              }, h(Icon, { name: 'close', size: 12 }))
              : null,
          ),
          h(SelectMenu, { t,
            id: 'filter',
            label: t('hub.filterLabel'),
            value: prefsView.filter,
            options: stateOptions,
            onChange: (next) => updateViewPrefs({ filter: String(next ?? 'all') }),
          }),
          h(SelectMenu, { t,
            id: 'sort',
            label: t('hub.sortLabel'),
            value: prefsView.sort,
            options: sortOptions,
            onChange: (next) => updateViewPrefs({ sort: String(next ?? 'default') }),
          }),
          hasActiveFilter
            ? h('button', {
              type: 'button',
              className: 'fm-btn ghost fm-hub-clear',
              title: t('hub.clearFilters'),
              onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
            }, h(Icon, { name: 'close', size: 11 }), t('hub.clearFilters'))
            : null,
        )
        : null
      if (sortedProjects.length === 0) {
        return h('div', { className: 'fm-card fm-anim' }, head, toolbar,
          h('div', { className: 'fm-empty' },
            ...panelEmptyVisual('search', 'missing'),
            h('div', { className: 'fm-empty-title' }, t('hub.noMatch')),
            h('div', { className: 'fm-empty-hint' }, t('hub.noMatchHint')),
            h('button', {
              type: 'button',
              className: 'fm-btn ghost',
              onClick: () => updateViewPrefs({ query: '', filter: 'all' }),
            }, t('hub.clearFilters')),
          ),
        )
      }
      return h('div', { className: 'fm-card fm-anim fm-projects-card', 'data-collapsed': projectsOpen ? 'false' : 'true' }, head,
        h('div', {
          className: 'fm-queue-collapse fm-projects-collapse',
          'data-open': projectsOpen ? 'true' : 'false',
          'aria-hidden': projectsOpen ? 'false' : 'true',
          id: 'fm-projects-body',
        },
        h('div', { className: 'fm-queue-collapse-inner' }, toolbar,
        h('div', { className: 'fm-projects-grid' },
          ...sortedProjects.map((project, index) => {
            const path = project.workspace ?? ''
            const rowState = stateOf(project)
            const projectDisabled = project.projectSettings?.enabled === false
            const projectScene = project.projectSettings?.scene ?? 'standard'
            const sceneLabel = projectScene === 'dev' ? t('settings.sceneDev')
              : projectScene === 'chat' ? t('settings.sceneChat')
                : projectScene === 'design' ? t('settings.sceneDesign')
                  : projectScene === 'custom' ? t('settings.sceneCustom')
                    : t('settings.sceneStandard')
            const updated = project.updatedAt > 0 ? formatTime(project.updatedAt) : ''
            const issueCodes = issueCodesOf(project)
            const issueLabels = issueCodes.map((code) => healthLabel(t, code))
            const issueText = issueLabels.length > 0
              ? `${t('hub.issuePrefix')}${issueLabels.slice(0, 2).join(t('common.listSep'))}${issueLabels.length > 2 ? '…' : ''}`
              : ''
            const isCurrent = path !== '' && path === lastOpenedProject
            const isFlashing = path !== '' && path === flashProject
            return h('div', {
              key: path || String(index),
              className: `fm-project-shell${isCurrent ? ' is-current' : ''}${isFlashing ? ' is-flashing' : ''}`,
              'data-current': isCurrent ? 'true' : undefined,
              style: { '--fm-i': Math.min(index, 12) },
            },
            h('button', {
              type: 'button',
              className: 'fm-item fm-project',
              'data-state': rowState,
              title: path,
              onMouseEnter: () => prefetchWorkspaceOverview(path),
              onFocus: () => prefetchWorkspaceOverview(path),
              onPointerDown: () => prefetchWorkspaceOverview(path),
              onClick: () => openProject(path),
            },
            h('span', { className: 'fm-item-row' },
              h('span', { className: 'fm-item-main' },
                h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-item-title' }, projectName(path) || path),
                h('span', { className: 'fm-badge fm-badge-state' }, t(STATES[rowState] ?? 'state.missing')),
                projectDisabled ? h('span', { className: 'fm-badge fm-badge-off' }, t('hub.disabledBadge')) : null,
              ),
              h('span', { className: 'fm-item-side' },
                rowState === 'attention' ? h('span', { className: 'fm-project-open' }, t('action.open')) : null,
                h('span', { className: 'fm-item-arrow' }, h(Icon, { name: 'chevron', size: 13 })),
              ),
            ),
            h('span', { className: 'fm-project-path', title: path }, path),
            h('span', { className: 'fm-project-meta' },
              issueText !== ''
                ? h('span', { className: 'fm-project-issue' }, issueText)
                : null,
              h('span', null, t('hub.projectEntries', { count: project.entries ?? 0 })),
              h('span', null, t('hub.projectChars', { count: project.chars ?? 0 })),
              projectScene !== 'standard' && projectScene !== 'general' ? h('span', null, t('hub.projectScene', { scene: sceneLabel })) : null,
              updated === ''
                ? null
                : h('span', null, updated),
            ),
            ),
            (() => {
              const menuOpen = projectMenu && projectMenu.path === path
              const confirming = menuOpen && projectMenu.confirm === true
              return h('div', {
                className: `fm-project-actions${menuOpen ? ' is-open' : ''}`,
                onPointerDown: (event) => { event?.stopPropagation?.() },
              },
              h('button', {
                type: 'button',
                className: 'fm-project-remove',
                title: t('hub.removeHint'),
                'aria-label': `${t('hub.removeProject')} ${projectName(path) || path}`,
                'aria-haspopup': 'dialog',
                'aria-expanded': menuOpen ? 'true' : 'false',
                onClick: (event) => {
                  event?.stopPropagation?.()
                  event?.preventDefault?.()
                  setProjectMenu(menuOpen ? null : { path, confirm: false })
                },
              }, h(Icon, { name: menuOpen ? 'close' : 'more', size: 12 })),
              h(HubProjectMenu, {
                open: menuOpen,
                t,
                label: `${t('hub.removeProject')} ${projectName(path) || path}`,
                confirming,
                busy: projectBusy,
                onClose: () => setProjectMenu(null),
                onConfirm: (next) => setProjectMenu(next ? { path, confirm: true } : { path, confirm: false }),
                onHide: () => { setProjectMenu(null); void hideWorkspace(path) },
                onDelete: () => { void deleteWorkspace(path) },
              }),
              )
            })(),
          )
          }),
        ),
        ),
      )
      )
    }
