/**
 * Latar halaman depan: medan asli Lewotobi Laki-laki (DEM Terrain Tiles) di MapLibre dengan gaya
 * peta dasbor: citra Sentinel-2 seperti gaya Satelit, dilembutkan, dengan bayangan dan garis kontur. Kamera mengorbit pelan; gelombang
 * jingga dari kawah melewati desa, dan tiap desa yang dilewati berubah hijau seperti status
 * "Diterima" di dasbor. Titik desa dari public/data/cerita-lewotobi.json (data halaman cerita).
 * Gelombang hanya ilustrasi jangkauan, bukan zona rekomendasi, jadi tidak memuat data MAGMA.
 */
import type { FeatureCollection, Point, Polygon } from 'geojson'
import mlcontour from 'maplibre-contour'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MlMap,
  StyleSpecification,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { CITRA_URL, DEM_ATTRIBUTION, DEM_URL } from '../jangkau/map-style'

/** Puncak Lewotobi Laki-laki, sama dengan pusat peta halaman cerita. */
export const PUNCAK: [number, number] = [122.7682, -8.5389]

// warna dari token dasbor (styles/theme.css dan zone-map.tsx)
const JINGGA = '#F08A1C'
const HIJAU = '#249057' // --received
const ABU = '#a39b91'
const KONTUR = '#8a5a2b'

const GAYA_MS = 50 // jeda pembaruan gelombang dan desa (~20 fps)
const R_MAKS = 26 // km, sedikit di atas radius data cerita (25 km)
const PERIODE = 14 // detik per gelombang
const TUMBUH = 9 // gelombang melebar, hampir rata supaya terlihat melewati desa satu per satu
const TAHAN = 2.5 // semua desa hijau, lalu memudar kembali

const dem = (): StyleSpecification['sources'][string] => ({
  type: 'raster-dem',
  tiles: [DEM_URL],
  encoding: 'terrarium',
  tileSize: 256,
  // z13 cukup untuk orbit beranda; z14 melipatgandakan jumlah tile di latar depan
  maxzoom: 13,
  attribution: DEM_ATTRIBUTION,
})

const GAYA: StyleSpecification = {
  version: 8,
  // dua sumber DEM: MapLibre menyarankan medan 3D dan bayangan tidak berbagi sumber
  sources: {
    'dem-medan': dem(),
    'dem-warna': dem(),
    // citra sama dengan gaya Satelit dasbor; edisi 2016 karena berlisensi CC BY 4.0
    citra: {
      type: 'raster',
      tiles: [CITRA_URL],
      tileSize: 256,
      maxzoom: 13,
      attribution:
        'Citra: Sentinel-2 cloudless 2016 oleh EOX IT Services GmbH, CC BY 4.0 (berisi data Copernicus Sentinel 2016 yang diolah)',
    },
  },
  terrain: { source: 'dem-medan', exaggeration: 1.7 },
  sky: {
    // langit dan kabut senada latar dasbor, medan jauh larut ke putih hangat
    'sky-color': '#f6f4f0',
    'horizon-color': '#efebe4',
    'fog-color': '#f2efe9',
    'sky-horizon-blend': 0.8,
    'horizon-fog-blend': 0.9,
    'fog-ground-blend': 0.3,
    'atmosphere-blend': 0,
  },
  layers: [
    {
      id: 'dasar',
      type: 'background',
      paint: { 'background-color': '#f3f1ed' },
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
          -400,
          '#d6dee2',
          0,
          '#dfe6e9',
          1,
          '#f5f3ef',
          400,
          '#f0ece5',
          900,
          '#eae4da',
          1400,
          '#e3dacd',
          1700,
          '#dbcfbf',
        ],
      },
    },
    {
      // tekstur warna asli (hutan, lereng, aliran lava), dilembutkan supaya senada halaman terang
      id: 'citra',
      type: 'raster',
      source: 'citra',
      paint: {
        'raster-saturation': -0.05,
        'raster-contrast': 0.08,
        'raster-brightness-min': 0.18,
        'raster-brightness-max': 1,
        'raster-fade-duration': 0,
      },
    },
    {
      id: 'bayang',
      type: 'hillshade',
      source: 'dem-warna',
      paint: {
        // cahaya sore dari barat laut, warna bayangan sama dengan relief dasbor
        'hillshade-method': 'igor',
        'hillshade-illumination-anchor': 'map',
        'hillshade-illumination-direction': 300,
        'hillshade-exaggeration': 0.45,
        'hillshade-shadow-color': '#3a3027',
        'hillshade-highlight-color': 'rgba(255,250,240,0.5)',
        'hillshade-accent-color': '#6f6257',
      },
    },
  ],
}

