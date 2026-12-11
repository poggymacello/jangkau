# Asisten AI yang dipakai (wajib menurut Ketentuan Teknis §9)
Isi setiap kali memakai asisten AI. Tim bertanggung jawab atas seluruh kode, dan setiap anggota harus bisa menjelaskannya.

| Asisten AI | Dipakai untuk | Bagian kode/dokumen | Diperiksa oleh |
|---|---|---|---|
| Claude (Anthropic) via Claude Code | Riset lomba, PRD, rencana arsitektur, kerangka repo | PRD.md, docs/MEGA_PROMPT.md, README.md | Poggy |
| Claude Code (subagen) | Gateway replay/scheduler/store, mesin zona/paket, REST API, tes, CI (11 Des) | backend/app/{gateway,store.py,scheduler.py,engine,api,parser}, backend/tests, .github/workflows | Poggy |
| Claude Code (subagen) | Menyambungkan dasbor React ke backend (lapisan API, mode simulasi berlabel) | web/dashboard/src/features/jangkau/api, CI | Poggy |
| Claude Code | Notifikasi Web Push + ntfy, kutipan resmi, halaman info QR, lembar offline, tes kepatuhan, osv-scanner, SBOM, docs/KEAMANAN.md (11 Des) | backend/app/notify, backend/app/api/{kutipan,notifikasi}.py, backend/tests/test_{notifikasi,kepatuhan}.py, backend/scripts/{sbom,buat_vapid}.py, web/dashboard/src/features/jangkau/api/{push,lembar-offline}.ts, api/ui/{kutipan,info-lokasi,lembar-token}.tsx, src/sw.ts, docs/KEAMANAN.md | Poggy |
