#!/usr/bin/env python
"""Bangun data lokasi pra-hitung untuk lima gunung demo Jangkau.

Keluaran: data/lokasi/{KODE}.geojson, satu FeatureCollection per gunung, dibaca oleh
backend/app/engine/irisan.py (muat_lokasi). Isinya:
  - desa: batas desa COD-AB (BPS/OCHA) yang bersinggungan dengan lingkaran 25 km dari puncak,
    ditambah perkiraan penduduk = jumlah piksel WorldPop 2025 (100 m) di dalam batas desa;
  - sekolah, faskes, jalur, pos, pelabuhan, tambang, wisata: objek OSM dalam radius 25 km.
Untuk gunung yang ada di SUNGAI, juga data/sungai/{KODE}.geojson: alur sungai yang disebut
rekomendasi (waterway OSM), untuk koridor sempadan di backend/app/engine/zona.py.

Berkas mentah diunduh ke data/raw/ (diabaikan git). Catatan unduhan (URL, waktu, ukuran, sha256)
disimpan di data/raw/_unduh.json dan disalin ke metadata tiap GeoJSON. Sumber dan lisensi:
data/SUMBER.md. Tidak ada peta KRB yang didigitasi.

Pakai (dari akar repo):
  pip install -r data/requirements.txt
  python data/build.py                 # unduh berkas yang belum ada, lalu bangun lima gunung
  python data/build.py --kode SMR      # satu gunung saja
  python data/build.py --tanpa-unduh   # berhenti bila berkas mentah belum ada
  python data/build.py --osm-ulang     # ambil ulang OSM walau cache data/raw/{osm,sungai}_*.json ada
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pyogrio
import rasterio
import shapely
from pyproj import CRS, Transformer
from rasterio.features import geometry_mask
from rasterio.windows import Window, from_bounds
from shapely.geometry import LineString, MultiLineString, Point, mapping
from shapely.geometry.base import BaseGeometry
from shapely.ops import linemerge, polygonize, unary_union

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "lokasi"
DAFTAR_GUNUNG = ROOT / "fixtures" / "volcano_list.json"
CATATAN_UNDUH = RAW / "_unduh.json"

KODE_DEMO = ["AWU", "LWK", "KRA", "DUK", "SMR"]
RADIUS_KM = 25.0
UA = "lokasi-build/0.1 (python-urllib)"

COD_AB = {
    "kunci": "cod_ab",
    "nama": "COD-AB Indonesia, batas administrasi level 0-4 (BPS, lewat OCHA ROAP)",
    "url": ("https://data.humdata.org/dataset/84a1d98a-790b-4d66-9d14-bbfa48500802/resource/"
            "c740a308-0a63-46d6-ab15-b041e62eff58/download/idn_admin_boundaries.gdb.zip"),
    "berkas": "idn_admin_boundaries.gdb.zip",
    "lisensi": "CC BY-IGO",
    "halaman": "https://data.humdata.org/dataset/cod-ab-idn",
}
WORLDPOP = {
    "kunci": "worldpop",
    "nama": "WorldPop Global2 R2025A, penduduk 2025, 100 m, constrained (IDN)",
    "url": ("https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IDN/v1/"
            "100m/constrained/idn_pop_2025_CN_100m_R2025A_v1.tif"),
    "berkas": "idn_pop_2025_CN_100m_R2025A_v1.tif",
    "lisensi": "CC BY 4.0",
    "halaman": "https://hub.worldpop.org/",
}
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

SUMBER_DESA = "COD-AB BPS/OCHA (CC BY-IGO); penduduk WorldPop 2025 (CC BY 4.0)"
SUMBER_OSM = "OSM (ODbL)"

URUTAN_JENIS = ["desa", "pos", "jalur", "pelabuhan", "tambang", "wisata", "sekolah", "faskes"]
LABEL_JENIS = {
    "sekolah": "Sekolah", "faskes": "Fasilitas kesehatan", "jalur": "Jalur pendakian",
    "pos": "Pos pendakian", "pelabuhan": "Dermaga", "tambang": "Tambang",
    "wisata": "Objek wisata",
}

# Nama yang menandai pos pendakian (Python re). Sengaja tidak menangkap "Pos Polisi" atau
# "Pos Pengamatan Gunungapi".
POS_RE = re.compile(
    r"(^|\W)(pos\s*(pendakian|jaga|pantau|registrasi|perizinan|[0-9]+\b|[ivx]+\b)"
    r"|base\s?camp|ranger|shelter)",
    re.IGNORECASE,
)
# Jalan setapak bernama jalur pendakian walau tanpa sac_scale
JALUR_RE = re.compile(r"pendakian|jalur", re.IGNORECASE)
# Label untuk objek tanpa nama, lebih informatif daripada "Objek wisata tanpa nama"
LABEL_TOURISM = {
    "viewpoint": "Titik pandang", "camp_site": "Area kemah", "camp_pitch": "Area kemah",
    "guest_house": "Penginapan", "hotel": "Hotel", "hostel": "Penginapan", "chalet": "Penginapan",
    "picnic_site": "Tempat piknik", "attraction": "Objek wisata", "museum": "Museum",
    "information": "Pusat informasi wisata",
}
# tourism=* yang hanya papan atau penanda, bukan tempat orang berkumpul
TOURISM_ABAIKAN = {"information"}
INFORMATION_DIPAKAI = {"office", "visitor_centre"}

# Perkemahan sedekat ini ke puncak adalah pos pendaki (Kalimati, Ranu Kumbolo), bukan objek wisata.
# Jalan setapak dalam radius yang sama yang lewat di dekat pos itu dianggap jalur pendakian,
# walau di OSM tidak bertanda sac_scale dan tidak bernama.
RADIUS_POS_KAMP_KM = 10.0
KAMP_TOURISM = {"camp_site", "camp_pitch", "alpine_hut", "wilderness_hut"}
JARAK_JALUR_KE_POS_M = 150.0
DEKAT_PUNCAK_M = 500.0
# Pos bernama umum diberi nama desanya supaya bisa dikenali ("Base Camp Pendakian, desa Ranupane")
POS_GENERIK_RE = re.compile(r"^(pos\b|base\s?camp|pondok pendaki|shelter)", re.IGNORECASE)

# Sungai yang disebut rekomendasi, untuk koridor di zona.py. Way OSM-nya dicari lewat jembatan
# bernama yang memotongnya, lalu ditelusuri ke hulu dan ke hilir. Sungai yang tidak bisa dikenali
# di OSM dicatat di SUNGAI_TANPA_DATA dan tidak digambar.
# disebut_sebagai: butir terkuat yang menyebut sungai itu di rekomendasi Semeru (fixtures/semeru_des2026).
# "larangan" = butir 1 (tidak beraktivitas, sempadan 500 m); "waspada" = butir 3 (mewaspadai) saja.
# Sungai "waspada" tidak boleh dijadikan zona larangan oleh mesin zona.
OUT_SUNGAI = ROOT / "data" / "sungai"
SUNGAI = {
    "SMR": [
        {"nama": "Besuk Kobokan", "disebut_sebagai": "larangan",
         "jembatan": ["Besuk Kobo'an", "Jembatan Gantung Gladak Perak"]},
    ],
}
SUNGAI_TANPA_DATA = {
    "SMR": [{"nama": n, "disebut_sebagai": "waspada"} for n in ("Besuk Bang", "Besuk Kembar", "Besuk Sat")],
}
SAMBUNG_HULU_M = 1.0     # way hulu harus berbagi titik dengan way di bawahnya
CELAH_HILIR_M = 500.0    # celah pemetaan terbesar yang masih disambung ke hilir

PRESISI = 1e-5          # grid koordinat keluaran (derajat), kira-kira 1 m
TOLERANSI_DESA_M = 10.0  # penyederhanaan batas desa
TOLERANSI_JALUR_M = 5.0


# ---------------------------------------------------------------- util umum

def log(pesan: str) -> None:
    print(pesan, flush=True)


def sekarang() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat()


_kunci_catatan = threading.Lock()


def baca_catatan() -> dict:
    if CATATAN_UNDUH.exists():
        return json.loads(CATATAN_UNDUH.read_text(encoding="utf-8"))
    return {}


def catat(kunci: str, isi: dict) -> None:
    """Tambah satu entri ke data/raw/_unduh.json (aman dipanggil dari beberapa thread)."""
    with _kunci_catatan:
        catatan = baca_catatan()
        catatan[kunci] = isi
        RAW.mkdir(parents=True, exist_ok=True)
        CATATAN_UNDUH.write_text(json.dumps(catatan, indent=1, ensure_ascii=False), encoding="utf-8")


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for blok in iter(lambda: f.read(1 << 20), b""):
            h.update(blok)
    return h.hexdigest()


def _info_url(url: str) -> tuple[str, int, bool]:
    """URL akhir setelah redirect, ukuran, dan apakah server melayani permintaan range."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Range": "bytes=0-0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        akhir = resp.geturl()
        rentang = resp.status == 206
        if rentang:  # Content-Range: bytes 0-0/12345
            total = int((resp.headers.get("Content-Range") or "/0").rsplit("/", 1)[1])
        else:
            total = int(resp.headers.get("Content-Length") or 0)
    return akhir, total, rentang


