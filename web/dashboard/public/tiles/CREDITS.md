# Kredit basemap offline Merapi

Berkas `public/tiles/merapi.pmtiles` dan isi `public/peta/` (style `positron-offline.json`, font, sprite)
dibuat oleh `scripts/offline/build-pmtiles.mjs`. Jalankan ulang skrip itu untuk memperbarui.

## Sumber

- Tile vektor: [OpenFreeMap](https://openfreemap.org), skema [OpenMapTiles](https://openmaptiles.org),
  planet `20261122_124456_pt` (`https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf`).
- Tanggal unduh: 11 Desember 2026 (2026-12-11).
- BBox (WGS84): barat 110.35, selatan -7.63, timur 110.54, utara -7.46.
- Zoom: 0 sampai 14, 132 tile (z0: 1, z1: 1, z2: 1, z3: 1, z4: 1, z5: 1, z6: 1, z7: 1, z8: 1, z9: 2, z10: 2, z11: 4, z12: 9, z13: 25, z14: 81). Tile disimpan ulang sebagai gzip di PMTiles v3.
- Style: OpenFreeMap "positron" (https://tiles.openfreemap.org/styles/positron). Source selain
  `openmaptiles` dihapus (ne2_shaded) beserta layernya.
- Font (glyph pbf, rentang 0-255, 256-511, 8192-8447): Noto Sans Italic, Noto Sans Regular, Noto Sans Bold, dari tiles.openfreemap.org/fonts.
  Karakter di luar rentang itu (aksara non-Latin pada label dunia z rendah) digambar lokal oleh MapLibre.
- Sprite: `ofm` (https://tiles.openfreemap.org/sprites/ofm_f384/ofm).

## Lisensi

- Data peta: (c) OpenStreetMap contributors, lisensi Open Database License (ODbL) 1.0.
  https://www.openstreetmap.org/copyright
- Skema dan tile OpenMapTiles: (c) OpenMapTiles. Kode BSD 3-Clause, desain CC BY 4.0. Produk yang memakai
  peta turunan skema OpenMapTiles wajib menampilkan kredit "(c) OpenMapTiles" yang terlihat, dengan tautan
  ke https://openmaptiles.org.
- OpenFreeMap: proyek berlisensi MIT. Halaman Quick Start-nya memakai atribusi "OpenFreeMap (c) OpenMapTiles
  Data from OpenStreetMap"; atribusi yang sama dipasang di source style dan metadata PMTiles.
- Style positron: fork OpenFreeMap dari openmaptiles/positron-gl-style. Menurut LICENSE.md repo
  hyperknot/openfreemap-styles: kode BSD 3-Clause, desain CC BY 4.0 (atribusi desain cukup dapat diakses,
  misalnya lewat halaman tertaut).
- Font Noto Sans: SIL Open Font License 1.1.
- Sprite OpenFreeMap: ikon Maki (CC0 1.0) dan ikon panah kanan (domain publik), dirakit dengan spritezero-cli (ISC).

## Atribusi yang tampil di peta

```html
<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>
```
