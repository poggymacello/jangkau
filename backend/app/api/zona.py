"""Zona rekomendasi: geometri, lokasi di dalamnya, diff, persetujuan operator."""
from __future__ import annotations

from fastapi import APIRouter, Path
from pydantic import BaseModel, Field

from app.api.umum import POLA_ID, atribusi_zona, st, zona_atau_404
from app.engine.diff import diff_zona
from app.engine.irisan import LokasiZona, irisan
from app.models import Zona

router = APIRouter(tags=["zona"])

CATATAN_ZONA = ("Zona digambar dari teks rekomendasi resmi. Teks asli adalah acuan; "
                "lokasi di luar garis tidak termasuk radius rekomendasi saat ini.")


def _properti(z: Zona) -> dict:
    return {
        "label": z.label,
        "teks_asli": z.teks_asli,
        "kode_gunung": z.kode_gunung,
        "kejadian_id": z.kejadian_id,
        "radius_km": z.radius_km,
        "sektor": z.sektor.model_dump() if z.sektor else None,
        "perlu_cek": z.perlu_cek,
        "disetujui_oleh": z.disetujui_oleh,
        "dibuat_pada": z.dibuat_pada.isoformat(),
        "catatan": CATATAN_ZONA,
    }


def _lz(x: LokasiZona) -> dict:
    lok = x.lokasi
    return {
        "id": lok.id, "jenis": lok.jenis, "nama": lok.nama, "sumber": lok.sumber,
        "kode_desa": lok.kode_desa, "penduduk": lok.penduduk, "geom": lok.geom,
        "cakupan": x.cakupan, "perlu_verifikasi": x.cakupan == "sebagian",
        "jarak_km": x.jarak_km,
    }


@router.get("/zona/{zona_id}")
def ambil_zona(zona_id: str = Path(pattern=POLA_ID)):
    z = zona_atau_404(zona_id)
    return {
        "type": "Feature",
        "id": z.id,
        "geometry": z.geom,
        "properties": _properti(z),
        "teks_asli": z.teks_asli,
        "atribusi": atribusi_zona(z),
    }


@router.get("/zona/{zona_id}/lokasi")
def lokasi_zona(zona_id: str = Path(pattern=POLA_ID)):
    z = zona_atau_404(zona_id)
    g = st().gunung(z.kode_gunung)
    daftar = irisan(z, g) if g else []
    ringkas: dict[str, int] = {}
    for x in daftar:
        ringkas[x.lokasi.jenis] = ringkas.get(x.lokasi.jenis, 0) + 1
    return {
        "zona_id": z.id, "label": z.label, "teks_asli": z.teks_asli, "perlu_cek": z.perlu_cek,
        "jumlah_per_jenis": ringkas,
        "data": [_lz(x) for x in daftar],
        "atribusi": atribusi_zona(z),
    }


@router.get("/zona/{zona_id}/diff")
def diff(zona_id: str = Path(pattern=POLA_ID)):
    z = zona_atau_404(zona_id)
    s = st()
    g = s.gunung(z.kode_gunung)
    lama = s.zona_sebelumnya(z.kode_gunung, z.id)
    if g is None:
        hasil_baru, hasil_tetap, hasil_keluar = [], [], []
    else:
        d = diff_zona(z, g, lama)
        hasil_baru, hasil_tetap, hasil_keluar = d.baru, d.tetap, d.keluar
    return {
        "zona_id": z.id, "label": z.label, "teks_asli": z.teks_asli,
        "zona_sebelumnya": ({"id": lama.id, "label": lama.label, "teks_asli": lama.teks_asli}
                            if lama else None),
        "baru": [_lz(x) for x in hasil_baru],
        "tetap": [_lz(x) for x in hasil_tetap],
        "keluar": [_lz(x) for x in hasil_keluar],
        "atribusi": atribusi_zona(z),
    }


class Persetujuan(BaseModel):
    oleh: str = Field(min_length=2, max_length=80, pattern=r"^[\w .,'()/\-]+$")


@router.post("/zona/{zona_id}/setujui")
def setujui(body: Persetujuan, zona_id: str = Path(pattern=POLA_ID)):
    z = zona_atau_404(zona_id)
    z = z.model_copy(update={"disetujui_oleh": body.oleh.strip()})
    st().simpan_zona(z)
    return {"type": "Feature", "id": z.id, "geometry": z.geom, "properties": _properti(z),
            "teks_asli": z.teks_asli, "atribusi": atribusi_zona(z)}
