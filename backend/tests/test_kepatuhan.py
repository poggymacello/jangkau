"""Tes agen 7: cek kepatuhan otomatis (00_INFO.md §2, MEGA_PROMPT §1).

1. Setiap rute GET /api dikelompokkan: info bencana (wajib objek atribusi) atau teknis.
   Rute baru yang belum dikelompokkan membuat tes gagal, jadi tidak ada yang lolos tanpa dicek.
2. Setiap rute info bencana benar-benar mengembalikan atribusi lengkap dan tanpa kata
   "aman"/"KRB" di teks buatan Jangkau.
3. Teks antarmuka dasbor tidak memuat "aman" atau "KRB".
4. Header keamanan API, dan .env.example tanpa rahasia.
"""
import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import auth, engine
from app.api import umum
from app.main import app
from tests import _uji_engine_data as uji

ROOT = Path(__file__).resolve().parents[2]
SANDI = "sandi-uji-panjang-123"
KUNCI_ATRIBUSI = {"sumber", "waktu_terbit", "diambil_pada", "url_resmi", "disclaimer"}

# GET yang memuat informasi bencana -> wajib atribusi (sumber, waktu, disclaimer)
INFO_BENCANA = {
    "/api/gunung",
    "/api/gunung/{kode}/kejadian",
    "/api/gunung/{kode}/zona-aktif",
    "/api/gunung/{kode}/kutipan",
    "/api/zona/{zona_id}",
    "/api/zona/{zona_id}/lokasi",
    "/api/zona/{zona_id}/diff",
    "/api/zona/{zona_id}/paket",
    "/api/lembar/{token}",
    "/api/info/{lokasi_id}",
}
# GET teknis: tidak memuat status/rekomendasi/kejadian
TEKNIS = {"/api/health", "/api/kuota", "/api/operator/saya", "/api/replay/status", "/api/notifikasi/kunci",
          # tile peta (gambar elevasi dan citra), bukan informasi kebencanaan
          "/api/ubin/dem/{z}/{x}/{y}.png", "/api/ubin/citra/{z}/{y}/{x}.jpg"}


@pytest.fixture
def c(tmp_path, monkeypatch):
    uji.siapkan(tmp_path, monkeypatch)
    umum.reset_batas()
    auth.reset()
    monkeypatch.setenv("OPERATOR_AKUN", f"op.uji:{auth.hash_sandi(SANDI, iterasi=1000)}")
    klien = TestClient(app)
    token = klien.post("/api/operator/masuk", json={"nama": "op.uji", "sandi": SANDI}).json()["token"]
    klien.headers["Authorization"] = f"Bearer {token}"
    return klien


def _rute_get() -> set[str]:
    return {p for p, ops in app.openapi()["paths"].items() if "get" in ops and p.startswith("/api")}


def test_semua_rute_get_sudah_dikelompokkan():
    belum = _rute_get() - INFO_BENCANA - TEKNIS
    assert not belum, f"Rute GET baru belum dikelompokkan (info bencana atau teknis): {belum}"
    assert not (INFO_BENCANA & TEKNIS)
    hilang = (INFO_BENCANA | TEKNIS) - _rute_get()
    assert not hilang, f"Daftar kepatuhan menyebut rute yang sudah tidak ada: {hilang}"


def _tanpa_teks_resmi(o):
    """Teks resmi verbatim (rekomendasi, kutipan) boleh memuat kata apa pun."""
    if isinstance(o, dict):
        return {k: _tanpa_teks_resmi(v) for k, v in o.items() if k not in ("teks_asli", "teks")}
    if isinstance(o, list):
        return [_tanpa_teks_resmi(v) for v in o]
    return o


