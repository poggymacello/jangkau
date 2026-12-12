# Laporan parser rekomendasi PVMBG

Dibuat oleh `python -m scripts.laporan_parser` (folder `backend`). Jangan disunting tangan;
ubah korpus atau parser lalu jalankan ulang skrip.

Setiap teks di korpus diberi label tangan (`harapan`): radius, pusat, semua sektor, sungai
(nama, jarak, sempadan), radius dari pusat lain, dan apakah teks itu seharusnya `perlu_cek`.
Sebuah teks dihitung **benar penuh** hanya bila semua bagian itu sama persis dengan label.

## Angka

### Korpus utama (`korpus/`)

- Jumlah teks: **50** (46 memuat jarak, 4 tanpa angka jarak).
  - Contoh respons resmi di dokumentasi API MAGMA dari panitia: 39
  - Respons API MAGMA v2: 11
- Terurai benar penuh (semua bagian sama dengan label): **50 (100%)**
- Belum benar tetapi tertahan `perlu_cek`: **0 (0%)**
- Salah (berbeda dari label dan lolos tanpa `perlu_cek`): **0 (0%)**
- Keluaran parser bertanda `perlu_cek` (termasuk yang benar karena memang tidak bisa digambar penuh): **24 (48%)**
- Bagian yang digambar (radius + sektor) sama dengan label: **50 dari 50**

### Uji terpisah (`korpus_uji/`)

- Jumlah teks: **28** (3 memuat jarak, 25 tanpa angka jarak).
  - Contoh respons resmi di dokumentasi API MAGMA dari panitia: 28
- Terurai benar penuh (semua bagian sama dengan label): **28 (100%)**
- Belum benar tetapi tertahan `perlu_cek`: **0 (0%)**
- Salah (berbeda dari label dan lolos tanpa `perlu_cek`): **0 (0%)**
- Keluaran parser bertanda `perlu_cek` (termasuk yang benar karena memang tidak bisa digambar penuh): **25 (89%)**
- Bagian yang digambar (radius + sektor) sama dengan label: **28 dari 28**

## Cara membaca angka ini (wajib dibaca)

- Aturan parser disusun sambil membaca teks korpus utama. Angka korpus utama adalah hasil
  pada data pengembangan, bukan perkiraan untuk teks baru.
- Korpus uji terpisah berisi teks dokumentasi API yang tidak dipakai saat menyusun aturan, dan
  labelnya ditulis sebelum parser dijalankan. Namun hampir semuanya tanpa angka jarak atau
  hanya radius sederhana. Pola sektor, rentang arah, sungai, dan sempadan hanya teruji pada
  korpus utama, jadi keandalan pola itu untuk teks baru belum terukur.
- Kata bilangan ("radius tiga kilometer") tidak muncul di satu pun teks nyata yang terkumpul;
  pola ini hanya diuji dengan kalimat buatan di `tests/test_parser.py`.
- Semua teks berasal dari VAR. Teks rekomendasi di VEN yang ada di fixture sama dengan teks VAR.

## Contoh gagal

Korpus utama:

Tidak ada teks yang keluarannya berbeda dari label.

Uji terpisah:

Tidak ada teks yang keluarannya berbeda dari label.

## Teks yang tidak bisa digambar penuh (keluaran `perlu_cek`, korpus utama)

Bagian yang yakin tetap digambar; sisanya tampil sebagai teks asli dan zona menunggu
persetujuan operator sebelum paket bisa dikirim.

