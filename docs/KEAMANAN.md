# Keamanan dan kepatuhan Jangkau

Diperbarui 11 Des 2026. Dokumen ini memetakan setiap aturan keamanan lomba (Peraturan MAGMA API Hack 2026, ringkasan di `00_INFO.md` §2) ke kontrol di kode dan bukti yang bisa diperiksa ulang.

## 1. Hasil audit terakhir

| Pemeriksaan | Perintah | Hasil 11 Des 2026 |
|---|---|---|
| Lint Python | `ruff check backend` | Bersih |
| Tes backend | `cd backend && pytest -q` | 118 lulus |
| Kerentanan Python | `pip-audit -r backend/requirements.txt` | Tidak ada kerentanan diketahui |
| Kerentanan npm (produksi) | `pnpm audit --prod --audit-level high` | Tidak ada kerentanan diketahui |
| Kerentanan lintas ekosistem | `osv-scanner scan source --no-resolve --config osv-scanner.toml ...` (CI) | Python dipindai dari `pip freeze` instalasi produksi. Empat temuan npm khusus devDependency dikecualikan dengan alasan di `osv-scanner.toml` (lihat bagian 4) |
| Rahasia di seluruh riwayat git | `gitleaks` (CI, `fetch-depth: 0`) | Lulus |
| Build + lint dasbor | `pnpm build && pnpm lint` | Bersih |
| Lisensi | `python -m scripts.sbom` | 46 paket Python + 156 paket npm produksi, tidak ada copyleft kuat. Lihat `docs/KOMPONEN.md` |

Semua pemeriksaan di atas berjalan otomatis di `.github/workflows/ci.yml` pada setiap push dan pull request.

## 2. Aturan lomba dan kontrolnya

| Aturan (00_INFO §2) | Kontrol di Jangkau | Bukti |
|---|---|---|
| 1. Secret tidak di kode, repo, riwayat, atau klien | Secret hanya dari env (`backend/app/config.py`), `.env` di-ignore, `.env.example` kosong. Klien tidak pernah memegang kredensial MAGMA | `test_env_example_tanpa_rahasia`, `test_env_diabaikan_git`, job `gitleaks` |
| 1. Semua panggilan MAGMA lewat backend | Dasbor hanya memanggil `/api/*` Jangkau | `test_ui_tidak_memanggil_magma_langsung` (memindai seluruh `web/dashboard/src`) |
| 2. Login maks 1x/jam | Token disimpan di `.cache/token.json` dan dipakai ulang sampai kedaluwarsa. Jam login terakhir ikut disimpan, jadi login berikutnya paling cepat satu jam kemudian, juga bila kredensial ditolak atau server di-restart. 429 saat login menahan semua permintaan | `backend/app/gateway/client.py`, `test_scheduler.py`, `test_kuota.py` |
| 3. Wajib cache, polling tidak < 3 dtk | Cache per endpoint (VEN/VONA 170 dtk, VAR 1800 dtk, status 600 dtk), jeda minimal 3 dtk antarpanggilan, poller 180 dtk (minimal 60) | `MIN_GAP_SECONDS`, `POLL_INTERVAL_SECONDS`, `TTL_*` di `sumber.py` |
| 3b. Batas per menit dan per hari | Penghitung harian di `.cache/kuota.json`, batas lunak 3.500 dan keras 4.500, 429 ditahan sampai `Retry-After` lewat, `GET /api/kuota` | `client.py`, `test_kuota.py` (simulasi 24 jam) |
| 4. Hanya endpoint terdokumentasi | Daftar prefiks yang diizinkan; panggilan lain ditolak sebelum keluar | `ALLOWED_PREFIXES` di `client.py` |
| 5. Status tampil persis, tanpa prakiraan | Status dan teks rekomendasi disimpan dan ditampilkan verbatim. Tidak ada model abu, hitung mundur, atau label "aman" | `test_setiap_rute_info_bencana_berisi_atribusi`, `test_ui_tanpa_kata_aman_dan_krb`, `test_label_tanpa_krb_dan_tanpa_aman` |
| 6. Atribusi tiga baris + waktu + data usang ditandai | Setiap rute GET yang memuat info bencana mengembalikan objek `atribusi` (sumber, waktu terbit, waktu diambil, disclaimer). Rute GET baru yang belum dikelompokkan membuat tes gagal | `test_semua_rute_get_sudah_dikelompokkan`; komponen `Attribution` di setiap layar |
| 7. Tanpa logo PVMBG/Badan Geologi/ESDM | Tidak ada aset logo instansi di repo | Tinjauan manual `web/dashboard/public` |
| 8. Semua komponen open source | MapLibre + OpenFreeMap, citra Sentinel-2 cloudless 2016 (CC BY 4.0), font dibundel (OFL), Web Push standar + ntfy, tanpa SDK Google Maps/Mapbox v2+/FCM. Esri, Google Street View, dan Google Fonts dihapus 12 Des 2026 | `docs/KOMPONEN.md` |
| 9. HTTPS, validasi input, tanpa unggah/admin tanpa autentikasi | Pydantic dengan pola ketat untuk setiap parameter, tanpa fitur unggah berkas, aksi operator wajib login. HSTS dikirim saat diakses lewat HTTPS | `test_validasi_input`, `test_tanpa_login_ditolak`, `test_header_keamanan_api` |
| 10. Lampirkan hasil audit dependensi | Bagian 1 dokumen ini + log CI | `ci.yml` |
| 11. Daftar AI | `docs/AI.md` | |
| 12. SBOM | `backend/scripts/sbom.py` menulis `docs/KOMPONEN.md` | |

