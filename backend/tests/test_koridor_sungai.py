"""Koridor sungai di zona: data sungai sintetis untuk Gunung Uji, plus Semeru asli bila datanya ada."""
import json
import math

import pytest
from pyproj import Geod
from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import unary_union

from app import engine
from app.engine import irisan as imod
from app.engine import sungai as smod
from app.engine import zona as zmod
from app.models import Gunung, HasilParser, SungaiParser
from app.parser import parse
from app.parser.evaluasi import DIR_KORPUS
from tests import _uji_engine_data as uji

GEOD = Geod(ellps="WGS84")

# garis tengah alur sintetis ke timur, 2 sampai 22 km dari puncak (meter lokal, x = timur)
ALUR = LineString([(2000, 0), (8000, 300), (14000, -200), (22000, 0)])

# bentuk kalimat meniru rekomendasi Semeru Des 2026, nama sungai dan gunung palsu
TEKS = ("1. Tidak melakukan aktivitas apapun di sektor timur di sepanjang Kali Uji, sejauh 13 km "
        "dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas "
        "pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Kali Uji karena "
        "berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak.\n"
        "2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Uji.\n"
        "3. Mewaspadai potensi lahar di sepanjang Besuk Lain dan Besuk Jauh.")


def _tulis_sungai(folder, fitur: list[dict] | str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    isi = fitur if isinstance(fitur, str) else json.dumps(
        {"type": "FeatureCollection", "features": fitur})
    (folder / "UJI.geojson").write_text(isi, encoding="utf-8")


@pytest.fixture
def data_sungai(tmp_path, monkeypatch):
    folder = tmp_path / "sungai"
    _tulis_sungai(folder, [{
        "type": "Feature",
        "geometry": mapping(zmod.ke_lonlat(ALUR, uji.GUNUNG)),
        # nama di data berbeda dari teks; cocok lewat alias. `disebut_sebagai` sengaja
        # "waspada": engine harus memutuskan dari teks, bukan dari berkas data.
        "properties": {"id": "UJI-sungai-uji", "nama": "Uji Besar", "alias": ["Kali Uji"],
                       "sumber": "data uji sintetis", "disebut_sebagai": "waspada"},
    }])
    monkeypatch.setattr(smod, "DIR_SUNGAI", folder)
    smod._cache.clear()
    return folder


@pytest.fixture
def db(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)


def _di_zona(geom: dict, x: float, y: float) -> bool:
    return shape(geom).contains(zmod.ke_lonlat(Point(x, y), uji.GUNUNG))


def _luas_km2(geom: dict) -> float:
    luas, _ = GEOD.geometry_area_perimeter(shape(geom))
    return abs(luas) / 1e6


def _y_alur(x: float) -> float:
    """y garis tengah ALUR pada x (untuk menaruh titik uji pada jarak tertentu)."""
    return ALUR.intersection(LineString([(x, -5000), (x, 5000)])).y


def test_koridor_sesuai_teks(data_sungai):
    geom, catatan = zmod.buat_geom(parse(TEKS), uji.GUNUNG)
    # dalam 13 km: 400 m dari alur masuk, 700 m tidak
    assert _di_zona(geom, 10000, _y_alur(10000) + 400)
    assert not _di_zona(geom, 10000, _y_alur(10000) + 700)
    # di luar 13 km: sempadan 500 m, termasuk lewat 17 km (17 km bukan batas)
    assert _di_zona(geom, 16000, _y_alur(16000) - 450)
    assert _di_zona(geom, 20000, _y_alur(20000) + 300)
    assert not _di_zona(geom, 16000, _y_alur(16000) - 650)
    # ujung: sampai ujung data (22 km) ditambah sempadan, tidak lebih
    assert _di_zona(geom, 22400, 0)
    assert not _di_zona(geom, 23000, 0)
    # luas = lingkaran 5 km digabung buffer 500 m alur
    harapan = unary_union([Point(0, 0).buffer(5000, 64), ALUR.buffer(500)]).area / 1e6
    assert _luas_km2(geom) == pytest.approx(harapan, rel=0.02)

    teks_catatan = " | ".join(catatan)
    assert "lebar koridor Uji dalam 13 km tidak disebut teks" in teks_catatan
    assert "ujung sempadan Uji tidak disebut teks" in teks_catatan
    assert "garis tengah alur" in teks_catatan
    assert "tanpa jarak tidak digambar sebagai zona: Besuk Lain, Besuk Jauh" in teks_catatan
    assert not any("; " in c for c in catatan)  # alasan_cek dipecah "; " di dasbor


def test_parser_17km_jangkauan_potensi():
    h = parse(TEKS)
    assert "jarak 17 km adalah jangkauan potensi, bukan batas larangan" in h.alasan
    assert "tidak terurai" not in h.alasan
    assert h.perlu_cek and h.radius_km == 5.0
    # 17 km tidak menjadi jarak sungai atau radius
    assert all(s.jarak_km != 17 for s in h.sungai)


def test_zona_perlu_cek_dan_tambang_di_koridor(db, data_sungai, tmp_path, monkeypatch):
    folder = tmp_path / "lokasi_koridor"
    folder.mkdir()
    titik = [
        ("uji-tambang-dekat", "tambang", Point(16000, _y_alur(16000) + 300)),
        ("uji-tambang-jauh", "tambang", Point(16000, _y_alur(16000) + 900)),
        ("uji-pos-hulu", "pos", Point(9000, _y_alur(9000) - 200)),
        ("uji-desa-utara", "desa", Point(0, 9000).buffer(300)),
    ]
    (folder / "UJI.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": mapping(zmod.ke_lonlat(g, uji.GUNUNG)),
         "properties": {"id": i, "jenis": j, "nama": i, "sumber": "data uji sintetis"}}
        for i, j, g in titik]}), encoding="utf-8")
    monkeypatch.setattr(imod, "DIR_LOKASI", folder)
    imod._cache.clear()

    h = engine.proses_kejadian(uji.kejadian("VAR", "1", TEKS))
    assert h.zona.perlu_cek and h.zona.teks_asli == TEKS
    assert "lebar koridor Uji" in h.zona.alasan_cek and "jangkauan potensi" in h.zona.alasan_cek
    paket = {p.lokasi_id: p for p in h.paket}
    assert set(paket) == {"uji-tambang-dekat", "uji-pos-hulu"}
    assert paket["uji-tambang-dekat"].jarak_km == pytest.approx(16.0, abs=0.1)


