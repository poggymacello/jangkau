# PRD — Jangkau (MAGMA API HACK 2026)
Versi 1 · 8 Des 2026 · dasar keputusan: `../02_RISET_DAN_IDE.md` (ronde 3, konsensus 3 juri) · aturan lomba: `../00_INFO.md` §1–3

> **Satu kalimat:** setiap kali PVMBG menerbitkan rekomendasi, laporan erupsi, atau VONA, Jangkau memastikan informasi resmi itu sampai ke orang yang harus bertindak di lapangan, dan mencatat siapa saja yang sudah menerimanya.

---
## 1. Masalah (berbukti)
| # | Masalah | Bukti |
|---|---|---|
| P1 | Rekomendasi MAGMA hanya teks jarak/sektor ("radius 4 kilometer dari kawah puncak G. Awu"); peta MAGMA tidak menggambar lingkaran/poligon; lokasi hanya per kabupaten | `riset/T1` celah 1, 6 (dicek di DOM 8 Des 2026) |
| P2 | Penerjemahan radius → daftar desa dikerjakan manual lewat rapat | ESDM, Agung 2017: "daftar sepuluh desa dalam radius 6 km" (`riset/JURI_2`) |
| P3 | Radius berubah di dalam level yang sama; desa yang baru masuk zona tidak disorot | Lewotobi 7→9→7 km (Nov 2024), Ruang 6→7 km (Apr 2024) (`riset/T2`) |
| P4 | Korban 2023–2026 banyak **bukan penduduk**: pendaki, jurnalis, penambang | Marapi 2023 (24), Dukono Mei 2026 (3, jalur sudah ditutup sejak 17 Apr, radius 4 km), Merapi Des 2025, speedboat jurnalis Anak Krakatau Sep 2026 (`riset/KARTU_IDE_RONDE2`) |
| P5 | Dampak terbesar bisa terjadi **tanpa perubahan status** | Anak Krakatau 6 Sep 2026: tetap Level III/3 km, Soekarno-Hatta & Halim tutup, 68.919 ISPA kumulatif, hoaks tsunami |
| P6 | Tidak ada bukti siapa yang sudah menerima peringatan | Semeru 2021: Bupati mengaku menerima surat, warga mengaku tidak (`riset/T3` ⚠7) |
| P7 | Data basi tampil tanpa penanda | Detail G. Ibu menampilkan laporan Juli saat ada erupsi 8 Des (`riset/T1` celah 5) |

## 2. Pengguna
| Persona | Konteks | Yang dibutuhkan |
|---|---|---|
| **Operator Pusdalops BPBD kab/kota** (utama) | Menerima VAR pukul 06.00 / VEN / VONA; harus menyampaikan ke camat, kades, pengelola lokasi | Dalam 5 menit: zona, siapa di dalamnya, apa yang berubah, siapa yang belum menerima |
| **Penanggung jawab lokasi** | Kepala desa, petugas pos pendakian, pengelola pelabuhan/dermaga, tambang, objek wisata | Lembar satu halaman tentang lokasinya, tetap terbuka saat sinyal hilang, satu tombol "Diterima" |
| **Warga / pengunjung** (sekunder) | Memindai QR di balai desa/pos/dermaga | Halaman info resmi bertanggal untuk melawan hoaks |
| **PVMBG** (pemilik akhir karya) | Hak ekonomi pindah ke PVMBG | Kode bersih, mudah dirawat, usulan rekomendasi terstruktur |

## 3. Batasan (non-goals) — **wajib dipatuhi semua agen**
- **Tidak** memprakirakan / menafsir ulang status, tingkat aktivitas, atau sebaran abu. Tidak menggambar wilayah "terdampak abu".
- **Tidak** membuat atau mendigitasi KRB. Zona = "berdasarkan rekomendasi PVMBG no. X, tgl Y", **tidak pernah disebut KRB**.
- **Tidak** menulis kata "aman" untuk lokasi mana pun. Di luar zona = "tidak termasuk radius rekomendasi saat ini".
- **Tidak** mengeluarkan perintah evakuasi/penutupan (kewenangan Bupati, BPBD, BKSDA/Balai).
- **Tidak** ada aplikasi native, manifest/check-in pendaki, SMS gateway, CAP feed, bahasa daerah, sempadan sungai, BMKG (semua → "pengembangan berikutnya").
- **Tidak** memakai logo PVMBG/Badan Geologi/ESDM.
- **Tidak** memanggil endpoint MAGMA di luar dokumentasi resmi; tidak scanning/fuzzing.

