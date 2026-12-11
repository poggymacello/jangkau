/**
 * Peta dasar offline: ekstrak PMTiles Merapi (OpenFreeMap, skema OpenMapTiles) yang dilayani
 * dari asal yang sama. Dipakai halaman HP (tiket pendaki, lembar lokasi) saat tanpa sinyal.
 * Relief/DEM dan 3D tetap hanya daring.
 */
import type { StyleSpecification } from 'maplibre-gl'
import { Protocol } from 'pmtiles'

let registered: Promise<void> | null = null

/** Daftarkan protokol pmtiles:// sekali ke MapLibre. */
export function registerPmtiles() {
  registered ??= import('maplibre-gl').then((m) => {
    const protocol = new Protocol()
    m.addProtocol('pmtiles', protocol.tile)
  })
  return registered
}

let style: Promise<StyleSpecification> | null = null
export function offlineStyle() {
  style ??= fetch('/peta/positron-offline.json')
    .then((r) => r.text())
    .then(
      (t) =>
        JSON.parse(
          t.split('{origin}').join(location.origin)
        ) as StyleSpecification
    )
  return style
}

/** Berkas yang perlu ada di HP supaya peta terbuka tanpa sinyal. */
export const OFFLINE_MAP_FILES = [
  '/tiles/merapi.pmtiles',
  '/peta/positron-offline.json',
  '/peta/sprites/ofm.json',
  '/peta/sprites/ofm.png',
  '/peta/sprites/ofm@2x.json',
  '/peta/sprites/ofm@2x.png',
  ...['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'].flatMap((f) =>
    ['0-255', '256-511', '8192-8447'].map(
      (r) => `/peta/fonts/${encodeURIComponent(f)}/${r}.pbf`
    )
  ),
]

/** Simpan peta offline ke Cache Storage (dipanggil saat check-in). Nama cache sama dengan service worker. */
export async function cacheOfflineMap() {
  if (typeof caches === 'undefined') return false
  const cache = await caches.open('jk-peta')
  const missing: string[] = []
  for (const f of OFFLINE_MAP_FILES)
    if (!(await cache.match(f))) missing.push(f)
  if (missing.length) await cache.addAll(missing)
  return true
}