## 3. Kontrol per fitur

### Login operator (`backend/app/auth.py`)
- Sandi disimpan sebagai PBKDF2-HMAC-SHA256, 600.000 iterasi, salt acak. Sandi mentah tidak pernah disimpan atau dicatat.
- Sesi berupa token Bearer acak 256 bit, hanya hash-nya yang disimpan, berlaku 12 jam. Bearer, bukan cookie, sehingga tidak perlu proteksi CSRF.
- Gagal masuk dibatasi 5 kali per 15 menit per IP. Waktu proses untuk nama yang tidak ada disamakan agar nama akun tidak bisa ditebak.

### Tautan lembar `/l/{token}` (`backend/app/engine/paket.py`, `backend/app/api/lembar.py`)
- Token 128 bit acak, hanya hash SHA-256 yang disimpan. Token mentah keluar sekali di respons operator.
- Sekali pakai untuk tombol Diterima (409 bila dipakai ulang), kedaluwarsa 72 jam (410), rate limit 20 permintaan per menit per IP (429).
- `Referrer-Policy: no-referrer` dan `Cache-Control: no-store` agar token tidak bocor lewat header Referer atau cache.
- Di HP, salinan lembar untuk mode tanpa sinyal disimpan di IndexedDB dengan kunci hash token, dan dibuang setelah kedaluwarsa.

### Notifikasi (`backend/app/notify/`, `backend/app/api/notifikasi.py`)
- Pendaftaran perangkat hanya lewat tautan lembar yang masih berlaku. Tidak ada akun, nama, atau nomor telepon; yang disimpan hanya endpoint push dan kunci enkripsinya.
- **Pencegahan SSRF**: endpoint push hanya diterima bila https, port 443, tanpa kredensial di URL, dan host termasuk layanan push peramban yang dikenal (Google, Mozilla, Apple, Microsoft). Dicek saat simpan dan sekali lagi saat kirim.
- Isi Web Push dienkripsi ujung ke ujung (aes128gcm, RFC 8291), jadi tautan bertoken boleh ikut di dalamnya.
- **ntfy**: topik ntfy bisa dibaca siapa saja yang tahu namanya, jadi tautan bertoken hanya dikirim bila server ntfy memakai kontrol akses (`NTFY_TOKEN`). Tanpa itu pesan hanya berisi pemberitahuan dan tautan halaman info publik.
- Maksimal 50 perangkat per lokasi. Langganan yang dijawab 404/410 oleh layanan push dihapus otomatis.
- Klik notifikasi hanya membuka jalur `/l/{token}` di origin Jangkau sendiri (diperiksa dengan pola di service worker).

### Kutipan resmi (`backend/app/api/kutipan.py`)
- Hanya operator yang bisa menambah atau menarik. Tautan sumber wajib `https://` (menolak `javascript:` dan `http:`), waktu terbit tidak boleh di masa depan, panjang teks dibatasi.
- Kutipan yang keliru ditarik, tidak dihapus, sehingga jejaknya tetap ada.
- Di antarmuka, teks dirender sebagai teks biasa (React meng-escape isinya), tautan hanya dirender bila protokolnya https.

