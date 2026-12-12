"""Tes scheduler + sumber replay/live tanpa jaringan."""
from __future__ import annotations

import json
import sys
from datetime import UTC, date, datetime, timedelta, timezone

import pytest

from app import config, scheduler, store
from app.gateway import sumber
from app.gateway.sumber import SumberLive, SumberReplay

FIX = config.ROOT / "fixtures"


@pytest.fixture(autouse=True)
def siapkan(tmp_path, monkeypatch):
    import httpx

    def tolak(*a, **k):
        raise AssertionError("Tes tidak boleh memanggil jaringan")
    monkeypatch.setattr(httpx.Client, "send", tolak)
    store.init_db(str(tmp_path / "tes.db"))
    yield
    sumber.set_sumber(None)
    store.init_db(str(tmp_path / "lain.db"))


@pytest.fixture
def engine_palsu(monkeypatch):
    diproses = []
    monkeypatch.setattr(scheduler, "_engine", lambda: diproses.append)
    return diproses


def _replay(skenario="lewotobi_nov2024", **kw) -> SumberReplay:
    if not (FIX / skenario / "var.json").exists():
        pytest.skip(f"fixture {skenario} belum ada")
    r = SumberReplay(skenario, folder=FIX, **kw)
    sumber.set_sumber(r)
    return r


def test_replay_langkah_kronologis(engine_palsu):
    r = _replay()
    total = r.status()["total"]
    assert total > 50
    h1 = scheduler.run_once()
    assert h1["mode"] == "replay" and h1["gunung"] > 60 and len(h1["baru"]) == 1
    assert store.gunung("LWK") is not None
    for _ in range(9):
        scheduler.run_once(refresh_gunung=False)
    assert len(engine_palsu) == 10
    waktu = [k.waktu_terbit for k in engine_palsu]
    assert waktu == sorted(waktu)
    assert r.status()["posisi"] == 10


def test_replay_tidak_maju_bila_diminta(engine_palsu):
    r = _replay()
    h = scheduler.run_once(maju=False)
    assert h["baru"] == [] and r.status()["posisi"] == 0 and engine_palsu == []


def test_replay_kontrol():
    r = _replay()
    batas = datetime(2024, 11, 4, 0, 0, tzinfo=UTC)
    lewat = r.maju_sampai(batas)
    assert lewat and all(k.waktu_terbit <= batas for k in lewat)
    vona = r.langkah_jenis("VONA")
    assert vona[-1].jenis == "VONA"
    assert all(k.kode_gunung == "LWK" for k in r.riwayat("LWK"))
    assert len(r.riwayat("LWK")) == r.status()["posisi"]
    r.reset()
    assert r.status()["posisi"] == 0
    r.langkah(10_000)
    assert r.selesai() and r.langkah() == [] and r.status()["berikut"] is None


def test_replay_ulang_tidak_dobel(engine_palsu):
    r = _replay()
    scheduler.run_once()
    r.reset()
    h = scheduler.run_once()
    assert h["baru"] == [] and len(engine_palsu) == 1


def test_replay_file_hilang(tmp_path):
    d = tmp_path / "fx" / "uji"
    d.mkdir(parents=True)
    (d / "meta.json").write_text(json.dumps({"kode": "LWK", "diambil_pada": "2026-12-11T01:00:00+00:00"}))
    src = json.loads((FIX / "lewotobi_nov2024" / "ven.json").read_text(encoding="utf-8"))
    (d / "ven.json").write_text(json.dumps({"data": src["data"][:3]}), encoding="utf-8")
    (d / "vona.json").write_text("{rusak", encoding="utf-8")
    r = SumberReplay("uji", folder=tmp_path / "fx")
    st = r.status()
    assert st["total"] == 3
    assert set(st["file_hilang"]) == {"uji/var.json", "uji/vona.json"}
    assert r.daftar_gunung() == []  # volcano_list tidak ada -> kosong, tidak error
    assert r.semua()[0].diambil_pada == datetime(2026, 12, 11, 1, tzinfo=UTC)