| id | gunung | yang digambar | alasan `perlu_cek` |
|---|---|---|---|
| 10_LWK_202411020000 | Lewotobi Laki-laki | radius 3 km, sektor utara - timur laut 4 km, sektor timur laut 5 km | radius 3 km dari G. Lewotobi Perempuan tidak digambar (pusat lain) |
| 11_SMR_202612110000 | Semeru | radius 5 km | jarak 17 km adalah jangkauan potensi, bukan batas larangan (tidak digambar); alur sungai disebut, cocokkan gambar zona dengan teks: Besuk Kobokan, Besuk Bang, Besuk Kembar, Besuk Sat |
| 13_CER_202612042400 | Ciremai | tidak ada | tidak ada radius atau sektor yang bisa digambar |
| 14_LOK_202612042400 | Lokon | radius 1.5 km | pusat radius adalah Kawah Tompaluan; pastikan sama dengan koordinat gunung |
| 19_SAN_202612042400 | Sangeangapi | radius 3 km, sektor timur - tenggara 6.5 km | batas 'sampai garis pantai' tidak dipetakan |
| 21_BAT_202612042400 | Batur | tidak ada | tidak ada radius atau sektor yang bisa digambar |
| 22_PAP_202612042400 | Papandayan | radius 0.5 km | radius berlaku dari beberapa kawah; koordinat tiap kawah belum dipetakan |
| 24_IJE_202612042400 | Ijen | radius 0.5 km | alur sungai disebut, cocokkan gambar zona dengan teks: Banyupait-Banyuputih |
| 27_TAR_202512212400 | Batutara | tidak ada | tidak ada radius atau sektor yang bisa digambar |
| 29_HOB_202508052400 | Hobal | tidak ada | tidak ada radius atau sektor yang bisa digambar |
| 30_KER_202612042400 | Kerinci | radius 3 km | teks merujuk kawasan rawan bencana resmi; Jangkau tidak menggambarnya |
| 32_KRA_202612042400 | Anak Krakatau | radius 2 km | radius 1 km dari pulau baru tidak digambar (pusat lain) |
| 37_KAR_202612042400 | Karangetang | radius 1.5 km, sektor selatan - barat daya 2.5 km | radius berlaku dari beberapa kawah; koordinat tiap kawah belum dipetakan |
| 38_TAM_202612042400 | Tambora | radius 3 km | kerucut parasit yang disebut tidak dipetakan |
| 39_SOP_202612042400 | Soputan | radius 1.5 km, sektor barat - barat laut 2.5 km | alur sungai disebut, cocokkan gambar zona dengan teks: Ranowangko, Lawian, Popang, Londola Kelewahu |
| 40_SIN_202612042400 | Sinabung | radius 3 km, sektor selatan - timur 4 km | larangan di desa yang sudah direlokasi tidak dipetakan |
| 41_DIE_202612042400 | Dieng | radius 0.2 km | pusat radius adalah Kawah Sileri; pastikan sama dengan koordinat gunung; Kawah Timbang disebut tetapi tidak dipetakan |
| 43_RIN_202612042400 | Rinjani | tidak ada | radius 1,5 km dari G. Barujari tidak digambar (pusat lain); tidak ada radius atau sektor yang bisa digambar |
| 44_SAL_202612042400 | Salak | radius 0.5 km | radius berlaku dari beberapa kawah; koordinat tiap kawah belum dipetakan |
| 45_LWK_202612042400 | Lewotobi Laki-laki | radius 4 km | daerah yang disebut namanya tidak dipetakan |
| 46_MER_202612050600 | Merapi | radius 3 km | alur sungai disebut, cocokkan gambar zona dengan teks: Boyong, Bedog, Krasak, Bebeng, Woro, Gendol |
| 47_TAL_202612042400 | Talang | radius 0.5 km | radius berlaku dari beberapa kawah; koordinat tiap kawah belum dipetakan |
| 48_SOR_202612042400 | Sorikmarapi | radius 1.5 km | Kawah Sibangor Tonga disebut tetapi tidak dipetakan; Kawah Sibangor Julu disebut tetapi tidak dipetakan |
| 50_KRA_202611261200 | Anak Krakatau | radius 5 km | radius 1 km dari pulau baru tidak digambar (pusat lain) |

## Batas yang diketahui

- Parser hanya mengurai nama, jarak, dan sempadan sungai. Koridornya digambar engine bila
  `data/sungai/{KODE}.geojson` ada (saat ini Besuk Kobokan, Semeru); lebar koridor di dalam
  jarak, ujung sempadan, dan pengukuran dari garis tengah alur dicatat di `alasan_cek`. Sungai
  tanpa jarak (mis. butir "Mewaspadai") tidak digambar. Arah sektor yang menyertai sungai
  (mis. "sektor tenggara di sepanjang Besuk Kobokan") tidak disimpan.
- Kawah bernama dianggap sama dengan koordinat gunung hanya untuk Malupang Warirang (Dukono)
  dan Verbeek (Marapi). Kawah bernama lain selalu `perlu_cek`.
- Gunung pemilik rekomendasi ditebak dari nama "G. ..." yang paling sering muncul. Teks yang
  lebih sering menyebut gunung lain bisa salah menentukan pusat lain.
- Jangkauan potensi ("berpotensi terlanda ... hingga jarak 17 km") dikenali dan dicatat sebagai
  jangkauan potensi, bukan batas larangan; tidak diubah menjadi zona.
- Angka seperti "1.500 meter" dianggap ambigu (ribuan atau desimal) dan tidak ditebak.
