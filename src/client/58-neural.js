    /** 神经流：只读展示项目 → 分类泳道，点击即可跳转项目概览或对应目录分类。 */
    function NeuralFlowView(props) {
      const t = props.t
      const projects = Array.isArray(props.projects) ? props.projects : []
      const loading = props.loading === true
      const animated = props.animated !== false
      const onOpenProject = typeof props.onOpenProject === 'function' ? props.onOpenProject : () => {}
      const onOpenCategory = typeof props.onOpenCategory === 'function' ? props.onOpenCategory : () => {}
      if (loading) {
        return h('div', { className: 'fm-main fm-anim' },
          h('div', { className: 'fm-card fm-anim' },
            h('div', { className: 'fm-skeleton block' }),
            h('div', { className: 'fm-skel-lines' },
              h('span', { className: 'fm-skeleton', style: { width: '72%' } }),
              h('span', { className: 'fm-skeleton', style: { width: '58%' } }),
            ),
          ),
        )
      }
      if (projects.length === 0) {
        return h('div', { className: 'fm-main fm-anim' },
          h('div', { className: 'fm-card' }, h('div', { className: 'fm-empty' },
            h('div', { className: 'fm-empty-icon' }, h(Icon, { name: 'flow', size: 18 })),
            h('div', { className: 'fm-empty-title' }, t('hub.empty')),
            h('div', { className: 'fm-empty-hint' }, t('hub.emptyHint')),
          )),
        )
      }
      const lanes = projects.map((project) => {
        const sections = Array.isArray(project.sections) ? project.sections : []
        return { project, groups: groupedSections(sections) }
      })
      const totalGroups = lanes.reduce((sum, lane) => sum + lane.groups.length, 0)
      const totalEntries = projects.reduce((sum, project) => sum + (Number.isFinite(project.entries) ? project.entries : 0), 0)
      return h('div', { className: 'fm-main fm-anim' },
        h('div', { className: 'fm-card fm-anim fm-neural-board' },
          h('div', { className: 'fm-card-head' },
            h('div', null,
              h('h3', { className: 'fm-card-title' }, h(Icon, { name: 'flow', size: 14 }), t('hub.neuralTitle')),
              h('p', { className: 'fm-card-sub' }, t('hub.neuralHint')),
            ),
            h('span', { className: 'fm-badge' }, t('hub.projectCount', { count: projects.length })),
          ),
          h('div', { className: 'fm-neural-summary' },
            h('span', null, h('strong', null, projects.length), ` ${t('hub.projects')}`),
            h('span', null, h('strong', null, totalGroups), ` ${t('overview.categories')}`),
            h('span', null, h('strong', null, totalEntries), ` ${t('status.entries')}`),
          ),
          ...lanes.map(({ project, groups }) => {
            const path = project.workspace ?? ''
            const name = projectName(path) || path
            const exists = project.exists === true
            return h('div', { className: 'fm-neural-lane', key: path },
              h('button', {
                type: 'button',
                className: 'fm-neural-src',
                title: `${t('hub.neuralOpenProject')} · ${path}`,
                onClick: () => onOpenProject(path),
              },
              h('span', { className: 'fm-neural-src-top' },
                h('span', { className: 'fm-orb', 'aria-hidden': 'true' }),
                h('span', { className: 'fm-neural-src-name' }, name),
                h('span', { className: 'fm-badge' }, t('hub.projectEntries', { count: project.entries ?? 0 })),
              ),
              h('span', { className: 'fm-neural-src-meta' }, exists ? path : `${path} · ${t('hub.filterMissing')}`),
              ),
              h('div', { className: 'fm-neural-track' },
                groups.length > 0
                  ? h('div', { className: 'fm-cat-flow fm-neural-flow', 'data-animated': animated ? 'true' : 'false' },
                    h('div', { className: 'fm-neural-nodes' },
                      ...groups.map((group) => h('button', {
                        key: group.id,
                        type: 'button',
                        className: 'fm-neural-node',
                        onClick: () => onOpenCategory(path, group.id),
                      },
                      h(Icon, { name: group.icon, size: 12 }),
                      h('span', null, t(group.key)),
                      h('span', { className: 'fm-neural-node-count' }, group.sections.length),
                      )),
                    ),
                  )
                  : h('div', { className: 'fm-neural-empty' },
                    h(Icon, { name: 'inbox', size: 13 }),
                    h('span', null, t('hub.neuralNoSections')),
                  ),
              ),
            )
          }),
        ),
      )
    }

