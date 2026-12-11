"""Tes REST API (TestClient tanpa lifespan: tidak ada scheduler, tidak ada jaringan)."""
import json
import re
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import auth, engine, store
from app.api import umum
from app.main import app
from tests import _uji_engine_data as uji

KUNCI_ATRIBUSI = {"sumber", "waktu_terbit", "diambil_pada", "url_resmi", "disclaimer"}


@pytest.fixture
def c(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    umum.reset_batas()
    auth.reset()
    monkeypatch.setenv("OPERATOR_AKUN", f"op.uji:{auth.hash_sandi(SANDI_UJI, iterasi=1000)}")
    klien = TestClient(app)
    r = klien.post("/api/operator/masuk", json={"nama": "op.uji", "sandi": SANDI_UJI})
    assert r.status_code == 200
    klien.headers["Authorization"] = f"Bearer {r.json()['token']}"
    return klien


SANDI_UJI = "sandi-uji-panjang-123"


def _tanpa_teks_asli(o):
    """Teks resmi verbatim boleh memuat kata apa pun; sisanya (buatan Jangkau) dicek."""
    if isinstance(o, dict):
        return {k: _tanpa_teks_asli(v) for k, v in o.items() if k != "teks_asli"}
    if isinstance(o, list):
        return [_tanpa_teks_asli(v) for v in o]
    return o


def _cek(resp, atribusi=True):
    assert resp.status_code == 200, resp.text
    body = resp.json()
    if atribusi:
        assert KUNCI_ATRIBUSI <= set(body["atribusi"]), body.keys()
        assert body["atribusi"]["sumber"] == "MAGMA Indonesia, PVMBG"
        assert "bukan kanal peringatan resmi PVMBG" in body["atribusi"]["disclaimer"].lower() \
            or "Bukan kanal peringatan resmi PVMBG" in body["atribusi"]["disclaimer"]
    teks = json.dumps(_tanpa_teks_asli(body), ensure_ascii=False)
    assert not re.search(r"\baman\b", teks, re.IGNORECASE)
    assert "KRB" not in teks
    return body


def _seed_dua_zona():
    z1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0)).zona
    h2 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    return z1, h2


def test_health_dan_umur_data(c):
    b = c.get("/api/health").json()
    assert b["ok"] and "umur_data" in b


def test_semua_respons_bencana_punya_atribusi(c):
    z1, h2 = _seed_dua_zona()
    z2 = h2.zona
    _cek(c.get("/api/gunung"))
    b = _cek(c.get("/api/gunung/UJI/kejadian"))
    assert b["zona_aktif_id"] == z2.id and b["data"][0]["nomor"] == "2"
    assert "mentah_json" not in b["data"][0]
    f = _cek(c.get(f"/api/zona/{z2.id}"))
    assert f["type"] == "Feature" and f["geometry"]["type"] == "Polygon"
    assert f["teks_asli"] == uji.TEKS_7KM
    assert f["properties"]["label"].startswith("Berdasarkan rekomendasi PVMBG no. 2")
    lok = _cek(c.get(f"/api/zona/{z2.id}/lokasi"))
    assert {x["id"] for x in lok["data"]} == {"uji-desa-a", "uji-desa-b", "uji-desa-c", "uji-pos-d"}
    d = _cek(c.get(f"/api/zona/{z2.id}/diff"))
    assert {x["id"] for x in d["baru"]} == {"uji-desa-c", "uji-pos-d"}
    assert {x["id"] for x in d["tetap"]} == {"uji-desa-a", "uji-desa-b"}
    assert d["keluar"] == [] and d["zona_sebelumnya"]["id"] == z1.id
    info = _cek(c.get("/api/info/uji-desa-c"))
    assert info["dalam_zona"] is True and info["jarak_km"] == pytest.approx(5.5, abs=0.05)
    info_e = _cek(c.get("/api/info/uji-dermaga-e"))
    assert info_e["dalam_zona"] is False
    assert info_e["keterangan_zona"] == "Tidak termasuk radius rekomendasi saat ini"


