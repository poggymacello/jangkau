/**
 * Skenario simulasi Gunung Merapi.
 *
 * Nyata: posisi puncak, alur sungai, nama dan posisi lokasi (OpenStreetMap),
 * teks rekomendasi BPPTKG yang berlaku 2026, status Level III Siaga.
 * Simulasi: perubahan rekomendasi pukul 12:00 (Bedog, Krasak, Bebeng 5 → 7 km),
 * jam terbit, penanggung jawab, dan semua status konfirmasi.
 *
 * Alur: 09:00 rekomendasi diterima, 09:04 lembar ke 18 lokasi. 12:00 Krasak dan
 * Bebeng diperluas ke 7 km, 5 lokasi baru masuk zona. Jam skenario mulai 12:06 WIB.
 */
import { OSM_SITES, SUMMIT, ZONE } from './merapi-geo'

export type SiteType = 'Desa' | 'Sekolah' | 'Faskes' | 'Pendakian' | 'Tambang' | 'Wisata' | 'Pelabuhan'

export type AckStatus = 'unsent' | 'waiting' | 'silent' | 'escalated' | 'received'

export type Channel = 'app' | 'phone' | 'lora'
export const CHANNEL_LABEL: Record<Channel, string> = {
  app: 'Web',
  lora: 'Tombol LoRa',
  phone: 'Telepon',
}

export type Site = {
  id: string
  osm: string
  name: string
  type: SiteType
  desa: string
  kab: string
  km: number
  lng: number
  lat: number
  /** Alur sungai atau "radius 3 km" yang membuat lokasi ini masuk zona. */
  river: string
  zone: 'new' | 'inside'
  status: AckStatus
  /** Kanal konfirmasi: aplikasi web, telepon, atau tombol fisik di perangkat LoRa. */
  channel?: Channel
  sentAt?: string
  ackAt?: string
  ackBy?: string
  note?: string
  escalatedTo?: string
  lead: string
}

export const VOLCANO = {
  name: 'Gunung Merapi',
  short: 'Merapi',
  level: 3 as const,
  center: SUMMIT,
  /** Jangkauan zona turunan, untuk teks singkat. */
  zoneKm: '3–7',
  change: { from: 5, to: 7, rivers: 'Krasak dan Bebeng' },
  publishedDate: '11 Des 2026',
  publishedAt: '12:00',
}

/** Teks rekomendasi BPPTKG (laporan 2026). Bagian Bedog/Krasak/Bebeng 7 km = setelah simulasi perubahan. */
export const RECOMMENDATION = [
  'Potensi bahaya saat ini berupa guguran lava dan awan panas pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km, Sungai Bedog, Krasak, Bebeng sejauh maksimal 7 km. Pada sektor tenggara meliputi Sungai Woro sejauh maksimal 3 km dan Sungai Gendol 5 km. Sedangkan lontaran material vulkanik bila terjadi letusan eksplosif dapat menjangkau radius 3 km dari puncak.',
  'Masyarakat agar tidak melakukan kegiatan apa pun di daerah potensi bahaya.',
  'Masyarakat agar mengantisipasi gangguan akibat abu vulkanik dari erupsi Gunung Merapi serta mewaspadai bahaya lahar terutama saat terjadi hujan di seputar Gunung Merapi.',
]

const LEAD: Record<SiteType, string> = {
  Desa: 'Kepala Dusun',
  Sekolah: 'Kepala Sekolah',
  Faskes: 'Penanggung Jawab',
  Pendakian: 'Petugas Basecamp',
  Tambang: 'Mandor',
  Wisata: 'Pengelola Wisata',
  Pelabuhan: 'Pengelola Pelabuhan',
}

/** Status simulasi per lokasi. Yang tidak disebut: diterima lewat aplikasi. */
const SCENARIO: Record<string, Partial<Site>> = {
  'tambang-pasir-ilegal': { status: 'silent' },
  'camp-yoyok': { status: 'silent' },
  'pos-bayangan': { status: 'escalated', ackAt: '09:40', escalatedTo: 'Kepala Desa Samiran' },
  'kalitengah-kidul': {
    channel: 'phone',
    ackAt: '10:30',
    note: 'Sudah diumumkan lewat pengeras suara masjid.',
  },
  'paud-tunas-merapi': { lead: 'Kepala PAUD' },
  'pondok-pesantren-bidayatu-salihin': { lead: 'Pengasuh Pondok' },
  'tk-indriyasana': { lead: 'Kepala TK' },
  'bunker-kaliadem': { lead: 'Koordinator Jip Wisata' },
}
const ACK_TIMES = ['09:06', '09:09', '09:12', '09:15', '09:18', '09:21', '09:26', '09:30', '09:33', '09:37', '09:45', '09:52', '10:02', '10:14', '10:20']

let ackIdx = 0
export const INITIAL_SITES: Site[] = OSM_SITES.map((o) => {
  const extra = SCENARIO[o.id] ?? {}
  const type = o.type as SiteType
  const status: AckStatus = o.isNew ? 'unsent' : (extra.status ?? 'received')
  const lead = extra.lead ?? LEAD[type]
  const received = status === 'received'
  return {
    id: o.id,
    osm: o.osm,
    name: o.name,
    type,
    desa: o.desa,
    kab: o.kab,
    km: o.km,
    lng: o.lng,
    lat: o.lat,
    river: o.river,
    zone: o.isNew ? 'new' : 'inside',
    status,
    lead,
    sentAt: status === 'unsent' ? undefined : '09:04',
    channel: received ? (extra.channel ?? 'app') : undefined,
    ackAt: received ? (extra.ackAt ?? ACK_TIMES[ackIdx++ % ACK_TIMES.length]) : extra.ackAt,
    ackBy: received ? lead : undefined,
    note: extra.note,
    escalatedTo: extra.escalatedTo,
  }
})

export const SITE_TYPES: SiteType[] = [...new Set(INITIAL_SITES.map((s) => s.type))]

/** Kotak batas zona [[barat, selatan], [timur, utara]] dengan sedikit ruang. */
export function zoneBounds(padKm = 0.6): [[number, number], [number, number]] {
  let w = 180, s = 90, e = -180, n = -90
  const geom = ZONE.geometry
  const rings = geom.type === 'Polygon' ? geom.coordinates : geom.coordinates.flat()
  for (const ring of rings)
    for (const [x, y] of ring) {
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y)
    }
  const dLat = padKm / 110.574
  const dLng = padKm / (111.32 * Math.cos((SUMMIT[1] * Math.PI) / 180))
  return [
    [w - dLng, s - dLat],
    [e + dLng, n + dLat],
  ]
}

/** Kotak di sekitar beberapa titik, untuk peta kecil. */
export function boundsAround(points: [number, number][], padKm = 0.8): [[number, number], [number, number]] {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const dLat = padKm / 110.574
  const dLng = padKm / (111.32 * Math.cos((SUMMIT[1] * Math.PI) / 180))
  return [
    [Math.min(...xs) - dLng, Math.min(...ys) - dLat],
    [Math.max(...xs) + dLng, Math.max(...ys) + dLat],
  ]
}

export const fmtKm = (km: number) => km.toFixed(1).replace('.', ',')
export const fmtNum = (n: number) => n.toLocaleString('id-ID')

/** Urutan prioritas: yang perlu tindakan di atas. */
export const ORDER: Record<AckStatus, number> = {
  silent: 0,
  escalated: 1,
  unsent: 2,
  waiting: 3,
  received: 4,
}
