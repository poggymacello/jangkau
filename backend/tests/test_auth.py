"""Login operator: aksi berdampak hanya untuk operator yang masuk."""
import pytest
from fastapi.testclient import TestClient

from app import auth, engine
from app.api import umum
from app.main import app
from tests import _uji_engine_data as uji

SANDI = "sandi-uji-panjang-123"


@pytest.fixture
def c(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    umum.reset_batas()
    auth.reset()
    monkeypatch.setenv("OPERATOR_AKUN", f"op.uji:{auth.hash_sandi(SANDI, iterasi=1000)}")
    return TestClient(app)


def _zona_perlu_cek():
    teks = ("Tidak beraktivitas dalam radius 7 Km dari pusat erupsi, "
            "serta sektoral 9 km pada arah Barat Daya - Barat Laut.")
    return engine.proses_kejadian(uji.kejadian("VAR", "1", teks))


def _masuk(c, sandi=SANDI, nama="op.uji"):
    return c.post("/api/operator/masuk", json={"nama": nama, "sandi": sandi})


def test_hash_sandi():
    h = auth.hash_sandi("rahasia-sekali-123", iterasi=1000)
    assert "rahasia" not in h and auth.cek_sandi("rahasia-sekali-123", h)
    assert not auth.cek_sandi("salah-salah-salah", h)
    assert not auth.cek_sandi("x", "format-rusak")


def test_tanpa_login_ditolak(c):
    h = _zona_perlu_cek()
    r = c.post(f"/api/zona/{h.zona.id}/setujui")
    assert r.status_code == 401 and r.headers["www-authenticate"] == "Bearer"
    assert c.post("/api/paket/kirim", json={"paket_ids": [h.paket[0].id]}).status_code == 401
    c.headers["Authorization"] = "Bearer token-palsu"
    assert c.post(f"/api/zona/{h.zona.id}/setujui").status_code == 401


def test_login_salah_dan_batas(c):
    assert _masuk(c, sandi="sandi-salah-sekali").status_code == 401
    assert _masuk(c, nama="tidak.ada").status_code == 401
    for _ in range(3):
        _masuk(c, sandi="sandi-salah-sekali")
    # 5 gagal -> dikunci, bahkan dengan sandi benar
    assert _masuk(c).status_code == 429


def test_alur_login_setujui_keluar(c):
    r = _masuk(c)
    assert r.status_code == 200
    token = r.json()["token"]
    assert token not in str(auth._sesi)            # hanya hash yang disimpan
    c.headers["Authorization"] = f"Bearer {token}"
    assert c.get("/api/operator/saya").json() == {"nama": "op.uji"}
    h = _zona_perlu_cek()
    b = c.post(f"/api/zona/{h.zona.id}/setujui")
    assert b.status_code == 200 and b.json()["properties"]["disetujui_oleh"] == "op.uji"
    k = c.post("/api/paket/kirim", json={"paket_ids": [p.id for p in h.paket]})
    assert k.status_code == 200 and k.json()["dikirim_oleh"] == "op.uji"
    assert c.post("/api/operator/keluar").status_code == 200
    assert c.get("/api/operator/saya").status_code == 401


def test_sesi_kedaluwarsa(c, monkeypatch):
    token = _masuk(c).json()["token"]
    c.headers["Authorization"] = f"Bearer {token}"
    monkeypatch.setattr(auth.time, "time", lambda: 10**12)
    assert c.get("/api/operator/saya").status_code == 401


def test_akun_dicabut_sesi_ikut_mati(c, monkeypatch):
    token = _masuk(c).json()["token"]
    c.headers["Authorization"] = f"Bearer {token}"
    monkeypatch.setenv("OPERATOR_AKUN", f"lain:{auth.hash_sandi(SANDI, iterasi=1000)}")
    assert c.get("/api/operator/saya").status_code == 401


def test_tanpa_akun_terkonfigurasi(c, monkeypatch):
    monkeypatch.delenv("OPERATOR_AKUN")
    assert _masuk(c).status_code == 503
    h = _zona_perlu_cek()
    assert c.post(f"/api/zona/{h.zona.id}/setujui").status_code == 503
