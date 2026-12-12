# Asisten AI yang dipakai (wajib menurut Ketentuan Teknis §9)
Isi setiap kali memakai asisten AI. Tim bertanggung jawab atas seluruh kode, dan setiap anggota harus bisa menjelaskannya.

| Asisten AI | Dipakai untuk | Bagian kode/dokumen | Diperiksa oleh |
|---|---|---|---|
| Claude (Anthropic) via Claude Code | Riset lomba, PRD, rencana arsitektur, kerangka repo | PRD.md, docs/MEGA_PROMPT.md, README.md | Poggy |
| Claude Code (subagen) | Gateway replay/scheduler/store, mesin zona/paket, REST API, tes, CI (11 Des) | backend/app/{gateway,store.py,scheduler.py,engine,api,parser}, backend/tests, .github/workflows | Poggy |
| Claude Code (subagen) | Menyambungkan dasbor React ke backend (lapisan API, mode simulasi berlabel) | web/dashboard/src/features/jangkau/api, CI | Poggy |
| Claude Code | Notifikasi Web Push + ntfy, kutipan resmi, halaman info QR, lembar offline, tes kepatuhan, osv-scanner, SBOM, docs/KEAMANAN.md (11 Des) | backend/app/notify, backend/app/api/{kutipan,notifikasi}.py, backend/tests/test_{notifikasi,kepatuhan}.py, backend/scripts/{sbom,buat_vapid}.py, web/dashboard/src/features/jangkau/api/{push,lembar-offline}.ts, api/ui/{kutipan,info-lokasi,lembar-token}.tsx, src/sw.ts, docs/KEAMANAN.md | Poggy |
| Claude Code (sesi samping) | Parser rekomendasi lengkap (banyak sektor, rentang arah, sungai + sempadan), korpus 50 teks berlabel + 28 teks uji, evaluasi dan LAPORAN.md (11 Des) | backend/app/parser, backend/app/engine/zona.py, backend/app/models.py, backend/scripts/laporan_parser.py, backend/tests/test_parser.py | Poggy |
| Claude Code (sesi samping) | Kit deploy VPS (Caddy, systemd, setup.sh, cadangan), skrip cek akurasi status + tes, rewrite Vercel, docs/DEPLOY.md (11 Des) | deploy/, backend/scripts/cek_akurasi.py, backend/tests/test_{cek_akurasi,deploy}.py, web/dashboard/vercel.json, docs/DEPLOY.md | Poggy |
| Claude Code (sesi samping) | README sesuai Peraturan §6 dan usulan rekomendasi terstruktur untuk PVMBG (11 Des) | README.md, docs/USULAN_PVMBG.md | Poggy |
| Claude Code (sesi samping) | Data lokasi pra-hitung lima gunung demo: skrip build (desa COD-AB, zonal sum WorldPop, ekstrak OSM lewat Overpass), lima GeoJSON, daftar sumber dan lisensi (12 Des) | data/build.py, data/requirements.txt, data/lokasi/, data/SUMBER.md, README.md | belum ditinjau |
| Claude Code (sesi samping) | Halaman cerita 3D /cerita: ekspor tahap zona Lewotobi Nov 2024 dari replay dan mesin zona produk, scroll story MapLibre dengan medan DEM, versi reduced motion (12 Des) | backend/scripts/ekspor_cerita.py, web/dashboard/public/data/cerita-lewotobi.json, web/dashboard/src/features/cerita/, web/dashboard/src/routes/cerita.tsx, web/dashboard/src/styles/index.css | belum ditinjau |
