# 37 · MEGA PROMPT: membangun Jangkau (MAGMA API HACK 2026)
Dipakai oleh semua agen pembangun Jangkau. Bagian 0–3 dibaca setiap agen; bagian 4 berisi tugas per agen. Sesi utama (orkestrator) yang membagi tugas, menggabungkan, dan men-deploy.

## 0. Bahan wajib
1. `TIM/MAGMA-API-HACK-2026/jangkau/PRD.md`: masalah, pengguna, batasan, fitur P0/P1/P2, arsitektur, model data, jadwal. **Sumber kebenaran.**
2. `TIM/MAGMA-API-HACK-2026/00_INFO.md` §1–3: rubrik dan ranjau diskualifikasi.
3. `TIM/MAGMA-API-HACK-2026/02_RISET_DAN_IDE.md` (bagian RONDE 3): alasan fitur, yang dipotong, skenario demo.
4. `TIM/MAGMA-API-HACK-2026/riset/T4_data_dan_teknis.md`: dugaan skema MAGMA, dataset, stack patuh lisensi.
5. **Dokumentasi API MAGMA resmi** (dibagikan 10 Des) → simpan di `jangkau/docs/api-magma/` (repo privat saja). Bila berbeda dengan dugaan T4, **dokumentasi resmi menang**.

## 1. Aturan keras (melanggar = tim bisa gugur)
- **Hanya endpoint yang ada di dokumentasi resmi.** Tidak scanning, fuzzing, brute force, atau mencoba rute dari repo GitHub lama.
- **Login MAGMA maks 1×/jam.** Token disimpan di server dan dipakai ulang. Polling tidak pernah <3 detik (default 60 s). Wajib cache.
- **Secret tidak pernah** di kode, riwayat git, log, atau klien. Pakai env var + `.env.example`. Jalankan `gitleaks` sebelum setiap commit.
- **Klien (dashboard/PWA) tidak pernah memanggil MAGMA langsung**, hanya backend Jangkau.
- **Status & rekomendasi tampil persis seperti sumber.** Dilarang memprakirakan/menafsir status, menggambar sebaran abu, membuat KRB, atau menulis "aman".
- Setiap tampilan info bencana memuat tiga baris: **"Sumber: MAGMA Indonesia, PVMBG"**, **waktu terbit/pembaruan**, **"Aplikasi ini bukan kanal peringatan resmi PVMBG"**. Data cache lewat batas umur → label "mungkin sudah usang".
- **Tanpa logo** PVMBG/Badan Geologi/ESDM.
- **Semua komponen open source berlisensi jelas.** Dilarang: Mapbox GL JS v2+, Google Maps, FCM sebagai satu-satunya jalur, layanan TTS proprietary. Catat setiap dependensi (nama, versi, sumber, lisensi).
- **Tidak ada angka karangan.** Angka penduduk/lokasi dari data pra-hitung bersumber; fixture replay hanya memuat teks resmi dengan URL sumber.
- Teks antarmuka bahasa Indonesia, tenang, tanpa em dash, tanpa kata hype, tanpa emoji sebagai ikon (ikuti `/avoid-ai-writing`). Warna status mengikuti konvensi Level I–IV; tanpa gradien/glassmorphism ala template AI.
- Agen tidak melakukan git push, membuat akun, atau deploy. Itu tugas sesi utama.
- Tidak menyalin kode dari repo `magma-indonesia` (license = null) atau proyek tim lain.

## 2. Struktur repo
```
jangkau/
  backend/            FastAPI
    app/gateway/      Agen 1: klien MAGMA, token, cache, poller, adaptor
    app/parser/       Agen 2: parser rekomendasi + korpus tes
    app/engine/       Agen 4: zona, irisan, diff, paket
    app/api/          Agen 4/5: REST untuk dashboard & PWA (OpenAPI)
    app/notify/       Agen 6: token konfirmasi, Web Push, ntfy
    tests/
  data/               Agen 3: skrip pra-hitung + hasil GeoJSON/SQLite per gunung + SUMBER.md
  fixtures/           Agen 3: replay Lewotobi, Anak Krakatau, Dukono (+URL sumber)
  web/dashboard/      Agen 5: Vite+TS+MapLibre
  web/lembar/         Agen 6: PWA lembar lokasi + halaman QR
  docs/               Agen 8: dokumentasi wajib lomba
  .github/workflows/  Agen 7: CI keamanan
```

## 3. Kontrak antar-agen (ditetapkan sesi utama Rabu 9 Des, sebelum agen jalan)
- `backend/app/models.py`: `Kejadian`, `Zona`, `Lokasi`, `Paket`, `Konfirmasi` (lihat PRD §7).
- `backend/openapi.yaml`: `GET /gunung`, `GET /gunung/{kode}/kejadian`, `GET /zona/{id}` (GeoJSON + teks asli + atribusi), `GET /zona/{id}/lokasi`, `GET /zona/{id}/diff`, `POST /zona/{id}/setujui`, `POST /paket/kirim`, `GET /lembar/{token}`, `POST /lembar/{token}/diterima`, `GET /info/{lokasi_id}` (QR publik).
- Format parser: `{"radius_km": float|null, "sektor": {"arah": str, "km": float}|null, "pusat": "kawah"|..., "kepercayaan": 0–1, "perlu_cek": bool, "alasan": str, "teks_asli": str}`.
- Mode: `JANGKAU_MODE=live|replay`.

