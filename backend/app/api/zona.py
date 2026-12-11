"""Zona rekomendasi: geometri, lokasi di dalamnya, diff, persetujuan operator."""
from __future__ import annotations

from fastapi import APIRouter, Path

from app import auth
from app.api.umum import POLA_ID, atribusi_zona, st, zona_atau_404
from app.engine.diff import diff_zona
from app.engine.irisan import LokasiZona, _lokasi_lokal, cari_lokasi, irisan
from app.engine.paket import kedaluwarsa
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
        "sektor_semua": [x.model_dump() for x in z.sektor_semua],
        "sungai": [x.model_dump() for x in z.sungai],
        "alasan_cek": z.alasan_cek,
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
        # False = data lokasi pra-hitung untuk gunung ini belum ada (bukan "tidak ada lokasi di zona")
        "data_lokasi_tersedia": bool(g and _lokasi_lokal(g)),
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


@router.post("/zona/{zona_id}/setujui")
def setujui(operator: auth.Operator, zona_id: str = Path(pattern=POLA_ID)):
    """Hanya operator yang masuk. Nama penyetuju diambil dari sesi, bukan dari isian."""
    z = zona_atau_404(zona_id)
    z = z.model_copy(update={"disetujui_oleh": operator})
    st().simpan_zona(z)
    return {"type": "Feature", "id": z.id, "geometry": z.geom, "properties": _properti(z),
            "teks_asli": z.teks_asli, "atribusi": atribusi_zona(z)}


@router.get("/zona/{zona_id}/paket")
def paket_zona(operator: auth.Operator, zona_id: str = Path(pattern=POLA_ID)):
    """Paket per lokasi + status konfirmasi. Hanya operator. Token/hash token tidak pernah keluar."""
    z = zona_atau_404(zona_id)
    s = st()
    g = s.gunung(z.kode_gunung)
    data = []
    jumlah = {"paket": 0, "terkirim": 0, "diterima": 0, "belum": 0, "belum_dikirim": 0}
    for p in s.paket_zona(z.id):
        lok = cari_lokasi(p.lokasi_id, g) if g else None
        konf = s.konfirmasi_paket(p.id)
        kiriman = [{
            "id": k.id,
            "dikirim_pada": k.dikirim_pada,
            "diterima_pada": k.diterima_pada,
            "kedaluwarsa": k.kedaluwarsa,
            "sudah_kedaluwarsa": k.diterima_pada is None and kedaluwarsa(k),
        } for k in konf]
        diterima = next((k["diterima_pada"] for k in kiriman if k["diterima_pada"]), None)
        jumlah["paket"] += 1
        if not kiriman:
            jumlah["belum_dikirim"] += 1
        else:
            jumlah["terkirim"] += 1
            jumlah["diterima" if diterima else "belum"] += 1
        data.append({
            "id": p.id, "lokasi_id": p.lokasi_id, "kejadian_id": p.kejadian_id,
            "status": p.status, "jarak_km": p.jarak_km, "dibuat_pada": p.dibuat_pada,
            "lokasi": ({"nama": lok.nama, "jenis": lok.jenis} if lok else None),
            "terkirim_pada": kiriman[-1]["dikirim_pada"] if kiriman else None,
            "diterima_pada": diterima,
            "kiriman": kiriman,
        })
    return {"zona_id": z.id, "label": z.label, "jumlah": jumlah, "data": data,
            "atribusi": atribusi_zona(z)}
