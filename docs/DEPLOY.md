# Deploy Jangkau ke VPS dengan HTTPS

Diperbarui 11 Des 2026. Panduan ini untuk satu sesi kerja (sekitar 2 sampai 3 jam) di Ubuntu 24.04. Semua langkah yang memakai akun atau kredensial dikerjakan Poggy sendiri; berkas di repo tidak berisi rahasia apa pun.

Kredensial MAGMA berlaku sampai **14 Des 2026 07.00 WIB**. Uji akurasi status terhadap API langsung hanya bisa dilakukan sebelum waktu itu.

## 0. Gambaran dan pilihan cara

```
HP / laptop ──HTTPS──> Caddy (443) ──┬── /api/*  ──> uvicorn 127.0.0.1:8000 (FastAPI, SQLite, scheduler)
                                      └── lainnya ──> web/dashboard/dist (PWA, SPA fallback ke index.html)
```

**Tile peta lewat server.** Tile elevasi (AWS Terrain Tiles, Amerika) dan citra satelit (EOX, Eropa) dari Indonesia butuh 1 sampai 5 detik per tile, padahal peta 3D beranda dan relief dasbor butuh ratusan tile. Karena itu dasbor mode `api` mengambilnya lewat `/api/ubin/dem/{z}/{x}/{y}.png` dan `/api/ubin/citra/{z}/{y}/{x}.jpg` (`backend/app/api/ubin.py`). Tiap tile diambil sekali dari sumbernya, disimpan di `/opt/jangkau/.cache/ubin` (sudah ada di `ReadWritePaths` unit), lalu disajikan dengan `Cache-Control: immutable`. Saat backend menyala, tile beranda dan lima gunung demo dipanaskan di latar belakang (sekitar 800 tile, kurang dari 30 MB, beberapa menit). Endpoint hanya menerima z/x/y bilangan bulat dalam rentang dan hanya meneruskan ke dua sumber tetap itu. Penyimpanan berhenti bila sisa disk di bawah 1 GB. Demo simulasi (tanpa backend) tetap mengambil langsung dari sumbernya.

Berkas yang dipakai, semuanya di `deploy/`:

| Berkas | Isi |
|---|---|
| `Caddyfile` | HTTPS otomatis, proksi `/api/*` ke uvicorn, berkas statis dasbor, header keamanan untuk halaman statis |
| `jangkau.service` | Unit systemd backend: user `jangkau`, `--proxy-headers --forwarded-allow-ips 127.0.0.1`, `EnvironmentFile=/etc/jangkau/jangkau.env`, hardening |
| `jangkau.env.example` | Templat `/etc/jangkau/jangkau.env`, semua nilai rahasia kosong |
| `jangkau-cadangan.service` + `.timer` | Cadangan harian `jangkau.db`, disimpan 7 hari |
| `setup.sh` | Pemasangan idempoten: paket, Caddy, user, venv, dasbor, unit, `ufw` |

**Rekomendasi: cara A, dasbor dan API satu origin di VPS lewat Caddy.** Alasannya:

1. Service worker, Web Push, dan `fetch('/api/...')` berada di origin yang sama, jadi tidak ada CORS dan tidak ada perantara.
2. Backend melihat IP klien asli. Rate limit lembar (20 per menit per IP) dan batas gagal masuk operator (5 per 15 menit per IP) bekerja per orang. Lewat Vercel, semua pengguna terlihat datang dari beberapa IP Vercel dan berbagi batas yang sama.
3. URL lembar `/api/lembar/{token}` hanya lewat server tim. Lewat rewrite Vercel, path bertoken itu ikut tercatat di log permintaan Vercel.
4. Satu tempat untuk deploy, rollback, dan pemeriksaan header.

Cara B (dasbor tetap di Vercel, `/api` di-rewrite ke VPS) dijelaskan di bagian 13. Cara B tetap butuh VPS yang sama untuk backend.

## 1. Pilih VPS

Spesifikasi cukup: 1 vCPU, 1 GB RAM (tambah swap 1 GB), 20 GB disk, IPv4 publik, Ubuntu 24.04. Dasbor dibangun di laptop agar VPS kecil tidak kehabisan memori saat build.

