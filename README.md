**Bahasa Indonesia** | [English](README.en.md)
# Jangkau - Rekomendasi Resmi Sampai ke Lapangan

![Jangkau: dari laporan resmi MAGMA ke lembar per lokasi dan dasbor BPBD](docs/img/jangkau-banner.png)

Aplikasi untuk BPBD agar informasi resmi MAGMA Indonesia sampai ke orang yang harus bertindak di lapangan, dengan catatan siapa saja yang sudah menerimanya. Dibuat untuk MAGMA API HACK 2026 (PVMBG – Badan Geologi).

> Sumber data: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak memprakirakan status maupun sebaran abu.

Setiap kali PVMBG menerbitkan laporan aktivitas (VAR), laporan erupsi (VEN), atau VONA, Jangkau mengambilnya lewat API MAGMA, menampilkan teks rekomendasinya apa adanya, menggambar zona yang disebut teks itu bila bisa dipetakan, lalu menyiapkan lembar satu halaman untuk setiap lokasi di dalam zona. Penanggung jawab lokasi membuka lembar itu dan menekan "Diterima". Operator BPBD melihat lokasi mana yang sudah menerima dan mana yang belum.

- **Demo live:** <https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com>. Server di Azure (Jakarta) dengan mode live: data diambil dari API MAGMA dan diperbarui otomatis. Peta, zona, dan lokasi bisa dilihat tanpa login; menyetujui zona dan mengirim lembar butuh akun operator.
- **Demo simulasi:** <https://jangkau-prototype.vercel.app>. Skenario Merapi yang berjalan di peramban, alur operator bisa dicoba tanpa login.
- **Repo:** <https://github.com/poggymacello/jangkau>

## Untuk juri

Ringkasan untuk mencoba dan memeriksa Jangkau dalam beberapa menit.

**1. Buka demo live: <https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com>**
- Server di Azure (Jakarta), mode live: status 69 gunung, VAR, VEN, dan VONA diambil dari API MAGMA lewat backend dan diperbarui otomatis.
- Tanpa login bisa dilihat: [peta status dan zona](https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com/dasbor), [linimasa VAR/VEN/VONA](https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com/linimasa), [daftar lokasi di dalam zona](https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com/lokasi), dan [cerita singkat](https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com/cerita).
- Contoh halaman info ber-QR untuk warga: [SD Supiturang 3, Semeru](https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com/info/SMR-osm-w195365145). Sekolah ini 11,6 km dari puncak, di luar radius lingkaran, tetapi masuk zona karena berada di alur Besuk Kobokan yang disebut teks rekomendasi.
- Spesifikasi API backend: [backend/openapi.yaml](backend/openapi.yaml).

