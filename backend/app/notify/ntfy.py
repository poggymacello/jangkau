"""Kanal ntfy (https://ntfy.sh, Apache-2.0/GPL-2.0, bisa self-host).

Topik per lokasi: NTFY_TOPIK_AWALAN + id lokasi. Penanggung jawab berlangganan topik itu
di aplikasi ntfy. Tautan bertoken hanya dikirim bila NTFY_TOKEN diisi (server dengan kontrol
akses); di ntfy.sh publik, siapa pun yang tahu nama topik bisa membaca pesannya.

Pesan dikirim sebagai JSON ke akar server (fitur "publish as JSON" ntfy), jadi teks UTF-8 aman.
"""
from __future__ import annotations

import logging
import os
import re

import httpx

log = logging.getLogger(__name__)


def _url() -> str:
    return os.getenv("NTFY_URL", "").strip().rstrip("/")


def _token() -> str:
    return os.getenv("NTFY_TOKEN", "").strip()


def aktif() -> bool:
    u = _url()
    return u.startswith("https://") or u.startswith(("http://localhost", "http://127.0.0.1"))


def topik(lokasi_id: str) -> str:
    awalan = os.getenv("NTFY_TOPIK_AWALAN", "jangkau-").strip()
    return re.sub(r"[^A-Za-z0-9_-]", "-", f"{awalan}{lokasi_id}")[:64]


def _absolut(jalur: str) -> str | None:
    dasar = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    return f"{dasar}{jalur}" if dasar.startswith("https://") else None


ISI_TANPA_TAUTAN = ("Ada lembar baru dari BPBD untuk lokasi ini. Tautan lembar dikirim lewat "
                    "kanal resmi BPBD. Halaman info publik ada di tautan pesan ini.")


def pesan(lokasi_id: str, judul: str, isi: str, tautan: str) -> dict:
    """Isi JSON yang dikirim ke ntfy. Dipisah agar bisa dites tanpa jaringan."""
    if _token():
        badan, klik = isi, _absolut(tautan)
    else:
        badan, klik = ISI_TANPA_TAUTAN, _absolut(f"/info/{lokasi_id}")
    hasil = {"topic": topik(lokasi_id), "title": judul, "message": badan,
             "tags": ["warning"], "priority": 4}
    if klik:
        hasil["click"] = klik
    return hasil


def kirim(lokasi_id: str, judul: str, isi: str, tautan: str) -> bool:
    header = {"Authorization": f"Bearer {_token()}"} if _token() else {}
    try:
        r = httpx.post(_url(), json=pesan(lokasi_id, judul, isi, tautan), headers=header, timeout=10)
        if r.status_code >= 300:
            log.warning("ntfy menjawab %s", r.status_code)
            return False
        return True
    except httpx.HTTPError as e:
        log.warning("ntfy galat: %s", type(e).__name__)
        return False
