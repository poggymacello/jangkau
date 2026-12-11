# Jangkau: dasbor BPBD dan lembar lokasi (prototipe)

Prototipe tampilan Jangkau dengan skenario **simulasi Gunung Merapi**. Posisi puncak, alur sungai, nama dan posisi lokasi berasal dari OpenStreetMap, dan teks rekomendasinya teks BPPTKG 2026. Yang rekaan: perubahan rekomendasi pukul 12:00 (Bedog, Krasak, Bebeng 5 → 7 km), jam terbit, penanggung jawab, dan semua status konfirmasi.

## Dibangun di atas

| Repo | Dipakai untuk | Lisensi |
|---|---|---|
| [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) | Rangka aplikasi: Vite, React, TanStack Router, sidebar, tabel data, komponen shadcn/ui | MIT, lihat `LICENSE.shadcn-admin` |
| [AnmolSaini16/mapcn](https://github.com/AnmolSaini16/mapcn) | Komponen peta MapLibre (`src/components/ui/map.tsx`) | MIT, lihat `LICENSE.mapcn` |
| [OpenFreeMap](https://openfreemap.org) | Peta dasar vektor tanpa API key | Data © OpenStreetMap, ODbL |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data) | Elevasi untuk relief, kontur, dan medan 3D | Lihat halaman registry |
| [maplibre-contour](https://github.com/onthegomap/maplibre-contour) | Garis kontur dibuat di browser dari elevasi | BSD-3-Clause |
| [Sentinel-2 cloudless 2023](https://s2maps.eu) oleh EOX | Citra satelit | CC BY-NC-SA 4.0, hanya untuk pemakaian non-komersial |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | Citra tajam (sub-meter) saat kamera dekat dan di pandangan dari lokasi | Atribusi wajib; untuk produksi perlu akun ArcGIS |
| [Google Maps Embed API](https://developers.google.com/maps/documentation/embed/get-started) + Street View metadata | Tombol "Foto jalan": foto 360° di dekat lokasi | Butuh API key (lihat di bawah). Embed dan metadata gratis |
| [Open-Meteo Elevation](https://open-meteo.com/en/docs/elevation-api) | Ketinggian lokasi dan puncak (Copernicus DEM 90 m) | CC BY 4.0 |
| [Poly Haven](https://polyhaven.com) | Model 3D pohon, semak, rumput, batu di `public/models/` (lihat `CREDITS.md` di sana) | CC0 |
| [three.js](https://threejs.org) | Menggambar model 3D di atas peta (dimuat hanya saat pandangan dari lokasi) | MIT |
| [pmtiles](https://github.com/protomaps/PMTiles) 4.5.0 | Membaca peta offline `public/tiles/merapi.pmtiles` | BSD-3-Clause |
| [idb-keyval](https://github.com/jakearchibald/idb-keyval) 6.3.0 | Antrean dan tiket di IndexedDB | Apache-2.0 |
| [uqr](https://github.com/unjs/uqr) 0.1.3 | QR check-out di tiket pendaki | MIT |
| [Workbox](https://github.com/GoogleChrome/workbox) 7.4.1 (core, precaching, routing, strategies, range-requests, cacheable-response, expiration, window, build) | Service worker: pra-simpan, cache peta, Background Sync | MIT |
| [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) 2.0.0 | Manifest dan pembuatan service worker saat build | MIT |
| Tile offline Merapi dari [OpenFreeMap](https://openfreemap.org), skema [OpenMapTiles](https://openmaptiles.org) | Peta dasar tanpa sinyal (4,9 MB), lihat `public/tiles/CREDITS.md` | Data ODbL (OpenStreetMap); skema BSD-3 / CC BY 4.0 |
| Noto Sans (glyph) dan sprite ofm (ikon Maki) | Label dan ikon peta offline di `public/peta/` | SIL OFL 1.1; CC0 1.0 |

Perubahan dari shadcn-admin: halaman demo (auth, chat, tasks, users, settings) dibuang. Tema diganti netral hangat; warna jenuh hanya untuk level gunung api dan status konfirmasi. Font default Manrope.
Perubahan dari mapcn: worker MapLibre dibundel lokal (tidak dari unpkg), peta dasar diganti OpenFreeMap.

### Lisensi yang perlu diputuskan

- **Sentinel-2 cloudless (s2maps)**: CC BY-NC-SA 4.0, tidak boleh untuk pemakaian komersial. Pengganti siap: gaya Peta/Kontur (OpenFreeMap) dan peta offline PMTiles. Hapus gaya Satelit bila Jangkau dipakai di luar lomba.
- **Esri World Imagery**: bukan sumber terbuka; untuk produksi perlu akun ArcGIS.
- **Google Maps Embed + Street View** ("Foto jalan"): layanan proprietary, **dipertahankan** (keputusan tim, 11 Des 2026). Dasar: Peraturan lomba Bab 10 angka 5 membolehkan layanan peta proprietary bila ada alternatif open source yang bisa dipasang sebagai pengganti. Fitur ini opsional: tanpa key tombolnya hilang dan peta utama tetap MapLibre + OpenFreeMap. Pengganti terbuka bila diminta panitia: Panoramax atau Mapillary.

### Audit dependensi

`pnpm audit --prod`: tidak ada kerentanan. `pnpm audit` (termasuk dev): 4 temuan moderat di `glob` dan `minimatch`, semuanya lewat `workbox-build` yang hanya jalan saat build di mesin pengembang, tidak ikut ke peramban. Tunggu rilis Workbox berikutnya.

## Layar

| Rute | Isi |
|---|---|
| `/` | Peta zona + panel operasi: berapa lokasi sudah menerima, siapa yang diam, kirim lembar. Gaya peta: Peta, Kontur, Satelit, plus tombol 3D |
| `/3d` | Medan 3D Merapi: citra satelit di atas elevasi, zona dan alur sungai menempel di lereng, kamera berputar pelan |
| `/3d?lokasi=<id>` | Pandangan dari lokasi: kamera turun ke ±8 m di atas lokasi dan menghadap puncak. Bangunan OSM, pohon, semak, rumput, dan batu (ilustrasi, bukan data tutupan lahan; batu dikumpulkan di alur lahar). Dibuka dari tombol "Lihat dari sini" di kartu lokasi |
| `/lokasi` | Tabel semua lokasi di zona, filter status/jenis, ekspor CSV |
| `/linimasa` | Urutan kejadian |
| `/lembar/:id` | Lembar HP untuk penanggung jawab lokasi. `?offline=1` untuk mode tanpa sinyal |
| `/pendaki` | Rombongan yang check-in di jalur: status, posisi terakhir, kontak, tandai turun, ekspor CSV untuk SAR |
| `/perangkat` | Node LoRa, gateway, pelacak (simulasi): detak, baterai, layar e-paper, sirene dengan konfirmasi |
| `/daftar/:trailId` | Form check-in pendaki (dibuka dari QR di pos), contoh `/daftar/selo` |
| `/tiket/:ticketId` | Tiket pendaki yang tetap terbuka tanpa sinyal. `?offline=1` untuk mode tanpa sinyal |

Rancangan modul pendaki, data pribadi, perangkat LoRa, offline-first, dan tiga skenario demo: [`docs/LORA_DAN_PENDAKI.md`](../../docs/LORA_DAN_PENDAKI.md).

Skenario "Data basi", tiga skenario pendaki/LoRa, peran demo (operator, petugas pos, tamu), dan tema gelap ada di kaki sidebar.

## Data Merapi

`src/features/jangkau/merapi-geo.ts` dibuat oleh skrip di `scripts/merapi/`, bukan diedit tangan:

1. `streams.ql` dan `pois.ql`: kueri Overpass untuk alur sungai dan tempat dalam radius 11 sampai 16 km dari puncak.
2. `prep.mjs`: menelusuri hulu tiap sungai lewat way OSM tak bernama (arah way = arah aliran), memotong alur sampai jarak maksimal di teks rekomendasi, lalu membuat zona = radius 3 km + koridor 1,2 km di kiri-kanan alur.
3. `rev.mjs`: nama desa dan kabupaten tiap lokasi dari Nominatim (1 permintaan per detik).
4. `emit.mjs`: menulis `merapi-geo.ts`.

Skrip butuh `@turf/turf` yang dipasang di folder terpisah. Batasan yang diketahui: hulu Kali Bedog tidak tersambung di OSM sehingga belum tergambar, dan Kali Woro (3 km) sudah tercakup radius 3 km.

`src/features/jangkau/site-views.ts` dibuat oleh `scripts/merapi/views.mjs`: ketinggian tiap lokasi dari Open-Meteo, dan foto Street View terdekat (radius 60, 150, lalu 350 m; foto lebih dari 400 m dari lokasi dibuang). File ini hanya menyimpan ID foto, tanpa API key. Jalankan ulang bila daftar lokasi berubah:

```bash
node scripts/merapi/views.mjs   # membaca VITE_GOOGLE_MAPS_KEY dari env atau .env.local
```

### API key Google Maps

Salin `.env.example` ke `.env.local` (tidak ikut git) dan isi `VITE_GOOGLE_MAPS_KEY`. Key ini ikut terbundel ke browser, jadi wajib dibatasi di Google Cloud Console:

- API: hanya Maps Embed API dan Street View Static API.
- HTTP referrer: domain deploy dan `http://localhost:5173/*`.

Tanpa key, tombol "Foto jalan" tidak muncul; fitur lain tetap jalan.

## Menjalankan

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # vite build lalu tsc -b, hasil di dist/
```

`pnpm-workspace.yaml` memakai `nodeLinker: hoisted` karena path folder kerja di Windows bisa melewati batas 260 karakter.

## Deploy

`dist/` adalah situs statis. Salin `vercel.json` ke `dist/` (rewrite SPA + header `noindex`), lalu deploy folder itu.

Service worker hanya aktif di hasil build (`pnpm build` lalu `pnpm preview`), tidak di `pnpm dev`.