---
## 4. Agen dan tugasnya

### Agen 0 · Orkestrator (sesi utama, mis. Poggy + Claude Code)
- Rabu: buat repo privat, skeleton, `models.py`, `openapi.yaml`, CI dasar, `.env.example`. Bagikan kontrak.
- Kamis: setelah klinik, tulis ringkasan dokumentasi API ke `docs/api-magma/RINGKASAN.md` dan sesuaikan adaptor.
- Setiap malam: gabungkan cabang, jalankan semua tes, demo internal 5 menit, perbarui daftar potong.
- Sabtu 21.00: **bekukan fitur**. Minggu: deploy HTTPS, kumpulkan.

### Agen 1 · Gerbang MAGMA (backend)
**Bangun:** klien httpx dengan login App ID + Secret Key → bearer; penyimpanan token di server (file/DB terenkripsi sederhana atau memori + env); penjaga login ≤1×/jam (tolak & log bila dilanggar); cache per endpoint dengan TTL; poller APScheduler (status, VAR, VEN, VONA) yang menyimpan `Kejadian` baru (deteksi berdasarkan nomor/waktu); adaptor yang memetakan JSON MAGMA → model internal; mode replay yang membaca `fixtures/`; endpoint kesehatan berisi umur data per jenis.
**Selesai bila:** tes unit dengan respons tiruan lulus; log membuktikan ≤1 login/jam; mematikan internet → backend tetap melayani data cache berlabel umur.
**Jangan:** memanggil endpoint di luar dokumentasi; menyimpan secret di log.

### Agen 2 · Parser rekomendasi
**Bangun:** korpus `parser/korpus/*.json` berisi 30–50 teks rekomendasi nyata (dari halaman publik MAGMA, disalin manual/ringan + URL + tanggal; Rabu) dan nanti dari API; parser berbasis aturan/regex untuk pola: "radius X km dari kawah/puncak", "perluasan sektoral ... arah Y sejauh Z km", angka desimal koma, kata bilangan; semua yang lain → `perlu_cek=true` dengan alasan; laporan `parser/LAPORAN.md`: berapa persen terurai benar, contoh gagal.
**Selesai bila:** `pytest` lulus; tingkat keberhasilan dilaporkan jujur; tidak ada teks yang dibuang.
**Jangan:** memakai LLM untuk menebak radius saat runtime (tidak bisa diaudit, berisiko dianggap tafsir). LLM boleh membantu menulis regex/tes saat pengembangan (catat di daftar AI).

### Agen 3 · Data geospasial & fixture
**Bangun:** skrip reproducible `data/build.py` untuk 5 gunung demo (Awu, Lewotobi Laki-laki, Anak Krakatau, Dukono, Semeru): potong COD-AB desa dalam radius 25 km; zonal sum WorldPop per desa; ekstrak OSM (`amenity=school|hospital|clinic`, `highway=path`+`sac_scale`/`route=hiking`, pos pendakian, `harbour`/`ferry_terminal`/`amenity=ferry_terminal`, `landuse=quarry`, `tourism=*`); simpan sebagai GeoJSON/SQLite; `data/SUMBER.md` (URL, tanggal unduh, lisensi, atribusi). Fixture replay: Lewotobi Nov 2024 (7 km → 9 km), Anak Krakatau 6 Sep 2026 (Level III tetap + VONA RED), Dukono Mei 2026 (Level II, radius 4 km), masing-masing dengan teks resmi verbatim + URL sumber.
**Selesai bila:** skrip berjalan ulang dari nol; ukuran data ringan (<20 MB total); tidak ada fixture tanpa sumber.
**Jangan:** mendigitasi KRB; mengarang teks rekomendasi.

### Agen 4 · Mesin zona, irisan, diff, paket + API
**Bangun:** dari keluaran parser → geometri (buffer geodesik dari koordinat puncak; sektor = wedge bila arah jelas, kalau tidak hanya radius + `perlu_cek`); irisan dengan data Agen 3 → daftar lokasi (desa: penuh/sebagian); diff terhadap zona sebelumnya untuk gunung yang sama; pembentukan `Paket` per lokasi; pemicu untuk **setiap** VAR/VEN/VONA baru, termasuk yang tidak mengubah status (VEN/VONA memakai zona yang berlaku); endpoint REST sesuai `openapi.yaml` yang selalu menyertakan objek `atribusi` (sumber, waktu_terbit, diambil_pada, disclaimer).
**Selesai bila:** replay Lewotobi menghasilkan daftar "baru masuk" yang benar; replay Krakatau menghasilkan paket walau status tetap; waktu kejadian → paket <60 detik.
**Jangan:** menulis label "aman"; menyebut zona "KRB".

