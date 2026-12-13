/**
 * Latar halaman depan: medan asli Lewotobi Laki-laki (DEM Terrain Tiles) di MapLibre, diwarnai
 * seperti bara. Kamera mengorbit pelan; gelombang jangkauan dari kawah menyalakan titik desa yang
 * dilewatinya. Titik desa dari public/data/cerita-lewotobi.json, berkas yang sama dengan halaman cerita.
 */
import type { FeatureCollection, LineString, Point } from 'geojson'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MlMap,
  StyleSpecification,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { DEM_ATTRIBUTION, DEM_URL } from '../jangkau/map-style'

/** Puncak Lewotobi Laki-laki, sama dengan pusat peta halaman cerita. */
export const PUNCAK: [number, number] = [122.7682, -8.5389]

const R_MAKS = 26 // km, sedikit di atas radius data cerita (25 km)
const PERIODE = 11 // detik per gelombang
const TUMBUH = 7.5 // detik gelombang melebar, sisanya jeda

const dem = (): StyleSpecification['sources'][string] => ({
  type: 'raster-dem',
  tiles: [DEM_URL],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 14,
  attribution: DEM_ATTRIBUTION,
})

const GAYA: StyleSpecification = {
  version: 8,
  // dua sumber DEM: MapLibre menyarankan medan 3D dan bayangan tidak berbagi sumber
  sources: { 'dem-medan': dem(), 'dem-warna': dem() },
  terrain: { source: 'dem-medan', exaggeration: 1.7 },
  sky: {
    // medan jauh larut ke kabut hangat, langit gelap di atasnya
    'sky-color': '#060303',
    'horizon-color': '#3a1509',
    'fog-color': '#3a1509',
    'sky-horizon-blend': 0.7,
    'horizon-fog-blend': 1,
    'fog-ground-blend': 0.2,
    'atmosphere-blend': 0,
  },
  layers: [
    {
      id: 'dasar',
      type: 'background',
      paint: { 'background-color': '#0a0605' },
    },
    {
      id: 'warna',
      type: 'color-relief',
      source: 'dem-warna',
      paint: {
        'color-relief-color': [
          'interpolate',
          ['linear'],
          ['elevation'],
          // laut gelap hangat, memantulkan pijar; darat mulai di 1 m
          -400,
          '#0b0605',
          0,
          '#130a07',
          1,
          '#120b07',
          250,
          '#170d08',
          700,
          '#24130a',
          1100,
          '#3a1b0c',
          1350,
          '#5e2710',
          1500,
          '#8c3c13',
          1600,
          '#b8541a',
        ],
      },
    },
    {
      id: 'bayang',
      type: 'hillshade',
      source: 'dem-warna',
      paint: {
        'hillshade-method': 'igor',
        'hillshade-illumination-anchor': 'map',
        'hillshade-illumination-direction': 300,
        'hillshade-exaggeration': 0.85,
        'hillshade-shadow-color': '#020101',
        'hillshade-highlight-color': 'rgba(255, 168, 96, 0.38)',
        'hillshade-accent-color': '#1a0c06',
      },
    },
  ],
}

const KOSONG: FeatureCollection = { type: 'FeatureCollection', features: [] }

function cincin(km: number, n = 120): LineString {
  const [lon, lat] = PUNCAK
  const dx = km / (111.32 * Math.cos((lat * Math.PI) / 180))
  const dy = km / 110.574
  const c: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    c.push([lon + dx * Math.cos(a), lat + dy * Math.sin(a)])
  }
  return { type: 'LineString', coordinates: c }
}

