/**
 * Data simulasi modul pendaki dan LoRa untuk skenario Merapi (jam skenario 12:06 WIB).
 *
 * Nyata: garis jalur New Selo dan Sapuangin, nama pos dan shelter (OpenStreetMap).
 * Rekaan: semua rombongan, nomor HP, pelacak, node LoRa, dan posisinya.
 */
import { INITIAL_SITES, RECOMMENDATION } from '../data'
import {
  type Delivery,
  type Dispatch,
  type LoraNode,
  LoraNodeSchema,
  type Position,
  PositionSchema,
  type Ticket,
  TicketSchema,
  type Trail,
  TrailSchema,
} from './schema'
import { at } from './time'
import { SAPUANGIN_LINE, SELO_LINE, WAYPOINTS } from './trails-geo'

/** Data pribadi pendaki dihapus otomatis sekian hari setelah turun. */
export const RETENTION_DAYS = 7
/** Ambang umur posisi dan detak perangkat, dalam menit. */
export const AGE = { aging: 15, stale: 30 }
export const HEARTBEAT = {
  tracker: { late: 10, offline: 30 },
  site_node: { late: 15, offline: 30 },
  gateway: { late: 15, offline: 30 },
}
/** Perkiraan kasar jangkauan gateway LoRa di lereng gunung, bukan hasil pengukuran. */
export const COVERAGE_KM = 4

export const TRAILS: Trail[] = [
  {
    id: 'selo',
    name: 'Jalur New Selo',
    siteIds: ['pos-bayangan', 'pasar-bubrah'],
    geometry: { type: 'LineString', coordinates: SELO_LINE },
    postSiteId: 'pos-bayangan',
    gatewayNodeId: 'gw-selo',
  },
  {
    id: 'sapuangin',
    name: 'Jalur Sapuangin',
    siteIds: ['camp-yoyok', 'pasar-bubrah'],
    geometry: { type: 'LineString', coordinates: SAPUANGIN_LINE },
    postSiteId: 'camp-yoyok',
    gatewayNodeId: 'gw-sapuangin',
  },
].map((t) => TrailSchema.parse(t))

export const trailById = (id: string) => TRAILS.find((t) => t.id === id)
export const POST_NAME: Record<string, string> = {
  selo: 'Basecamp Barameru',
  sapuangin: 'Posko Sapuangin',
}
export { WAYPOINTS }

/** Titik pada garis di pecahan `f` (0 awal, 1 ujung) dari panjangnya. */
export function along(line: [number, number][], f: number): [number, number] {
  const seg = line
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]))
  let left = seg.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, f))
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i]) {
      const k = seg[i] ? left / seg[i] : 0
      return [
        line[i][0] + (line[i + 1][0] - line[i][0]) * k,
        line[i][1] + (line[i + 1][1] - line[i][1]) * k,
      ]
    }
    left -= seg[i]
  }
  return line[line.length - 1]
}

/** Pecahan posisi terdekat di garis untuk satu titik. */
export function fractionOn(line: [number, number][], p: [number, number]) {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < line.length; i++) {
    const d = Math.hypot(line[i][0] - p[0], line[i][1] - p[1])
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best / (line.length - 1)
}

const site = (id: string) => INITIAL_SITES.find((s) => s.id === id)!
const lngLat = (id: string): [number, number] => [site(id).lng, site(id).lat]
const wp = (id: string) =>
  WAYPOINTS.find((w) => w.id === id)!.at as unknown as [number, number]

export const ID = {
  arif: 'k7q2m9x4p1za8w3n',
  sari: 'b5t8r2c6v9y1h4jd',
  dimas: 'q3w7e1r5t9y2u6ip',
  yoga: 'z8x2c5v7b1n4m6ka',
  nanda: 'h2j6k9l3p7f1d5sg',
  wulan: 'u4i8o2p6a1s5d9fe',
  hendra: 'r1e5w9q3t7y2u6io',
} as const

const DAY = 86_400_000

