# Jangkau design system v0.1

Token, komponen CSS, dan aturan tampilan untuk empat permukaan Jangkau:

1. Dasbor BPBD (desktop)
2. Lembar HP penanggung jawab lokasi (PWA, bisa offline)
3. Halaman info publik lewat QR (statis, harus jalan di 2G tanpa JavaScript)
4. Lembar PDF satu halaman (WeasyPrint atau Gotenberg)

Dasar aturannya: `04_UI_AND_APP_FLOW.md` di handover (ground truth), aturan lomba MAGMA API Hack 2026, dan referensi UI di `referensi-ui-jangkau.md`.

Lihat semua komponen di `index.html` (buka langsung di browser, tidak perlu server). Contoh layar lengkap ada di `../prototype/`.

## Isi folder

| File | Fungsi |
|---|---|
| `tokens.json` | Sumber tunggal semua token: warna primitif, warna per tema, skala, gaya peta, daftar pasangan kontras yang dicek |
| `tokens.mjs` | Skrip Node tanpa dependensi. Membangkitkan `tokens.css` dan mengecek kontras WCAG |
| `tokens.css` | Hasil bangkitan. Jangan diedit langsung |
| `components.css` | Semua komponen, prefix `jk-` |
| `index.html` | Katalog komponen, dengan tombol tema terang dan gelap |

## Cara pakai

```html
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="components.css">
<body class="jk-app">
```

Tema terang adalah bawaan. Untuk tema gelap, pasang `data-theme="dark"` di `<html>` atau di kontainer mana pun. Tema dipilih oleh JavaScript aplikasi, tidak otomatis dari setelan perangkat, supaya operator yang memilih. Halaman QR dan PDF selalu terang.

Mengubah token:

```
node tokens.mjs          # bangkitkan tokens.css lalu cek kontras
node tokens.mjs check    # hanya cek kontras, exit 1 kalau ada yang gagal
```

Saat ini 48 pasangan dicek di dua tema (96 cek), semuanya lolos. Tambahkan pasangan baru ke `checks.pairs` di `tokens.json` setiap kali menambah warna teks atau garis.

## Prinsip

1. **Resmi dulu.** Status dan teks MAGMA tampil apa adanya, selalu lebih dulu daripada olahan Jangkau. Jangkau tidak meramal dan tidak menggambar sebaran abu sendiri.
2. **Warna tidak pernah sendirian.** Setiap status punya teks, dan sebagian besar juga ikon atau bentuk. Tetap terbaca oleh orang buta warna dan di cetakan hitam putih.
3. **Turunan berbeda dari resmi.** Zona hasil olahan teks digambar putus-putus dan diberi label. KRB resmi digambar solid dengan warna sumbernya.
4. **Umur data selalu terlihat.** Waktu terbit di MAGMA dan waktu dicek Jangkau ada di setiap layar. Data basi diberi garis diagonal dan tombol kirim disembunyikan.
5. **Tenang dan padat.** Warna kuat hanya untuk level gunung dan hal yang butuh tindakan. Sisanya abu-abu.
6. **Ringan.** Tanpa unduhan font, ikon digambar sendiri, komponen inti tanpa JavaScript.

## Teks wajib

Teks ini dari handover dan aturan lomba. Jangan diubah, disingkat, atau diterjemahkan.

| Di mana | Teks |
|---|---|
| Setiap tampilan | `Sumber: MAGMA Indonesia, PVMBG` |
| Setiap tampilan | `Terbit di MAGMA: <tanggal jam WIB>` |
| Setiap tampilan | `Dicek Jangkau: X menit lalu` |
| Setiap tampilan | `Jangkau bukan kanal peringatan resmi PVMBG.` |
| Data basi | `DATA MUNGKIN BASI` |
| Zona olahan | `zona turunan dari teks rekomendasi` |
| Zona dicek manusia | `dikonfirmasi operator <nama>` |
| Parser | `Terurai: radius 3 km`, `Perlu dicek operator` |
| Linimasa | `status tidak berubah` |
| Replay | `Replay, data historis` |
| Progres | `23 dari 31 lokasi sudah menerima` |
| Lembar HP | `LOKASI ANDA DI DALAM ZONA` (varian abu-abu: di luar zona) |
| Lembar HP | `SAYA SUDAH MENERIMA`, lalu `Diterima 10:14 WIB` |
| Lembar HP offline | `Konfirmasi tersimpan, akan terkirim saat ada sinyal` |
| Lembar HP | `Data di HP ini: 14 mnt lalu` |
| PDF | `Dokumen ini dihasilkan Jangkau dari data MAGMA Indonesia, PVMBG.` |

Tidak ada logo PVMBG, Badan Geologi, atau ESDM di mana pun.

## Warna

Semua warna lewat variabel `--jk-*`. Komponen tidak memakai hex langsung.

