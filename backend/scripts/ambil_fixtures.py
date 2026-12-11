"""Ambil respons ASLI API MAGMA untuk skenario replay dan simpan ke fixtures/.

Jalankan hanya di mesin pemegang kredensial (JANGKAU_MODE=live):
    cd backend && python -m scripts.ambil_fixtures
Semua panggilan lewat gateway (token dipakai ulang, jeda >=3 dtk, cache).
Fixture tidak boleh diedit tangan: kalau perlu ubah, ambil ulang.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from app import config
from app.gateway.client import MagmaError, client

OUT = config.ROOT / "fixtures"

# (nama skenario, kode, tanggal mulai, tanggal akhir, alasan)
SKENARIO = [
    ("lewotobi_nov2024", "LWK", "2024-11-01", "2024-11-10", "Radius naik 7 -> 9 km; korban di desa yang baru masuk zona"),
    ("krakatau_sep2026", "KRA", "2026-09-04", "2026-09-08", "Letusan + VONA tanpa perubahan level"),
    ("dukono_mei2026", "DUK", "2026-05-01", "2026-05-31", "Level II radius 4 km; pendaki di dalam radius"),
    ("semeru_des2026", "SMR", "2026-12-01", "2026-12-10", "Rekomendasi sektoral + alur sungai (Besuk Kobokan)"),
    ("awu_des2026", "AWU", "2026-12-01", "2026-12-10", "Level III terkini, untuk demo live"),
]
JENIS = {"var": "/api/v2/volcano/var/filter", "ven": "/api/v2/volcano/ven/filter", "vona": "/api/v2/volcano/vona/filter"}


MAKS_HALAMAN = 10


def ambil_semua_halaman(c, path: str, params: dict) -> dict:
    """Endpoint filter berpaginasi (15/halaman). end_date harus sebelum hari ini."""
    pertama = c.get(path, params={**params, "page": 1}, ttl=0)
    if not isinstance(pertama, dict):
        return pertama
    # VAR: kunci paginasi di level atas; VEN/VONA: di dalam "meta"
    info = pertama.get("meta") if isinstance(pertama.get("meta"), dict) else pertama
    if "last_page" not in info:
        return pertama
    akhir = min(int(info["last_page"]), MAKS_HALAMAN)
    semua = list(pertama.get("data", []))
    for hal in range(2, akhir + 1):
        semua += c.get(path, params={**params, "page": hal}, ttl=0).get("data", [])
    return {"data": semua, "total": info.get("total"), "halaman_diambil": akhir}


def main() -> None:
    c = client()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    index = []
    for nama, kode, mulai, akhir, alasan in SKENARIO:
        folder = OUT / nama
        folder.mkdir(parents=True, exist_ok=True)
        for jenis, path in JENIS.items():
            params = {"code": kode, "start_date": mulai, "end_date": akhir}
            try:
                data = ambil_semua_halaman(c, path, params)
            except MagmaError as e:
                print(f"[gagal] {nama}/{jenis}: {e}")
                continue
            (folder / f"{jenis}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            n = len(data.get("data", [])) if isinstance(data, dict) and isinstance(data.get("data"), list) else "?"
            print(f"[ok] {nama}/{jenis}: {n} item")
            index.append({"skenario": nama, "jenis": jenis, "endpoint": path, "params": params, "diambil_pada": now})
        meta = {"skenario": nama, "kode": kode, "rentang": [mulai, akhir], "alasan": alasan,
                "sumber": "MAGMA Indonesia, PVMBG (API v2)", "diambil_pada": now}
        (folder / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    status = c.get("/api/v2/volcano/list/status-date", ttl=0)
    (OUT / "status_date.json").write_text(json.dumps(status, ensure_ascii=False, indent=1), encoding="utf-8")
    gunung = c.get("/api/v2/volcano/list", ttl=0)
    (OUT / "volcano_list.json").write_text(json.dumps(gunung, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "INDEX.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
