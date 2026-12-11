/**
 * Antrean kirim di IndexedDB. Bisa dipakai di halaman dan di service worker (tanpa DOM).
 *
 * Setiap item menyimpan `recordedAt` (jam skenario saat direkam) supaya server bisa membedakan
 * titik lama dari yang baru. Prototipe tidak punya backend: "server" adalah kunci server:* di
 * IndexedDB peramban yang sama, dan datanya diperiksa ulang dengan skema zod sebelum disimpan.
 */
import { z } from 'zod'
import {
  PositionSchema,
  TicketIdSchema,
  TicketSchema,
} from '../lapangan/schema'
import { post } from './channel'
import { idb, KEY } from './idb'

const Base = z.object({
  qid: z.string(),
  recordedAt: z.number(),
  /** Jam asli peramban saat masuk antrean; dipakai menghitung jam terima di server. */
  enqueuedReal: z.number(),
})
export const QueueItemSchema = z.discriminatedUnion('kind', [
  Base.extend({ kind: z.literal('ticket'), ticket: TicketSchema }),
  Base.extend({ kind: z.literal('position'), position: PositionSchema }),
  Base.extend({
    kind: z.literal('ack'),
    siteId: z.string(),
    dispatchId: z.string(),
  }),
  Base.extend({ kind: z.literal('checkout'), ticketId: TicketIdSchema }),
])
export type QueueItem = z.infer<typeof QueueItemSchema>
type NewItem = QueueItem extends infer T
  ? T extends QueueItem
    ? Omit<T, 'qid' | 'enqueuedReal'>
    : never
  : never

const rid = () => Math.random().toString(36).slice(2, 10)

export async function enqueue(
  item: NewItem,
  opts: { backgroundSync?: boolean } = {}
) {
  const full = QueueItemSchema.parse({
    ...item,
    qid: rid(),
    enqueuedReal: Date.now(),
  })
  await idb.update<QueueItem[]>(KEY.queue, (q) => [...(q ?? []), full])
  // Mode demo "tanpa sinyal" mematikan Background Sync supaya antrean tidak langsung terkirim.
  if (opts.backgroundSync !== false) await requestBackgroundSync()
}

export async function pendingCounts() {
  const q = (await idb.get<QueueItem[]>(KEY.queue)) ?? []
  return {
    total: q.length,
    positions: q.filter((i) => i.kind === 'position').length,
    acks: q.filter((i) => i.kind === 'ack').length,
  }
}

let flushing: Promise<number> | null = null
let again = false

/**
 * Kirim isi antrean bila ada sinyal. Mengembalikan jumlah item yang terkirim.
 * Item yang masuk saat pengiriman berjalan ikut dikirim di putaran berikutnya.
 */
export function flush(): Promise<number> {
  if (flushing) {
    again = true
    return flushing
  }
  flushing = (async () => {
    let total = 0
    do {
      again = false
      total += await doFlush()
    } while (again)
    return total
  })().finally(() => (flushing = null))
  return flushing
}

async function doFlush() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0
  const items = ((await idb.get<unknown[]>(KEY.queue)) ?? [])
    .map((i) => QueueItemSchema.safeParse(i))
    .filter((r) => r.success)
    .map((r) => r.data)
  if (!items.length) return 0
  // Jeda kecil: meniru perjalanan ke server.
  await new Promise((r) => setTimeout(r, 400))
  const received = (i: QueueItem) =>
    i.recordedAt + (Date.now() - i.enqueuedReal)

  const tickets = items.filter((i) => i.kind === 'ticket').map((i) => i.ticket)
  const checkouts = items.filter((i) => i.kind === 'checkout')
  const positions = items
    .filter((i) => i.kind === 'position')
    .map((i) =>
      PositionSchema.parse({ ...i.position, receivedAt: received(i) })
    )
  const acks = items
    .filter((i) => i.kind === 'ack')
    .map((i) => ({
      siteId: i.siteId,
      dispatchId: i.dispatchId,
      channel: 'web',
      at: received(i),
    }))

  await idb.update<unknown[]>(KEY.srvTickets, (old) => {
    const list = (old ?? []).map((t) => TicketSchema.parse(t))
    for (const t of tickets) if (!list.some((x) => x.id === t.id)) list.push(t)
    for (const c of checkouts) {
      const t = list.find((x) => x.id === c.ticketId)
      if (t && !t.checkedOutAt) {
        t.checkedOutAt = c.recordedAt
        t.deleteAfter = c.recordedAt + 7 * 86_400_000
      }
    }
    return list
  })
  if (positions.length)
    await idb.update<unknown[]>(KEY.srvPositions, (old) => [
      ...(old ?? []),
      ...positions,
    ])
  if (acks.length)
    await idb.update<unknown[]>(KEY.srvAcks, (old) => [...(old ?? []), ...acks])

  const sent = new Set(items.map((i) => i.qid))
  await idb.update<QueueItem[]>(KEY.queue, (q) =>
    (q ?? []).filter((i) => !sent.has(i.qid))
  )
  post({ type: 'synced', count: items.length })
  return items.length
}

/** Background Sync bila peramban mendukung (Chrome/Edge Android). iOS Safari tidak punya. */
async function requestBackgroundSync() {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator))
      return
    const reg = await navigator.serviceWorker.getRegistration()
    const sync = (
      reg as
        | (ServiceWorkerRegistration & {
            sync?: { register(tag: string): Promise<void> }
          })
        | undefined
    )?.sync
    await sync?.register('jangkau-kirim')
  } catch {
    // Tidak didukung atau ditolak: antrean tetap dikirim saat event online atau tombol manual.
  }
}

/** Data server simulasi, untuk dasbor. */
export async function serverData() {
  const tickets = ((await idb.get<unknown[]>(KEY.srvTickets)) ?? []).flatMap(
    (t) => {
      const r = TicketSchema.safeParse(t)
      return r.success ? [r.data] : []
    }
  )
  const positions = (
    (await idb.get<unknown[]>(KEY.srvPositions)) ?? []
  ).flatMap((p) => {
    const r = PositionSchema.safeParse(p)
    return r.success ? [r.data] : []
  })
  const acks = (
    (await idb.get<{ siteId: string; at: number }[]>(KEY.srvAcks)) ?? []
  ).filter((a) => typeof a?.siteId === 'string')
  return { tickets, positions, acks }
}
