"""Mesin Jangkau: kejadian -> parser -> zona -> irisan -> diff -> paket.

Dipanggil scheduler untuk SETIAP Kejadian baru (app.engine.proses_kejadian).
- Hanya VAR (laporan berkala resmi) yang menetapkan zona: teks rekomendasi
  berbeda dari zona aktif -> zona baru. Teks rekomendasi di VEN bisa tertinggal
  dari VAR (Lewotobi 4 Nov 2024 masih 3,5 km saat VAR sudah 7 km), jadi VEN
  tidak mengganti zona; teksnya tetap tampil verbatim di linimasa.
- Teks sama -> zona aktif dipakai ulang.
- VEN/VONA/STATUS selalu menghasilkan paket memakai zona yang berlaku, walau
  status dan rekomendasi tidak berubah (kasus Anak Krakatau Sep 2026).
- VAR rutin dengan teks sama tidak membuat paket baru (cukup di linimasa).
"""
from __future__ import annotations

import importlib
import logging
import re
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

from app import parser
from app.engine.diff import diff_zona
from app.engine.paket import buat_id, buat_paket
from app.engine.zona import buat_geom, label_zona
from app.models import Gunung, Kejadian, Paket, Zona

log = logging.getLogger(__name__)


def _store():
    # diimpor saat dipakai agar tes bisa mengganti app.store
    return importlib.import_module("app.store")


@dataclass
class HasilProses:
    zona: Zona | None
    zona_baru: bool = False
    paket: list[Paket] = field(default_factory=list)
    durasi_detik: float = 0.0
    catatan: list[str] = field(default_factory=list)


def _norm(teks: str | None) -> str:
    """Untuk membandingkan saja: abaikan huruf besar, spasi, dan tanda baca."""
    return re.sub(r"[\W_]+", "", (teks or "").lower())


def buat_zona(k: Kejadian, g: Gunung) -> Zona:
    hasil = parser.parse(k.teks_rekomendasi or "")
    geom, catatan = buat_geom(hasil, g)
    kosong = geom.get("type") == "GeometryCollection" and not geom.get("geometries")
    return Zona(
        id=f"zona-{buat_id(k.id)}",
        kejadian_id=k.id,
        kode_gunung=g.kode,
        geom=geom,
        radius_km=hasil.radius_km,
        sektor=hasil.sektor,
        sektor_semua=hasil.sektor_semua,
        sungai=hasil.sungai,
        alasan_cek="; ".join(dict.fromkeys(
            ([hasil.alasan] if hasil.perlu_cek else []) + catatan)),
        perlu_cek=hasil.perlu_cek or bool(catatan) or kosong,
        label=label_zona(k.nomor, k.waktu_terbit.date().isoformat()),
        teks_asli=k.teks_rekomendasi or "",
        dibuat_pada=datetime.now(UTC),
    )


def proses_kejadian(k: Kejadian) -> HasilProses:
    mulai = time.perf_counter()
    st = _store()
    g = st.gunung(k.kode_gunung)
    if g is None:
        log.warning("Gunung %s tidak dikenal; kejadian %s dilewati", k.kode_gunung, k.id)
        return HasilProses(None, catatan=["gunung tidak dikenal"])

    aktif = st.zona_aktif(g.kode)
    zona, zona_baru = aktif, False
    teks_baru = k.jenis == "VAR" and _norm(k.teks_rekomendasi)
    if teks_baru and aktif is not None:
        sumber_aktif = st.kejadian(aktif.kejadian_id)
        if sumber_aktif is not None and sumber_aktif.waktu_terbit > k.waktu_terbit:
            teks_baru = ""  # laporan lebih lama dari zona aktif: jangan mundur
    if teks_baru and (aktif is None or _norm(aktif.teks_asli) != teks_baru):
        zona, zona_baru = buat_zona(k, g), True
        st.simpan_zona(zona)

    hasil = HasilProses(zona, zona_baru)
    if zona is None:
        hasil.catatan.append("belum ada rekomendasi untuk gunung ini; tidak ada paket")
    elif zona_baru or k.jenis in ("VEN", "VONA", "STATUS"):
        d = diff_zona(zona, g, st.zona_sebelumnya(g.kode, zona.id))
        hasil.paket = buat_paket(zona, k, d)
        if hasil.paket:
            st.simpan_paket(hasil.paket)
    else:
        hasil.catatan.append("rekomendasi tidak berubah; paket tidak dibuat ulang")

    hasil.durasi_detik = round(time.perf_counter() - mulai, 3)
    log.info("Kejadian %s: zona=%s baru=%s paket=%d (%.3f s)", k.id,
             zona.id if zona else None, zona_baru, len(hasil.paket), hasil.durasi_detik)
    return hasil
