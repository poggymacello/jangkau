"""Tes REST API (TestClient tanpa lifespan: tidak ada scheduler, tidak ada jaringan)."""
import json
import re
import time
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import auth, engine, store
from app.api import umum
from app.main import app
from app.models import Kejadian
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


def test_lembar_linimasa_tanpa_paket_baru(c):
    """VEN/VONA saat zona tetap: lembar yang sudah dikirim tidak diganti; kejadian tampil di
    linimasanya. Angka paket di dasbor tetap satu per lokasi dan status kirim tidak ter-reset."""
    h1 = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    zid, pid = h1.zona.id, h1.paket[0].id
    token = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]["tautan"][3:]
    awal = _cek(c.get(f"/api/lembar/{token}"))["linimasa"]
    assert awal["jumlah"] == 0 and awal["per_jenis"] == {} and awal["sampai"] is None

    engine.proses_kejadian(uji.kejadian("VEN", "ven-1", None, 5))
    vona = Kejadian(id="VONA:UJI:vona-1", jenis="VONA", kode_gunung="UJI", nomor="vona-1",
                    waktu_terbit=uji.T0 + timedelta(minutes=6), teks_ringkas="Abu ke arah barat laut.",
                    diambil_pada=uji.T0 + timedelta(minutes=7))
    store.simpan_kejadian(vona)
    engine.proses_kejadian(vona)
    engine.proses_kejadian(uji.kejadian("VAR", "rutin", uji.TEKS_3KM, 7))   # VAR rutin: tidak di lembar
    lm = _cek(c.get(f"/api/lembar/{token}"))["linimasa"]
    assert lm["jumlah"] == 2 and lm["per_jenis"] == {"VEN": 1, "VONA": 1}
    assert [x["jenis"] for x in lm["data"]] == ["VONA", "VEN"]   # terbaru dulu
    assert lm["data"][0]["teks_ringkas"] == "Abu ke arah barat laut."

    b = c.get(f"/api/zona/{zid}/paket").json()
    assert b["jumlah"]["paket"] == 2 and b["jumlah"]["terkirim"] == 1
    assert b["jumlah"]["belum_dikirim"] == 1

    # zona berubah: linimasa lembar lama berhenti di VAR pengganti, lembar baru dibuat
    h2 = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    engine.proses_kejadian(uji.kejadian("VEN", "ven-2", None, 15))
    lama = c.get(f"/api/lembar/{token}").json()
    assert lama["linimasa"]["jumlah"] == 2 and lama["linimasa"]["sampai"] is not None
    assert lama["zona_aktif"]["id"] == h2.zona.id
    assert c.get(f"/api/zona/{h2.zona.id}/paket").json()["jumlah"]["paket"] == 4


def test_kirim_ulang_paket_yang_sama(c):
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    pid = h.paket[0].id
    r1 = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]
    engine.proses_kejadian(uji.kejadian("VEN", "ven-1", None, 5))
    r2 = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]
    assert r1["ulang"] is False and r2["ulang"] is True and r1["tautan"] != r2["tautan"]
    assert len(store.konfirmasi_paket(pid)) == 2
    assert len(store.paket_zona(h.zona.id)) == 2   # kirim ulang tidak membuat paket baru
    assert c.get(f"/api/lembar/{r1['tautan'][3:]}").status_code == 200   # tautan lama tetap berlaku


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


def test_lembar_level_replay_dari_laporan_bukan_hari_ini(c, monkeypatch):
    """Replay: badge level lembar/info mengikuti laporan replay (Level III), bukan status
    MAGMA hari ini (Level II). Live: tetap status MAGMA terkini."""
    from app import config
    store.simpan_gunung([uji.GUNUNG.model_copy(update={
        "level": 2, "status_teks": "Level II (Waspada)", "level_berlaku": "2026-12-12"})])
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    pid, lok = h.paket[0].id, h.paket[0].lokasi_id
    token = c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]["tautan"][3:]

    monkeypatch.setattr(config, "JANGKAU_MODE", "replay")
    b = _cek(c.get(f"/api/lembar/{token}"))
    assert b["mode"] == "replay"
    assert b["gunung"]["level"] == 3 and b["gunung"]["status_teks"] == "Level III (Siaga)"
    assert b["gunung"]["sumber_level"] == "replay"
    i = _cek(c.get(f"/api/info/{lok}"))
    assert i["gunung"]["level"] == 3 and i["mode"] == "replay"

    monkeypatch.setattr(config, "JANGKAU_MODE", "live")
    b = _cek(c.get(f"/api/lembar/{token}"))
    assert b["mode"] == "live" and b["gunung"]["level"] == 2
    assert b["gunung"]["sumber_level"] == "magma_terkini"


def test_diterima_tertunda_pakai_jam_tekan_yang_dibatasi(c):
    """Konfirmasi yang tertunda (tanpa sinyal) memakai jam tekan di HP, dibatasi ke
    [jam dikirim, sekarang] supaya jam HP yang salah tidak menulis waktu mustahil."""
    from app.engine.paket import hash_token

    def kirim_satu(nomor: str, menit: int) -> str:
        h = engine.proses_kejadian(uji.kejadian("VAR", nomor, uji.TEKS_3KM if menit == 0 else uji.TEKS_7KM, menit))
        pid = next(p.id for p in h.paket if p.status == "baru")
        return c.post("/api/paket/kirim", json={"paket_ids": [pid]}).json()["data"][0]["tautan"][3:]

    t1 = kirim_satu("1", 0)
    ditekan = datetime.now(UTC) + timedelta(milliseconds=50)   # ditekan offline, terkirim nanti
    time.sleep(1.2)
    r = c.post(f"/api/lembar/{t1}/diterima", json={"ditekan_pada": ditekan.isoformat()})
    assert r.status_code == 200
    assert abs(datetime.fromisoformat(r.json()["diterima_pada"]) - ditekan) < timedelta(milliseconds=1)
    assert c.post(f"/api/lembar/{t1}/diterima").status_code == 409

    t2 = kirim_satu("2", 10)
    dikirim = store.konfirmasi_by_hash(hash_token(t2)).dikirim_pada
    r = c.post(f"/api/lembar/{t2}/diterima",
               json={"ditekan_pada": (datetime.now(UTC) - timedelta(days=30)).isoformat()})
    assert datetime.fromisoformat(r.json()["diterima_pada"]) == dikirim.replace(tzinfo=dikirim.tzinfo or UTC)


def test_diterima_jam_tekan_masa_depan_dipotong_ke_sekarang(c):
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    tok = c.post("/api/paket/kirim", json={"paket_ids": [h.paket[0].id]}).json()["data"][0]["tautan"][3:]
    r = c.post(f"/api/lembar/{tok}/diterima",
               json={"ditekan_pada": (datetime.now(UTC) + timedelta(days=1)).isoformat()})
    assert datetime.fromisoformat(r.json()["diterima_pada"]) <= datetime.now(UTC)
