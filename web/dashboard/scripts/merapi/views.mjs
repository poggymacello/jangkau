// Untuk tiap lokasi di merapi-geo.ts: ketinggian tanah (Open-Meteo, Copernicus DEM 90 m)
// dan foto Street View terdekat (Google Street View metadata, gratis, tanpa kuota).
// Hasilnya site-views.ts, supaya browser tidak perlu bertanya ke Google tiap kali.
//
// Pakai: node scripts/merapi/views.mjs
// Butuh VITE_GOOGLE_MAPS_KEY di .env.local. Key dibatasi per situs, jadi permintaan
// dikirim dengan Referer situs Jangkau.
import fs from 'node:fs'

const GEO = 'src/features/jangkau/merapi-geo.ts'
const OUT = 'src/features/jangkau/site-views.ts'
const REFERER = process.env.REFERER ?? 'https://jangkau-prototype.vercel.app/'
const key =
  process.env.VITE_GOOGLE_MAPS_KEY ??
  fs.readFileSync('.env.local', 'utf8').match(/^VITE_GOOGLE_MAPS_KEY=(.+)$/m)?.[1]?.trim()
if (!key) throw new Error('VITE_GOOGLE_MAPS_KEY tidak ada')

const src = fs.readFileSync(GEO, 'utf8')
const json = (name) => JSON.parse(src.match(new RegExp(`export const ${name}[^=]*= (.+?)(?: as const)?\\n`))[1])
const SUMMIT = json('SUMMIT')
const sites = json('OSM_SITES')

const R = 6371000
const rad = (d) => (d * Math.PI) / 180
function meters([a, b], [c, d]) {
  const x = rad(c - a) * Math.cos(rad((b + d) / 2))
  const y = rad(d - b)
  return Math.round(Math.hypot(x, y) * R)
}

async function elevations(points) {
  const lat = points.map((p) => p[1].toFixed(5)).join(',')
  const lng = points.map((p) => p[0].toFixed(5)).join(',')
  const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`)
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
  return (await r.json()).elevation.map((e) => Math.round(e))
}

// API yang baru diaktifkan butuh beberapa menit sampai semua server Google tahu.
async function metadata(u, tries = 6) {
  const m = await (await fetch(u, { headers: { Referer: REFERER } })).json()
  if (m.status === 'REQUEST_DENIED' && /not activated/.test(m.error_message ?? '') && tries > 1) {
    await new Promise((r) => setTimeout(r, 10000))
    return metadata(u, tries - 1)
  }
  return m
}

async function pano(lng, lat) {
  // Mulai dari dekat; foto yang jauh dari titik kurang berguna.
  for (const radius of [60, 150, 350]) {
    const u = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${lat},${lng}&radius=${radius}&source=outdoor&key=${key}`
    const m = await metadata(u)
    if (m.status === 'OK') {
      const at = [m.location.lng, m.location.lat]
      // Google kadang memberi foto di luar radius; lebih dari 400 m sudah bukan "lokasi ini".
      if (meters([lng, lat], at) > 400) return null
      return {
        id: m.pano_id,
        lng: +at[0].toFixed(6),
        lat: +at[1].toFixed(6),
        date: m.date ?? null,
        by: (m.copyright ?? '').replace(/^©\s*/, ''),
        m: meters([lng, lat], at),
      }
    }
    if (m.status !== 'ZERO_RESULTS') throw new Error(`${m.status}: ${m.error_message ?? ''}`)
  }
  return null
}

const elev = await elevations([SUMMIT, ...sites.map((s) => [s.lng, s.lat])])
const out = {}
for (const [i, s] of sites.entries()) {
  const p = await pano(s.lng, s.lat)
  out[s.id] = { elev: elev[i + 1], pano: p }
  console.log(s.id.padEnd(40), String(elev[i + 1]).padStart(5), 'm', p ? `foto ${p.m} m, ${p.date}, ${p.by}` : '-')
}

fs.writeFileSync(
  OUT,
  `/**
 * DIBUAT OTOMATIS oleh scripts/merapi/views.mjs (${new Date().toISOString().slice(0, 10)}). Jangan diedit tangan.
 * elev: ketinggian tanah (m dpl) dari Open-Meteo / Copernicus DEM.
 * pano: foto Street View terdekat (ID panorama boleh disimpan menurut ketentuan Google).
 */
export type SiteView = {
  elev: number
  pano: { id: string; lng: number; lat: number; date: string | null; by: string; m: number } | null
}
export const SUMMIT_ELEV = ${elev[0]}
export const SITE_VIEWS: Record<string, SiteView> = ${JSON.stringify(out)}
`
)
console.log(`\n${Object.values(out).filter((v) => v.pano).length}/${sites.length} lokasi punya foto jalan. Puncak ${elev[0]} m.`)
