"""Tes endpoint tambahan untuk dashboard BPBD: zona-aktif, paket per zona, kendali replay."""
import json

import pytest
from fastapi.testclient import TestClient

from app import auth, config, engine
from app.api import umum
from app.gateway import sumber
from app.main import app
from tests import _uji_engine_data as uji

SANDI_UJI = "sandi-uji-panjang-123"


@pytest.fixture
def anon(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    umum.reset_batas()
    auth.reset()
    monkeypatch.setenv("OPERATOR_AKUN", f"op.uji:{auth.hash_sandi(SANDI_UJI, iterasi=1000)}")
    return TestClient(app)


@pytest.fixture
def c(anon):
    r = anon.post("/api/operator/masuk", json={"nama": "op.uji", "sandi": SANDI_UJI})
    assert r.status_code == 200
    anon.headers["Authorization"] = f"Bearer {r.json()['token']}"
    return anon


def test_zona_aktif(anon):
    assert anon.get("/api/gunung/UJI/zona-aktif").status_code == 404
    assert anon.get("/api/gunung/XXX/zona-aktif").status_code == 404
    engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    h2 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    b = anon.get("/api/gunung/uji/zona-aktif").json()
    assert b["id"] == h2.zona.id
    assert b["teks_asli"] == uji.TEKS_7KM
    assert b["label"].startswith("Berdasarkan rekomendasi PVMBG no. 2")
    assert b["atribusi"]["sumber"] == "MAGMA Indonesia, PVMBG"
    assert "geom" not in b


def test_paket_zona_hanya_operator_dan_tanpa_token(c, anon):
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_7KM, 0))
    zid = h.zona.id
    if h.zona.perlu_cek:
        c.post(f"/api/zona/{zid}/setujui")

    tanpa = TestClient(app)
    assert tanpa.get(f"/api/zona/{zid}/paket").status_code == 401

    b = c.get(f"/api/zona/{zid}/paket").json()
    assert b["jumlah"]["paket"] == len(h.paket) > 0
    assert b["jumlah"]["belum_dikirim"] == len(h.paket)
    pid = b["data"][0]["id"]
    assert b["data"][0]["lokasi"]["nama"].startswith(("Desa Uji", "Pos Uji"))

    kirim = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()
    token = kirim["data"][0]["tautan"].split("/l/")[1]

    b = c.get(f"/api/zona/{zid}/paket").json()
    teks = json.dumps(b)
    assert token not in teks and "token" not in teks
    baris = next(x for x in b["data"] if x["id"] == pid)
    assert baris["terkirim_pada"] and baris["diterima_pada"] is None
    assert b["jumlah"]["terkirim"] == 1 and b["jumlah"]["belum"] == 1

    assert anon.post(f"/api/lembar/{token}/diterima").status_code == 200
    b = c.get(f"/api/zona/{zid}/paket").json()
    baris = next(x for x in b["data"] if x["id"] == pid)
    assert baris["diterima_pada"] is not None
    assert b["jumlah"]["diterima"] == 1 and b["jumlah"]["belum"] == 0


def test_replay_langkah(c, monkeypatch):
    monkeypatch.setattr(config, "JANGKAU_MODE", "replay")
    src = sumber.SumberReplay("krakatau_sep2026")
    sumber.set_sumber(src)
    try:
        assert TestClient(app).post("/api/replay/langkah", json={}).status_code == 401
        st = c.get("/api/replay/status").json()
        assert st["posisi"] == 0 and "krakatau_sep2026" in st["skenario_tersedia"]
        r = c.post("/api/replay/langkah", json={"n": 3}).json()
        assert r["langkah"] == 3 and r["replay"]["posisi"] == 3
        r = c.post("/api/replay/langkah", json={"jenis": "VONA"}).json()
        assert r["baru"][-1].startswith("VONA:KRA:")
        assert c.get("/api/gunung/KRA/kejadian").json()["data"]
        assert c.post("/api/replay/langkah", json={"skenario": "tidak_ada"}).status_code == 404
        assert c.post("/api/replay/langkah", json={"n": 0}).status_code == 422
    finally:
        sumber.set_sumber(None)


def test_replay_tertutup_di_live(c, monkeypatch):
    monkeypatch.setattr(config, "JANGKAU_MODE", "live")
    assert c.get("/api/replay/status").status_code == 404
    assert c.post("/api/replay/langkah", json={}).status_code == 404


def test_health_menyebut_mode(anon):
    assert anon.get("/api/health").json()["mode"] in ("live", "replay")