**Level MAGMA.** Isi memakai warna resmi, teks di atasnya hitam (Waspada, Siaga) atau putih (Normal, Awas), semuanya lolos 4,5:1. Tepi (`level-N-edge`) dipakai untuk garis dan bentuk kecil di peta supaya lolos 3:1 terhadap latar.

| Level | Isi | Teks | Tepi terang | Tepi gelap |
|---|---|---|---|---|
| I Normal | `#1E7A3C` | putih | sama dengan isi | `#5BB374` |
| II Waspada | `#F5C518` | `#14181E` | `#9A7400` | sama dengan isi |
| III Siaga | `#F08A1C` | `#14181E` | `#A85400` | sama dengan isi |
| IV Awas | `#C4152B` | putih | sama dengan isi | `#E8505F` |
| Belum terbaca | abu-abu, tepi putus-putus | | | |

**Nada status.** Kuning, oranye, merah tua, dan hijau dipakai oleh level, jadi status Jangkau memakai warna lain supaya tidak tertukar dengan level:

| Nada | Dipakai untuk |
|---|---|
| `neutral` | Status biasa, telepon, "status tidak berubah", posisi masih di dalam zona |
| `info` (biru) | Terkirim, parser berhasil, lembar diganti |
| `success` (hijau kebiruan) | Diterima, dikonfirmasi operator |
| `danger` (merah bata) | Tidak merespons, dieskalasi, perlu dicek operator |
| `attention` (ungu) | Baru masuk zona. Ungu tidak dipakai di mana pun selain ini, jadi lokasi baru langsung terlihat di peta |

## Komponen

Contoh HTML lengkap ada di `index.html`. Ringkasan:

| Komponen | Kelas | Catatan |
|---|---|---|
| Level | `jk-level jk-level--{0-4}` + `--sm/--lg/--xl` | Isi dua bagian: `__num` (angka Romawi, beri `<span class="jk-sr">Level </span>`) dan `__name` |
| VONA | `jk-vona jk-vona--{green,yellow,orange,red}` | Teks selalu diawali "VONA" |
| Tag | `jk-tag` + nada + gaya (`--solid`, `--outline`, `--dashed`) + `--caps`, `--sm`, `--wrap` | Dasar semua status |
| Atribusi | `jk-attribution` + `--bar` atau `--stack` | Anak: `__source`, waktu terbit, waktu cek, `__disclaimer` |
| Umur data | `jk-fresh` + `--aging` / `--stale` | Batas menit diatur backend |
| Banner | `jk-banner` + `--stale/--replay/--info/--attention/--danger/--success` | Anak: ikon, `__body` dengan `__title`, `__action` |
| Data basi | `jk-stale` | Garis diagonal. Pasang di header atau kontainer |
| Teks resmi | `jk-official` | `__label`, `__text` (menjaga baris asli), `__meta`. Isi apa adanya |
| Tombol | `jk-btn` + `--primary/--danger/--ghost` + `--sm/--lg/--block` | |
| Tombol diterima | `jk-ack` + `data-state="done|queued|holding"` | Tinggi 64 px. Mode tahan: isi `--jk-hold` 0 sampai 1 |
| Status di zona | `jk-inzone` + `--out` | Lembar HP |
| Isian | `jk-field`, `jk-input`, `__label`, `__help`, `__error` | Pakai `aria-invalid="true"` untuk galat |
| Pilihan | `jk-choices` (fieldset) + `jk-choice` (label berisi radio) | Tinggi 48 px |
| KPI | `jk-kpis` > `jk-kpi` + nada | |
| Progres | `jk-progress` dengan `style="--jk-value: 0.74"` | Selalu dengan teks "x dari y" |
| Chip filter | `jk-chips` > `jk-chip[aria-pressed]` + `__count` | |
| Tab | `jk-tabs` > `jk-tab[aria-selected]` | |
| Daftar lokasi | `jk-sites` > `jk-site` (+ `--new`), `__group` | Anak: `__marker`, `__name`, `__meta`, `__badges`, `__actions` |
| Linimasa | `jk-timeline` > `__item` (+ `--action` untuk tindakan Jangkau) | Kejadian MAGMA tebal, tindakan Jangkau biasa |
| Tabel | `jk-table` | PDF dan ekspor |
| Penanda | `jk-marker` (+ `--new`, `--outside`), `jk-pin` (bernomor) | |
| Legenda peta | `jk-mapkey`, `jk-swatch--derived/--confirmed/--official` | |
| Ikon | `jk-i jk-i--<nama>` | 18 ikon, lihat katalog |

### Pemetaan status konfirmasi

| Status | Kelas | Ikon |
|---|---|---|
| Belum dikirim | `jk-tag jk-tag--dashed` | tidak ada |
| Terkirim | `jk-tag jk-tag--info` | `send` |
| Diterima oleh <nama/jabatan> <jam> | `jk-tag jk-tag--success` | `check` |
| Tidak merespons | `jk-tag jk-tag--danger` | `alert` |
| Dieskalasi | `jk-tag jk-tag--danger jk-tag--solid` | `escalate` |
| Dihubungi via telepon | `jk-tag` | `phone` |

