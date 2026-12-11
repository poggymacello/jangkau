// merapi.json (hasil prep.mjs) -> merapi-geo.ts untuk aplikasi.
import fs from 'node:fs'
import * as turf from '@turf/turf'
const [inFile, outFile, revFile] = process.argv.slice(2)
const rev = JSON.parse(fs.readFileSync(revFile, 'utf8'))
// Penandaan alamat OSM di sini tidak seragam: city_district kadang desa, village kadang kecamatan.
function admin(osm) {
  const a = rev[osm]?.raw ?? {}
  const fix = (x) => x?.replace('Glagah Harjo', 'Glagaharjo')
  if (a.city_district) return { desa: fix(a.city_district), kab: a.county }
  return { desa: fix(a.village ?? a.suburb ?? a.hamlet), kab: a.county }
}
const d = JSON.parse(fs.readFileSync(inFile, 'utf8'))
const DROP = new Set(['Klangon Hill', 'Titik pandang'])
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const seen = new Set()
const sites = []
for (const s of [...d.inside].sort((a, b) => a.km - b.km)) {
  if (DROP.has(s.name)) continue
  const { desa, kab } = admin(s.osm)
  let id = slug(s.name)
  if (seen.has(id) && s.unnamed) continue
  if (seen.has(id)) id = slug(`${s.name} ${desa}`)
  if (seen.has(id)) continue
  seen.add(id)
  let river = 'radius 3 km'
  if (s.km > 3) {
    let best = { d: 99 }
    for (const c of d.channels.features) {
      const x = turf.pointToLineDistance([s.lng, s.lat], c)
      if (x < best.d) best = { d: x, r: c.properties.river }
    }
    river = best.r
  }
  sites.push({ id, osm: s.osm, name: s.name, type: s.type, desa, kab, km: s.km, lng: s.lng, lat: s.lat, river, isNew: !s.inPrev, unnamed: s.unnamed })
}
const line = turf.polygonToLine(d.zone)
const outside = d.outside
  .map((o) => ({ ...o, gap: turf.pointToLineDistance([o.lng, o.lat], line.type === 'FeatureCollection' ? line.features[0] : line) }))
  .filter((o) => o.gap < 1.5 && !DROP.has(o.name))
  .sort((a, b) => a.gap - b.gap)
  .slice(0, 24)
  .map(({ name, type, lng, lat, km }) => ({ name, type, lng, lat, km }))
const channels = turf.featureCollection(d.channels.features.map((f) => turf.truncate(turf.simplify(f, { tolerance: 0.00008 }), { precision: 5 })))
const j = (x) => JSON.stringify(x)
fs.writeFileSync(outFile, `/**
 * DIBUAT OTOMATIS dari OpenStreetMap (Overpass, diunduh 11 Des 2026) dan teks
 * rekomendasi BPPTKG untuk Gunung Merapi. Jangan diedit tangan.
 * Zona = radius 3 km dari puncak + koridor 1,2 km kiri-kanan alur sungai sampai
 * jarak maksimal di teks (Boyong 5, Krasak 7, Bebeng 7, Gendol 5 km).
 * Ruas hulu Kali Bedog tidak tersambung di OSM, jadi belum tergambar.
 * Data peta © kontributor OpenStreetMap, ODbL.
 */
export const SUMMIT: [number, number] = ${j(d.summit)}
export const ZONE = ${j(d.zone)} as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
/** Simulasi: sebelum perubahan, Bedog/Krasak/Bebeng 5 km. */
export const PREV_ZONE = ${j(d.prevZone)} as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
export const CHANNELS = ${j(channels)} as GeoJSON.FeatureCollection<GeoJSON.LineString, { river: string; km: number }>
export const RIVER_LABELS: { name: string; km: number; lng: number; lat: number }[] = ${j(d.riverLabels)}
export const OSM_SITES = ${j(sites)} as const
export const OSM_OUTSIDE: { name: string; type: string; lng: number; lat: number; km: number }[] = ${j(outside)}
`)
console.error(sites.length, 'lokasi,', outside.length, 'di luar;', sites.filter((s) => s.isNew).length, 'baru')
for (const s of sites) console.error(s.isNew ? 'NEW' : '   ', s.id, '|', s.river)
