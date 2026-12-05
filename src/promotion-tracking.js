const eventNames = new Set(['channel_visit', 'registration_complete', 'first_rental'])
const historyKey = 'rental-promotion-sent'
const maxHistory = 256

export function promotionClickIds(search) {
  const ids = {}
  for (const key of ['fbclid', 'ttclid']) {
    const value = search.get(key)
    if (value && /^[A-Za-z0-9_.~-]{1,300}$/.test(value)) ids[key] = value
  }
  return ids
}

export function createPromotionTracker({ window, document, storage }) {
  const sent = new Set()
  let activeContainer = null
  let scriptReady = null

  function savedEvents() {
    try {
      const ids = JSON.parse(storage.getItem(historyKey) ?? '[]')
      return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
    } catch {
      return []
    }
  }

  function markSent(id) {
    sent.add(id)
    try {
      const ids = [...new Set([...savedEvents(), id])].slice(-maxHistory)
      storage.setItem(historyKey, JSON.stringify(ids))
    } catch { /* Keep the in-page record when storage is unavailable. */ }
  }

  function loadContainer(id) {
    if (scriptReady) return scriptReady
    if (!activeContainer) {
      window.dataLayer ??= []
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
      activeContainer = id
    }
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://www.googletagmanager.com/gtm.js?id=' + id
    scriptReady = new Promise((resolve) => {
      const timeout = setTimeout(() => finish(false), 12000)
      function finish(loaded) {
        clearTimeout(timeout)
        script.onload = null
        script.onerror = null
        if (!loaded) script.remove()
        resolve(loaded)
      }
      script.onload = () => finish(true)
      script.onerror = () => finish(false)
      document.head.append(script)
    }).then((loaded) => {
      if (!loaded) scriptReady = null
      return loaded
    })
    return scriptReady
  }

  async function emit(data, stillCurrent = () => true) {
    const { event, event_id: eventId, container_id: containerId } = data ?? {}
    const channelId = Number(data?.channel_id)
    if (!eventNames.has(event) || typeof eventId !== 'string' || !/^[A-Za-z0-9_:-]{1,128}$/.test(eventId) ||
        typeof containerId !== 'string' || !/^GTM-[A-Z0-9]+$/.test(containerId) ||
        !Number.isSafeInteger(channelId) || channelId < 1 || !stillCurrent()) return false
    if (activeContainer && activeContainer !== containerId) return false

    const key = containerId + ':' + eventId
    const alreadySent = () => sent.has(key) || savedEvents().includes(key)
    if (alreadySent()) return true

    try {
      if (!await loadContainer(containerId) || !stillCurrent()) return false
      const enqueue = () => {
        if (!stillCurrent()) return false
        if (alreadySent()) return true
        window.dataLayer.push({ event, event_id: eventId, container_id: containerId, channel_id: channelId })
        markSent(key)
        return true
      }
      return window.navigator?.locks ? await window.navigator.locks.request('rental-promotion-sent', enqueue) : enqueue()
    } catch {
      return false
    }
  }

  return { emit }
}