const KOSONG: FeatureCollection = { type: 'FeatureCollection', features: [] }

function lingkar(km: number, n = 72): [number, number][] {
  const [lon, lat] = PUNCAK
  const dx = km / (111.32 * Math.cos((lat * Math.PI) / 180))
  const dy = km / 110.574
  const c: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    c.push([lon + dx * Math.cos(a), lat + dy * Math.sin(a)])
  }
  return c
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

type MapLib = Parameters<
  InstanceType<typeof mlcontour.DemSource>['setupMaplibre']
>[0]
let demKontur: InstanceType<typeof mlcontour.DemSource> | null = null

/** Garis kontur dibuat di browser dari tile elevasi yang sama, seperti gaya Kontur dasbor. */
function ubinKontur(lib: MapLib) {
  if (!demKontur) {
    demKontur = new mlcontour.DemSource({
      url: DEM_URL,
      encoding: 'terrarium',
      maxzoom: 12,
      worker: true,
      id: 'beranda-dem',
    })
    demKontur.setupMaplibre(lib)
  }
  return demKontur.contourProtocolUrl({
    thresholds: {
      10: [200, 1000],
      11: [100, 500],
      12: [100, 500],
      13: [50, 250],
      14: [50, 250],
    },
    elevationKey: 'ele',
    levelKey: 'level',
    contourLayer: 'contours',
    overzoom: 1,
  })
}

function pasang(map: MlMap, lib: MapLib) {
  map.addSource('kontur', {
    type: 'vector',
    tiles: [ubinKontur(lib)],
    maxzoom: 15,
  })
  map.addLayer({
    id: 'kontur',
    type: 'line',
    source: 'kontur',
    'source-layer': 'contours',
    paint: {
      'line-color': KONTUR,
      'line-opacity': ['match', ['get', 'level'], 1, 0.4, 0.16],
      'line-width': ['match', ['get', 'level'], 1, 0.9, 0.5],
    },
  })

  map.addSource('gelombang', { type: 'geojson', data: KOSONG })
  map.addSource('desa', {
    type: 'geojson',
    data: KOSONG,
    attribution: 'Desa: COD-AB Indonesia (BPS, lewat OCHA ROAP)',
  })

  map.addLayer({
    id: 'gelombang-isi',
    type: 'fill',
    source: 'gelombang',
    paint: { 'fill-color': JINGGA, 'fill-opacity': 0 },
  })
  map.addLayer({
    id: 'gelombang',
    type: 'line',
    source: 'gelombang',
    paint: { 'line-color': JINGGA, 'line-width': 2.5, 'line-opacity': 0 },
  })
  map.addLayer(
    {
      id: 'gelombang-pendar',
      type: 'line',
      source: 'gelombang',
      paint: {
        'line-color': JINGGA,
        'line-width': 12,
        'line-blur': 8,
        'line-opacity': 0,
      },
    },
    'gelombang'
  )
  map.addLayer({
    id: 'desa-abu',
    type: 'circle',
    source: 'desa',
    paint: {
      'circle-color': ABU,
      'circle-radius': 3.6,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.5,
      'circle-pitch-alignment': 'viewport',
    },
  })
  map.addLayer({
    id: 'desa-denyut',
    type: 'circle',
    source: 'desa',
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-radius': 0,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.5,
      'circle-stroke-opacity': 0,
      'circle-pitch-alignment': 'viewport',
    },
  })
  map.addLayer({
    id: 'desa-hijau',
    type: 'circle',
    source: 'desa',
    paint: {
      'circle-color': HIJAU,
      'circle-radius': 4.4,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.8,
      'circle-opacity': 0,
      'circle-stroke-opacity': 0,
      'circle-pitch-alignment': 'viewport',
    },
  })
}

const keluar = (x: number) => 1 - Math.pow(1 - x, 3)
const halus = (x: number) => x * x * (3 - 2 * x)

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

