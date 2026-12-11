"""Kartu kutipan resmi bertanggal (PRD F10).

Operator menyalin kalimat resmi apa adanya (mis. siaran pers Badan Geologi) beserta sumber,
tautan, dan waktu terbit. Jangkau tidak menulis ulang, meringkas, atau menafsirkan kutipan.
Kutipan yang keliru ditarik (tetap tercatat), tidak dihapus.
"""
from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from app import auth
from app.api.umum import POLA_ID, POLA_KODE, atribusi, gunung_atau_404, st
from app.models import KutipanResmi

router = APIRouter(tags=["kutipan"])
log = logging.getLogger(__name__)


def _https(url: str) -> str:
    if not url.startswith("https://") or any(c.isspace() for c in url):
        raise ValueError("tautan sumber harus https dan tanpa spasi")
    return url


class PermintaanKutipan(BaseModel):
    kode_gunung: Annotated[str, StringConstraints(pattern=POLA_KODE)]
    teks: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=1500)]
    sumber_nama: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=160)]
    sumber_url: Annotated[str, StringConstraints(max_length=500), AfterValidator(_https)]
    terbit_pada: datetime = Field(description="Waktu rilis resmi (ISO 8601 dengan zona waktu)")


def publik(k: KutipanResmi) -> dict:
    return {"id": k.id, "kode_gunung": k.kode_gunung, "teks": k.teks,
            "sumber_nama": k.sumber_nama, "sumber_url": k.sumber_url,
            "terbit_pada": k.terbit_pada, "dicatat_pada": k.dibuat_pada}


def kutipan_gunung(kode: str) -> list[dict]:
    return [publik(k) for k in st().daftar_kutipan(kode)]


@router.get("/gunung/{kode}/kutipan")
def daftar(kode: str = Path(pattern=POLA_KODE)):
    g = gunung_atau_404(kode)
    return {"data": kutipan_gunung(g.kode), "atribusi": atribusi()}


@router.post("/kutipan", status_code=201)
def tambah(body: PermintaanKutipan, operator: auth.Operator):
    g = gunung_atau_404(body.kode_gunung)
    terbit = body.terbit_pada if body.terbit_pada.tzinfo else body.terbit_pada.replace(tzinfo=UTC)
    if terbit > datetime.now(UTC):
        raise HTTPException(422, "Waktu terbit tidak boleh di masa depan")
    k = KutipanResmi(
        id=f"kutipan-{secrets.token_hex(6)}", kode_gunung=g.kode, teks=body.teks,
        sumber_nama=body.sumber_nama, sumber_url=body.sumber_url, terbit_pada=terbit,
        dibuat_oleh=operator, dibuat_pada=datetime.now(UTC),
    )
    st().simpan_kutipan(k)
    log.info("Operator %s menambah kutipan %s untuk %s", operator, k.id, g.kode)
    return publik(k)


@router.post("/kutipan/{kutipan_id}/tarik")
def tarik(operator: auth.Operator, kutipan_id: str = Path(pattern=POLA_ID)):
    s = st()
    k = s.kutipan(kutipan_id)
    if k is None:
        raise HTTPException(404, "Kutipan tidak ditemukan")
    if k.ditarik_pada is None:
        k.ditarik_pada = datetime.now(UTC)
        s.simpan_kutipan(k)
        log.info("Operator %s menarik kutipan %s", operator, k.id)
    return {"id": k.id, "ditarik_pada": k.ditarik_pada}
