    function MemoryView(props) {
      useAutoUpdateCheck()
      const sessionId = props?.sessionId
      if (typeof sessionId === 'string' && sessionId !== '') return h(Panel, props ?? {})
      return h(HubPanel, props ?? {})
    }

    function noSessions() { return undefined }
    function noPortal() { return null }