| Pilihan | Catatan |
|---|---|
| VPS lokal berbayar per jam/bulan (mis. IDCloudHost, Biznet Gio NEO Lite) | Paling cepat untuk tenggat ini: bayar lewat transfer/QRIS, tanpa verifikasi kartu kredit, pusat data Jakarta (latensi rendah ke pengguna dan ke server MAGMA). Biaya untuk beberapa hari kecil |
| Azure for Students | Kredit gratis, daftar dengan email kampus tanpa kartu kredit. Region terdekat Southeast Asia (Singapura). Buka port 80 dan 443 di Network Security Group |
| GitHub Student Developer Pack (kredit DigitalOcean dan lainnya) | Kredit gratis, tetapi biasanya tetap meminta kartu atau PayPal |
| Oracle Cloud Always Free | Gratis, tetapi kapasitas sering habis, butuh verifikasi kartu, dan image Ubuntu-nya punya aturan iptables sendiri yang harus dibuka selain `ufw`. Tidak disarankan untuk tenggat sempit |
| Google Cloud e2-micro free tier | Hanya region AS, latensi tinggi dari Indonesia |

Harga dan syarat bisa berubah; cek di situs masing-masing. Setelah VPS jadi, catat IPv4-nya dan pastikan bisa masuk lewat SSH dengan kunci.

Cek sekali bahwa VPS bisa menjangkau situs MAGMA (ini hanya membuka halaman depan, bukan API):

```bash
curl -sI https://vsi.esdm.go.id/ | head -1
```

Untuk VPS 1 GB, tambahkan swap:

```bash
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. DNS

HTTPS otomatis butuh nama domain yang mengarah ke IP VPS, dan port 80 serta 443 terbuka dari internet (juga di firewall penyedia cloud).

- **Domain tim**: buat A record, mis. `jangkau.domaintim.id` ke IPv4 VPS, TTL 300.
- **Tanpa domain**: DuckDNS memberi subdomain gratis (`namatim.duckdns.org`), masuk dengan akun GitHub/Google, isi IPv4.
- **Darurat**: `203-0-113-10.sslip.io` (ganti dengan IP VPS, titik jadi tanda minus) langsung mengarah ke IP itu tanpa daftar. Kadang kena batas penerbitan sertifikat Let's Encrypt karena dipakai banyak orang, jadi hanya untuk cadangan.

Cek dari laptop sebelum lanjut, hasilnya harus IP VPS:

```bash
nslookup jangkau.domaintim.id
```

Di seluruh panduan ini, ganti `jangkau.domaintim.id` dengan domain yang dipakai.

## 3. Bangun dasbor di laptop

Dari folder repo di laptop (PowerShell atau bash):

```bash
cd web/dashboard
pnpm install --frozen-lockfile
pnpm build
scp -r dist ubuntu@IP_VPS:/tmp/jangkau-dist
```

`VITE_JANGKAU_SUMBER` dibiarkan `api` (bawaan). Bila `VITE_GOOGLE_MAPS_KEY` dipakai di `.env.local`, tambahkan domain baru ke batasan HTTP referrer kunci itu di Google Cloud Console.

## 4. Akses repo dari VPS

Repo `poggymacello/jangkau` privat, jadi VPS butuh deploy key baca saja:

```bash
sudo apt-get update && sudo apt-get install -y git
sudo ssh-keygen -t ed25519 -f /root/.ssh/jangkau_deploy -N "" -C "jangkau-vps"
sudo cat /root/.ssh/jangkau_deploy.pub
```

Tempel kunci publik itu di GitHub: repo > Settings > Deploy keys > Add deploy key, **tanpa** centang "Allow write access". Lalu di VPS:

```bash
printf 'Host github.com\n  IdentityFile /root/.ssh/jangkau_deploy\n  IdentitiesOnly yes\n' | sudo tee -a /root/.ssh/config
sudo ssh -T git@github.com        # jawab "yes" untuk sidik jari GitHub
sudo git clone git@github.com:poggymacello/jangkau.git /opt/jangkau
```

Sebelum PR deploy ini di-merge, tambahkan `--branch deploy-https` pada `git clone` dan `JANGKAU_BRANCH=deploy-https` pada perintah di bagian 5.

## 5. Jalankan setup.sh

```bash
sudo JANGKAU_DOMAIN=jangkau.domaintim.id \
     JANGKAU_REPO=git@github.com:poggymacello/jangkau.git \
     JANGKAU_DIST=/tmp/jangkau-dist \
     bash /opt/jangkau/deploy/setup.sh
