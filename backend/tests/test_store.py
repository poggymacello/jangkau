"""Tes store SQLite dengan DB sementara."""
from __future__ import annotations

import threading
from datetime import UTC, datetime, timedelta, timezone

import pytest

from app import store
from app.models import Gunung, Kejadian, Konfirmasi, Paket, Zona

T0 = datetime(2024, 11, 4, 0, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def db(tmp_path):
    store.init_db(str(tmp_path / "tes.db"))
    yield
    store.init_db(str(tmp_path / "lain.db"))  # lepas berkas tes


def _kej(n: int, kode="LWK", jenis="VEN", jam=0) -> Kejadian:
    return Kejadian(id=f"{jenis}:{kode}:{n}", jenis=jenis, kode_gunung=kode, nomor=str(n),
                    waktu_terbit=T0 + timedelta(hours=jam), teks_rekomendasi="radius 7 km",
                    diambil_pada=T0 + timedelta(hours=jam, minutes=5), mentah_json={"n": n})


def _zona(id: str, menit: int, kode="LWK") -> Zona:
    return Zona(id=id, kejadian_id="VAR:LWK:1", kode_gunung=kode,
                geom={"type": "Point", "coordinates": [122.7, -8.5]}, radius_km=7,
                label="Berdasarkan rekomendasi PVMBG no. 1", teks_asli="x",
                dibuat_pada=T0 + timedelta(minutes=menit))


def test_gunung():
    store.simpan_gunung([Gunung(kode="LWK", nama="Lewotobi Laki-laki", lat=-8.5, lon=122.7, level=4),
                         Gunung(kode="AWU", nama="Awu", lat=3.6, lon=125.4)])
    assert [g.kode for g in store.daftar_gunung()] == ["AWU", "LWK"]
    assert store.gunung("LWK").level == 4
    assert store.gunung("XXX") is None
    store.simpan_gunung([Gunung(kode="LWK", nama="Lewotobi Laki-laki", lat=-8.5, lon=122.7, level=3)])
    assert store.gunung("LWK").level == 3
    assert store.umur_data()["gunung"] is not None


def test_kejadian_baru_dan_urutan():
    assert store.simpan_kejadian(_kej(1, jam=1)) is True
    assert store.simpan_kejadian(_kej(1, jam=1)) is False
    store.simpan_kejadian(_kej(2, jam=3))
    store.simpan_kejadian(_kej(3, kode="KRA", jam=2))
    assert [k.nomor for k in store.daftar_kejadian()] == ["2", "3", "1"]
    assert [k.nomor for k in store.daftar_kejadian("LWK")] == ["2", "1"]
    assert len(store.daftar_kejadian(limit=1)) == 1
    k = store.kejadian("VEN:LWK:1")
    assert k.mentah_json == {"n": 1} and k.waktu_terbit == T0 + timedelta(hours=1)
    assert k.waktu_terbit.tzinfo is not None
    assert store.kejadian("tidak-ada") is None


def test_urutan_lintas_zona_waktu():
    # 06:00 WITA (= 22:00 UTC kemarin) harus lebih awal dari 23:00 UTC
    wita = timezone(timedelta(hours=8))
    a = _kej(1, jam=0).model_copy(update={"id": "A", "waktu_terbit": datetime(2024, 11, 5, 6, tzinfo=wita)})
    b = _kej(2, jam=0).model_copy(update={"id": "B", "waktu_terbit": datetime(2024, 11, 4, 23, tzinfo=UTC)})
    store.simpan_kejadian(a)
    store.simpan_kejadian(b)
    assert [k.id for k in store.daftar_kejadian()] == ["B", "A"]


def test_zona():
    store.simpan_zona(_zona("z1", 0))
    store.simpan_zona(_zona("z2", 10))
    store.simpan_zona(_zona("z3", 10))   # waktu sama: urutan simpan menentukan
    store.simpan_zona(_zona("k1", 20, kode="KRA"))
    assert store.zona("z1").radius_km == 7
    assert store.zona_aktif("LWK").id == "z3"
    assert store.zona_sebelumnya("LWK", "z3").id == "z2"
    assert store.zona_sebelumnya("LWK", "z2").id == "z1"
    assert store.zona_sebelumnya("LWK", "z1") is None
    assert store.zona_sebelumnya("LWK", "tidak-ada") is None
    assert store.zona_aktif("SMR") is None
    store.simpan_zona(_zona("z1", 0).model_copy(update={"disetujui_oleh": "operator"}))
    assert store.zona("z1").disetujui_oleh == "operator"
    assert store.zona_aktif("LWK").id == "z3"


def test_zona_berikutnya():
    store.simpan_zona(_zona("z1", 0))
    store.simpan_zona(_zona("z2", 10))
    store.simpan_zona(_zona("z3", 10))   # waktu sama: urutan simpan menentukan
    store.simpan_zona(_zona("k1", 5, kode="KRA"))
    assert store.zona_berikutnya("LWK", "z1").id == "z2"
    assert store.zona_berikutnya("LWK", "z2").id == "z3"
    assert store.zona_berikutnya("LWK", "z3") is None
    assert store.zona_berikutnya("LWK", "tidak-ada") is None


def test_kejadian_rentang():
    store.simpan_kejadian(_kej(1, jenis="VAR", jam=0))
    store.simpan_kejadian(_kej(2, jam=1))
    store.simpan_kejadian(_kej(3, jenis="VONA", jam=2))
    store.simpan_kejadian(_kej(4, jam=3))
    store.simpan_kejadian(_kej(5, kode="KRA", jam=1))
    data, jumlah = store.kejadian_rentang("LWK", T0)
    assert [k.nomor for k in data] == ["4", "3", "2", "1"]
    assert jumlah == {"VAR": 1, "VEN": 2, "VONA": 1}
    data, jumlah = store.kejadian_rentang("LWK", T0 + timedelta(hours=1), T0 + timedelta(hours=3))
    assert [k.nomor for k in data] == ["3", "2"] and jumlah == {"VEN": 1, "VONA": 1}
    data, jumlah = store.kejadian_rentang("LWK", T0, limit=1)
    assert [k.nomor for k in data] == ["4"] and sum(jumlah.values()) == 4
    data, jumlah = store.kejadian_rentang("LWK", T0, jenis=("VEN", "VONA"))
    assert [k.nomor for k in data] == ["4", "3", "2"] and jumlah == {"VEN": 2, "VONA": 1}


def test_paket_dan_konfirmasi():
    p = [Paket(id=f"p{i}", zona_id="z1", lokasi_id=f"l{i}", kejadian_id="VEN:LWK:1",
               status="baru", jarak_km=5.0, dibuat_pada=T0) for i in range(3)]
    store.simpan_paket(p)
    assert [x.id for x in store.paket_zona("z1")] == ["p0", "p1", "p2"]
    assert store.paket("p1").lokasi_id == "l1"
    assert store.paket_zona("z9") == []

    k = Konfirmasi(id="k1", paket_id="p1", token_hash="abc", dikirim_pada=T0, kedaluwarsa=T0 + timedelta(hours=72))
    store.simpan_konfirmasi(k)
    assert store.konfirmasi_by_hash("abc").id == "k1"
    assert store.konfirmasi_by_hash("zzz") is None
    store.tandai_diterima("k1", T0 + timedelta(hours=1))
    assert store.konfirmasi_paket("p1")[0].diterima_pada == T0 + timedelta(hours=1)
    store.tandai_diterima("tidak-ada", T0)  # tidak error


def test_umur_data():
    u = store.umur_data()
    assert u["VAR"] is None and u["VEN"] is None
    store.simpan_kejadian(_kej(1, jam=1))
    store.simpan_kejadian(_kej(2, jam=5))
    u = store.umur_data()
    assert datetime.fromisoformat(u["VEN"]) == T0 + timedelta(hours=5, minutes=5)
    assert u["VONA"] is None


def test_paralel():
    def kerja(mulai):
        for i in range(mulai, mulai + 50):
            store.simpan_kejadian(_kej(i, jam=i))
    ts = [threading.Thread(target=kerja, args=(i * 50,)) for i in range(4)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(store.daftar_kejadian(limit=1000)) == 200
