"""Daftar gunung dan linimasa kejadian."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Path, Query

from app.api.umum import POLA_KODE, atribusi, atribusi_zona, gunung_atau_404, st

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


@router.get("/gunung/{kode}/zona-aktif")
def zona_aktif(kode: str = Path(pattern=POLA_KODE)):
    """Ringkasan zona yang berlaku sekarang (tanpa geometri; geometri lewat /zona/{id})."""
    g = gunung_atau_404(kode)
    z = st().zona_aktif(g.kode)
    if z is None:
        raise HTTPException(404, "Belum ada zona rekomendasi untuk gunung ini")
    return {
        "id": z.id,
        "kode_gunung": z.kode_gunung,
        "kejadian_id": z.kejadian_id,
        "label": z.label,
        "teks_asli": z.teks_asli,
        "radius_km": z.radius_km,
        "sektor": z.sektor.model_dump() if z.sektor else None,
        "sektor_semua": [x.model_dump() for x in z.sektor_semua],
        "sungai": [x.model_dump() for x in z.sungai],
        "alasan_cek": z.alasan_cek,
        "perlu_cek": z.perlu_cek,
        "disetujui_oleh": z.disetujui_oleh,
        "dibuat_pada": z.dibuat_pada.isoformat(),
        "atribusi": atribusi_zona(z),
    }
