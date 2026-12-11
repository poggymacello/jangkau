"""Daftar gunung dan linimasa kejadian."""
from __future__ import annotations

from fastapi import APIRouter, Path, Query

from app.api.umum import POLA_KODE, atribusi, gunung_atau_404, st

router = APIRouter(tags=["gunung"])


@router.get("/gunung")
def daftar_gunung():
    data = [g.model_dump(mode="json") for g in st().daftar_gunung()]
    return {"data": data, "atribusi": atribusi()}


@router.get("/gunung/{kode}/kejadian")
def kejadian_gunung(kode: str = Path(pattern=POLA_KODE),
                    limit: int = Query(50, ge=1, le=200)):
    g = gunung_atau_404(kode)
    s = st()
    daftar = s.daftar_kejadian(kode=g.kode, limit=limit)
    aktif = s.zona_aktif(g.kode)
    data = [k.model_dump(mode="json", exclude={"mentah_json"}) for k in daftar]
    return {
        "gunung": g.model_dump(mode="json"),
        "zona_aktif_id": aktif.id if aktif else None,
        "data": data,
        "atribusi": atribusi(daftar[0] if daftar else None),
    }
