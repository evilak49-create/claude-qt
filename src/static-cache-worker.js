const cachePrefix = 'rental-static-'
const cacheName = cachePrefix + build.version
const publicAssetCache = 'rental-public-assets-v1'
const languageCache = 'rental-language-packs-v1'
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
    await Promise.all(names.filter((name) => name === 'rental-public-media-v1' || (name.startsWith(cachePrefix) && name !== cacheName))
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

function isLanguageResource(url) {
  return !url.search && /^\/api\/v1\/languages(?:\/[a-z]{2,8}(?:-[a-z0-9]{2,8})*\/pack)?$/i.test(url.pathname)
}

function isPublicAsset(url) {
  const path = url.pathname
  return /^\/(?:css|js|fonts)\/[^\s]+\.(?:css|m?js|woff2?|ttf|otf|eot|svg)$/i.test(path) ||
    /^\/livewire(?:-[a-z0-9]+)?\/livewire(?:\.min)?\.js$/i.test(path) ||
    /^\/(?:assets|storage)\/[^\s]+\.(?:css|m?js|woff2?|ttf|otf|eot|avif|gif|ico|jpe?g|png|svg|webp|webm|mp4|mp3|ogg|wav|pdf)$/i.test(path) ||
    ['/support-avatar.webp', '/favicon.ico', '/robots.txt'].includes(path)
}

function cacheable(response, language) {
  const policy = response.headers.get('Cache-Control') ?? ''
  const type = response.headers.get('Content-Type') ?? ''
  const expectedType = language ? /^application\/json\b/i
    : /^(?:image\/|font\/|audio\/|video\/|text\/(?:css|plain|javascript)\b|application\/(?:javascript|x-font-|font-|vnd\.ms-fontobject|pdf)\b)/i
  return response.status === 200 && !response.redirected && expectedType.test(type) &&
    /\bpublic\b/i.test(policy) && !/\b(?:private|no-store)\b/i.test(policy)
}

function servePublicResource(event, language) {
  const request = new Request(event.request, { credentials: 'omit' })
  const cache = caches.open(language ? languageCache : publicAssetCache).catch(() => null)
  const cached = cache.then((store) => store?.match(request)).catch(() => undefined)
  const update = fetch(request).then((response) => ({
    response, copy: cacheable(response, language) ? response.clone() : null,
  }))

  event.waitUntil(Promise.all([update, cache]).then(async ([{ response, copy }, store]) => {
    if (!store) return
    if (copy) await store.put(request, copy)
    else if (response.ok || response.status === 404 || response.status === 410) await store.delete(request)
  }).catch(() => undefined))

  event.respondWith(language
    ? update.then(({ response }) => response).catch(async (error) => {
      const fallback = await cached
      if (fallback) return fallback
      throw error
    })
    : cached.then((fallback) => fallback ?? update.then(({ response }) => response)))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || (request.headers.has('Authorization') || request.headers.has('Range'))) return

  if (request.mode === 'navigate') {
    if (url.pathname === new URL(scope).pathname || url.pathname === indexUrl.pathname) {
      event.respondWith(shellOrNetwork(request, indexUrl))
    } else if (url.pathname === neonUrl.pathname) {
      event.respondWith(shellOrNetwork(request, neonUrl))
    }
  } else if (staticUrls.has(url.href)) {
    event.respondWith(caches.match(request, { cacheName }).then((cached) => cached ?? fetch(request)))
  } else if (isLanguageResource(url)) {
    servePublicResource(event, true)
  } else if (isPublicAsset(url)) {
    servePublicResource(event, false)
  }
})
