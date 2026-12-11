"""Kendali replay untuk demo dan pengembangan dashboard. Hanya operator, hanya JANGKAU_MODE=replay.

Di mode live semua rute ini menjawab 404, jadi tidak bisa dipakai untuk memicu panggilan ke API MAGMA.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import auth, config
from app.gateway import sumber as sumber_mod

router = APIRouter(prefix="/replay", tags=["replay"])

MAKS_LANGKAH = 600


def _sumber_replay() -> sumber_mod.SumberReplay:
    if config.JANGKAU_MODE != "replay":
        raise HTTPException(404, "Tidak tersedia")
    src = sumber_mod.get_sumber()
    if not isinstance(src, sumber_mod.SumberReplay):
        raise HTTPException(404, "Tidak tersedia")
    return src


class PermintaanLangkah(BaseModel):
    n: int = Field(1, ge=1, le=MAKS_LANGKAH)
    jenis: Literal["VAR", "VEN", "VONA"] | None = None   # maju sampai kejadian jenis ini
    skenario: str | None = Field(None, pattern=r"^[a-z0-9_]{1,60}$")  # ganti skenario dulu (mulai dari awal)


@router.get("/status")
def status(_operator: auth.Operator):
    src = _sumber_replay()
    return {**src.status(), "skenario_tersedia": ["semua", *sumber_mod.daftar_skenario()]}


@router.post("/langkah")
def langkah(body: PermintaanLangkah, _operator: auth.Operator):
    from app import scheduler

    src = _sumber_replay()
    if body.skenario and body.skenario != src.skenario:
        if body.skenario != "semua" and body.skenario not in sumber_mod.daftar_skenario():
            raise HTTPException(404, "Skenario tidak dikenal")
        src.pilih_skenario(body.skenario)

    baru: list[str] = []
    galat: list[str] = []
    langkah_jalan = 0
    batas = MAKS_LANGKAH if body.jenis else body.n
    while langkah_jalan < batas:
        berikut = src.status()["berikut"]
        if berikut is None:
            break
        r = scheduler.run_once(refresh_gunung=langkah_jalan == 0)
        langkah_jalan += 1
        baru.extend(r.get("baru", []))
        galat.extend(r.get("galat", []))
        if body.jenis and berikut["jenis"] == body.jenis:
            break
    if langkah_jalan == 0:  # replay sudah habis: tetap muat daftar gunung
        scheduler.run_once(refresh_gunung=True, maju=False)
    return {"langkah": langkah_jalan, "baru": baru, "galat": galat, "replay": src.status()}