class _UrlSegar:
    """URL unduhan akhir yang diperbarui berkala. HDX mengalihkan ke URL S3 bertanda tangan yang
    hanya berlaku beberapa menit, jadi URL diminta ulang tiap 2 menit dan setiap kali server menjawab 403."""

    def __init__(self, asal: str):
        self.asal = asal
        self._kunci = threading.Lock()
        self._url, self._waktu = "", 0.0

    def ambil(self, paksa: bool = False) -> str:
        with self._kunci:
            if paksa or not self._url or time.monotonic() - self._waktu > 120:
                self._url = _info_url(self.asal)[0]
                self._waktu = time.monotonic()
            return self._url


def _ambil_potongan(url: _UrlSegar, path: Path, awal: int, akhir: int) -> None:
    paksa = False
    for coba in range(6):
        try:
            req = urllib.request.Request(url.ambil(paksa), headers={"User-Agent": UA, "Range": f"bytes={awal}-{akhir}"})
            with urllib.request.urlopen(req, timeout=180) as resp:
                if resp.status != 206:
                    raise OSError(f"server tidak melayani range (status {resp.status})")
                isi = resp.read()
            if len(isi) != akhir - awal + 1:
                raise OSError("potongan tidak lengkap")
            with path.open("r+b") as f:
                f.seek(awal)
                f.write(isi)
            return
        except urllib.error.HTTPError as e:
            paksa = e.code == 403  # URL bertanda tangan kedaluwarsa
            if coba == 5:
                raise
            time.sleep(3 * (coba + 1))
        except (OSError, urllib.error.URLError):
            if coba == 5:
                raise
            time.sleep(5 * (coba + 1))


