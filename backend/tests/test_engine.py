"""Tes mesin zona/irisan/diff/paket (tanpa jaringan, DB sementara, lokasi sintetis)."""
import json
import math
import time

import pytest
from pyproj import Geod
from shapely.geometry import shape

from app import engine, store
from app.engine import zona as zmod
from app.engine.irisan import irisan
from app.engine.paket import buat_token, hash_token, kedaluwarsa
from app.models import HasilParser, SektorParser
from tests import _uji_engine_data as uji

GEOD = Geod(ellps="WGS84")


@pytest.fixture
def db(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    return store


def _luas_km2(geom: dict) -> float:
    luas, _ = GEOD.geometry_area_perimeter(shape(geom))
    return abs(luas) / 1e6


def test_luas_radius_3km():
    geom, _ = zmod.buat_geom(HasilParser(radius_km=3, teks_asli="x"), uji.GUNUNG)
    assert _luas_km2(geom) == pytest.approx(math.pi * 9, rel=0.02)


@pytest.mark.parametrize("arah,cek", [
    ("utara", lambda c, g: c.y > g.lat and abs(c.x - g.lon) < 0.005),
    ("timur", lambda c, g: c.x > g.lon and abs(c.y - g.lat) < 0.005),
    ("barat daya", lambda c, g: c.x < g.lon and c.y < g.lat),
    ("Barat Daya - Barat Laut", lambda c, g: c.x < g.lon and abs(c.y - g.lat) < 0.005),
])
def test_arah_sektor(arah, cek):
    h = HasilParser(sektor=SektorParser(arah=arah, km=5), teks_asli="x")
    geom, catatan = zmod.buat_geom(h, uji.GUNUNG)
    assert not catatan
    assert cek(shape(geom).centroid, uji.GUNUNG)


def test_rentang_azimut():
    assert zmod.rentang_azimut("utara") == (-22.5, 22.5)
    assert zmod.rentang_azimut("barat daya - barat laut") == (225.0, 315.0)
    assert zmod.rentang_azimut("barat-baratlaut") == (270.0, 315.0)
    assert zmod.rentang_azimut("arah bukaan kawah") is None


def test_union_radius_dan_sektor_lebih_luas():
    r, _ = zmod.buat_geom(HasilParser(radius_km=3, teks_asli="x"), uji.GUNUNG)
    rs, _ = zmod.buat_geom(HasilParser(radius_km=3, sektor=SektorParser(arah="barat", km=6),
                                       teks_asli="x"), uji.GUNUNG)
    # lingkaran 3 km + irisan 45 derajat dari 3 sampai 6 km
    tambahan = math.pi / 8 * (36 - 9)
    assert _luas_km2(rs) == pytest.approx(_luas_km2(r) + tambahan, rel=0.02)


def test_label_tanpa_krb_dan_tanpa_aman():
    lbl = zmod.label_zona("202612110000", "2026-12-11")
    assert lbl.startswith("Berdasarkan rekomendasi PVMBG no. 202612110000")
    assert "KRB" not in lbl and "aman" not in lbl.lower()


def test_irisan_penuh_sebagian(db):
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM))
    hasil = {x.lokasi.id: x for x in irisan(h.zona, uji.GUNUNG)}
    assert set(hasil) == {"uji-desa-a", "uji-desa-b"}
    assert hasil["uji-desa-a"].cakupan == "penuh"
    assert hasil["uji-desa-b"].cakupan == "sebagian"
    assert hasil["uji-desa-a"].jarak_km == pytest.approx(1.5, abs=0.02)


def test_diff_baru_tetap_keluar(db):
    h1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    assert {p.status for p in h1.paket} == {"baru"}
    h2 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    assert h2.zona_baru
    st = {p.lokasi_id: p.status for p in h2.paket}
    assert st == {"uji-desa-a": "tetap", "uji-desa-b": "tetap",
                  "uji-desa-c": "baru", "uji-pos-d": "baru"}
    h3 = engine.proses_kejadian(uji.kejadian("VAR", "3", uji.TEKS_3KM, 20))
    st = {p.lokasi_id: p.status for p in h3.paket}
    assert st["uji-desa-c"] == "keluar" and st["uji-pos-d"] == "keluar"
    assert "uji-dermaga-e" not in st


def test_ven_tanpa_perubahan_masuk_linimasa_tanpa_paket_baru(db):
    """Kasus Anak Krakatau Sep 2026: status & rekomendasi sama. VEN/VONA/STATUS tetap diproses,
    tetapi cukup masuk linimasa lembar yang sudah ada: satu lembar per lokasi per zona."""
    h1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    assert len(h1.paket) == 2 and h1.linimasa == 0
    for i, (jenis, teks) in enumerate([("VEN", uji.TEKS_3KM), ("VONA", None), ("STATUS", None),
                                       ("VEN", uji.TEKS_7KM)], start=1):
        # VEN dengan teks 7 km pun tidak mengganti zona (hanya VAR yang menetapkan zona)
        h = engine.proses_kejadian(uji.kejadian(jenis, f"{jenis.lower()}-{i}", teks, 5 + i))
        assert not h.zona_baru and h.zona.id == h1.zona.id
        assert h.paket == [] and h.linimasa == 2
        assert "linimasa 2 lembar" in " ".join(h.catatan)
    # VAR rutin dengan teks sama: zona dipakai ulang, tanpa paket baru, tidak di linimasa lembar
    h4 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_3KM + "  ", 360))
    assert not h4.zona_baru and h4.paket == [] and h4.linimasa == 0
    semua = store.paket_zona(h1.zona.id)
    assert len(semua) == 2 and len({p.lokasi_id for p in semua}) == 2
    assert {p.kejadian_id for p in semua} == {"VAR:UJI:1"}   # pemicu tetap kejadian pembuat lembar


