# Dashboard BPBD (Jangkau)

Satu halaman untuk operator Pusdalops BPBD: linimasa VAR/VEN/VONA, peta zona dari teks rekomendasi resmi, lokasi di dalam zona, dan status lembar per lokasi (terkirim, diterima, belum).

Dashboard **hanya** memanggil backend Jangkau (`/api`). Tidak ada panggilan ke API MAGMA, tidak ada secret di klien.

## Menjalankan

```bash
# 1. backend, mode replay (jangan live di mesin pengembang)
cd backend
set JANGKAU_MODE=replay&& set JANGKAU_SCHEDULER=0&& python -m uvicorn app.main:app --port 8000

# 2. dashboard
cd web/dashboard
npm ci
npm run dev        # http://localhost:5173, /api diproksikan ke http://localhost:8000
```

Atau dari Claude Code: `.claude/launch.json` berisi konfigurasi `backend` dan `dashboard`.

Masuk operator memakai akun dari env `OPERATOR_AKUN` di server (buat hash dengan `python -m scripts.buat_operator`). Setelah masuk dan backend dalam mode replay, kontrol **Replay** muncul di kepala halaman: pilih skenario (`lewotobi_nov2024`, `krakatau_sep2026`, ...), lalu `Maju 1`, `Ke VEN`, atau `Ke VONA`. Dengan `JANGKAU_SCHEDULER=0` database kosong sampai replay dimajukan.

Perintah lain:

| Perintah | Isi |
|---|---|
| `npm run build` | `tsc --noEmit` lalu `vite build` ke `dist/` |
| `npm run typecheck` | hanya cek tipe |
| `npm audit --omit=dev` | audit dependensi runtime (dijalankan di CI) |

## Alur data

```
GET /api/health                      -> mode, umur data (penanda "mungkin sudah usang" > 15 menit)
GET /api/gunung                      -> pemilih gunung, status_teks verbatim
GET /api/gunung/{kode}/kejadian      -> linimasa + zona_aktif_id
GET /api/zona/{id}                   -> poligon zona + label + teks_asli + atribusi
GET /api/zona/{id}/lokasi            -> desa (penduduk + sumber) dan lokasi non-penduduk
GET /api/zona/{id}/diff              -> BARU MASUK / keluar zona
GET /api/zona/{id}/paket             -> status konfirmasi per lokasi (operator; tanpa token)
POST /api/zona/{id}/setujui          -> operator menyetujui zona perlu_cek
POST /api/paket/kirim                -> tautan /l/{token}, ditampilkan sekali
GET/POST /api/replay/status|langkah  -> kendali replay (operator, hanya JANGKAU_MODE=replay)
```

Halaman menyegarkan diri tiap 20 detik. Kejadian baru diumumkan lewat `aria-live`.

Penanda "Status tidak berubah · paket tetap dibuat" muncul pada VEN/VONA bila level pada laporan sama dengan laporan sebelumnya (kasus Anak Krakatau Sep 2026). Perbandingan dilakukan atas teks level verbatim, bukan tafsiran.

## Aturan tampilan

- Pita atribusi selalu tampil: data terakhir (WIB), sumber MAGMA Indonesia, PVMBG, "Bukan kanal peringatan resmi PVMBG".
- Teks rekomendasi dan VONA ditampilkan verbatim dan utuh. Jangkau tidak menggambar sebaran abu.
- Legenda zona memakai label dari backend ("Berdasarkan rekomendasi PVMBG no. X, tgl Y"). Zona tidak pernah disebut KRB.
- Tanpa data lokasi pra-hitung: "Data lokasi untuk gunung ini belum dimuat", tanpa baris contoh.
- Semua teks dari API masuk sebagai text node (`src/dom.ts`), tidak pernah `innerHTML`. Tautan keluar hanya https ke host MAGMA/ESDM.
- Token operator disimpan di `sessionStorage` dan dikirim sebagai `Authorization: Bearer`.

## Token desain

| Token | Nilai | Pakai |
|---|---|---|
| `--kertas` | `#F6F5F1` | latar |
| `--kertas-2` | `#EEECE5` | pita atribusi, subjudul tabel |
| `--tinta` / `--tinta-2` | `#1B1F24` / `#4B5159` | teks utama / sekunder |
| `--garis` | `#D9D6CE` | garis rambut |
| `--aksen` | `#1F3A5F` | tombol, tautan, lencana BARU MASUK |
| `--belum` | `#8F2A1F` | "belum" diterima |
| `--lv-1..4` | `#3B7A47` `#E5C450` `#DC7F33` `#A8261E` | hanya lencana level dan garis zona (kontras teks >= 4,5:1) |

Huruf: IBM Plex Sans (UI) dan IBM Plex Mono (jam, kode, angka; angka tabular), dipasang lokal lewat `@fontsource` (OFL). Radius 3 px, tanpa bayangan, tanpa gradien.

Garis zona memakai warna level pada laporan sumber zona, bukan level hari ini.

## Dependensi

| Paket | Versi | Lisensi |
|---|---|---|
| maplibre-gl | 6.22.0 | BSD-3-Clause |
| @fontsource/ibm-plex-sans | 5.3.1 | OFL-1.1 |
| @fontsource/ibm-plex-mono | 5.3.2 | OFL-1.1 |
| vite (dev) | 8.4.2 | MIT |
| typescript (dev) | 6.0.3 | Apache-2.0 |
| @types/geojson (dev) | lihat package-lock | MIT |

Basemap: OpenFreeMap style `positron` (tanpa kunci; data OpenStreetMap, ODbL; atribusi tampil di peta).
