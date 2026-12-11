/**
 * State modul pendaki dan LoRa di dasbor. Kejadian penting ditulis ke linimasa lewat
 * `useJangkau().log` supaya satu linimasa memuat semuanya.
 */
import { toast } from 'sonner'
import { create } from 'zustand'
import { RECOMMENDATION, VOLCANO } from '../data'
import { listen, post, type BulletinItem } from '../offline/channel'
import { idb, KEY } from '../offline/idb'
import { serverData } from '../offline/queue'
import { useJangkau, ROLES, can } from '../store'
import {
  AGE,
  HEARTBEAT,
  ID,
  INITIAL_DELIVERIES,
  INITIAL_DISPATCHES,
  INITIAL_NODES,
  INITIAL_POSITIONS,
  INITIAL_TICKETS,
  POST_NAME,
  RETENTION_DAYS,
  TRAILS,
  trailById,
} from './data'
import { MockLoraBridge, type DisplayPayload } from './lora-bridge'
import {
  NoteSchema,
  ReasonSchema,
  type Delivery,
  type Dispatch,
  type LoraNode,
  type Position,
  type SirenEvent,
  type Ticket,
} from './schema'
import { at, hhmm, minutesAgo, scenarioNow, tanggal, MINUTE } from './time'

export type Contact = { ticketId: string; at: number; by: string; note: string }
export type ScenarioId = 'erupsi' | 'pos_tanpa_sinyal' | 'pelacak_hilang'
export const SCENARIOS: Record<ScenarioId, { label: string; hint: string }> = {
  erupsi: {
    label: 'Erupsi tanpa perubahan status',
    hint: 'Laporan erupsi masuk, Level III tetap. Kiriman ke pos dan pendaki.',
  },
  pos_tanpa_sinyal: {
    label: 'Pos tanpa sinyal',
    hint: 'Camp Yoyok tanpa sinyal HP, konfirmasi lewat tombol LoRa.',
  },
  pelacak_hilang: {
    label: 'Pelacak hilang sinyal',
    hint: 'Pelacak T-11 berhenti mengirim, posisi menua sampai basi.',
  },
}