def unduh(sumber: dict, boleh_unduh: bool) -> Path:
    """Unduh berkas sumber ke data/raw/ bila belum ada. Mencatat URL, waktu, ukuran, sha256.

    Bila server melayani permintaan range (S3 di belakang HDX, server WorldPop), berkas diambil
    dalam potongan 8 MB secara paralel; satu koneksi ke luar negeri sering hanya puluhan KB/detik.
    """
    tujuan = RAW / sumber["berkas"]
    if tujuan.exists():
        if sumber["kunci"] not in baca_catatan():  # berkas ditaruh manual: tetap catat
            catat(sumber["kunci"], {
                "url": sumber["url"], "berkas": sumber["berkas"], "diunduh_pada": None,
                "bytes": tujuan.stat().st_size, "sha256": sha256(tujuan),
            })
        return tujuan
    if not boleh_unduh:
        sys.exit(f"Berkas mentah belum ada: {tujuan}. Jalankan tanpa --tanpa-unduh.")
    RAW.mkdir(parents=True, exist_ok=True)
    sementara = tujuan.with_suffix(tujuan.suffix + ".part")
    url, total, rentang = _info_url(sumber["url"])
    log(f"Mengunduh {sumber['berkas']} ({total / 1e6:.0f} MB) dari "
        f"{urllib.parse.urlsplit(sumber['url']).netloc}, {'paralel' if rentang else 'satu koneksi'} ...")
    if rentang and total:
        # potongan yang sudah selesai dicatat di .part.json, jadi unduhan yang terputus bisa dilanjutkan
        jejak = sementara.with_suffix(sementara.suffix + ".json")
        sudah: set[int] = set()
        if sementara.exists() and sementara.stat().st_size == total and jejak.exists():
            sudah = set(json.loads(jejak.read_text(encoding="utf-8")))
        else:
            with sementara.open("wb") as f:
                f.truncate(total)
        potong = 8 << 20
        bagian = [(a, min(a + potong, total) - 1) for a in range(0, total, potong) if a not in sudah]
        segar = _UrlSegar(sumber["url"])
        n_total = len(bagian) + len(sudah)
        with ThreadPoolExecutor(max_workers=8) as ex:
            tugas = {ex.submit(_ambil_potongan, segar, sementara, a, b): a for a, b in bagian}
            for fut in as_completed(tugas):
                fut.result()
                sudah.add(tugas[fut])
                jejak.write_text(json.dumps(sorted(sudah)), encoding="utf-8")
                if len(sudah) % 5 == 0 or len(sudah) == n_total:
                    log(f"  {sumber['berkas']}: {len(sudah)}/{n_total} potongan")
        jejak.unlink(missing_ok=True)
    else:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=120) as resp, sementara.open("wb") as f:
            while blok := resp.read(1 << 20):
                f.write(blok)
    if total and sementara.stat().st_size != total:
        sementara.unlink()
        sys.exit(f"Unduhan {sumber['berkas']} terpotong; coba lagi.")
    sementara.replace(tujuan)
    catat(sumber["kunci"], {
        "url": sumber["url"], "berkas": sumber["berkas"], "diunduh_pada": sekarang(),
        "bytes": tujuan.stat().st_size, "sha256": sha256(tujuan),
    })
    return tujuan


# ---------------------------------------------------------------- proyeksi

