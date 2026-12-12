"""Tes agen 6: kutipan resmi, langganan Web Push, ntfy, notifikasi saat kirim paket.

Tidak ada panggilan jaringan: pengirim Web Push dan ntfy diganti tiruan.
"""
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import auth, engine, notify, store
from app.api import umum
from app.engine.paket import hash_token
from app.main import app
from app.notify import ntfy, webpush
from tests import _uji_engine_data as uji

SANDI = "sandi-uji-panjang-123"
EP_FCM = "https://fcm.googleapis.com/fcm/send/abc123"
KUNCI = {"p256dh": "B" + "A" * 86, "auth": "Q" * 22}


@pytest.fixture
def c(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    umum.reset_batas()
    auth.reset()
    for k in ("VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "NTFY_URL", "NTFY_TOKEN", "PUBLIC_BASE_URL"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("OPERATOR_AKUN", f"op.uji:{auth.hash_sandi(SANDI, iterasi=1000)}")
    klien = TestClient(app)
    token = klien.post("/api/operator/masuk", json={"nama": "op.uji", "sandi": SANDI}).json()["token"]
    klien.headers["Authorization"] = f"Bearer {token}"
    return klien


@pytest.fixture
def vapid(monkeypatch):
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "BPub" + "x" * 83)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "priv" + "y" * 39)


def _kirim(c) -> tuple[str, str]:
    """Seed zona 3 km, kirim satu paket. Kembalikan (token, lokasi_id)."""
    h = engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM))
    p = h.paket[0]
    r = c.post("/api/paket/kirim", json={"paket_ids": [p.id]})
    assert r.status_code == 200, r.text
    return r.json()["data"][0]["tautan"][3:], p.lokasi_id


# ---------- kunci & endpoint ----------

def test_kunci_tanpa_konfigurasi(c):
    assert c.get("/api/notifikasi/kunci").json() == {"webpush": False, "vapid_public_key": None,
                                                     "ntfy": False}


def test_kunci_dengan_vapid(c, vapid):
    b = c.get("/api/notifikasi/kunci").json()
    assert b["webpush"] is True and b["vapid_public_key"].startswith("BPub")


@pytest.mark.parametrize("url,boleh", [
    (EP_FCM, True),
    ("https://updates.push.services.mozilla.com/wpush/v2/abc", True),
    ("https://web.push.apple.com/QGx", True),
    ("https://wns2-sg2p.notify.windows.com/w/?token=x", True),
    ("http://fcm.googleapis.com/fcm/send/x", False),          # bukan https
    ("https://fcm.googleapis.com.jahat.id/x", False),         # akhiran palsu
    ("https://localhost/x", False),
    ("https://169.254.169.254/latest", False),
    ("https://user:pw@fcm.googleapis.com/x", False),
    ("https://fcm.googleapis.com:8443/x", False),
    ("notify.windows.com", False),
])
def test_endpoint_diizinkan(url, boleh):
    assert webpush.endpoint_diizinkan(url) is boleh


# ---------- langganan ----------

def test_langganan_alur(c, vapid):
    token, lokasi = _kirim(c)
    body = {"endpoint": EP_FCM, "keys": KUNCI}
    r = c.post(f"/api/lembar/{token}/langganan", json=body)
    assert r.status_code == 200 and r.json() == {"lokasi_id": lokasi, "aktif": True}
    c.post(f"/api/lembar/{token}/langganan", json=body)          # idempoten
    assert store.jumlah_langganan(lokasi) == 1
    assert c.post(f"/api/lembar/{token}/langganan/hapus", json={"endpoint": EP_FCM}).status_code == 200
    assert store.jumlah_langganan(lokasi) == 0


def test_langganan_ditolak(c, vapid):
    token, _ = _kirim(c)
    jahat = {"endpoint": "https://evil.example/x", "keys": KUNCI}
    assert c.post(f"/api/lembar/{token}/langganan", json=jahat).status_code == 422
    assert c.post(f"/api/lembar/{token}/langganan",
                  json={"endpoint": EP_FCM, "keys": {"p256dh": "<script>", "auth": "x"}}).status_code == 422
    assert c.post("/api/lembar/" + "Z" * 22 + "/langganan",
                  json={"endpoint": EP_FCM, "keys": KUNCI}).status_code == 404


