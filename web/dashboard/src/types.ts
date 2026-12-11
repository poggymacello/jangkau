// Bentuk respons backend Jangkau (lihat backend/openapi.yaml). Hanya field yang dipakai dashboard.

export interface Atribusi {
  sumber: string;
  waktu_terbit: string | null;
  diambil_pada: string | null;
  url_resmi: string | null;
  disclaimer: string;
}

export interface Gunung {
  kode: string;
  nama: string;
  lat: number;
  lon: number;
  elevasi: number | null;
  level: number | null;
  status_teks: string | null;
  level_berlaku: string | null;
}

export type JenisKejadian = 'VAR' | 'VEN' | 'VONA' | 'STATUS';

export interface Kejadian {
  id: string;
  jenis: JenisKejadian;
  kode_gunung: string;
  waktu_terbit: string;
  nomor: string;
  level_teks: string | null;
  teks_rekomendasi: string | null;
  teks_ringkas: string | null;
  url_resmi: string | null;
  diambil_pada: string;
}

export interface RespKejadian {
  gunung: Gunung;
  zona_aktif_id: string | null;
  data: Kejadian[];
  atribusi: Atribusi;
}

export interface Sektor {
  arah: string;
  km: number;
}

export interface PropertiZona {
  label: string;
  teks_asli: string;
  kode_gunung: string;
  kejadian_id: string;
  radius_km: number | null;
  sektor: Sektor | null;
  perlu_cek: boolean;
  disetujui_oleh: string | null;
  dibuat_pada: string;
  catatan: string;
}

export interface FiturZona {
  type: 'Feature';
  id: string;
  geometry: GeoJSON.Geometry;
  properties: PropertiZona;
  teks_asli: string;
  atribusi: Atribusi;
}

export type JenisLokasi = 'desa' | 'sekolah' | 'faskes' | 'jalur' | 'pos' | 'pelabuhan' | 'tambang' | 'wisata';

export interface LokasiZona {
  id: string;
  jenis: JenisLokasi;
  nama: string;
  sumber: string;
  kode_desa: string | null;
  penduduk: number | null;
  cakupan: 'penuh' | 'sebagian';
  perlu_verifikasi: boolean;
  jarak_km: number;
}

export interface RespLokasi {
  zona_id: string;
  label: string;
  data_lokasi_tersedia?: boolean;
  jumlah_per_jenis: Record<string, number>;
  data: LokasiZona[];
  atribusi: Atribusi;
}

export interface RespDiff {
  zona_id: string;
  zona_sebelumnya: { id: string; label: string; teks_asli: string } | null;
  baru: LokasiZona[];
  tetap: LokasiZona[];
  keluar: LokasiZona[];
  atribusi: Atribusi;
}

export interface Kiriman {
  id: string;
  dikirim_pada: string;
  diterima_pada: string | null;
  kedaluwarsa: string;
  sudah_kedaluwarsa: boolean;
}

export interface PaketBaris {
  id: string;
  lokasi_id: string;
  kejadian_id: string;
  status: 'baru' | 'tetap' | 'keluar';
  jarak_km: number | null;
  dibuat_pada: string;
  lokasi: { nama: string; jenis: JenisLokasi } | null;
  terkirim_pada: string | null;
  diterima_pada: string | null;
  kiriman: Kiriman[];
}

export interface RespPaket {
  zona_id: string;
  label: string;
  jumlah: { paket: number; terkirim: number; diterima: number; belum: number; belum_dikirim: number };
  data: PaketBaris[];
  atribusi: Atribusi;
}

export interface HasilKirim {
  paket_id: string;
  lokasi_id: string;
  konfirmasi_id: string;
  tautan: string;
  kedaluwarsa: string;
}

export interface Health {
  ok: boolean;
  mode?: 'live' | 'replay';
  umur_data?: Record<string, string | null>;
}

export interface StatusReplay {
  skenario: string;
  posisi: number;
  total: number;
  berikut: { id: string; jenis: string; waktu_terbit: string } | null;
  skenario_tersedia: string[];
}
