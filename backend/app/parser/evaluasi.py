"""Penilaian parser terhadap korpus berlabel tangan (`korpus/*.json`).

Dipakai oleh tes regresi (`tests/test_parser.py`) dan `scripts/laporan_parser.py`.

Kategori per teks (saling lepas):
- "benar": semua bagian sama dengan label (radius, pusat, sektor, sungai,
  radius pusat lain, perlu_cek).
- "perlu_cek": belum sama dengan label, tetapi parser menandai perlu_cek, jadi
  zona tertahan sampai operator memeriksa teks asli dan menyetujui.
- "salah": belum sama dengan label dan parser TIDAK menandai perlu_cek.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from app.models import HasilParser
from app.parser import parse

DIR_KORPUS = Path(__file__).resolve().parent / "korpus"
# teks dokumentasi lain; aturan parser TIDAK disesuaikan dengan teks ini
DIR_UJI = Path(__file__).resolve().parent / "korpus_uji"


def muat_korpus(folder: Path = DIR_KORPUS) -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))]


def _km(x) -> float | None:
    return None if x is None else round(float(x), 4)


def _ringkas(h: HasilParser | dict) -> dict:
    d = h.model_dump() if isinstance(h, HasilParser) else h
    return {
        "radius_km": _km(d.get("radius_km")),
        "pusat": d.get("pusat") if d.get("radius_km") is not None else None,
        "sektor_semua": sorted((s["arah"], _km(s["km"])) for s in d.get("sektor_semua", [])),
        "sungai": sorted((s["nama"].lower(), _km(s.get("jarak_km")), _km(s.get("sempadan_m")))
                         for s in d.get("sungai", [])),
        "radius_lain": sorted((_km(r["km"]), r["pusat"].lower()) for r in d.get("radius_lain", [])),
        "perlu_cek": bool(d.get("perlu_cek")),
    }


@dataclass
class Nilai:
    entri: dict
    hasil: HasilParser
    kategori: str             # benar | perlu_cek | salah
    beda: list[str]           # bagian yang tidak sama dengan label
    gambar_sesuai: bool       # radius + sektor (bagian yang digambar) sama dengan label


def nilai(entri: dict) -> Nilai:
    h = parse(entri["teks"])
    dapat, mau = _ringkas(h), _ringkas(entri["harapan"])
    beda = [k for k in mau if dapat[k] != mau[k]]
    gambar_sesuai = dapat["radius_km"] == mau["radius_km"] and dapat["sektor_semua"] == mau["sektor_semua"]
    if not beda:
        kategori = "benar"
    elif h.perlu_cek:
        kategori = "perlu_cek"
    else:
        kategori = "salah"
    return Nilai(entri, h, kategori, beda, gambar_sesuai)


def nilai_semua(folder: Path = DIR_KORPUS) -> list[Nilai]:
    return [nilai(e) for e in muat_korpus(folder)]


def uraian_beda(n: Nilai) -> str:
    dapat, mau = _ringkas(n.hasil), _ringkas(n.entri["harapan"])
    return "; ".join(f"{k}: dapat {dapat[k]!r}, label {mau[k]!r}" for k in n.beda)
