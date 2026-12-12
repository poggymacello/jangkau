// Bentuk respons backend Jangkau (lihat backend/openapi.yaml). Hanya field yang dipakai dasbor.
// Diporting dari cabang dasbor-bpbd-api (web/dashboard/src/types.ts).

export interface Atribusi {
  sumber: string
  waktu_terbit: string | null
  diambil_pada: string | null
  url_resmi: string | null
  disclaimer: string
}

export interface Gunung {
  kode: string
  nama: string
  lat: number
  lon: number
  elevasi: number | null
  level: number | null
  status_teks: string | null
  level_berlaku: string | null
}

export type JenisKejadian = 'VAR' | 'VEN' | 'VONA' | 'STATUS'

export interface Kejadian {
  id: string
  jenis: JenisKejadian
  kode_gunung: string
  waktu_terbit: string
  nomor: string
  level_teks: string | null
  teks_rekomendasi: string | null
  teks_ringkas: string | null
  url_resmi: string | null
  diambil_pada: string
}

export interface RespKejadian {
  gunung: Gunung
  zona_aktif_id: string | null
  data: Kejadian[]
  atribusi: Atribusi
}

export interface Sektor {
  arah: string
  km: number
}

export interface PropertiZona {
  label: string
  teks_asli: string
  kode_gunung: string
  kejadian_id: string
  radius_km: number | null
  sektor: Sektor | null
  perlu_cek: boolean
  /** Alasan perlu_cek dari parser/engine, dipisah "; ". */
  alasan_cek?: string
  disetujui_oleh: string | null
  dibuat_pada: string
  catatan: string
}

export interface FiturZona {
  type: 'Feature'
  id: string
  geometry: GeoJSON.Geometry
  properties: PropertiZona
  teks_asli: string
  atribusi: Atribusi
}

export type JenisLokasi =
  | 'desa'
  | 'sekolah'
  | 'faskes'
  | 'jalur'
  | 'pos'
  | 'pelabuhan'
  | 'tambang'
  | 'wisata'

export interface LokasiZona {
  id: string
  jenis: JenisLokasi
  nama: string
  sumber: string
  kode_desa: string | null
  penduduk: number | null
  cakupan: 'penuh' | 'sebagian'
  perlu_verifikasi: boolean
  jarak_km: number
  geom?: GeoJSON.Geometry | null
}

export interface RespLokasi {
  zona_id: string
  label: string
  teks_asli?: string
  perlu_cek?: boolean
  data_lokasi_tersedia?: boolean
  jumlah_per_jenis: Record<string, number>
  data: LokasiZona[]
  atribusi: Atribusi
}

export interface RespDiff {
  zona_id: string
  zona_sebelumnya: { id: string; label: string; teks_asli: string } | null
  baru: LokasiZona[]
  tetap: LokasiZona[]
  keluar: LokasiZona[]
  atribusi: Atribusi
}

export interface Kiriman {
  id: string
  dikirim_pada: string
  diterima_pada: string | null
  kedaluwarsa: string
  sudah_kedaluwarsa: boolean
}

export interface PaketBaris {
  id: string
  lokasi_id: string
  kejadian_id: string
  status: 'baru' | 'tetap' | 'keluar'
  jarak_km: number | null
  dibuat_pada: string
  lokasi: { nama: string; jenis: JenisLokasi } | null
  terkirim_pada: string | null
  diterima_pada: string | null
  kiriman: Kiriman[]
}

export interface RespPaket {
  zona_id: string
  label: string
  jumlah: {
    paket: number
    terkirim: number
    diterima: number
    belum: number
    belum_dikirim: number
  }
  data: PaketBaris[]
  atribusi: Atribusi
}

export interface HasilKirim {
  paket_id: string
  lokasi_id: string
  konfirmasi_id: string
  tautan: string
  kedaluwarsa: string
  /** Paket ini sudah pernah dikirim: kirim ulang lembar yang sama. */
  ulang?: boolean
}

/** VEN/VONA/STATUS sejak rekomendasi lembar terbit (VAR rutin tidak). Kejadian saat zona tetap masuk ke sini, bukan lembar baru. */
export interface LinimasaLembar {
  sejak: string | null
  /** Waktu rekomendasi pengganti; null = rekomendasi ini masih berlaku. */
  sampai: string | null
  jumlah: number
  per_jenis: Partial<Record<JenisKejadian, number>>
  /** Terbaru dulu, paling banyak 20. */
  data: {
    jenis: JenisKejadian
    nomor: string
    waktu_terbit: string
    level_teks: string | null
    teks_ringkas: string | null
    url_resmi: string | null
  }[]
}

export interface Health {
  ok: boolean
  mode?: 'live' | 'replay'
  umur_data?: Record<string, string | null>
}

export interface StatusReplay {
  skenario: string
  posisi: number
  total: number
  berikut: { id: string; jenis: string; waktu_terbit: string } | null
  skenario_tersedia: string[]
}

export interface HasilLangkahReplay {
  langkah: number
  baru: string[]
  galat: string[]
  replay: Omit<StatusReplay, 'skenario_tersedia'>
}

export interface RespLembar {
  lokasi: { id: string; jenis?: JenisLokasi; nama?: string; sumber?: string }
  gunung: Pick<
    Gunung,
    'kode' | 'nama' | 'level' | 'status_teks' | 'level_berlaku'
  > & { sumber_level?: 'magma_terkini' | 'replay' }
  kejadian: {
    jenis: JenisKejadian
    nomor: string
    waktu_terbit: string
    level_teks: string | null
    teks_ringkas: string | null
  } | null
  rekomendasi: { label: string; teks_asli: string }
  /** Opsional: salinan offline lama dari versi sebelum field ini ada. */
  linimasa?: LinimasaLembar
  kutipan_resmi: KutipanResmi[]
  status_paket: 'baru' | 'tetap' | 'keluar'
  jarak_km: number | null
  dalam_zona: boolean | null
  keterangan_zona: string | null
  zona_aktif: { id: string; label: string; teks_asli: string } | null
  sudah_diterima: boolean
  diterima_pada: string | null
  kedaluwarsa: string
  atribusi: Atribusi
  /** replay: level & umur data berasal dari skenario historis, bukan MAGMA hari ini. */
  mode?: ModeServer
}

export type ModeServer = 'live' | 'replay'

/** Kutipan resmi bertanggal (verbatim, diisi operator dari rilis resmi). */
export interface KutipanResmi {
  id: string
  kode_gunung: string
  teks: string
  sumber_nama: string
  sumber_url: string
  terbit_pada: string
  dicatat_pada: string
}

export interface RespKutipan {
  data: KutipanResmi[]
  atribusi: Atribusi
}

/** GET /api/info/{lokasi_id}: halaman info publik ber-QR. */
export interface RespInfo {
  lokasi: { id: string; jenis: JenisLokasi; nama: string; sumber: string }
  gunung: RespLembar['gunung']
  jarak_km: number | null
  dalam_zona: boolean | null
  keterangan_zona: string | null
  zona_aktif: { id: string; label: string; teks_asli: string } | null
  kutipan_resmi: KutipanResmi[]
  kejadian_terakhir: {
    jenis: JenisKejadian
    nomor: string
    waktu_terbit: string
    level_teks: string | null
    url_resmi: string | null
  }[]
  atribusi: Atribusi
  mode?: ModeServer
}

export interface RingkasNotifikasi {
  webpush: boolean
  perangkat_berlangganan: number
  ntfy: boolean
}

export interface KunciNotifikasi {
  webpush: boolean
  vapid_public_key: string | null
  ntfy: boolean
}
