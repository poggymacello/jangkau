"""Data uji sintetis untuk tes engine/API. Nama jelas palsu, tanpa angka penduduk."""
from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

from shapely.geometry import Point, box, mapping

from app import store
from app.engine import irisan, zona
from app.models import Gunung, Kejadian

GUNUNG = Gunung(kode="UJI", nama="Gunung Uji", lat=-8.5, lon=122.7, level=3,
                status_teks="Level III (Siaga)", level_berlaku="2026-12-01")
T0 = datetime(2026, 12, 1, 0, 0, tzinfo=UTC)


def _persegi(cx: float, cy: float, sisi: float = 1000):
    return box(cx - sisi / 2, cy - sisi / 2, cx + sisi / 2, cy + sisi / 2)


# (id, jenis, nama, geometri lokal dalam meter dari kawah: x=timur, y=utara)
LOKASI = [
    ("uji-desa-a", "desa", "Desa Uji A", _persegi(0, 2000)),          # penuh di 3 km
    ("uji-desa-b", "desa", "Desa Uji B", _persegi(0, 3000)),          # sebagian di 3 km
    ("uji-desa-c", "desa", "Desa Uji C", _persegi(0, 6000)),          # hanya di 7 km
    ("uji-pos-d", "pos", "Pos Uji D", Point(-5000, 0)),               # barat 5 km
    ("uji-dermaga-e", "pelabuhan", "Dermaga Uji E", Point(0, -20000)),  # jauh di luar
]


def tulis_lokasi(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    fitur = []
    for lid, jenis, nama, geom in LOKASI:
        fitur.append({
            "type": "Feature",
            "geometry": json.loads(json.dumps(mapping(zona.ke_lonlat(geom, GUNUNG)))),
            "properties": {"id": lid, "jenis": jenis, "nama": nama, "sumber": "data uji sintetis"},
        })
    (folder / "UJI.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": fitur}), encoding="utf-8")


def siapkan(tmp_path: Path, monkeypatch) -> None:
    store.init_db(str(tmp_path / "uji.db"))
    folder = tmp_path / "lokasi"
    tulis_lokasi(folder)
    monkeypatch.setattr(irisan, "DIR_LOKASI", folder)
    irisan._cache.clear()
    store.simpan_gunung([GUNUNG])


def kejadian(jenis: str, nomor: str, teks: str | None, menit: int = 0) -> Kejadian:
    k = Kejadian(
        id=f"{jenis}:UJI:{nomor}", jenis=jenis, kode_gunung="UJI",
        waktu_terbit=T0 + timedelta(minutes=menit), nomor=nomor, level_teks="Level III (Siaga)",
        teks_rekomendasi=teks, url_resmi="https://magma.esdm.go.id/contoh-uji",
        diambil_pada=T0 + timedelta(minutes=menit + 1),
    )
    store.simpan_kejadian(k)
    return k


TEKS_3KM = "Masyarakat tidak beraktivitas dalam radius 3 km dari kawah aktif."
TEKS_7KM = "Masyarakat tidak beraktivitas dalam radius 7 km dari kawah aktif."
