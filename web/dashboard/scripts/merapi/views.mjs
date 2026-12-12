// Untuk tiap lokasi di merapi-geo.ts: ketinggian tanah (Open-Meteo, Copernicus DEM 90 m).
// Hasilnya site-views.ts, supaya browser tidak perlu bertanya ke layanan elevasi tiap kali.
//
// Pakai: node scripts/merapi/views.mjs
import fs from 'node:fs'

const GEO = 'src/features/jangkau/merapi-geo.ts'
const OUT = 'src/features/jangkau/site-views.ts'

const src = fs.readFileSync(GEO, 'utf8')
const json = (name) => JSON.parse(src.match(new RegExp(`export const ${name}[^=]*= (.+?)(?: as const)?\\n`))[1])
const SUMMIT = json('SUMMIT')
const sites = json('OSM_SITES')

async function elevations(points) {
  const lat = points.map((p) => p[1].toFixed(5)).join(',')
  const lng = points.map((p) => p[0].toFixed(5)).join(',')
  const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`)
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
  return (await r.json()).elevation.map((e) => Math.round(e))
}

const elev = await elevations([SUMMIT, ...sites.map((s) => [s.lng, s.lat])])
const out = {}
for (const [i, s] of sites.entries()) {
  out[s.id] = { elev: elev[i + 1] }
  console.log(s.id.padEnd(40), String(elev[i + 1]).padStart(5), 'm')
}

fs.writeFileSync(
  OUT,
  `/**
 * DIBUAT OTOMATIS oleh scripts/merapi/views.mjs (${new Date().toISOString().slice(0, 10)}). Jangan diedit tangan.
 * elev: ketinggian tanah (m dpl) dari Open-Meteo / Copernicus DEM.
 */
export type SiteView = {
  elev: number
}
export const SUMMIT_ELEV = ${elev[0]}
export const SITE_VIEWS: Record<string, SiteView> = ${JSON.stringify(out)}
`
)
console.log(`\n${sites.length} lokasi. Puncak ${elev[0]} m.`)
