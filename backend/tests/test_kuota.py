"""Tes kuota API MAGMA: anggaran 24 jam, batas harian, Retry-After, status-date gagal.

Jam dipalsukan (client.time), jaringan diganti httpx.MockTransport. Tidak ada panggilan sungguhan.
"""
from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, scheduler, store
from app.gateway import client as client_mod
from app.gateway import sumber
from app.gateway.client import MagmaClient, MagmaDitahan, baca_retry_after
from app.gateway.sumber import SumberLive
from app.main import app
from app.models import Gunung

FIX = config.ROOT / "fixtures"
AWAL = datetime(2026, 12, 13, 0, 0, tzinfo=UTC).timestamp()   # 07:00 WIB, awal hari kuota
PANTAU_10 = ["LWK", "KRA", "DUK", "SMR", "AWU", "IBU", "MER", "SEM", "BRO", "DEM"]


class Jam:
    def __init__(self, t: float) -> None:
        self.t = t

    def time(self) -> float:
        return self.t

    def sleep(self, detik: float) -> None:
        self.t += detik


@pytest.fixture
def jam(monkeypatch, tmp_path):
    j = Jam(AWAL)
    monkeypatch.setattr(client_mod, "time", j)
    monkeypatch.setattr(client_mod, "TOKEN_FILE", tmp_path / "token.json")
    monkeypatch.setattr(client_mod, "KUOTA_FILE", tmp_path / "kuota.json")
    monkeypatch.setattr(client_mod, "_client", None)
    yield j
    sumber.set_sumber(None)


def buat_klien(handler) -> MagmaClient:
    c = MagmaClient()
    c._http = httpx.Client(base_url="https://magma.uji", transport=httpx.MockTransport(handler))
    c._token, c._token_exp = "token-uji", AWAL + 10 * 86400   # tanpa login
    client_mod._client = c
    return c


def api_palsu(panggil: list[str], status_gagal: dict | None = None):
    daftar = json.loads((FIX / "volcano_list.json").read_text(encoding="utf-8"))
    status = json.loads((FIX / "status_date.json").read_text(encoding="utf-8"))

    def handler(req: httpx.Request) -> httpx.Response:
        p = req.url.path
        panggil.append(p)
        if p == sumber.EP_LIST:
            return httpx.Response(200, json=daftar)
        if p == sumber.EP_STATUS:
            if status_gagal and status_gagal.get("ya"):
                return httpx.Response(500)
            return httpx.Response(200, json=status)
        return httpx.Response(200, json={"data": []})
    return handler