## 4. Fitur
### P0 — harus jalan di demo
| ID | Fitur | Kriteria terima |
|---|---|---|
| F1 | **Gerbang MAGMA (backend)**: login maks 1×/jam, token disimpan di server, cache, polling ≥ interval aman (default 60 s, tidak pernah <3 s), normalisasi status/VAR/VEN/VONA | Tidak ada secret di repo/riwayat git/klien; log jumlah login per jam ≤1; klien hanya memanggil backend Jangkau |
| F2 | **Parser rekomendasi** teks → `{radius_km, sektor, pusat, kepercayaan}` | Teks asli selalu disimpan & ditampilkan; pola radius sederhana terurai; sektor/ambigu → `perlu_cek=true`; tes regresi ≥30 teks nyata, tingkat keberhasilan dilaporkan jujur |
| F3 | **Zona & irisan**: buffer radius dari titik puncak → desa (COD-AB) + perkiraan penduduk (WorldPop, pra-hitung) + sekolah, faskes, jalur & pos pendakian, pelabuhan/dermaga, tambang, objek wisata (OSM) | Desa yang hanya sebagian masuk diberi tanda "sebagian, verifikasi"; setiap angka punya sumber + lisensi |
| F4 | **Diff rekomendasi**: bandingkan dengan rekomendasi sebelumnya untuk gunung yang sama | Daftar "baru masuk zona" / "keluar zona"; replay Lewotobi 7→9 km benar |
| F5 | **Linimasa kejadian**: setiap VAR, VEN, VONA (termasuk yang tidak mengubah status) | Replay Anak Krakatau 6 Sep 2026: status tetap Level III, VEN/VONA tetap diproses dan tampil di linimasa lembar yang sudah ada (satu lembar per lokasi per zona, tanpa paket baru) |
| F6 | **Dashboard BPBD** (web): peta zona + teks rekomendasi asli, panel tiga kelompok (desa & penduduk · lokasi non-penduduk · baru masuk), linimasa, status konfirmasi per lokasi | Atribusi 3 baris di setiap layar; penanda data basi |
| F7 | **Lembar lokasi + tombol "Diterima"** (PWA): tautan bertoken acak, sekali pakai, kedaluwarsa, tanpa login | Terbuka offline setelah sekali dimuat (cap waktu + label "mungkin sudah usang" bila lewat batas); klik tercatat di dashboard |
| F8 | **Abu dari VONA**: panah arah + teks VONA/VEN apa adanya (tinggi, warna kode, arah) + tautan VAAC | Tanpa jarak, tanpa wilayah, tanpa daftar kab/kota |
| F9 | **Kepatuhan tampilan**: "Sumber: MAGMA Indonesia, PVMBG" · waktu terbit/pembaruan · "Aplikasi ini bukan kanal peringatan resmi PVMBG" | Ada di dashboard, lembar, halaman QR, cetakan |

### P1 — jika P0 selesai Sabtu siang
| ID | Fitur | Catatan |
|---|---|---|
| F10 | **Halaman info resmi ber-QR** per lokasi + kartu kutipan resmi bertanggal (mis. "Badan Geologi: tidak berpotensi tsunami") | Kutipan verbatim dengan sumber; dibuat operator dari rilis/laporan, tidak ditulis ulang |
| F11 | Tanda "belum merespons" setelah N menit + tombol kirim ulang manual | Bukan eskalasi otomatis ke pihak lain |
| F12 | Notifikasi Web Push (VAPID) + kanal ntfy (open source) untuk penanggung jawab | FCM tidak dipakai sebagai satu-satunya jalur |
| F13 | Cetak / unduh lembar (PDF/PNG) untuk diteruskan ke WA | |

