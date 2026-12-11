/**
 * Model data modul pendaki dan lapisan LoRa. Semua data yang masuk dari formulir,
 * antrean IndexedDB, atau pesan antartab diperiksa dengan skema ini dulu.
 */
import { z } from 'zod'

const lngLat = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
])

export const TrailSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  siteIds: z.array(z.string()),
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(lngLat).min(2),
  }),
  postSiteId: z.string(),
  gatewayNodeId: z.string().optional(),
})
export type Trail = z.infer<typeof TrailSchema>

/** ID tiket acak 16 huruf/angka, tidak bisa ditebak dan tidak memuat data pribadi. */
export const TicketIdSchema = z
  .string()
  .regex(/^[a-z0-9]{16}$/, 'ID tiket tidak valid')

/** Nomor HP Indonesia, disimpan dalam bentuk 08xxxxxxxxx. */
export const PhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s.-]/g, '').replace(/^\+?62/, '0'))
  .pipe(
    z
      .string()
      .regex(/^08[1-9]\d{7,10}$/, 'Nomor HP tidak valid, contoh 0812 3456 7890')
  )

export const TicketSchema = z.object({
  id: TicketIdSchema,
  trailId: z.string(),
  leaderName: z.string().trim().min(2).max(60),
  groupSize: z.number().int().min(1).max(30),
  phone: z.string().regex(/^08\d{8,11}$/),
  emergencyContact: z.string().trim().min(5).max(80),
  plannedReturnAt: z.number(),
  checkedInAt: z.number(),
  checkedOutAt: z.number().optional(),
  trackerId: z
    .string()
    .regex(/^trk-\d{2}$/)
    .optional(),
  locationConsent: z.boolean(),
  /** Diisi saat turun: tiket dihapus otomatis setelah waktu ini. */
  deleteAfter: z.number().nullable(),
})
export type Ticket = z.infer<typeof TicketSchema>

export const PositionSchema = z.object({
  ticketId: TicketIdSchema,
  source: z.enum(['lora', 'hp']),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracyM: z.number().nonnegative().optional(),
  /** Waktu titik direkam di HP atau pelacak. */
  recordedAt: z.number(),
  /** Waktu titik sampai di server. Kosong selama masih di antrean HP. */
  receivedAt: z.number().nullable(),
  viaNodeId: z.string().optional(),
})
export type Position = z.infer<typeof PositionSchema>

export const CAPABILITIES = ['siren', 'display', 'ack_button', 'gps'] as const
export const LoraNodeSchema = z.object({
  id: z.string(),
  kind: z.enum(['gateway', 'site_node', 'tracker']),
  label: z.string(),
  siteId: z.string().optional(),
  ticketId: TicketIdSchema.optional(),
  /** Posisi tetap gateway dan node lokasi. Pelacak memakai posisi rombongan. */
  at: lngLat.optional(),
  lastHeartbeatAt: z.number(),
  batteryPct: z.number().min(0).max(100),
  rssi: z.number().optional(),
  snr: z.number().optional(),
  capabilities: z.array(z.enum(CAPABILITIES)),
})
export type LoraNode = z.infer<typeof LoraNodeSchema>

export const AckSchema = z.object({
  dispatchId: z.string(),
  siteId: z.string(),
  channel: z.enum(['web', 'lora_button', 'telepon']),
  at: z.number(),
  by: z.string().optional(),
})
export type Ack = z.infer<typeof AckSchema>

export const SirenEventSchema = z.object({
  nodeId: z.string(),
  triggeredBy: z.string().min(2),
  triggeredAt: z.number(),
  reason: z.string().min(5),
  confirmedAt: z.number(),
})
export type SirenEvent = z.infer<typeof SirenEventSchema>

/** Kiriman informasi resmi (rekomendasi atau laporan erupsi) ke lokasi dan jalur. */
export type Dispatch = {
  id: string
  at: number
  kind: 'rekomendasi' | 'laporan_erupsi'
  title: string
  /** Jam terbit di MAGMA. */
  publishedAt: number
  /** Baris pertama teks resmi, untuk notifikasi dan layar e-paper. */
  line: string
  trailIds: string[]
}

/** Status sampainya kiriman ke HP atau pelacak pendaki, terpisah dari konfirmasi pos. */
export type Delivery = {
  dispatchId: string
  ticketId: string
  channel: 'hp' | 'pelacak'
  status: 'menunggu' | 'terkirim'
  at?: number
}

/** Isi formulir daftar pendaki. Teks mentah dari input, diubah ke tipe yang benar di sini. */
export const CheckinFormSchema = z.object({
  leaderName: z
    .string()
    .trim()
    .min(2, 'Nama ketua minimal 2 huruf')
    .max(60, 'Nama terlalu panjang'),
  groupSize: z.coerce
    .number({ message: 'Isi jumlah orang' })
    .int('Jumlah orang harus bilangan bulat')
    .min(1, 'Minimal 1 orang')
    .max(30, 'Rombongan lebih dari 30 orang daftar di pos'),
  phone: PhoneSchema,
  emergencyContact: z
    .string()
    .trim()
    .min(5, 'Isi nama dan nomor kontak darurat')
    .max(80, 'Terlalu panjang')
    .refine(
      (v) => /\d{8,}/.test(v.replace(/[\s.-]/g, '')),
      'Sertakan nomor kontak darurat'
    ),
  plannedReturn: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Isi jam rencana turun'),
  trackerId: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s/g, ''))
    .pipe(
      z.union([
        z.literal(''),
        z.string().regex(/^T-?\d{1,2}$/, 'Nomor stiker pelacak, contoh T-07'),
      ])
    )
    .transform((v) =>
      v ? `trk-${v.replace(/\D/g, '').padStart(2, '0')}` : undefined
    ),
  locationConsent: z.boolean(),
})
export type CheckinForm = z.input<typeof CheckinFormSchema>

export const ReasonSchema = z
  .string()
  .trim()
  .min(5, 'Alasan wajib diisi, minimal 5 huruf')
  .max(200, 'Alasan terlalu panjang')

export const NoteSchema = z
  .string()
  .trim()
  .min(3, 'Catatan wajib diisi')
  .max(300, 'Catatan terlalu panjang')
