"""Tes proksi ubin peta (app/api/ubin.py). Jaringan diganti httpx.MockTransport; tidak ada
panggilan sungguhan ke AWS atau EOX."""
from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config
from app.api import ubin
from app.main import app

PNG = b"\x89PNG\r\n\x1a\nisi-ubin"


@pytest.fixture
def jaringan(monkeypatch, tmp_path):
    """Cache di tmp_path dan sumber palsu yang mencatat setiap URL yang diminta."""
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    diminta: list[str] = []
    jawab = {"status": 200, "tipe": "image/png"}

    def tangani(req: httpx.Request) -> httpx.Response:
        diminta.append(str(req.url))
        return httpx.Response(jawab["status"], content=PNG, headers={"content-type": jawab["tipe"]})

    def klien_palsu():
        return httpx.AsyncClient(transport=httpx.MockTransport(tangani)), asyncio.Semaphore(4)

    monkeypatch.setattr(ubin, "_klien_http", klien_palsu)
    return diminta, jawab


def test_ubin_diambil_sekali_lalu_dari_cache(jaringan, tmp_path):
    diminta, _ = jaringan
    c = TestClient(app)
    for _ in range(2):
        r = c.get("/api/ubin/dem/12/3444/2145.png")
        assert r.status_code == 200
        assert r.content == PNG
        assert r.headers["content-type"] == "image/png"
        assert "immutable" in r.headers["cache-control"]
    assert diminta == ["https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/3444/2145.png"]
    assert (tmp_path / "ubin" / "dem" / "12" / "3444" / "2145.png").read_bytes() == PNG


def test_citra_memakai_urutan_wmts(jaringan):
    diminta, jawab = jaringan
    jawab["tipe"] = "image/jpeg"
    r = TestClient(app).get("/api/ubin/citra/12/2145/3444.jpg")
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert diminta == ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/"
                       "GoogleMapsCompatible/12/2145/3444.jpg"]


@pytest.mark.parametrize("path", [
    "/api/ubin/dem/15/0/0.png",        # di atas zoom maksimum
    "/api/ubin/dem/3/8/0.png",         # x di luar 0..7
    "/api/ubin/dem/3/0/-1.png",        # y negatif
    "/api/ubin/citra/2/0/4.jpg",
])
def test_ubin_di_luar_rentang_ditolak_tanpa_ke_sumber(jaringan, path):
    diminta, _ = jaringan
    assert TestClient(app).get(path).status_code == 404
    assert diminta == []


def test_bukan_angka_ditolak(jaringan):
    diminta, _ = jaringan
    assert TestClient(app).get("/api/ubin/dem/1/a/0.png").status_code == 422
    assert diminta == []


def test_sumber_gagal_tidak_di_cache(jaringan, tmp_path):
    diminta, jawab = jaringan
    jawab["status"] = 503
    c = TestClient(app)
    r = c.get("/api/ubin/dem/5/1/1.png")
    assert r.status_code == 502 and r.headers["cache-control"] == "no-store"
    assert not (tmp_path / "ubin" / "dem" / "5" / "1" / "1.png").exists()
    jawab["status"] = 200
    assert c.get("/api/ubin/dem/5/1/1.png").status_code == 200
    assert len(diminta) == 2


def test_jawaban_bukan_gambar_tidak_disimpan(jaringan, tmp_path):
    _, jawab = jaringan
    jawab["tipe"] = "text/html"
    assert TestClient(app).get("/api/ubin/dem/4/2/2.png").status_code == 502
    assert not list(tmp_path.rglob("*.png"))


def test_daftar_pemanasan_masuk_akal():
    tugas = ubin.daftar_pemanasan()
    assert {t[0] for t in tugas} == {"dem", "citra"}
    assert 300 < len(tugas) < 3000, len(tugas)
    assert all(ubin._valid(*t) for t in tugas)
    # tile beranda z12 di puncak Lewotobi ikut dipanaskan
    assert ("dem", 12, 3444, 2145) in tugas and ("citra", 12, 3444, 2145) in tugas
