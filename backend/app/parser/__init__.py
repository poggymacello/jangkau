"""Parser rekomendasi PVMBG: VERSI SEMENTARA (placeholder).

Ari (tim data) akan mengganti modul ini dengan parser lengkap. Tanda tangan
`parse(teks: str) -> HasilParser` WAJIB tetap sama agar engine tidak berubah.

Yang ditangani di sini hanya pola paling jelas:
- satu nilai "radius X km" (koma/titik desimal, juga "m"/"meter");
- "sektor <arah> sejauh X km" bentuk paling sederhana.
Selain itu: perlu_cek=True dengan alasan. Tidak ada angka yang ditebak.
"""
from __future__ import annotations

import re

from app.models import HasilParser, SektorParser

ARAH = ("timur laut", "tenggara", "barat daya", "barat laut", "utara", "timur", "selatan", "barat")

_ANGKA = r"(\d+(?:[.,]\d+)?)"
_RE_RADIUS = re.compile(rf"radius\s+(?:radial\s+)?{_ANGKA}\s*(km|kilometer|meter|m)\b", re.IGNORECASE)
_RE_SEKTOR = re.compile(
    rf"sektor\s+({'|'.join(ARAH)})\s+sejauh\s+{_ANGKA}\s*(km|kilometer)\b", re.IGNORECASE
)
# kata yang menandakan ada bagian lain yang belum bisa dipetakan placeholder ini
_RE_LAIN = re.compile(
    rf"sektor|arah\s+(?:{'|'.join(ARAH)})|bukaan kawah|sejauh|sempadan|tepi sungai|besuk"
    r"|pulau baru|garis\s+pantai",
    re.IGNORECASE,
)


def _km(angka: str, satuan: str) -> float:
    nilai = float(angka.replace(",", "."))
    return nilai / 1000 if satuan.lower() in ("m", "meter") else nilai


def parse(teks: str) -> HasilParser:
    teks = teks or ""
    radius_semua = {_km(a, s) for a, s in _RE_RADIUS.findall(teks)}
    sektor_semua = _RE_SEKTOR.findall(teks)

    radius = None
    alasan: list[str] = []
    if len(radius_semua) == 1:
        radius = radius_semua.pop()
    elif len(radius_semua) > 1:
        alasan.append("lebih dari satu nilai radius")

    sektor = None
    if len(sektor_semua) == 1:
        arah, angka, satuan = sektor_semua[0]
        sektor = SektorParser(arah=arah.lower(), km=_km(angka, satuan))
    elif len(sektor_semua) > 1:
        alasan.append("lebih dari satu sektor")

    # sisa teks setelah pola yang sudah terurai: masih ada sektor/sungai/arah?
    sisa = _RE_SEKTOR.sub("", teks) if sektor else teks
    if _RE_LAIN.search(sisa):
        alasan.append("ada sektor/arah/sungai yang belum terurai")

    if radius is None and sektor is None and not alasan:
        alasan.append("tidak ada radius atau sektor yang jelas")

    perlu_cek = bool(alasan)
    if radius is None and sektor is None:
        kepercayaan = 0.0
    elif perlu_cek:
        kepercayaan = 0.5
    else:
        kepercayaan = 0.9
    return HasilParser(
        radius_km=radius,
        sektor=sektor,
        kepercayaan=kepercayaan,
        perlu_cek=perlu_cek,
        alasan="; ".join(alasan) if alasan else "pola sederhana terurai",
        teks_asli=teks,
    )
