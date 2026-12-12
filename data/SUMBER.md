# Sumber data lokasi

Berkas `data/lokasi/{KODE}.geojson` dibangun oleh [`build.py`](build.py) untuk lima gunung demo: Awu (`AWU`), Lewotobi Laki-laki (`LWK`), Anak Krakatau (`KRA`), Dukono (`DUK`), dan Semeru (`SMR`). Backend membacanya di `backend/app/engine/irisan.py` untuk mengiris zona rekomendasi dengan desa dan lokasi lain. Untuk Semeru, `build.py` juga menulis `data/sungai/SMR.geojson`: alur sungai yang disebut rekomendasi, untuk koridor sempadan di mesin zona.

Tidak ada peta Kawasan Rawan Bencana yang didigitasi. Semua geometri berasal dari tiga sumber terbuka di bawah ini.

## Sumber

| Data | Berkas atau layanan | Diambil dari | Tanggal unduh (UTC) | Lisensi |
|---|---|---|---|---|
| Batas desa (admin 4) | `idn_admin_boundaries.gdb.zip` (COD-AB Indonesia, versi 01, 219 MB) | [HDX: Indonesia - Subnational Administrative Boundaries](https://data.humdata.org/dataset/cod-ab-idn) | 12 Des 2026 05.28 | [CC BY-IGO](https://creativecommons.org/licenses/by/3.0/igo/) |
| Perkiraan penduduk | `idn_pop_2025_CN_100m_R2025A_v1.tif` (WorldPop Global2 R2025A, tahun 2025, 100 m, constrained, 169 MB) | [data.worldpop.org](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IDN/v1/100m/constrained/) | 12 Des 2026 05.20 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Sekolah, faskes, jalur, pos, pelabuhan, tambang, wisata | Lima kueri Overpass API, radius 25 km dari puncak | [overpass-api.de](https://overpass-api.de/) | 12 Des 2026 05.47 sampai 06.00 (basis data OSM 05.43 sampai 05.56). Semeru diambil ulang 08.12 (basis 08.09) setelah kueri jalan setapak ditambah | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Alur sungai Semeru | Satu kueri Overpass: `waterway=river\|stream` dan jembatan bernama, radius 25 km dari puncak | [overpass-api.de](https://overpass-api.de/) | 12 Des 2026 08.13 (basis data OSM 08.11) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |

URL lengkap, waktu unduh, ukuran, dan sha256 setiap berkas tercatat di `data/raw/_unduh.json` saat `build.py` dijalankan, lalu disalin ke anggota `jangkau.sumber` di setiap GeoJSON. Teks kueri Overpass ada di fungsi `kueri_overpass()` dan `kueri_sungai()` di `build.py`.

## Atribusi

- Batas desa: Badan Pusat Statistik (BPS), disunting dan diterbitkan oleh OCHA Regional Office for Asia and the Pacific (ROAP) lewat Humanitarian Data Exchange. Lisensi CC BY-IGO.
- Penduduk: WorldPop (www.worldpop.org), School of Geography and Environmental Science, University of Southampton. Global2 R2025A, Indonesia, 2025, constrained, 100 m. Lisensi CC BY 4.0. DOI dataset dicantumkan di halaman WorldPop Hub.
- OSM: © kontributor OpenStreetMap, tersedia di bawah Open Database License (ODbL). Data turunan (berkas GeoJSON di folder ini) juga tunduk pada ODbL.

Kolom `sumber` di setiap fitur menyebut sumber dan lisensinya: `COD-AB BPS/OCHA (CC BY-IGO); penduduk WorldPop 2025 (CC BY 4.0)` untuk desa, `OSM (ODbL)` untuk lokasi lain.

## Cara kerja

1. **Desa.** Semua desa COD-AB yang bersinggungan dengan lingkaran 25 km dari puncak (koordinat dari `fixtures/volcano_list.json`, kolom `ga_lat_gapi` dan `ga_lon_gapi`) diambil utuh, tidak dipotong di garis 25 km. Dengan begitu angka penduduk berlaku untuk satu desa penuh, dan mesin irisan menandai desa yang hanya sebagian masuk zona sebagai "sebagian, perlu verifikasi". Lingkaran dan penyederhanaan batas (toleransi 10 m) dihitung dalam proyeksi azimuthal equidistant berpusat di puncak, sama dengan proyeksi mesin zona.
2. **Penduduk.** Jumlah nilai piksel WorldPop yang pusatnya jatuh di dalam batas desa (zonal sum). Desa yang lebih kecil dari satu piksel memakai kepadatan piksel tempatnya berada dikali luas desa. Angka ini perkiraan model, bukan data registrasi penduduk.
3. **OSM.** Tag yang diambil dan jenis lokasi yang dihasilkan:

   | Jenis | Tag OSM |
   |---|---|
   | `faskes` | `amenity=hospital`, `amenity=clinic`, `healthcare=hospital\|clinic\|centre` (puskesmas sering ditandai `healthcare=centre`) |
   | `sekolah` | `amenity=school` |
   | `pelabuhan` | `amenity=ferry_terminal`, `harbour=*`, `landuse=harbour`, `man_made=pier` yang bernama (dermaga) |
   | `pos` | `highway=trailhead`, `amenity=ranger_station`, `tourism=wilderness_hut`, perkemahan (`tourism=camp_site\|camp_pitch\|alpine_hut`) dalam 10 km dari puncak seperti Kalimati dan Ranu Kumbolo, dan objek bernama "Pos Pendakian", "Pos 1", "Pos Jaga", "Pos Pantau", "Basecamp", "Shelter" dan sejenisnya (tidak termasuk "Pos Polisi" atau "Pos Pengamatan Gunungapi") |
   | `jalur` | `highway=path` dengan `sac_scale`, relasi `route=hiking`, `highway=path\|footway\|track` yang namanya memuat "pendakian" atau "jalur", dan `highway=path\|footway` dalam 10 km dari puncak yang lewat paling jauh 150 m dari pos pendaki bernama |
   | `tambang` | `landuse=quarry` |
   | `wisata` | `tourism=*` kecuali perkemahan dekat puncak dan papan informasi (`tourism=information` tetap diambil bila `information=office` atau `visitor_centre`) |

   Satu objek hanya masuk satu jenis, dengan urutan prioritas seperti tabel di atas. Selain jalur, setiap objek disimpan sebagai satu titik (titik aslinya, atau titik di dalam area atau garisnya). Jalur dipotong di lingkaran 25 km dan disederhanakan (toleransi 5 m). Potongan jalur bernama sama digabung menjadi satu fitur. Potongan jalan setapak tanpa nama yang lebih pendek dari 500 m dibuang. Objek tanpa nama diberi label jenisnya, misalnya "Sekolah tanpa nama (OSM)" atau "Titik pandang tanpa nama (OSM)". Jalur pendakian tanpa nama diberi daftar pos yang dilewatinya, urut menurut arah garis, misalnya "Jalur pendakian tanpa nama (OSM): Kumbolo Camping Ground - Kalimati - Arcapada - Cemoro Tunggal - dekat puncak". Pos bernama umum ("Pos ...", "Base Camp ...", "Pondok pendaki ...") diberi nama desa tempatnya, misalnya "Base Camp Pendakian, desa Ranupane".
4. **ID.** Desa: `{KODE}-desa-{pcode}`, misalnya `KRA-desa-IDN.008.003.012.001`. OSM: `{KODE}-osm-{n|w|r}{id OSM}`, misalnya `LWK-osm-n11491627862`. Keduanya stabil selama sumbernya tidak berubah dan cocok dengan pola `POLA_ID` di `backend/app/api/umum.py`. Lokasi OSM juga membawa `kode_desa` (pcode desa tempatnya berada) dan `osm` (misalnya `node/123`). Desa juga membawa `kecamatan`, `kabupaten`, dan `provinsi` dari COD-AB. Sungai: `{KODE}-sungai-{nama}`, misalnya `SMR-sungai-besuk-kobokan`.
5. **Alur sungai.** Lihat bagian berikut.

## Alur sungai (`data/sungai/{KODE}.geojson`)

Rekomendasi Semeru menyebut koridor di sepanjang Besuk Kobokan (13 km dari puncak, lalu sempadan 500 m sampai 17 km) dan juga Besuk Bang, Besuk Kembar, dan Besuk Sat. Sungai itu tidak bernama "Besuk ..." di OSM, jadi `build.py` mengenalinya lewat jembatan bernama yang memotongnya (daftar `SUNGAI` di `build.py`):

1. Jangkar: way `waterway` yang dipotong jembatan "Besuk Kobo'an" (way 1466479774, di jalan `highway=trunk`) dan "Jembatan Gantung Gladak Perak" (way 1161996208). Di dekatnya ada dusun "Curahkobokan". Way ini bernama "Kali Rejati" di OSM.
2. Ke hulu: way yang ujung bawahnya berbagi titik dengan awal jangkar. Ke hilir: way yang titik awalnya paling dekat dengan ujung rantai, selama celahnya paling jauh 500 m.
3. Rantai dipotong di lingkaran 25 km, bukan di 17 km, dan disederhanakan (toleransi 5 m). Rekomendasi menyebut 17 km sebagai jangkauan potensi awan panas, bukan ujung sempadan; ujung sempadan diputuskan mesin zona. Arah garis mengikuti arah aliran di OSM, dari hulu ke hilir.

Hasil untuk Besuk Kobokan: 4 way (1009765181 tanpa nama, 1212099054 "Kali Rejati", 1212099053 "Sungai Regoyo", 1426167744 "Kali Rejati"), dari 2,6 km sampai 25 km dari puncak, arah tenggara, panjang 25,7 km. Ada satu celah pemetaan 418 m di sekitar 21,5 km.

Properti tiap fitur: `id`, `nama` (sama dengan nama di rekomendasi, tanpa awalan "Sungai" atau "Kali"), `disebut_sebagai`, `alias` (nama ruas di OSM), `sumber`, `osm` (daftar way, urut dari hulu), `jangkar` (jembatan yang dipakai), `hulu_km` dan `hilir_km` (jarak ujung garis ke puncak), `panjang_km`, `celah_terbesar_m`. Anggota `jangkau.tidak_ada_di_osm` mendaftar sungai yang disebut rekomendasi tetapi tidak bisa dikenali di OSM, masing-masing dengan `nama` dan `disebut_sebagai`.

`disebut_sebagai` adalah butir terkuat yang menyebut sungai itu di rekomendasi Semeru (`fixtures/semeru_des2026`): `larangan` untuk Besuk Kobokan (butir 1, tidak beraktivitas dan sempadan 500 m), `waspada` untuk Besuk Bang, Besuk Kembar, dan Besuk Sat (hanya butir 3, "Mewaspadai"). Mesin zona tidak boleh menjadikan sungai `waspada` sebagai zona larangan. Nilai ini mengikuti teks rekomendasi saat ini dan perlu diperbarui bila teksnya berubah.

Cek tambang terhadap garis tengah Besuk Kobokan (jarak poligon tambang di OSM, bukan titiknya):

| Tambang (way OSM) | Jarak dari puncak | Jarak ke garis tengah sungai | Di ruas sempadan 13 sampai 17 km? |
|---|---|---|---|
| 1210811212 | 15,2 sampai 15,6 km | 303 m | ya |
| 1210811214 | 15,6 sampai 16,1 km | 0 m (memotong garis) | ya |
| 1210811213 | 16,1 sampai 16,5 km | 104 m | ya |
| 1210811222 "Tambang Pasir" | 18,7 sampai 19,8 km | 351 m | tidak, lewat 17 km |
| 1210811211 | 19,7 sampai 20,6 km | 0 m (memotong garis) | tidak, lewat 17 km |
| 1276362247, 1276362248 | 11,3 sampai 11,6 km, arah selatan | 8,3 km | tidak, alur lain |

Jadi lima tambang ada di alur Besuk Kobokan, tiga di antaranya di ruas 13 sampai 17 km. Dua tambang kecil di selatan ada di alur lain yang tidak bernama di OSM. "Pos Pantau" (9,4 km, arah selatan, desa Pronojiwo) berjarak 6,7 km dari Besuk Kobokan.

## Hasil

Dibangun 12 Des 2026. Total kelima berkas lokasi ditambah `data/sungai/SMR.geojson` (7 KB) 1,3 MB.

| Gunung | Desa | Sekolah | Faskes | Jalur | Pos | Pelabuhan | Tambang | Wisata | Penduduk desa (perkiraan) | Ukuran |
|---|---|---|---|---|---|---|---|---|---|---|
| Awu (`AWU`) | 107 | 20 | 30 | 0 | 0 | 3 | 0 | 8 | 112.286 | 135 KB |
| Lewotobi Laki-laki (`LWK`) | 74 | 4 | 10 | 0 | 0 | 0 | 1 | 3 | 89.660 | 183 KB |
| Anak Krakatau (`KRA`) | 2 | 0 | 0 | 0 | 0 | 1 | 0 | 3 | 1.368 | 13 KB |
| Dukono (`DUK`) | 97 | 12 | 2 | 1 | 1 | 9 | 0 | 8 | 143.332 | 168 KB |
| Semeru (`SMR`) | 205 | 115 | 17 | 14 | 11 | 0 | 7 | 145 | 1.163.651 | 792 KB |

Penduduk desa adalah jumlah perkiraan WorldPop untuk seluruh desa yang bersinggungan dengan lingkaran 25 km, termasuk bagian desa di luar lingkaran.

Keterbatasan yang perlu diketahui:
- Kelengkapan OSM sangat berbeda antardaerah. Flores Timur (Lewotobi) hanya punya 4 sekolah dan 10 faskes di OSM dalam radius 25 km, jauh di bawah kenyataan. Lereng Semeru jauh lebih lengkap. Angka nol di tabel berarti tidak ada di OSM, bukan tidak ada di lapangan.
- Jalur pendakian utama Semeru masuk lewat aturan jalan setapak dekat pos: "Ranu Pane - Ranu Kumbolo" (way 1539445397, satu-satunya ruas yang bernama di OSM) dan ruas tanpa nama dari Kumbolo lewat Kalimati, Arcapada, dan Cemoro Tunggal sampai 180 m dari puncak (way 303716883). OSM tidak punya relasi `route=hiking` untuk Ranu Pani sampai Mahameru. Pos di sepanjang jalur: "Base Camp Pendakian, desa Ranupane", "Kumbolo Camping Ground", "Kalimati", "Arcapada", "Cemoro Tunggal", dan dua area kemah tanpa nama. Sepuluh jalur Semeru lain adalah jalan setapak bertanda `sac_scale` 14 sampai 20 km di utara puncak.
- Besuk Bang, Besuk Kembar, dan Besuk Sat tidak digambar. Di OSM tidak ada waterway, jembatan, atau objek lain yang memuat nama itu dalam radius 25 km. Lereng selatan dan timur Semeru punya ratusan `waterway=stream` tanpa nama, dan menebak alurnya dari arah saja berisiko memilih sungai yang salah.
- Besuk Kobokan di OSM baru dipetakan mulai 2,6 km dari puncak. Garisnya adalah garis tengah alur, sedangkan rekomendasi mengukur sempadan 500 m dari tepi sungai. Di hilir, alur lahar Besuk Kobokan lebarnya ratusan meter.
- Nama ruas hilir di OSM ("Kali Rejati", "Sungai Regoyo") disimpan apa adanya di `alias`, tanpa dicocokkan dengan sumber lain.
- Anak Krakatau hanya bersinggungan dengan dua desa: Tejang Pulau Sebesi dan Pulau Sertung (gugus Krakatau, perkiraan penduduk 1).
- Pcode COD-AB versi ini berformat `IDN.xxx.xxx.xxx.xxx`, bukan kode wilayah Kemendagri atau BPS 10 digit.

## Menjalankan ulang

```powershell
pip install -r data/requirements.txt
python data/build.py
```

Skrip mengunduh berkas yang belum ada ke `data/raw/` (diabaikan git, sekitar 390 MB), mengambil OSM lewat Overpass, lalu menulis ulang kelima GeoJSON lokasi dan `data/sungai/SMR.geojson`. `--tanpa-unduh` memakai berkas yang sudah ada saja, `--osm-ulang` mengambil OSM terbaru, `--kode SMR` membangun satu gunung. Skrip berhenti bila total keluaran melebihi 20 MB.

Karena OSM terus disunting, hasil kueri ulang bisa sedikit berbeda dari berkas yang di-commit. Waktu basis data OSM yang dipakai tercatat di `jangkau.sumber.osm.osm_base` di setiap GeoJSON.
