# Catatan inti tim (baca dulu sebelum ngoding)
Diperbarui 10 Des 2026 malam, setelah kredensial dan dokumentasi API keluar.

## 1. API MAGMA: yang sudah dipastikan
- Base URL: `https://vsi.esdm.go.id/data` (sudah di `.env.example`).
- Login: `POST /api/login/stakeholder?app_id=..&secret_key=..` → `token`, `expired_at`. Token berlaku sampai 00:00 UTC setelah `expired_at`.
- **Login maks 1x berhasil per jam per kredensial, dihitung untuk satu tim.** Gagal login maks 10x/jam, setelah itu diblokir sementara.
- Kredensial berlaku sampai **14 Des 2026 07.00 WIB**.
- Gateway (`backend/app/gateway/client.py`) sudah menangani: token disimpan di `.cache/token.json` dan dipakai ulang, cache per endpoint, jeda minimal 3 detik, hanya endpoint yang terdokumentasi. **Semua panggilan API lewat `client().get(...)`, jangan pakai httpx langsung.**
- Sudah diuji live 10 Des: status gunung dan VEN terkini berhasil.

### Endpoint yang kita pakai
| Endpoint | Untuk |
|---|---|
| `/api/v2/volcano/list/status-date` | Level + tanggal berlaku semua gunung |
| `/api/v2/volcano/var/:code`, `/var/:code/:noticenumber` | VAR + **teks rekomendasi** (bahan zona) |
| `/api/v2/volcano/ven/latest`, `/ven?page=`, `/ven/filter` | Pemicu tiap letusan, juga berisi rekomendasi |
| `/api/v2/volcano/vona/latest`, `/vona/filter` | Arah abu (teks resmi, tidak dimodelkan) |
| `/api/public/cap/feed`, `/cap/ven/:uuid` | CAP XML, tanpa token: bukti interoperabilitas |
| `/api/public/geohazard/map-layer/wms` | Layer peta PVMBG (lihat §1.2) |

### 1.1 Format rekomendasi itu bermacam-macam
Bukan cuma "radius X km". Contoh nyata dari API:
- Radius: *"tidak beraktivitas dalam radius 3 km dari kawah aktif"* (Anak Krakatau).
- **Sektor + alur sungai + sempadan**: *"sektor tenggara sepanjang Besuk Kobokan sejauh 13 km dari puncak … 500 m dari tepi sungai … potensi awan panas hingga 17 km"* (Semeru, VEN 10 Des).
- Daftar sungai yang perlu diwaspadai tanpa angka jarak.

Parser wajib mengenali: radius, sektor (arah mata angin), jarak per sektor, sungai + sempadan, dan bagian yang **tidak bisa dipetakan** (ditampilkan apa adanya sebagai teks). Jika ragu, jangan gambar zona; tampilkan teks asli.

### 1.2 Peta KRB resmi
Layer peta (termasuk kemungkinan KRB) ada di WMS PVMBG, tapi **nama layer hanya diberikan lewat kanal resmi atas permintaan**. → Minta ke panitia. Kalau dapat, tampilkan sebagai layer "KRB resmi PVMBG" terpisah dari zona rekomendasi.

## 2. Aturan kerja tim
- **Hanya satu mesin yang `JANGKAU_MODE=live`** (laptop Poggy / server bersama). Anggota lain pakai `replay` dengan `fixtures/`. Kalau semua login sendiri-sendiri, kita kena 429.
- Kredensial jangan ditempel di chat/grup lagi, jangan di kode, jangan di screenshot demo.
- **Jangan scraping web MAGMA** (robots.txt-nya melarang crawling). Semua data harus lewat API.
- Tidak ada prakiraan: tidak ada hitung mundur, model sebaran abu, atau "aman/tidak aman". Kata "aman" tidak boleh muncul di UI.
- Tidak memakai logo PVMBG/ESDM. Atribusi + waktu data + "bukan kanal peringatan resmi PVMBG" di setiap tampilan.
- Tanpa Google Maps, tanpa LLM API di jalur utama. Peta: MapLibre + OpenFreeMap/PMTiles.
- Lisensi GPL/AGPL: hanya lihat polanya, jangan salin kode.
- Repo tetap privat sampai pengumpulan; sebelum dibuka, jalankan gitleaks pada seluruh riwayat.