```

Skrip ini aman dijalankan ulang. Yang dikerjakannya:

1. Memasang `git`, `python3-venv`, `sqlite3`, `ufw`, dan Caddy dari repo resmi Caddy.
2. Membuat user sistem `jangkau` (tanpa shell). Kode di `/opt/jangkau` milik root; layanan hanya bisa menulis `/opt/jangkau/.cache`.
3. Menarik kode terbaru dari branch, membuat `/opt/jangkau/.venv`, memasang `backend/requirements.txt`.
4. Menyalin build dasbor ke `/opt/jangkau/web/dashboard/dist` (build lama disimpan sebagai `dist.lama`).
5. Membuat `/etc/jangkau/jangkau.env` dari templat (root:root, mode 600) **hanya bila belum ada**.
6. Memasang `jangkau.service` dan timer cadangan, membatasi ukuran journal (200 MB, 14 hari).
7. Menulis `/etc/caddy/Caddyfile` dengan domain asli, memvalidasinya dulu, lalu reload Caddy.
8. `ufw`: izinkan 22, 80, 443 (TCP dan UDP untuk HTTP/3), lalu aktifkan.

Di akhir, skrip memanggil `http://127.0.0.1:8000/api/health`. Saat ini mode masih `replay` dan rahasia belum diisi; itu memang urutannya.

## 6. Isi /etc/jangkau/jangkau.env

Buat cadangan dulu, lalu sunting:

```bash
sudo cp -p /etc/jangkau/jangkau.env /etc/jangkau/jangkau.env.bak
sudo nano /etc/jangkau/jangkau.env
```

Format: `KUNCI=nilai`, tanpa tanda kutip, tanpa spasi di sekitar `=`.

| Kunci | Cara mengisi |
|---|---|
| `MAGMA_APP_ID`, `MAGMA_SECRET_KEY` | Dari panitia. Salin dari pengelola sandi, jangan lewat chat atau berkas lain |
| `JANGKAU_MODE` | Biarkan `replay` dulu. Diganti ke `live` di bagian 7 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Jalankan `cd /opt/jangkau/backend && ../.venv/bin/python -m scripts.buat_vapid`, tempel kedua baris. Buat sekali saja: mengganti kunci membatalkan semua langganan push yang sudah ada |
| `VAPID_SUBJECT` | `mailto:` alamat email tim |
| `OPERATOR_AKUN` | Jalankan `cd /opt/jangkau/backend && ../.venv/bin/python -m scripts.buat_operator bpbd.demo`, ketik sandi (min. 12 karakter), tempel barisnya. Beberapa akun dipisah `;`. Tanda `$` di hash aman (systemd tidak mengekspansinya) |
| `PUBLIC_BASE_URL` | `https://jangkau.domaintim.id` (sudah diisi setup.sh) |
| `CORS_ORIGINS` | Kosong untuk cara A. Dasbor dan API satu origin |
| `NTFY_*` | Opsional. Biarkan kosong bila tidak memakai ntfy |

Terapkan dan cek:

```bash
sudo systemctl restart jangkau
journalctl -u jangkau -n 30 --no-pager
curl -s https://jangkau.domaintim.id/api/health
```

Buka `https://jangkau.domaintim.id` di laptop, masuk sebagai operator, dan coba alur replay (pilih zona, setujui, kirim lembar) sebelum menyalakan mode live.

## 7. Menyalakan mode live (hanya di server ini)

Aturan lomba: hanya satu mesin tim yang boleh memanggil API MAGMA. Server ini menjadi mesin itu.

1. Tanyakan di grup tim dan pastikan semua laptop memakai `JANGKAU_MODE=replay` (atau `.env` tanpa kredensial). Catat siapa yang sudah mengecek.
2. Mulai live dengan basis data baru agar kejadian dan zona dari skenario replay tidak tercampur dengan data live:

   ```bash
   sudo systemctl stop jangkau
   sudo install -d -m 700 /var/backups/jangkau
   sudo sh -c 'cd /opt/jangkau/.cache && for f in jangkau.db jangkau.db-wal jangkau.db-shm; do [ -f "$f" ] && mv "$f" "/var/backups/jangkau/replay-$f"; done; true'
   ```

