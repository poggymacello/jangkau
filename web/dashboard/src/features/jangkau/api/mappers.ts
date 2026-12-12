/**
 * Pemetaan respons backend ke tipe yang dipakai komponen Ari (Site, AckStatus, linimasa, zona).
 * Tidak ada angka yang dikarang: field yang tidak ada di backend dibiarkan kosong.
 */
import type { AckStatus, Site, SiteType } from '../data'
import type {
  FiturZona,
  JenisLokasi,
  Kejadian,
  PaketBaris,
  RespDiff,
  RespLokasi,
  RespPaket,
} from './types'
import { jam, tanggal } from './waktu'

// ---------------- level ----------------

const ROMAWI: Record<string, 1 | 2 | 3 | 4> = { I: 1, II: 2, III: 3, IV: 4 }

/** Angka level dari teks resmi ("Level III (Siaga)") untuk memilih warna saja. */
export function angkaLevel(
  teks: string | null | undefined,
  cadangan?: number | null
): 1 | 2 | 3 | 4 | null {
  const m = teks?.match(/Level\s+(IV|III|II|I)\b/i)
  if (m?.[1]) return ROMAWI[m[1].toUpperCase()] ?? null
  return cadangan && cadangan >= 1 && cadangan <= 4
    ? (cadangan as 1 | 2 | 3 | 4)
    : null
}

// ---------------- linimasa ----------------

const POLA_LEVEL = /^Level\s+(I|II|III|IV)\b/i

export type JenisItem = 'level' | 'erupsi' | 'abu' | 'status'

export type ItemLinimasa = {
  id: string
  jenis: Kejadian['jenis']
  /** Untuk ikon/warna di linimasa Ari. */
  kind: JenisItem
  jam: string
  tanggal: string
  waktuIso: string
  nomor: string
  /** Teks level/kode warna VONA, verbatim dari sumber. */
  levelTeks: string | null
  /** Teks utama (rekomendasi untuk VAR, deskripsi untuk VEN/VONA), verbatim. */
  teks: string
  /** Rekomendasi di dalam VEN/VONA bila ada, verbatim. */
  rekomendasi: string | null
  urlResmi: string | null
  catatanStatus: string | null
  sumberZona: boolean
}

/** Untuk tiap kejadian: apakah status gunung sama dengan kejadian sebelumnya (urut waktu). */
function hitungStatus(kejadian: Kejadian[]): Map<string, string> {
  const hasil = new Map<string, string>()
  const urut = [...kejadian].sort(
    (a, b) =>
      a.waktu_terbit.localeCompare(b.waktu_terbit) || a.id.localeCompare(b.id)
  )
  let sebelum: string | null = null
  for (const k of urut) {
    const lv =
      k.level_teks && POLA_LEVEL.test(k.level_teks) ? k.level_teks.trim() : null
    if (sebelum && lv && lv !== sebelum)
      hasil.set(k.id, `Status berubah dari ${sebelum}`)
    else if (sebelum && (k.jenis === 'VEN' || k.jenis === 'VONA'))
      hasil.set(k.id, 'Status tidak berubah · masuk linimasa lembar')
    if (lv) sebelum = lv
  }
  return hasil
}

const KIND: Record<Kejadian['jenis'], JenisItem> = {
  VAR: 'level',
  VEN: 'erupsi',
  VONA: 'abu',
  STATUS: 'status',
}

export function kejadianKeLinimasa(
  kejadian: Kejadian[],
  zonaKejadianId: string | null
): ItemLinimasa[] {
  const status = hitungStatus(kejadian)
  return kejadian.map((k) => {
    const teks =
      (k.jenis === 'VAR'
        ? k.teks_rekomendasi || k.teks_ringkas
        : k.teks_ringkas || k.teks_rekomendasi) || ''
    return {
      id: k.id,
      jenis: k.jenis,
      kind: KIND[k.jenis] ?? 'status',
      jam: jam(k.waktu_terbit),
      tanggal: tanggal(k.waktu_terbit),
      waktuIso: k.waktu_terbit,
      nomor: k.nomor,
      levelTeks: k.level_teks,
      teks,
      rekomendasi:
        k.jenis !== 'VAR' && k.teks_rekomendasi && k.teks_ringkas
          ? k.teks_rekomendasi
          : null,
      urlResmi: k.url_resmi,
      catatanStatus: status.get(k.id) ?? null,
      sumberZona: k.id === zonaKejadianId,
    }
  })
}

// ---------------- zona ----------------

export type ZonaPeta = {
  id: string
  feature: GeoJSON.Feature
  /** "Berdasarkan rekomendasi PVMBG no. X", dari backend. */
  label: string
  teksAsli: string
  catatan: string
  perluCek: boolean
  disetujuiOleh: string | null
  terbit: string | null
  urlResmi: string | null
  kejadianId: string
  /** Geometri kosong: zona tidak bisa digambar dari teks. */
  kosong: boolean
}

export function zonaKePeta(z: FiturZona): ZonaPeta {
  const g = z.geometry
  return {
    id: z.id,
    feature: {
      type: 'Feature',
      id: z.id,
      geometry: g,
      properties: { label: z.properties.label },
    },
    label: z.properties.label,
    teksAsli: z.teks_asli,
    catatan: z.properties.catatan,
    perluCek: z.properties.perlu_cek,
    disetujuiOleh: z.properties.disetujui_oleh,
    terbit: z.atribusi.waktu_terbit,
    urlResmi: z.atribusi.url_resmi,
    kejadianId: z.properties.kejadian_id,
    kosong:
      !g ||
      (g.type === 'GeometryCollection' && g.geometries.length === 0) ||
      ('coordinates' in g &&
        Array.isArray(g.coordinates) &&
        !g.coordinates.length),
  }
}

