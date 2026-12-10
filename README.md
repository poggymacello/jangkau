# Jangkau

Aplikasi untuk BPBD agar informasi resmi MAGMA Indonesia sampai ke orang yang harus bertindak di lapangan, dengan catatan siapa saja yang sudah menerimanya. Dibuat untuk MAGMA API HACK 2026 (PVMBG – Badan Geologi).

> Sumber data: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak memprakirakan status maupun sebaran abu.

## Mulai di sini
1. Baca **[docs/CATATAN_TIM.md](docs/CATATAN_TIM.md)**: hasil cek API, aturan kerja tim, pembeda Jangkau.
2. `cp .env.example .env`. Anggota selain pemegang kredensial: biarkan `JANGKAU_MODE=replay`.
3. Backend: `cd backend && pip install -r requirements.txt && uvicorn app.main:app --reload` → `GET /api/health`, `GET /api/status-gunung`.

## Dokumen
- [PRD.md](PRD.md): masalah, pengguna, batasan, fitur P0/P1/P2, arsitektur, jadwal.
- [docs/MEGA_PROMPT.md](docs/MEGA_PROMPT.md): aturan keras, kontrak antar-modul, tugas per agen/orang.

## Struktur
```
backend/app/gateway   klien MAGMA: token (login ≤1×/jam), cache, poller, mode replay
backend/app/parser    parser teks rekomendasi + korpus tes
backend/app/engine    zona, irisan, diff, paket per lokasi
backend/app/api       REST untuk dashboard & lembar
backend/app/notify    token konfirmasi, Web Push, ntfy
data/                 skrip pra-hitung data geo + SUMBER.md
fixtures/             replay resmi (Lewotobi, Anak Krakatau, Dukono) + URL sumber
web/dashboard         dashboard BPBD (Vite + TS + MapLibre)
web/lembar            lembar lokasi PWA + halaman QR
docs/                 dokumentasi wajib lomba
```

## Aturan repo (wajib)
- **Jangan pernah commit App ID, Secret Key, atau token MAGMA.** Simpan di `.env` (sudah di-ignore); contoh di `.env.example`.
- Jalankan `gitleaks detect` sebelum push. Kredensial yang bocor dua kali = pelanggaran lomba.
- Semua dependensi open source; catat nama, versi, sumber, lisensi.
- Hanya endpoint yang ada di dokumentasi API resmi.
- Catat setiap asisten AI yang dipakai di `docs/AI.md`.

## Jadwal
Klinik API Kam 10 Des · hackathon 10–13 Des · bekukan fitur Sab 12 Des 21.00 · kumpul Min 13 Des sore (batas sebelum 14 Des) · final Sel 15 Des, Bandung.
