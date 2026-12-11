/**
 * Buletin resmi untuk HP pendaki: /data/buletin.json (network-first lewat service worker),
 * ditambah buletin yang "didorong" server simulasi saat skenario demo. Disimpan di IndexedDB
 * bersama jam simpan supaya umur data di HP bisa ditampilkan.
 */
import { z } from 'zod'
import { BulletinItemSchema, type BulletinItem } from './channel'
import { idb, KEY } from './idb'

const FileSchema = z.object({
  volcano: z.string(),
  level: z.number().int().min(1).max(4),
  items: z.array(BulletinItemSchema),
})
const SavedSchema = FileSchema.extend({ savedAt: z.number() })
export type SavedBulletin = z.infer<typeof SavedSchema>

export async function readSaved() {
  const r = SavedSchema.safeParse(await idb.get(KEY.bulletin))
  return r.success ? r.data : null
}

/** Ambil buletin terbaru bila ada sinyal; bila gagal, pakai yang tersimpan. */
export async function refreshBulletin(
  now: number,
  online: boolean
): Promise<SavedBulletin | null> {
  const saved = await readSaved()
  if (!online) return saved
  try {
    const res = await fetch('/data/buletin.json', { cache: 'no-store' })
    // Tanpa jaringan, service worker menjawab dari salinan (header x-jangkau-cache).
    // Salinan itu bukan data baru, jadi umur data tidak di-reset.
    const fromCache = res.headers.get('x-jangkau-cache') === '1'
    if (fromCache && saved) return saved
    const file = FileSchema.parse(await res.json())
    const served = Date.parse(res.headers.get('date') ?? '')
    const savedAt =
      fromCache && Number.isFinite(served)
        ? now - Math.max(0, Date.now() - served)
        : now
    const pushed = z
      .array(BulletinItemSchema)
      .catch([])
      .parse((await idb.get(KEY.srvBulletins)) ?? [])
    const next: SavedBulletin = {
      ...file,
      items: [...file.items, ...pushed],
      savedAt,
    }
    await idb.set(KEY.bulletin, next)
    return next
  } catch {
    return saved
  }
}

/** Tambah buletin yang diterima langsung (BroadcastChannel) tanpa menunggu unduh ulang. */
export async function addPushed(item: BulletinItem, now: number) {
  const saved = await readSaved()
  if (!saved) return null
  const next = {
    ...saved,
    items: [...saved.items.filter((i) => i.id !== item.id), item],
    savedAt: now,
  }
  await idb.set(KEY.bulletin, next)
  return next
}

/** Urut terbaru di atas. Rekomendasi lama ditandai sudah diganti. */
export function ordered(items: BulletinItem[]) {
  const sorted = [...items].sort((a, b) => b.publishedAt - a.publishedAt)
  const latestRec = sorted.find((i) => i.kind === 'rekomendasi')
  return sorted.map((i) => ({
    ...i,
    superseded: i.kind === 'rekomendasi' && i !== latestRec,
  }))
}
