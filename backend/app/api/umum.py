"""Bagian bersama router: akses store, atribusi, pola validasi, rate limit sederhana."""
from __future__ import annotations

import importlib
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.models import Atribusi, Kejadian, Zona

POLA_KODE = r"^[A-Za-z0-9]{2,8}$"
POLA_ID = r"^[A-Za-z0-9_.:\-]{1,120}$"
POLA_TOKEN = r"^[A-Za-z0-9_\-]{16,64}$"

KET_DALAM = "Termasuk radius rekomendasi saat ini"
KET_LUAR = "Tidak termasuk radius rekomendasi saat ini"


def st():
    return importlib.import_module("app.store")


def atribusi(k: Kejadian | None = None) -> dict:
    if k is None:
        return Atribusi().model_dump(mode="json")
    return Atribusi(waktu_terbit=k.waktu_terbit, diambil_pada=k.diambil_pada,
                    url_resmi=k.url_resmi).model_dump(mode="json")


def atribusi_zona(z: Zona) -> dict:
    return atribusi(st().kejadian(z.kejadian_id))


def zona_atau_404(zona_id: str) -> Zona:
    z = st().zona(zona_id)
    if z is None:
        raise HTTPException(404, "Zona tidak ditemukan")
    return z


def gunung_atau_404(kode: str):
    g = st().gunung(kode.upper())
    if g is None:
        raise HTTPException(404, "Gunung tidak ditemukan")
    return g


# rate limit per IP di memori (cukup untuk satu proses)
BATAS_PER_MENIT = 20
_jejak: dict[str, deque] = defaultdict(deque)
_kunci = threading.Lock()


def batasi(request: Request) -> None:
    ip = request.client.host if request.client else "?"
    kini = time.monotonic()
    with _kunci:
        q = _jejak[ip]
        while q and kini - q[0] > 60:
            q.popleft()
        if len(q) >= BATAS_PER_MENIT:
            raise HTTPException(429, "Terlalu banyak permintaan, coba lagi sebentar")
        q.append(kini)


def reset_batas() -> None:
    with _kunci:
        _jejak.clear()