class Lokal:
    """Proyeksi azimuthal equidistant berpusat di puncak (sama dengan backend/app/engine/zona.py)."""

    def __init__(self, lat: float, lon: float):
        aeqd = CRS.from_proj4(f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m +no_defs")
        self._ke = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
        self._dari = Transformer.from_crs(aeqd, "EPSG:4326", always_xy=True)

    @staticmethod
    def _ubah(geom: BaseGeometry, tr: Transformer) -> BaseGeometry:
        def f(xy: np.ndarray) -> np.ndarray:
            x, y = tr.transform(xy[:, 0], xy[:, 1])
            return np.column_stack([x, y])
        return shapely.transform(geom, f)

    def ke(self, geom: BaseGeometry) -> BaseGeometry:
        return self._ubah(geom, self._ke)

    def dari(self, geom: BaseGeometry) -> BaseGeometry:
        return self._ubah(geom, self._dari)


def bbox_lonlat(lat: float, lon: float, km: float) -> tuple[float, float, float, float]:
    """Kotak lon/lat yang pasti memuat lingkaran km (dengan margin 5 persen)."""
    dlat = km * 1.05 / 110.574
    dlon = km * 1.05 / (111.320 * math.cos(math.radians(lat)))
    return lon - dlon, lat - dlat, lon + dlon, lat + dlat


def rapikan(geom_lonlat: BaseGeometry) -> BaseGeometry:
    """Bulatkan ke grid PRESISI tanpa merusak validitas."""
    return shapely.set_precision(geom_lonlat, PRESISI)


# ---------------------------------------------------------------- desa (COD-AB + WorldPop)

def cari_gdb(zip_path: Path) -> str:
    with zipfile.ZipFile(zip_path) as z:
        nama = sorted({n.split("/")[0] for n in z.namelist() if ".gdb/" in n})
    if not nama:
        sys.exit(f"Tidak menemukan folder .gdb di {zip_path}")
    return f"/vsizip/{zip_path.as_posix()}/{nama[0]}"


def lapisan_adm4(gdb: str) -> str:
    lapisan = [str(x[0]) for x in pyogrio.list_layers(gdb)]
    cocok = [x for x in lapisan if re.search(r"adm(in)?_?4", x, re.I) and "line" not in x.lower()
             and "point" not in x.lower() and "label" not in x.lower()]
    if not cocok:
        sys.exit(f"Lapisan admin 4 tidak ditemukan. Lapisan yang ada: {lapisan}")
    return sorted(cocok, key=len)[0]


def kolom(nama_kolom: list[str], *calon: str) -> str | None:
    lower = {c.lower(): c for c in nama_kolom}
    for c in calon:
        if c.lower() in lower:
            return lower[c.lower()]
    return None


def baca_desa(gdb: str, lapisan: str, lat: float, lon: float, lokal: Lokal) -> list[dict]:
    meta, _fids, geoms, nilai = pyogrio.raw.read(gdb, layer=lapisan, bbox=bbox_lonlat(lat, lon, RADIUS_KM))
    kol = list(meta["fields"])
    data = dict(zip(kol, nilai, strict=True))
    k_pcode = kolom(kol, "adm4_pcode", "ADM4_PCODE")
    k_nama = kolom(kol, "adm4_name", "adm4_name1", "ADM4_EN", "ADM4_ID")
    k_kec = kolom(kol, "adm3_name", "adm3_name1", "ADM3_EN", "ADM3_ID")
    k_kab = kolom(kol, "adm2_name", "adm2_name1", "ADM2_EN", "ADM2_ID")
    k_prov = kolom(kol, "adm1_name", "adm1_name1", "ADM1_EN", "ADM1_ID")
    if not (k_pcode and k_nama):
        sys.exit(f"Kolom pcode/nama admin 4 tidak dikenali: {kol}")
    lingkaran = Point(0, 0).buffer(RADIUS_KM * 1000, quad_segs=64)
    hasil = []
    for i, wkb in enumerate(geoms):
        if wkb is None:
            continue
        g = shapely.from_wkb(wkb)
        if not g.is_valid:
            g = shapely.make_valid(g)
        gl = lokal.ke(g)
        if not gl.intersects(lingkaran):
            continue
        hasil.append({
            "pcode": str(data[k_pcode][i]),
            "nama": str(data[k_nama][i]).strip(),
            "kecamatan": str(data[k_kec][i]).strip() if k_kec else None,
            "kabupaten": str(data[k_kab][i]).strip() if k_kab else None,
            "provinsi": str(data[k_prov][i]).strip() if k_prov else None,
            "geom": g,          # lon/lat asli (untuk zonal sum)
            "lokal": gl,
        })
    return hasil


def zonal_sum(desa: list[dict], tif: Path) -> None:
    """Isi d['penduduk'] = jumlah piksel WorldPop yang pusatnya di dalam batas desa."""
    if not desa:
        return
    with rasterio.open(tif) as src:
        minx = min(d["geom"].bounds[0] for d in desa)
        miny = min(d["geom"].bounds[1] for d in desa)
        maxx = max(d["geom"].bounds[2] for d in desa)
        maxy = max(d["geom"].bounds[3] for d in desa)
        win = from_bounds(minx, miny, maxx, maxy, src.transform).round_offsets().round_lengths()
        win = win.intersection(Window(0, 0, src.width, src.height))
        arr = src.read(1, window=win).astype("float64")
        nodata = src.nodata
        if nodata is not None:
            arr[arr == nodata] = 0.0
        arr[~np.isfinite(arr) | (arr < 0)] = 0.0
        tr = src.window_transform(win)
        luas_piksel = abs(tr.a * tr.e)
    for d in desa:
        g = d["geom"]
        # sub-jendela seukuran desa supaya mask tidak dibuat untuk seluruh kotak
        c0 = max(int((g.bounds[0] - tr.c) / tr.a) - 1, 0)
        c1 = min(int((g.bounds[2] - tr.c) / tr.a) + 2, arr.shape[1])
        r0 = max(int((g.bounds[3] - tr.f) / tr.e) - 1, 0)
        r1 = min(int((g.bounds[1] - tr.f) / tr.e) + 2, arr.shape[0])
        if c1 <= c0 or r1 <= r0:
            d["penduduk"] = 0
            continue
        sub = arr[r0:r1, c0:c1]
        sub_tr = tr * tr.translation(c0, r0)
        m = geometry_mask([mapping(g)], out_shape=sub.shape, transform=sub_tr, invert=True)
        if m.any():
            d["penduduk"] = int(round(float(sub[m].sum())))
        else:  # desa lebih kecil dari satu piksel: pakai kepadatan piksel tempatnya berada
            p = g.representative_point()
            c = int((p.x - sub_tr.c) / sub_tr.a)
            r = int((p.y - sub_tr.f) / sub_tr.e)
            nilai = float(sub[r, c]) if 0 <= r < sub.shape[0] and 0 <= c < sub.shape[1] else 0.0
            d["penduduk"] = int(round(nilai * min(g.area / luas_piksel, 1.0)))


def fitur_desa(kode: str, d: dict, lokal: Lokal) -> dict:
    sederhana = d["lokal"].simplify(TOLERANSI_DESA_M, preserve_topology=True)
    g = rapikan(lokal.dari(sederhana))
    if g.is_empty:  # desa sangat kecil hilang saat disederhanakan: pakai bentuk asli
        g = rapikan(d["geom"])
    return {
        "type": "Feature",
        "geometry": mapping(g),
        "properties": {
            "id": f"{kode}-desa-{d['pcode']}",
            "jenis": "desa",
            "nama": d["nama"],
            "sumber": SUMBER_DESA,
            "kode_desa": d["pcode"],
            "penduduk": d["penduduk"],
            "kecamatan": d["kecamatan"],
            "kabupaten": d["kabupaten"],
            "provinsi": d["provinsi"],
        },
    }


# ---------------------------------------------------------------- OSM (Overpass)

def kueri_overpass(lat: float, lon: float) -> str:
    r = int(RADIUS_KM * 1000)
    a = f"(around:{r},{lat},{lon})"
    dekat = f"(around:{int(RADIUS_POS_KAMP_KM * 1000)},{lat},{lon})"
    return f"""[out:json][timeout:240];
(
  nwr{a}["amenity"~"^(school|hospital|clinic|ferry_terminal|ranger_station)$"];
  nwr{a}["healthcare"~"^(hospital|clinic|centre)$"];
  way{a}["highway"="path"]["sac_scale"];
  way{a}["highway"~"^(path|footway|track)$"]["name"~"pendakian|jalur",i];
  way{dekat}["highway"~"^(path|footway)$"];
  relation{a}["route"="hiking"];
  nwr{a}["amenity"="shelter"]["name"];
  nwr{a}["highway"="trailhead"];
  nwr{a}["harbour"];
  nwr{a}["landuse"~"^(harbour|quarry)$"];
  nwr{a}["man_made"="pier"]["name"];
  nwr{a}["tourism"];
  nwr{a}["name"~"(pos pendakian|basecamp|base camp|^pos ?([0-9]+|[ivx]+( |$)|jaga|pantau))",i];
);
out tags geom;"""


def kueri_sungai(lat: float, lon: float) -> str:
    a = f"(around:{int(RADIUS_KM * 1000)},{lat},{lon})"
    return f"""[out:json][timeout:240];
(
  way{a}["waterway"~"^(river|stream)$"];
  way{a}["bridge"]["name"];
);
out tags geom;"""


def ambil_osm(kode: str, lat: float, lon: float, ulang: bool, boleh_unduh: bool) -> dict:
    return ambil_overpass(f"osm_{kode}", kueri_overpass(lat, lon), ulang, boleh_unduh)


def ambil_overpass(kunci: str, kueri: str, ulang: bool, boleh_unduh: bool) -> dict:
    """Jalankan kueri Overpass, simpan hasilnya di data/raw/{kunci}.json, dan catat unduhannya."""
    cache = RAW / f"{kunci}.json"
    if cache.exists() and not ulang:
        return json.loads(cache.read_text(encoding="utf-8"))
    if not boleh_unduh:
        sys.exit(f"Cache OSM belum ada: {cache}. Jalankan tanpa --tanpa-unduh.")
    body = urllib.parse.urlencode({"data": kueri}).encode()
    for coba in range(5):
        req = urllib.request.Request(OVERPASS_URL, data=body, headers={"User-Agent": UA})
        try:
            log(f"Overpass {kunci} (percobaan {coba + 1}) ...")
            with urllib.request.urlopen(req, timeout=300) as resp:
                isi = resp.read()
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503, 504):
                time.sleep(30 * (coba + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(30 * (coba + 1))
    else:
        sys.exit(f"Overpass gagal untuk {kunci} setelah 5 percobaan")
    data = json.loads(isi)
    RAW.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(isi)
    catat(kunci, {
        "url": OVERPASS_URL, "kueri": kueri, "diunduh_pada": sekarang(),
        "osm_base": (data.get("osm3s") or {}).get("timestamp_osm_base"),
        "bytes": len(isi), "sha256": hashlib.sha256(isi).hexdigest(),
    })
    time.sleep(5)  # sopan terhadap server publik
    return data


def jenis_osm(tags: dict) -> str | None:
    amenity = tags.get("amenity")
    nama = tags.get("name") or ""
    if amenity in ("hospital", "clinic") or tags.get("healthcare") in ("hospital", "clinic", "centre"):
        return "faskes"
    if amenity == "school":
        return "sekolah"
    if (amenity == "ferry_terminal" or tags.get("harbour", "no") != "no"
            or tags.get("landuse") == "harbour" or (tags.get("man_made") == "pier" and nama)):
        return "pelabuhan"
    if (tags.get("highway") == "trailhead" or amenity == "ranger_station"
            or tags.get("tourism") == "wilderness_hut" or POS_RE.search(nama)):
        return "pos"
    highway = tags.get("highway")
    if (tags.get("route") == "hiking" or (highway == "path" and "sac_scale" in tags)
            or (highway in ("path", "footway", "track") and JALUR_RE.search(nama))):
        return "jalur"
    if tags.get("landuse") == "quarry":
        return "tambang"
    t = tags.get("tourism")
    if t and (t not in TOURISM_ABAIKAN or tags.get("information") in INFORMATION_DIPAKAI):
        return "wisata"
    return None


def _garis(coords: list[dict]) -> LineString | None:
    pts = [(c["lon"], c["lat"]) for c in coords if c]
    return LineString(pts) if len(pts) >= 2 else None


def geom_osm(el: dict, sebagai_garis: bool = False) -> BaseGeometry | None:
    """Geometri lon/lat dari elemen Overpass `out geom`. sebagai_garis: jangan ubah way tertutup jadi area."""
    t = el["type"]
    if t == "node":
        return Point(el["lon"], el["lat"])
    if t == "way":
        g = _garis(el.get("geometry") or [])
        if g is None:
            return None
        if not sebagai_garis and g.is_closed and len(g.coords) >= 4:
            poli = list(polygonize([g]))
            if poli:
                return poli[0]
        return g
    if t == "relation":
        garis = [_garis(m.get("geometry") or []) for m in el.get("members", []) if m.get("type") == "way"]
        garis = [g for g in garis if g is not None]
        if not garis:
            return None
        mls = MultiLineString(garis)
        if (el.get("tags") or {}).get("type") == "multipolygon":
            poli = list(polygonize(mls))
            if poli:
                return unary_union(poli)
        return linemerge(mls)
    return None


def nama_osm(tags: dict, jenis: str) -> tuple[str, bool]:
    for k in ("name", "name:id", "official_name", "alt_name", "ref"):
        if tags.get(k):
            return str(tags[k]).strip(), True
    label = LABEL_JENIS[jenis]
    if jenis == "wisata":
        label = LABEL_TOURISM.get(tags.get("tourism", ""), label)
    elif jenis == "pos" and tags.get("tourism") in ("wilderness_hut", "alpine_hut"):
        label = "Pondok pendaki"
    elif jenis == "pos" and tags.get("tourism") in KAMP_TOURISM:
        label = "Area kemah pendaki"
    elif jenis == "jalur" and "sac_scale" in tags:
        label = "Jalan setapak gunung"
    return f"{label} tanpa nama (OSM)", False


def fitur_osm(kode: str, data: dict, lokal: Lokal, desa: list[dict]) -> tuple[list[dict], dict]:
    lingkaran = Point(0, 0).buffer(RADIUS_KM * 1000, quad_segs=64)
    puncak = Point(0, 0)
    batas_kamp = RADIUS_POS_KAMP_KM * 1000
    pohon_desa = shapely.STRtree([d["lokal"] for d in desa]) if desa else None
    hasil: dict[str, dict] = {}
    jalur_bernama: dict[str, list[tuple[int, BaseGeometry]]] = {}
    statistik = {"elemen": 0, "tanpa_jenis": 0, "di_luar": 0, "tanpa_nama_dibuang": 0}

    def _desa_di(gl: BaseGeometry) -> dict | None:
        if pohon_desa is None:
            return None
        acuan = gl if gl.geom_type == "Point" else gl.representative_point()
        for idx in pohon_desa.query(acuan, predicate="intersects"):
            return desa[int(idx)]
        return None

    def _fitur_osm(fid: str, jenis: str, nama: str, gl: BaseGeometry, osm: str) -> dict:
        d = _desa_di(gl)
        if jenis == "pos" and d and POS_GENERIK_RE.match(nama) and d["nama"].lower() not in nama.lower():
            nama = f"{nama}, desa {d['nama']}"
        return {
            "type": "Feature",
            "geometry": mapping(rapikan(lokal.dari(gl))),
            "properties": {
                "id": fid, "jenis": jenis, "nama": nama, "sumber": SUMBER_OSM,
                "kode_desa": d["pcode"] if d else None, "penduduk": None, "osm": osm,
            },
        }

    # langkah 1: jenis dan geometri lokal tiap elemen. Jalan setapak biasa (jenis None) disimpan dulu:
    # baru jadi jalur bila lewat di dekat pos pendaki, dan pos itu baru diketahui setelah langkah ini.
    calon: list[tuple[dict, dict, str | None, BaseGeometry]] = []
    for el in data.get("elements", []):
        statistik["elemen"] += 1
        tags = el.get("tags") or {}
        jenis = jenis_osm(tags)
        setapak = jenis is None and el["type"] == "way" and tags.get("highway") in ("path", "footway")
        if jenis is None and not setapak:
            statistik["tanpa_jenis"] += 1
            continue
        g = geom_osm(el, sebagai_garis=(jenis == "jalur" or setapak))
        if g is None or g.is_empty:
            continue
        gl = lokal.ke(g)
        if not gl.intersects(lingkaran):
            statistik["di_luar"] += 1
            continue
        if jenis in ("wisata", "pos") and tags.get("tourism") in KAMP_TOURISM and gl.distance(puncak) <= batas_kamp:
            jenis = "pos"
        calon.append((el, tags, jenis, gl))

    pos_dekat = []
    for _el, tags, jenis, gl in calon:
        nama, bernama = nama_osm(tags, "pos")
        if jenis == "pos" and bernama and gl.distance(puncak) <= batas_kamp:
            pos_dekat.append((gl if gl.geom_type == "Point" else gl.representative_point(), nama))

    def _pos_dilewati(gl: BaseGeometry) -> list[str]:
        """Nama pos pendaki yang dilewati garis, urut menurut arah garis."""
        if gl.distance(puncak) > batas_kamp:
            return []
        kena = sorted((gl.project(p), nama) for p, nama in pos_dekat if gl.distance(p) <= JARAK_JALUR_KE_POS_M)
        return list(dict.fromkeys(nama for _, nama in kena))

    # langkah 2: fitur keluaran
    for el, tags, jenis, gl in calon:
        if jenis is None:
            if not _pos_dilewati(gl):
                statistik["tanpa_jenis"] += 1
                continue
            jenis = "jalur"
        nama, bernama = nama_osm(tags, jenis)
        if jenis == "jalur" and not bernama:
            lewat = _pos_dilewati(gl)
            if lewat:
                nama = "Jalur pendakian tanpa nama (OSM): " + " - ".join(lewat)
                if gl.distance(puncak) <= DEKAT_PUNCAK_M:
                    nama += " - dekat puncak"
        # jalur tanpa nama berupa potongan pendek jalan setapak: tidak berguna di panel
        if jenis == "jalur" and not bernama and gl.length < 500:
            statistik["tanpa_nama_dibuang"] += 1
            continue
        if jenis == "jalur":
            potong = gl.intersection(lingkaran)
            garis = [x for x in shapely.get_parts(potong) if x.geom_type == "LineString" and not x.is_empty]
            if not garis:
                continue
            gl = linemerge(MultiLineString(garis))
            if bernama and el["type"] == "way":
                # satu jalur bernama biasanya terpecah jadi banyak way: kumpulkan dulu, gabung di bawah
                jalur_bernama.setdefault(nama, []).append((el["id"], gl))
                continue
            gl = gl.simplify(TOLERANSI_JALUR_M)
        else:
            # selain desa dan jalur: satu titik (titik asli, atau titik di dalam area/garis)
            gl = gl if gl.geom_type == "Point" else gl.representative_point()
        fid = f"{kode}-osm-{el['type'][0]}{el['id']}"
        hasil[fid] = _fitur_osm(fid, jenis, nama, gl, f"{el['type']}/{el['id']}")

    for nama, bagian in jalur_bernama.items():
        id_min = min(i for i, _ in bagian)
        gl = linemerge(MultiLineString([x for _, g in bagian for x in shapely.get_parts(g)]))
        fid = f"{kode}-osm-w{id_min}"
        osm = f"way/{id_min}" + (f" (+{len(bagian) - 1} way bernama sama)" if len(bagian) > 1 else "")
        hasil[fid] = _fitur_osm(fid, "jalur", nama, gl.simplify(TOLERANSI_JALUR_M), osm)
    return list(hasil.values()), statistik


# ---------------------------------------------------------------- sungai (OSM waterway)

def _slug(teks: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", teks.lower()).strip("-")


def telusuri_sungai(kode: str, defn: dict, data: dict, lokal: Lokal) -> dict | None:
    """Rangkai way waterway satu sungai, dari hulu ke hilir, dipotong di lingkaran RADIUS_KM.

    Jangkar: way waterway yang dipotong jembatan bernama di defn["jembatan"]. Ke hulu: way yang ujung
    bawahnya berbagi titik dengan awal rantai (bila bercabang, pilih yang hulunya paling dekat puncak).
    Ke hilir: way yang awalnya paling dekat dengan ujung rantai, selama celahnya <= CELAH_HILIR_M.
    """
    puncak = Point(0, 0)
    air: dict[int, tuple[dict, LineString]] = {}
    jembatan: list[tuple[int, str, LineString]] = []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        g = _garis(el.get("geometry") or []) if el["type"] == "way" else None
        if g is None:
            continue
        if tags.get("waterway") in ("river", "stream"):
            air[el["id"]] = (tags, lokal.ke(g))
        elif tags.get("name") in defn["jembatan"]:
            jembatan.append((el["id"], tags["name"], lokal.ke(g)))
    dipotong: dict[int, list[str]] = {}
    for jid, jnama, jg in jembatan:
        for i, (_, g) in air.items():
            if g.intersects(jg):
                dipotong.setdefault(i, []).append(f"{jnama} (way/{jid})")
    if not dipotong:
        log(f"[{kode}]   sungai {defn['nama']}: tidak ada waterway yang dipotong jembatan jangkar, dilewati")
        return None
    jangkar = max(dipotong, key=lambda i: (len(dipotong[i]), air[i][0].get("waterway") == "river"))

    rantai = [jangkar]
    while True:
        awal = Point(air[rantai[0]][1].coords[0])
        hulu = [i for i, (_, g) in air.items()
                if i not in rantai and Point(g.coords[-1]).distance(awal) <= SAMBUNG_HULU_M]
        if not hulu:
            break
        rantai.insert(0, min(hulu, key=lambda i: Point(air[i][1].coords[0]).distance(puncak)))
    celah = 0.0
    while True:
        akhir = Point(air[rantai[-1]][1].coords[-1])
        if akhir.distance(puncak) > RADIUS_KM * 1000:
            break
        hilir = [(Point(g.coords[0]).distance(akhir), i) for i, (_, g) in air.items() if i not in rantai]
        hilir = [h for h in hilir if h[0] <= CELAH_HILIR_M]
        if not hilir:
            break
        jarak, i = min(hilir)
        celah = max(celah, jarak)
        rantai.append(i)

    lingkaran = puncak.buffer(RADIUS_KM * 1000, quad_segs=64)
    potong = MultiLineString([air[i][1] for i in rantai]).intersection(lingkaran)
    bagian = [x for x in shapely.get_parts(potong) if x.geom_type == "LineString" and not x.is_empty]
    gabung = shapely.line_merge(MultiLineString(bagian), directed=True).simplify(TOLERANSI_JALUR_M)
    ruas = sorted(shapely.get_parts(gabung), key=lambda x: Point(x.coords[0]).distance(puncak))
    gl = ruas[0] if len(ruas) == 1 else MultiLineString(ruas)
    alias = list(dict.fromkeys(n for i in rantai if (n := air[i][0].get("name")) and n != defn["nama"]))
    return {
        "type": "Feature",
        "geometry": mapping(rapikan(lokal.dari(gl))),
        "properties": {
            "id": f"{kode}-sungai-{_slug(defn['nama'])}",
            "nama": defn["nama"],
            "disebut_sebagai": defn["disebut_sebagai"],
            "alias": alias,
            "sumber": SUMBER_OSM,
            "osm": [f"way/{i}" for i in rantai],
            "jangkar": dipotong[jangkar],
            "hulu_km": round(Point(ruas[0].coords[0]).distance(puncak) / 1000, 1),
            "hilir_km": round(Point(ruas[-1].coords[-1]).distance(puncak) / 1000, 1),
            "panjang_km": round(gl.length / 1000, 1),
            "celah_terbesar_m": round(celah),
        },
    }


def bangun_sungai(kode: str, v: dict, lokal: Lokal, args) -> int:
    """Tulis data/sungai/{KODE}.geojson bila gunung ini punya sungai di SUNGAI. Mengembalikan ukuran berkas."""
    if kode not in SUNGAI:
        return 0
    lat, lon = float(v["ga_lat_gapi"]), float(v["ga_lon_gapi"])
    data = ambil_overpass(f"sungai_{kode}", kueri_sungai(lat, lon), args.osm_ulang, not args.tanpa_unduh)
    fitur = [f for f in (telusuri_sungai(kode, d, data, lokal) for d in SUNGAI[kode]) if f]
    catatan = baca_catatan().get(f"sungai_{kode}") or {}
    fc = {
        "type": "FeatureCollection",
        "jangkau": {
            "kode": kode,
            "nama": v["ga_nama_gapi"],
            "puncak": [lon, lat],
            "radius_km": RADIUS_KM,
            "tidak_ada_di_osm": SUNGAI_TANPA_DATA.get(kode, []),
            "dibangun_dengan": "data/build.py",
            "sumber": {"osm": {"nama": "OpenStreetMap lewat Overpass API", "url": OVERPASS_URL,
                               "lisensi": "ODbL 1.0, (c) kontributor OpenStreetMap",
                               "diunduh_pada": catatan.get("diunduh_pada"),
                               "osm_base": catatan.get("osm_base")}},
        },
        "features": fitur,
    }
    OUT_SUNGAI.mkdir(parents=True, exist_ok=True)
    path = OUT_SUNGAI / f"{kode}.geojson"
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for f in fitur:
        p = f["properties"]
        log(f"[{kode}]   sungai {p['nama']}: {p['hulu_km']}-{p['hilir_km']} km, {len(p['osm'])} way, "
            f"alias {p['alias']}, celah {p['celah_terbesar_m']} m")
    return path.stat().st_size


# ---------------------------------------------------------------- utama

def muat_gunung() -> dict[str, dict]:
    daftar = json.loads(DAFTAR_GUNUNG.read_text(encoding="utf-8"))
    return {v["ga_code"]: v for v in daftar if v.get("ga_code") in KODE_DEMO}


def bangun(kode: str, v: dict, gdb: str, lapisan: str, tif: Path, args) -> dict:
    lat, lon = float(v["ga_lat_gapi"]), float(v["ga_lon_gapi"])
    lokal = Lokal(lat, lon)
    log(f"[{kode}] {v['ga_nama_gapi']} ({lat}, {lon})")
    desa = baca_desa(gdb, lapisan, lat, lon, lokal)
    zonal_sum(desa, tif)
    log(f"[{kode}]   desa: {len(desa)}, penduduk total {sum(d['penduduk'] for d in desa):,}")
    osm = ambil_osm(kode, lat, lon, args.osm_ulang, not args.tanpa_unduh)
    fitur_o, stat = fitur_osm(kode, osm, lokal, desa)
    fitur = [fitur_desa(kode, d, lokal) for d in desa] + fitur_o
    fitur.sort(key=lambda f: (URUTAN_JENIS.index(f["properties"]["jenis"]), f["properties"]["id"]))
    jumlah: dict[str, int] = {}
    for f in fitur:
        jumlah[f["properties"]["jenis"]] = jumlah.get(f["properties"]["jenis"], 0) + 1
    catatan = baca_catatan()
    fc = {
        "type": "FeatureCollection",
        "jangkau": {
            "kode": kode,
            "nama": v["ga_nama_gapi"],
            "puncak": [lon, lat],
            "radius_km": RADIUS_KM,
            "jumlah_per_jenis": jumlah,
            "dibangun_dengan": "data/build.py",
            "sumber": {
                "desa": {**{k: COD_AB[k] for k in ("nama", "url", "lisensi")},
                         "diunduh_pada": (catatan.get("cod_ab") or {}).get("diunduh_pada")},
                "penduduk": {**{k: WORLDPOP[k] for k in ("nama", "url", "lisensi")},
                             "diunduh_pada": (catatan.get("worldpop") or {}).get("diunduh_pada")},
                "osm": {"nama": "OpenStreetMap lewat Overpass API", "url": OVERPASS_URL,
                        "lisensi": "ODbL 1.0, (c) kontributor OpenStreetMap",
                        "diunduh_pada": (catatan.get(f"osm_{kode}") or {}).get("diunduh_pada"),
                        "osm_base": (catatan.get(f"osm_{kode}") or {}).get("osm_base")},
            },
        },
        "features": fitur,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{kode}.geojson"
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"[{kode}]   {jumlah} | OSM {stat} | {path.stat().st_size / 1e6:.2f} MB")
    bytes_sungai = bangun_sungai(kode, v, lokal, args)
    return {"kode": kode, "jumlah": jumlah, "bytes": path.stat().st_size + bytes_sungai,
            "penduduk": sum(d["penduduk"] for d in desa)}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--kode", nargs="*", default=KODE_DEMO, help="kode gunung (bawaan: lima gunung demo)")
    ap.add_argument("--tanpa-unduh", action="store_true", help="jangan mengunduh apa pun")
    ap.add_argument("--osm-ulang", action="store_true", help="ambil ulang OSM walau cache ada")
    args = ap.parse_args()
    kode = [k.upper() for k in args.kode]
    gunung = muat_gunung()
    hilang = [k for k in kode if k not in gunung]
    if hilang:
        sys.exit(f"Kode tidak ada di {DAFTAR_GUNUNG.name}: {hilang}")

    # dua berkas besar diunduh bersamaan; OSM diambil per gunung di bangun()
    with ThreadPoolExecutor(max_workers=2) as ex:
        f_cod = ex.submit(unduh, COD_AB, not args.tanpa_unduh)
        f_pop = ex.submit(unduh, WORLDPOP, not args.tanpa_unduh)
        zip_cod, tif = f_cod.result(), f_pop.result()
    gdb = cari_gdb(zip_cod)
    lapisan = lapisan_adm4(gdb)
    log(f"COD-AB: {gdb} lapisan {lapisan}")

    ringkas = [bangun(k, gunung[k], gdb, lapisan, tif, args) for k in kode]
    total = sum(r["bytes"] for r in ringkas)
    log(f"Selesai: {len(ringkas)} gunung, total {total / 1e6:.2f} MB")
    if total > 20e6:
        sys.exit("Total data lokasi melebihi 20 MB")


if __name__ == "__main__":
    main()