type State = {
  tickets: Ticket[]
  positions: Position[]
  nodes: LoraNode[]
  dispatches: Dispatch[]
  deliveries: Delivery[]
  sirens: SirenEvent[]
  contacts: Contact[]
  /** Isi layar e-paper terakhir per node. */
  displays: Record<string, DisplayPayload>
  /** Lapisan peta "Pendaki & perangkat". */
  layer: boolean
  /** Naik tiap 10 detik supaya umur data di layar ikut berjalan. */
  tick: number
  /** Kejadian yang sudah dicatat, supaya tidak dicatat dua kali. */
  flags: string[]
  setLayer: (on: boolean) => void
  checkout: (ticketId: string) => void
  recordContact: (
    ticketId: string,
    note: string
  ) => { ok: true } | { ok: false; error: string }
  siren: (
    nodeId: string,
    reason: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  evaluate: () => void
  pullServer: () => Promise<void>
  run: (id: ScenarioId) => void
}

const SEED_FLAGS = [
  `overdue:${ID.dimas}`,
  `stale:${ID.sari}`,
  `checkout:${ID.nanda}`,
]

export const useLapangan = create<State>()((set, get) => ({
  tickets: INITIAL_TICKETS,
  positions: INITIAL_POSITIONS,
  nodes: INITIAL_NODES,
  dispatches: INITIAL_DISPATCHES,
  deliveries: INITIAL_DELIVERIES,
  sirens: [],
  contacts: [],
  displays: {},
  layer: true,
  tick: 0,
  flags: SEED_FLAGS,

  setLayer: (layer) => set({ layer }),

  checkout: (ticketId) => {
    const role = useJangkau.getState().role
    if (!can(role, 'turun'))
      return void toast.error('Peran Anda tidak boleh menandai turun')
    const t = get().tickets.find((x) => x.id === ticketId)
    if (!t || t.checkedOutAt) return
    const now = scenarioNow()
    set((st) => ({
      tickets: st.tickets.map((x) =>
        x.id === ticketId
          ? {
              ...x,
              checkedOutAt: now,
              deleteAfter: now + RETENTION_DAYS * 86_400_000,
            }
          : x
      ),
      flags: [...st.flags, `checkout:${ticketId}`],
    }))
    const node = get().nodes.find((n) => n.ticketId === ticketId)
    if (node)
      set((st) => ({
        nodes: st.nodes.map((n) =>
          n.id === node.id ? { ...n, ticketId: undefined } : n
        ),
      }))
    useJangkau.getState().log({
      kind: 'checkout',
      title: `Rombongan ${t.leaderName} sudah turun`,
      detail: `${t.groupSize} orang, ${trailById(t.trailId)?.name}. Dicatat ${ROLES[role].name}.${node ? ` ${node.label} kembali ke pos.` : ''}`,
    })
    post({ type: 'checkout', ticketId })
    toast.success(`Rombongan ${t.leaderName} ditandai sudah turun`)
  },

  recordContact: (ticketId, note) => {
    const role = useJangkau.getState().role
    if (!can(role, 'kontak'))
      return { ok: false, error: 'Peran Anda tidak boleh mencatat kontak' }
    const r = NoteSchema.safeParse(note)
    if (!r.success) return { ok: false, error: r.error.issues[0].message }
    const t = get().tickets.find((x) => x.id === ticketId)
    if (!t) return { ok: false, error: 'Tiket tidak ditemukan' }
    const by = ROLES[role].name
    set((st) => ({
      contacts: [
        { ticketId, at: scenarioNow(), by, note: r.data },
        ...st.contacts,
      ],
    }))
    useJangkau.getState().log({
      kind: 'kontak',
      title: `Kontak dengan Rombongan ${t.leaderName} dicatat`,
      detail: `${r.data} (oleh ${by})`,
    })
    toast.success('Kontak dicatat')
    return { ok: true }
  },

  siren: async (nodeId, reason) => {
    const role = useJangkau.getState().role
    if (!can(role, 'sirene'))
      return { ok: false, error: 'Peran Anda tidak boleh membunyikan sirene' }
    const r = ReasonSchema.safeParse(reason)
    if (!r.success) return { ok: false, error: r.error.issues[0].message }
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node?.capabilities.includes('siren'))
      return { ok: false, error: 'Perangkat ini tidak punya sirene' }
    if (heartbeatState(node) === 'offline')
      return {
        ok: false,
        error: 'Perangkat offline, sirene tidak bisa dibunyikan',
      }
    const operator = ROLES[role].name
    await show(nodeId, displayPayload())
    const e = await bridge.triggerSiren(nodeId, operator, r.data)
    set((st) => ({ sirens: [e, ...st.sirens] }))
    useJangkau.getState().log({
      kind: 'siren',
      title: `Sirene ${node.label.replace('Node ', '')} dibunyikan oleh ${operator}`,
      detail: `Alasan: ${r.data}. Perangkat mengonfirmasi ${hhmm(e.confirmedAt)} WIB.`,
    })
    toast.success(`Sirene berbunyi di ${node.label.replace('Node ', '')}`, {
      description: `Atas nama ${operator}`,
    })
    return { ok: true }
  },

  evaluate: () => {
    const now = scenarioNow()
    const st = get()
    const flags = new Set(st.flags)
    const log = useJangkau.getState().log
    const flag = (k: string) => {
      if (flags.has(k)) return false
      flags.add(k)
      return true
    }
    let { tickets, positions, deliveries } = st

    // Retensi: tiket yang lewat batas simpan dihapus beserta posisi dan kirimannya.
    const expired = tickets.filter(
      (t) => t.deleteAfter !== null && t.deleteAfter < now
    )
    if (expired.length) {
      const gone = new Set(expired.map((t) => t.id))
      tickets = tickets.filter((t) => !gone.has(t.id))
      positions = positions.filter((p) => !gone.has(p.ticketId))
      deliveries = deliveries.filter((d) => !gone.has(d.ticketId))
      log({
        kind: 'retensi',
        title: `${expired.length} tiket pendaki dihapus otomatis`,
        detail: `Sudah lewat ${RETENTION_DAYS} hari setelah turun. Nama, nomor HP, dan riwayat posisi ikut terhapus.`,
      })
    }

    for (const t of tickets) {
      if (t.checkedOutAt) continue
      const name = `Rombongan ${t.leaderName}`
      const trail = trailById(t.trailId)?.name
      if (t.plannedReturnAt < now && flag(`overdue:${t.id}`))
        log({
          kind: 'overdue',
          title: `${name} melewati jam turun`,
          detail: `${trail}, rencana turun ${hhmm(t.plannedReturnAt)}.`,
        })
      const last = lastPosition(positions, t.id)
      if (
        t.locationConsent &&
        last &&
        minutesAgo(last.recordedAt, now) > AGE.stale &&
        flag(`stale:${t.id}`)
      )
        log({
          kind: 'tracker',
          title: `Posisi terakhir ${name} lebih dari ${AGE.stale} menit`,
          detail: `${trail}. Titik terakhir dari ${last.source === 'lora' ? 'pelacak LoRa' : 'HP'} pukul ${hhmm(last.recordedAt)}.`,
        })
    }

    for (const n of st.nodes) {
      const s = heartbeatState(n, now)
      if (s === 'offline' && flag(`offline:${n.id}`)) {
        flags.delete(`online:${n.id}`)
        log({
          kind: 'node_offline',
          title: `${n.label} offline`,
          detail: `Detak terakhir ${hhmm(n.lastHeartbeatAt)}, baterai ${n.batteryPct}%.`,
        })
      }
    }

    set({
      tickets,
      positions,
      deliveries,
      flags: [...flags],
      tick: st.tick + 1,
    })
  },

  pullServer: async () => {
    const srv = await serverData()
    const st = get()
    const log = useJangkau.getState().log
    const known = new Set(st.tickets.map((t) => t.id))
    const fresh = srv.tickets.filter((t) => !known.has(t.id))
    const outs = srv.tickets.filter(
      (t) =>
        t.checkedOutAt &&
        st.tickets.some((x) => x.id === t.id && !x.checkedOutAt)
    )
    const seen = new Set(
      st.positions.map((p) => `${p.ticketId}:${p.recordedAt}`)
    )
    const newPos = srv.positions.filter(
      (p) => !seen.has(`${p.ticketId}:${p.recordedAt}`)
    )
    if (!fresh.length && !outs.length && !newPos.length && !srv.acks.length)
      return
    const outIds = new Set(outs.map((t) => t.id))
    const dispatch = st.dispatches[st.dispatches.length - 1]
    set((s) => ({
      tickets: [
        ...s.tickets.map((t) =>
          outIds.has(t.id) ? srv.tickets.find((x) => x.id === t.id)! : t
        ),
        ...fresh,
      ],
      positions: [...s.positions, ...newPos].sort(
        (a, b) => a.recordedAt - b.recordedAt
      ),
      // Rombongan baru langsung menerima kiriman terakhir di HP-nya.
      deliveries: dispatch
        ? [
            ...s.deliveries,
            ...fresh.map((t) => ({
              dispatchId: dispatch.id,
              ticketId: t.id,
              channel: 'hp' as const,
              status: 'terkirim' as const,
              at: t.checkedInAt,
            })),
          ]
        : s.deliveries,
      flags: [...s.flags, ...outs.map((t) => `checkout:${t.id}`)],
    }))
    for (const t of fresh)
      log({
        kind: 'checkin',
        title: `Rombongan ${t.leaderName} check-in`,
        detail: `${t.groupSize} orang, ${trailById(t.trailId)?.name}, rencana turun ${hhmm(t.plannedReturnAt)}. ${t.trackerId ? `Pelacak ${t.trackerId.replace('trk-', 'T-')}.` : 'Tanpa pelacak.'}`,
      })
    for (const t of outs)
      log({
        kind: 'checkout',
        title: `Rombongan ${t.leaderName} sudah turun`,
        detail: `Dicatat dari HP pendaki pukul ${hhmm(t.checkedOutAt!)}.`,
      })
    if (
      newPos.length &&
      newPos.some(
        (p) => p.receivedAt && p.receivedAt - p.recordedAt > 5 * MINUTE
      )
    )
      toast(`${newPos.length} titik posisi tertunda masuk`, {
        description: 'Dikirim HP pendaki setelah ada sinyal.',
      })
    for (const a of srv.acks) useJangkau.getState().acknowledge(a.siteId)
    if (srv.acks.length) await idb.set(KEY.srvAcks, [])
  },

  run: (id) => {
    const now = scenarioNow()
    const log = useJangkau.getState().log
    if (id === 'erupsi') {
      bridge.unmute('trk-11')
      // Susun ulang rombongan contoh supaya umur posisinya pas saat skenario dimulai.
      const shift = now - at('12:06')
      const moved = (n: number) => n + shift
      const seed = new Map(INITIAL_TICKETS.map((t) => [t.id, t]))
      set((st) => ({
        tickets: st.tickets.map((t) => {
          const s = seed.get(t.id)
          return s && !t.checkedOutAt
            ? {
                ...t,
                checkedInAt: moved(s.checkedInAt),
                plannedReturnAt: moved(s.plannedReturnAt),
              }
            : t
        }),
        positions: [
          ...INITIAL_POSITIONS.filter((p) =>
            st.tickets.some((t) => t.id === p.ticketId)
          ).map((p) => ({
            ...p,
            recordedAt: moved(p.recordedAt),
            receivedAt: p.receivedAt && moved(p.receivedAt),
          })),
          ...st.positions.filter((p) => !seed.has(p.ticketId)),
        ],
        flags: st.flags
          .filter((f) => !f.startsWith('stale:') && !f.startsWith('overdue:'))
          .concat(`stale:${ID.sari}`, `overdue:${ID.dimas}`),
      }))
      const d: Dispatch = {
        id: `d-erupsi-${hhmm(now).replace(':', '')}`,
        at: now,
        kind: 'laporan_erupsi',
        title: 'Laporan erupsi Merapi (simulasi)',
        publishedAt: now - 4 * MINUTE,
        line: eruptionBulletin(now).text[0].split(' dengan ')[0] + '.',
        trailIds: TRAILS.map((t) => t.id),
      }
      const onTrail = get().tickets.filter((t) => !t.checkedOutAt)
      const deliveries: Delivery[] = onTrail.flatMap((t) => {
        const out: Delivery[] = [
          {
            dispatchId: d.id,
            ticketId: t.id,
            channel: 'hp',
            status: 'menunggu',
          },
        ]
        if (t.trackerId)
          out.push({
            dispatchId: d.id,
            ticketId: t.id,
            channel: 'pelacak',
            status: 'menunggu',
          })
        return out
      })
      set((st) => ({
        dispatches: [...st.dispatches, d],
        deliveries: [...st.deliveries, ...deliveries],
      }))
      log({
        kind: 'erupsi',
        title: 'Laporan erupsi Merapi masuk, status tetap Level III Siaga',
        detail: 'Simulasi, data rekaan. Tidak ada perubahan rekomendasi.',
      })
      log({
        kind: 'send',
        title: `Laporan erupsi dikirim ke ${TRAILS.length} pos jalur dan ${onTrail.length} rombongan`,
        detail: `${onTrail.reduce((a, t) => a + t.groupSize, 0)} orang tercatat di jalur. Layar node pos diperbarui.`,
      })
      for (const n of get().nodes.filter((x) => x.kind === 'site_node'))
        void show(n.id, displayPayload(eruptionLine()))
      const bulletin = eruptionBulletin(now)
      void idb.update<BulletinItem[]>(KEY.srvBulletins, (old) => [
        ...(old ?? []).filter((b) => b.kind !== 'laporan_erupsi'),
        bulletin,
      ])
      post({ type: 'bulletin', item: bulletin })
      // Pelacak menerima lewat LoRa dalam hitungan detik; HP hanya bila ada sinyal.
      const mark = (pred: (x: Delivery) => boolean) =>
        set((st) => ({
          deliveries: st.deliveries.map((x) =>
            x.dispatchId === d.id && pred(x)
              ? { ...x, status: 'terkirim', at: scenarioNow() }
              : x
          ),
        }))
      setTimeout(
        () => mark((x) => x.channel === 'pelacak' && x.ticketId !== ID.dimas),
        2500
      )
      setTimeout(
        () => mark((x) => x.channel === 'pelacak' && x.ticketId === ID.dimas),
        5000
      )
      setTimeout(
        () =>
          mark(
            (x) =>
              x.channel === 'hp' &&
              [ID.arif, ID.wulan, ID.yoga].includes(x.ticketId as never)
          ),
        4000
      )
      toast('Skenario: Erupsi tanpa perubahan status', {
        description: 'Simulasi, data rekaan.',
      })
    }
    if (id === 'pos_tanpa_sinyal') {
      const site = useJangkau
        .getState()
        .sites.find((s) => s.id === 'camp-yoyok')
      toast('Skenario: Pos tanpa sinyal', {
        description: 'Simulasi, data rekaan. Camp Yoyok hanya terjangkau LoRa.',
      })
      if (!site || site.status === 'received') return
      void show('node-camp-yoyok', displayPayload())
      log({
        kind: 'send',
        title: 'Lembar dikirim ke node LoRa Camp Yoyok',
        detail:
          'HP penanggung jawab tanpa sinyal. Layar e-paper di pos menampilkan ringkasan resmi.',
      })
      setTimeout(
        () =>
          bridge.pressAckButton('camp-yoyok', latestDispatch().id, site.lead),
        4500
      )
    }
    if (id === 'pelacak_hilang') {
      // Pelacak T-11 berhenti mengirim. Titik terakhir dimundurkan supaya ambang
      // basi (posisi > 30 menit) dan offline (detak 30 menit) tercapai dalam ~30 detik demo.
      bridge.mute('trk-11')
      const last = now - 30 * MINUTE - 50_000
      const beat = now - 29 * MINUTE - 30_000
      set((st) => ({
        positions: st.positions.map((p) =>
          p.ticketId === ID.wulan
            ? {
                ...p,
                recordedAt:
                  last -
                  (lastPosition(st.positions, ID.wulan)!.recordedAt -
                    p.recordedAt),
                receivedAt: last,
              }
            : p
        ),
        nodes: st.nodes.map((n) =>
          n.id === 'trk-11' ? { ...n, lastHeartbeatAt: beat } : n
        ),
        flags: st.flags.filter(
          (f) => f !== `stale:${ID.wulan}` && f !== 'offline:trk-11'
        ),
      }))
      toast('Skenario: Pelacak hilang sinyal', {
        description:
          'Simulasi, data rekaan. Pelacak T-11 terakhir terdengar 29 menit lalu.',
      })
    }
  },
}))