def test_zona_berubah_satu_paket_per_lokasi_per_zona(db):
    h1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    engine.proses_kejadian(uji.kejadian("VEN", "ven-1", None, 5))
    h2 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    assert h2.zona_baru and len(h2.paket) == 4 and h2.linimasa == 0
    h3 = engine.proses_kejadian(uji.kejadian("VEN", "ven-2", None, 15))
    assert h3.paket == [] and h3.linimasa == 4
    # memproses ulang kejadian yang sama juga tidak menggandakan lembar
    assert engine.proses_kejadian(store.kejadian("VAR:UJI:2")).paket == []
    assert len(store.paket_zona(h1.zona.id)) == 2
    lembar_z2 = store.paket_zona(h2.zona.id)
    assert len(lembar_z2) == 4 == len({p.lokasi_id for p in lembar_z2})
    assert len({p.id for p in lembar_z2} & {p.id for p in store.paket_zona(h1.zona.id)}) == 0


def test_lokasi_baru_di_zona_sama_dapat_paket(db, tmp_path, monkeypatch):
    """Data lokasi bertambah setelah zona dibuat: kejadian berikutnya membuat paket hanya untuk
    lokasi yang belum punya lembar; lokasi lama tetap satu lembar."""
    from app.engine import irisan as imod
    sebagian = tmp_path / "lokasi-sebagian"
    sebagian.mkdir()
    lengkap = imod.DIR_LOKASI
    data = json.loads((lengkap / "UJI.geojson").read_text(encoding="utf-8"))
    data["features"] = [f for f in data["features"] if f["properties"]["id"] == "uji-desa-a"]
    (sebagian / "UJI.geojson").write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(imod, "DIR_LOKASI", sebagian)
    imod._cache.clear()
    h1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    assert [p.lokasi_id for p in h1.paket] == ["uji-desa-a"]

    monkeypatch.setattr(imod, "DIR_LOKASI", lengkap)
    imod._cache.clear()
    h2 = engine.proses_kejadian(uji.kejadian("VEN", "ven-1", None, 5))
    assert [p.lokasi_id for p in h2.paket] == ["uji-desa-b"] and h2.linimasa == 1
    assert h2.paket[0].status == "baru" and h2.paket[0].zona_id == h1.zona.id
    h3 = engine.proses_kejadian(uji.kejadian("VEN", "ven-2", None, 6))
    assert h3.paket == [] and h3.linimasa == 2


def test_vona_tanpa_zona_tidak_mengarang(db):
    h = engine.proses_kejadian(uji.kejadian("VONA", "vona-1", None))
    assert h.zona is None and h.paket == []


def test_perlu_cek_hanya_gambar_bagian_yakin(db):
    # alur sungai belum bisa digambar: hanya radius yang tergambar, zona perlu_cek
    teks = ("1. Tidak melakukan aktivitas apapun dalam radius 7 Km dari pusat erupsi. "
            "Tidak beraktivitas di sepanjang Besuk Kobokan, sejauh 13 km dari puncak.")
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", teks))
    assert h.zona.perlu_cek and h.zona.radius_km == 7.0 and h.zona.sektor is None
    assert [s.nama for s in h.zona.sungai] == ["Besuk Kobokan"] and "Besuk Kobokan" in h.zona.alasan_cek
    assert h.zona.teks_asli == teks
    assert _luas_km2(h.zona.geom) == pytest.approx(math.pi * 49, rel=0.02)


def test_sektor_rentang_lewotobi_digambar(db):
    teks = ("1. Masyarakat tidak melakukan aktivitas apapun dalam radius 7 Km dari pusat erupsi, "
            "serta sektoral 9 km pada arah Barat Daya - Barat Laut.")
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", teks))
    assert not h.zona.perlu_cek and h.zona.radius_km == 7.0
    assert [(s.arah, s.km) for s in h.zona.sektor_semua] == [("barat daya - barat laut", 9.0)]
    # lingkaran 7 km + irisan 90 derajat dari 7 sampai 9 km
    assert _luas_km2(h.zona.geom) == pytest.approx(math.pi * 49 + math.pi / 4 * (81 - 49), rel=0.02)


def test_banyak_sektor_digabung():
    h = HasilParser(radius_km=2, sektor_semua=[SektorParser(arah="selatan", km=3),
                                               SektorParser(arah="tenggara", km=3)], teks_asli="x")
    geom, catatan = zmod.buat_geom(h, uji.GUNUNG)
    assert not catatan
    # lingkaran 2 km + dua oktan (total 90 derajat) dari 2 sampai 3 km
    assert _luas_km2(geom) == pytest.approx(math.pi * 4 + math.pi / 4 * (9 - 4), rel=0.02)


def test_tanpa_angka_zona_kosong(db):
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", "Tidak bermalam di kawah."))
    assert h.zona.perlu_cek and h.zona.geom["type"] == "GeometryCollection"
    assert h.paket == []


def test_data_lokasi_tidak_ada(db, monkeypatch, tmp_path):
    from app.engine import irisan as imod
    monkeypatch.setattr(imod, "DIR_LOKASI", tmp_path / "kosong")
    imod._cache.clear()
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM))
    assert h.zona is not None and h.paket == []


def test_cepat(db):
    mulai = time.perf_counter()
    engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM))
    engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 5))
    assert time.perf_counter() - mulai < 2.0


def test_token():
    token, k = buat_token("paket-1")
    assert len(token) >= 22 and k.token_hash == hash_token(token) and token not in k.token_hash
    assert (k.kedaluwarsa - k.dikirim_pada).total_seconds() == 72 * 3600
    assert not kedaluwarsa(k)
    assert kedaluwarsa(k, k.kedaluwarsa)
