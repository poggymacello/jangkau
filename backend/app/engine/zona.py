"""Hasil parser + koordinat puncak -> geometri zona (GeoJSON, EPSG:4326).

Geometri dibangun di proyeksi azimuthal equidistant (AEQD) berpusat di puncak:
jarak dan azimut dari pusat tepat, jadi lingkaran radius dan irisan sektor
benar secara geodesik. Hasil dikembalikan ke lon/lat.
"""
from __future__ import annotations

import json
import math
import re
from functools import lru_cache

import numpy as np
import shapely
from pyproj import CRS, Transformer
from shapely.geometry import Point, Polygon, mapping
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from app.models import Gunung, HasilParser, SektorParser

# azimut (derajat dari utara, searah jarum jam)
AZIMUT = {
    "utara": 0.0, "timur laut": 45.0, "timur": 90.0, "tenggara": 135.0,
    "selatan": 180.0, "barat daya": 225.0, "barat": 270.0, "barat laut": 315.0,
}
LEBAR_OKTAN = 45.0
_SEGMEN = 128  # titik per lingkaran penuh


def _norm_arah(teks: str) -> str:
    t = re.sub(r"\s+", " ", teks.strip().lower())
    # "baratlaut" -> "barat laut", "timurlaut" -> "timur laut"
    t = re.sub(r"(barat|timur)(laut|daya)", r"\1 \2", t)
    return t


def rentang_azimut(arah: str) -> tuple[float, float] | None:
    """Arah -> (az_awal, az_akhir) searah jarum jam. None bila arah tidak jelas.

    Satu arah: oktan 45 derajat berpusat di arah itu.
    Rentang "A - B": dari A ke B lewat busur terpendek (min 45 derajat).
    """
    t = _norm_arah(arah)
    if t in AZIMUT:
        a = AZIMUT[t]
        return a - LEBAR_OKTAN / 2, a + LEBAR_OKTAN / 2
    bagian = [p.strip() for p in re.split(r"\s*[-–]\s*|\s+hingga\s+|\s+sampai\s+", t) if p.strip()]
    if len(bagian) == 2 and all(p in AZIMUT for p in bagian):
        a, b = AZIMUT[bagian[0]], AZIMUT[bagian[1]]
        selisih = (b - a) % 360
        if selisih > 180:  # busur terpendek ke arah sebaliknya
            a, b = b, a
            selisih = 360 - selisih
        if selisih < LEBAR_OKTAN:
            tengah = a + selisih / 2
            return tengah - LEBAR_OKTAN / 2, tengah + LEBAR_OKTAN / 2
        return a, a + selisih
    return None


@lru_cache(maxsize=64)
def _transformer(lat: float, lon: float) -> tuple[Transformer, Transformer]:
    aeqd = CRS.from_proj4(f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m +no_defs")
    ke = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
    dari = Transformer.from_crs(aeqd, "EPSG:4326", always_xy=True)
    return ke, dari


def _ubah(geom: BaseGeometry, tr: Transformer) -> BaseGeometry:
    def f(xy: np.ndarray) -> np.ndarray:
        if len(xy) == 1:  # titik tunggal: hindari peringatan numpy di pyproj
            return np.array([tr.transform(float(xy[0, 0]), float(xy[0, 1]))])
        x, y = tr.transform(xy[:, 0], xy[:, 1])
        return np.column_stack([x, y])
    return shapely.transform(geom, f)


def ke_lokal(geom: BaseGeometry, g: Gunung) -> BaseGeometry:
    return _ubah(geom, _transformer(g.lat, g.lon)[0])


def ke_lonlat(geom: BaseGeometry, g: Gunung) -> BaseGeometry:
    return _ubah(geom, _transformer(g.lat, g.lon)[1])


def _lingkaran(km: float) -> Polygon:
    return Point(0, 0).buffer(km * 1000, quad_segs=_SEGMEN // 4)


def _irisan_sektor(sektor: SektorParser) -> Polygon | None:
    rentang = rentang_azimut(sektor.arah)
    if rentang is None or sektor.km <= 0:
        return None
    a, b = rentang
    r = sektor.km * 1000
    n = max(4, int((b - a) / 360 * _SEGMEN) + 1)
    titik = [(0.0, 0.0)]
    for i in range(n + 1):
        az = math.radians(a + (b - a) * i / n)
        titik.append((r * math.sin(az), r * math.cos(az)))
    return Polygon(titik)


def _sektor_semua(hasil: HasilParser) -> list[SektorParser]:
    """Semua sektor yakin dari parser. Hasil lama (hanya `sektor`) tetap didukung."""
    semua = list(hasil.sektor_semua)
    if hasil.sektor and all((s.arah, s.km) != (hasil.sektor.arah, hasil.sektor.km) for s in semua):
        semua.insert(0, hasil.sektor)
    return semua


def geometri_lokal(hasil: HasilParser) -> tuple[BaseGeometry | None, list[str]]:
    """Geometri di AEQD (meter): gabungan radius + semua sektor yakin.

    Alur sungai dan radius dari pusat lain TIDAK digambar (belum ada geometri
    sungai/koordinat pusat lain); keduanya masuk catatan agar zona perlu_cek.
    """
    bagian: list[BaseGeometry] = []
    catatan: list[str] = []
    if hasil.radius_km and hasil.radius_km > 0:
        bagian.append(_lingkaran(hasil.radius_km))
    for s in _sektor_semua(hasil):
        w = _irisan_sektor(s)
        if w is None:
            catatan.append(f"arah sektor '{s.arah}' tidak jelas, tidak digambar")
        else:
            bagian.append(w)
    if hasil.sungai:
        catatan.append("alur sungai hanya ditampilkan sebagai teks, tidak digambar: "
                       + ", ".join(s.nama for s in hasil.sungai))
    if hasil.radius_lain:
        catatan.append("radius dari pusat lain tidak digambar: "
                       + ", ".join(f"{r.km:g} km dari {r.pusat}" for r in hasil.radius_lain))
    if not bagian:
        return None, catatan
    return unary_union(bagian), catatan


def buat_geom(hasil: HasilParser, g: Gunung) -> tuple[dict, list[str]]:
    """GeoJSON geometry lon/lat. Kosong (GeometryCollection) bila tidak ada yang terurai."""
    lokal, catatan = geometri_lokal(hasil)
    if lokal is None:
        return {"type": "GeometryCollection", "geometries": []}, catatan
    # tuple -> list agar aman di-JSON-kan dan dibandingkan
    return json.loads(json.dumps(mapping(ke_lonlat(lokal, g)))), catatan


def label_zona(nomor: str, tanggal: str | None = None) -> str:
    label = f"Berdasarkan rekomendasi PVMBG no. {nomor}"
    return f"{label}, tgl {tanggal}" if tanggal else label
