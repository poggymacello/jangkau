// Nama desa/kecamatan dari Nominatim reverse (1 permintaan/detik), di-cache.
import fs from 'node:fs'
const [inFile, cacheFile] = process.argv.slice(2)
const d = JSON.parse(fs.readFileSync(inFile, 'utf8'))
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {}
for (const s of d.inside) {
  if (cache[s.osm]) continue
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${s.lat}&lon=${s.lng}&zoom=14&accept-language=id`
  const r = await fetch(url, { headers: { 'User-Agent': 'jangkau-prototype/0.1 (hackathon demo)' } })
  const j = await r.json()
  const a = j.address ?? {}
  cache[s.osm] = { desa: a.village ?? a.hamlet ?? a.suburb ?? a.town ?? null, kec: a.city_district ?? a.municipality ?? a.county ?? null, kab: a.county ?? a.city ?? null, raw: a }
  console.error(s.name, '->', cache[s.osm].desa, '/', cache[s.osm].kec, '/', cache[s.osm].kab)
  fs.writeFileSync(cacheFile, JSON.stringify(cache))
  await new Promise((r) => setTimeout(r, 1200))
}
