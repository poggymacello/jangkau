"""Ekspor data halaman /cerita: replay fixture lewotobi_nov2024 lewat pipeline produk.

Jalankan dari folder backend:
    python -m scripts.ekspor_cerita

Kejadian diputar oleh SumberReplay dan scheduler.run_once yang sama dengan mode replay,
memakai basis data sementara. Setiap zona baru dari engine dicatat: teks rekomendasi
verbatim, hasil parser, geometri zona, dan irisan dengan data/lokasi/LWK.geojson.
Tahap berurutan dengan geometri yang sama digabung (mis. sektor 7 km di dalam radius 7 km).

Keluaran: web/dashboard/public/data/cerita-lewotobi.json. Halaman /cerita tidak menulis
angka sendiri; semua jumlah dihitung dari berkas ini.
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
from collections import Counter
from pathlib import Path

os.environ["JANGKAU_MODE"] = "replay"

from shapely.geometry import mapping, shape  # noqa: E402

from app import config, scheduler, store  # noqa: E402
from app import engine as engine_mod  # noqa: E402
from app import parser as parser_mod  # noqa: E402
from app.engine import irisan as irisan_mod  # noqa: E402
from app.engine import zona as zona_mod  # noqa: E402
from app.gateway import sumber as sumber_mod  # noqa: E402

SKENARIO = "lewotobi_nov2024"
KODE = "LWK"
KELUARAN = config.ROOT / "web" / "dashboard" / "public" / "data" / "cerita-lewotobi.json"

_RE_BUTIR_2 = re.compile(r"\n\s*2\s*\.")
_RE_RADIUS = re.compile(r"radius(?:\s+radial)?\s*$", re.IGNORECASE)


def butir_pertama(teks: str) -> str:
    """Butir 1 rekomendasi (tempat jarak larangan), verbatim tanpa spasi tepi."""
    m = _RE_BUTIR_2.search(teks)
    return (teks[: m.start()] if m else teks).strip()


def sorotan(teks: str, hasil) -> list[dict]:
    """Rentang frasa di `teks` yang menjadi radius atau sektor menurut parser.

    Memakai pola jarak dan arah milik parser, lalu hanya menyimpan jarak yang memang
    ada di hasil parser, jadi sorotan sama dengan yang digambar engine.
    """
    km_sektor = {s.km for s in hasil.sektor_semua}
    out: list[dict] = []
    for m in parser_mod._RE_JARAK.finditer(teks):
        km = parser_mod._ke_km(m)
        if km is None:
            continue
        sebelum, sesudah = teks[: m.start()], teks[m.end():]
        mr = _RE_RADIUS.search(sebelum)
        ms = parser_mod._RE_ARAH_SESUDAH.match(sesudah)
        if ms and km in km_sektor and not mr:
            arah = [s.arah for s in hasil.sektor_semua if s.km == km]
            out.append({"awal": m.start(), "akhir": m.end() + ms.end(), "jenis": "sektor",
                        "km": km, "arah": arah})
        elif mr and hasil.radius_km == km:
            out.append({"awal": mr.start(), "akhir": m.end(), "jenis": "radius", "km": km})
    return out


def bulat(geom: dict, n: int = 5) -> dict:
    def r(c):
        if isinstance(c, (int, float)):
            return round(c, n)
        return [r(x) for x in c]
    return {**geom, "coordinates": r(geom["coordinates"])} if "coordinates" in geom else geom


def bagian(z, g) -> list[dict]:
    """Radius dan setiap sektor sebagai geometri terpisah, dibangun dengan fungsi engine.

    Gabungan semuanya sama dengan `z.geom`; halaman memakainya untuk menumbuhkan
    setiap frasa menjadi cincin atau irisannya sendiri.
    """
    out: list[dict] = []
    if z.radius_km:
        geom = zona_mod.ke_lonlat(zona_mod._lingkaran(z.radius_km), g)
        out.append({"jenis": "radius", "km": z.radius_km, "geom": bulat(mapping(geom))})
    for s in z.sektor_semua:
        w = zona_mod._irisan_sektor(s)
        if w is not None:
            geom = zona_mod.ke_lonlat(w, g)
            out.append({"jenis": "sektor", "arah": s.arah, "km": s.km, "geom": bulat(mapping(geom))})
    return out


def geom_sama(a: dict, b: dict, g) -> bool:
    """Zona dengan luas berbeda kurang dari 0,2% dianggap sama (sektor di dalam radius)."""
    ga, gb = zona_mod.ke_lokal(shape(a), g), zona_mod.ke_lokal(shape(b), g)
    return ga.symmetric_difference(gb).area < 0.002 * max(ga.area, gb.area)


def main() -> int:
    tmp = tempfile.mkdtemp(prefix="jangkau-cerita-")
    store.init_db(str(Path(tmp) / "cerita.db"))
    src = sumber_mod.SumberReplay(SKENARIO)
    sumber_mod.set_sumber(src)

    catat: list[tuple] = []

    def proses(k):
        h = engine_mod.proses_kejadian(k)
        if h.zona_baru and h.zona is not None:
            catat.append((k, h))
        return h

    scheduler._engine = lambda: proses  # type: ignore[assignment]
    langkah = 0
    while not src.selesai():
        r = scheduler.run_once(refresh_gunung=langkah == 0)
        if r["galat"]:
            print("galat:", r["galat"], file=sys.stderr)
            return 1
        langkah += 1

    g = store.gunung(KODE)
    assert g is not None
    tahap: list[dict] = []
    for k, h in catat:
        z = h.zona
        if z.kode_gunung != KODE:
            continue
        hasil = parser_mod.parse(z.teks_asli)
        butir = butir_pertama(z.teks_asli)
        lok = irisan_mod.irisan(z, g)
        item = {
            "kejadian_id": k.id,
            "nomor": k.nomor,
            "waktu_terbit": k.waktu_terbit.isoformat(),
            "level_teks": k.level_teks,
            "url_resmi": k.url_resmi,
            "butir_1": butir,
            "sorotan": sorotan(butir, hasil),
            "radius_km": z.radius_km,
            "sektor": [s.model_dump() for s in z.sektor_semua],
            "perlu_cek": z.perlu_cek,
            "alasan_cek": z.alasan_cek,
            "label": z.label,
            "geom": bulat(z.geom),
            "bagian": bagian(z, g),
            "lokasi": [{"id": x.lokasi.id, "cakupan": x.cakupan} for x in lok],
            "paket": len(h.paket),
        }
        if tahap and geom_sama(tahap[-1]["geom"], z.geom, g):
            tahap[-1].setdefault("nomor_lain", []).append(k.nomor)
            continue
        tahap.append(item)

    lokasi = []
    for lk in irisan_mod.muat_lokasi(KODE):
        titik = shape(lk.geom).representative_point()
        lokasi.append({
            "id": lk.id,
            "jenis": lk.jenis,
            "nama": lk.nama,
            "titik": [round(titik.x, 5), round(titik.y, 5)],
            "penduduk": lk.penduduk,
            "jarak_km": irisan_mod.jarak_km(lk, g),
        })

    meta = json.loads((config.ROOT / "fixtures" / SKENARIO / "meta.json").read_text(encoding="utf-8"))
    data_lok = json.loads((irisan_mod.DIR_LOKASI / f"{KODE}.geojson").read_text(encoding="utf-8"))
    wilayah = Counter(
        f"{f['properties'].get('kabupaten')}, {f['properties'].get('provinsi')}"
        for f in data_lok["features"] if f["properties"].get("jenis") == "desa"
    ).most_common(1)
    keluaran = {
        "dibuat_dengan": "backend/scripts/ekspor_cerita.py (replay + engine produk)",
        "skenario": SKENARIO,
        "sumber": meta.get("sumber"),
        "fixture_diambil_pada": meta.get("diambil_pada"),
        "sumber_lokasi": {k: v.get("nama") for k, v in data_lok["jangkau"]["sumber"].items()},
        "gunung": {"kode": g.kode, "nama": g.nama, "puncak": [g.lon, g.lat]},
        "radius_data_km": data_lok["jangkau"].get("radius_km"),
        "wilayah": wilayah[0][0] if wilayah else None,
        "tahap": tahap,
        "lokasi": lokasi,
    }
    KELUARAN.parent.mkdir(parents=True, exist_ok=True)
    KELUARAN.write_text(json.dumps(keluaran, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(tahap)} tahap, {len(lokasi)} lokasi -> {KELUARAN.relative_to(config.ROOT)}")
    for t in tahap:
        print(f"  {t['waktu_terbit']}  r={t['radius_km']}  sektor={t['sektor']}  "
              f"lokasi={len(t['lokasi'])}  paket={t['paket']}  cek={t['perlu_cek']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
