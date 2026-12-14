"""Proksi ubin peta (elevasi dan citra satelit) dengan cache di disk.

Dari Indonesia, tile elevasi AWS Terrain Tiles (us-east-1) butuh 1-5 detik per tile dan citra EOX
(Eropa) sekitar 0,75 detik, sementara peramban hanya membuka 6 koneksi HTTP/1.1 per host. Peta 3D
butuh puluhan sampai ratusan tile, jadi beranda dan relief dasbor bisa kosong 10-15 detik.

Lewat endpoint ini peramban mengambil tile dari server Jangkau sendiri (HTTP/2 lewat Caddy). Tiap
tile hanya diambil sekali dari sumbernya lalu disimpan di .cache/ubin. Saat server menyala, area
beranda dan lima gunung demo dipanaskan di latar belakang.

Keamanan: hanya dua sumber tetap. z/x/y divalidasi sebagai bilangan bulat dalam rentang, jadi
endpoint ini tidak bisa dipakai untuk mengambil URL lain.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import shutil
import tempfile
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

from app import config

log = logging.getLogger(__name__)
router = APIRouter(prefix="/ubin", tags=["ubin"])

# jenis -> (pola URL sumber, tipe konten, ekstensi, zoom maksimum)
SUMBER: dict[str, tuple[str, str, str, int]] = {
    "dem": ("https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png",
            "image/png", "png", 14),
    "citra": ("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg",
              "image/jpeg", "jpg", 14),
}
SISA_DISK_MIN = 1 << 30  # berhenti menyimpan bila sisa disk kurang dari 1 GB
CACHE_LAMA = "public, max-age=31536000, immutable"  # isi tile sumber tidak pernah berubah
PARALEL = 12

_klien: httpx.AsyncClient | None = None
_batas: asyncio.Semaphore | None = None
_kunci: dict[str, asyncio.Lock] = {}


def direktori() -> Path:
    return config.CACHE_DIR / "ubin"


def _klien_http() -> tuple[httpx.AsyncClient, asyncio.Semaphore]:
    global _klien, _batas
    if _klien is None or _batas is None:
        _klien = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=10.0),
            limits=httpx.Limits(max_connections=PARALEL, max_keepalive_connections=PARALEL),
            headers={"User-Agent": "Jangkau/0.1 (+https://github.com/poggymacello/jangkau)"},
        )
        _batas = asyncio.Semaphore(PARALEL)
    return _klien, _batas


async def tutup() -> None:
    global _klien, _batas
    if _klien is not None:
        await _klien.aclose()
    _klien, _batas = None, None


def _berkas(jenis: str, z: int, x: int, y: int) -> Path:
    return direktori() / jenis / str(z) / str(x) / f"{y}.{SUMBER[jenis][2]}"


def _valid(jenis: str, z: int, x: int, y: int) -> bool:
    maks = SUMBER[jenis][3]
    if not 0 <= z <= maks:
        return False
    n = 1 << z
    return 0 <= x < n and 0 <= y < n


async def _ambil(jenis: str, z: int, x: int, y: int) -> bytes | None:
    """Isi tile dari sumber, atau None bila sumber gagal atau bukan gambar."""
    pola = SUMBER[jenis][0]
    klien, batas = _klien_http()
    async with batas:
        try:
            r = await klien.get(pola.format(z=z, x=x, y=y))
        except httpx.HTTPError as e:
            log.warning("ubin %s/%s/%s/%s gagal diambil: %s", jenis, z, x, y, e)
            return None
    if r.status_code != 200 or not r.headers.get("content-type", "").startswith("image/") or not r.content:
        log.warning("ubin %s/%s/%s/%s: sumber menjawab %s", jenis, z, x, y, r.status_code)
        return None
    return r.content


def _simpan(berkas: Path, isi: bytes) -> None:
    """Tulis atomik (berkas sementara lalu rename). Gagal menyimpan tidak membuat permintaan gagal."""
    try:
        berkas.parent.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(berkas.parent).free < SISA_DISK_MIN:
            return
        fd, tmp = tempfile.mkstemp(dir=berkas.parent, suffix=".tmp")
        with os.fdopen(fd, "wb") as f:
            f.write(isi)
        os.replace(tmp, berkas)
    except OSError as e:
        log.warning("ubin tidak tersimpan di %s: %s", berkas, e)


async def pastikan(jenis: str, z: int, x: int, y: int) -> tuple[Path | None, bytes | None]:
    """Berkas cache tile ini, mengambilnya dulu bila belum ada. Satu tile hanya diambil sekali
    walau banyak permintaan datang bersamaan. Bila tidak bisa disimpan, isinya dikembalikan."""
    berkas = _berkas(jenis, z, x, y)
    if berkas.is_file():
        return berkas, None
    kunci = _kunci.setdefault(str(berkas), asyncio.Lock())
    try:
        async with kunci:
            if berkas.is_file():
                return berkas, None
            isi = await _ambil(jenis, z, x, y)
            if isi is None:
                return None, None
            _simpan(berkas, isi)
            return (berkas, None) if berkas.is_file() else (None, isi)
    finally:
        _kunci.pop(str(berkas), None)


async def _layani(jenis: str, z: int, x: int, y: int) -> Response:
    if not _valid(jenis, z, x, y):
        raise HTTPException(status_code=404, detail="Ubin di luar jangkauan.")
    berkas, isi = await pastikan(jenis, z, x, y)
    tipe = SUMBER[jenis][1]
    if berkas is not None:
        return FileResponse(berkas, media_type=tipe, headers={"Cache-Control": CACHE_LAMA})
    if isi is not None:
        return Response(content=isi, media_type=tipe, headers={"Cache-Control": CACHE_LAMA})
    # jangan di-cache: peramban boleh mencoba lagi nanti
    return Response(status_code=502, headers={"Cache-Control": "no-store"})


@router.get("/dem/{z}/{x}/{y}.png")
async def ubin_dem(z: int, x: int, y: int) -> Response:
    """Tile elevasi AWS Terrain Tiles (terrarium), disajikan dari cache server."""
    return await _layani("dem", z, x, y)


@router.get("/citra/{z}/{y}/{x}.jpg")
async def ubin_citra(z: int, y: int, x: int) -> Response:
    """Tile citra Sentinel-2 cloudless 2016 (EOX, CC BY 4.0), disajikan dari cache server.
    Urutan z/y/x mengikuti WMTS EOX."""
    return await _layani("citra", z, x, y)


# ---------- pemanasan cache ----------

def _ubin_di_sekitar(lat: float, lon: float, km: float, z: int) -> list[tuple[int, int, int]]:
    n = 1 << z
    dlat = km / 110.574
    dlon = km / (111.320 * max(0.2, math.cos(math.radians(lat))))

    def ke_xy(la: float, lo: float) -> tuple[int, int]:
        x = int((lo + 180.0) / 360.0 * n)
        y = int((1.0 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2.0 * n)
        return min(n - 1, max(0, x)), min(n - 1, max(0, y))

    x0, y0 = ke_xy(lat + dlat, lon - dlon)
    x1, y1 = ke_xy(lat - dlat, lon + dlon)
    return [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


# Puncak Lewotobi Laki-laki, pusat latar beranda (web/dashboard/src/features/beranda/latar.ts)
BERANDA = (-8.5389, 122.7682)


def daftar_pemanasan() -> list[tuple[str, int, int, int]]:
    """Tile yang dipanaskan saat server menyala: latar beranda (elevasi + citra, sampai z13) dan
    elevasi lima gunung demo yang punya data lokasi (sampai z12)."""
    tugas: list[tuple[str, int, int, int]] = []
    lat, lon = BERANDA
    for z in range(8, 14):
        km = 45 if z <= 11 else 30
        for t in _ubin_di_sekitar(lat, lon, km, z):
            tugas += [("dem", *t), ("citra", *t)]
    try:
        kode = {p.stem for p in (config.ROOT / "data" / "lokasi").glob("*.geojson")}
        daftar = json.loads((config.ROOT / "fixtures" / "volcano_list.json").read_text(encoding="utf-8"))
        for g in daftar:
            if g.get("ga_code") in kode:
                for z in range(8, 13):
                    tugas += [("dem", *t) for t in _ubin_di_sekitar(g["ga_lat_gapi"], g["ga_lon_gapi"], 25, z)]
    except (OSError, ValueError, KeyError, TypeError) as e:
        log.warning("daftar gunung demo untuk pemanasan ubin tidak terbaca: %s", e)
    return list(dict.fromkeys(tugas))


async def panaskan() -> None:
    """Ambil tile daftar_pemanasan() yang belum ada di cache, paling banyak PARALEL sekaligus."""
    tugas = [t for t in daftar_pemanasan() if not _berkas(*t).is_file()]
    if not tugas:
        return
    log.info("memanaskan %d ubin peta", len(tugas))
    await asyncio.gather(*(pastikan(*t) for t in tugas), return_exceptions=True)
    log.info("pemanasan ubin selesai")
