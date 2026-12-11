"""Langganan notifikasi untuk penanggung jawab lokasi (PRD F12).

Pemegang tautan lembar yang masih berlaku boleh mendaftarkan perangkatnya (Web Push) untuk
lokasi itu. Tidak ada akun, nama, atau nomor telepon yang disimpan: hanya endpoint push
peramban dan kunci enkripsinya.
"""
from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, StringConstraints

from app.api.lembar import konfirmasi_valid
from app.api.umum import POLA_TOKEN, batasi, st
from app.models import Langganan
from app.notify import ntfy, webpush

router = APIRouter(tags=["notifikasi"])

MAKS_PER_LOKASI = 50
_B64URL = r"^[A-Za-z0-9_\-=]+$"


class KunciLangganan(BaseModel):
    p256dh: Annotated[str, StringConstraints(pattern=_B64URL, min_length=40, max_length=200)]
    auth: Annotated[str, StringConstraints(pattern=_B64URL, min_length=16, max_length=64)]


class PermintaanLangganan(BaseModel):
    endpoint: Annotated[str, StringConstraints(max_length=1000)]
    keys: KunciLangganan


class PermintaanHapus(BaseModel):
    endpoint: Annotated[str, StringConstraints(max_length=1000)]


def _id(endpoint: str) -> str:
    return hashlib.sha256(endpoint.encode()).hexdigest()[:32]


@router.get("/notifikasi/kunci")
def kunci():
    """Kunci publik VAPID untuk PushManager.subscribe(). Kunci publik memang boleh dibagikan."""
    return {"webpush": webpush.aktif(), "vapid_public_key": webpush.kunci_publik() if webpush.aktif() else None,
            "ntfy": ntfy.aktif()}


def _lokasi_dari_token(token: str) -> str:
    k = konfirmasi_valid(token)
    p = st().paket(k.paket_id)
    if p is None:
        raise HTTPException(404, "Paket tidak ditemukan")
    return p.lokasi_id


@router.post("/lembar/{token}/langganan", dependencies=[Depends(batasi)])
def langganan(body: PermintaanLangganan, token: str = Path(pattern=POLA_TOKEN)):
    if not webpush.aktif():
        raise HTTPException(503, "Notifikasi Web Push belum dikonfigurasi di server")
    if not webpush.endpoint_diizinkan(body.endpoint):
        raise HTTPException(422, "Endpoint push tidak dikenal")
    lokasi_id = _lokasi_dari_token(token)
    s = st()
    lid = _id(body.endpoint)
    sudah = any(x.id == lid for x in s.langganan_lokasi(lokasi_id))
    if not sudah and s.jumlah_langganan(lokasi_id) >= MAKS_PER_LOKASI:
        raise HTTPException(409, "Batas perangkat untuk lokasi ini sudah tercapai")
    s.simpan_langganan(Langganan(id=lid, lokasi_id=lokasi_id, endpoint=body.endpoint,
                                 p256dh=body.keys.p256dh, auth=body.keys.auth,
                                 dibuat_pada=datetime.now(UTC)))
    return {"lokasi_id": lokasi_id, "aktif": True}


@router.post("/lembar/{token}/langganan/hapus", dependencies=[Depends(batasi)])
def hapus(body: PermintaanHapus, token: str = Path(pattern=POLA_TOKEN)):
    lokasi_id = _lokasi_dari_token(token)
    s = st()
    lid = _id(body.endpoint)
    ada = any(x.id == lid for x in s.langganan_lokasi(lokasi_id))
    if ada:
        s.hapus_langganan(lid)
    return {"lokasi_id": lokasi_id, "aktif": False}
