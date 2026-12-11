/**
 * Klien REST ke backend Jangkau. Satu-satunya pintu data MAGMA di dasbor: tidak ada
 * panggilan ke MAGMA dari browser. Diporting dari cabang dasbor-bpbd-api (src/api.ts).
 *
 * Sesi operator (token Bearer) disimpan di sessionStorage, hilang saat tab ditutup.
 */
import { useSyncExternalStore } from 'react'

const KUNCI_SESI = 'jangkau.operator'

export interface SesiOperator {
  token: string
  nama: string
  kedaluwarsa: string
}

/** Pesan galat yang ramah untuk kode HTTP yang diharapkan dari backend. */
const PESAN_STATUS: Record<number, string> = {
  401: 'Sesi operator tidak berlaku. Masuk lagi.',
  403: 'Tidak diizinkan.',
  404: 'Data tidak ditemukan.',
  409: 'Permintaan bentrok dengan keadaan data saat ini.',
  410: 'Tautan sudah kedaluwarsa.',
  429: 'Terlalu banyak permintaan. Coba lagi sebentar.',
  503: 'Layanan belum siap (akun operator atau sumber data belum dikonfigurasi).',
}

export class GalatApi extends Error {
  status: number
  constructor(status: number, pesan: string) {
    super(pesan)
    this.status = status
  }
}

function bacaSesi(): SesiOperator | null {
  try {
    const mentah = sessionStorage.getItem(KUNCI_SESI)
    if (!mentah) return null
    const s = JSON.parse(mentah) as SesiOperator
    if (!s.token || new Date(s.kedaluwarsa).getTime() < Date.now()) return null
    return s
  } catch {
    return null
  }
}

let sesi: SesiOperator | null = bacaSesi()
const pendengar = new Set<() => void>()

function aturSesi(s: SesiOperator | null) {
  sesi = s
  try {
    if (s) sessionStorage.setItem(KUNCI_SESI, JSON.stringify(s))
    else sessionStorage.removeItem(KUNCI_SESI)
  } catch {
    // sessionStorage tidak tersedia: sesi hanya hidup di memori tab ini
  }
  pendengar.forEach((f) => f())
}

async function pesanGalat(r: Response): Promise<string> {
  try {
    const b = (await r.json()) as { detail?: unknown }
    if (typeof b.detail === 'string') return b.detail
    if (Array.isArray(b.detail)) return 'Isian tidak valid.'
  } catch {
    // bukan JSON
  }
  return PESAN_STATUS[r.status] ?? `Permintaan gagal (${r.status}).`
}

export async function minta<T>(
  metode: 'GET' | 'POST',
  jalur: string,
  badan?: unknown
): Promise<T> {
  const kepala: Record<string, string> = { Accept: 'application/json' }
  if (badan !== undefined) kepala['Content-Type'] = 'application/json'
  if (sesi) kepala.Authorization = `Bearer ${sesi.token}`
  let r: Response
  try {
    r = await fetch(jalur, {
      method: metode,
      headers: kepala,
      body: badan === undefined ? undefined : JSON.stringify(badan),
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch {
    throw new GalatApi(
      0,
      'Backend Jangkau tidak terjangkau. Periksa apakah server berjalan.'
    )
  }
  if (!r.ok) {
    const pesan = await pesanGalat(r)
    // Sesi habis di server (mis. server dimulai ulang): kembali ke formulir masuk.
    if (r.status === 401 && sesi && !jalur.endsWith('/operator/masuk'))
      aturSesi(null)
    throw new GalatApi(r.status, pesan)
  }
  const jenis = r.headers.get('content-type') ?? ''
  if (!jenis.includes('application/json'))
    throw new GalatApi(
      r.status,
      'Jawaban bukan JSON. Periksa proxy /api ke backend Jangkau.'
    )
  return (await r.json()) as T
}

export const ambil = <T>(jalur: string): Promise<T> => minta<T>('GET', jalur)

/** GET yang mengembalikan null bila 404 (mis. gunung belum punya zona). */
export async function ambilAtauNull<T>(jalur: string): Promise<T | null> {
  try {
    return await ambil<T>(jalur)
  } catch (e) {
    if (e instanceof GalatApi && e.status === 404) return null
    throw e
  }
}

export const enc = encodeURIComponent

export function pesanDari(e: unknown): string {
  if (e instanceof GalatApi) return e.message
  return 'Backend Jangkau tidak terjangkau. Periksa apakah server berjalan.'
}

export const operator = {
  get sesi(): SesiOperator | null {
    return sesi
  },
  dengar(f: () => void): () => void {
    pendengar.add(f)
    return () => pendengar.delete(f)
  },
  async masuk(nama: string, sandi: string): Promise<void> {
    const r = await minta<SesiOperator>('POST', '/api/operator/masuk', {
      nama,
      sandi,
    })
    aturSesi({ token: r.token, nama: r.nama, kedaluwarsa: r.kedaluwarsa })
  },
  async keluar(): Promise<void> {
    try {
      if (sesi) await minta('POST', '/api/operator/keluar')
    } catch {
      // sesi di server mungkin sudah habis; tetap bersihkan di sini
    } finally {
      aturSesi(null)
    }
  },
}

/** Sesi operator yang reaktif untuk komponen React. */
export function useSesiOperator(): SesiOperator | null {
  return useSyncExternalStore(
    operator.dengar,
    () => sesi,
    () => null
  )
}
