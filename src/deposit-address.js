export function createDepositAddressLoader(fetchAddress, now = Date.now) {
  let currentSession
  let entries = new Map()

  return (session, token, network) => {
    if (session !== currentSession) {
      currentSession = session
      entries = new Map()
    }

    const cache = entries
    const key = `${token}:${network}`
    const previous = cache.get(key)
    if (previous && previous.expiresAt > now()) return previous.promise

    const entry = { expiresAt: Infinity }
    entry.promise = fetchAddress(token, network).then((result) => {
      entry.expiresAt = now() + 60_000
      return result
    }, (error) => {
      if (error.status === 429) entry.expiresAt = now() + (error.retryAfterSeconds || 1) * 1000
      else cache.delete(key)
      throw error
    })
    cache.set(key, entry)
    return entry.promise
  }
}