def test_langganan_tanpa_vapid_503(c):
    token, _ = _kirim(c)
    r = c.post(f"/api/lembar/{token}/langganan", json={"endpoint": EP_FCM, "keys": KUNCI})
    assert r.status_code == 503


def test_langganan_token_kedaluwarsa(c, vapid):
    token, _ = _kirim(c)
    k = store.konfirmasi_by_hash(hash_token(token))
    store.simpan_konfirmasi(k.model_copy(update={"kedaluwarsa": datetime.now(UTC) - timedelta(minutes=1)}))
    r = c.post(f"/api/lembar/{token}/langganan", json={"endpoint": EP_FCM, "keys": KUNCI})
    assert r.status_code == 410


def test_batas_perangkat_per_lokasi(c, vapid, monkeypatch):
    from app.api import notifikasi
    monkeypatch.setattr(notifikasi, "MAKS_PER_LOKASI", 2)
    token, _ = _kirim(c)
    kode = [c.post(f"/api/lembar/{token}/langganan",
                   json={"endpoint": f"{EP_FCM}{i}", "keys": KUNCI}).status_code for i in range(3)]
    assert kode == [200, 200, 409]


# ---------- pengiriman notifikasi ----------

def test_kirim_paket_memicu_webpush(c, vapid, monkeypatch):
    terkirim = []
    monkeypatch.setattr(webpush, "kirim", lambda lg, isi: terkirim.append((lg.endpoint, isi)) or "ok")
    token, lokasi = _kirim(c)
    c.post(f"/api/lembar/{token}/langganan", json={"endpoint": EP_FCM, "keys": KUNCI})
    p = store.paket_zona(store.zona_aktif("UJI").id)[0]
    r = c.post("/api/paket/kirim", json={"paket_ids": [p.id]})
    assert r.json()["notifikasi"] == {"webpush": True, "perangkat_berlangganan": 1, "ntfy": False}
    tautan_baru = r.json()["data"][0]["tautan"]
    assert terkirim and terkirim[-1][0] == EP_FCM
    isi = terkirim[-1][1]
    assert isi["tautan"] == tautan_baru and "Gunung Uji" in isi["judul"]
    assert "aman" not in (isi["judul"] + isi["isi"]).lower()


def test_ven_tanpa_perubahan_tidak_memicu_notifikasi(c, vapid, monkeypatch):
    """Notifikasi hanya saat operator mengirim. VEN berulang tidak membuat paket baru, jadi
    tidak ada lembar baru yang menunggu dikirim; kirim ulang memberi judul 'dikirim ulang'."""
    terkirim = []
    monkeypatch.setattr(webpush, "kirim", lambda lg, isi: terkirim.append(isi) or "ok")
    token, lokasi = _kirim(c)
    c.post(f"/api/lembar/{token}/langganan", json={"endpoint": EP_FCM, "keys": KUNCI})
    zona = store.zona_aktif("UJI")
    sebelum = {p.id for p in store.paket_zona(zona.id)}
    for i in range(5):
        h = engine.proses_kejadian(uji.kejadian("VEN", f"ven-{i}", None, 10 + i))
        assert h.paket == []
    assert {p.id for p in store.paket_zona(zona.id)} == sebelum and terkirim == []

    p = next(x for x in store.paket_zona(zona.id) if x.lokasi_id == lokasi)
    c.post("/api/paket/kirim", json={"paket_ids": [p.id]})
    assert len(terkirim) == 1 and "dikirim ulang" in terkirim[0]["judul"]
    assert "aman" not in terkirim[0]["judul"].lower()


def test_judul_lembar_baru_dan_kirim_ulang():
    baru = notify.ItemPemberitahuan("l1", "Desa Uji A", "Gunung Uji", "/l/x")
    assert notify.judul(baru) == "Gunung Uji: lembar baru untuk Desa Uji A"
    ulang = notify.ItemPemberitahuan("l1", "Desa Uji A", "Gunung Uji", "/l/x", ulang=True)
    assert notify.judul(ulang) == "Gunung Uji: lembar untuk Desa Uji A dikirim ulang"