### P2 — hanya bila ada waktu sisa (urutan potong pertama)
| F14 | Naskah pengumuman pengeras suara (teks kutipan) · F15 audio TTS open source (Piper/eSpeak) — **dipotong pertama** · F16 usulan skema rekomendasi terstruktur untuk PVMBG (dokumen, bukan kode) |

## 5. Alur utama
1. **Pemicu**: poller backend mendeteksi VAR/VEN/VONA/perubahan status baru → simpan kejadian.
2. **Proses**: parser → zona → irisan → diff → buat "paket" per lokasi terdampak (desa, pos, dermaga, ...).
3. **Operator** membuka dashboard → memeriksa zona & teks asli → bila `perlu_cek`, mengoreksi/menyetujui → menekan "Kirim ke lokasi".
4. **Penanggung jawab** menerima tautan (Web Push/ntfy/salin ke WA) → membuka lembar (PWA) → menekan "Diterima".
5. **Dashboard** memperbarui status konfirmasi; lokasi yang belum merespons ditandai merah.
6. **Warga** memindai QR di lokasi → halaman info resmi bertanggal.

## 6. Arsitektur
```
[MAGMA API] ⇄ (HTTPS, bearer, login ≤1/jam) ⇄ [Gerbang MAGMA: FastAPI + scheduler + cache]
                                                     │
                     [Parser] → [Mesin zona/irisan/diff] ← [Data geo pra-hitung (GeoJSON/SQLite)]
                                                     │
                                  [SQLite/PostGIS: kejadian, zona, paket, konfirmasi]
                                                     │ REST (OpenAPI)
                    ┌────────────────────────────────┼────────────────────────────┐
             [Dashboard BPBD]               [Lembar lokasi PWA]           [Halaman QR publik]
             Vite+TS+MapLibre               Workbox offline               statis/SSR ringan
```
- **Backend**: Python 3.12, FastAPI (MIT), httpx, APScheduler, Shapely/GeoPandas/pyproj (BSD), SQLite (+SpatiaLite opsional). Mode `REPLAY` membaca fixture alih-alih API (untuk demo & tes).
- **Frontend**: Vite + TypeScript, MapLibre GL JS (BSD-3) + OpenFreeMap (tanpa kunci), Workbox (MIT). **Bukan Mapbox GL v2+.**
- **Notifikasi**: Web Push VAPID (`pywebpush`), ntfy self-host/opsional.
- **Hosting**: frontend GitHub Pages/Cloudflare Pages; backend VPS gratis + Caddy (HTTPS otomatis). Secret di env var.
- **CI**: GitHub Actions: lint, tes, `pip-audit`, `npm audit`, `osv-scanner`, `gitleaks`.

## 7. Data
| Data | Sumber | Lisensi | Catatan |
|---|---|---|---|
| Status, VAR, VEN, VONA, (gempa, gerakan tanah bila perlu) | API MAGMA (dok. 10 Des) | milik PVMBG | Tidak disalin ke repo publik selain fixture kecil berlabel |
| Batas desa | HDX COD-AB IDN | CC BY-IGO | 81.912 desa |
| Penduduk per desa | WorldPop 100 m / GHSL | CC BY 4.0 | Pra-hitung zonal sum per desa **hanya untuk gunung demo** |
| Sekolah, faskes, jalur, pos, pelabuhan, tambang, wisata | OSM (Geofabrik/Overpass) | ODbL | Tag di `jangkau/data/SUMBER.md` |
| Fixture replay | Riwayat VAR/VEN/VONA resmi (Lewotobi Nov 2024, Anak Krakatau 6 Sep 2026, Dukono Mei 2026) | rujukan berita/rilis | Setiap fixture menyimpan URL sumber; **tidak mengarang teks** |

Gunung demo (pra-hitung data geo): **Awu** (live, Level III), **Lewotobi Laki-laki**, **Anak Krakatau**, **Dukono**, **Semeru**.

