import type { Site } from './data'
import { SUMMIT } from './merapi-geo'
import { SITE_VIEWS, SUMMIT_ELEV } from './site-views'

/**
 * Key Google Maps untuk peramban (Embed + Street View). Dibatasi ke domain Jangkau
 * di Google Cloud, jadi boleh berada di bundle. Tanpa key, tombol Foto jalan disembunyikan.
 */
export const MAPS_KEY: string | undefined = import.meta.env.VITE_GOOGLE_MAPS_KEY || undefined

type LngLat = readonly [number, number]
const rad = (d: number) => (d * Math.PI) / 180

/** Arah kompas dari a ke b, 0 = utara, searah jarum jam. */
export function bearing([lng1, lat1]: LngLat, [lng2, lat2]: LngLat) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2))
  const x =
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
    Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut']
export const arah = (deg: number) => ARAH[Math.round(deg / 45) % 8]

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export function fmtMonth(date: string | null) {
  if (!date) return null
  const [y, m] = date.split('-')
  return m ? `${BULAN[Number(m) - 1]} ${y}` : y
}

export function panoFor(id: string) {
  return MAPS_KEY ? (SITE_VIEWS[id]?.pano ?? null) : null
}

/** Posisi lokasi terhadap puncak: arah, beda tinggi. */
export function towardSummit(site: Site) {
  const elev = SITE_VIEWS[site.id]?.elev ?? null
  const deg = bearing([site.lng, site.lat], SUMMIT)
  return { deg, arah: arah(deg), elev, rise: elev == null ? null : SUMMIT_ELEV - elev }
}

/** Arah foto: ke titik lokasi kalau foto agak jauh dari titik, dan ke puncak. */
export function streetHeadings(site: Site) {
  const p = panoFor(site.id)
  if (!p) return null
  const toSummit = bearing([p.lng, p.lat], SUMMIT)
  const toSite = p.m >= 15 ? bearing([p.lng, p.lat], [site.lng, site.lat]) : null
  return { toSummit, toSite }
}

export function streetEmbed(pano: string, heading: number, pitch = 0) {
  const q = new URLSearchParams({
    key: MAPS_KEY ?? '',
    pano,
    heading: String(Math.round(heading)),
    pitch: String(pitch),
    fov: '80',
    language: 'id',
  })
  return `https://www.google.com/maps/embed/v1/streetview?${q}`
}