3. Ubah `JANGKAU_MODE=replay` menjadi `JANGKAU_MODE=live` di `/etc/jangkau/jangkau.env`, lalu `sudo systemctl start jangkau`.
4. Login MAGMA terjadi sekali pada panggilan pertama; token disimpan di `/opt/jangkau/.cache/token.json` dan dipakai ulang, juga setelah restart. **Jangan hapus `token.json`** dan jangan restart berulang untuk "memaksa login": login maksimal sekali per jam.
5. Tunggu sekitar satu menit, lalu cek bahwa mode `live` dan `umur_data.gunung` terisi:

   ```bash
   curl -s https://jangkau.domaintim.id/api/health
   journalctl -u jangkau -n 50 --no-pager | grep -iE 'login|gagal|error' || true
   ```

6. Cek pemakaian kuota MAGMA hari ini. Targetnya sekitar 1.550 panggilan per hari; `hemat: true` berarti batas lunak 3.500 sudah lewat, `ditahan_sampai` terisi berarti MAGMA menjawab 429:

   ```bash
   curl -s https://jangkau.domaintim.id/api/kuota
   ```

   Pastikan `/etc/jangkau/jangkau.env` tidak lagi berisi `POLL_INTERVAL_SECONDS=60` dari contoh lama (bawaan sekarang 180). Jangan hapus `.cache/kuota.json`: isinya penghitung hari ini.

Untuk menghentikan semua panggilan ke MAGMA seketika (mis. ternyata ada mesin lain yang live): `sudo systemctl stop jangkau`.

## 8. Cek akurasi status sekali di server

`backend/scripts/cek_akurasi.py` membandingkan level dan teks status semua gunung seperti yang dilayani `/api/gunung` dengan **satu** panggilan `/api/v2/volcano/list/status-date`. Panggilan itu lewat gateway yang sama (token dari `token.json`, cache, jeda 3 detik), jadi tidak menambah login bila server sudah login.

Jalankan sebagai user `jangkau` dengan env yang sama dengan layanan:

```bash
sudo systemd-run --quiet --pipe --wait --collect \
  --uid=jangkau --gid=jangkau \
  --property=EnvironmentFile=/etc/jangkau/jangkau.env \
  --working-directory=/opt/jangkau/backend \
  /opt/jangkau/.venv/bin/python -m scripts.cek_akurasi --tulis --folder /tmp; echo "kode keluar: $?"
```

- Kode keluar `0`: semua gunung sama. `1`: ada selisih, tabelnya tercetak. `2`: tidak bisa dicek (mode bukan live, store kosong, atau panggilan MAGMA gagal).
- Tambahkan `--url https://jangkau.domaintim.id` untuk membandingkan data yang benar-benar diterima pengunjung lewat Caddy, bukan isi store.
- Server menyegarkan status-date paling lambat tiap 5 menit. Bila selisih hanya pada gunung yang tanggal MAGMA-nya hari ini, ulangi setelah 5 menit sebelum menyimpulkan ada masalah.
- Laporan tertulis di `/tmp/AKURASI_<tanggal>.md`. Salin ke laptop dan masukkan ke `docs/` lewat PR:

  ```bash
  scp ubuntu@IP_VPS:/tmp/AKURASI_*.md docs/
  ```

Tanpa jaringan (mis. di laptop, mode replay), skrip bisa dibandingkan dengan berkas tersimpan: `cd backend && python -m scripts.cek_akurasi --dari-berkas ../fixtures/status_date.json`.

## 9. Cek HTTPS dan header

```bash
D=jangkau.domaintim.id
curl -sI http://$D/ | head -3                                          # harus 308 ke https
curl -s -D - -o /dev/null https://$D/ | grep -iE 'strict-transport|content-security|x-frame|x-content|referrer'
curl -s -D - -o /dev/null https://$D/api/health | grep -iE 'strict-transport|content-security|x-frame|x-content|referrer'
curl -s -D - -o /dev/null https://$D/sw.js | grep -i cache-control      # harus no-cache
```

