"""Kirim paket, lembar lokasi bertoken, tombol Diterima, halaman info publik."""
from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path
from pydantic import BaseModel, Field, StringConstraints

from app import auth, notify
from app.api.kutipan import kutipan_gunung
from app.api.umum import KET_DALAM, KET_LUAR, POLA_ID, POLA_TOKEN, atribusi, batasi, st
from app.engine.irisan import cari_lokasi, di_dalam_zona, jarak_km
from app.engine.paket import buat_token, hash_token, kedaluwarsa
from app.models import Gunung, Lokasi

router = APIRouter(tags=["lembar"])
log = logging.getLogger(__name__)


def _status_gunung(g: Gunung) -> dict:
    return {"kode": g.kode, "nama": g.nama, "level": g.level,
            "status_teks": g.status_teks, "level_berlaku": g.level_berlaku}


def _lokasi_publik(lok: Lokasi) -> dict:
    return {"id": lok.id, "jenis": lok.jenis, "nama": lok.nama, "sumber": lok.sumber}


def _posisi(lok: Lokasi | None, g: Gunung) -> dict:
    """Jarak ke kawah + apakah di dalam zona yang berlaku sekarang."""
    aktif = st().zona_aktif(g.kode)
    if lok is None or aktif is None:
        return {"jarak_km": jarak_km(lok, g) if lok else None, "dalam_zona": None,
                "keterangan_zona": None, "zona_aktif": None}
    dalam = di_dalam_zona(lok, aktif, g)
    return {
        "jarak_km": jarak_km(lok, g),
        "dalam_zona": dalam,
        "keterangan_zona": KET_DALAM if dalam else KET_LUAR,
        "zona_aktif": {"id": aktif.id, "label": aktif.label, "teks_asli": aktif.teks_asli},
    }


class PermintaanKirim(BaseModel):
    paket_ids: list[Annotated[str, StringConstraints(pattern=POLA_ID)]] = Field(
        min_length=1, max_length=500)


@router.post("/paket/kirim")
def kirim(body: PermintaanKirim, operator: auth.Operator, latar: BackgroundTasks):
    s = st()
    daftar = []
    for pid in dict.fromkeys(body.paket_ids):
        p = s.paket(pid)
        if p is None:
            raise HTTPException(404, f"Paket {pid} tidak ditemukan")
        z = s.zona(p.zona_id)
        if z is None:
            raise HTTPException(404, f"Zona paket {pid} tidak ditemukan")
        if z.perlu_cek and not z.disetujui_oleh:
            raise HTTPException(409, f"Zona {z.id} perlu dicek dan disetujui operator dulu")
        daftar.append(p)
    hasil = []
    pemberitahuan: list[notify.ItemPemberitahuan] = []
    langganan = 0
    for p in daftar:
        token, k = buat_token(p.id)
        s.simpan_konfirmasi(k)
        # token mentah hanya keluar di sini (dan di pesan Web Push terenkripsi), tidak pernah disimpan
        hasil.append({"paket_id": p.id, "lokasi_id": p.lokasi_id, "konfirmasi_id": k.id,
                      "tautan": f"/l/{token}", "kedaluwarsa": k.kedaluwarsa.isoformat()})
        z = s.zona(p.zona_id)
        g = s.gunung(z.kode_gunung) if z else None
        lok = cari_lokasi(p.lokasi_id, g) if g else None
        pemberitahuan.append(notify.ItemPemberitahuan(
            lokasi_id=p.lokasi_id, lokasi_nama=lok.nama if lok else p.lokasi_id,
            gunung_nama=g.nama if g else "Gunung api", tautan=f"/l/{token}"))
        langganan += s.jumlah_langganan(p.lokasi_id)
    if notify.webpush.aktif() or notify.ntfy.aktif():
        latar.add_task(notify.beri_tahu, pemberitahuan)
    log.info("Operator %s mengirim %d paket", operator, len(hasil))
    return {"data": hasil, "dikirim_oleh": operator,
            "notifikasi": {"webpush": notify.webpush.aktif(), "perangkat_berlangganan": langganan,
                           "ntfy": notify.ntfy.aktif()}}


def konfirmasi_valid(token: str):
    k = st().konfirmasi_by_hash(hash_token(token))
    if k is None:
        raise HTTPException(404, "Tautan tidak dikenal")
    if kedaluwarsa(k):
        raise HTTPException(410, "Tautan sudah kedaluwarsa")
    return k


@router.get("/lembar/{token}", dependencies=[Depends(batasi)])
def lembar(token: str = Path(pattern=POLA_TOKEN)):
    s = st()
    k = konfirmasi_valid(token)
    p = s.paket(k.paket_id)
    if p is None:
        raise HTTPException(404, "Paket tidak ditemukan")
    z = s.zona(p.zona_id)
    kej = s.kejadian(p.kejadian_id)
    g = s.gunung(z.kode_gunung) if z else None
    if z is None or g is None:
        raise HTTPException(404, "Data zona tidak lengkap")
    lok = cari_lokasi(p.lokasi_id, g)
    return {
        "lokasi": _lokasi_publik(lok) if lok else {"id": p.lokasi_id},
        "gunung": _status_gunung(g),
        "kejadian": ({"jenis": kej.jenis, "nomor": kej.nomor, "waktu_terbit": kej.waktu_terbit,
                      "level_teks": kej.level_teks, "teks_ringkas": kej.teks_ringkas}
                     if kej else None),
        "rekomendasi": {"label": z.label, "teks_asli": z.teks_asli},
        "kutipan_resmi": kutipan_gunung(g.kode),
        "status_paket": p.status,
        **_posisi(lok, g),
        "sudah_diterima": k.diterima_pada is not None,
        "diterima_pada": k.diterima_pada,
        "kedaluwarsa": k.kedaluwarsa,
        "atribusi": atribusi(kej),
    }


@router.post("/lembar/{token}/diterima", dependencies=[Depends(batasi)])
def diterima(token: str = Path(pattern=POLA_TOKEN)):
    k = konfirmasi_valid(token)
    if k.diterima_pada is not None:
        raise HTTPException(409, "Tautan ini sudah dipakai")
    waktu = datetime.now(UTC)
    st().tandai_diterima(k.id, waktu)
    return {"paket_id": k.paket_id, "diterima_pada": waktu}


@router.get("/info/{lokasi_id}")
def info(lokasi_id: str = Path(pattern=POLA_ID)):
    s = st()
    for g in s.daftar_gunung():
        lok = cari_lokasi(lokasi_id, g)
        if lok is None:
            continue
        kejadian = s.daftar_kejadian(kode=g.kode, limit=5)
        return {
            "lokasi": _lokasi_publik(lok),
            "gunung": _status_gunung(g),
            **_posisi(lok, g),
            "kutipan_resmi": kutipan_gunung(g.kode),
            "kejadian_terakhir": [
                {"jenis": x.jenis, "nomor": x.nomor, "waktu_terbit": x.waktu_terbit,
                 "level_teks": x.level_teks, "url_resmi": x.url_resmi} for x in kejadian],
            "atribusi": atribusi(kejadian[0] if kejadian else None),
        }
    raise HTTPException(404, "Lokasi tidak ditemukan")
