/**
 * Sisi HP pendaki: tiket disimpan di IndexedDB dulu, lalu masuk antrean kirim.
 * Tidak ada data pribadi di URL; hanya ID tiket acak.
 */
import { idb, KEY } from '../offline/idb'
import { enqueue } from '../offline/queue'
import { INITIAL_TICKETS, RETENTION_DAYS, along, trailById } from './data'
import { TicketSchema, type Position, type Ticket } from './schema'
import { scenarioNow } from './time'

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** 16 huruf/angka acak dari crypto (sekitar 82 bit), tanpa bias modulo. */
export function newTicketId() {
  let out = ''
  while (out.length < 16) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) {
      if (b < 252 && out.length < 16) out += ALPHABET[b % 36]
    }
  }
  return out
}

async function readAll(): Promise<Ticket[]> {
  const raw = (await idb.get<unknown[]>(KEY.tickets)) ?? []
  return raw.flatMap((t) => {
    const r = TicketSchema.safeParse(t)
    return r.success ? [r.data] : []
  })
}

/** Hapus tiket di HP yang sudah lewat batas simpan. */
export async function purgeLocal(now = scenarioNow()) {
  const all = await readAll()
  const keep = all.filter((t) => t.deleteAfter === null || t.deleteAfter > now)
  if (keep.length !== all.length) await idb.set(KEY.tickets, keep)
  return all.length - keep.length
}

export async function saveTicket(t: Ticket, backgroundSync = true) {
  const valid = TicketSchema.parse(t)
  await idb.update<Ticket[]>(KEY.tickets, (old) => [
    ...(old ?? []).filter((x) => x.id !== valid.id),
    valid,
  ])
  await enqueue(
    { kind: 'ticket', ticket: valid, recordedAt: valid.checkedInAt },
    { backgroundSync }
  )
}

/** Tiket di HP ini. ID contoh dari data demo dipakai bila belum ada di HP (pratinjau dari sidebar). */
export async function loadTicket(
  id: string
): Promise<{ ticket: Ticket; demo: boolean } | null> {
  await purgeLocal()
  const mine = (await readAll()).find((t) => t.id === id)
  if (mine) return { ticket: mine, demo: false }
  const seed = INITIAL_TICKETS.find((t) => t.id === id && !t.checkedOutAt)
  return seed ? { ticket: seed, demo: true } : null
}

export async function checkoutLocal(t: Ticket, backgroundSync = true) {
  const now = scenarioNow()
  const next = {
    ...t,
    checkedOutAt: now,
    deleteAfter: now + RETENTION_DAYS * 86_400_000,
  }
  await idb.update<Ticket[]>(KEY.tickets, (old) => [
    ...(old ?? []).filter((x) => x.id !== t.id),
    next,
  ])
  await enqueue(
    { kind: 'checkout', ticketId: t.id, recordedAt: now },
    { backgroundSync }
  )
  return next
}

/**
 * Ambil satu titik GPS. Bila HP jauh dari jalur (demo di luar Merapi), koordinat asli dibuang
 * dan diganti titik simulasi di jalur, supaya lokasi asli penguji tidak tersimpan.
 */
export function capturePosition(
  t: Ticket
): Promise<Position & { simulated: boolean }> {
  const trail = trailById(t.trailId)!
  const line = trail.geometry.coordinates as [number, number][]
  const simulated = (): Position & { simulated: boolean } => {
    const [lon, lat] = along(line, 0.35 + Math.random() * 0.1)
    return {
      ticketId: t.id,
      source: 'hp',
      lon,
      lat,
      accuracyM: 25,
      recordedAt: scenarioNow(),
      receivedAt: null,
      simulated: true,
    }
  }
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(simulated())
    navigator.geolocation.getCurrentPosition(
      (g) => {
        const near = line.some(
          ([x, y]) =>
            Math.hypot(x - g.coords.longitude, y - g.coords.latitude) < 0.45
        )
        if (!near) return resolve(simulated())
        resolve({
          ticketId: t.id,
          source: 'hp',
          lon: g.coords.longitude,
          lat: g.coords.latitude,
          accuracyM: Math.round(g.coords.accuracy),
          recordedAt: scenarioNow(),
          receivedAt: null,
          simulated: false,
        })
      },
      () => resolve(simulated()),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }
    )
  })
}

export async function queuePosition(p: Position, backgroundSync = true) {
  const { ticketId, source, lat, lon, accuracyM, recordedAt } = p
  await enqueue(
    {
      kind: 'position',
      position: {
        ticketId,
        source,
        lat,
        lon,
        accuracyM,
        recordedAt,
        receivedAt: null,
      },
      recordedAt,
    },
    { backgroundSync }
  )
}
