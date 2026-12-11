// Ubah teks rekomendasi BPPTKG + data OSM jadi zona turunan dan daftar lokasi.
// Jalankan: node prep.mjs <folder-osm> <file-keluaran.json>
import fs from 'node:fs'
import path from 'node:path'
import * as turf from '@turf/turf'

const [osmDir, outFile] = process.argv.slice(2)
const SUMMIT = [110.4458, -7.5407]
const BUFFER_KM = 1.2

// Rekomendasi berlaku (simulasi skenario: sebelumnya Bedog/Krasak/Bebeng 5 km).
const RIVERS = [
  { key: 'Boyong', label: 'Kali Boyong', km: 5, prevKm: 5 },
  { key: 'Bedog', label: 'Kali Bedog', km: 7, prevKm: 5 },
  { key: 'Krasak', label: 'Kali Krasak', km: 7, prevKm: 5 },
  { key: 'Bebeng', label: 'Kali Bebeng', km: 7, prevKm: 5 },
  { key: 'Gendol', label: 'Kali Gendol', km: 5, prevKm: 5 },
]
const RADIUS_KM = 3

const dist = (p) => turf.distance(SUMMIT, p, { units: 'kilometers' })

function clip(coords, maxKm) {
  const parts = []
  let cur = []
  for (let i = 0; i < coords.length; i++) {
    const p = coords[i]
    const inside = dist(p) <= maxKm
    if (inside) {
      if (!cur.length && i > 0) cur.push(cross(coords[i - 1], p, maxKm))
      cur.push(p)
    } else if (cur.length) {
      cur.push(cross(coords[i - 1], p, maxKm))
      parts.push(cur)
      cur = []
    }
  }
  if (cur.length > 1) parts.push(cur)
  return parts.filter((c) => c.length > 1)
}
function cross(a, b, km) {
  let lo = 0, hi = 1
  for (let k = 0; k < 30; k++) {
    const m = (lo + hi) / 2
    const p = [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m]
    if ((dist(a) <= km) === (dist(p) <= km)) lo = m
    else hi = m
  }
  return [a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo]
}

// Ruas bernama di OSM sering berhenti jauh dari puncak. Arah way waterway di OSM
// = arah aliran, jadi hulu bisa ditelusuri lewat way tak bernama yang bermuara
// ke node awal ruas bernama, memilih cabang yang paling dekat ke puncak.
const streams = JSON.parse(fs.readFileSync(path.join(osmDir, 'streams.json'), 'utf8')).elements
const coordsOf = (w) => w.geometry.map((g) => [g.lon, g.lat])
const endsAt = new Map() // node terakhir -> way yang mengalir ke node itu
for (const w of streams) {
  const last = w.nodes[w.nodes.length - 1]
  if (!endsAt.has(last)) endsAt.set(last, [])
  endsAt.get(last).push(w)
}
const reach = new Map() // id way -> jarak terdekat ke puncak yang bisa dicapai ke hulu
function bestUp(w, key, seen = new Set()) {
  if (reach.has(w.id)) return reach.get(w.id)
  seen.add(w.id)
  let best = { d: Math.min(...coordsOf(w).map(dist)), chain: [w] }
  for (const up of endsAt.get(w.nodes[0]) ?? []) {
    if (seen.has(up.id)) continue
    const nm = up.tags.name?.toLowerCase()
    if (nm && !nm.includes(key.toLowerCase())) continue
    const r = bestUp(up, key, seen)
    if (r.d < best.d) best = { d: r.d, chain: [w, ...r.chain] }
  }
  reach.set(w.id, best)
  return best
}
const lines = {}
for (const r of RIVERS) {
  const named = streams.filter((w) => w.tags.name?.toLowerCase().includes(r.key.toLowerCase()))
  reach.clear()
  const ways = new Map(named.map((w) => [w.id, w]))
  for (const w of named) for (const u of bestUp(w, r.key).chain) ways.set(u.id, u)
  lines[r.key] = [...ways.values()].map(coordsOf)
}

function zoneFor(which) {
  const polys = [turf.circle(SUMMIT, RADIUS_KM, { steps: 128, units: 'kilometers' })]
  const channels = []
  for (const r of RIVERS) {
    const km = which === 'prev' ? r.prevKm : r.km
    for (const coords of lines[r.key] ?? []) {
      for (const part of clip(coords, km)) {
        const ls = turf.lineString(part, { river: r.label, km })
        channels.push(ls)
        polys.push(turf.buffer(ls, BUFFER_KM, { units: 'kilometers', steps: 6 }))
      }
    }
  }
  let zone = turf.union(turf.featureCollection(polys))
  zone = turf.simplify(zone, { tolerance: 0.00015, highQuality: true })
  zone = turf.truncate(zone, { precision: 5 })
  return { zone, channels }
}