## 3. Pelajaran dari riset proyek sejenis
Tim lain di lomba ini juga membuat dashboard BPBD dengan pola "zona radius → daftar desa → ekspor CSV → titik evakuasi". **Bagian itu bukan lagi pembeda.** Jangkau unggul di:
1. **Zona dari teks rekomendasi resmi**, sampai sektor dan alur sungai, bukan lingkaran radius pilihan pengguna.
2. **Lokasi tidak berpenghuni**: jalur pendakian, pos, dermaga, tambang, wisata. Di sinilah korban Dukono, Marapi, dan Merapi berada.
3. **Bukti sampai**: lembar per lokasi + tombol "Diterima" + daftar lokasi yang belum konfirmasi.
4. **Pemicu setiap VEN/VONA**, tidak menunggu status naik (Anak Krakatau, 6 Sep 2026).
5. **Diff**: lokasi mana yang *baru* masuk zona dibanding rekomendasi sebelumnya.

Kalimat pitch: *"Alat lain menjawab siapa yang ada di zona. Jangkau menjawab: informasinya sudah sampai ke mereka atau belum."* Jangan menyebut nama tim lain saat pitch.

→ Porsi kerja daftar desa/dashboard dibuat secukupnya; tenaga utama ke **parser sektor/sungai** dan **alur Diterima**.

Hindari pola yang terlihat di proyek lain: Google Maps, LLM di jalur data, scraping, "radius KRB" yang sebenarnya bukan KRB, dan rute memutar (itu menafsirkan ulang rekomendasi).

## 4. Acuan tampilan
Dari aplikasi kebencanaan Jepang (NERV), ambil **polanya saja**, jangan logo atau gaya visualnya:
- Timeline kejadian resmi berurutan dengan jam besar (cocok untuk riwayat VEN/VONA + status Diterima).
- Peta gelap, angka besar, label "data terakhir: jam sekian" selalu tampil.
- Toggle Nasional / Wilayah saya.

Yang **tidak** diambil: hitung mundur, peta intensitas perkiraan (itu prakiraan).

## 5. Komponen terpilih
| Kebutuhan | Pilihan | Lisensi |
|---|---|---|
| Backend | FastAPI, httpx, APScheduler | MIT/BSD |
| Geometri zona | Shapely (di backend, satu sumber untuk dashboard dan lembar) | BSD |
| Peta | MapLibre GL JS + OpenFreeMap / PMTiles (offline) | BSD / ODbL data |
| Lembar PDF | WeasyPrint | BSD |
| Notifikasi | Web Push (VAPID) + ntfy | Apache/GPL-2 (layanan terpisah) |
| Pola "Diterima" | konsep ack/eskalasi seperti sistem on-call | — (pola saja) |
| Audio TTS | **tidak dipakai**; diganti teks "naskah pengumuman" | — |

## 6. Urutan kerja berikutnya
1. **Fixtures**: simpan respons asli VAR/VEN/VONA (Lewotobi, Anak Krakatau, Semeru, Awu) ke `fixtures/` → anggota lain bisa kerja tanpa kredensial.
2. **Korpus + parser rekomendasi** (radius, sektor, sungai, sempadan) dengan tes.
3. **Data geo** 4 gunung demo: desa + penduduk, jalur/pos, dermaga, wisata, tambang.
4. **Engine**: zona → irisan → diff → paket per lokasi.
5. **Lembar PWA + Diterima**, lalu dashboard.
6. Minta nama layer KRB ke panitia (hari ini).
