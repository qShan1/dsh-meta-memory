// 客户端组件测试用的轻量 Hook 运行时：按组件实例隔离状态槽位，支持语义化状态覆盖与重新渲染。
// 不再依赖整棵树扁平调用顺序，也不再用一长串位置数组填充默认值。

export const STATE_SLOTS = {
  Panel: {
    locale: 0, tab: 1, overview: 2, loading: 3, refreshing: 4, error: 5,
    detail: 6, detailLoading: 7, toast: 8, copiedKey: 9, refreshNote: 10,
    prefs: 11, catFilter: 12, dirQuery: 13, fullText: 14, scopeFilter: 15, searchPage: 16, collapsed: 17,
    settingsBusy: 18, projectSettingsBusy: 19, initializeBusy: 20,
    globalUi: 21, scrollMode: 22, botFlash: 23, trustBusy: 24,
  },
  HubPanel: {
    locale: 0, catalog: 1, loading: 2, refreshing: 3, error: 4, selected: 5,
    viewPrefs: 6, copiedKey: 7, refreshNote: 8, prefs: 9, hubView: 10,
    openIntent: 11, settingsBusy: 12, toast: 13, globalUi: 14, botFlash: 15,
  },
  SettingsView: { customDraft: 0, extraDraft: 1, tidyCopied: 2 },
  RulesCard: { previewOpen: 0, editing: 1, draft: 2, busy: 3, note: 4 },
  UpdatesCard: { annState: 0, updating: 1, result: 2, annOpen: 3, commandCopied: 4, autoCheck: 5, annVisibleCount: 6 },
  SelectMenu: { open: 0, activeIndex: 1 },
  HabitsManager: {
    open: 0, loading: 1, loaded: 2, body: 3, savedBody: 4, revision: 5,
    busy: 6, error: 7, note: 8, confirmClear: 9, confirmClose: 10,
  },
  HistoryPanel: {
    entries: 0, loading: 1, error: 2, selectedId: 3, detail: 4, detailLoading: 5,
    detailError: 6, confirmId: 7, busy: 8, note: 9, refreshTick: 10,
    retention: 11, retentionBusy: 12, clearConfirm: 13, clearing: 14,
    query: 15, onlyChanges: 16, visibleCount: 17, timeline: 18,
    dayFilter: 19, calendarOpen: 20, calMonth: 21,
  },
  MemoryImportLauncher: { open: 0 },
  MemoryImportWizard: {
    text: 0, candidates: 1, picked: 2, busy: 3, error: 4, note: 5, dragging: 6,
    sourceName: 7, origins: 8, confirmOrigin: 9, originBusy: 10,
  },
  MergePreviewLauncher: {
    open: 0, loading: 1, error: 2, report: 3, selected: 4, confirmApply: 5,
    applying: 6, applyError: 7, applyNote: 8,
  },
  DetailMetaEditor: {
    forgetConfirm: 0, forgetBusy: 1, forgetError: 2, leaveConfirm: 3,
    reviewAt: 4, occurredAt: 5, supersededBy: 6, status: 7, mastery: 8,
  },
  DeleteMemoryRow: { confirm: 0, busy: 1 },
  DecayBar: { open: 0 },
  ConflictPanel: { editing: 0, draft: 1, busy: 2, note: 3, error: 4 },
  PostWriteCheckCard: { busy: 0, error: 1 },
  InjectionPreviewCard: { open: 0, loading: 1, data: 2, error: 3, copied: 4 },
  AnnouncementPopup: { locale: 0, popup: 1, activeRail: 2, visibleCount: 3 },
}

function normalizeOverrides(overrides) {
  const normalized = new Map()
  for (const [componentKey, spec] of Object.entries(overrides ?? {})) {
    if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new Error(`状态覆盖必须是语义对象：${componentKey}`)
    }
    const componentName = componentKey.replace(/#\d+$/, '')
    const slotMap = STATE_SLOTS[componentName]
    const slots = {}
    for (const [key, value] of Object.entries(spec)) {
      const index = /^\d+$/.test(key) ? Number(key) : slotMap?.[key]
      if (!Number.isInteger(index)) throw new Error(`未知状态槽位：${componentKey}.${key}`)
      slots[index] = value
    }
    normalized.set(componentKey, slots)
  }
  return normalized
}

export function createClientHooks(overrides = {}) {
  const normalized = normalizeOverrides(overrides)
  const frames = new Map()
  const occurrences = new Map()
  const stack = []
  let rootVersion = 0

  const currentFrame = () => stack[stack.length - 1]

  const createElement = (type, props, ...children) => {
    if (typeof type !== 'function') return { type, props: props ?? {}, children }
    const parent = currentFrame()
    const parentKey = parent ? parent.key : 'root'
    const name = type.name || 'anonymous'
    const occurrenceKey = `${parentKey}|${name}`
    const occurrence = occurrences.get(occurrenceKey) ?? 0
    occurrences.set(occurrenceKey, occurrence + 1)
    const key = `${parentKey}>${name}#${occurrence}`
    let frame = frames.get(key)
    if (frame === undefined) {
      const slotOverrides = normalized.get(`${name}#${occurrence}`) ?? normalized.get(name) ?? {}
      frame = { key, name, occurrence, slots: [], refs: [], cursor: 0, refCursor: 0, overrides: slotOverrides }
      frames.set(key, frame)
    }
    frame.cursor = 0
    frame.refCursor = 0
    stack.push(frame)
    try {
      return type({ ...(props ?? {}), children })
    } finally {
      stack.pop()
    }
  }

  const react = {
    createElement,
    useState(initial) {
      const frame = currentFrame()
      if (!frame) throw new Error('useState 必须在组件渲染期间调用')
      const index = frame.cursor
      frame.cursor += 1
      if (frame.slots[index] === undefined) {
        const value = Object.prototype.hasOwnProperty.call(frame.overrides, index)
          ? frame.overrides[index]
          : (typeof initial === 'function' ? initial() : initial)
        frame.slots[index] = { value }
      }
      const slot = frame.slots[index]
      return [slot.value, (next) => { slot.value = typeof next === 'function' ? next(slot.value) : next }]
    },
    useEffect() {},
    useCallback: (fn) => fn,
    useRef(initial) {
      const frame = currentFrame()
      if (!frame) throw new Error('useRef 必须在组件渲染期间调用')
      const index = frame.refCursor
      frame.refCursor += 1
      if (frame.refs[index] === undefined) {
        frame.refs[index] = { current: typeof initial === 'function' ? initial() : initial }
      }
      return frame.refs[index]
    },
  }

  const mount = (component, props = {}) => {
    occurrences.clear()
    rootVersion += 1
    return createElement(component, props)
  }

  const find = (node, predicate, out = []) => {
    if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, out)); return out }
    if (node === null || typeof node !== 'object') return out
    if (predicate(node)) out.push(node)
    if (Array.isArray(node.children)) node.children.forEach((child) => find(child, predicate, out))
    return out
  }

  const text = (node) => {
    if (node === null || node === undefined) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(text).join('')
    if (typeof node === 'object') return text(node.children)
    return ''
  }

  return {
    react,
    mount,
    find,
    text,
    reset() { frames.clear(); occurrences.clear(); stack.length = 0; rootVersion = 0 },
    frameKeys: () => [...frames.keys()],
  }
}