const cur = zoneFor('cur')
const prev = zoneFor('prev')
for (const r of RIVERS) {
  const near = Math.min(...(lines[r.key] ?? [[[0, 0]]]).flat().map(dist))
  console.error(`${r.label}: ${(lines[r.key] ?? []).length} ruas, titik terdekat ${near.toFixed(2)} km`)
}

// Label sungai: titik di ujung zona (jarak maks) tiap sungai.
const riverLabels = RIVERS.map((r) => {
  const ch = cur.channels.filter((c) => c.properties.river === r.label)
  let best = null
  for (const c of ch) for (const p of c.geometry.coordinates) if (!best || dist(p) > dist(best)) best = p
  return best && { name: r.label, km: r.km, lng: +best[0].toFixed(5), lat: +best[1].toFixed(5) }
}).filter(Boolean)

const pois = JSON.parse(fs.readFileSync(path.join(osmDir, 'pois.json'), 'utf8')).elements
const pt = (e) => (e.type === 'node' ? [e.lon, e.lat] : [e.center.lon, e.center.lat])
const villages = pois.filter((e) => e.tags.place === 'village').map((e) => ({ name: e.tags.name, p: pt(e) }))
const desaOf = (p) => villages.reduce((a, v) => (turf.distance(p, v.p) < turf.distance(p, a.p) ? v : a)).name

function typeOf(t) {
  if (t.amenity === 'school' || t.amenity === 'kindergarten') return 'Sekolah'
  if (['clinic', 'hospital', 'doctors'].includes(t.amenity) || t.healthcare) return 'Faskes'
  if (t.landuse === 'quarry') return 'Tambang'
  if (t.tourism && /basecamp|pendakian|^pos |camp |pasar bubrah|selo/i.test(t.name ?? '')) return 'Pendakian'
  if (t.tourism) return 'Wisata'
  if (t.place === 'hamlet' || t.place === 'village' || t.amenity === 'townhall' || t.office === 'government' || t.amenity === 'village_hall') return 'Desa'
  return null
}

const all = []
for (const e of pois) {
  const t = e.tags
  const type = typeOf(t)
  if (!type || t.natural === 'peak' || t.name === 'Gunung Merapi' || t.name === 'Ketep' || /[\u3400-\u9fff]/.test(t.name ?? '')) continue
  const p = pt(e)
  // Tanpa nama di OSM: beri nama deskriptif dari jenis + sungai terdekat.
  if (!t.name) {
    if (type !== 'Tambang' && type !== 'Wisata') continue
    const near = cur.channels.reduce((a, c) => { const d = turf.pointToLineDistance(p, c); return d < a.d ? { d, r: c.properties.river } : a }, { d: 99 })
    if (near.d > 1) continue
    t.name = (type === 'Tambang' ? 'Tambang pasir ' : 'Titik pandang ') + near.r
    t.unnamed = 'yes'
  }
  const inCur = turf.booleanPointInPolygon(p, cur.zone)
  const inPrev = turf.booleanPointInPolygon(p, prev.zone)
  all.push({
    osm: `${e.type}/${e.id}`,
    name: t.name.trim(),
    type,
    place: t.place,
    desa: desaOf(p),
    km: +dist(p).toFixed(1),
    lng: +p[0].toFixed(5),
    lat: +p[1].toFixed(5),
    inCur,
    inPrev,
    unnamed: t.unnamed === 'yes' || undefined,
  })
}
// Satu tempat bisa tercatat dua kali (node + way): buang nama sama yang berjarak < 300 m.
const kept = []
const inside = all.filter((s) => {
  if (!s.inCur) return false
  const dup = kept.some((k) => k.name.toLowerCase() === s.name.toLowerCase() && turf.distance([k.lng, k.lat], [s.lng, s.lat]) < 0.3)
  if (dup) return false
  kept.push(s)
  return true
})
const summary = {}
for (const s of inside) {
  const k = `${s.type}${s.inPrev ? '' : ' (baru)'}`
  summary[k] = (summary[k] ?? 0) + 1
}
console.error('di dalam zona:', inside.length, summary)

fs.writeFileSync(
  outFile,
  JSON.stringify({
    summit: SUMMIT,
    zone: cur.zone,
    prevZone: prev.zone,
    channels: turf.truncate(turf.featureCollection(cur.channels), { precision: 5 }),
    riverLabels,
    inside,
    outside: all.filter((s) => !s.inCur && s.km <= 9 && s.type !== 'Desa'),
  })
)
console.error('tulis', outFile)
