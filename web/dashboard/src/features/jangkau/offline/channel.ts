/**
 * Pesan antartab di peramban yang sama (BroadcastChannel). Dipakai untuk demo: tab dasbor
 * dan tab HP pendaki saling melihat tiket, posisi, dan buletin tanpa backend.
 */
import { z } from 'zod'

const NAME = 'jangkau-sim'

export const BulletinItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['rekomendasi', 'laporan_erupsi']),
  title: z.string(),
  /** Jam terbit di MAGMA, ms epoch. */
  publishedAt: z.number(),
  text: z.array(z.string()).min(1),
  simulated: z.boolean(),
})
export type BulletinItem = z.infer<typeof BulletinItemSchema>

const MessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('synced'), count: z.number() }),
  z.object({ type: z.literal('bulletin'), item: BulletinItemSchema }),
  z.object({ type: z.literal('checkout'), ticketId: z.string() }),
])
export type SimMessage = z.infer<typeof MessageSchema>

export function post(msg: SimMessage) {
  if (typeof BroadcastChannel === 'undefined') return
  const ch = new BroadcastChannel(NAME)
  ch.postMessage(msg)
  ch.close()
}

export function listen(cb: (msg: SimMessage) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const ch = new BroadcastChannel(NAME)
  ch.onmessage = (e) => {
    const r = MessageSchema.safeParse(e.data)
    if (r.success) cb(r.data)
  }
  return () => ch.close()
}
