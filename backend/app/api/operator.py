"""Masuk/keluar operator BPBD."""
from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app import auth

router = APIRouter(prefix="/operator", tags=["operator"])


class PermintaanMasuk(BaseModel):
    nama: str = Field(pattern=auth.POLA_NAMA.pattern)
    sandi: str = Field(min_length=8, max_length=200)


@router.post("/masuk")
def masuk(body: PermintaanMasuk, request: Request):
    s = auth.masuk(body.nama, body.sandi, request)
    return {"token": s.token, "tipe": "Bearer", "nama": s.nama,
            "kedaluwarsa": datetime.fromtimestamp(s.kedaluwarsa, UTC).isoformat()}


@router.post("/keluar")
def keluar(nama: auth.Operator, cred: auth.Kredensial):
    if cred:
        auth.keluar(cred.credentials)
    return {"ok": True, "nama": nama}


@router.get("/saya")
def saya(nama: auth.Operator):
    return {"nama": nama}