export function latestDispatch() {
  const d = useLapangan.getState().dispatches
  return d[d.length - 1]
}

export function lastPosition(positions: Position[], ticketId: string) {
  let best: Position | undefined
  for (const p of positions)
    if (p.ticketId === ticketId && (!best || p.recordedAt > best.recordedAt))
      best = p
  return best
}

export type HeartbeatState = 'online' | 'late' | 'offline'
export function heartbeatState(
  n: LoraNode,
  now = scenarioNow()
): HeartbeatState {
  const m = minutesAgo(n.lastHeartbeatAt, now)
  const t = HEARTBEAT[n.kind]
  return m >= t.offline ? 'offline' : m >= t.late ? 'late' : 'online'
}

export type Age = 'fresh' | 'aging' | 'stale'
export function ageOf(ms: number, now = scenarioNow()): Age {
  const m = minutesAgo(ms, now)
  return m > AGE.stale ? 'stale' : m > AGE.aging ? 'aging' : 'fresh'
}

export type TicketStatus = 'di_jalur' | 'lewat' | 'turun'
export function ticketStatus(t: Ticket, now = scenarioNow()): TicketStatus {
  if (t.checkedOutAt) return 'turun'
  return t.plannedReturnAt < now ? 'lewat' : 'di_jalur'
}