**2. Coba alur operator (setujui zona, kirim lembar, tekan "Diterima")**
- Alur ini butuh akun operator. Tanpa akun, alur yang sama bisa dicoba di [demo simulasi](https://jangkau-prototype.vercel.app) (skenario Merapi rekaan, berlabel SIMULASI) atau di mode replay lokal (bagian 4 di bawah).

**3. Periksa kepatuhan**

| Yang diperiksa | Bukti |
|---|---|
| Status gunung sama persis dengan MAGMA | [docs/AKURASI_2026-12-12.md](docs/AKURASI_2026-12-12.md): 69 gunung dibandingkan dengan `/api/v2/volcano/list/status-date`, 0 selisih, termasuk lewat URL publik. Skrip: `backend/scripts/cek_akurasi.py` |
| Pemakaian API MAGMA: login maks. sekali per jam, token dipakai ulang, cache, jeda ≥ 3 detik, hanya endpoint terdokumentasi | [Pemanfaatan API MAGMA](#pemanfaatan-api-magma), `backend/app/gateway/`, `GET /api/kuota` |
| Semua komponen open source, termasuk runtime | [docs/KOMPONEN.md](docs/KOMPONEN.md) (daftar lisensi semua dependensi) |
| Keamanan: kredensial hanya di server, HTTPS, header keamanan, audit dependensi | [docs/KEAMANAN.md](docs/KEAMANAN.md), [docs/DEPLOY.md](docs/DEPLOY.md) |
| Atribusi wajib dan pemisahan data asli dari simulasi | Baris atribusi di setiap tampilan; [Status setiap fitur](#status-setiap-fitur) |
| Daftar AI yang dipakai dan kegunaannya | [docs/AI.md](docs/AI.md) |
| Uji alur penuh | [docs/UJI_ASAP_2026-12-13.md](docs/UJI_ASAP_2026-12-13.md) |

**4. Setelah akses API berakhir (Senin 14 Des 2026, 07.00 WIB)**

Kredensial MAGMA dari panitia hanya berlaku selama acara. Setelah itu server tetap berjalan dan menampilkan data terakhir dengan label umur data berwarna merah ("mungkin usang"), tanpa mengarang data baru. Alur lengkap tetap bisa dicoba tanpa kredensial lewat mode replay, yang memutar ulang respons asli API MAGMA yang disimpan di `fixtures/` (Lewotobi Nov 2024, Semeru, Anak Krakatau, Awu, Dukono):

```bash
git clone https://github.com/poggymacello/jangkau.git && cd jangkau
cp .env.example .env                        # JANGKAU_MODE=replay, tanpa kredensial
cd backend && pip install -r requirements.txt
python -m scripts.buat_operator juri        # tempel barisnya ke OPERATOR_AKUN di .env
uvicorn app.main:app                        # terminal lain: cd web/dashboard && pnpm install && pnpm dev
```

Lalu buka <http://localhost:5173/dasbor>, masuk sebagai operator, dan majukan skenario dari panel replay. Rincian di [Instalasi](#instalasi).

## Daftar isi
0. [Untuk juri](#untuk-juri)
1. [Masalah](#masalah)
2. [Fitur dan cara kerja](#fitur-dan-cara-kerja)
3. [Pemanfaatan API MAGMA](#pemanfaatan-api-magma)
4. [Teknologi](#teknologi)
5. [Instalasi](#instalasi)
6. [Dokumen](#dokumen)
7. [Struktur repo](#struktur-repo)

## Masalah

Rekomendasi PVMBG terbit sebagai teks bebas. Penerjemahan teks itu menjadi daftar desa, jalur pendakian, dermaga, atau tambang yang harus diberi tahu masih dikerjakan manual di daerah, dan tidak ada catatan siapa yang sudah menerima informasinya.

| Masalah | Bukti |
|---|---|
| Rekomendasi berupa teks jarak dan sektor. Peta detail gunung di MAGMA menampilkan satu penanda tanpa lingkaran atau poligon, dan lokasi hanya disebut per kabupaten | Pemeriksaan tim atas halaman publik magma.esdm.go.id (struktur DOM halaman detail gunung), 8 Des 2026 |
| Penerjemahan radius ke daftar desa dikerjakan lewat rapat | Agung 2017: ESDM merilis daftar sepuluh desa dalam radius 6 km hasil rapat di kantor Bupati ([esdm.go.id](https://www.esdm.go.id/id/media-center/arsip-berita/daftar-sepuluh-desa-yang-masuk-dalam-radius-bahaya-6-km-dari-kawah-gunung-agung)) |
| Zona berubah di dalam level yang sama | Lewotobi Laki-laki, 1 sampai 11 Nov 2024: radius 3 km, lalu 3,5 km, lalu 7 km; sektor barat daya sampai barat laut 8 km, lalu 9 km. Teks asli di `fixtures/lewotobi_nov2024/var.json` |
| Korban banyak yang bukan penduduk desa: pendaki, jurnalis, penambang | Marapi 3 Des 2023, 24 pendaki tewas ([mongabay](https://www.mongabay.co.id/2023/12/15/izin-pendakian-saat-marapi-status-waspada-ombudsman-nilai-ada-maladministrasi/)); Semeru 19 Nov 2025, 187 orang tertahan di Ranu Kumbolo (detikJatim, artikel d-8218673) |
| Dampak besar bisa terjadi tanpa perubahan status | Anak Krakatau, 4 sampai 9 Sep 2026: semua VAR tetap Level III dengan radius 3 km, sementara VEN dan VONA terus terbit (`fixtures/krakatau_sep2026/`) |
| Tidak ada bukti siapa yang sudah menerima peringatan | Semeru 2021: Bupati mengaku menerima surat, warga mengaku tidak ([bisnis.com](https://kabar24.bisnis.com/read/20211207/15/1474722)) |
| Laporan harian untuk atasan dan rencana lapangan (evakuasi, logistik) masih disusun manual setiap hari, padahal datanya sudah ada | Wawancara tim dengan seorang staf ahli BNPB: staf menyusun laporan untuk atasan setiap hari secara manual, begitu juga rencana lapangan untuk petugas yang turun (BPBD, TNI, atau pihak lain). Pekerjaan itu perlu diotomasi, dengan petugas tetap memeriksa dan menyunting hasilnya |

Pengguna utama adalah operator Pusdalops BPBD kabupaten/kota. Pengguna kedua adalah penanggung jawab lokasi: kepala desa, petugas pos pendakian, pengelola dermaga, tambang, dan objek wisata. Rinciannya di [PRD.md](PRD.md) §1 dan §2.

## Fitur dan cara kerja

### Alur
1. **Ambil.** Poller backend memanggil API MAGMA setiap 180 detik, dengan cache per endpoint dan batas harian (sekitar 1.550 panggilan per hari), dan menyimpan setiap VAR, VEN, VONA, dan perubahan status yang baru.
2. **Urai.** Parser membaca teks rekomendasi: radius, beberapa sektor, rentang arah, radius dari pusat lain, dan alur sungai beserta jarak sempadannya. Bagian yang yakin digambar. Bila ada bagian yang ragu, hasilnya ditandai `perlu_cek`: bagian itu tampil sebagai teks asli, dan zona menunggu persetujuan operator sebelum paket bisa dikirim.
3. **Iris dan bandingkan.** Mesin zona mengiris zona dengan data lokasi yang sudah dipra-hitung, lalu membandingkannya dengan zona dari rekomendasi sebelumnya: lokasi mana yang baru masuk, tetap, atau keluar. Setiap lokasi punya satu lembar per zona. VEN, VONA, atau perubahan status yang tidak mengubah zona masuk ke linimasa lembar yang sudah ada, tanpa lembar atau notifikasi baru. Lembar baru hanya dibuat saat zona berubah, untuk lokasi yang baru masuk zona, atau saat operator mengirim ulang.
4. **Setujui dan kirim.** Operator memeriksa zona dan teks asli, menyetujui, lalu mengirim paket. Setiap lokasi mendapat tautan lembar `/l/{token}` (lewat Web Push, ntfy, atau disalin ke WhatsApp).
5. **Diterima.** Penanggung jawab membuka lembar di HP dan menekan "Diterima". Lembar tetap bisa dibuka tanpa sinyal setelah sekali dimuat.
6. **Pantau.** Panel operasi menunjukkan lokasi yang sudah menerima dan yang belum. Warga yang memindai QR di lokasi membuka halaman info `/info/{lokasi}`.

Zona di Jangkau selalu diberi label "berdasarkan rekomendasi PVMBG nomor X, tanggal Y". Zona itu bukan KRB. Lokasi di luar zona ditulis "tidak termasuk radius rekomendasi saat ini". Jangkau tidak mengeluarkan perintah evakuasi atau penutupan; kewenangan itu ada pada Pemda, BPBD, dan pengelola kawasan.

### Tampilan

<table>
  <tr>
    <td width="70%"><img src="docs/img/dasbor-bpbd.jpg" alt="Dasbor BPBD: lokasi di dalam zona, status penerimaan lembar, dan peta zona"></td>
    <td width="30%"><img src="docs/img/lembar-hp.jpg" alt="Lembar lokasi di HP dengan teks rekomendasi resmi dan tombol Saya sudah menerima"></td>
  </tr>
  <tr>
    <td><b>Dasbor BPBD</b>: lokasi di dalam zona, siapa yang sudah menerima lembar, dan lokasi yang baru masuk zona.</td>
    <td><b>Lembar lokasi di HP</b>: teks rekomendasi resmi apa adanya dan tombol "Saya sudah menerima".</td>
  </tr>
</table>

<sub>Tangkapan layar dari skenario simulasi Merapi (data penerimaan rekaan). Sumber data: MAGMA Indonesia, PVMBG. Bukan kanal peringatan resmi PVMBG.</sub>

Tangkapan layar berikut memakai data asli: server live di Azure (13 Des 2026) dan mode replay Lewotobi Laki-laki November 2024.

<table>
  <tr>
    <td width="50%"><img src="docs/img/semeru-live.jpg" alt="Dasbor live Semeru: zona radius dan koridor alur Besuk Kobokan dari teks rekomendasi PVMBG"></td>
    <td width="50%"><img src="docs/img/dasbor-3d.jpg" alt="Dasbor live Semeru dalam mode 3D: zona dan koridor sungai di atas medan"></td>
  </tr>
  <tr>
    <td><b>Semeru, data live</b>: radius dan koridor alur Besuk Kobokan digambar dari teks rekomendasi, dengan teks aslinya di panel kiri. Bagian yang ragu ditandai "Perlu dicek operator".</td>
    <td><b>Mode 3D di dasbor</b>: zona dan koridor sungai yang sama di atas medan, dari tombol 3D di peta.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/laporan-docx.jpg" alt="Halaman pertama draf DOCX Laporan Harian dan Rencana Lapangan untuk Lewotobi Laki-laki"></td>
  </tr>
  <tr>
    <td colspan="2"><b>Laporan Harian dan Rencana Lapangan</b> (draf DOCX, mode replay Lewotobi): status dan teks rekomendasi dikutip apa adanya, rekap penyampaian dari data lembar, ringkasan dari model bahasa yang sudah diperiksa, dan kolom kuning untuk diisi BPBD.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/merapi-3d-simulasi.jpg" alt="Medan 3D Merapi berlabel simulasi: zona, alur sungai, dan posisi rombongan pendaki"></td>
  </tr>
  <tr>
    <td colspan="2"><b>Medan 3D Merapi dengan posisi pendaki</b> (SIMULASI, bukan data MAGMA): zona, alur sungai, jalur pendakian, dan posisi rombongan dari modul pendaki dan LoRa.</td>
  </tr>
</table>

### Status setiap fitur

**Memakai data asli MAGMA** (langsung dari API di mode live, atau dari respons API asli yang disimpan di `fixtures/` pada mode replay):

| Fitur | Tempat di kode |
|---|---|
| Status dan level semua gunung, tampil persis seperti MAGMA | `backend/app/gateway/sumber.py`, `GET /api/gunung` |
| Linimasa VAR, VEN, VONA, termasuk kejadian yang tidak mengubah status | `GET /api/gunung/{kode}/kejadian`, rute dasbor `/linimasa` |
| Teks rekomendasi asli di samping setiap zona | `backend/app/engine/zona.py`, `GET /api/zona/{id}` |
| Desa beserta perkiraan penduduk, sekolah, faskes, jalur dan pos pendakian, dermaga, tambang, dan objek wisata di dalam zona, untuk lima gunung demo (Awu, Lewotobi Laki-laki, Anak Krakatau, Dukono, Semeru). Data lokasinya dari COD-AB, WorldPop, dan OSM, dihitung sekali dan disimpan di repo; sumber dan lisensi di [data/SUMBER.md](data/SUMBER.md). Gunung lain belum punya data lokasi, jadi irisannya kosong | `data/build.py`, `data/lokasi/{KODE}.geojson`, `GET /api/zona/{id}/lokasi` |
| Parser rekomendasi: radius, beberapa sektor, rentang arah, radius dari pusat lain, alur sungai dan sempadan. Hasil uji dan batasannya di [LAPORAN.md](backend/app/parser/LAPORAN.md) | `backend/app/parser/` |
| Diff zona terhadap rekomendasi sebelumnya | `backend/app/engine/diff.py`, `GET /api/zona/{id}/diff` |
| Persetujuan zona dan pengiriman paket oleh operator yang login | `POST /api/zona/{id}/setujui`, `POST /api/paket/kirim` |
| Lembar lokasi bertoken dengan tombol Diterima, juga tanpa sinyal | `backend/app/api/lembar.py`, rute dasbor `/l/{token}` |
| Notifikasi Web Push (VAPID) dan ntfy | `backend/app/notify/` |
| Kartu kutipan resmi bertanggal: operator menyalin kalimat resmi apa adanya beserta tautan sumber | `backend/app/api/kutipan.py` |
| Halaman info untuk QR di lokasi | `GET /api/info/{lokasi_id}`, rute dasbor `/info/{lokasi}` |
| Mode 3D di peta dasbor: zona dan koridor sungai di atas medan (Terrain Tiles AWS) | `web/dashboard/src/features/jangkau/components/relief.tsx` |
| Baris atribusi di setiap tampilan: sumber, waktu terbit, umur data dengan penanda data usang, dan keterangan bukan kanal resmi PVMBG | komponen `Attribution`, objek `atribusi` di setiap respons |
| Cek kecocokan level dan status semua gunung dengan MAGMA | `backend/scripts/cek_akurasi.py` |
| Mode replay untuk demo dan pengembangan tanpa kredensial | `SumberReplay`, `POST /api/replay/langkah` |
| Draf DOCX laporan harian untuk atasan dan rencana lapangan untuk petugas yang turun (BPBD, TNI, atau instansi lain), tombol "Buat laporan" di halaman Lokasi. Status, teks rekomendasi resmi, daftar lokasi, dan status penerimaan ditulis apa adanya dari data; titik kumpul, jalur, dan pembagian tim dikosongkan untuk diisi BPBD. Ringkasan opsional ditulis model bahasa Qwen3.8-27B (Apache-2.0), lalu diperiksa: kata "aman"/"KRB", level yang berbeda dari data, dan angka yang tidak ada di data membuat draf ditolak dan diganti kalimat templat | `backend/app/api/laporan.py`, `backend/app/llm.py`, `web/dashboard/src/features/jangkau/laporan/` |

**Simulasi berlabel.** Bagian berikut memakai skenario Gunung Merapi rekaan dan selalu berlabel SIMULASI di layar. Posisi puncak, alur sungai, dan lokasi diambil dari OpenStreetMap, dan teks rekomendasinya teks BPPTKG 2026; perubahan rekomendasi, jam terbit, penanggung jawab, dan status konfirmasinya rekaan. Rinciannya di [web/dashboard/README.md](web/dashboard/README.md).
- Modul pendaki: `/pendaki`, form check-in `/daftar/:trailId`, tiket `/tiket/:ticketId`.
- Perangkat LoRa, gateway, dan sirene: `/perangkat`. Rancangannya di [docs/LORA_DAN_PENDAKI.md](docs/LORA_DAN_PENDAKI.md).
- Medan 3D dan pandangan dari lokasi: `/3d`.
- Pratinjau lembar `/lembar/:id`.
- Seluruh dasbor bila dibangun dengan `VITE_JANGKAU_SUMBER=simulasi`.

**Server produksi:** berjalan di <https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com> (Azure, Jakarta) dengan Caddy untuk HTTPS, unit systemd, dan cadangan harian, sesuai [docs/DEPLOY.md](docs/DEPLOY.md). Cek akurasi status: [docs/AKURASI_2026-12-12.md](docs/AKURASI_2026-12-12.md).

## Pemanfaatan API MAGMA

Semua panggilan ke MAGMA lewat satu pintu, `MagmaClient.get()` di [backend/app/gateway/client.py](backend/app/gateway/client.py). Peramban tidak pernah memanggil MAGMA dan tidak pernah memegang kredensial; dasbor hanya memanggil `/api/*` milik Jangkau. Hal ini dijaga tes `test_ui_tidak_memanggil_magma_langsung` di `backend/tests/test_kepatuhan.py`, yang memindai seluruh `web/dashboard/src`.

### Endpoint yang dipanggil kode

Hanya endpoint di tabel ini yang benar-benar dipanggil. Daftar prefiks yang diizinkan (`ALLOWED_PREFIXES`) sedikit lebih luas, tetapi prefiks yang tidak ada di tabel tidak dipakai modul mana pun.

| Endpoint | Untuk apa | Seberapa sering / TTL cache | Modul pemanggil |
|---|---|---|---|
| `POST /api/login/stakeholder` | Meminta token Bearer | Hanya bila belum ada token, token tersisa kurang dari 5 menit, atau API menjawab 401. Token disimpan di `.cache/token.json` dan dipakai ulang sampai 00:00 UTC setelah `expired_at`. Jam login terakhir ikut disimpan: login berikutnya, termasuk setelah login gagal atau restart, paling cepat satu jam kemudian | `client.py`, `_login()` |
| `GET /api/v2/volcano/list` | Daftar gunung: kode, nama, koordinat puncak (pusat zona), zona waktu | Setiap siklus poller, cache 3600 dtk | `sumber.py`, `SumberLive.daftar_gunung()`, dipanggil `scheduler.run_once()` |
| `GET /api/v2/volcano/list/status-date` | Level dan tanggal berlaku semua gunung | Setiap siklus poller, cache 600 dtk. Bila gagal, daftar lama di store dipertahankan dengan jam ambilnya | `SumberLive.daftar_gunung()` |
| `GET /api/v2/volcano/ven?page=1` | VEN terbaru: pemicu setiap letusan, berisi teks rekomendasi | Setiap siklus poller, cache 170 dtk | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/vona?page=1` | VONA terbaru: kode warna, tinggi dan arah abu, ditampilkan sebagai teks tanpa model sebaran | Setiap siklus poller, cache 170 dtk | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/var/{kode}` | VAR terbaru dan teks rekomendasi per gunung yang dipantau | Satu panggilan per gunung, cache 1800 dtk (VAR terbit per 6 jam). Gunung yang dipantau: `JANGKAU_PANTAU` (bawaan `LWK,KRA,DUK,SMR,AWU`) ditambah semua gunung Level III dan IV; di atas batas lunak harian hanya `JANGKAU_PANTAU` | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/var/filter`, `/ven/filter`, `/vona/filter` | Riwayat per rentang tanggal untuk membuat fixture replay | Dijalankan manual, sekali per pembaruan fixture, semua halaman sampai 10 halaman, tanpa cache | [backend/scripts/ambil_fixtures.py](backend/scripts/ambil_fixtures.py) |

`SumberLive.riwayat_filter()` (endpoint `*/filter`, cache 600 dtk) sudah tersedia untuk riwayat per gunung, tetapi belum dipanggil rute mana pun.

### Aturan pemanggilan
- **Login paling banyak sekali per jam.** Token disimpan di server dan dipakai ulang. Login baru hanya terjadi pada tiga keadaan di tabel; tidak ada login per permintaan.
- **Cache dan jeda.** Setiap respons disimpan di memori per path dan parameter selama TTL di tabel. Di antara dua panggilan jaringan ada jeda paling sedikit 3 detik (`MIN_GAP_SECONDS`). Poller berjalan setiap 180 detik (`POLL_INTERVAL_SECONDS`, bawaan 180; nilai di bawah 60 dinaikkan ke 60). TTL membatasi laju walau interval diperkecil.
- **Anggaran harian.** Setiap permintaan ke MAGMA dihitung per hari UTC di `.cache/kuota.json` (reset 00:00 UTC, 07:00 WIB). Perkiraan dengan 10 gunung VAR: VEN dan VONA 2 x 480, VAR sekitar 450, status-date sekitar 120, list 24, total sekitar 1.550 per hari. Di 3.500 (`MAGMA_BATAS_LUNAK`) VAR hanya untuk `JANGKAU_PANTAU`; di 4.500 (`MAGMA_BATAS_KERAS`) tidak ada permintaan baru sampai reset. Batas yang dikutip dari dokumentasi API: 60 per menit dan 5.000 per hari per app_id. `GET /api/kuota` menampilkan jumlah hari ini per endpoint.
- **Jawaban 429.** Client membaca `Retry-After` dan menahan semua permintaan sampai waktunya lewat, juga setelah restart. Selama itu store tetap menyajikan data terakhir dengan jam ambil aslinya.
- **Hanya endpoint terdokumentasi.** Path di luar `ALLOWED_PREFIXES` ditolak sebelum permintaan keluar.
- **Satu mesin live.** Hanya satu mesin tim yang memakai `JANGKAU_MODE=live`. Anggota lain memakai replay, sehingga kredensial tidak dibagi dan batas login tidak terlampaui.
- **Mode replay.** `SumberReplay` membaca respons asli API yang disimpan di `fixtures/` (diambil 11 Des 2026 dengan `ambil_fixtures.py`) dan memutarnya secara kronologis, satu kejadian per langkah. Mode ini tidak menyentuh jaringan; CI selalu berjalan di mode ini. Skenario: `lewotobi_nov2024`, `krakatau_sep2026`, `dukono_mei2026`, `semeru_des2026`, `awu_des2026`, atau `semua`.

Endpoint CAP publik (`/api/public/cap/*`) belum dipanggil kode. Usulan cara rekomendasi terstruktur dipetakan ke CAP ada di [docs/USULAN_PVMBG.md](docs/USULAN_PVMBG.md).

## Teknologi

| Lapisan | Komponen |
|---|---|
| Backend | Python, FastAPI, Uvicorn, httpx, APScheduler, Shapely, pyproj, SQLite (pustaka standar), pywebpush, python-dotenv |
| Dasbor dan lembar | React, Vite, TypeScript, TanStack Router, Tailwind CSS, komponen shadcn/ui, MapLibre GL JS dengan peta dasar OpenFreeMap, PMTiles untuk peta tanpa sinyal, Workbox (service worker), idb-keyval, docx (DOCX di peramban) |
| Model bahasa (opsional) | Qwen3.8-27B (Apache-2.0) lewat format OpenAI Chat Completions; bisa dijalankan sendiri dengan llama.cpp, Ollama, atau vLLM |
| Notifikasi | Web Push standar (VAPID) dan ntfy (open source, bisa dipasang sendiri) |
| CI | GitHub Actions: ruff, pytest, pip-audit, pnpm audit, osv-scanner, gitleaks |

Versi dan lisensi setiap paket ada di [docs/KOMPONEN.md](docs/KOMPONEN.md). Semua pustaka dan model open source: peta MapLibre dengan OpenFreeMap, citra satelit Sentinel-2 cloudless 2016 (CC BY 4.0), font yang dibundel sendiri (OFL), dan model Qwen3.8-27B (Apache-2.0). Citra Esri, Google Street View, dan Google Fonts sudah dihapus. Layanan runtime yang dipakai demo beserta pengganti open source-nya tercatat di KOMPONEN.md. Server bisa dijalankan di VPS Linux mana pun.

## Instalasi

Kebutuhan: Python 3.12, Node.js 22, pnpm (versi di `packageManager` pada `web/dashboard/package.json`), Git.

> Python: CI memakai 3.11 terbaru. `pip-licenses==6.0.1` di `requirements-dev.txt` menolak Python 3.11.0 sampai 3.11.14, jadi pakai 3.12 bila pemasangan alat dev gagal.

### 1. Konfigurasi
```bash
git clone https://github.com/poggymacello/jangkau.git
cd jangkau
cp .env.example .env
```
`.env` ada di akar repo dan tidak pernah di-commit. Anggota tanpa kredensial MAGMA cukup membiarkan `JANGKAU_MODE=replay`.

### 2. Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt

python -m scripts.buat_operator bpbd.demo   # minta sandi (min. 12 karakter), cetak satu baris
# tempel baris itu ke OPERATOR_AKUN di .env (beberapa akun dipisah ;)

python -m scripts.buat_vapid                # opsional, untuk Web Push; tempel dua barisnya ke .env

uvicorn app.main:app --reload               # http://localhost:8000
```
Cek `GET http://localhost:8000/api/health` dan `GET http://localhost:8000/api/gunung`. Spesifikasi rute ada di [backend/openapi.yaml](backend/openapi.yaml) dan di `/docs` saat server berjalan.

Tanpa akun operator, aksi setujui zona, kirim paket, dan kendali replay ditolak. Untuk ntfy isi `NTFY_URL` (dan `NTFY_TOKEN` bila server memakai kontrol akses).

### 3. Dasbor
```bash
cd web/dashboard
pnpm install
pnpm dev                                    # http://localhost:5173
```
Vite meneruskan `/api` ke `http://localhost:8000` (ubah dengan variabel `JANGKAU_API_TARGET`), jadi backend harus jalan lebih dulu dan `CORS_ORIGINS` tidak perlu diisi saat pengembangan. Salin `web/dashboard/.env.example` ke `web/dashboard/.env.local` bila ingin mengubah `VITE_JANGKAU_SUMBER` (`api` bawaan, atau `simulasi`).

### 4. Mode replay (tanpa kredensial)
- `JANGKAU_MODE=replay` adalah bawaan. Pilih skenario awal dengan `JANGKAU_SKENARIO` (bawaan `lewotobi_nov2024`).
- Replay tidak maju sendiri. Majukan lewat `POST /api/replay/langkah` setelah login operator (`POST /api/operator/masuk`), misalnya dengan badan `{"n": 1}`, `{"jenis": "VEN"}`, atau `{"skenario": "krakatau_sep2026"}`. Untuk maju otomatis setiap siklus poller, set `JANGKAU_REPLAY_OTOMATIS=1`.

### 5. Mode live (hanya satu mesin tim)
Isi `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` di `.env`, set `JANGKAU_MODE=live`, lalu jalankan backend seperti di atas. Untuk memperbarui fixture replay: `cd backend && python -m scripts.ambil_fixtures`.

### 6. Tes dan pemeriksaan
```bash
ruff check backend                          # dari akar repo
cd backend && pytest -q                     # memakai mode replay, tanpa jaringan
pip-audit -r requirements.txt
cd ../web/dashboard && pnpm build && pnpm lint && pnpm audit --prod --audit-level high
gitleaks detect                             # sebelum push
```
Semua pemeriksaan ini juga berjalan di CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)). Hasil terakhirnya di [docs/KEAMANAN.md](docs/KEAMANAN.md).

## Dokumen
- [PRD.md](PRD.md): masalah, pengguna, batasan, fitur P0/P1/P2, arsitektur, jadwal.
- [docs/KEAMANAN.md](docs/KEAMANAN.md): hasil audit, pemetaan aturan lomba ke kontrol dan tes.
- [docs/KOMPONEN.md](docs/KOMPONEN.md): daftar komponen dan lisensi (SBOM, dibuat `backend/scripts/sbom.py`).
- [docs/AI.md](docs/AI.md): asisten AI yang dipakai dan kegunaannya.
- [docs/CATATAN_TIM.md](docs/CATATAN_TIM.md): hasil cek API, aturan kerja tim, pembeda Jangkau.
- [docs/DEPLOY.md](docs/DEPLOY.md): menjalankan Jangkau di VPS dengan HTTPS (Caddy, systemd, `deploy/setup.sh`) dan cek akurasi status terhadap MAGMA.
- [backend/app/parser/LAPORAN.md](backend/app/parser/LAPORAN.md): hasil uji parser pada korpus berlabel dan batasannya.
- [docs/LORA_DAN_PENDAKI.md](docs/LORA_DAN_PENDAKI.md): rancangan modul pendaki dan lapisan LoRa (simulasi).
- [docs/USULAN_PVMBG.md](docs/USULAN_PVMBG.md): usulan rekomendasi terstruktur dan cara PVMBG mengadopsi Jangkau.
- [docs/MEGA_PROMPT.md](docs/MEGA_PROMPT.md): aturan keras dan kontrak antar-modul.

## Struktur repo
```
backend/app/gateway   klien MAGMA: token (login paling banyak 1x/jam), cache, jeda 3 dtk, mode replay
backend/app/parser    parser teks rekomendasi, korpus berlabel, laporan uji
backend/app/engine    zona, irisan, diff, paket per lokasi
backend/app/api       REST untuk dasbor, lembar, dan halaman info
backend/app/notify    Web Push (VAPID) dan ntfy untuk penanggung jawab lokasi
backend/scripts       akun operator, kunci VAPID, ambil fixture, laporan parser, cek akurasi, SBOM, ekspor OpenAPI
data/                 data lokasi pra-hitung lima gunung demo, skrip build.py, SUMBER.md
fixtures/             respons asli API MAGMA untuk replay: Lewotobi, Anak Krakatau, Dukono, Semeru, Awu
web/dashboard         dasbor BPBD (React, Vite, TS, MapLibre), lembar /l/{token}, halaman /info/{lokasi}
deploy/               Caddyfile, unit systemd, setup.sh, templat env server
docs/                 dokumentasi wajib lomba
```

## Aturan repo (wajib)
- **Jangan pernah commit App ID, Secret Key, atau token MAGMA.** Simpan di `.env` (sudah di-ignore); contoh di `.env.example`.
- Jalankan `gitleaks detect` sebelum push. Kredensial yang bocor dua kali = pelanggaran lomba.
- Semua dependensi open source; catat nama, versi, sumber, lisensi.
- Hanya endpoint yang ada di dokumentasi API resmi.
- Catat setiap asisten AI yang dipakai di `docs/AI.md`.

> 🏆 **Dibuat untuk [MAGMA API Hackathon 2026](https://magma.esdm.go.id)**
> Kompetisi pengembangan aplikasi berbasis API MAGMA Indonesia yang diselenggarakan oleh
> Pusat Vulkanologi dan Mitigasi Bencana Geologi (PVMBG), Badan Geologi, Kementerian ESDM.
> Tema: *Geological Disaster Resilience* · Masa pengembangan: 10–13 Desember 2026.
>
> ⚠️ Jangkau **bukan** aplikasi resmi PVMBG dan **bukan** kanal peringatan resmi PVMBG.
> Sumber data: MAGMA Indonesia, PVMBG.

## Tim Tangkuban Tech

| Nama | Kampus | Peran | GitHub |
| --- | --- | --- | --- |
| Mohammed Ari Aziz | Institut Teknologi Bandung | Ketua tim · Data & parser rekomendasi | [@13222093](https://github.com/13222093) |
| Omar Abidi | Telkom University | Lead Field Delivery · PWA lembar lapangan | [@omar-abidi-dev](https://github.com/omar-abidi-dev) |
| Poggy | Institut Teknologi Bandung | Backend lead · Gerbang MAGMA & mesin zona | [@poggymacello](https://github.com/poggymacello) |
| Fayadh | Institut Teknologi Bandung | Frontend · Dashboard BPBD | [@inforable](https://github.com/inforable) |
| Syauqi | Institut Teknologi Bandung | Validasi masalah & pitch | [@18023041-syauqi](https://github.com/18023041-syauqi) |

## Hak Kekayaan Intelektual

Sesuai Peraturan MAGMA API Hackathon 2026 (Bagian 9), hak ekonomi atas hasil karya ini
dialihkan kepada PVMBG – Badan Geologi – Kementerian ESDM. Hak moral tetap pada tim pengembang.
Komponen pihak ketiga tetap tunduk pada lisensinya masing-masing (lihat daftar komponen).

Kode sumber dirilis dengan lisensi [Apache-2.0](LICENSE) agar BPBD atau instansi lain bisa memakai, mengubah, dan menjalankannya di server sendiri. Lisensi ini tidak mengubah pengalihan hak ekonomi di atas.
