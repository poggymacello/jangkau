"""Tes parser rekomendasi: regresi korpus berlabel + pola satuan.

Korpus: app/parser/korpus/*.json (50 teks nyata, label tangan) dan
app/parser/korpus_uji/*.json (teks dokumentasi lain, aturan tidak disesuaikan).
"""
import json
import re
from pathlib import Path

import pytest

from app.parser import parse
from app.parser.evaluasi import DIR_KORPUS, DIR_UJI, muat_korpus, nilai, uraian_beda

FIX = Path(__file__).resolve().parents[2] / "fixtures"
KORPUS = muat_korpus(DIR_KORPUS) + muat_korpus(DIR_UJI)

# Teks yang memang belum terurai sama dengan label. Boleh tertahan perlu_cek,
# tidak boleh "salah". Kosong saat ini; isi dengan id + alasan bila menambah korpus.
GAGAL_DIKETAHUI: dict[str, str] = {}


def test_ukuran_korpus():
    assert 30 <= len(muat_korpus(DIR_KORPUS)) <= 50
    assert len({e["teks"] for e in KORPUS}) == len(KORPUS), "ada teks ganda"


@pytest.mark.parametrize("entri", KORPUS, ids=[e["id"] for e in KORPUS])
def test_korpus(entri):
    for k in ("teks", "gunung", "tanggal", "sumber", "sumber_url", "harapan"):
        assert entri.get(k), f"{entri['id']}: field {k} kosong"
    n = nilai(entri)
    assert n.hasil.teks_asli == entri["teks"], "teks asli harus utuh"
    assert n.kategori != "salah", f"{entri['id']} salah tanpa perlu_cek: {uraian_beda(n)}"
    if entri["id"] not in GAGAL_DIKETAHUI:
        assert n.kategori == "benar", f"{entri['id']}: {uraian_beda(n)} | alasan parser: {n.hasil.alasan}"
    if n.hasil.perlu_cek:
        assert n.hasil.alasan, "perlu_cek wajib punya alasan"


def test_alasan_tanpa_kata_terlarang():
    for e in KORPUS:
        a = parse(e["teks"]).alasan
        assert not re.search(r"\baman\b|\bKRB\b", a, re.IGNORECASE), f"{e['id']}: {a}"


# ---------- fixture replay (dipakai demo) ----------

def _teks_fixture(skenario: str, potongan: str) -> str:
    data = json.loads((FIX / skenario / "var.json").read_text(encoding="utf-8"))["data"]
    for x in data:
        t = (x.get("laporan_terakhir") or {}).get("rekomendasi") or ""
        if potongan in t:
            return t
    pytest.skip(f"teks '{potongan}' tidak ada di fixture {skenario}")


def test_krakatau_radius_3km_jelas():
    h = parse(_teks_fixture("krakatau_sep2026", "radius 3 km"))
    assert h.radius_km == 3.0 and h.sektor is None and h.sektor_semua == []
    assert not h.perlu_cek and h.kepercayaan >= 0.9


def test_semeru_sungai_tidak_jadi_sektor():
    h = parse(_teks_fixture("semeru_des2026", "Besuk Kobokan"))
    assert h.radius_km == 5.0 and h.sektor is None and h.sektor_semua == []
    kobokan = next(s for s in h.sungai if s.nama == "Besuk Kobokan")
    assert kobokan.jarak_km == 13 and kobokan.sempadan_m == 500
    assert {"Besuk Bang", "Besuk Kembar", "Besuk Sat"} <= {s.nama for s in h.sungai}
    assert h.perlu_cek and "17 km" in h.alasan   # jangkauan potensi tidak dibuang diam-diam


def test_lewotobi_rentang_9km():
    h = parse(_teks_fixture("lewotobi_nov2024", "sektoral 9 km pada arah Barat Daya - Barat Laut"))
    assert h.radius_km == 7.0 and not h.perlu_cek
    assert h.sektor is not None and (h.sektor.arah, h.sektor.km) == ("barat daya - barat laut", 9.0)


def test_lewotobi_dua_pusat():
    h = parse(_teks_fixture("lewotobi_nov2024", "G. Lewotobi Laki-laki dan G. Lewotobi Perempuan"))
    assert h.radius_km == 3.0 and h.perlu_cek
    assert [(r.km, r.pusat) for r in h.radius_lain] == [(3.0, "G. Lewotobi Perempuan")]
    assert [(s.arah, s.km) for s in h.sektor_semua] == [("utara - timur laut", 4.0), ("timur laut", 5.0)]


# ---------- satuan, angka, kata bilangan ----------

