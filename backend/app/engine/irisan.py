"""Irisan zona dengan lokasi pra-hitung (data/lokasi/{KODE}.geojson dari tim data)."""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from shapely.geometry import Point, shape
from shapely.geometry.base import BaseGeometry

from app import config
from app.engine.zona import ke_lokal
from app.models import Gunung, Lokasi, Zona

log = logging.getLogger(__name__)

DIR_LOKASI: Path = config.ROOT / "data" / "lokasi"

Cakupan = Literal["penuh", "sebagian"]


@dataclass
class LokasiZona:
    lokasi: Lokasi
    cakupan: Cakupan       # "sebagian" = hanya sebagian geometri di dalam zona, verifikasi
    jarak_km: float        # jarak terdekat lokasi ke pusat (0 bila pusat di dalamnya)


# cache: (path, mtime) -> [(Lokasi, geom lokal)]
_cache: dict[tuple[str, float, str], list[tuple[Lokasi, BaseGeometry]]] = {}


def muat_lokasi(kode: str) -> list[Lokasi]:
    path = DIR_LOKASI / f"{kode.upper()}.geojson"
    if not path.exists():
        log.warning("Data lokasi %s belum ada (%s); irisan kosong", kode, path)
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    hasil: list[Lokasi] = []
    for i, f in enumerate(data.get("features", [])):
        p = f.get("properties") or {}
        try:
            hasil.append(Lokasi(
                id=str(p.get("id") or f"{kode}-{i}"),
                jenis=p["jenis"],
                nama=p.get("nama") or "(tanpa nama)",
                geom=f["geometry"],
                sumber=p.get("sumber") or "tidak diketahui",
                kode_desa=p.get("kode_desa"),
                penduduk=p.get("penduduk"),
            ))
        except (KeyError, ValueError) as e:
            log.warning("Fitur lokasi %s #%d dilewati: %s", kode, i, e)
    return hasil


def _lokasi_lokal(g: Gunung) -> list[tuple[Lokasi, BaseGeometry]]:
    path = DIR_LOKASI / f"{g.kode.upper()}.geojson"
    mtime = path.stat().st_mtime if path.exists() else 0.0
    kunci = (str(path), mtime, f"{g.lat},{g.lon}")
    if kunci not in _cache:
        _cache[kunci] = [(lok, ke_lokal(shape(lok.geom), g)) for lok in muat_lokasi(g.kode)]
    return _cache[kunci]


def cari_lokasi(lokasi_id: str, g: Gunung) -> Lokasi | None:
    for lok, _ in _lokasi_lokal(g):
        if lok.id == lokasi_id:
            return lok
    return None


def jarak_km(lokasi: Lokasi, g: Gunung) -> float:
    return round(ke_lokal(shape(lokasi.geom), g).distance(Point(0, 0)) / 1000, 2)


def di_dalam_zona(lokasi: Lokasi, zona: Zona, g: Gunung) -> bool:
    zg = shape(zona.geom)
    if zg.is_empty:
        return False
    return ke_lokal(zg, g).intersects(ke_lokal(shape(lokasi.geom), g))


def irisan(zona: Zona, g: Gunung) -> list[LokasiZona]:
    zg = shape(zona.geom)
    if zg.is_empty:
        return []
    zlok = ke_lokal(zg, g)
    hasil: list[LokasiZona] = []
    pusat = Point(0, 0)
    for lok, geom in _lokasi_lokal(g):
        if not zlok.intersects(geom):
            continue
        # desa sebagian -> perlu verifikasi; jalur yang hanya sebagian juga ditandai
        cakupan: Cakupan = "penuh" if zlok.covers(geom) else "sebagian"
        hasil.append(LokasiZona(lok, cakupan, round(geom.distance(pusat) / 1000, 2)))
    hasil.sort(key=lambda x: x.jarak_km)
    return hasil
