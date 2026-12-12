# Sumber data lokasi

Berkas `data/lokasi/{KODE}.geojson` dibangun oleh [`build.py`](build.py) untuk lima gunung demo: Awu (`AWU`), Lewotobi Laki-laki (`LWK`), Anak Krakatau (`KRA`), Dukono (`DUK`), dan Semeru (`SMR`). Backend membacanya di `backend/app/engine/irisan.py` untuk mengiris zona rekomendasi dengan desa dan lokasi lain.

Tidak ada peta Kawasan Rawan Bencana yang didigitasi. Semua geometri berasal dari tiga sumber terbuka di bawah ini.

## Sumber

| Data | Berkas atau layanan | Diambil dari | Tanggal unduh (UTC) | Lisensi |
|---|---|---|---|---|
| Batas desa (admin 4) | `idn_admin_boundaries.gdb.zip` (COD-AB Indonesia, versi 01, 219 MB) | [HDX: Indonesia - Subnational Administrative Boundaries](https://data.humdata.org/dataset/cod-ab-idn) | 12 Des 2026 05.28 | [CC BY-IGO](https://creativecommons.org/licenses/by/3.0/igo/) |
| Perkiraan penduduk | `idn_pop_2025_CN_100m_R2025A_v1.tif` (WorldPop Global2 R2025A, tahun 2025, 100 m, constrained, 169 MB) | [data.worldpop.org](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IDN/v1/100m/constrained/) | 12 Des 2026 05.20 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Sekolah, faskes, jalur, pos, pelabuhan, tambang, wisata | Lima kueri Overpass API, radius 25 km dari puncak | [overpass-api.de](https://overpass-api.de/) | 12 Des 2026 05.47 sampai 06.00 (basis data OSM 05.43 sampai 05.56) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |

URL lengkap, waktu unduh, ukuran, dan sha256 setiap berkas tercatat di `data/raw/_unduh.json` saat `build.py` dijalankan, lalu disalin ke anggota `jangkau.sumber` di setiap GeoJSON. Teks kueri Overpass ada di fungsi `kueri_overpass()` di `build.py`.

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
   | `pos` | `highway=trailhead`, `amenity=ranger_station`, `tourism=wilderness_hut`, dan objek bernama "Pos Pendakian", "Pos 1", "Pos Jaga", "Pos Pantau", "Basecamp", "Shelter" dan sejenisnya (tidak termasuk "Pos Polisi" atau "Pos Pengamatan Gunungapi") |
   | `jalur` | `highway=path` dengan `sac_scale`, relasi `route=hiking`, dan `highway=path\|footway\|track` yang namanya memuat "pendakian" atau "jalur" |
   | `tambang` | `landuse=quarry` |
   | `wisata` | `tourism=*` kecuali papan informasi (`tourism=information` tetap diambil bila `information=office` atau `visitor_centre`) |

   Satu objek hanya masuk satu jenis, dengan urutan prioritas seperti tabel di atas. Selain jalur, setiap objek disimpan sebagai satu titik (titik aslinya, atau titik di dalam area atau garisnya). Jalur dipotong di lingkaran 25 km dan disederhanakan (toleransi 5 m). Potongan jalur bernama sama digabung menjadi satu fitur. Potongan jalan setapak tanpa nama yang lebih pendek dari 500 m dibuang. Objek tanpa nama diberi label jenisnya, misalnya "Sekolah tanpa nama (OSM)" atau "Titik pandang tanpa nama (OSM)".
4. **ID.** Desa: `{KODE}-desa-{pcode}`, misalnya `KRA-desa-IDN.008.003.012.001`. OSM: `{KODE}-osm-{n|w|r}{id OSM}`, misalnya `LWK-osm-n11491627862`. Keduanya stabil selama sumbernya tidak berubah dan cocok dengan pola `POLA_ID` di `backend/app/api/umum.py`. Lokasi OSM juga membawa `kode_desa` (pcode desa tempatnya berada) dan `osm` (misalnya `node/123`). Desa juga membawa `kecamatan`, `kabupaten`, dan `provinsi` dari COD-AB.

## Hasil

Dibangun 12 Des 2026. Total kelima berkas 1,3 MB.

| Gunung | Desa | Sekolah | Faskes | Jalur | Pos | Pelabuhan | Tambang | Wisata | Penduduk desa (perkiraan) | Ukuran |
|---|---|---|---|---|---|---|---|---|---|---|
| Awu (`AWU`) | 107 | 20 | 30 | 0 | 0 | 3 | 0 | 8 | 112.286 | 135 KB |
| Lewotobi Laki-laki (`LWK`) | 74 | 4 | 10 | 0 | 0 | 0 | 1 | 3 | 89.660 | 183 KB |
| Anak Krakatau (`KRA`) | 2 | 0 | 0 | 0 | 0 | 1 | 0 | 3 | 1.368 | 13 KB |
| Dukono (`DUK`) | 97 | 12 | 2 | 1 | 1 | 9 | 0 | 8 | 143.332 | 168 KB |
| Semeru (`SMR`) | 205 | 115 | 17 | 10 | 5 | 0 | 7 | 151 | 1.163.651 | 785 KB |

Penduduk desa adalah jumlah perkiraan WorldPop untuk seluruh desa yang bersinggungan dengan lingkaran 25 km, termasuk bagian desa di luar lingkaran.

Keterbatasan yang perlu diketahui:
- Kelengkapan OSM sangat berbeda antardaerah. Flores Timur (Lewotobi) hanya punya 4 sekolah dan 10 faskes di OSM dalam radius 25 km, jauh di bawah kenyataan. Lereng Semeru jauh lebih lengkap. Angka nol di tabel berarti tidak ada di OSM, bukan tidak ada di lapangan.
- Jalur pendakian utama Semeru (Ranu Pani sampai Mahameru) tidak ikut, karena di OSM jalan setapaknya tidak bertanda `sac_scale` dan tidak bernama "jalur" atau "pendakian". Titik di sepanjang jalur itu tetap masuk: "Base Camp Pendakian" di Ranu Pani sebagai pos, "Kumbolo Camping Ground" dan "Kalimati" sebagai wisata. Sepuluh jalur Semeru yang ada adalah jalan setapak lain bertanda `sac_scale`.
- Anak Krakatau hanya bersinggungan dengan dua desa: Tejang Pulau Sebesi dan Pulau Sertung (gugus Krakatau, perkiraan penduduk 1).
- Pcode COD-AB versi ini berformat `IDN.xxx.xxx.xxx.xxx`, bukan kode wilayah Kemendagri atau BPS 10 digit.

## Menjalankan ulang

```powershell
pip install -r data/requirements.txt
python data/build.py
```

Skrip mengunduh berkas yang belum ada ke `data/raw/` (diabaikan git, sekitar 390 MB), mengambil OSM lewat Overpass, lalu menulis ulang kelima GeoJSON. `--tanpa-unduh` memakai berkas yang sudah ada saja, `--osm-ulang` mengambil OSM terbaru, `--kode SMR` membangun satu gunung. Skrip berhenti bila total keluaran melebihi 20 MB.

Karena OSM terus disunting, hasil kueri ulang bisa sedikit berbeda dari berkas yang di-commit. Waktu basis data OSM yang dipakai tercatat di `jangkau.sumber.osm.osm_base` di setiap GeoJSON.
