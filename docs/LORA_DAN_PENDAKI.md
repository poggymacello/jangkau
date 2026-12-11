# Modul pendaki dan lapisan LoRa

Status: **prototipe, semua data rekaan, perangkat LoRa disimulasikan.** Tidak ada backend, tidak ada perangkat keras, tidak ada SMS atau push notification. Kode ada di `web/dashboard/src/features/jangkau/lapangan/` dan `.../offline/`.

## Batas yang tidak boleh dilanggar

- Tidak ada deteksi orang secara pasif. Pendaki hanya tercatat kalau mendaftar sendiri lewat QR di pos.
- Tidak ada pemodelan bahaya sendiri. Zona tetap turunan teks rekomendasi resmi, garis putus-putus, berlabel "zona turunan dari teks rekomendasi".
- Tidak ada sirene otomatis. Sirene hanya dari operator, lewat dialog konfirmasi, alasan wajib, tercatat di linimasa.
- Tidak ada kata "aman", "zona aman", "di luar bahaya", "tidak terdampak", "dijamin", "pasti". Layar pendaki tidak pernah menyimpulkan seseorang di luar zona.
- Setiap layar bahaya memuat satu baris: "Sumber: MAGMA Indonesia, PVMBG", jam terbit di MAGMA, jam dicek Jangkau (atau umur data di HP), dan "Bukan kanal peringatan resmi PVMBG". Keempatnya wajib menurut Peraturan MAGMA API Hack 2026 Bab 8 angka 1.

## Layar

| Rute | Untuk | Isi |
|---|---|---|
| `/pendaki` | Operator BPBD, petugas pos | Ringkasan, tabel rombongan dengan chip status, rincian, Catat kontak (catatan wajib), Tandai sudah turun, Ekspor CSV untuk SAR, status kiriman per pendaki |
| `/perangkat` | Operator | Tabel node, gateway, pelacak dengan detak; node offline merah dan masuk linimasa; layar e-paper; tombol sirene dengan konfirmasi |
| `/daftar/:trailId` | Pendaki | Form check-in. Persetujuan lokasi tidak dicentang secara bawaan |
| `/tiket/:ticketId` | Pendaki | Tiket yang tetap terbuka tanpa sinyal: peta offline, teks resmi, umur data, antrean lokasi, QR check-out |
| `/`, `/3d` | Operator | Tombol "Pendaki & perangkat": jalur, rombongan (warna sesuai umur posisi), node LoRa, perkiraan jangkauan putus-putus |

Perubahan di layar lama: kolom dan filter Kanal di `/lokasi` (Web, Tombol LoRa, Telepon), catatan "Konfirmasi juga bisa lewat tombol di perangkat pos" di `/lembar`, ikon jenis kejadian baru di `/linimasa`.

## Data pribadi (UU 27/2022)

- Yang dicatat hanya: nama ketua, jumlah orang, nomor HP ketua, kontak darurat, rencana jam turun, nomor pelacak (opsional). Tidak ada NIK, alamat, atau foto.
- Persetujuan berbagi lokasi terpisah dan tidak dicentang secara bawaan. Tanpa persetujuan, pendaftaran tetap berlaku dan GPS tidak dipakai.
- Nomor HP disamarkan di daftar (`0812••••321`). Nomor lengkap hanya di rincian, dan hanya untuk peran operator.
- URL tidak memuat data pribadi. ID tiket 16 karakter acak dari `crypto.getRandomValues`.
- Retensi: semua data rombongan dihapus otomatis 7 hari setelah turun. Di prototipe, penghapusan disimulasikan saat aplikasi dibuka dan dicatat di linimasa ("1 tiket pendaki dihapus otomatis").
- Ekspor CSV untuk SAR hanya untuk operator.

## Peran (tiruan)

| Peran | Boleh |
|---|---|
| Operator Pusdalops BPBD | Semua: sirene, tandai turun, catat kontak, ekspor, lihat nomor lengkap |
| Petugas pos | Sirene, tandai turun, catat kontak |
| Tamu | Hanya melihat |

