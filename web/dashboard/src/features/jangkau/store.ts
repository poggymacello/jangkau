import { create } from 'zustand'
import { toast } from 'sonner'
import { INITIAL_SITES, type Site } from './data'
import { MODE_API } from './api/sumber'
import { type Basemap } from './map-style'

/**
 * Jam skenario: 12:06 WIB ditambah waktu sejak demo dimulai. Awal demo disimpan di
 * localStorage supaya tab dasbor dan tab HP pendaki memakai jam yang sama, dan jam
 * tidak mundur saat halaman dimuat ulang. Diulang dari 12:06 setelah 3 jam.
 */
const START = (() => {
  const now = Date.now()
  try {
    const saved = Number(localStorage.getItem('jk-sim-start'))
    if (saved && now - saved < 3 * 3600e3 && saved <= now) return saved
    localStorage.setItem('jk-sim-start', String(now))
  } catch {
    // localStorage tidak tersedia (mode privat); jam mulai dari halaman ini.
  }
  return now
})()
const BASE_MIN = 12 * 60 + 6
/** 11 Des 2026 00:00 WIB (UTC+7). */
export const DAY0 = Date.UTC(2026, 11, 10, 17, 0)
export function scenarioMinutes() {
  return BASE_MIN + Math.floor((Date.now() - START) / 60000)
}
/** Waktu skenario sekarang dalam milidetik epoch. */
export function scenarioNow() {
  return DAY0 + BASE_MIN * 60000 + (Date.now() - START)
}
export function clock() {
  const m = scenarioMinutes()
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export type TimelineEvent = {
  id: string
  time: string
  kind:
    | 'level'
    | 'zone'
    | 'send'
    | 'silent'
    | 'escalate'
    | 'phone'
    | 'ack'
    | 'erupsi'
    | 'checkin'
    | 'checkout'
    | 'overdue'
    | 'tracker'
    | 'node_offline'
    | 'node_online'
    | 'siren'
    | 'lora_ack'
    | 'kontak'
    | 'retensi'
  title: string
  detail?: string
}

const INITIAL_EVENTS: TimelineEvent[] = [
  { id: 'e6', time: '12:00', kind: 'zone', title: 'Krasak dan Bebeng diperluas dari 5 km ke 7 km', detail: '5 lokasi baru masuk zona.' },
  { id: 'e8', time: '11:56', kind: 'tracker', title: 'Posisi terakhir Rombongan Sari Wulandari lebih dari 30 menit', detail: 'Jalur New Selo, tanpa pelacak. Titik terakhir dari HP pukul 11:26.' },
  { id: 'e7', time: '11:00', kind: 'overdue', title: 'Rombongan Dimas Pratama melewati jam turun', detail: 'Jalur New Selo, rencana turun 11:00. Pelacak T-03 masih mengirim posisi.' },
  { id: 'e9', time: '10:40', kind: 'checkout', title: 'Rombongan Nanda Lestari sudah turun', detail: '5 orang, dicatat petugas Basecamp Barameru.' },
  { id: 'e5', time: '10:30', kind: 'phone', title: 'Kalitengah Kidul dikonfirmasi lewat telepon', detail: 'Sudah diumumkan lewat pengeras suara masjid.' },
  { id: 'e4', time: '09:40', kind: 'escalate', title: 'Pos Bayangan dieskalasi', detail: 'Ke Kepala Desa Samiran.' },
  { id: 'e3', time: '09:34', kind: 'silent', title: '3 lokasi belum merespons dalam 30 menit' },
  { id: 'e2', time: '09:04', kind: 'send', title: 'Lembar terkirim ke 18 lokasi' },
  { id: 'e1', time: '09:00', kind: 'level', title: 'Rekomendasi BPPTKG diterima, Level III Siaga', detail: 'Boyong 5 km, Bedog/Krasak/Bebeng 5 km, Gendol 5 km, lontaran 3 km.' },
]

export type Mode = 'live' | 'stale'

/** Peran tiruan untuk prototipe. Tindakan operator tetap dijaga lewat `can()`. */
export type RoleId = 'operator' | 'petugas' | 'tamu'
export const ROLES: Record<RoleId, { name: string; title: string }> = {
  operator: { name: 'Rina Hapsari', title: 'Operator Pusdalops BPBD' },
  petugas: { name: 'Joko Susilo', title: 'Petugas Basecamp Barameru' },
  tamu: { name: 'Tamu', title: 'Hanya melihat' },
}
export type Action = 'sirene' | 'turun' | 'kontak' | 'ekspor' | 'telepon_penuh' | 'kirim'
const ALLOWED: Record<RoleId, Action[]> = {
  operator: ['sirene', 'turun', 'kontak', 'ekspor', 'telepon_penuh', 'kirim'],
  petugas: ['sirene', 'turun', 'kontak'],
  tamu: [],
}
export function can(role: RoleId, action: Action) {
  return ALLOWED[role].includes(action)
}

type State = {
  sites: Site[]
  events: TimelineEvent[]
  mode: Mode
  role: RoleId
  base: Basemap
  threeD: boolean
  selectedId: string | null
  hoveredId: string | null
  phoneFor: string | null
  /** Lokasi yang foto jalannya sedang dibuka. */
  streetFor: string | null
  /** Permintaan fokus peta dari daftar; n berubah tiap klik. */
  focus: { id: string; n: number } | null
  focusSite: (id: string) => void
  setMode: (m: Mode) => void
  setRole: (r: RoleId) => void
  /** Catat kejadian ke linimasa (dipakai modul pendaki dan LoRa). */
  log: (e: Omit<TimelineEvent, 'id' | 'time'>) => void
  /** Konfirmasi lewat tombol fisik di perangkat LoRa pos. */
  acknowledgeLora: (id: string) => void
  setBase: (b: Basemap) => void
  setThreeD: (on: boolean) => void
  select: (id: string | null) => void
  hover: (id: string | null) => void
  openPhone: (id: string | null) => void
  openStreet: (id: string | null) => void
  sendNew: () => void
  resend: (id: string) => void
  recordPhone: (id: string, note: string) => void
  acknowledge: (id: string) => void
}

let seq = 100
const ev = (e: Omit<TimelineEvent, 'id' | 'time'>): TimelineEvent => ({
  id: `e${seq++}`,
  time: clock(),
  ...e,
})

export const useJangkau = create<State>()((set, get) => ({
  // Mode api: lokasi diisi dari backend (api/store.ts), skenario Merapi tidak dimuat.
  sites: MODE_API ? [] : INITIAL_SITES,
  events: MODE_API ? [] : INITIAL_EVENTS,
  mode: 'live',
  role: 'operator',
  base: 'topo',
  threeD: false,
  selectedId: null,
  hoveredId: null,
  phoneFor: null,
  streetFor: null,
  focus: null,
  focusSite: (id) =>
    set((st) => ({ selectedId: id, focus: { id, n: (st.focus?.n ?? 0) + 1 } })),
  setMode: (mode) => set({ mode }),
  setRole: (role) => set({ role }),
  log: (e) => set((st) => ({ events: [ev(e), ...st.events] })),
  acknowledgeLora: (id) => {
    const site = get().sites.find((s) => s.id === id)
    if (!site || site.status === 'received') return
    set((st) => ({
      sites: st.sites.map((s) =>
        s.id === id
          ? { ...s, status: 'received', channel: 'lora', ackAt: clock(), ackBy: s.lead }
          : s
      ),
      events: [
        ev({
          kind: 'lora_ack',
          title: `${site.name} menerima lewat tombol LoRa`,
          detail: `${site.lead} menekan tombol di perangkat pos.`,
        }),
        ...st.events,
      ],
    }))
    toast(`${site.name} menerima lewat tombol LoRa`, { description: site.lead })
  },
  setBase: (base) => set({ base }),
  setThreeD: (threeD) => set({ threeD }),
  select: (selectedId) => set({ selectedId }),
  hover: (hoveredId) => set({ hoveredId }),
  openPhone: (phoneFor) => set({ phoneFor }),
  openStreet: (streetFor) => set({ streetFor }),

  sendNew: () => {
    const targets = get().sites.filter((s) => s.status === 'unsent')
    if (!targets.length) return
    const now = clock()
    set((st) => ({
      sites: st.sites.map((s) =>
        s.status === 'unsent' ? { ...s, status: 'waiting', sentAt: now } : s
      ),
      events: [
        ev({ kind: 'send', title: `Lembar terkirim ke ${targets.length} lokasi baru` }),
        ...st.events,
      ],
    }))
    toast.success(`Lembar terkirim ke ${targets.length} lokasi`)
    // Simulasi: dua lokasi membalas beberapa detik kemudian.
    targets.slice(0, 2).forEach((t, i) =>
      setTimeout(() => get().acknowledge(t.id), 3500 + i * 4500)
    )
  },

  resend: (id) => {
    const site = get().sites.find((s) => s.id === id)
    if (!site) return
    set((st) => ({
      sites: st.sites.map((s) =>
        s.id === id ? { ...s, status: 'waiting', sentAt: clock() } : s
      ),
      events: [ev({ kind: 'send', title: `Lembar dikirim ulang ke ${site.name}` }), ...st.events],
    }))
    toast(`Dikirim ulang ke ${site.name}`)
  },

  recordPhone: (id, note) => {
    const site = get().sites.find((s) => s.id === id)
    if (!site) return
    set((st) => ({
      sites: st.sites.map((s) =>
        s.id === id
          ? { ...s, status: 'received', channel: 'phone', ackAt: clock(), ackBy: s.lead, note }
          : s
      ),
      events: [
        ev({ kind: 'phone', title: `${site.name} dikonfirmasi lewat telepon`, detail: note }),
        ...st.events,
      ],
      phoneFor: null,
    }))
    toast.success(`${site.name} dicatat diterima`)
  },

  acknowledge: (id) => {
    const site = get().sites.find((s) => s.id === id)
    if (!site || site.status === 'received') return
    set((st) => ({
      sites: st.sites.map((s) =>
        s.id === id
          ? { ...s, status: 'received', channel: 'app', ackAt: clock(), ackBy: s.lead }
          : s
      ),
      events: [ev({ kind: 'ack', title: `${site.name} menerima lembar`, detail: site.lead }), ...st.events],
    }))
    toast(`${site.name} menerima lembar`, { description: site.lead })
  },
}))

export function countSites(sites: Site[]) {
  const c = { received: 0, waiting: 0, silent: 0, unsent: 0, total: sites.length }
  for (const s of sites) {
    if (s.status === 'received') c.received++
    else if (s.status === 'waiting') c.waiting++
    else if (s.status === 'unsent') c.unsent++
    else c.silent++
  }
  return c
}