### Agen 5 · Dashboard BPBD (web)
**Bangun:** Vite+TS+MapLibre+OpenFreeMap; pilih gunung → peta zona (legenda "berdasarkan rekomendasi PVMBG no. X"), **teks rekomendasi asli selalu terlihat**, tombol setujui/koreksi bila `perlu_cek`; panel tiga kelompok (desa & perkiraan penduduk · lokasi non-penduduk · baru masuk/keluar zona); linimasa VAR/VEN/VONA dengan penanda "status tidak berubah"; panah arah abu + teks VONA verbatim + tautan VAAC; tabel konfirmasi (terkirim/diterima/belum, waktu) + kirim ulang manual; banner umur data; login operator sederhana.
**Selesai bila:** berjalan di 1440 px dan 1024 px; konsol bersih; atribusi 3 baris di setiap layar; kontras ≥4,5:1; skenario demo §9 PRD bisa dimainkan dari UI.
**Jangan:** memanggil MAGMA langsung; animasi berlebihan; warna status di luar konvensi.

### Agen 6 · Lembar lokasi (PWA), konfirmasi, QR, notifikasi
**Bangun:** halaman `/l/{token}`: nama lokasi, status resmi + waktu, kutipan rekomendasi verbatim, jarak lokasi ke kawah, apakah lokasi termasuk radius rekomendasi saat ini, kontak BPBD (dari seed), tombol "Diterima"; Workbox: cache lembar terakhir + cap waktu, label usang; token 128-bit, hash di DB, sekali pakai, kedaluwarsa 72 jam, rate limit; halaman publik `/info/{lokasi}` + generator QR (lib open source) + kartu kutipan resmi bertanggal (diisi operator, verbatim + sumber); Web Push VAPID + opsi ntfy; P1: unduh PNG/PDF lembar.
**Selesai bila:** lembar terbuka dalam mode pesawat setelah sekali dimuat; klik "Diterima" tercermin di dashboard ≤5 detik; token bekas ditolak.
**Jangan:** meminta login warga; mengumpulkan data pribadi selain yang perlu (nama jabatan + kontak di seed).

### Agen 7 · Keamanan & kepatuhan (QA)
**Bangun:** CI (`ruff`, `pytest`, `pip-audit`, `npm audit --omit=dev`, `osv-scanner`, `gitleaks` termasuk riwayat); header keamanan & CORS; cek otomatis "setiap respons API info bencana punya objek atribusi"; cek bahwa tidak ada string "aman"/"KRB" di UI; SBOM (`pip-licenses`, `license-checker`) → `docs/KOMPONEN.md`; uji token konfirmasi (reuse, kedaluwarsa, rate limit); uji akurasi: status/level di Jangkau = status di MAGMA untuk semua gunung pada satu waktu.
**Selesai bila:** CI hijau; `docs/KEAMANAN.md` berisi hasil audit + temuan + perbaikan.

### Agen 8 · Dokumentasi, demo, pitch
**Bangun (sesuai §6 peraturan):** `README.md` (nama, deskripsi, masalah, fitur, cara kerja, **pemanfaatan API MAGMA** per endpoint, teknologi, instalasi, tautan repo); `docs/KOMPONEN.md` (dari Agen 7); `docs/AI.md` (asisten AI yang dipakai + kegunaannya, wajib); `docs/KEAMANAN.md`; `docs/USULAN_PVMBG.md` (skema rekomendasi terstruktur, argumen keberlanjutan); naskah video demo ≤3 menit mengikuti skenario PRD §9; deck 5–7 menit (pakai skill `hackathon-pitch-deck`, font Aptos, warna non-AI); daftar 10 pertanyaan juri + jawaban (termasuk "ini KRB?", "siapa yang menekan tombol?", "kalau parser salah?").
**Selesai bila:** semua dokumen ada; setiap klaim angka di deck punya sumber di `riset/`.

---
## 5. Pembagian ke manusia (usulan, 4 orang)
| Orang | Agen yang dipegang | Alasan |
|---|---|---|
| A · Backend lead | 0 (bersama), 1, 4 | Paling kritis: token, cache, mesin |
| B · Data & parser | 2, 3 | Geospasial + korpus; bisa mulai Rabu tanpa API |
| C · Frontend | 5, 6 | Dashboard + PWA |
| D · QA, dokumen, pitch | 7, 8 | Kepatuhan = 7 poin + syarat gugur; juga penyaji |
Setiap orang wajib bisa menjelaskan kode bagian lain (aturan finalis).

## 6. Laporan balik setiap agen
≤200 kata: apa yang jadi, hasil tes, apa yang dilewati, risiko yang tersisa, file yang diubah.