### Pemetaan posisi terhadap zona

| Posisi | Tag | Penanda peta |
|---|---|---|
| BARU MASUK | `jk-tag jk-tag--attention jk-tag--solid jk-tag--caps` | ungu, berdenyut |
| MASIH DI DALAM | `jk-tag jk-tag--solid jk-tag--caps` | hitam dengan cincin putih |
| SUDAH DI LUAR | `jk-tag jk-tag--outline jk-tag--caps` | lingkaran abu-abu kosong |

## Aturan perilaku

- **Data basi:** header dapat kelas `jk-stale`, tampilkan banner `jk-banner--stale`, dan hapus tombol kirim dari DOM (bukan sekadar `disabled`).
- **Replay:** banner `jk-banner--replay` di paling atas, tidak bisa ditutup, tombol kirim tidak ada.
- **Lembar yang sudah diganti:** jangan tampilkan `jk-ack`. Tampilkan banner `jk-banner--info` dengan tombol "Buka lembar terbaru", dan isi lama diberi kelas `jk-superseded`. Pelajaran dari TEPHRA: konfirmasi untuk rekomendasi lama itu menyesatkan.
- **Konfirmasi:** satu ketukan sebagai bawaan. Mode tahan 1 detik opsional. Tidak ada geser untuk konfirmasi (keluhan pengguna PagerDuty). Setelah diterima, tombol berubah jadi "Diterima <jam> WIB" dan `disabled`.
- **Offline:** konfirmasi masuk antrean, tombol `data-state="queued"`, teks "Konfirmasi tersimpan, akan terkirim saat ada sinyal".
- **Denyut** hanya untuk lokasi yang baru masuk zona, dan mati otomatis kalau pengguna memilih kurangi gerakan.

## Aksesibilitas

- Kontras: semua pasangan teks 4,5:1, garis dan bentuk 3:1 (WCAG 2.1 AA), dicek oleh `tokens.mjs`.
- Fokus: cincin 3 px warna `--jk-focus` lewat `:focus-visible`, berlaku di dalam `.jk-app`.
- Target sentuh: minimal 48 px di lembar HP, tombol diterima 64 px.
- Level: angka Romawi dibaca pembaca layar sebagai "Level III Siaga" lewat `jk-sr`.
- Jam dan jumlah memakai angka tabular. Pakai elemen `<time datetime="...">` untuk jam.
- Gerak: `prefers-reduced-motion` mematikan denyut dan transisi.

## Peta

Nilai layer MapLibre ada di `tokens.json` bagian `map`:

- Zona turunan: garis warna teks, lebar 2, `line-dasharray [3, 2]`, isi tipis 8 persen.
- Zona dikonfirmasi operator: sama, tapi titik-titik `[1, 1.5]`.
- KRB resmi: solid, warna dari layer resmi apa adanya. Jangkau tidak mewarnai ulang KRB.
- Abu VONA: panah arah saja, lebar 3. Tidak ada poligon sebaran abu.
- Peta dasar: Protomaps `grayscale` (terang) atau `black` (gelap). Atribusi OpenStreetMap wajib tampil di peta.

## Lisensi komponen

| Bagian | Sumber | Lisensi |
|---|---|---|
| Font | Font bawaan sistem operasi pengguna, tidak didistribusikan | tidak ada yang didistribusikan |
| Ikon | Digambar sendiri oleh tim | milik tim (ikut ketentuan HKI lomba) |
| CSS dan skrip | Ditulis sendiri, tanpa dependensi | milik tim |

Tidak ada kode, aset, atau gaya yang disalin dari TEPHRA, LOREK, SEGARA-NAV, atau proyek lain. Referensi di `referensi-ui-jangkau.md` hanya dipakai sebagai ide pola.

## Belum diverifikasi

- **WeasyPrint:** ikon memakai CSS `mask`, yang kemungkinan tidak didukung WeasyPrint. Kalau PDF memakai WeasyPrint, ganti ikon di template PDF dengan SVG inline, atau pakai Gotenberg (Chromium) yang mendukung semua CSS di sini. Variabel CSS juga perlu dites di versi WeasyPrint yang dipakai.
- **Android lama:** `:has()` dipakai untuk menebalkan pilihan radio yang dipilih. Di Chrome di bawah versi 105 tampilannya tetap jalan, hanya tanpa penebalan.
- **Uji pengguna:** mode tahan 1 detik dan ukuran teks lembar HP belum dites ke kepala desa atau petugas pos.
- **Warna KRB resmi:** belum tahu apakah API MAGMA menyediakan layer KRB. Kalau tidak ada, legenda KRB dihapus dari peta.