def test_setiap_rute_info_bencana_berisi_atribusi(c):
    engine.proses_kejadian(uji.kejadian("VAR", "1", uji.TEKS_3KM, 0))
    h = engine.proses_kejadian(uji.kejadian("VAR", "2", uji.TEKS_7KM, 10))
    token = c.post("/api/paket/kirim", json={"paket_ids": [h.paket[0].id]}).json()["data"][0]["tautan"][3:]
    nilai = {"kode": "UJI", "zona_id": h.zona.id, "token": token, "lokasi_id": "uji-desa-a"}
    for pola in sorted(INFO_BENCANA):
        url = re.sub(r"\{(\w+)\}", lambda m: nilai[m.group(1)], pola)
        r = c.get(url)
        assert r.status_code == 200, f"{url}: {r.status_code} {r.text[:200]}"
        body = r.json()
        assert "atribusi" in body, f"{pola} tanpa objek atribusi"
        a = body["atribusi"]
        assert KUNCI_ATRIBUSI <= set(a), f"{pola}: atribusi kurang {KUNCI_ATRIBUSI - set(a)}"
        assert a["sumber"] == "MAGMA Indonesia, PVMBG"
        assert "bukan kanal peringatan resmi pvmbg" in a["disclaimer"].lower()
        teks = json.dumps(_tanpa_teks_resmi(body), ensure_ascii=False)
        assert not re.search(r"\baman\b", teks, re.IGNORECASE), f"{pola} memuat kata 'aman'"
        assert not re.search(r"\bKRB\b", teks), f"{pola} memuat 'KRB'"


# ---------- teks antarmuka ----------

_UI = ROOT / "web" / "dashboard" / "src"
_KATA_TERLARANG = re.compile(r"\baman\b|\bKRB\b", re.IGNORECASE)


def _berkas_ui() -> list[Path]:
    return [p for p in _UI.rglob("*") if p.suffix in (".ts", ".tsx") and "routeTree.gen" not in p.name]


@pytest.mark.skipif(not _UI.exists(), reason="folder dasbor tidak ada di checkout ini")
def test_ui_tanpa_kata_aman_dan_krb():
    temuan = []
    for p in _berkas_ui():
        for i, baris in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            if _KATA_TERLARANG.search(baris):
                temuan.append(f"{p.relative_to(ROOT)}:{i}: {baris.strip()[:100]}")
    assert not temuan, "Kata terlarang di UI:\n" + "\n".join(temuan)


@pytest.mark.skipif(not _UI.exists(), reason="folder dasbor tidak ada di checkout ini")
def test_ui_tidak_memanggil_magma_langsung():
    """Klien hanya boleh bicara dengan backend Jangkau (00_INFO §2 no. 1)."""
    temuan = [str(p.relative_to(ROOT)) for p in _berkas_ui()
              if re.search(r"vsi\.esdm\.go\.id|/api/v2/volcano|/api/login/stakeholder",
                           p.read_text(encoding="utf-8"))]
    assert not temuan, f"Panggilan langsung ke MAGMA di klien: {temuan}"


# ---------- header & rahasia ----------

def test_header_keamanan_api(c):
    r = c.get("/api/gunung")
    assert r.headers["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"
    assert r.headers["x-frame-options"] == "DENY"
    assert "geolocation=()" in r.headers["permissions-policy"]
    assert "strict-transport-security" not in r.headers          # bukan https
    r2 = c.get("/api/gunung", headers={"X-Forwarded-Proto": "https"})
    assert r2.headers["strict-transport-security"].startswith("max-age=")
    assert c.get("/api/operator/saya").headers["cache-control"] == "no-store"


def test_env_example_tanpa_rahasia():
    teks = (ROOT / ".env.example").read_text(encoding="utf-8")
    for kunci in ("MAGMA_APP_ID", "MAGMA_SECRET_KEY", "VAPID_PRIVATE_KEY", "NTFY_TOKEN", "OPERATOR_AKUN", "LLM_API_KEY"):
        m = re.search(rf"^{kunci}=(.*)$", teks, re.MULTILINE)
        assert m is not None, f"{kunci} tidak ada di .env.example"
        assert m.group(1).strip() == "", f"{kunci} di .env.example harus kosong"


def test_env_diabaikan_git():
    teks = (ROOT / ".gitignore").read_text(encoding="utf-8")
    assert re.search(r"^\.env$", teks, re.MULTILINE) and ".cache/" in teks
