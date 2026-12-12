/**
 * Peta cerita: MapLibre dengan medan DEM yang sama dengan dasbor, tanpa interaksi pengguna.
 * Lapisan zona dan lokasi diperbarui secara imperatif dari loop animasi.
 */
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import type { ExpressionSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { DEM_ATTRIBUTION, DEM_URL, skyFor, stylesFor } from '../jangkau/map-style'
import type { Bagian, Cerita, Tahap } from './data'

export const ORANGE = '#F08A1C'
const PUTIH = '#f4efe8'
const KOSONG: FeatureCollection = { type: 'FeatureCollection', features: [] }

export async function buatPeta(el: HTMLElement): Promise<MlMap> {
  const lib = await import('maplibre-gl')
  if (!lib.getWorkerUrl()) lib.setWorkerUrl(maplibreWorkerUrl)
  return new lib.Map({
    container: el,
    style: stylesFor('satelit').dark,
    interactive: false,
    attributionControl: { compact: true },
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    maxPitch: 80,
    fadeDuration: 0,
    maxTileCacheSize: 1200,
    center: [122.7682, -8.5389],
    zoom: 10,
  })
}

export function pasangLapisan(map: MlMap, c: Cerita) {
  if (map.getLayer('place-label')) map.setLayoutProperty('place-label', 'visibility', 'none')
  map.addSource('jk-terrain', {
    type: 'raster-dem',
    tiles: [DEM_URL],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 15,
    attribution: DEM_ATTRIBUTION,
  })
  map.setTerrain({ source: 'jk-terrain', exaggeration: 1.5 })
  map.setSky(skyFor(true))

  map.addSource('zona-lama', { type: 'geojson', data: KOSONG })
  map.addSource('zona', { type: 'geojson', data: KOSONG })
  map.addSource('lokasi', {
    type: 'geojson',
    attribution: Object.values(c.sumber_lokasi).join(' · '),
    data: {
      type: 'FeatureCollection',
      features: c.lokasi.map((l) => ({
        type: 'Feature',
        properties: { masuk: c.masuk.get(l.id) ?? -1, akhir: c.akhir.some((a) => a.id === l.id) },
        geometry: { type: 'Point', coordinates: l.titik },
      })),
    },
  })
  map.addSource('puncak', {
    type: 'geojson',
    data: { type: 'Point', coordinates: c.gunung.puncak },
  })

  map.addLayer({
    id: 'zona-lama-garis',
    type: 'line',
    source: 'zona-lama',
    paint: { 'line-color': '#e9e2d8', 'line-width': 1.25, 'line-dasharray': [1, 2], 'line-opacity': 0 },
  })
  map.addLayer({
    id: 'zona-isi',
    type: 'fill',
    source: 'zona',
    paint: { 'fill-color': ORANGE, 'fill-opacity': 0.22 },
  })
  map.addLayer({
    id: 'zona-garis',
    type: 'line',
    source: 'zona',
    paint: { 'line-color': ORANGE, 'line-width': 2.2 },
  })
  map.addLayer({
    id: 'lokasi-baru',
    type: 'circle',
    source: 'lokasi',
    filter: ['==', ['get', 'masuk'], -2],
    paint: {
      'circle-radius': 13,
      'circle-color': ORANGE,
      'circle-opacity': 0.35,
      'circle-blur': 0.4,
      'circle-pitch-alignment': 'map',
    },
  })
  map.addLayer({
    id: 'lokasi-titik',
    type: 'circle',
    source: 'lokasi',
    paint: {
      'circle-radius': 3.5,
      'circle-color': PUTIH,
      'circle-stroke-color': 'rgba(20,18,16,0.7)',
      'circle-stroke-width': 1,
      'circle-opacity': 0,
      'circle-stroke-opacity': 0,
    },
  })
  map.addLayer({
    id: 'puncak',
    type: 'circle',
    source: 'puncak',
    paint: {
      'circle-radius': 5,
      'circle-color': '#c4152b',
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  })
}

// ---------- geometri ----------

function skala(pt: Position, s: [number, number], f: number): Position {
  return [s[0] + (pt[0] - s[0]) * f, s[1] + (pt[1] - s[1]) * f]
}

function skalaPoligon(g: Polygon | MultiPolygon, s: [number, number], f: number): Polygon | MultiPolygon {
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map((r) => r.map((p) => skala(p, s, f))) }
  return {
    type: 'MultiPolygon',
    coordinates: g.coordinates.map((poly) => poly.map((r) => r.map((p) => skala(p, s, f)))),
  }
}

/**
 * Irisan sektor dari engine (pusat + busur) menjadi pita di luar radius r km, supaya
 * isi sektor tidak menumpuk dengan isi lingkaran saat keduanya tumbuh terpisah.
 */
function pitaSektor(b: Bagian, s: [number, number], f: number, rKm: number): Polygon | null {
  const R = b.km * f
  if (R <= rKm + 1e-6) return null
  const busur = b.geom.coordinates[0].filter((p) => Math.abs(p[0] - s[0]) + Math.abs(p[1] - s[1]) > 1e-6)
  const luar = busur.map((p) => skala(p, s, f))
  const dalam = rKm > 0 ? busur.map((p) => skala(p, s, rKm / b.km)).reverse() : [s]
  const ring = [...luar, ...dalam]
  ring.push(ring[0])
  return { type: 'Polygon', coordinates: [ring] }
}

const fitur = (geometry: Polygon | MultiPolygon): Feature => ({ type: 'Feature', properties: {}, geometry })

/**
 * Bagian zona dengan faktor tumbuh masing-masing (0..1). Bila semua bagian penuh,
 * geometri gabungan engine yang digambar, jadi bentuk akhirnya persis hasil Jangkau.
 */
export function zonaTumbuh(t: Tahap, tumbuh: number[], s: [number, number]): FeatureCollection {
  if (tumbuh.every((f) => f >= 0.999)) return { type: 'FeatureCollection', features: [fitur(t.geom)] }
  const fs: Feature[] = []
  const radius = t.bagian.findIndex((b) => b.jenis === 'radius')
  const rKm = radius >= 0 ? t.bagian[radius].km * tumbuh[radius] : 0
  t.bagian.forEach((b, i) => {
    const f = tumbuh[i]
    if (f <= 0.001) return
    if (b.jenis === 'radius') fs.push(fitur(skalaPoligon(b.geom, s, f)))
    else {
      const pita = pitaSektor(b, s, f, rKm)
      if (pita) fs.push(fitur(pita))
    }
  })
  return { type: 'FeatureCollection', features: fs }
}

export const zonaPenuh = (t: Tahap): FeatureCollection => ({ type: 'FeatureCollection', features: [fitur(t.geom)] })

/** Ganti isi sumber GeoJSON. */
export function isiSumber(map: MlMap, id: string, data: FeatureCollection) {
  map.getSource<GeoJSONSource>(id)?.setData(data)
}

export const ZONA_KOSONG = KOSONG

// ---------- gaya lokasi ----------

/** Warna titik lokasi: oranye bila sudah di zona tahap `terap`. */
export function gayaLokasi(map: MlMap, terap: number, sorotAkhir: boolean) {
  const diZona: ExpressionSpecification = ['all', ['>=', ['get', 'masuk'], 0], ['<=', ['get', 'masuk'], terap]]
  map.setPaintProperty('lokasi-titik', 'circle-color', ['case', diZona, ORANGE, PUTIH])
  map.setPaintProperty('lokasi-titik', 'circle-radius', ['case', diZona, 5, 3.5])
  map.setFilter('lokasi-baru', ['==', ['get', 'masuk'], sorotAkhir || terap < 0 ? -2 : terap])
}
