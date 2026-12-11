/**
 * Penyimpanan lokal di IndexedDB (idb-keyval, Apache-2.0). Dipakai halaman dan service worker.
 * Antrean tidak pernah disimpan di localStorage.
 */
import { createStore, del, get, set, update, type UseStore } from 'idb-keyval'

let store: UseStore | undefined
const db = () => (store ??= createStore('jangkau', 'kv'))

export const KEY = {
  /** Tiket pendaki di HP ini. */
  tickets: 'hp:tiket',
  /** Buletin resmi terakhir yang tersimpan di HP ini. */
  bulletin: 'hp:buletin',
  /** Antrean kirim: tiket baru, posisi, konfirmasi, turun. */
  queue: 'antrean',
  /** Server simulasi di peramban yang sama (prototipe tanpa backend). */
  srvTickets: 'server:tiket',
  srvPositions: 'server:posisi',
  srvAcks: 'server:konfirmasi',
  /** Buletin yang "didorong" server ke HP pendaki (skenario demo). */
  srvBulletins: 'server:buletin',
} as const

export const idb = {
  get: <T>(k: string) => get<T>(k, db()),
  set: (k: string, v: unknown) => set(k, v, db()),
  update: <T>(k: string, fn: (old: T | undefined) => T) =>
    update<T>(k, fn, db()),
  del: (k: string) => del(k, db()),
}