def test_validasi_input(c):
    assert c.get("/api/gunung/U$J/kejadian").status_code == 422
    assert c.get("/api/zona/" + "x" * 200).status_code == 422
    assert c.get("/api/lembar/pendek").status_code == 422
    assert c.get("/api/zona/tidak-ada").status_code == 404
    assert c.post("/api/paket/kirim", json={"paket_ids": []}).status_code == 422
    assert c.post("/api/paket/kirim", json={"paket_ids": ["a b"]}).status_code == 422


def test_alur_token(c):
    _, h2 = _seed_dua_zona()
    pid = h2.paket[0].id
    r = c.post("/api/paket/kirim", json={"paket_ids": [pid]})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    tautan = r.json()["data"][0]["tautan"]
    token = tautan.removeprefix("/l/")
    # token mentah tidak tersimpan
    assert store.konfirmasi_paket(pid)[0].token_hash != token
    lb = _cek(c.get(f"/api/lembar/{token}"))
    assert lb["rekomendasi"]["teks_asli"] == uji.TEKS_7KM
    assert lb["gunung"]["status_teks"] == "Level III (Siaga)"
    assert lb["sudah_diterima"] is False and lb["dalam_zona"] is True
    assert lb["jarak_km"] is not None
    assert c.post(f"/api/lembar/{token}/diterima").status_code == 200
    assert store.konfirmasi_paket(pid)[0].diterima_pada is not None
    assert c.post(f"/api/lembar/{token}/diterima").status_code == 409   # sekali pakai
    assert c.get(f"/api/lembar/{token}").json()["sudah_diterima"] is True
    assert c.get("/api/lembar/" + "A" * 22).status_code == 404


def test_token_kedaluwarsa(c):
    _, h2 = _seed_dua_zona()
    pid = h2.paket[0].id
    token = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]["tautan"][3:]
    k = store.konfirmasi_paket(pid)[0]
    lewat = datetime.now(UTC) - timedelta(minutes=1)
    store.simpan_konfirmasi(k.model_copy(update={"kedaluwarsa": lewat}))
    assert c.get(f"/api/lembar/{token}").status_code == 410
    assert c.post(f"/api/lembar/{token}/diterima").status_code == 410


def test_perlu_cek_harus_disetujui(c):
    # radius dari pulau baru (pusat lain) tidak bisa digambar -> zona perlu_cek
    teks = ("Tidak beraktivitas dalam radius 7 Km dari pusat erupsi. "
            "Tidak memasuki wilayah radius 1 km dari pulau baru di sektor barat laut.")
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", teks))
    assert h.zona.perlu_cek and h.paket
    ids = [p.id for p in h.paket]
    assert c.post("/api/paket/kirim", json={"paket_ids": ids}).status_code == 409
    b = _cek(c.post(f"/api/zona/{h.zona.id}/setujui"))
    assert b["properties"]["disetujui_oleh"] == "op.uji"   # dari sesi, bukan isian
    r = c.post("/api/paket/kirim", json={"paket_ids": ids})
    assert r.status_code == 200 and len(r.json()["data"]) == len(ids)


def test_rate_limit(c, monkeypatch):
    monkeypatch.setattr(umum, "BATAS_PER_MENIT", 3)
    kode = [c.get("/api/lembar/" + "B" * 22).status_code for _ in range(5)]
    assert kode[:3] == [404, 404, 404] and kode[3:] == [429, 429]


def test_header_keamanan(c):
    r = c.get("/api/health")
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_openapi_memuat_semua_rute(c):
    paths = c.get("/openapi.json").json()["paths"]
    for p in ["/api/gunung", "/api/gunung/{kode}/kejadian", "/api/zona/{zona_id}",
              "/api/zona/{zona_id}/lokasi", "/api/zona/{zona_id}/diff",
              "/api/zona/{zona_id}/setujui", "/api/paket/kirim", "/api/lembar/{token}",
              "/api/lembar/{token}/diterima", "/api/info/{lokasi_id}"]:
        assert p in paths
