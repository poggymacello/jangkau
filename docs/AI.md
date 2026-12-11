# Asisten AI yang dipakai (wajib menurut Ketentuan Teknis §9)
Isi setiap kali memakai asisten AI. Tim bertanggung jawab atas seluruh kode, dan setiap anggota harus bisa menjelaskannya.

| Asisten AI | Dipakai untuk | Bagian kode/dokumen | Diperiksa oleh |
|---|---|---|---|
| Claude (Anthropic) via Claude Code | Riset lomba, PRD, rencana arsitektur, kerangka repo | PRD.md, docs/MEGA_PROMPT.md, README.md | Poggy |
| Claude Code (subagen) | Gateway replay/scheduler/store, mesin zona/paket, REST API, tes, CI (11 Des) | backend/app/{gateway,store.py,scheduler.py,engine,api,parser}, backend/tests, .github/workflows | Poggy |
| Claude Code (subagen) | Menyambungkan dasbor React ke backend (lapisan API, mode simulasi berlabel) | web/dashboard/src/features/jangkau/api, CI | Poggy |
