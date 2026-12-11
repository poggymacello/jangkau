// Menulis src/features/jangkau/lapangan/trails-geo.ts dari hasil kueri Overpass trails.ql.
// Pakai: curl --data-urlencode "data@scripts/merapi/trails.ql" https://overpass-api.de/api/interpreter -o trails.json
//        node scripts/merapi/trails.mjs trails.json
import { readFileSync, writeFileSync } from 'node:fs'

const src = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const nodes = new Map()
const ways = new Map()
for (const e of src.elements) {
  if (e.type === 'node') nodes.set(e.id, e)
  if (e.type === 'way' && (!ways.has(e.id) || e.tags)) ways.set(e.id, e)
}
const r5 = (n) => Math.round(n * 1e5) / 1e5
const coords = (id) => ways.get(id).nodes.map((n) => [r5(nodes.get(n).lon), r5(nodes.get(n).lat)])
const join = (...ids) => {
  const out = []
  for (const id of ids) {
    const c = coords(id)
    out.push(...(out.length ? c.slice(1) : c))
  }
  return out
}
const pt = (id) => [r5(nodes.get(id).lon), r5(nodes.get(id).lat)]

// Relasi OSM 17254520 "Gunung Merapi (New Selo BC)" dan 17254521 "Gunung Merapi (Sapuangin BC)",
// dipotong di Pasar Bubrah. Ruas basecamp Barameru ke New Selo ditambah garis lurus.
const selo = [pt(4467730722), ...join(262444906)]
const sapuangin = join(1426821733, 692348474)

const out = `/**
 * DIBUAT OTOMATIS oleh scripts/merapi/trails.mjs dari OpenStreetMap (Overpass, 11 Des 2026).
 * Jalur: relasi 17254520 (New Selo BC) dan 17254521 (Sapuangin BC), sampai Pasar Bubrah.
 * Data peta © kontributor OpenStreetMap, ODbL. Jangan diedit tangan.
 */
export const SELO_LINE: [number, number][] = ${JSON.stringify(selo)}
export const SAPUANGIN_LINE: [number, number][] = ${JSON.stringify(sapuangin)}
export const WAYPOINTS = ${JSON.stringify(
  [
    { id: 'bc-barameru', trail: 'selo', name: 'Basecamp Barameru', kind: 'basecamp', at: pt(4467730722) },
    { id: 'new-selo', trail: 'selo', name: 'New Selo', kind: 'shelter', at: pt(3655345914) },
    { id: 'selo-pos-1', trail: 'selo', name: 'Pos 1', kind: 'shelter', at: pt(6630465598) },
    { id: 'selo-pos-2', trail: 'selo', name: 'Pos II', kind: 'shelter', at: pt(13991232290) },
    { id: 'posko-sapuangin', trail: 'sapuangin', name: 'Posko Sapuangin', kind: 'basecamp', at: pt(6499015996) },
    { id: 'sap-pos-1', trail: 'sapuangin', name: 'Pos 1', kind: 'shelter', at: pt(13991232288) },
    { id: 'sap-pos-2', trail: 'sapuangin', name: 'Pos 2', kind: 'shelter', at: pt(8919733424) },
  ]
)} as const
`
writeFileSync(new URL('../../src/features/jangkau/lapangan/trails-geo.ts', import.meta.url), out)
console.log('selo', selo.length, 'sapuangin', sapuangin.length)
