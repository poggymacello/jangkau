"""Mesin Jangkau: kejadian -> parser -> zona -> irisan -> diff -> paket.

Dipanggil scheduler untuk SETIAP Kejadian baru (app.engine.proses_kejadian).
- Hanya VAR (laporan berkala resmi) yang menetapkan zona: teks rekomendasi
  berbeda dari zona aktif -> zona baru. Teks rekomendasi di VEN bisa tertinggal
  dari VAR (Lewotobi 4 Nov 2024 masih 3,5 km saat VAR sudah 7 km), jadi VEN
  tidak mengganti zona; teksnya tetap tampil verbatim di linimasa.
- Teks sama -> zona aktif dipakai ulang.
- Satu paket (lembar) aktif per lokasi per zona. Zona baru -> paket untuk setiap
  lokasi hasil diff (baru/tetap/keluar).
- VEN/VONA/STATUS saat zona tidak berubah tetap diproses setiap kali (kasus
  Anak Krakatau Sep 2026: status dan rekomendasi sama), tetapi cukup masuk
  linimasa lembar yang sudah ada: tanpa paket baru, jadi tanpa notifikasi baru.
  VAR rutin dengan teks sama cukup di linimasa dasbor.
- Paket baru di zona yang sama hanya untuk lokasi yang belum punya lembar
  (mis. data lokasi baru ditambahkan). Kirim ulang tetap lewat operator
  (POST /api/paket/kirim pada paket yang sama).
"""
from __future__ import annotations

import importlib
import logging
import re
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

from app import parser
from app.engine.diff import hitung_diff
from app.engine.irisan import irisan as irisan_zona  # alias: jangan timpa submodul irisan
from app.engine.paket import buat_id, buat_paket
from app.engine.zona import buat_geom, label_zona
from app.models import Gunung, Kejadian, Paket, Zona

log = logging.getLogger(__name__)

# Jenis kejadian yang tampil di linimasa lembar (GET /api/lembar/{token}) saat zona tidak berubah.
JENIS_LINIMASA_LEMBAR = ("VEN", "VONA", "STATUS")


def _store():
    # diimpor saat dipakai agar tes bisa mengganti app.store
    return importlib.import_module("app.store")


@dataclass
class HasilProses:
    zona: Zona | None
    zona_baru: bool = False
    paket: list[Paket] = field(default_factory=list)   # hanya paket yang baru dibuat
    linimasa: int = 0          # lembar aktif yang sudah ada dan kini memuat kejadian ini di linimasanya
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
    else:
        hasil.paket, sudah = _paket_lembar(zona, k, g, st)
        if hasil.paket:
            st.simpan_paket(hasil.paket)
        if not zona_baru:
            if hasil.paket:
                hasil.catatan.append(f"{len(hasil.paket)} lokasi di zona belum punya lembar; "
                                     "paket dibuat hanya untuk lokasi itu")
            if k.jenis in JENIS_LINIMASA_LEMBAR:
                hasil.linimasa = sudah
                hasil.catatan.append(f"zona tidak berubah; kejadian masuk linimasa {sudah} "
                                     "lembar aktif tanpa paket baru")
            else:
                hasil.catatan.append("rekomendasi tidak berubah; paket tidak dibuat ulang")

    hasil.durasi_detik = round(time.perf_counter() - mulai, 3)
    log.info("Kejadian %s: zona=%s baru=%s paket=%d linimasa=%d (%.3f s)", k.id,
             zona.id if zona else None, zona_baru, len(hasil.paket), hasil.linimasa,
             hasil.durasi_detik)
    return hasil


def _paket_lembar(zona: Zona, k: Kejadian, g: Gunung, st) -> tuple[list[Paket], int]:
    """Paket untuk lokasi zona yang belum punya lembar di zona ini, plus jumlah lembar yang sudah ada.

    Lokasi yang sudah punya paket di zona ini tidak dibuatkan paket lagi: kejadian baru cukup
    tampil di linimasa lembarnya (GET /api/lembar/{token}).
    """
    sudah = {p.lokasi_id for p in st.paket_zona(zona.id)}
    sekarang = irisan_zona(zona, g)
    if sudah and all(x.lokasi.id in sudah for x in sekarang):
        return [], len(sudah)   # jalur umum VEN/VONA berulang: tanpa irisan zona lama
    lama = st.zona_sebelumnya(g.kode, zona.id)
    d = hitung_diff(sekarang, irisan_zona(lama, g) if lama else None, lama.id if lama else None)
    baru = [p for p in buat_paket(zona, k, d) if p.lokasi_id not in sudah]
    return baru, len(sudah)
