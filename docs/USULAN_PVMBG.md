# Usulan untuk PVMBG: rekomendasi terstruktur dan adopsi Jangkau

Dokumen ini memenuhi PRD F16. Isinya dua hal:
1. Usulan agar setiap rekomendasi PVMBG terbit bersama **pendamping terstruktur** yang bisa dibaca mesin, di samping teks resmi yang tetap menjadi sumber kebenaran.
2. Cara Jangkau dapat dipakai dan dirawat PVMBG setelah hak ekonominya dialihkan.

Semua contoh teks di bawah dikutip dari respons asli API MAGMA yang disimpan di `fixtures/` (diambil 11 Des 2026 lewat `backend/scripts/ambil_fixtures.py`), dengan nomor laporan dan tautan halaman publiknya.

> Sumber data: MAGMA Indonesia, PVMBG. Jangkau bukan kanal peringatan resmi PVMBG. Usulan ini tidak mengubah isi rekomendasi, hanya bentuk penyampaiannya.

## 1. Masalah: rekomendasi hanya teks bebas

Di API MAGMA, rekomendasi pada VAR dan VEN adalah satu kolom teks (`rekomendasi`). Teks itu ditulis untuk dibaca manusia dan sudah jelas bagi pembaca manusia. Masalahnya muncul ketika teks yang sama harus diubah menjadi wilayah di peta, daftar desa, atau pesan ke penanggung jawab lokasi. Setiap pemakai (BPBD, pengembang aplikasi, juga peta MAGMA sendiri) harus menafsirkannya sendiri, dan tafsiran itu bisa berbeda.

