"""Tes scripts/cek_akurasi.py dengan klien MAGMA palsu yang membaca fixtures/. Tanpa jaringan."""
from __future__ import annotations

import json

import pytest

from app import config, store
from app.gateway import adapter
from scripts import cek_akurasi

FIX = config.ROOT / "fixtures"


def _baca(nama: str):
    return json.loads((FIX / nama).read_text(encoding="utf-8"))


class KlienPalsu:
    """Pengganti app.gateway.client.MagmaClient: antarmuka get() yang sama, isi dari fixture."""

    def __init__(self) -> None:
        self.panggilan: list[str] = []

    def get(self, path: str, params: dict | None = None, ttl: float = 60.0):
        self.panggilan.append(path)
        assert path == cek_akurasi.EP_STATUS
        return _baca("status_date.json")


@pytest.fixture(autouse=True)
def db(tmp_path):
    store.init_db(str(tmp_path / "tes.db"))
    # isi store dengan cara yang sama seperti poller (volcano/list + status-date)
    store.simpan_gunung(adapter.gunung_dari_api(_baca("volcano_list.json"), _baca("status_date.json")))
    yield
    store.init_db(str(tmp_path / "lain.db"))


def _ubah(kode: str, **perubahan) -> None:
    g = store.gunung(kode)
    assert g is not None
    store.simpan_gunung([g.model_copy(update=perubahan)])


def test_fixture_cocok_semua(capsys):
    klien = KlienPalsu()
    assert cek_akurasi.main([], klien=klien) == 0
    assert klien.panggilan == [cek_akurasi.EP_STATUS]  # tepat satu panggilan
    keluar = capsys.readouterr().out
    assert "Tidak ada selisih" in keluar
    assert "69 gunung dibandingkan, 0 selisih" in keluar


def test_data_jangkau_sama_dengan_api_gunung():
    from fastapi.testclient import TestClient

    from app.main import app
    data_api = TestClient(app).get("/api/gunung").json()["data"]
    data_skrip, _ = cek_akurasi.gunung_dari_store()
    assert data_skrip == data_api


def test_selisih_level_dan_teks(capsys):
    _ubah("AWU", level=2, status_teks="Level II (Waspada)")
    _ubah("AGU", status_teks="Level I Normal")
    assert cek_akurasi.main([], klien=KlienPalsu()) == 1
    keluar = capsys.readouterr().out
    assert "AWU" in keluar and "level beda, teks status beda" in keluar
    assert "AGU" in keluar and "teks status beda" in keluar
    assert "2 selisih" in keluar


def test_gunung_hilang_dari_jangkau(capsys):
    semua = [g for g in store.daftar_gunung() if g.kode != "AGU"]
    store.init_db(":memory:")
    store.simpan_gunung(semua)
    assert cek_akurasi.main([], klien=KlienPalsu()) == 1
    assert "tidak ada di Jangkau" in capsys.readouterr().out


def test_tulis_markdown(tmp_path, capsys):
    _ubah("AWU", level=4, status_teks="Level IV (Awas)")
    assert cek_akurasi.main(["--tulis", "--folder", str(tmp_path)], klien=KlienPalsu()) == 1
    berkas = list(tmp_path.glob("AKURASI_*.md"))
    assert len(berkas) == 1
    teks = berkas[0].read_text(encoding="utf-8")
    assert "- Selisih: 1" in teks
    assert "| AWU | Awu | Level IV (Awas) | Level III (Siaga) |" in teks
    assert "## Semua gunung" in teks


def test_dari_berkas_tanpa_klien(capsys):
    assert cek_akurasi.main(["--dari-berkas", str(FIX / "status_date.json")]) == 0


def test_mode_replay_menolak_panggilan_live(monkeypatch, capsys):
    monkeypatch.setattr(config, "JANGKAU_MODE", "replay")

    def jangan(*_a, **_k):
        raise AssertionError("client() tidak boleh dipanggil di mode replay")
    monkeypatch.setattr("app.gateway.client.client", jangan)
    assert cek_akurasi.main([]) == 2
    assert "bukan live" in capsys.readouterr().err


def test_store_kosong(capsys):
    store.init_db(":memory:")
    assert cek_akurasi.main([], klien=KlienPalsu()) == 2


def test_magma_gagal(capsys):
    class Gagal:
        def get(self, *_a, **_k):
            raise RuntimeError("HTTP 503")
    assert cek_akurasi.main([], klien=Gagal()) == 2
    assert "HTTP 503" in capsys.readouterr().err
