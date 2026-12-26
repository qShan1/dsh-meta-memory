    function SettingSegmented(props) {
      const options = Array.isArray(props.options) ? props.options : []
      const activeIndex = Math.max(0, options.findIndex((option) => option.value === props.value))
      return h('div', {
        className: 'fm-seg',
        role: 'radiogroup',
        'aria-label': props.label,
        style: { '--fm-seg-index': activeIndex, '--fm-seg-count': Math.max(1, options.length) },
      },
        options.length > 1
          ? h('span', { className: 'fm-seg-ind', 'aria-hidden': 'true' })
          : null,
        ...options.map((option) => h('button', {
          key: option.value,
          type: 'button',
          role: 'radio',
          'aria-checked': props.value === option.value ? 'true' : 'false',
          className: props.value === option.value ? 'on' : '',
          onClick: () => { if (typeof props.onChange === 'function') props.onChange(option.value) },
        }, option.label)),
      )
    }

    /** 自定义下拉选择：替代原生 select 的方形系统菜单，选项带圆角、悬停反馈与键盘导航。 */
    function SelectMenu(props) {
      const options = Array.isArray(props.options) ? props.options : []
      const value = typeof props.value === 'string' ? props.value : String(options[0]?.[0] ?? '')
      const label = typeof props.label === 'string' ? props.label : ''
      const disabled = props.disabled === true
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(-1)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const menuId = `fm-select-${String(props.id || 'menu')}`
      const selectedIndex = Math.max(0, options.findIndex((option) => option[0] === value))
      const selected = options[selectedIndex] ?? [value, '']
      const close = useCallback((restoreFocus = false) => {
        setOpen(false)
        setActiveIndex(-1)
        if (restoreFocus && triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
      }, [])
      useEffect(() => {
        if (!open) return undefined
        const onDocDown = (event) => {
          const root = rootRef.current
          if (root && typeof root.contains === 'function' && event?.target && root.contains(event.target)) return
          setOpen(false)
          setActiveIndex(-1)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('pointerdown', onDocDown, true)
          return () => document.removeEventListener('pointerdown', onDocDown, true)
        }
        return undefined
      }, [open])
      const choose = (next) => {
        if (disabled) return
        close(true)
        if (next !== value && typeof props.onChange === 'function') props.onChange(next)
      }
      const openMenu = (index = selectedIndex) => {
        if (disabled) return
        setOpen(true)
        setActiveIndex(options.length > 0 ? Math.max(0, Math.min(options.length - 1, index)) : -1)
      }
      const onTriggerKeyDown = (event) => {
        if (disabled) return
        const key = event?.key
        if (key === 'Escape' && open) { event.preventDefault(); close(true); return }
        if (options.length === 0) return
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          if (!open) { openMenu(selectedIndex); return }
          const step = key === 'ArrowDown' ? 1 : -1
          setActiveIndex((index) => {
            const base = index < 0 ? selectedIndex : index
            return (base + step + options.length) % options.length
          })
          return
        }
        if (key === 'Home' || key === 'End') {
          if (!open) return
          event.preventDefault()
          setActiveIndex(key === 'Home' ? 0 : options.length - 1)
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (!open) openMenu(selectedIndex)
          else {
            const picked = options[activeIndex >= 0 ? activeIndex : selectedIndex]
            if (picked) choose(picked[0])
          }
        }
      }
      const onBlur = (event) => {
        const root = rootRef.current
        const next = event?.relatedTarget
        if (root && next && typeof root.contains === 'function' && !root.contains(next)) {
          setOpen(false)
          setActiveIndex(-1)
        }
      }
      return h('div', {
        className: `fm-select-wrap fm-sel fm-select-menu-wrap${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`,
        ref: rootRef,
        onBlur,
      },
        h('button', {
          type: 'button',
          ref: triggerRef,
          className: 'fm-select fm-select-trigger',
          role: 'combobox',
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': menuId,
          'aria-label': label,
          'aria-disabled': disabled ? 'true' : undefined,
          disabled: disabled || undefined,
          title: label,
          onClick: () => { if (disabled) return; if (open) close(false); else openMenu() },
          onKeyDown: onTriggerKeyDown,
        }, h('span', { className: 'fm-select-value' },
          selected[2] ? h('span', { className: 'fm-select-swatch', 'aria-hidden': 'true', style: { background: selected[2] } }) : null,
          h('span', { className: 'fm-select-value-text' }, selected[1] ?? ''))),
        h(Icon, { name: 'down', size: 12 }),
        open
          ? h('div', {
            className: 'fm-select-menu',
            id: menuId,
            role: 'listbox',
            'aria-label': label,
          }, ...options.map(([optionValue, optionLabel, optionSwatch], index) => h('button', {
            key: optionValue,
            type: 'button',
            role: 'option',
            'aria-selected': optionValue === value ? 'true' : 'false',
            className: `fm-select-option${optionValue === value ? ' is-selected' : ''}${index === activeIndex ? ' is-active' : ''}`,
            onMouseEnter: () => setActiveIndex(index),
            onClick: () => choose(optionValue),
          }, h('span', { className: 'fm-select-option-main' },
            optionSwatch ? h('span', { className: 'fm-select-swatch', 'aria-hidden': 'true', style: { background: optionSwatch } }) : null,
            h('span', { className: 'fm-select-option-label' }, optionLabel)), optionValue === value ? h(Icon, { name: 'check', size: 12 }) : null)))
          : null,
      )
    }