/** Isi layar e-paper. Baris pertama teks resmi, jam terbit, sumber, dan penafian selalu ada. */
export function displayPayload(
  line = RECOMMENDATION[0].split('. ')[0] + '.'
): DisplayPayload {
  return {
    volcano: VOLCANO.name,
    level: 'Level III (Siaga)',
    line,
    publishedAt: `${VOLCANO.publishedDate} ${VOLCANO.publishedAt} WIB`,
    checkedAt: hhmm(scenarioNow()),
    source: 'Sumber: MAGMA Indonesia, PVMBG',
    disclaimer: 'Bukan kanal peringatan resmi PVMBG',
    hint: 'Tekan untuk konfirmasi',
  }
}

function eruptionLine() {
  return 'Laporan erupsi Merapi masuk. Status tetap Level III (Siaga).'
}

/** Laporan erupsi rekaan, ditulis mengikuti pola laporan erupsi di MAGMA. Ditandai simulasi. */
export function eruptionBulletin(now: number): BulletinItem {
  const t = now - 4 * MINUTE
  return {
    id: `erupsi-${t}`,
    kind: 'laporan_erupsi',
    title: 'Laporan erupsi',
    publishedAt: t,
    simulated: true,
    text: [
      `Terjadi erupsi G. Merapi pada hari Jumat, ${tanggal(t).replace('Des', 'Desember')} 2026, pukul ${hhmm(t)} WIB dengan tinggi kolom abu teramati ± 1.000 m di atas puncak (± 3.968 m di atas permukaan laut). Kolom abu teramati berwarna kelabu dengan intensitas tebal ke arah barat daya.`,
      'Saat ini G. Merapi berada pada Status Level III (Siaga).',
    ],
  }
}

