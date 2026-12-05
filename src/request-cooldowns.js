export function createRequestCooldowns(now = Date.now) {
  const blocked = new Map()

  return {
    record(key, header, error) {
      const currentTime = now()
      const delay = header && /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - currentTime) / 1000
      const seconds = Number.isFinite(delay) ? Math.max(1, Math.ceil(delay)) : 3
      error.retryAfterSeconds = seconds
      blocked.set(key, { error, until: currentTime + seconds * 1000 })
    },
    failure(key) {
      const limit = blocked.get(key)
      if (!limit) return null
      const seconds = Math.ceil((limit.until - now()) / 1000)
      if (seconds <= 0) {
        blocked.delete(key)
        return null
      }
      return Object.assign(new Error(limit.error.message), limit.error, { retryAfterSeconds: seconds })
    },
  }
}
