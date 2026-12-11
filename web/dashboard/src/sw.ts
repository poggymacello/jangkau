/**
 * Service worker Jangkau (Workbox, MIT).
 * - Cangkang aplikasi dan potongan rute dipra-simpan, jadi /tiket dan /lembar terbuka tanpa sinyal.
 * - /data/*.json: network-first (buletin terbaru bila ada sinyal, salinan terakhir bila tidak).
 * - Peta offline (/tiles, /peta) dan glyph/sprite/font: cache-first. PMTiles dibaca dengan Range.
 * - Antrean IndexedDB dikirim lewat Background Sync bila peramban mendukung.
 */
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { ExpirationPlugin } from 'workbox-expiration'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching'
import { RangeRequestsPlugin } from 'workbox-range-requests'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkFirst } from 'workbox-strategies'
import { clientsClaim, type WorkboxPlugin } from 'workbox-core'
import { flush } from './features/jangkau/offline/queue'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (PrecacheEntry | string)[]
}

// Versi baru langsung aktif (registerType autoUpdate); halaman dimuat ulang oleh workbox-window.
void self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Semua navigasi SPA dilayani index.html dari pra-simpan.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/(tiles|peta|data|models|api)\//],
  })
)

const same = (url: URL) => url.origin === self.location.origin

// Tandai jawaban yang diambil dari salinan, supaya halaman tidak menganggapnya data baru.
const CACHE_HEADER = 'x-jangkau-cache'
const markFromCache: WorkboxPlugin = {
  cachedResponseWillBeUsed: async ({ cachedResponse }) => {
    if (!cachedResponse) return null
    const headers = new Headers(cachedResponse.headers)
    headers.set(CACHE_HEADER, '1')
    return new Response(await cachedResponse.blob(), {
      status: cachedResponse.status,
      statusText: cachedResponse.statusText,
      headers,
    })
  },
}

registerRoute(
  ({ url }) => same(url) && url.pathname.startsWith('/data/'),
  new NetworkFirst({
    cacheName: 'jk-data',
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      markFromCache,
    ],
  })
)

// Halaman menyimpan berkas PMTiles utuh saat check-in; permintaan Range dilayani dari salinan itu.
registerRoute(
  ({ url }) =>
    same(url) &&
    (url.pathname.startsWith('/tiles/') || url.pathname.startsWith('/peta/')),
  new CacheFirst({
    cacheName: 'jk-peta',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new RangeRequestsPlugin(),
    ],
  })
)

registerRoute(
  ({ url }) =>
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    (url.hostname === 'tiles.openfreemap.org' &&
      /^\/(fonts|sprites)\//.test(url.pathname)),
  new CacheFirst({
    cacheName: 'jk-aset',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 86_400 }),
    ],
  })
)

type SyncEvent = ExtendableEvent & { tag: string }
self.addEventListener('sync', (event) => {
  const e = event as SyncEvent
  if (e.tag === 'jangkau-kirim') e.waitUntil(flush())
})


// ---------- Web Push (PRD F12) ----------
// Isi pesan dari backend Jangkau: { judul, isi, tautan: "/l/{token}" }. Tautan selalu relatif,
// jadi klik notifikasi hanya membuka halaman di asal (origin) Jangkau sendiri.
interface IsiPush {
  judul?: string
  isi?: string
  tautan?: string
}

self.addEventListener('push', (event) => {
  let isi: IsiPush
  try {
    isi = (event.data?.json() as IsiPush) ?? {}
  } catch {
    isi = { isi: event.data?.text() }
  }
  const tautan =
    typeof isi.tautan === 'string' && /^\/l\/[A-Za-z0-9_-]{16,64}$/.test(isi.tautan)
      ? isi.tautan
      : '/'
  event.waitUntil(
    self.registration.showNotification(isi.judul ?? 'Jangkau: lembar baru', {
      body:
        (isi.isi ?? 'Ada lembar baru dari BPBD.') +
        ' Sumber: MAGMA Indonesia, PVMBG. Bukan kanal peringatan resmi PVMBG.',
      icon: '/images/icon-192.png',
      badge: '/images/icon-192.png',
      tag: tautan,
      data: { tautan },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const tautan = (event.notification.data as { tautan?: string } | null)?.tautan ?? '/'
  const url = new URL(tautan, self.location.origin).toString()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((daftar) => {
        const ada = daftar.find((c) => c.url === url)
        return ada ? ada.focus() : self.clients.openWindow(url)
      })
  )
})