def test_tanpa_berkas_sungai_tetap_jalan(tmp_path, monkeypatch):
    monkeypatch.setattr(smod, "DIR_SUNGAI", tmp_path / "tidak-ada")
    smod._cache.clear()
    geom, catatan = zmod.buat_geom(parse(TEKS), uji.GUNUNG)
    assert _luas_km2(geom) == pytest.approx(math.pi * 25, rel=0.02)
    assert "alur sungai tidak digambar (belum ada geometri sungai): Uji" in catatan


def test_berkas_sungai_rusak_tetap_jalan(tmp_path, monkeypatch):
    folder = tmp_path / "sungai"
    _tulis_sungai(folder, "{bukan json")
    monkeypatch.setattr(smod, "DIR_SUNGAI", folder)
    smod._cache.clear()
    assert smod.muat_sungai("UJI") == []
    geom, _ = zmod.buat_geom(parse(TEKS), uji.GUNUNG)
    assert _luas_km2(geom) == pytest.approx(math.pi * 25, rel=0.02)


def test_hanya_jarak_dipotong_di_jarak(data_sungai):
    h = HasilParser(radius_km=3, sungai=[SungaiParser(nama="Uji Besar", jarak_km=10)], teks_asli="x")
    geom, catatan = zmod.buat_geom(h, uji.GUNUNG)
    assert _di_zona(geom, 9000, _y_alur(9000) + 400)
    assert not _di_zona(geom, 10600, _y_alur(10600))   # lewat 10 km: tidak ada sempadan
    assert any("dipakai 500 m dari alur" in c for c in catatan)
    assert not any("ujung sempadan" in c for c in catatan)


def test_cocok_nama_tanpa_awalan(data_sungai):
    assert smod.norm_nama("Sungai Besuk  Kobokan") == "besuk kobokan"
    assert smod.norm_nama("K. Uji") == "uji" and smod.norm_nama("S.Uji") == "uji"
    assert smod.cari_sungai("Uji", "UJI").id == "UJI-sungai-uji"         # alias "Kali Uji"
    assert smod.cari_sungai("uji besar", "UJI").id == "UJI-sungai-uji"   # nama
    assert smod.cari_sungai("Uji Kecil", "UJI") is None
    assert smod.cari_sungai("Uji", "TIDAKADA") is None


SMR = Gunung(kode="SMR", nama="Semeru", lat=-8.108, lon=112.92, level=3)


@pytest.mark.skipif(not (smod.DIR_SUNGAI / "SMR.geojson").exists()
                    or not (imod.DIR_LOKASI / "SMR.geojson").exists(),
                    reason="data/sungai/SMR.geojson belum ada")
def test_semeru_asli_tambang_besuk_kobokan():
    """Rekomendasi Semeru 11 Des 2026 dengan data sungai dan lokasi asli."""
    smod._cache.clear()
    imod._cache.clear()
    korpus = json.loads((DIR_KORPUS / "11_SMR_202612110000.json").read_text(encoding="utf-8"))
    geom, catatan = zmod.buat_geom(parse(korpus["teks"]), SMR)
    z = shape(geom)
    lokasi = {lok.id: lok for lok in imod.muat_lokasi("SMR")}

    def masuk(i: str) -> bool:
        return z.intersects(shape(lokasi[i].geom))

    # tambang pasir 185, 303, 372 m dari garis tengah Besuk Kobokan, 15,9 sampai 20 km dari puncak
    assert all(masuk(i) for i in ("SMR-osm-w1210811214", "SMR-osm-w1210811213",
                                  "SMR-osm-w1210811211"))
    # tambang sekitar 8 km dari Besuk Kobokan dan Pos Pantau (6,7 km dari sungai) tidak masuk
    assert not any(masuk(i) for i in ("SMR-osm-w1276362247", "SMR-osm-w1276362248",
                                      "SMR-osm-w230527439"))
    assert any("ujung sempadan Besuk Kobokan" in c for c in catatan)
    assert any("Besuk Bang, Besuk Kembar, Besuk Sat" in c for c in catatan)