### Model data inti
`Kejadian(id, jenis[VAR|VEN|VONA|STATUS], kode_gunung, waktu_terbit, nomor, teks_rekomendasi, mentah_json, diambil_pada)`
`Zona(id, kejadian_id, geom, radius_km, sektor, perlu_cek, disetujui_oleh, label)`
`Lokasi(id, jenis[desa|sekolah|faskes|jalur|pos|pelabuhan|tambang|wisata], nama, geom, sumber, kode_desa)`
`Paket(id, zona_id, lokasi_id, status[baru|tetap|keluar], dibuat_pada)`
`Konfirmasi(id, paket_id, token_hash, dikirim_pada, diterima_pada, kedaluwarsa)`

## 8. Keamanan & kepatuhan (dinilai 7 dari 20 poin teknis; finalis diaudit)
- Secret hanya env var; `.env.example`; `gitleaks` di CI dan pre-commit.
- Token konfirmasi: 128-bit acak, disimpan sebagai hash, sekali pakai, kedaluwarsa 72 jam, rate limit per IP.
- Dashboard operator: login (akun demo diisi dari seed), tanpa fitur unggah berkas.
- Validasi semua input (pydantic), CORS terbatas, header keamanan, HTTPS.
- Lampirkan hasil `pip-audit`, `npm audit`, SBOM (`pip-licenses`, `license-checker`) di dokumentasi.
- Daftar AI yang dipakai + kegunaannya (wajib).

## 9. Skenario demo (60 detik, lihat `../02_RISET_DAN_IDE.md`)
1. Dukono Mei 2026: "radius 4 km", jumlah orang 17/18/19/20 simpang siur.
2. **Awu live** dari API: teks rekomendasi → zona berlabel → panel desa/penduduk + lokasi non-penduduk.
3. **Replay Lewotobi 7→9 km**: lokasi yang baru masuk berkedip.
4. Lembar terkirim, 3 HP menekan "Diterima", 2 merah.
5. **Replay Anak Krakatau 6 Sep 2026**: status tetap Level III, VONA tetap memicu; kartu resmi "tidak berpotensi tsunami".
6. "Bukan prakiraan. Rekomendasi PVMBG, dengan bukti sudah sampai."

## 10. Metrik keberhasilan (untuk pitch, diukur jujur)
- Waktu dari kejadian terbit → paket siap: target < 60 detik (ukur di replay).
- Tingkat keberhasilan parser pada korpus nyata (laporkan angka apa adanya).
- Jumlah lokasi non-penduduk yang muncul per zona (vs 0 di MAGMA saat ini).
- 100% layar memuat atribusi 3 baris (cek otomatis).

## 11. Jadwal
| Hari | Target |
|---|---|
| **Rab 9 Des** (sebelum API) | Daftar form. Repo + CI + skeleton backend/frontend. Data geo 5 gunung dipra-hitung. Korpus 30–50 teks rekomendasi dari halaman publik MAGMA (diambil manual/ringan, bukan crawler). Fixture replay disusun dari sumber resmi |
| Kam 10 Des | Klinik API. Sambungkan Gerbang MAGMA ke API nyata. Parser v1 + tes |
| Jum 11 Des | Mesin zona/irisan/diff. Dashboard P0. Lembar PWA + konfirmasi |
| Sab 12 Des | P0 lengkap pagi; P1 siang; **bekukan fitur 21.00** |
| Min 13 Des | Keamanan, audit, SBOM, dokumentasi, daftar AI, video demo. **Kumpul sore** |
| Sen 14 Des | Perbaiki temuan panitia bila finalis; latihan pitch |
| Sel 15 Des | Final, Holiday Inn Bandung |

## 12. Risiko
| Risiko | Mitigasi |
|---|---|
| Format API 10 Des berbeda dari dugaan | Gerbang MAGMA punya lapisan adaptor; semua modul lain membaca model internal |
| Parser gagal saat demo | Teks asli selalu tampil; `perlu_cek`; demo memakai fixture teruji + satu live |
| Rate limit / API down saat demo | Cache + mode REPLAY + label "data per pukul X" |
| Juri membaca zona sebagai KRB | Label wajib, legenda, kalimat di pitch |
| Scope membengkak | Urutan potong: F15 → F14 → F11 → F12 → offline PWA |
| Hak ekonomi pindah ke PVMBG | Jangan masukkan kode dari proyek lain yang ingin dipertahankan |
