// The Vite build prepends "manifest" to this classic service worker.
// Prefix cache names with the application scope to isolate sibling Pages sites.
const scope = self.registration.scope
const prefix = 'mergeboard:' + scope + ':'
const cacheName = prefix + manifest.version
const urls = new Set(manifest.files.map((file) => new URL(file, scope).href))

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...urls])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      const old = names.filter((name) => name.startsWith(prefix) && name !== cacheName)
      await Promise.all(old.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.search = ''
  const key = url.href === scope ? new URL('index.html', scope).href : url.href
  if (!urls.has(key)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      return (await cache.match(key)) || fetch(event.request)
    })(),
  )
})