### Header HTTP (`backend/app/main.py`)
- Semua respons: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (kamera, mikrofon, lokasi, pembayaran dimatikan).
- `/api/*`: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` karena API hanya mengembalikan JSON.
- `Strict-Transport-Security` saat diakses lewat HTTPS (langsung atau di belakang Caddy dengan `X-Forwarded-Proto`).
- CORS hanya untuk origin di `CORS_ORIGINS`, tanpa kredensial, hanya GET/POST.

## 4. Temuan dan perbaikan

| Tanggal | Temuan | Perbaikan |
|---|---|---|
| 11 Des 2026 | Job gitleaks gagal di event pull_request: API `pulls/{n}/commits` menjawab 403 karena workflow hanya punya izin `contents: read` | Job gitleaks diberi `pull-requests: read` (commit 88ecf92). Bukan kebocoran rahasia; run push untuk commit yang sama lulus |
| 11 Des 2026 | Rute kerangka `/api/status-gunung` memanggil MAGMA langsung untuk pengunjung tanpa login, tanpa objek atribusi, dan gagal 500 di mode replay | Rute dihapus. Status gunung dilayani `/api/gunung` dari data yang sudah diambil poller, lengkap dengan atribusi |
| 11 Des 2026 | Respons API belum punya CSP, Permissions-Policy, HSTS | Ditambahkan, dengan tes |
| 11 Des 2026 | Belum ada pengecekan otomatis bahwa rute baru membawa atribusi | Tes yang memaksa setiap rute GET dikelompokkan dan dicek |
| 11 Des 2026 | gitleaks menandai `.env.example` baris 18 (commit a49188f): `NTFY_TOKEN=` kosong, tetapi aturan `generic-api-key` membaca baris berikutnya `NTFY_TOPIK_AWALAN=jangkau-` sebagai nilai | Diperiksa: positif palsu, tidak ada rahasia. Urutan baris diubah; sidik jari temuan lama dicatat di `.gitleaksignore` dengan alasannya |
| 11 Des 2026 | osv-scanner melaporkan aiohttp/anyio/certifi/idna versi lama dari `requirements.txt` | Bukan versi terpasang: osv-scanner menebak sendiri versi dependensi turunan. CI kini memindai hasil `pip freeze` dari instalasi produksi dengan `--no-resolve` |
| 11 Des 2026 | osv-scanner melaporkan glob 11.1.0 dan minimatch 10.2.6 di `pnpm-lock.yaml` | Hanya dipakai `workbox-build` (devDependency, waktu build), tidak ada di bundel produksi (`pnpm why --prod` kosong). Perbaikan hanya ada di major baru yang belum didukung workbox-build. Dikecualikan di `osv-scanner.toml` dengan alasan, berlaku sampai 1 Mar 2027 |

## 5. Risiko yang tersisa

- Rate limit dan sesi operator disimpan di memori satu proses. Server dimulai ulang = operator perlu masuk lagi. Untuk lebih dari satu proses perlu penyimpanan bersama (mis. Redis); belum diperlukan untuk skala demo.
- Dasbor di Vercel belum memakai Content-Security-Policy karena peta memuat ubin dari OpenFreeMap dan memakai Web Worker. Header lain (`nosniff`, `Referrer-Policy`) sudah ada di `web/dashboard/vercel.json`.
- Uji akurasi langsung (status semua gunung di Jangkau sama dengan MAGMA pada satu waktu) baru dicek terhadap fixture (`test_adapter.py`), belum terhadap API langsung, karena hanya satu mesin tim yang boleh memakai kredensial.
- Peramban Chrome mengirim Web Push melalui layanan push Google. Ini bagian dari standar Web Push, bukan SDK FCM; jalur alternatif yang sepenuhnya bisa di-host sendiri adalah ntfy.

## 6. Menjalankan ulang

```bash
# backend
cd backend
pip install -r requirements.txt -r requirements-dev.txt
ruff check . && pytest -q && pip-audit -r requirements.txt

# dasbor
cd ../web/dashboard
pnpm install --frozen-lockfile && pnpm build && pnpm lint && pnpm audit --prod --audit-level high

# SBOM
pnpm licenses list --prod --json > ../../.cache/pnpm-licenses.json
cd ../../backend && python -m scripts.sbom --pnpm-json ../.cache/pnpm-licenses.json

# rahasia (butuh gitleaks terpasang)
cd .. && gitleaks detect --source . --log-opts="--all"
```