Yang diharapkan:

| Jalur | Header |
|---|---|
| `/` (halaman statis, dari Caddy) | `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` |
| `/api/*` (dari backend) | `Strict-Transport-Security` (muncul karena Caddy meneruskan `X-Forwarded-Proto: https` dan uvicorn mempercayainya), `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` |

Bila HSTS tidak muncul di `/api/health`, periksa bahwa `ExecStart` memuat `--proxy-headers --forwarded-allow-ips 127.0.0.1` (`systemctl cat jangkau`).

Pastikan juga uvicorn tidak terbuka ke luar: `ss -ltnp | grep 8000` harus menunjukkan `127.0.0.1:8000`.

## 10. Uji push di HP sungguhan

Web Push hanya berjalan di HTTPS dan di build produksi, jadi uji ini harus di domain asli. Siapkan satu lokasi uji: di dasbor, masuk sebagai operator, kirim lembar untuk lokasi itu, dan salin tautan `/l/...` yang muncul.

**Android (Chrome)**

1. Buka tautan lembar di Chrome.
2. Ketuk "Beri tahu saya bila ada lembar baru", izinkan notifikasi.
3. Kunci layar HP.
4. Di dasbor, kirim lembar lagi untuk lokasi yang sama.
5. Notifikasi harus muncul dalam beberapa detik. Ketuk, dan lembar baru harus terbuka.
6. Bila tidak muncul: cek notifikasi Chrome diizinkan di Pengaturan Android, dan mode hemat baterai tidak menahan Chrome.

**iPhone/iPad (iOS atau iPadOS 16.4 ke atas)**

1. Buka tautan lembar di Safari.
2. Ketuk Bagikan > **Tambah ke Layar Utama**. Di iOS, Web Push hanya tersedia untuk web app yang dipasang di layar utama, tidak di tab Safari biasa.
3. Buka Jangkau dari ikon di layar utama. Catat halaman mana yang terbuka: bila yang terbuka bukan lembar, laporkan ke tim dasbor sebagai temuan (perlu jalan masuk ke lembar dari dalam aplikasi terpasang).
4. Dari halaman lembar di dalam aplikasi itu, ketuk "Beri tahu saya bila ada lembar baru" dan izinkan.
5. Kunci layar, kirim lembar lagi dari dasbor, lalu pastikan notifikasi muncul dan membuka lembar.

Catat hasil per perangkat (model, versi OS, peramban, muncul atau tidak, berapa detik) di `docs/CATATAN_TIM.md`.

## 11. Cadangan dan log

- Cadangan otomatis tiap hari sekitar 02.30 waktu server ke `/var/backups/jangkau/` (root, mode 700), disimpan 7 hari. Isinya hash token, langganan push, dan konfirmasi; perlakukan sama rahasianya dengan `jangkau.env`.
- Cadangan manual sebelum perubahan besar: `sudo systemctl start jangkau-cadangan && sudo ls -l /var/backups/jangkau`.
- Pulihkan:

  ```bash
  sudo systemctl stop jangkau
  sudo rm -f /opt/jangkau/.cache/jangkau.db-wal /opt/jangkau/.cache/jangkau.db-shm
  sudo install -o jangkau -g jangkau -m 600 /var/backups/jangkau/jangkau-YYYYMMDD-HHMM.db /opt/jangkau/.cache/jangkau.db
  sudo systemctl start jangkau
  ```

- Log: `journalctl -u jangkau -f` (backend) dan `journalctl -u caddy -f` (HTTPS, sertifikat). Ukuran journal dibatasi 200 MB dan 14 hari oleh `/etc/systemd/journald.conf.d/jangkau.conf`, jadi tidak perlu logrotate terpisah.
- Access log sengaja dimatikan di Caddy dan uvicorn (`--no-access-log`) karena URL lembar memuat token.

## 12. Pembaruan dan rollback

**Pembaruan**: catat commit yang sedang jalan, lalu jalankan ulang setup.sh (dengan `JANGKAU_DIST` bila dasbor berubah):

```bash
git -C /opt/jangkau rev-parse --short HEAD
sudo JANGKAU_DOMAIN=jangkau.domaintim.id JANGKAU_REPO=git@github.com:poggymacello/jangkau.git \
     JANGKAU_DIST=/tmp/jangkau-dist bash /opt/jangkau/deploy/setup.sh
```