def test_langganan_mati_dihapus(c, vapid, monkeypatch):
    monkeypatch.setattr(webpush, "kirim", lambda lg, isi: "kedaluwarsa")
    token, lokasi = _kirim(c)
    c.post(f"/api/lembar/{token}/langganan", json={"endpoint": EP_FCM, "keys": KUNCI})
    r = notify.beri_tahu([notify.ItemPemberitahuan(lokasi, "Desa", "Gunung Uji", "/l/x")])
    assert r.webpush_dihapus == 1 and store.jumlah_langganan(lokasi) == 0


def test_ntfy_tanpa_token_tidak_membawa_tautan(monkeypatch):
    monkeypatch.setenv("NTFY_URL", "https://ntfy.sh")
    monkeypatch.delenv("NTFY_TOKEN", raising=False)
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://jangkau.example")
    m = ntfy.pesan("uji-desa-a", "Judul", "Isi", "/l/TOKENRAHASIA123456")
    assert "TOKENRAHASIA" not in str(m)
    assert m["click"] == "https://jangkau.example/info/uji-desa-a"
    assert m["topic"] == "jangkau-uji-desa-a"


def test_ntfy_dengan_token_membawa_tautan(monkeypatch):
    monkeypatch.setenv("NTFY_URL", "https://ntfy.bpbd.example")
    monkeypatch.setenv("NTFY_TOKEN", "tk_rahasia")
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://jangkau.example")
    m = ntfy.pesan("uji-desa-a", "Judul", "Isi", "/l/TOKEN123")
    assert m["click"] == "https://jangkau.example/l/TOKEN123" and m["message"] == "Isi"


def test_ntfy_topik_disaring():
    assert ntfy.topik("a/b c:d") == "jangkau-a-b-c-d"


def test_ntfy_dipanggil_saat_kirim(c, monkeypatch):
    monkeypatch.setenv("NTFY_URL", "https://ntfy.sh")
    dipanggil = []
    monkeypatch.setattr(ntfy, "kirim", lambda *a: dipanggil.append(a) or True)
    _kirim(c)
    assert dipanggil and dipanggil[0][0].startswith("uji-")


# ---------- kutipan resmi ----------

KUTIPAN = {
    "kode_gunung": "UJI",
    "teks": "Kejadian ini tidak berpotensi menimbulkan tsunami.",
    "sumber_nama": "Badan Geologi, siaran pers",
    "sumber_url": "https://contoh.go.id/siaran-pers/1",
    "terbit_pada": "2026-12-01T03:00:00Z",
}


def test_kutipan_hanya_operator(c):
    anon = TestClient(app)
    assert anon.post("/api/kutipan", json=KUTIPAN).status_code == 401


def test_kutipan_alur(c):
    r = c.post("/api/kutipan", json=KUTIPAN)
    assert r.status_code == 201, r.text
    kid = r.json()["id"]
    d = c.get("/api/gunung/UJI/kutipan").json()
    assert d["data"][0]["teks"] == KUTIPAN["teks"] and "atribusi" in d
    token, lokasi = _kirim(c)
    assert c.get(f"/api/lembar/{token}").json()["kutipan_resmi"][0]["id"] == kid
    assert c.get(f"/api/info/{lokasi}").json()["kutipan_resmi"][0]["sumber_url"] == KUTIPAN["sumber_url"]
    assert c.post(f"/api/kutipan/{kid}/tarik").status_code == 200
    assert c.get("/api/gunung/UJI/kutipan").json()["data"] == []
    assert store.kutipan(kid).ditarik_pada is not None      # tercatat, tidak dihapus


@pytest.mark.parametrize("ubah", [
    {"sumber_url": "http://contoh.go.id/x"},
    {"sumber_url": "javascript:alert(1)"},
    {"teks": "pendek"},
    {"kode_gunung": "U$J"},
    {"terbit_pada": "2099-01-01T00:00:00Z"},
])
def test_kutipan_validasi(c, ubah):
    assert c.post("/api/kutipan", json={**KUTIPAN, **ubah}).status_code == 422


def test_kutipan_gunung_tidak_ada(c):
    assert c.post("/api/kutipan", json={**KUTIPAN, "kode_gunung": "XYZ"}).status_code == 404