Ganti peran lewat menu Skenario demo di kaki sidebar. Pemeriksaan `can(role, action)` ada di store dan dipanggil lagi di dalam setiap aksi, bukan hanya di tombol. Di produksi, peran harus berasal dari sesi yang diautentikasi di backend.

## Rancangan perangkat LoRa (belum dibangun)

| Perangkat | Letak | Kemampuan |
|---|---|---|
| Gateway | Basecamp (ada listrik dan internet) | Meneruskan paket LoRa ke backend Jangkau |
| Node pos | Pos jalur (Pos Bayangan, Camp Yoyok, Pasar Bubrah) | Layar e-paper, tombol konfirmasi, sirene (opsional) |
| Pelacak | Dipinjamkan di basecamp, ditautkan ke tiket lewat nomor stiker (T-07) | GPS, kirim posisi berkala |

- Firmware: [Meshtastic](https://meshtastic.org) (GPL-3.0). Firmware berjalan di perangkat, tidak dicampur ke kode Jangkau, jadi lisensi kode Jangkau tidak terpengaruh.
- Jembatan ke backend: modul MQTT Meshtastic di gateway ke broker milik tim, atau koneksi serial/USB ke komputer basecamp. Kredensial MQTT hanya di backend (environment variable), tidak di aplikasi peramban.
- Frekuensi: pita AS923, 920 sampai 923 MHz, sesuai pita LPWA di Indonesia. Cek ulang aturan SDPPI terbaru dan sertifikasi perangkat sebelum membeli.
- Jangkauan di peta (lingkaran 4 km) hanya perkiraan, bukan hasil pengukuran. Lereng dan lembah bisa memutus sinyal; perlu survei lapangan.
- Pelacak dipakai untuk pelacakan terus-menerus. HP tidak bisa diandalkan: peramban hanya merekam lokasi saat halaman tiket terbuka.

### Antarmuka di kode

`lapangan/lora-bridge.ts`:

```ts
interface LoraBridge {
  onHeartbeat(cb: (h: Heartbeat) => void): () => void
  onPosition(cb: (p: Position) => void): () => void
  onAck(cb: (a: { siteId: string; nodeId: string; at: number }) => void): () => void
  sendDisplay(nodeId: string, payload: DisplayPayload): Promise<void>
  triggerSiren(nodeId: string, by: string, reason: string): Promise<void>
}
```

`MockLoraBridge` mengirim detak dan posisi pelacak tiap 15 detik dan bisa "membisukan" perangkat untuk skenario. Untuk perangkat sungguhan, buat implementasi lain (misalnya `MqttLoraBridge` di backend yang meneruskan lewat SSE/WebSocket) tanpa mengubah layar.

### Isi layar e-paper

| Field | Contoh |
|---|---|
| `volcano` | GUNUNG MERAPI |
| `level` | Level III (Siaga) |
| `line` | Kalimat pertama teks rekomendasi, apa adanya |
| `publishedAt` | Terbit MAGMA 11 Des 2026 12:00 WIB |
| `checkedAt` | Dicek 12:06 |
| `source` | Sumber: MAGMA Indonesia, PVMBG |
| `disclaimer` | Bukan kanal peringatan resmi PVMBG |
| `hint` | Tekan untuk konfirmasi |

Satu paket Meshtastic memuat sekitar 230 byte, jadi `line` mungkin perlu dikirim dalam beberapa paket. Teks tidak boleh diringkas ulang.

### Ambang detak

| Jenis | Terlambat | Offline |
|---|---|---|
| Pelacak | 10 menit | 30 menit |
| Node pos, gateway | 15 menit | 30 menit |

Posisi pendaki: segar sampai 15 menit, menua 15 sampai 30 menit, basi lebih dari 30 menit.

## Offline-first

- PWA dengan `vite-plugin-pwa` (strategi injectManifest) dan Workbox. Cangkang aplikasi dan semua potongan rute dipra-simpan, termasuk worker MapLibre (`.mjs`).
- Peta offline: `public/tiles/merapi.pmtiles` (4,9 MB, zoom 0 sampai 14) plus style, font, sprite di `public/peta/` (1,1 MB). Disimpan ke cache `jk-peta` saat check-in. Medan 3D tetap butuh sinyal.
- Antrean (check-in, posisi, check-out, konfirmasi lembar) disimpan di IndexedDB, tidak di localStorage. Setiap item menyimpan `recordedAt`; server tiruan menambahkan `receivedAt`, sehingga posisi yang tertunda ditandai "tertunda, sampai HH:MM".
- Antrean dikirim saat event `online`, saat aplikasi dibuka, lewat tombol Kirim, dan lewat Background Sync (`jangkau-kirim`) bila peramban mendukung.
- Buletin `/data/buletin.json` network-first. Bila dijawab dari salinan, service worker menandainya (`x-jangkau-cache`) supaya umur data di HP tidak di-reset.
- GPS hanya setelah persetujuan, sekitar tiap 5 menit dan saat tombol "Kirim lokasi sekarang", berhenti setelah check-out. Bila HP jauh dari jalur (misalnya saat demo di kota), peta memakai posisi simulasi dan lokasi asli tidak disimpan.

## Skenario demo

Ditandai "Simulasi" di peta dan di kartu buletin. Jalankan dari menu Skenario demo di kaki sidebar.

1. **Erupsi tanpa perubahan status.** Laporan erupsi masuk, Level III tetap. Kiriman ke dua pos jalur dan semua rombongan di jalur, layar node pos diperbarui, buletin muncul di tiket pendaki.
2. **Pos tanpa sinyal.** Camp Yoyok tidak bisa membuka lembar web, petugas menekan tombol di node LoRa. Status di `/lokasi` berubah menjadi Diterima lewat "Tombol LoRa".
3. **Pelacak hilang sinyal.** Pelacak T-11 berhenti mengirim. Dalam sekitar 30 detik posisi rombongan Wulan menjadi basi dan pelacak menjadi offline, keduanya masuk linimasa.

Catatan: keadaan dasbor disimpan di memori. Memuat ulang halaman mengembalikan skenario ke awal; check-in dan konfirmasi dari HP tetap ada karena disimpan di IndexedDB.

## Di luar lingkup prototipe

Backend sungguhan, panggilan API MAGMA dari modul ini, perangkat keras, SMS, FCM atau push notification lain, WhatsApp API, deteksi pasif.

## Komponen baru

| Paket | Versi | Sumber | Lisensi |
|---|---|---|---|
| pmtiles | 4.5.0 | https://github.com/protomaps/PMTiles | BSD-3-Clause |
| idb-keyval | 6.3.0 | https://github.com/jakearchibald/idb-keyval | Apache-2.0 |
| uqr | 0.1.3 | https://github.com/unjs/uqr | MIT |
| workbox-core, -precaching, -routing, -strategies, -range-requests, -cacheable-response, -expiration, -window | 7.4.1 | https://github.com/GoogleChrome/workbox | MIT |
| vite-plugin-pwa (dev) | 2.0.0 | https://github.com/vite-pwa/vite-plugin-pwa | MIT |
| workbox-build (dev) | 7.4.1 | https://github.com/GoogleChrome/workbox | MIT |
| Tile offline Merapi | planet 2026-11-22 | OpenFreeMap, skema OpenMapTiles | Data ODbL (OpenStreetMap), skema BSD-3 / CC BY 4.0 |
| Noto Sans (glyph) | | tiles.openfreemap.org | SIL OFL 1.1 |
| Sprite ofm (ikon Maki) | | tiles.openfreemap.org | CC0 1.0 |
| Meshtastic (rencana, firmware perangkat) | | https://github.com/meshtastic/firmware | GPL-3.0 |

Rincian sumber tile offline ada di `web/dashboard/public/tiles/CREDITS.md`.
