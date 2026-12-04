const cachePrefix = 'rental-static-'
const cacheName = cachePrefix + build.version
const publicMediaCache = 'rental-public-media-v1'
const scope = self.registration.scope
const staticUrls = new Set(build.files.map((file) => new URL(file, scope).href))
const indexUrl = new URL('index.html', scope)
const neonUrl = new URL('home-neon.html', scope)

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const files = [...staticUrls]
    for (let index = 0; index < files.length; index += 24) {
      await cache.addAll(files.slice(index, index + 24).map((url) => new Request(url, {
        cache: 'reload', credentials: 'omit', redirect: 'error',
      })))
    }
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

async function shellOrNetwork(request, shell) {
  try {
    return await fetch(request)
  } catch (error) {
    const cached = await caches.match(shell, { cacheName })
    if (cached) return cached
    throw error
  }
}

function isPublicImage(request, url) {
  return request.destination === 'image' && (url.pathname === '/support-avatar.webp' ||
    /^\/storage\/images\/(?:rental-projects|support)\/.+\.(?:avif|gif|jpe?g|png|webp)$/i.test(url.pathname))
}

function servePublicImage(event) {
  const request = new Request(event.request, { credentials: 'omit', cache: 'no-cache' })
  const cache = caches.open(publicMediaCache)
  const update = fetch(request).then((response) => {
    const policy = response.headers.get('Cache-Control') ?? ''
    if (response.ok && !response.redirected && /^image\//i.test(response.headers.get('Content-Type') ?? '') &&
      !/\b(?:private|no-store|no-cache)\b/i.test(policy)) {
      return { response, copy: response.clone() }
    }
    return { response }
  })
  event.waitUntil(Promise.all([update, cache]).then(([{ response, copy }, images]) => {
    if (copy) return images.put(request, copy)
    if (response.ok || response.status === 404 || response.status === 410) return images.delete(request)
  }).catch(() => undefined))
  event.respondWith(cache.then((images) => images.match(request)).catch(() => undefined)
    .then((cached) => cached ?? update.then(({ response }) => response)))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization')) return

  if (request.mode === 'navigate') {
    if (url.pathname === new URL(scope).pathname || url.pathname === indexUrl.pathname) {
      event.respondWith(shellOrNetwork(request, indexUrl))
    } else if (url.pathname === neonUrl.pathname) {
      event.respondWith(shellOrNetwork(request, neonUrl))
    }
  } else if (staticUrls.has(url.href)) {
    event.respondWith(caches.match(request, { cacheName }).then((cached) => cached ?? fetch(request)))
  } else if (isPublicImage(request, url)) {
    servePublicImage(event)
  }
})
