"""Geometri alur sungai pra-hitung (data/sungai/{KODE}.geojson dari tim data).

Format berkas: FeatureCollection, satu LineString/MultiLineString per sungai (garis
tengah alur dari OSM), urut dari hulu ke hilir, dipotong pada jarak tertentu dari puncak.
Properti yang dipakai: `id`, `nama`, `alias`, `sumber`. Properti lain (mis.
`disebut_sebagai`) sengaja diabaikan: larangan atau tidaknya ditentukan dari teks
rekomendasi, bukan dari berkas data.

Berkas tidak ada atau rusak -> daftar kosong; engine tetap jalan tanpa koridor sungai.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from pathlib import Path

from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry

from app import config

log = logging.getLogger(__name__)

DIR_SUNGAI: Path = config.ROOT / "data" / "sungai"

_RE_AWALAN = re.compile(r"^(?:sungai|kali|s\.|k\.)\s*")


@dataclass(frozen=True)
class AlurSungai:
    id: str
    nama: str
    alias: tuple[str, ...]
    sumber: str
    geom: BaseGeometry       # lon/lat (EPSG:4326)

    @property
    def garis(self) -> bool:
        """True bila geometri berupa garis tengah alur (bukan poligon tepi sungai)."""
        return self.geom.geom_type in ("LineString", "MultiLineString")


def norm_nama(nama: str) -> str:
    """'Sungai Besuk  Kobokan' -> 'besuk kobokan'. Huruf kecil, tanpa awalan sungai/kali/s./k."""
    t = re.sub(r"\s+", " ", nama.strip().lower())
    return _RE_AWALAN.sub("", t).strip()


# cache: (path, mtime) -> daftar alur
_cache: dict[tuple[str, float], list[AlurSungai]] = {}


def muat_sungai(kode: str) -> list[AlurSungai]:
    path = DIR_SUNGAI / f"{kode.upper()}.geojson"
    if not path.exists():
        return []
    kunci = (str(path), path.stat().st_mtime)
    if kunci in _cache:
        return _cache[kunci]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        log.warning("Data sungai %s tidak terbaca (%s); koridor tidak digambar", kode, e)
        return []
    hasil: list[AlurSungai] = []
    for i, f in enumerate(data.get("features", [])):
        p = f.get("properties") or {}
        try:
            geom = shape(f["geometry"])
            if geom.is_empty or not p.get("nama"):
                raise ValueError("geometri kosong atau tanpa nama")
            hasil.append(AlurSungai(
                id=str(p.get("id") or f"{kode}-sungai-{i}"),
                nama=str(p["nama"]),
                alias=tuple(str(a) for a in p.get("alias") or []),
                sumber=str(p.get("sumber") or "tidak diketahui"),
                geom=geom,
            ))
        except (KeyError, ValueError, TypeError, AttributeError) as e:
            log.warning("Fitur sungai %s #%d dilewati: %s", kode, i, e)
    _cache[kunci] = hasil
    return hasil


def cari_sungai(nama: str, kode: str) -> AlurSungai | None:
    """Cocokkan nama dari parser dengan `nama` atau `alias` di berkas data."""
    n = norm_nama(nama)
    for alur in muat_sungai(kode):
        if n in {norm_nama(alur.nama), *(norm_nama(a) for a in alur.alias)}:
            return alur
    return None