Pemeriksaan tim atas halaman publik magma.esdm.go.id pada 8 Des 2026 menemukan peta detail gunung hanya menampilkan satu penanda, tanpa lingkaran atau poligon zona. Pada erupsi Agung 2017, daftar desa dalam radius 6 km disusun lewat rapat di kantor Bupati ([esdm.go.id](https://www.esdm.go.id/id/media-center/arsip-berita/daftar-sepuluh-desa-yang-masuk-dalam-radius-bahaya-6-km-dari-kawah-gunung-agung)).

Contoh nyata dari fixture:

### 1.1 Pusat zona disebut dengan kata, tanpa koordinat
| Teks | Sumber |
|---|---|
| "dalam radius 3 Km dari pusat erupsi G. Lewotobi Laki-laki dan G. Lewotobi Perempuan serta 4 Km arah sektoral Utara-Timur laut dan 5 Km pada sektor Timur laut dari pusat erupsi G. Lewotobi Laki-laki" | VAR LWK 202411011800 ([halaman](https://magma.esdm.go.id/volcano/activity-report/e5bc57a7-78ff-4dcc-8bd3-9b67db23ee6c/detail)) |
| "dalam radius 3 km dari kawah aktif" | VAR KRA 202609060000 ([halaman](https://magma.esdm.go.id/volcano/activity-report/bad852e3-5f8f-4103-8964-e758f5045936/detail)) |
| "sejauh 13 km dari puncak (pusat erupsi)" | VEN SMR 10 Des 2026 23:16 WIB ([halaman](https://magma.esdm.go.id/volcano/eruption-notice/f072dec7-74be-4afb-bf92-9e4f7be11836/detail)) |

Contoh pertama memakai dua pusat untuk radius dan satu pusat untuk sektor. API hanya memberi satu koordinat per gunung. Pembaca mesin tidak tahu koordinat G. Lewotobi Perempuan, juga tidak tahu apakah "kawah aktif" Anak Krakatau sama dengan koordinat gunung di daftar gunung (-6.102, 105.423). Kolom deskripsi gunung menulis koordinat sebagai "Latitude -8.5389°LU", yaitu lintang negatif dengan akhiran LU (VAR LWK, fixture `lewotobi_nov2024/var.json`).

### 1.2 Sektor ditulis dengan banyak cara
- "sektoral 4 km pada arah Utara-Timur Laut dan 5 Km pada sektor Timur Laut" (VAR LWK 202411020600). Batas sudut kedua sektor tidak disebut, dan keduanya bisa saling tumpang tindih.
- "sektoral 9 km pada arah Barat Daya - Barat Laut" (VEN LWK 9 Nov 2024 11:23 WITA, [halaman](https://magma.esdm.go.id/volcano/eruption-notice/de86a747-c68f-4c79-bd9d-dd6dbc6f312d/detail)). Biasanya dibaca sebagai rentang dari barat daya lewat barat ke barat laut, tetapi teks tidak menyatakannya.
- "di sektor tenggara di sepanjang Besuk Kobokan" (Semeru). Di sini sektor ditentukan oleh alur sungai, bukan oleh sudut.

### 1.3 Koridor sungai butuh geometri yang tidak ada di API
Semeru, VEN 10 Des 2026 23:16 WIB dan semua VAR 1 sampai 11 Des 2026 di fixture:

> 1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Besuk Kobokan karena berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak dan aliran lahar.
> 2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar).
> 3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru, terutama sepanjang Besuk Kobokan, Besuk Bang, Besuk Kembar, dan Besuk Sat serta potensi lahar pada sungai-sungai kecil yang merupakan anak sungai dari Besuk Kobokan.

Untuk menggambar butir 1, pembaca perlu garis alur Besuk Kobokan, cara mengukur 13 km (lurus dari puncak atau menyusuri alur), dan lebar wilayah di dalam 13 km itu. Ketiganya tidak ada di API. Butir 3 menyebut empat sungai tanpa jarak, dan Lewotobi menyebut "sungai-sungai yang berhulu di puncak" tanpa nama.

### 1.4 Perubahan hanya terlihat dengan membandingkan teks
Teks butir 1 Lewotobi Laki-laki, 1 sampai 11 Nov 2024 (VAR dan VEN di `fixtures/lewotobi_nov2024/`), diurutkan menurut waktu yang tercantum:

| Laporan pertama yang memuat teks ini | Isi zona |
|---|---|
| VAR 202411010000 (1 Nov, 00:00 sampai 06:00 WITA) | radius 3 km dari dua pusat, sektor utara-timur laut 4 km, sektor timur laut 5 km |
| VAR 202411020600 | radius 3,5 km, sektor 4 km dan 5 km |
| VAR 202411031800 | radius 7 km, sektor 7 km dan 7 km |
| VAR 202411040000 | radius 7 km tanpa sektor |
| VEN 4 Nov 2024 23:57 WITA ([halaman](https://magma.esdm.go.id/volcano/eruption-notice/9dfaccd3-caf5-4788-96a8-0e8df94c70ea/detail)) | radius 3,5 km, sektor 4 km dan 5 km, tingkat aktivitas Level III |
| VAR 202411071200 | radius 7 km, sektor barat daya sampai barat laut 8 km |
| VAR 202411090600 (9 Nov, 06:00 sampai 12:00 WITA) | radius 7 km, sektor 9 km |
| VEN 9 Nov 2024 07:16 WITA | radius 7 km, sektor 8 km |
| VEN 9 Nov 2024 11:23 WITA | radius 7 km, sektor 9 km |

Dua hal terlihat dari tabel ini:
- VEN bertanggal 4 Nov 2024 23:57 WITA memuat teks radius 3,5 km dan Level III, padahal VAR sejak 4 Nov 00:00 WITA sudah memuat radius 7 km. Kami tidak tahu penyebabnya. Yang jelas, aplikasi yang membaca laporan menurut urutan waktu akan menampilkan zona mengecil lalu membesar lagi, dan tidak punya cara untuk memastikan zona mana yang berlaku.
- Nomor VAR menunjukkan awal periode laporan, bukan saat zona ditetapkan. Dari VEN 07:16 (8 km) dan VEN 11:23 (9 km), waktu penetapan sektor 9 km hanya bisa dipersempit ke antara dua jam itu.

Dalam 55 VAR di rentang itu ada 14 versi teks yang berbeda, sedangkan keadaan zonanya hanya enam. Sisanya beda penulisan: "1.Masyarakat" dan "1. Masyarakat", "isu-isu yan" dan "isu-isu yang", baris baru di tengah kalimat. Parser yang membaca teks harus tahan terhadap semua variasi ini, dan tetap bisa salah.

### 1.5 Akibatnya
Setiap aplikasi menulis parsernya sendiri, termasuk Jangkau (`backend/app/parser`). Parser yang berbeda bisa menghasilkan zona yang berbeda dari rekomendasi yang sama, dan masing-masing tampil di layar warga dengan nama PVMBG sebagai sumber. Jangkau mengurangi risiko ini dengan menandai hasil yang ragu sebagai `perlu_cek`, tidak menggambar zona yang ragu, dan meminta operator BPBD menyetujui zona sebelum dikirim. Namun itu tetap tafsiran pihak ketiga.

## 2. Usulan: pendamping terstruktur di samping teks resmi

### 2.1 Prinsip
1. **Teks tetap sumber kebenaran.** Pendamping terstruktur menyalin isi teks dalam bentuk yang bisa dibaca mesin. Bila keduanya berbeda, teks yang berlaku, dan aplikasi wajib menampilkan teks.
2. **Terbit bersama teks.** Pendamping ikut di setiap VAR dan VEN, dengan nomor laporan yang sama, sebagai kolom baru. Kolom lama tidak diubah, sehingga aplikasi yang sudah ada tidak rusak.
3. **Boleh bertahap.** Komponen yang belum bisa diisi boleh dikosongkan. Radius saja sudah berguna.
4. **Setiap komponen menunjuk butir teksnya.** Pembaca bisa mencocokkan bentuk di peta dengan kalimat asalnya.
5. **Hanya isi rekomendasi.** Tidak ada kolom untuk prakiraan, tingkat bahaya buatan, atau perintah evakuasi.

### 2.2 Kolom

| Kolom | Isi |
|---|---|
| `versi_skema` | Versi skema, agar skema bisa berkembang tanpa merusak pembaca lama |
| `kode_gunung` | Kode gunung seperti di `/api/v2/volcano/list` |
| `jenis_laporan`, `nomor_laporan` | VAR (noticenumber) atau VEN (id) tempat pendamping ini terbit |
| `nomor_penetapan` | Laporan yang pertama kali menetapkan zona ini. Sama di semua laporan selama zona tidak berubah |
| `berlaku_sejak` | Waktu zona ini mulai berlaku (ISO 8601 dengan zona waktu) |
| `menggantikan` | `nomor_penetapan` zona sebelumnya, atau `null` bila tidak ada |
| `pusat[]` | Titik acuan: `id`, `nama`, `lat`, `lon` (WGS84). Bisa lebih dari satu, misalnya dua kawah |
| `zona[]` | Komponen wilayah larangan. `tipe` salah satu dari `radius`, `sektor`, `koridor_sungai`; `butir` menunjuk nomor butir di teks |
| `kewaspadaan[]` | Sungai atau wilayah yang disebut untuk diwaspadai tanpa jarak. Tidak digambar sebagai zona |
| `teks_sha256` | Opsional. Sidik teks rekomendasi, untuk memastikan pendamping dan teks berasal dari laporan yang sama |

Komponen `zona`:
- **radius**: `pusat` (id), `radius_km`.
- **sektor**: `pusat`, `azimut_dari`, `azimut_sampai` (derajat dari utara sejati, searah jarum jam, rentang dibaca dari `azimut_dari` ke `azimut_sampai`), `jarak_km`, `arah_teks` (kata asli di teks).
- **koridor_sungai**: `pusat`, `sungai` (nama), `arah_teks`, `panjang_km` (jarak dari pusat), `cara_ukur` (`lurus` atau `menyusuri_alur`), `lebar_m` (lebar wilayah larangan penuh di dalam `panjang_km`, boleh `null`), `sempadan_m`, `sempadan_sampai_km`, `id_alur` (rujukan ke garis alur yang dikelola PVMBG).

### 2.3 Skema JSON

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "rekomendasi-terstruktur/0.1",
  "type": "object",
  "required": ["versi_skema", "kode_gunung", "jenis_laporan", "nomor_laporan",
               "nomor_penetapan", "berlaku_sejak", "menggantikan", "pusat", "zona"],
  "properties": {
    "versi_skema": {"const": "0.1"},
    "kode_gunung": {"type": "string", "pattern": "^[A-Z]{3}$"},
    "jenis_laporan": {"enum": ["VAR", "VEN"]},
    "nomor_laporan": {"type": "string"},
    "nomor_penetapan": {"type": "string"},
    "berlaku_sejak": {"type": ["string", "null"], "format": "date-time"},
    "menggantikan": {"type": ["string", "null"]},
    "teks_sha256": {"type": "string", "pattern": "^[0-9a-f]{64}$"},
    "pusat": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "object", "required": ["id", "nama", "lat", "lon"],
        "properties": {
          "id": {"type": "string"},
          "nama": {"type": "string"},
          "lat": {"type": "number", "minimum": -90, "maximum": 90},
          "lon": {"type": "number", "minimum": -180, "maximum": 180}
        }
      }
    },
    "zona": {
      "type": "array",
      "items": {
        "oneOf": [
          {"type": "object", "required": ["tipe", "butir", "pusat", "radius_km"],
           "properties": {"tipe": {"const": "radius"}, "butir": {"type": "integer"},
                          "pusat": {"type": "string"}, "radius_km": {"type": "number", "exclusiveMinimum": 0}}},
          {"type": "object", "required": ["tipe", "butir", "pusat", "azimut_dari", "azimut_sampai", "jarak_km"],
           "properties": {"tipe": {"const": "sektor"}, "butir": {"type": "integer"},
                          "pusat": {"type": "string"},
                          "azimut_dari": {"type": "number", "minimum": 0, "exclusiveMaximum": 360},
                          "azimut_sampai": {"type": "number", "minimum": 0, "exclusiveMaximum": 360},
                          "jarak_km": {"type": "number", "exclusiveMinimum": 0},
                          "arah_teks": {"type": "string"}}},
          {"type": "object", "required": ["tipe", "butir", "pusat", "sungai", "panjang_km"],
           "properties": {"tipe": {"const": "koridor_sungai"}, "butir": {"type": "integer"},
                          "pusat": {"type": "string"}, "sungai": {"type": "string"},
                          "arah_teks": {"type": "string"},
                          "panjang_km": {"type": "number", "exclusiveMinimum": 0},
                          "cara_ukur": {"enum": ["lurus", "menyusuri_alur"]},
                          "lebar_m": {"type": ["number", "null"]},
                          "sempadan_m": {"type": ["number", "null"]},
                          "sempadan_sampai_km": {"type": ["number", "null"]},
                          "id_alur": {"type": ["string", "null"]}}}
        ]
      }
    },
    "kewaspadaan": {
      "type": "array",
      "items": {
        "type": "object", "required": ["tipe", "butir"],
        "properties": {"tipe": {"enum": ["sungai"]}, "butir": {"type": "integer"},
                       "nama": {"type": "array", "items": {"type": "string"}},
                       "keterangan": {"type": "string"}}
      }
    }
  }
}
```

### 2.4 Contoh dari rekomendasi asli

Angka azimut dan arah di contoh ini adalah **penafsiran tim untuk ilustrasi**. Nilai yang sebenarnya hanya bisa diisi PVMBG. Koordinat pusat diambil dari API (`gunung_api.koordinat` di VAR, sama dengan `/api/v2/volcano/list`).

**Lewotobi Laki-laki, VEN 9 Nov 2024 11:23 WITA** ([halaman](https://magma.esdm.go.id/volcano/eruption-notice/de86a747-c68f-4c79-bd9d-dd6dbc6f312d/detail)). Teks butir 1: "tidak melakukan aktivitas apapun dalam radius 7 Km dari pusat erupsi G. Lewotobi Laki-laki, serta sektoral 9 km pada arah Barat Daya - Barat Laut."

```json
{
  "versi_skema": "0.1",
  "kode_gunung": "LWK",
  "jenis_laporan": "VEN",
  "nomor_laporan": "de86a747-c68f-4c79-bd9d-dd6dbc6f312d",
  "nomor_penetapan": "de86a747-c68f-4c79-bd9d-dd6dbc6f312d",
  "berlaku_sejak": "2024-11-09T11:23:00+08:00",
  "menggantikan": "202411071200",
  "pusat": [
    {"id": "P1", "nama": "pusat erupsi G. Lewotobi Laki-laki", "lat": -8.5389, "lon": 122.7682}
  ],
  "zona": [
    {"tipe": "radius", "butir": 1, "pusat": "P1", "radius_km": 7},
    {"tipe": "sektor", "butir": 1, "pusat": "P1", "azimut_dari": 225, "azimut_sampai": 315,
     "jarak_km": 9, "arah_teks": "Barat Daya - Barat Laut"}
  ],
  "kewaspadaan": [
    {"tipe": "sungai", "butir": 3, "nama": [],
     "keterangan": "sungai-sungai yang berhulu di puncak G. Lewotobi Laki-Laki"}
  ]
}
```
Catatan: berdasarkan fixture, VEN 11:23 adalah laporan pertama yang memuat sektor 9 km, dan VAR 202411071200 adalah laporan pertama yang memuat sektor 8 km. Penetapan resminya bisa berbeda; PVMBG yang tahu.

**Semeru, VEN 10 Des 2026 23:16 WIB** ([halaman](https://magma.esdm.go.id/volcano/eruption-notice/f072dec7-74be-4afb-bf92-9e4f7be11836/detail)). Teks lengkap di §1.3.

```json
{
  "versi_skema": "0.1",
  "kode_gunung": "SMR",
  "jenis_laporan": "VEN",
  "nomor_laporan": "f072dec7-74be-4afb-bf92-9e4f7be11836",
  "nomor_penetapan": "tidak diketahui dari fixture",
  "berlaku_sejak": null,
  "menggantikan": null,
  "pusat": [
    {"id": "P1", "nama": "puncak (pusat erupsi) Gunung Api Semeru", "lat": -8.108, "lon": 112.92}
  ],
  "zona": [
    {"tipe": "koridor_sungai", "butir": 1, "pusat": "P1", "sungai": "Besuk Kobokan",
     "arah_teks": "tenggara", "panjang_km": 13, "cara_ukur": "menyusuri_alur", "lebar_m": null,
     "sempadan_m": 500, "sempadan_sampai_km": 17, "id_alur": null},
    {"tipe": "radius", "butir": 2, "pusat": "P1", "radius_km": 5}
  ],
  "kewaspadaan": [
    {"tipe": "sungai", "butir": 3,
     "nama": ["Besuk Kobokan", "Besuk Bang", "Besuk Kembar", "Besuk Sat"],
     "keterangan": "termasuk sungai-sungai kecil yang merupakan anak sungai Besuk Kobokan"}
  ]
}
```
Catatan: teks yang sama dipakai di semua VAR 1 sampai 11 Des 2026 di fixture, jadi laporan penetapan dan waktu berlakunya tidak diketahui dari data kami. `cara_ukur`, `lebar_m`, dan `id_alur` adalah kolom yang justru tidak bisa diisi dari teks; contoh ini menunjukkan kenapa kolom itu perlu.

**Anak Krakatau, VAR 202609060000** ([halaman](https://magma.esdm.go.id/volcano/activity-report/bad852e3-5f8f-4103-8964-e758f5045936/detail)). Teks: "Masyarakat/pengunjung/wisatawan/pendaki tidak mendekati G. Anak Krakatau atau beraktivitas dalam radius 3 km dari kawah aktif."

```json
{
  "versi_skema": "0.1",
  "kode_gunung": "KRA",
  "jenis_laporan": "VAR",
  "nomor_laporan": "202609060000",
  "nomor_penetapan": "tidak diketahui dari fixture",
  "berlaku_sejak": null,
  "menggantikan": null,
  "pusat": [
    {"id": "P1", "nama": "kawah aktif G. Anak Krakatau", "lat": -6.102, "lon": 105.423}
  ],
  "zona": [
    {"tipe": "radius", "butir": 1, "pusat": "P1", "radius_km": 3}
  ]
}
```
Catatan: koordinat di atas adalah koordinat gunung dari API. Bila kawah aktif berada di titik lain, PVMBG cukup mengisi koordinat kawah. Pada 4 sampai 9 Sep 2026 teks ini sama di semua 30 VAR dan 18 VEN di fixture, sementara VEN dan VONA terus terbit. Dengan `nomor_penetapan` yang sama di setiap laporan, aplikasi langsung tahu bahwa zona tidak berubah, tanpa membandingkan teks.

### 2.5 Pemetaan ke CAP

MAGMA sudah menerbitkan pesan Common Alerting Protocol di `/api/public/cap/feed` dan `/api/public/cap/ven/:uuid` (lihat `docs/CATATAN_TIM.md`). Kami belum memeriksa isi elemen `<area>` di sana; Jangkau belum memanggil endpoint ini. Pemetaan berikut mengikuti standar OASIS CAP 1.2, apa pun isi `<area>` saat ini.

Dalam CAP 1.2, satu `<info>` boleh punya beberapa `<area>`. Setiap `<area>` wajib punya `<areaDesc>` dan boleh punya `<polygon>` (pasangan "lintang,bujur" WGS84 dipisah spasi, titik pertama sama dengan titik terakhir) dan `<circle>` ("lintang,bujur radius", radius dalam kilometer).

| Komponen pendamping | Elemen CAP |
|---|---|
| `radius` | `<circle>` dengan koordinat pusat dan `radius_km` |
| `sektor` | `<polygon>` berbentuk irisan: pusat, titik busur pada `jarak_km` dari `azimut_dari` sampai `azimut_sampai`, kembali ke pusat |
| `koridor_sungai` | `<polygon>` dari garis alur (`id_alur`) yang diberi lebar `lebar_m` sampai `panjang_km`, lalu `sempadan_m` sampai `sempadan_sampai_km`. Hanya bisa dibuat bila PVMBG menyediakan garis alurnya |
| `kewaspadaan` | Tidak menjadi bentuk. Tetap di `<instruction>` sebagai teks |
| teks rekomendasi | `<instruction>`, utuh tanpa diubah |
| `berlaku_sejak` | `<effective>` |
| `menggantikan` | `<msgType>Update</msgType>` dan `<references>` ke pesan zona sebelumnya |
| `nomor_penetapan`, butir teks | `<parameter>` dengan `<valueName>` yang disepakati PVMBG |

Contoh `<area>` untuk Lewotobi 9 Nov 2024 di atas. Titik busur dihitung tim dengan pyproj (geodesik WGS84), setiap 15 derajat dari azimut 225 sampai 315, pada jarak 9 km dari (-8.5389, 122.7682):

```xml
<area>
  <areaDesc>Radius 7 km dan sektor Barat Daya - Barat Laut 9 km dari pusat erupsi G. Lewotobi Laki-laki</areaDesc>
  <circle>-8.5389,122.7682 7</circle>
  <polygon>-8.5389,122.7682 -8.5964,122.7104 -8.5796,122.6974 -8.56,122.6892 -8.5389,122.6865 -8.5178,122.6892 -8.4982,122.6974 -8.4814,122.7104 -8.5389,122.7682</polygon>
</area>
```

Bila `<area>` sudah berisi bentuk, penerima CAP apa pun bisa menggambar zona yang sama tanpa parser, dan bentuk itu berasal dari PVMBG sendiri.

### 2.6 Keuntungan

**Untuk BPBD**
- Zona muncul di peta begitu laporan terbit, dengan nomor dan waktu berlaku yang jelas. Penyusunan daftar desa tidak lagi menunggu tafsiran manual.
- Perubahan zona terbaca langsung dari `menggantikan`, sehingga desa yang baru masuk zona bisa disorot tanpa membandingkan teks.
- Teks resmi tetap tampil di samping peta, jadi dasar keputusan di daerah tetap kalimat PVMBG.

**Untuk aplikasi pihak ketiga** (termasuk Jangkau)
- Tidak perlu parser teks yang rapuh. Semua aplikasi menggambar bentuk yang sama.
- Mengurangi risiko tafsiran pihak ketiga tampil seolah-olah informasi resmi, hal yang juga dilarang Peraturan MAGMA API Hackathon 2026 untuk status gunung api.
- Laporan yang tampak bertentangan (contoh VEN 4 Nov 2024 di §1.4) bisa diselesaikan dengan `nomor_penetapan` dan `berlaku_sejak`.

**Untuk PVMBG**
- Peta MAGMA sendiri bisa menggambar zona rekomendasi dari kolom yang sama.
- Pesan CAP berisi `<circle>` dan `<polygon>`, sehingga sistem penerima CAP bisa memilih wilayah tanpa membaca teks.
- Penulis laporan bisa melihat pratinjau zona di formulir sebelum terbit. Selisih antara teks dan bentuk terlihat sebelum laporan keluar.
- Riwayat zona per gunung tersimpan sebagai data yang bisa dicari, bukan hanya teks di arsip laporan.

## 3. Cara Jangkau dipakai dan dirawat PVMBG

### 3.1 Hak dan lisensi
- Sesuai Peraturan MAGMA API Hackathon 2026 Bagian 9, hak ekonomi atas kode, desain, dan dokumentasi Jangkau dialihkan kepada PVMBG – Badan Geologi – Kementerian ESDM. Hak moral tetap pada tim (lihat README).
- Semua komponen open source; daftar lengkap dengan versi dan lisensinya di [docs/KOMPONEN.md](KOMPONEN.md). Lapisan citra opsional di dasbor yang tidak open source atau berlisensi non-komersial (Sentinel-2 cloudless, Esri World Imagery, tombol Google Street View) bisa dihapus tanpa mengubah fitur inti; rinciannya di `web/dashboard/README.md`.
- Tidak ada layanan berbayar yang wajib. Peta dasar OpenFreeMap tanpa kunci API, notifikasi lewat Web Push standar dan ntfy yang bisa dipasang sendiri.

### 3.2 Kebutuhan hosting
- Satu server Linux untuk backend Python (FastAPI) dengan basis data SQLite, di belakang proksi HTTPS. Dasbor berupa berkas statis yang bisa disajikan server yang sama atau layanan hosting statis. Tidak perlu GPU dan tidak ada panggilan ke layanan AI.
- Beban ke API MAGMA tetap kecil: satu siklus per 180 detik, sekitar 1.550 panggilan per hari dengan batas keras 4.500, jeda 3 detik antarpanggilan, login dengan token yang dipakai ulang (README, bagian Pemanfaatan API MAGMA).
- Langkah pemasangan HTTPS disusun di [docs/DEPLOY.md](DEPLOY.md).
- Kami tidak mencantumkan angka biaya. Biaya bergantung pada apakah PVMBG memakai server yang sudah ada di lingkungan Badan Geologi atau ESDM, atau menyewa server awan; kebutuhan di atas termasuk kelas server kecil.

### 3.3 Siapa mengoperasikan apa
| Pihak | Peran |
|---|---|
| PVMBG (tim pengelola MAGMA) | Pemilik kode dan server, memegang kredensial API, membuat akun operator BPBD, memperbarui aplikasi |
| Operator BPBD kabupaten/kota | Masuk ke dasbor, memeriksa dan menyetujui zona, mengirim lembar, memantau konfirmasi, menambah kutipan resmi |
| BPBD bersama pemerintah desa | Memeriksa dan memperbarui data lokasi di wilayahnya (desa, pos, dermaga, tambang, objek wisata) beserta penanggung jawabnya |
| Penanggung jawab lokasi | Membuka lembar lewat tautan dan menekan Diterima. Tidak perlu akun |

### 3.4 Kenapa mudah dirawat
- Satu pintu ke API MAGMA (`backend/app/gateway/client.py`) dan satu lapisan adaptor (`gateway/adapter.py`). Bila format API berubah, hanya dua berkas ini yang disesuaikan.
- Mode replay memutar respons API asli dari `fixtures/`, sehingga perubahan bisa dicoba tanpa kredensial dan tanpa membebani API.
- Tes otomatis di CI pada setiap perubahan: lint, tes backend (118 tes pada 11 Des 2026, lihat `docs/KEAMANAN.md`), build dasbor, audit kerentanan, pemindaian rahasia. Termasuk tes kepatuhan: atribusi di setiap rute, tidak ada panggilan langsung ke MAGMA dari peramban, tidak ada kata terlarang di antarmuka.
- Kode, komentar, dan dokumentasi berbahasa Indonesia.
- Bila pendamping terstruktur di §2 terbit, parser cukup menjadi cadangan untuk laporan lama. Mesin zona sudah menerima pusat, radius, dan sektor dalam bentuk terstruktur.

### 3.5 Langkah adopsi bertahap
1. **Serah terima.** Repo dipindah ke organisasi PVMBG, kredensial diganti, tim PVMBG menjalankan mode replay dan meninjau `docs/KEAMANAN.md`.
2. **Uji internal.** Satu server di lingkungan PVMBG dengan mode live untuk beberapa gunung Level III, tanpa pengguna luar.
3. **Uji coba terbatas.** Satu atau dua BPBD kabupaten di sekitar gunung Level III. BPBD memeriksa data lokasi dan penanggung jawab, lalu mencoba alur kirim lembar dan Diterima dengan lokasi nyata.
4. **Pendamping terstruktur, mulai dari radius.** PVMBG mengisi `pusat`, `radius`, `nomor_penetapan`, dan `berlaku_sejak` untuk gunung Level III dan IV. Jangkau membaca kolom ini lebih dulu dan memakai parser hanya bila kolom kosong.
5. **Perluasan.** Sektor dan koridor sungai (setelah garis alur tersedia), `<area>` geometris di CAP, dan kabupaten lain sesuai kesiapan data lokasinya.

## 4. Batasan

- **Bukan prakiraan.** Jangkau dan usulan ini tidak memprakirakan erupsi, status, tingkat aktivitas, atau sebaran abu. VONA ditampilkan sebagai teks apa adanya.
- **Bukan KRB.** Zona di Jangkau dan di skema ini adalah wilayah yang disebut teks rekomendasi pada satu waktu, bukan Kawasan Rawan Bencana. Jangkau tidak membuat atau mendigitasi KRB.
- **Tidak menggantikan kewenangan.** Status, rekomendasi, dan isinya adalah kewenangan PVMBG. Keputusan evakuasi, penutupan jalur, atau pembatasan kegiatan adalah kewenangan Pemda, BPBD, dan pengelola kawasan. Jangkau hanya menyampaikan dan mencatat penerimaan.
- **Teks resmi berlaku.** Bila pendamping terstruktur, hasil parser, atau gambar zona berbeda dengan teks, teks yang berlaku.
- **Belum divalidasi dengan PVMBG dan BPBD.** Usulan ini disusun dari data API dan sumber publik, tanpa wawancara dengan penulis laporan PVMBG atau operator BPBD. Nama kolom, cara mengukur jarak sepanjang sungai, dan penulisan arah perlu disepakati bersama PVMBG.
