/**
 * Data halaman cerita: public/data/cerita-lewotobi.json, dibuat oleh
 * backend/scripts/ekspor_cerita.py dari replay fixture lewotobi_nov2024 lewat engine produk.
 * Semua angka di halaman dihitung di sini dari berkas itu, tidak ada yang ditulis tangan.
 */
import type { MultiPolygon, Polygon } from 'geojson'

export type Sorotan = {
  awal: number
  akhir: number
  jenis: 'radius' | 'sektor'
  km: number
  arah?: string[]
}

export type Bagian = {
  jenis: 'radius' | 'sektor'
  km: number
  arah?: string
  geom: Polygon
}

export type Tahap = {
  nomor: string
  waktu_terbit: string
  level_teks: string | null
  url_resmi: string | null
  butir_1: string
  sorotan: Sorotan[]
  radius_km: number | null
  sektor: { arah: string; km: number }[]
  perlu_cek: boolean
  alasan_cek: string
  geom: Polygon | MultiPolygon
  bagian: Bagian[]
  lokasi: { id: string; cakupan: 'penuh' | 'sebagian' }[]
  paket: number
  nomor_lain?: string[]
}

export type Lokasi = {
  id: string
  jenis: string
  nama: string
  titik: [number, number]
  penduduk: number | null
  jarak_km: number
}

export type CeritaData = {
  sumber: string
  fixture_diambil_pada: string
  sumber_lokasi: Record<string, string>
  gunung: { kode: string; nama: string; puncak: [number, number] }
  radius_data_km: number
  wilayah: string | null
  tahap: Tahap[]
  lokasi: Lokasi[]
}

export type Ringkas = { desa: number; jiwa: number; lokasi: number; paket: number }

export type Cerita = CeritaData & {
  /** Indeks tahap pertama yang memuat lokasi ini, -1 bila tidak pernah masuk zona. */
  masuk: Map<string, number>
  ringkas: Ringkas[]
  /** Lokasi di zona tahap terakhir, urut jarak dari puncak. */
  akhir: Lokasi[]
  semua: { desa: number; lain: number; jiwa: number }
}

export async function muatCerita(signal?: AbortSignal): Promise<Cerita> {
  const r = await fetch('/data/cerita-lewotobi.json', { signal })
  if (!r.ok) throw new Error(`Data cerita tidak bisa dimuat (${r.status})`)
  return olah((await r.json()) as CeritaData)
}

function olah(d: CeritaData): Cerita {
  const byId = new Map(d.lokasi.map((l) => [l.id, l]))
  const masuk = new Map<string, number>()
  d.tahap.forEach((t, i) => {
    for (const x of t.lokasi) if (!masuk.has(x.id)) masuk.set(x.id, i)
  })
  const ringkas = d.tahap.map((t) => {
    const lok = t.lokasi.map((x) => byId.get(x.id)).filter((l): l is Lokasi => !!l)
    const desa = lok.filter((l) => l.jenis === 'desa')
    return {
      desa: desa.length,
      jiwa: desa.reduce((s, l) => s + (l.penduduk ?? 0), 0),
      lokasi: lok.length,
      paket: t.paket,
    }
  })
  const terakhir = d.tahap[d.tahap.length - 1]
  const akhir = (terakhir?.lokasi ?? [])
    .map((x) => byId.get(x.id))
    .filter((l): l is Lokasi => !!l)
    .sort((a, b) => a.jarak_km - b.jarak_km)
  const desa = d.lokasi.filter((l) => l.jenis === 'desa')
  return {
    ...d,
    masuk,
    ringkas,
    akhir,
    semua: {
      desa: desa.length,
      lain: d.lokasi.length - desa.length,
      jiwa: desa.reduce((s, l) => s + (l.penduduk ?? 0), 0),
    },
  }
}

export const fmtAngka = (n: number) => Math.round(n).toLocaleString('id-ID')
export const fmtKm = (km: number) => `${String(km).replace('.', ',')} km`

/** Laporan Lewotobi memakai WITA; waktu terbit dari engine sudah +08:00. */
const fmtWaktu = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Makassar',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function waktuWita(iso: string): { tanggal: string; jam: string } {
  const p: Record<string, string> = {}
  for (const x of fmtWaktu.formatToParts(new Date(iso))) p[x.type] = x.value
  return {
    tanggal: `${p.day} ${(p.month ?? '').replace('.', '')} ${p.year}`,
    jam: `${p.hour}.${p.minute} WITA`,
  }
}

/** "Level IV (Awas)" -> 4 */
export function angkaLevel(teks: string | null): 1 | 2 | 3 | 4 | null {
  const m = teks?.match(/Level\s+(IV|III|II|I)\b/)
  if (!m) return null
  return ({ I: 1, II: 2, III: 3, IV: 4 } as const)[m[1] as 'I' | 'II' | 'III' | 'IV']
}

/**
 * Lokasi yang belum menekan Diterima di babak 5: dipilih tetap dari id (bukan acak),
 * supaya gulir maju-mundur selalu sama.
 */
export function belumMenerima(akhir: Lokasi[], jumlah = 3): Set<string> {
  const skor = (id: string) => {
    let h = 2166136261
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
    return h >>> 0
  }
  return new Set(
    [...akhir]
      .sort((a, b) => skor(a.id) - skor(b.id))
      .slice(0, Math.min(jumlah, Math.max(0, akhir.length - 1)))
      .map((l) => l.id)
  )
}

/** "1 sampai 9 Nov 2024" bila bulan dan tahun sama. */
export function rentangTanggal(a: string, b: string): string {
  const x = waktuWita(a).tanggal.split(' ')
  const y = waktuWita(b).tanggal.split(' ')
  if (x[1] === y[1] && x[2] === y[2]) return `${x[0]} sampai ${y.join(' ')}`
  return `${x.join(' ')} sampai ${y.join(' ')}`
}
