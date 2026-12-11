# Jangkau

Aplikasi untuk BPBD agar informasi resmi MAGMA Indonesia sampai ke orang yang harus bertindak di lapangan, dengan catatan siapa saja yang sudah menerimanya. Dibuat untuk MAGMA API HACK 2026 (PVMBG – Badan Geologi).

> Sumber data: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak memprakirakan status maupun sebaran abu.

## Mulai di sini
1. Baca **[docs/CATATAN_TIM.md](docs/CATATAN_TIM.md)**: hasil cek API, aturan kerja tim, pembeda Jangkau.
2. `cp .env.example .env`. Anggota selain pemegang kredensial: biarkan `JANGKAU_MODE=replay`.
3. Akun operator (untuk setujui zona & kirim paket): `cd backend && python -m scripts.buat_operator <nama>` → tempel hasilnya ke `OPERATOR_AKUN` di `.env`. Tanpa akun, kedua aksi itu ditolak.
4. Backend: `cd backend && pip install -r requirements.txt && uvicorn app.main:app --reload` → `GET /api/health`, `GET /api/gunung`.
5. Notifikasi (opsional): `cd backend && python -m scripts.buat_vapid` → tempel ke `.env` untuk Web Push. Untuk ntfy isi `NTFY_URL` (dan `NTFY_TOKEN` bila server memakai kontrol akses).

## Dokumen
- [PRD.md](PRD.md): masalah, pengguna, batasan, fitur P0/P1/P2, arsitektur, jadwal.
- [docs/MEGA_PROMPT.md](docs/MEGA_PROMPT.md): aturan keras, kontrak antar-modul, tugas per agen/orang.
- [docs/KEAMANAN.md](docs/KEAMANAN.md): hasil audit, pemetaan aturan lomba ke kontrol dan tes, temuan dan perbaikan.
- [docs/KOMPONEN.md](docs/KOMPONEN.md): daftar komponen dan lisensi (SBOM, dibuat `backend/scripts/sbom.py`).

## Struktur
```
backend/app/gateway   klien MAGMA: token (login ≤1×/jam), cache, poller, mode replay
backend/app/parser    parser teks rekomendasi + korpus tes
backend/app/engine    zona, irisan, diff, paket per lokasi
backend/app/api       REST untuk dashboard & lembar
backend/app/notify    Web Push (VAPID) dan ntfy untuk penanggung jawab lokasi
data/                 skrip pra-hitung data geo + SUMBER.md
fixtures/             replay resmi (Lewotobi, Anak Krakatau, Dukono) + URL sumber
web/dashboard         dashboard BPBD (Vite + TS + MapLibre)
web/dashboard/src     juga lembar lokasi PWA /l/{token} + halaman info QR /info/{lokasi}
docs/                 dokumentasi wajib lomba
```

## Aturan repo (wajib)
- **Jangan pernah commit App ID, Secret Key, atau token MAGMA.** Simpan di `.env` (sudah di-ignore); contoh di `.env.example`.
- Jalankan `gitleaks detect` sebelum push. Kredensial yang bocor dua kali = pelanggaran lomba.
- Semua dependensi open source; catat nama, versi, sumber, lisensi.
- Hanya endpoint yang ada di dokumentasi API resmi.
- Catat setiap asisten AI yang dipakai di `docs/AI.md`.

> 🏆 **Dibuat untuk [MAGMA API Hackathon 2026](https://magma.esdm.go.id)**
> Kompetisi pengembangan aplikasi berbasis API MAGMA Indonesia yang diselenggarakan oleh
> Pusat Vulkanologi dan Mitigasi Bencana Geologi (PVMBG), Badan Geologi, Kementerian ESDM.
> Tema: *Geological Disaster Resilience* · Masa pengembangan: 10–13 Desember 2026.
>
> ⚠️ Jangkau **bukan** aplikasi resmi PVMBG dan **bukan** kanal peringatan resmi PVMBG.
> Sumber data: MAGMA Indonesia, PVMBG.

## Tim Tangkuban Tech

| Nama | Kampus | Peran | GitHub |
| --- | --- | --- | --- |
| Mohammed Ari Aziz | Institut Teknologi Bandung | Ketua tim · Data & parser rekomendasi | [@13222093](https://github.com/13222093) |
| Omar Abidi | Telkom University | Lead Field Delivery · PWA lembar lapangan | [@omar-abidi-dev](https://github.com/omar-abidi-dev) |
| Poggy | Institut Teknologi Bandung | Backend lead · Gerbang MAGMA & mesin zona | [@poggymacello](https://github.com/poggymacello) |
| Fayadh | Institut Teknologi Bandung | Frontend · Dashboard BPBD | [@inforable](https://github.com/inforable) |
| Syauqi | Institut Teknologi Bandung | Validasi masalah & pitch | [@SYAUQI_USERNAME](https://github.com/SYAUQI_USERNAME) |

## Hak Kekayaan Intelektual

Sesuai Peraturan MAGMA API Hackathon 2026 (Bagian 9), hak ekonomi atas hasil karya ini
dialihkan kepada PVMBG – Badan Geologi – Kementerian ESDM. Hak moral tetap pada tim pengembang.
Komponen pihak ketiga tetap tunduk pada lisensinya masing-masing (lihat daftar komponen).