@pytest.mark.parametrize("teks,km", [
    ("tidak beraktivitas dalam radius 2,5 km dari kawah", 2.5),
    ("dalam radius 1.5 km dari kawah puncak", 1.5),
    ("di kawasan kawah dalam radius 500 m.", 0.5),
    ("radius 1500 meter dari pusat kawah utama", 1.5),
    ("pusat erupsi di kawah puncak dengan radius 3km", 3.0),
    ("dalam radius 3 kilometer dari kawah puncak", 3.0),
    ("dalam radius 3 KM dari pusat aktivitas", 3.0),
    ("tidak beraktivitas dalam radius tiga kilometer dari kawah", 3.0),
    ("tidak beraktivitas dalam radius dua setengah km dari kawah", 2.5),
    ("tidak memasuki radius lima ratus meter dari kawah", 0.5),
    ("tidak beraktivitas dalam radius dua belas km dari puncak", 12.0),
])
def test_radius_satuan(teks, km):
    h = parse(teks)
    assert h.radius_km == km and not h.perlu_cek, h.alasan


def test_angka_ribuan_ambigu_tidak_ditebak():
    h = parse("tidak memasuki radius 1.500 meter dari kawah")
    assert h.radius_km is None and h.perlu_cek and "ambigu" in h.alasan


def test_tanpa_angka_perlu_cek():
    t = "Masyarakat tidak mendekati dan bermalam di Kawah G. Sumbing."
    h = parse(t)
    assert h.perlu_cek and h.radius_km is None and h.kepercayaan == 0.0 and h.alasan
    assert h.teks_asli == t


def test_teks_kosong():
    h = parse("")
    assert h.perlu_cek and h.radius_km is None and h.teks_asli == ""


def test_dua_radius_berbeda_tidak_dipilih():
    h = parse("Tidak beraktivitas dalam radius 2 km dari kawah. Tidak mendaki dalam radius 4 km dari puncak.")
    assert h.radius_km is None and h.perlu_cek and "lebih dari satu nilai radius" in h.alasan


def test_pulau_baru_pusat_lain():
    h = parse("radius 2 km dari pusat erupsi. radius 1 km dari pulau baru.")
    assert h.radius_km == 2.0 and h.perlu_cek
    assert [(r.km, r.pusat) for r in h.radius_lain] == [(1.0, "pulau baru")]


def test_di_luar_radius_tidak_menambah_radius():
    h = parse("Tidak memasuki radius 500 m dari kawah. Masyarakat di luar radius 500 m diharap tenang.")
    assert h.radius_km == 0.5 and not h.perlu_cek


# ---------- sektor ----------

@pytest.mark.parametrize("teks,radius,sektor", [
    ("Tidak beraktivitas dalam radius 2 km serta sektor utara sejauh 3,5 km dari kawah.",
     2.0, [("utara", 3.5)]),
    ("tidak beraktivitas dalam radius 2 km dan 3 km sektor selatan dan tenggara dari pusat aktivitas",
     2.0, [("selatan", 3.0), ("tenggara", 3.0)]),
    ("radius 3 km dari puncak, serta radius 4 km untuk sektoral selatan-timur",
     3.0, [("selatan - timur", 4.0)]),
    ("radius 1.5 km dari puncak dan dalam wilayah sektoral arah barat-baratlaut sejauh 2.5 km",
     1.5, [("barat - barat laut", 2.5)]),
    ("radius 2 km dan perluasan sektoral berjarak 3.5 km ke arah bukaan kawah di bagian utara dari kawah",
     2.0, [("utara", 3.5)]),
    ("radius 7 Km dari pusat erupsi serta 4 Km  arah sektoral Utara-Timur laut  dan 5 Km pada sektor Timur laut",
     7.0, [("utara - timur laut", 4.0), ("timur laut", 5.0)]),
])
def test_sektor(teks, radius, sektor):
    h = parse(teks)
    assert h.radius_km == radius
    assert [(s.arah, s.km) for s in h.sektor_semua] == sektor
    assert (h.sektor.arah, h.sektor.km) == sektor[0]   # field lama = sektor pertama
    assert not h.perlu_cek, h.alasan


def test_sektor_tanpa_jarak_di_larangan_perlu_cek():
    h = parse("Tidak beraktivitas dalam radius 2 km dari kawah dan tidak memasuki sektor barat.")
    assert h.radius_km == 2.0 and h.perlu_cek and "sektor tanpa jarak" in h.alasan


def test_sektor_kewaspadaan_tanpa_jarak_diabaikan():
    h = parse("Tidak beraktivitas dalam radius 2 km dari kawah. Mewaspadai guguran lava pada sektor barat.")
    assert h.radius_km == 2.0 and not h.perlu_cek


# ---------- sungai ----------

def test_daftar_sungai_berjarak_merapi():
    h = parse("guguran lava pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km, "
              "Sungai Bedog, Krasak, Bebeng sejauh maksimal 7 km. Pada sektor tenggara meliputi Sungai Woro "
              "sejauh maksimal 3 km dan Sungai Gendol 5 km.")
    assert [(s.nama, s.jarak_km) for s in h.sungai] == [
        ("Boyong", 5), ("Bedog", 7), ("Krasak", 7), ("Bebeng", 7), ("Woro", 3), ("Gendol", 5)]
    assert h.sektor_semua == [] and h.perlu_cek


def test_sempadan_tanpa_nama_sungai():
    h = parse("Tidak beraktivitas dalam radius 5 km dari puncak dan 100 m dari tepi sungai.")
    assert h.perlu_cek and "tanpa nama sungai" in h.alasan