def simulasi(jam: Jam, interval: int, jam_lama: int = 24) -> SumberLive:
    s = SumberLive(kode_pantau=PANTAU_10)
    for i in range(jam_lama * 3600 // interval):
        jam.t = max(jam.t, AWAL + i * interval)
        s.daftar_gunung()
        s.kejadian_baru()
    return s


def test_anggaran_24_jam_di_bawah_batas(jam):
    panggil: list[str] = []
    c = buat_klien(api_palsu(panggil))
    simulasi(jam, config.POLL_INTERVAL_SECONDS)
    total = len(panggil)
    # 10 gunung demo + gunung Level III fixture, VEN/VONA tiap putaran 180 dtk
    assert total < 2000, total
    assert total < config.MAGMA_BATAS_LUNAK   # hari normal tidak pernah masuk mode hemat
    assert panggil.count(sumber.EP_VEN) <= 24 * 3600 // 170 + 1
    assert panggil.count("/api/v2/volcano/var/LWK") <= 24 * 3600 // 1800 + 1
    r = c.ringkasan_kuota()
    assert r["total"] == total and r["hemat"] is False and r["ditahan_sampai"] is None


def test_interval_60_detik_tetap_dibatasi_ttl(jam):
    """Env lama POLL_INTERVAL_SECONDS=60: TTL per endpoint tetap menahan laju."""
    panggil: list[str] = []
    buat_klien(api_palsu(panggil))
    simulasi(jam, 60)
    assert len(panggil) < 2000, len(panggil)


def test_429_menahan_semua_panggilan_sampai_retry_after(jam):
    panggil: list[str] = []
    jawab = [httpx.Response(429, headers={"Retry-After": "120"})]

    def handler(req):
        panggil.append(req.url.path)
        return jawab.pop(0) if jawab else httpx.Response(200, json={"data": []})

    c = buat_klien(handler)
    with pytest.raises(MagmaDitahan):
        c.get(sumber.EP_VEN, {"page": 1}, ttl=170)
    assert len(panggil) == 1
    jam.t += 60
    with pytest.raises(MagmaDitahan):
        c.get(sumber.EP_VONA, {"page": 1}, ttl=170)
    assert len(panggil) == 1                     # tidak ada yang dikirim selama ditahan
    assert c.ringkasan_kuota()["ditahan_sampai"] is not None

    c2 = buat_klien(handler)                     # restart: penahanan dibaca dari kuota.json
    with pytest.raises(MagmaDitahan):
        c2.get(sumber.EP_VEN, {"page": 1}, ttl=170)
    assert len(panggil) == 1
    jam.t += 61
    assert c2.get(sumber.EP_VEN, {"page": 1}, ttl=170) == {"data": []}
    assert len(panggil) == 2
    assert c2.ringkasan_kuota()["ditahan_sampai"] is None


def test_baca_retry_after():
    sekarang = datetime(2026, 12, 13, 0, 59, tzinfo=UTC).timestamp()
    assert baca_retry_after("30", sekarang) == 30
    assert baca_retry_after("Sun, 13 Dec 2026 01:00:00 GMT", sekarang) == 60
    assert baca_retry_after(None, sekarang) == client_mod.RETRY_AFTER_BAWAAN
    assert baca_retry_after("bukan angka", sekarang) == client_mod.RETRY_AFTER_BAWAAN
    assert baca_retry_after("-5", sekarang) == 1
    assert baca_retry_after("999999", sekarang) == client_mod.RETRY_AFTER_MAKS


def test_batas_keras_berhenti_sampai_ganti_hari(jam, monkeypatch):
    monkeypatch.setattr(config, "MAGMA_BATAS_KERAS", 5)
    panggil: list[str] = []
    c = buat_klien(api_palsu(panggil))
    for i in range(5):
        c.get(f"/api/v2/volcano/var/K{i:02d}", ttl=0)
    with pytest.raises(MagmaDitahan, match="batas harian"):
        c.get(sumber.EP_VEN, {"page": 1}, ttl=0)
    assert len(panggil) == 5

    assert buat_klien(api_palsu(panggil)).ringkasan_kuota()["total"] == 5   # tersimpan, tahan restart

    jam.t = AWAL + 86400 + 1                     # 00:00 UTC berikutnya: reset
    c = client_mod._client
    c.get(sumber.EP_VEN, {"page": 1}, ttl=0)
    assert len(panggil) == 6
    r = c.ringkasan_kuota()
    assert r["total"] == 1 and r["hari_utc"] == "2026-12-14"


def test_batas_lunak_var_hanya_gunung_demo(jam, monkeypatch):
    buat_klien(api_palsu([]))
    s = SumberLive(kode_pantau=["LWK"])
    s._gunung = [Gunung(kode="XYZ", nama="Uji", lat=0.0, lon=0.0, level=4)]
    assert s._pantau() == ["LWK", "XYZ"]
    monkeypatch.setattr(config, "MAGMA_BATAS_LUNAK", 0)
    assert s._pantau() == ["LWK"]


def test_status_date_gagal_tidak_menimpa_daftar_lama(jam, tmp_path):
    store.init_db(str(tmp_path / "kuota.db"))
    panggil: list[str] = []
    gagal = {"ya": False}
    buat_klien(api_palsu(panggil, gagal))
    sumber.set_sumber(SumberLive(kode_pantau=[]))
    assert scheduler.run_once()["galat"] == []
    sebelum = {g.kode: g.status_teks for g in store.daftar_gunung()}
    assert any(sebelum.values())

    gagal["ya"] = True
    jam.t += sumber.TTL_STATUS + 1
    hasil = scheduler.run_once()
    assert any(g.startswith("gunung:") for g in hasil["galat"])
    assert {g.kode: g.status_teks for g in store.daftar_gunung()} == sebelum


LOGIN = "/api/login/stakeholder"


@pytest.fixture
def kredensial(monkeypatch):
    monkeypatch.setattr(config, "MAGMA_APP_ID", "id-uji")
    monkeypatch.setattr(config, "MAGMA_SECRET_KEY", "rahasia-uji")


def klien_baru(handler) -> MagmaClient:
    """Seperti proses yang baru di-restart: token dan jam login dibaca dari token.json."""
    c = MagmaClient()
    c._http = httpx.Client(base_url="https://magma.uji", transport=httpx.MockTransport(handler))
    client_mod._client = c
    return c


def siklus(jam: Jam, mulai: float, n: int) -> None:
    s = SumberLive(kode_pantau=["LWK", "KRA", "DUK", "SMR", "AWU"])
    for i in range(n):
        jam.t = max(jam.t, mulai + i * config.POLL_INTERVAL_SECONDS)
        try:
            s.daftar_gunung()
        except Exception:  # noqa: BLE001 - gagal adalah yang diuji
            pass
        s.kejadian_baru()


def test_kredensial_ditolak_login_maks_sekali_per_jam(jam, kredensial):
    """Setelah akses API berakhir MAGMA menolak token dan login. Jangkau tidak boleh login
    di setiap panggilan: paling sering sekali per jam, juga setelah restart."""
    panggil: list[str] = []

    def tolak(req):
        panggil.append(req.url.path)
        return httpx.Response(401, json={"message": "Unauthenticated"})

    buat_klien(tolak)
    siklus(jam, AWAL, 3000 // config.POLL_INTERVAL_SECONDS)       # 50 menit poller
    assert panggil.count(LOGIN) == 1, panggil.count(LOGIN)
    assert len(panggil) <= 2                                      # token ditolak sekali + satu login

    klien_baru(tolak)                                             # restart di menit ke-50
    siklus(jam, jam.t, 2)
    assert panggil.count(LOGIN) == 1

    siklus(jam, AWAL + client_mod.LOGIN_JEDA_DETIK + 1, 1)        # satu jam lewat: boleh coba lagi
    assert panggil.count(LOGIN) == 2


def test_login_429_menahan_semua_panggilan(jam, kredensial):
    panggil: list[str] = []

    def handler(req):
        panggil.append(req.url.path)
        if req.url.path == LOGIN:
            return httpx.Response(429, headers={"Retry-After": "120"})
        return httpx.Response(200, json={"data": []})

    c = buat_klien(handler)
    c._token = None
    with pytest.raises(MagmaDitahan, match="429"):
        c.get(sumber.EP_VEN, {"page": 1}, ttl=170)
    assert panggil == [LOGIN]
    assert c.ringkasan_kuota()["ditahan_sampai"] is not None
    jam.t += 60
    with pytest.raises(MagmaDitahan):
        c.get(sumber.EP_VONA, {"page": 1}, ttl=170)
    assert panggil == [LOGIN]                                     # tidak ada yang dikirim selama ditahan


def test_token_json_lama_tetap_boleh_login(jam, kredensial):
    """token.json dari versi sebelumnya belum punya login_terakhir: login pertama tetap jalan
    dan jamnya ikut disimpan."""
    client_mod.TOKEN_FILE.write_text(json.dumps({"token": "kedaluwarsa", "exp": 0}), encoding="utf-8")
    panggil: list[str] = []

    def handler(req):
        panggil.append(req.url.path)
        if req.url.path == LOGIN:
            return httpx.Response(200, json={"token": "token-baru", "expired_at": "2026-12-13 00:00:00"})
        return httpx.Response(200, json={"data": []})

    c = klien_baru(handler)
    assert c.get(sumber.EP_VEN, {"page": 1}, ttl=170) == {"data": []}
    assert panggil == [LOGIN, sumber.EP_VEN]
    tersimpan = json.loads(client_mod.TOKEN_FILE.read_text(encoding="utf-8"))
    assert tersimpan["token"] == "token-baru" and tersimpan["login_terakhir"] == AWAL


def test_api_kuota(jam):
    c = buat_klien(api_palsu([]))
    c.get(sumber.EP_VEN, {"page": 1}, ttl=170)
    r = TestClient(app).get("/api/kuota")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 1 and body["batas_keras"] == config.MAGMA_BATAS_KERAS
    assert body["per_endpoint"] == [{"path": sumber.EP_VEN, "jumlah": 1}]
    assert body["reset_pada"] == "2026-12-14T00:00:00Z"
