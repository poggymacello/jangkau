/**
 * Web Push untuk penanggung jawab lokasi (PRD F12). Standar W3C Push API + VAPID, tanpa SDK
 * pihak ketiga. Perangkat didaftarkan lewat tautan lembar yang masih berlaku; tidak ada akun.
 */
import { ambil, enc, minta } from './client'
import type { KunciNotifikasi } from './types'

export type KeadaanPush =
  | 'tidak-didukung'
  | 'belum-dikonfigurasi'
  | 'ditolak'
  | 'mati'
  | 'aktif'

function keUint8(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4)
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/')
  const biner = atob(b64)
  const hasil = new Uint8Array(new ArrayBuffer(biner.length))
  for (let i = 0; i < biner.length; i++) hasil[i] = biner.charCodeAt(i)
  return hasil
}

export function pushDidukung(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

async function registrasi(): Promise<ServiceWorkerRegistration | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? navigator.serviceWorker.ready : null
}

export async function keadaanPush(): Promise<KeadaanPush> {
  if (!pushDidukung()) return 'tidak-didukung'
  if (Notification.permission === 'denied') return 'ditolak'
  const reg = await registrasi()
  if (!reg) return 'tidak-didukung'
  const sub = await reg.pushManager.getSubscription()
  return sub ? 'aktif' : 'mati'
}

/** Minta izin, berlangganan, lalu daftarkan perangkat untuk lokasi pemilik token. */
export async function aktifkanPush(token: string): Promise<KeadaanPush> {
  if (!pushDidukung()) return 'tidak-didukung'
  const kunci = await ambil<KunciNotifikasi>('/api/notifikasi/kunci')
  if (!kunci.webpush || !kunci.vapid_public_key) return 'belum-dikonfigurasi'
  const izin = await Notification.requestPermission()
  if (izin !== 'granted') return 'ditolak'
  const reg = await registrasi()
  if (!reg) return 'tidak-didukung'
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keUint8(kunci.vapid_public_key),
    }))
  const j = sub.toJSON()
  await minta('POST', `/api/lembar/${enc(token)}/langganan`, {
    endpoint: j.endpoint,
    keys: { p256dh: j.keys?.p256dh, auth: j.keys?.auth },
  })
  return 'aktif'
}

export async function matikanPush(token: string): Promise<KeadaanPush> {
  const reg = pushDidukung() ? await registrasi() : null
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    try {
      await minta('POST', `/api/lembar/${enc(token)}/langganan/hapus`, {
        endpoint: sub.endpoint,
      })
    } finally {
      await sub.unsubscribe()
    }
  }
  return 'mati'
}
