"""Tes parser sementara dengan teks rekomendasi nyata dari fixtures/."""
import json
from pathlib import Path

import pytest

from app.parser import parse

FIX = Path(__file__).resolve().parents[2] / "fixtures"


def _teks(skenario: str, jenis: str) -> list[str]:
    data = json.loads((FIX / skenario / f"{jenis}.json").read_text(encoding="utf-8"))["data"]
    if jenis == "var":
        hasil = [(x.get("laporan_terakhir") or {}).get("rekomendasi") for x in data]
    else:
        hasil = [x.get("rekomendasi") for x in data]
    return list(dict.fromkeys(t for t in hasil if t))


def _cari(skenario: str, jenis: str, potongan: str) -> str:
    for t in _teks(skenario, jenis):
        if potongan in t:
            return t
    pytest.skip(f"teks dengan '{potongan}' tidak ada di fixture {skenario}/{jenis}")


def test_krakatau_radius_3km_jelas():
    h = parse(_cari("krakatau_sep2026", "var", "radius 3 km"))
    assert h.radius_km == 3.0 and h.sektor is None
    assert not h.perlu_cek and h.kepercayaan >= 0.9


def test_dukono_radius_4km_jelas():
    h = parse(_cari("dukono_mei2026", "var", "radius 4 km"))
    assert h.radius_km == 4.0 and not h.perlu_cek


def test_awu_radius_kilometer():
    h = parse(_cari("awu_des2026", "var", "radius 3 kilometer"))
    assert h.radius_km == 3.0 and not h.perlu_cek


def test_semeru_multi_sektor_perlu_cek():
    t = _cari("semeru_des2026", "ven", "Besuk Kobokan")
    h = parse(t)
    assert h.perlu_cek
    assert h.radius_km == 5.0          # bagian radius tetap terurai
    assert h.sektor is None            # sektor sepanjang sungai tidak ditebak
    assert h.teks_asli == t


def test_lewotobi_sektoral_rentang_perlu_cek():
    h = parse(_cari("lewotobi_nov2024", "var", "sektoral 9 km pada arah Barat Daya - Barat Laut"))
    assert h.radius_km == 7.0 and h.perlu_cek and h.sektor is None


def test_koma_desimal_dan_meter():
    assert parse("tidak beraktivitas dalam radius 2,5 km dari kawah").radius_km == 2.5
    assert parse("dalam radius 1.5 km dari kawah puncak").radius_km == 1.5
    assert parse("di kawasan kawah dalam radius 500 m.").radius_km == 0.5


def test_sektor_sederhana():
    h = parse("Tidak beraktivitas dalam radius 2 km serta sektor utara sejauh 3,5 km dari kawah.")
    assert h.radius_km == 2.0
    assert h.sektor is not None and h.sektor.arah == "utara" and h.sektor.km == 3.5
    assert not h.perlu_cek


def test_tanpa_angka_perlu_cek():
    t = "Masyarakat tidak mendekati dan bermalam di Kawah G. Sumbing."
    h = parse(t)
    assert h.perlu_cek and h.radius_km is None and h.kepercayaan == 0.0 and h.alasan
    assert h.teks_asli == t


def test_dua_radius_berbeda_tidak_ditebak():
    h = parse("radius 2 km dari pusat erupsi. radius 1 km dari pulau baru.")
    assert h.radius_km is None and h.perlu_cek