export const INITIAL_TICKETS: Ticket[] = [
  {
    id: ID.arif,
    trailId: 'selo',
    leaderName: 'Arif Setiawan',
    groupSize: 4,
    phone: '081234567321',
    emergencyContact: 'Siti (ibu) 081398765432',
    plannedReturnAt: at('15:00'),
    checkedInAt: at('05:40'),
    trackerId: 'trk-07',
    locationConsent: true,
    deleteAfter: null,
  },
  {
    id: ID.sari,
    trailId: 'selo',
    leaderName: 'Sari Wulandari',
    groupSize: 2,
    phone: '085712340987',
    emergencyContact: 'Budi (kakak) 081299001122',
    plannedReturnAt: at('14:00'),
    checkedInAt: at('06:15'),
    locationConsent: true,
    deleteAfter: null,
  },
  {
    id: ID.dimas,
    trailId: 'selo',
    leaderName: 'Dimas Pratama',
    groupSize: 3,
    phone: '081311224455',
    emergencyContact: 'Rudi (ayah) 081577889900',
    plannedReturnAt: at('11:00'),
    checkedInAt: at('04:30'),
    trackerId: 'trk-03',
    locationConsent: true,
    deleteAfter: null,
  },
  {
    id: ID.yoga,
    trailId: 'selo',
    leaderName: 'Yoga Saputra',
    groupSize: 3,
    phone: '089612347788',
    emergencyContact: 'Dewi (istri) 081233445566',
    plannedReturnAt: at('16:00'),
    checkedInAt: at('08:10'),
    locationConsent: false,
    deleteAfter: null,
  },
  {
    id: ID.nanda,
    trailId: 'selo',
    leaderName: 'Nanda Lestari',
    groupSize: 5,
    phone: '082133557799',
    emergencyContact: 'Agus (paman) 081344556677',
    plannedReturnAt: at('11:30'),
    checkedInAt: at('05:00'),
    checkedOutAt: at('10:40'),
    locationConsent: true,
    deleteAfter: at('10:40') + RETENTION_DAYS * DAY,
  },
  {
    id: ID.wulan,
    trailId: 'sapuangin',
    leaderName: 'Wulan Kusuma',
    groupSize: 2,
    phone: '087812349090',
    emergencyContact: 'Hadi (ayah) 081266778899',
    plannedReturnAt: at('15:30'),
    checkedInAt: at('06:50'),
    trackerId: 'trk-11',
    locationConsent: true,
    deleteAfter: null,
  },
  // Turun 3 Des: lewat batas simpan, dihapus otomatis saat dasbor dibuka.
  {
    id: ID.hendra,
    trailId: 'selo',
    leaderName: 'Hendra Gunawan',
    groupSize: 2,
    phone: '081290907878',
    emergencyContact: 'Lina (adik) 081211113333',
    plannedReturnAt: at('14:00', -8),
    checkedInAt: at('05:30', -8),
    checkedOutAt: at('13:10', -8),
    locationConsent: true,
    deleteAfter: at('13:10', -8) + RETENTION_DAYS * DAY,
  },
].map((t) => TicketSchema.parse(t))

const pos = (
  ticketId: string,
  source: 'lora' | 'hp',
  line: [number, number][],
  f: number,
  hhmm: string,
  via?: string,
  /** Jam titik sampai di server, bila tertunda di antrean HP. */
  received = hhmm
): Position =>
  PositionSchema.parse({
    ticketId,
    source,
    lon: along(line, f)[0],
    lat: along(line, f)[1],
    accuracyM: source === 'lora' ? 8 : 15,
    recordedAt: at(hhmm),
    receivedAt: at(received),
    viaNodeId: via,
  })

export const INITIAL_POSITIONS: Position[] = [
  pos(ID.arif, 'lora', SELO_LINE, 0.55, '11:52', 'gw-selo'),
  pos(ID.arif, 'lora', SELO_LINE, 0.58, '11:58', 'gw-selo'),
  pos(ID.arif, 'lora', SELO_LINE, 0.6, '12:04', 'gw-selo'),
  pos(ID.dimas, 'lora', SELO_LINE, 0.9, '11:46', 'gw-selo'),
  pos(ID.dimas, 'lora', SELO_LINE, 0.93, '11:58', 'gw-selo'),
  // Direkam HP 11:26 tanpa sinyal, baru terkirim 11:58 saat sinyal sempat muncul.
  pos(ID.sari, 'hp', SELO_LINE, 0.3, '11:26', undefined, '11:58'),
  pos(ID.nanda, 'hp', SELO_LINE, 0.1, '10:20'),
  pos(ID.wulan, 'lora', SAPUANGIN_LINE, 0.5, '11:55', 'gw-sapuangin'),
  pos(ID.wulan, 'lora', SAPUANGIN_LINE, 0.53, '12:03', 'gw-sapuangin'),
]