/** Kamera mulai dari detik ke-9, saat turun dari atas sudah selesai: sudut pandang pertama sama
 * dengan poster di belakang peta, dan tile yang dimuat sebelum peta tampil adalah tile orbit. */
const T_AWAL = 9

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

/** Keadaan gelombang pada detik siklus: radius, kekuatan garis, dan kehadiran warna hijau. */
function gelombangPada(tc: number) {
  if (tc < TUMBUH) {
    const p = tc / TUMBUH
    return {
      r: R_MAKS * (1 - Math.pow(1 - p, 1.4)),
      garis: 1 - 0.5 * p,
      hijau: 1,
    }
  }
  const sisa = PERIODE - TUMBUH - TAHAN
  if (tc < TUMBUH + TAHAN) return { r: R_MAKS, garis: 0.4, hijau: 1 }
  const u = halus((tc - TUMBUH - TAHAN) / sisa)
  return { r: R_MAKS, garis: 0.4 * (1 - u), hijau: 1 - u }
}

type Opsi = {
  reduce: boolean
  onSiap: () => void
  /** posisi kawah di layar (px) tiap bingkai, untuk penanda gunung */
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
    : kamera(T_AWAL, el.clientWidth, d)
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

  let tGaya = -1e9
  const bingkai = (now: number) => {
    if (mati) return
    const t = T_AWAL + (now - t0) / 1000
    map.jumpTo(kamera(t, el.clientWidth, d))
    if (now - tGaya >= GAYA_MS) {
      tGaya = now
      perbaruiGaya(t)
    }

    // selama kamera masih turun, d baru berpengaruh sebagian (d * k), jadi penyetelan ikut ditahan
    const k = majuKe(t)
    const y = kawahKeLayar()
    if (k > 0.5) setel(y, k)
    raf = requestAnimationFrame(bingkai)
  }

  /** Gelombang dan desa. setData dan setPaintProperty berat (worker dan evaluasi ulang gaya),
   * jadi tidak dijalankan tiap bingkai. */
  const perbaruiGaya = (t: number) => {
    // gelombang pertama mulai sedetik setelah peta tampil
    const tg = t - T_AWAL - 1
    const g =
      tg > 0 ? gelombangPada(tg % PERIODE) : { r: -1, garis: 0, hijau: 0 }
    const src = map.getSource('gelombang') as GeoJSONSource | undefined
    if (src) {
      const isi: Polygon | FeatureCollection =
        g.r > 0 ? { type: 'Polygon', coordinates: [lingkar(g.r)] } : KOSONG
      src.setData(isi)
    }
    map.setPaintProperty('gelombang', 'line-opacity', g.garis)
    map.setPaintProperty('gelombang-pendar', 'line-opacity', 0.35 * g.garis)
    map.setPaintProperty('gelombang-isi', 'fill-opacity', 0.07 * g.garis)

    // desa hijau begitu gelombang lewat; cincin denyut sesaat setelahnya
    const lewat: ExpressionSpecification = ['-', g.r, ['get', 'km']]
    const sudah: ExpressionSpecification = ['>=', lewat, 0]
    map.setPaintProperty('desa-hijau', 'circle-opacity', [
      'case',
      sudah,
      g.hijau,
      0,
    ])
    map.setPaintProperty('desa-hijau', 'circle-stroke-opacity', [
      'case',
      sudah,
      g.hijau,
      0,
    ])
    map.setPaintProperty('desa-denyut', 'circle-radius', [
      'interpolate',
      ['linear'],
      ['max', lewat, 0],
      0,
      4,
      2,
      18,
    ])
    map.setPaintProperty('desa-denyut', 'circle-stroke-opacity', [
      'case',
      sudah,
      ['interpolate', ['linear'], lewat, 0, 0.8, 2, 0],
      0,
    ])
  }

  map.on('load', () => {
    if (mati) return
    pasang(map, lib as unknown as MapLib)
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
        setelDiam()
        map.on('resize', setelDiam)
        return
      }
      t0 = performance.now()
      raf = requestAnimationFrame(bingkai)
    }
    map.once('idle', tunjuk)
    // jangan menunggu semua tile cakrawala; poster di belakang menutup sisa yang belum termuat
    window.setTimeout(tunjuk, 2500)
  })

  return () => {
    mati = true
    cancelAnimationFrame(raf)
    ac.abort()
    map.remove()
  }
}
