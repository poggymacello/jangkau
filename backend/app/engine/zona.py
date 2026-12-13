"""Hasil parser + koordinat puncak -> geometri zona (GeoJSON, EPSG:4326).

Geometri dibangun di proyeksi azimuthal equidistant (AEQD) berpusat di puncak:
jarak dan azimut dari pusat tepat, jadi lingkaran radius dan irisan sektor
benar secara geodesik. Hasil dikembalikan ke lon/lat.

Alur sungai digambar bila teks menyebut jaraknya dan data/sungai/{KODE}.geojson
punya geometrinya (lihat `_koridor_sungai`). Semua asumsi yang tidak tertulis di
teks (lebar koridor, ujung sempadan, garis tengah vs tepi sungai) masuk catatan,
jadi zona tetap perlu_cek dan menunggu persetujuan operator.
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

from app.engine.sungai import AlurSungai, cari_sungai
from app.models import Gunung, HasilParser, SektorParser, SungaiParser

# azimut (derajat dari utara, searah jarum jam)
AZIMUT = {
    "utara": 0.0, "timur laut": 45.0, "timur": 90.0, "tenggara": 135.0,
    "selatan": 180.0, "barat daya": 225.0, "barat": 270.0, "barat laut": 315.0,
}
LEBAR_OKTAN = 45.0
_SEGMEN = 128  # titik per lingkaran penuh
# Lebar koridor (meter, kiri dan kanan alur) di dalam "sejauh N km" bila teks tidak
# menyebut sempadan. Bila sempadan disebut, lebar dalam = sempadan: larangan di dalam
# N km lebih ketat dari sempadan di luarnya, jadi tidak boleh lebih sempit.
LEBAR_KORIDOR_BAWAAN_M = 500.0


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


def _angka(x: float) -> str:
    return f"{round(x, 1):g}"


def _koridor_sungai(s: SungaiParser, alur: AlurSungai, g: Gunung
                    ) -> tuple[BaseGeometry | None, list[str]]:
    """Koridor satu sungai di AEQD (meter) + catatan asumsinya.

    Bentuk teks yang ditangani (Semeru, Des 2026): "di sepanjang Besuk Kobokan, sejauh
    13 km dari puncak. Di luar jarak tersebut ... 500 meter dari tepi sungai".
    - jarak_km (jarak lurus dari puncak): koridor di sepanjang alur sampai jarak itu.
      Lebarnya tidak disebut teks: dipakai sempadan bila ada, selain itu bawaan.
    - sempadan_m: di luar jarak_km, sempadan dari alur sampai ujung data sungai.
      Ujungnya tidak disebut teks. Angka "berpotensi ... hingga N km" adalah jangkauan
      potensi, bukan batas larangan, jadi tidak dipakai sebagai ujung.
    Sungai tanpa jarak dan tanpa sempadan tidak digambar (tidak ada batas di teks).
    """
    lokal = ke_lokal(alur.geom, g)
    xy = shapely.get_coordinates(lokal)
    ujung_km = float(np.hypot(xy[:, 0], xy[:, 1]).max()) / 1000 if len(xy) else 0.0
    # catatan tanpa "; " karena alasan_cek digabung dengan "; " dan dipecah lagi di dasbor
    catatan: list[str] = []
    if s.sempadan_m and s.sempadan_m > 0:
        # lebar dalam jarak_km = sempadan, jadi seluruh alur cukup satu buffer
        geom = lokal.buffer(s.sempadan_m)
        if s.jarak_km:
            catatan.append(f"lebar koridor {s.nama} dalam {_angka(s.jarak_km)} km tidak disebut "
                           f"teks, dipakai {_angka(s.sempadan_m)} m dari alur (sama dengan sempadan)")
        catatan.append(f"ujung sempadan {s.nama} tidak disebut teks, digambar sampai ujung "
                       f"data sungai ({_angka(ujung_km)} km dari puncak)")
    elif s.jarak_km and s.jarak_km > 0:
        lingkar = _lingkaran(s.jarak_km)
        geom = lokal.intersection(lingkar).buffer(LEBAR_KORIDOR_BAWAAN_M).intersection(lingkar)
        catatan.append(f"lebar koridor {s.nama} dalam {_angka(s.jarak_km)} km tidak disebut "
                       f"teks, dipakai {_angka(LEBAR_KORIDOR_BAWAAN_M)} m dari alur "
                       "(bawaan Jangkau, bukan angka PVMBG)")
    else:
        return None, []
    if s.jarak_km and ujung_km < s.jarak_km:
        catatan.append(f"data sungai {s.nama} hanya sampai {_angka(ujung_km)} km dari puncak, "
                       f"lebih pendek dari {_angka(s.jarak_km)} km di teks")
    if alur.garis:
        catatan.append(f"koridor {s.nama} diukur dari garis tengah alur dari {alur.sumber}, "
                       "bukan dari tepi sungai")
    return (None if geom.is_empty else geom), catatan


def _sungai_lokal(hasil: HasilParser, g: Gunung | None
                  ) -> tuple[list[BaseGeometry], list[str]]:
    bagian: list[BaseGeometry] = []
    catatan: list[str] = []
    tanpa_geom: list[str] = []
    tanpa_jarak: list[str] = []
    for s in hasil.sungai:
        if not (s.jarak_km or s.sempadan_m):
            tanpa_jarak.append(s.nama)  # mis. butir "Mewaspadai ...": bukan larangan berjarak
            continue
        alur = cari_sungai(s.nama, g.kode) if g is not None else None
        if alur is None:
            tanpa_geom.append(s.nama)
            continue
        geom, cat = _koridor_sungai(s, alur, g)
        catatan.extend(cat)
        if geom is None:
            tanpa_geom.append(s.nama)
        else:
            bagian.append(geom)
    if tanpa_geom:
        catatan.append("alur sungai tidak digambar (belum ada geometri sungai): "
                       + ", ".join(tanpa_geom))
    if tanpa_jarak:
        catatan.append("sungai yang disebut tanpa jarak tidak digambar sebagai zona: "
                       + ", ".join(tanpa_jarak))
    return bagian, catatan


def geometri_lokal(hasil: HasilParser, g: Gunung | None = None
                   ) -> tuple[BaseGeometry | None, list[str]]:
    """Geometri di AEQD (meter): gabungan radius + semua sektor yakin + koridor sungai.

    Koridor sungai hanya bila `g` diberikan dan data sungainya ada. Radius dari pusat
    lain TIDAK digambar (belum ada koordinat pusat lain). Yang tidak digambar dan
    asumsi koridor masuk catatan agar zona perlu_cek.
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
        b, c = _sungai_lokal(hasil, g)
        bagian.extend(b)
        catatan.extend(c)
    if hasil.radius_lain:
        catatan.append("radius dari pusat lain tidak digambar: "
                       + ", ".join(f"{r.km:g} km dari {r.pusat}" for r in hasil.radius_lain))
    if not bagian:
        return None, catatan
    return unary_union(bagian), catatan


def buat_geom(hasil: HasilParser, g: Gunung) -> tuple[dict, list[str]]:
    """GeoJSON geometry lon/lat. Kosong (GeometryCollection) bila tidak ada yang terurai."""
    lokal, catatan = geometri_lokal(hasil, g)
    if lokal is None:
        return {"type": "GeometryCollection", "geometries": []}, catatan
    # tuple -> list agar aman di-JSON-kan dan dibandingkan
    return json.loads(json.dumps(mapping(ke_lonlat(lokal, g)))), catatan


def label_zona(nomor: str, tanggal: str | None = None) -> str:
    label = f"Berdasarkan rekomendasi PVMBG no. {nomor}"
    return f"{label}, tgl {tanggal}" if tanggal else label