def test_engine_belum_ada(monkeypatch):
    _replay()
    monkeypatch.setitem(sys.modules, "app.engine", None)  # impor -> ImportError
    h = scheduler.run_once()
    assert len(h["baru"]) == 1 and h["galat"] == []


def test_engine_galat_tidak_menghentikan(monkeypatch):
    _replay(per_langkah=3)

    def rusak(k):
        raise ValueError("uji")
    monkeypatch.setattr(scheduler, "_engine", lambda: rusak)
    h = scheduler.run_once()
    assert len(h["baru"]) == 3 and len(h["galat"]) == 3
    assert len(store.daftar_kejadian()) == 3


def test_live_dengan_klien_palsu(monkeypatch, engine_palsu):
    ven = json.loads((FIX / "lewotobi_nov2024" / "ven.json").read_text(encoding="utf-8"))
    vona = json.loads((FIX / "lewotobi_nov2024" / "vona.json").read_text(encoding="utf-8"))
    var = json.loads((FIX / "lewotobi_nov2024" / "var.json").read_text(encoding="utf-8"))
    panggil = []

    def get_palsu(self, path, params=None, ttl=60.0):
        panggil.append((path, params))
        if path == sumber.EP_LIST:
            return json.loads((FIX / "volcano_list.json").read_text(encoding="utf-8"))
        if path == sumber.EP_STATUS:
            return json.loads((FIX / "status_date.json").read_text(encoding="utf-8"))
        if path == sumber.EP_VEN:
            return {"data": ven["data"][:5]}
        if path == sumber.EP_VONA:
            return {"data": vona["data"][:2]}
        if path == "/api/v2/volcano/var/LWK":
            return {"data": var["data"][:1]}
        raise RuntimeError("HTTP 500")   # gunung lain gagal -> dilewati

    monkeypatch.setattr(SumberLive, "_get", get_palsu)
    sumber.set_sumber(SumberLive(kode_pantau=["LWK", "KRA"]))
    h = scheduler.run_once()
    assert h["mode"] == "live"
    assert len(h["baru"]) == 8 and len(engine_palsu) == 8
    assert all(p.startswith("/api/v2/volcano/") for p, _ in panggil)
    assert scheduler.run_once()["baru"] == []   # kedua kali tidak ada yang baru


def test_live_filter_potong_tanggal(monkeypatch):
    dipakai = {}

    def get_palsu(self, path, params=None, ttl=60.0):
        dipakai.update(params or {})
        return {"data": []}
    monkeypatch.setattr(SumberLive, "_get", get_palsu)
    s = SumberLive(kode_pantau=[])
    s.riwayat_filter("VEN", "SMR", date(2026, 12, 1), date(2099, 1, 1))
    # API memakai tanggal WIB: end_date harus sebelum "hari ini" WIB, apa pun zona waktu mesin uji.
    hari_ini_wib = datetime.now(timezone(timedelta(hours=7))).date()
    assert date.fromisoformat(dipakai["end_date"]) < hari_ini_wib


def test_start_stop(monkeypatch):
    _replay()
    monkeypatch.setattr(scheduler, "_tugas_awal", lambda: None)
    s = scheduler.start()
    assert s.running and scheduler.start() is s
    assert s.get_job("poll_magma") is None   # replay: tidak maju otomatis
    scheduler.stop()


def test_live_filter_paginasi(monkeypatch):
    halaman = []

    def get_palsu(self, path, params=None, ttl=60.0):
        halaman.append(params["page"])
        item = {"id": f"u{params['page']}", "code_ga": "SMR", "iso_datetime": "2026-12-05T05:39:00Z"}
        return {"data": [item], "links": {}, "meta": {"current_page": params["page"], "last_page": 3}}
    monkeypatch.setattr(SumberLive, "_get", get_palsu)
    hasil = SumberLive(kode_pantau=[]).riwayat_filter("VEN", "SMR", date(2026, 12, 1), date(2026, 12, 5))
    assert halaman == [1, 2, 3] and len(hasil) == 3