export const INITIAL_NODES: LoraNode[] = [
  {
    id: 'gw-selo',
    kind: 'gateway',
    label: 'Gateway Basecamp Barameru',
    at: wp('bc-barameru'),
    lastHeartbeatAt: at('12:05'),
    batteryPct: 100,
    capabilities: [],
  },
  {
    id: 'gw-sapuangin',
    kind: 'gateway',
    label: 'Gateway Posko Sapuangin',
    at: wp('posko-sapuangin'),
    lastHeartbeatAt: at('12:04'),
    batteryPct: 96,
    capabilities: [],
  },
  {
    id: 'node-pos-bayangan',
    kind: 'site_node',
    label: 'Node Pos Bayangan',
    siteId: 'pos-bayangan',
    at: lngLat('pos-bayangan'),
    lastHeartbeatAt: at('12:03'),
    batteryPct: 82,
    rssi: -97,
    snr: 6.5,
    capabilities: ['siren', 'display', 'ack_button'],
  },
  {
    id: 'node-camp-yoyok',
    kind: 'site_node',
    label: 'Node Camp Yoyok',
    siteId: 'camp-yoyok',
    at: lngLat('camp-yoyok'),
    lastHeartbeatAt: at('12:02'),
    batteryPct: 64,
    rssi: -112,
    snr: -4.5,
    capabilities: ['siren', 'display', 'ack_button'],
  },
  {
    id: 'node-pasar-bubrah',
    kind: 'site_node',
    label: 'Node Pasar Bubrah',
    siteId: 'pasar-bubrah',
    at: lngLat('pasar-bubrah'),
    lastHeartbeatAt: at('11:44'),
    batteryPct: 31,
    rssi: -118,
    snr: -9,
    capabilities: ['display', 'ack_button'],
  },
  {
    id: 'trk-03',
    kind: 'tracker',
    label: 'Pelacak T-03',
    ticketId: ID.dimas,
    lastHeartbeatAt: at('11:58'),
    batteryPct: 47,
    rssi: -109,
    snr: -2,
    capabilities: ['gps', 'display'],
  },
  {
    id: 'trk-07',
    kind: 'tracker',
    label: 'Pelacak T-07',
    ticketId: ID.arif,
    lastHeartbeatAt: at('12:04'),
    batteryPct: 78,
    rssi: -101,
    snr: 3,
    capabilities: ['gps', 'display'],
  },
  {
    id: 'trk-11',
    kind: 'tracker',
    label: 'Pelacak T-11',
    ticketId: ID.wulan,
    lastHeartbeatAt: at('12:03'),
    batteryPct: 55,
    rssi: -105,
    snr: 1,
    capabilities: ['gps', 'display'],
  },
  {
    id: 'trk-14',
    kind: 'tracker',
    label: 'Pelacak T-14 (cadangan di pos)',
    at: wp('bc-barameru'),
    lastHeartbeatAt: at('12:05'),
    batteryPct: 100,
    rssi: -62,
    snr: 11,
    capabilities: ['gps', 'display'],
  },
].map((n) => LoraNodeSchema.parse(n))

export const INITIAL_DISPATCHES: Dispatch[] = [
  {
    id: 'd-1201',
    at: at('12:01'),
    kind: 'rekomendasi',
    title: 'Rekomendasi BPPTKG diperbarui, Level III Siaga',
    publishedAt: at('12:00'),
    line: RECOMMENDATION[0].split('. ')[0] + '.',
    trailIds: ['selo', 'sapuangin'],
  },
]

const d = (
  ticketId: string,
  channel: Delivery['channel'],
  hhmm?: string
): Delivery => ({
  dispatchId: 'd-1201',
  ticketId,
  channel,
  status: hhmm ? 'terkirim' : 'menunggu',
  at: hhmm ? at(hhmm) : undefined,
})

/** Kiriman rekomendasi 12:00 ke rombongan yang tercatat di jalur. Sari dan HP Dimas tanpa sinyal. */
export const INITIAL_DELIVERIES: Delivery[] = [
  d(ID.arif, 'pelacak', '12:01'),
  d(ID.arif, 'hp', '12:02'),
  d(ID.sari, 'hp'),
  d(ID.dimas, 'pelacak', '12:01'),
  d(ID.dimas, 'hp'),
  d(ID.yoga, 'hp', '12:03'),
  d(ID.wulan, 'pelacak', '12:01'),
  d(ID.wulan, 'hp', '12:02'),
]

/** 0812••••321: nomor disamarkan di daftar. */
export function maskPhone(phone: string) {
  return phone.length < 8
    ? '••••'
    : `${phone.slice(0, 4)}••••${phone.slice(-3)}`
}