/** Kotak batas [[barat, selatan], [timur, utara]] dari geometri, atau null. */
export function batasGeometri(
  g: GeoJSON.Geometry | null | undefined
): [[number, number], [number, number]] | null {
  if (!g) return null
  let w = 180
  let s = 90
  let e = -180
  let n = -90
  let ada = false
  const kunjungi = (c: unknown): void => {
    if (!Array.isArray(c)) return
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const [x, y] = c as [number, number]
      w = Math.min(w, x)
      e = Math.max(e, x)
      s = Math.min(s, y)
      n = Math.max(n, y)
      ada = true
      return
    }
    c.forEach(kunjungi)
  }
  if (g.type === 'GeometryCollection')
    g.geometries.forEach((x) =>
      kunjungi('coordinates' in x ? x.coordinates : null)
    )
  else kunjungi(g.coordinates)
  return ada
    ? [
        [w, s],
        [e, n],
      ]
    : null
}

/** Kotak di sekitar satu titik, km ke segala arah. */
export function batasSekitar(
  lng: number,
  lat: number,
  km: number
): [[number, number], [number, number]] {
  const dLat = km / 110.574
  const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180))
  return [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat + dLat],
  ]
}

// ---------------- lokasi + paket → Site ----------------

const JENIS_SITE: Record<JenisLokasi, SiteType> = {
  desa: 'Desa',
  sekolah: 'Sekolah',
  faskes: 'Faskes',
  jalur: 'Pendakian',
  pos: 'Pendakian',
  pelabuhan: 'Pelabuhan',
  tambang: 'Tambang',
  wisata: 'Wisata',
}

export const NAMA_JENIS: Record<JenisLokasi, string> = {
  desa: 'Desa',
  jalur: 'Jalur pendakian',
  pos: 'Pos',
  pelabuhan: 'Pelabuhan dan dermaga',
  tambang: 'Tambang',
  wisata: 'Objek wisata',
  sekolah: 'Sekolah',
  faskes: 'Fasilitas kesehatan',
}

/** Paket terbaru per lokasi. */
export function paketTerbaru(p: RespPaket | null): Map<string, PaketBaris> {
  const per = new Map<string, PaketBaris>()
  for (const x of p?.data ?? []) {
    const ada = per.get(x.lokasi_id)
    if (!ada || x.dibuat_pada > ada.dibuat_pada) per.set(x.lokasi_id, x)
  }
  return per
}

/** Status lembar dari paket + konfirmasi: hanya tiga keadaan yang benar-benar diketahui backend. */
export function paketKeAck(p: PaketBaris | undefined): {
  status: AckStatus
  sentAt?: string
  ackAt?: string
} {
  if (!p || !p.terkirim_pada) return { status: 'unsent' }
  if (p.diterima_pada)
    return {
      status: 'received',
      sentAt: jam(p.terkirim_pada),
      ackAt: jam(p.diterima_pada),
    }
  return { status: 'waiting', sentAt: jam(p.terkirim_pada) }
}

function titik(
  g: GeoJSON.Geometry | null | undefined
): [number, number] | null {
  if (g?.type === 'Point') return g.coordinates as [number, number]
  const b = batasGeometri(g)
  return b ? [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2] : null
}

/**
 * Baris Site untuk tabel/peta Ari. zone 'new' = baru masuk dibanding zona sebelumnya (diff),
 * 'inside' = sudah di dalam. Status lembar dari paket operator (tanpa sesi: 'unsent').
 */
export function lokasiKeSite(
  lokasi: RespLokasi | null,
  diff: RespDiff | null,
  paket: RespPaket | null
): Site[] {
  const baru = new Set((diff?.baru ?? []).map((x) => x.id))
  const per = paketTerbaru(paket)
  const hasil: Site[] = []
  for (const x of lokasi?.data ?? []) {
    const p = titik(x.geom)
    if (!p) continue
    const ack = paketKeAck(per.get(x.id))
    hasil.push({
      id: x.id,
      osm: '',
      name: x.nama,
      type: JENIS_SITE[x.jenis] ?? 'Wisata',
      desa: '',
      kab: x.sumber,
      km: x.jarak_km,
      lng: p[0],
      lat: p[1],
      river:
        x.cakupan === 'sebagian'
          ? 'sebagian di dalam zona, perlu verifikasi'
          : 'di dalam zona rekomendasi',
      zone: baru.has(x.id) ? 'new' : 'inside',
      status: ack.status,
      channel: ack.status === 'received' ? 'app' : undefined,
      sentAt: ack.sentAt,
      ackAt: ack.ackAt,
      lead: '',
    })
  }
  return hasil
}

// ---------------- tautan resmi ----------------

const HOST_RESMI = ['magma.esdm.go.id', 'esdm.go.id']

/** Hanya tautan https ke domain resmi MAGMA/ESDM yang ditampilkan sebagai tautan. */
export function urlResmi(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return null
    if (
      !HOST_RESMI.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
    )
      return null
    return u.toString()
  } catch {
    return null
  }
}

export const VAAC_DARWIN = 'https://www.bom.gov.au/aviation/volcanic-ash/'