/** Satu jembatan LoRa tiruan untuk seluruh dasbor. */
export const bridge = new MockLoraBridge(() => {
  const s = useLapangan.getState()
  return {
    nodes: s.nodes,
    tickets: s.tickets,
    positions: s.positions,
    trails: TRAILS,
  }
})
// Node Pasar Bubrah: sinyal lemah, detak terakhir 11:44. Akan offline pukul 12:14.
bridge.mute('node-pasar-bubrah')

/** Kirim isi layar ke node lewat LoRa, lalu simpan untuk pratinjau e-paper. */
async function show(nodeId: string, payload: DisplayPayload) {
  await bridge.sendDisplay(nodeId, payload)
  useLapangan.setState((s) => ({
    displays: { ...s.displays, [nodeId]: payload },
  }))
}

let started = false
/** Hubungkan jembatan ke state. Dipanggil sekali dari tata letak dasbor. */
export function startLapangan() {
  if (started) return () => {}
  started = true
  const offs = [
    bridge.onHeartbeat((h) => {
      const st = useLapangan.getState()
      const n = st.nodes.find((x) => x.id === h.nodeId)
      if (!n) return
      const wasOffline = st.flags.includes(`offline:${n.id}`)
      useLapangan.setState({
        nodes: st.nodes.map((x) =>
          x.id === h.nodeId
            ? {
                ...x,
                lastHeartbeatAt: h.at,
                batteryPct: h.batteryPct,
                rssi: h.rssi,
                snr: h.snr,
              }
            : x
        ),
        flags: wasOffline
          ? st.flags.filter((f) => f !== `offline:${n.id}`)
          : st.flags,
      })
      if (wasOffline)
        useJangkau
          .getState()
          .log({
            kind: 'node_online',
            title: `${n.label} online lagi`,
            detail: `Baterai ${h.batteryPct}%.`,
          })
    }),
    bridge.onPosition((p) => {
      useLapangan.setState((st) => ({
        positions: [...st.positions, p],
        flags: st.flags.filter((f) => f !== `stale:${p.ticketId}`),
      }))
    }),
    bridge.onAck((a) => useJangkau.getState().acknowledgeLora(a.siteId)),
    // Tab HP pendaki (tiket, lembar) di peramban yang sama baru mengirim antreannya.
    listen((m) => {
      if (m.type === 'synced' || m.type === 'checkout')
        void useLapangan.getState().pullServer()
    }),
  ]
  bridge.start(15_000)
  const st = useLapangan.getState()
  st.evaluate()
  void st.pullServer()
  const timer = setInterval(() => useLapangan.getState().evaluate(), 10_000)
  return () => {
    offs.forEach((o) => o())
    bridge.stop()
    clearInterval(timer)
    started = false
  }
}

export { POST_NAME, RETENTION_DAYS }
