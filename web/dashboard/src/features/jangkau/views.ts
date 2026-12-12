import type { Site } from './data'
import { SUMMIT } from './merapi-geo'
import { SITE_VIEWS, SUMMIT_ELEV } from './site-views'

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

/** Posisi lokasi terhadap puncak: arah, beda tinggi. */
export function towardSummit(site: Site) {
  const elev = SITE_VIEWS[site.id]?.elev ?? null
  const deg = bearing([site.lng, site.lat], SUMMIT)
  return { deg, arah: arah(deg), elev, rise: elev == null ? null : SUMMIT_ELEV - elev }
}
