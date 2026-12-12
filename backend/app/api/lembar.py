"""Kirim paket, lembar lokasi bertoken, tombol Diterima, halaman info publik."""
from __future__ import annotations

import logging
import re
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path
from pydantic import BaseModel, Field, StringConstraints

from app import auth, config, notify
from app.api.kutipan import kutipan_gunung
from app.api.umum import KET_DALAM, KET_LUAR, POLA_ID, POLA_TOKEN, atribusi, batasi, st
from app.engine import JENIS_LINIMASA_LEMBAR
from app.engine.irisan import cari_lokasi, di_dalam_zona, jarak_km
from app.engine.paket import buat_token, hash_token, kedaluwarsa
from app.models import Gunung, Lokasi, Zona

router = APIRouter(tags=["lembar"])
log = logging.getLogger(__name__)

MAKS_LINIMASA = 20
# VAR rutin (laporan berkala tiap 6 jam) tetap ada di linimasa dasbor; di lembar hanya VEN/VONA/
# STATUS, supaya erupsi tidak tenggelam di antara laporan rutin.


_ROMAWI = {"IV": 4, "III": 3, "II": 2, "I": 1}


def _level_replay(kode: str) -> tuple[int | None, str, str] | None:
    """Mode replay: level dari laporan replay terakhir (VAR/VEN), bukan level hari ini.

    Tanpa ini lembar replay Lewotobi Nov 2024 menampilkan "Level II" (status hari ini)
    padahal teks rekomendasi dan pemicunya Level III/IV.
    """
    for k in st().daftar_kejadian(kode=kode, limit=50):
        teks = k.level_teks or ""
        if k.jenis != "VONA" and teks.startswith("Level"):
            m = re.match(r"Level\s+(IV|III|II|I)\b", teks)
            return (_ROMAWI[m.group(1)] if m else None, teks, k.waktu_terbit.date().isoformat())
    return None


def _status_gunung(g: Gunung) -> dict:
    hasil = {"kode": g.kode, "nama": g.nama, "level": g.level,
             "status_teks": g.status_teks, "level_berlaku": g.level_berlaku,
             "sumber_level": "magma_terkini"}
    if config.JANGKAU_MODE == "replay":
        r = _level_replay(g.kode)
        if r:
            hasil.update(level=r[0], status_teks=r[1], level_berlaku=r[2], sumber_level="replay")
    return hasil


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


def _linimasa(z: Zona) -> dict:
    """VEN/VONA/STATUS sejak rekomendasi zona ini terbit sampai zona berikutnya (bila ada).

    Kejadian saat zona tidak berubah tidak membuat lembar baru; lembar yang sudah ada
    menampilkannya di sini.
    """
    s = st()
    sumber = s.kejadian(z.kejadian_id)
    if sumber is None:
        return {"sejak": None, "sampai": None, "jumlah": 0, "per_jenis": {}, "data": []}
    lanjut = s.zona_berikutnya(z.kode_gunung, z.id)
    sumber_lanjut = s.kejadian(lanjut.kejadian_id) if lanjut else None
    sampai = sumber_lanjut.waktu_terbit if sumber_lanjut else None
    data, per_jenis = s.kejadian_rentang(z.kode_gunung, sumber.waktu_terbit, sampai,
                                         MAKS_LINIMASA, JENIS_LINIMASA_LEMBAR)
    return {
        "sejak": sumber.waktu_terbit,
        "sampai": sampai,
        "jumlah": sum(per_jenis.values()),
        "per_jenis": per_jenis,
        "data": [{"jenis": x.jenis, "nomor": x.nomor, "waktu_terbit": x.waktu_terbit,
                  "level_teks": x.level_teks, "teks_ringkas": x.teks_ringkas,
                  "url_resmi": x.url_resmi} for x in data],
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
        # paket yang sama dikirim lagi = kirim ulang oleh operator (lembar tetap satu per zona)
        ulang = bool(s.konfirmasi_paket(p.id))
        token, k = buat_token(p.id)
        s.simpan_konfirmasi(k)
        # token mentah hanya keluar di sini (dan di pesan Web Push terenkripsi), tidak pernah disimpan
        hasil.append({"paket_id": p.id, "lokasi_id": p.lokasi_id, "konfirmasi_id": k.id,
                      "tautan": f"/l/{token}", "kedaluwarsa": k.kedaluwarsa.isoformat(),
                      "ulang": ulang})
        z = s.zona(p.zona_id)
        g = s.gunung(z.kode_gunung) if z else None
        lok = cari_lokasi(p.lokasi_id, g) if g else None
        pemberitahuan.append(notify.ItemPemberitahuan(
            lokasi_id=p.lokasi_id, lokasi_nama=lok.nama if lok else p.lokasi_id,
            gunung_nama=g.nama if g else "Gunung api", tautan=f"/l/{token}", ulang=ulang))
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
        "linimasa": _linimasa(z),
        "kutipan_resmi": kutipan_gunung(g.kode),
        "status_paket": p.status,
        **_posisi(lok, g),
        "sudah_diterima": k.diterima_pada is not None,
        "diterima_pada": k.diterima_pada,
        "kedaluwarsa": k.kedaluwarsa,
        "atribusi": atribusi(kej),
        "mode": config.JANGKAU_MODE,
    }


class BadanDiterima(BaseModel):
    """Opsional: jam tombol ditekan di HP. Dipakai bila konfirmasi tertunda karena tanpa sinyal."""
    ditekan_pada: datetime | None = None


@router.post("/lembar/{token}/diterima", dependencies=[Depends(batasi)])
def diterima(token: str = Path(pattern=POLA_TOKEN), body: BadanDiterima | None = None):
    k = konfirmasi_valid(token)
    if k.diterima_pada is not None:
        raise HTTPException(409, "Tautan ini sudah dipakai")
    waktu = datetime.now(UTC)
    t = body.ditekan_pada if body else None
    if t is not None:
        if t.tzinfo is None:
            t = t.replace(tzinfo=UTC)
        dikirim = k.dikirim_pada if k.dikirim_pada.tzinfo else k.dikirim_pada.replace(tzinfo=UTC)
        # jam HP tidak dipercaya penuh: dibatasi antara jam lembar dikirim dan sekarang
        waktu = min(max(t, dikirim), waktu)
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
            "mode": config.JANGKAU_MODE,
        }
    raise HTTPException(404, "Lokasi tidak ditemukan")