async function muatDesa(
  signal: AbortSignal
): Promise<FeatureCollection<Point>> {
  const r = await fetch('/data/cerita-lewotobi.json', { signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const d = (await r.json()) as {
    lokasi: { jenis: string; titik: [number, number]; jarak_km: number }[]
  }
  return {
    type: 'FeatureCollection',
    features: d.lokasi
      .filter((l) => l.jenis === 'desa')
      .map((l) => ({
        type: 'Feature',
        properties: { km: l.jarak_km },
        geometry: { type: 'Point', coordinates: l.titik },
      })),
  }
}

function pasang(map: MlMap) {
  map.addSource('gelombang', { type: 'geojson', data: KOSONG })
  map.addSource('desa', {
    type: 'geojson',
    data: KOSONG,
    attribution: 'Desa: COD-AB Indonesia (BPS, lewat OCHA ROAP)',
  })
  map.addSource('kawah', {
    type: 'geojson',
    data: { type: 'Point', coordinates: PUNCAK },
  })

  map.addLayer({
    id: 'gelombang-pendar',
    type: 'line',
    source: 'gelombang',
    paint: {
      'line-color': '#ff5a1a',
      'line-width': 16,
      'line-blur': 12,
      'line-opacity': 0,
    },
  })
  map.addLayer({
    id: 'gelombang',
    type: 'line',
    source: 'gelombang',
    paint: { 'line-color': '#ffc27a', 'line-width': 1.6, 'line-opacity': 0 },
  })
  map.addLayer({
    id: 'desa-pendar',
    type: 'circle',
    source: 'desa',
    paint: {
      'circle-color': '#ff7a1f',
      'circle-radius': 0,
      'circle-blur': 1,
      'circle-opacity': 0.75,
    },
  })
  map.addLayer({
    id: 'desa',
    type: 'circle',
    source: 'desa',
    paint: {
      'circle-color': '#ffe2bd',
      'circle-radius': 2.2,
      'circle-opacity': 0.25,
    },
  })
  map.addLayer({
    id: 'kawah-pendar',
    type: 'circle',
    source: 'kawah',
    paint: {
      'circle-color': '#ff4d12',
      'circle-radius': 70,
      'circle-blur': 1,
      'circle-opacity': 0.5,
      'circle-pitch-alignment': 'viewport',
    },
  })
  map.addLayer({
    id: 'kawah-inti',
    type: 'circle',
    source: 'kawah',
    paint: {
      'circle-color': '#ffd99a',
      'circle-radius': 4,
      'circle-blur': 0.6,
      'circle-pitch-alignment': 'viewport',
    },
  })
}

const halus = (x: number) => x * x * (3 - 2 * x)
const keluar = (x: number) => 1 - Math.pow(1 - x, 3)

/**
 * Titik pandang d km di depan puncak (searah pandangan) pada ketinggian tetap, supaya kerucut
 * jatuh di bawah tengah layar tanpa padding kamera (padding membuat langit MapLibre bergeser).
 */
function pusat(bearing: number, d: number): [number, number] {
  const b = (bearing * Math.PI) / 180
  const lat = PUNCAK[1]
  return [
    PUNCAK[0] + (d * Math.sin(b)) / (111.32 * Math.cos((lat * Math.PI) / 180)),
    lat + (d * Math.cos(b)) / 110.574,
  ]
}

const TINGGI_PANDANG = 2000 // m, di bawah puncak yang dibesarkan 1,7x (sekitar 2.700 m)
/** Kawah dijaga di 66% tinggi layar, di bawah blok teks, apa pun ukuran layarnya. */
const SASARAN_Y = 0.66
const PENGUAT = 0.003 // km per px selisih, kecil supaya mendekat halus tanpa berayun

const majuKe = (t: number) => keluar(Math.min(1, t / 9))

/** Kamera pada detik t sejak peta tampil. Awal: turun dari atas, lalu mengorbit pelan. */
function kamera(t: number, lebar: number, d: number) {
  const hp = lebar < 640
  const k = majuKe(t)
  const bearing = -70 + t * 2.2 + 35 * (1 - k)
  return {
    center: pusat(bearing, d * k),
    elevation: TINGGI_PANDANG * k,
    zoom: (hp ? 11.6 : 12.1) - 1.3 * (1 - k) + 0.1 * Math.sin(t * 0.07),
    pitch: 28 + (72 - 28) * k + 2.5 * Math.sin(t * 0.11),
    bearing,
  }
}

const KAMERA_DIAM = {
  elevation: TINGGI_PANDANG,
  zoom: 12,
  pitch: 72,
  bearing: 18,
}

type Opsi = {
  reduce: boolean
  onSiap: () => void
  /** posisi kawah di layar (px) tiap bingkai, untuk asal bara dan label */
  onKawah: (x: number, y: number) => void
}

export async function mulaiLatar(
  el: HTMLElement,
  o: Opsi
): Promise<() => void> {
  const lib = await import('maplibre-gl')
  if (!lib.getWorkerUrl()) lib.setWorkerUrl(maplibreWorkerUrl)
  let d = 4.4 // km titik pandang di depan puncak, disetel terus supaya kawah di SASARAN_Y
  const awal = o.reduce
    ? { ...KAMERA_DIAM, center: pusat(KAMERA_DIAM.bearing, d) }
    : kamera(0, el.clientWidth, d)
  const map = new lib.Map({
    container: el,
    style: GAYA,
    interactive: false,
    attributionControl: false,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    maxPitch: 80,
    fadeDuration: 0,
    centerClampedToGround: false,
    ...awal,
  })

  const ac = new AbortController()
  let raf = 0
  let mati = false
  let t0 = 0

  const kawahKeLayar = () => {
    const p = map.project(PUNCAK)
    o.onKawah(p.x, p.y)
    return p.y
  }
  const setel = (y: number, bobot: number) => {
    d = Math.min(
      14,
      Math.max(0, d + (el.clientHeight * SASARAN_Y - y) * PENGUAT * bobot)
    )
  }
  /** kamera diam: cari d sekali (dan saat ukuran berubah) */
  const setelDiam = () => {
    for (let i = 0; i < 60; i++) {
      map.jumpTo({ ...KAMERA_DIAM, center: pusat(KAMERA_DIAM.bearing, d) })
      setel(map.project(PUNCAK).y, 1)
    }
    kawahKeLayar()
  }

  const bingkai = (now: number) => {
    if (mati) return
    const t = (now - t0) / 1000
    map.jumpTo(kamera(t, el.clientWidth, d))

    // gelombang jangkauan, mulai setelah kamera hampir selesai turun
    const tg = t - 5
    let r = -10
    let terang = 0.22
    let lineOp = 0
    if (tg > 0) {
      const tc = tg % PERIODE
      if (tc < TUMBUH) {
        const p = tc / TUMBUH
        r = R_MAKS * keluar(p)
        lineOp = 1 - p * p
        terang = 0.8
      } else {
        r = 999
        terang = 0.8 - 0.58 * halus((tc - TUMBUH) / (PERIODE - TUMBUH))
      }
    }
    const src = map.getSource('gelombang') as GeoJSONSource | undefined
    if (src) src.setData(r > 0 && r < R_MAKS ? cincin(r) : KOSONG)
    map.setPaintProperty('gelombang', 'line-opacity', lineOp)
    map.setPaintProperty('gelombang-pendar', 'line-opacity', lineOp * 0.55)
    const jarak: ExpressionSpecification = ['abs', ['-', ['get', 'km'], r]]
    map.setPaintProperty('desa', 'circle-opacity', [
      'max',
      ['case', ['<', ['get', 'km'], r], terang, 0.22],
      ['interpolate', ['linear'], jarak, 0, 1, 1.4, 0],
    ])
    map.setPaintProperty('desa-pendar', 'circle-radius', [
      'interpolate',
      ['linear'],
      jarak,
      0,
      18,
      1.4,
      0,
    ])

    // kawah berdenyut tidak teratur
    const f = 0.5 + 0.12 * Math.sin(t * 6.1) + 0.08 * Math.sin(t * 13.7 + 1.3)
    map.setPaintProperty('kawah-pendar', 'circle-opacity', f)
    map.setPaintProperty(
      'kawah-pendar',
      'circle-radius',
      64 + 10 * Math.sin(t * 1.7)
    )

    // selama kamera masih turun, d baru berpengaruh sebagian (d * k), jadi penyetelan ikut ditahan
    const k = majuKe(t)
    const y = kawahKeLayar()
    if (k > 0.5) setel(y, k)
    raf = requestAnimationFrame(bingkai)
  }

  map.on('load', () => {
    if (mati) return
    pasang(map)
    muatDesa(ac.signal)
      .then((fc) =>
        (map.getSource('desa') as GeoJSONSource | undefined)?.setData(fc)
      )
      .catch(() => {})
    let tampil = false
    const tunjuk = () => {
      if (tampil || mati) return
      tampil = true
      o.onSiap()
      if (o.reduce) {
        map.setPaintProperty('desa', 'circle-opacity', 0.6)
        setelDiam()
        map.on('resize', setelDiam)
        return
      }
      t0 = performance.now()
      raf = requestAnimationFrame(bingkai)
    }
    map.once('idle', tunjuk)
    window.setTimeout(tunjuk, 5000)
  })

  return () => {
    mati = true
    cancelAnimationFrame(raf)
    ac.abort()
    map.remove()
  }
}