`setup.sh` tidak pernah menimpa `/etc/jangkau/jangkau.env` dan tidak menyentuh `.cache` (basis data dan token).

**Rollback**:

| Yang rusak | Langkah |
|---|---|
| Backend setelah update | `sudo git -C /opt/jangkau reset --hard <commit-lama>`, `sudo /opt/jangkau/.venv/bin/pip install -r /opt/jangkau/backend/requirements.txt`, `sudo systemctl restart jangkau` |
| Dasbor | `cd /opt/jangkau/web/dashboard && sudo mv dist dist.gagal && sudo mv dist.lama dist` (tidak perlu reload) |
| Caddyfile | `sudo cp -p /etc/caddy/Caddyfile.lama /etc/caddy/Caddyfile && sudo systemctl reload caddy` |
| Isi env | `sudo cp -p /etc/jangkau/jangkau.env.bak /etc/jangkau/jangkau.env && sudo systemctl restart jangkau` |
| Basis data | Pulihkan dari cadangan (bagian 11) |
| Mode live bermasalah | `sudo systemctl stop jangkau` dulu (semua panggilan MAGMA berhenti), lalu kembalikan `JANGKAU_MODE=replay` dan start lagi |

Jangan menjalankan `setup.sh` untuk rollback: skrip itu selalu menarik ujung branch.

## 13. Cara B: dasbor tetap di Vercel

Bila dasbor harus tetap di Vercel, backend tetap dipasang di VPS dengan bagian 1 sampai 9 (domain backend mis. `api-jangkau.domaintim.id`; `JANGKAU_DIST` boleh dilewati). Lalu:

1. Di `web/dashboard/vercel.json`, isi tujuan rewrite `/api/:path*` dengan domain backend, mis. `https://api-jangkau.domaintim.id`. Repo ini sudah menunjuk ke server Azure tim (`https://jangkau-tangkuban.indonesiacentral.cloudapp.azure.com`). Rewrite ini sudah berada sebelum fallback SPA, jadi `/api/...` tidak jatuh ke `index.html`. Commit lewat PR; Vercel men-deploy ulang.
2. Di `/etc/jangkau/jangkau.env`: `PUBLIC_BASE_URL` diisi alamat Vercel (dipakai untuk tautan di pesan ntfy). `CORS_ORIGINS` tetap kosong, karena peramban memanggil `/api` di origin Vercel sendiri dan Vercel yang meneruskannya ke VPS.

Web Push tetap jalan dengan cara ini. Service worker dan halaman berada di origin Vercel, jadi langganan push dibuat dan disimpan dari origin itu. Backend mengirim pesan langsung ke layanan push peramban (Google, Mozilla, Apple) memakai kunci VAPID, dan pengiriman itu tidak bergantung pada origin dasbor. Klik notifikasi membuka `/l/{token}` di origin Vercel, yang dilayani SPA yang sama.

Kekurangannya dibanding cara A (lihat bagian 0): rate limit per IP menjadi per IP Vercel, path bertoken tercatat di log Vercel, ada satu lompatan jaringan tambahan, dan deploy terbagi di dua tempat.

## 14. Urutan kerja Poggy

1. Sewa atau aktifkan VPS Ubuntu 24.04, catat IP, pastikan SSH dengan kunci (bagian 1).
2. Arahkan domain ke IP VPS dan tunggu sampai `nslookup` benar (bagian 2).
3. Build dasbor di laptop dan unggah `dist` (bagian 3).
4. Buat deploy key baca saja dan clone repo (bagian 4).
5. Jalankan `setup.sh` (bagian 5).
6. Isi `jangkau.env`: VAPID, akun operator, kredensial MAGMA, mode tetap replay (bagian 6). Uji alur di peramban.
7. Cek header (bagian 9) dan uji push di HP Android dan iPhone (bagian 10).
8. Pastikan semua laptop tim replay, lalu nyalakan live dengan basis data baru (bagian 7).
9. Jalankan `cek_akurasi.py` dan simpan laporannya ke `docs/` (bagian 8). Semua ini sebelum 14 Des 2026 07.00 WIB.
