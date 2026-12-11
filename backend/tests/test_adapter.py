"""Tes adaptor JSON MAGMA -> model. Tanpa jaringan: hanya fixtures/ dan contoh Postman."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

from app import config
from app.gateway import adapter
from app.gateway.sumber import SumberReplay, daftar_skenario

FIX = config.ROOT / "fixtures"
POSTMAN = config.ROOT / "docs" / "api-magma" / "collection.json"
WITA = timezone(timedelta(hours=8))


@pytest.fixture(autouse=True)
def tanpa_jaringan(monkeypatch):
    import httpx

    def tolak(*a, **k):
        raise AssertionError("Tes tidak boleh memanggil jaringan")
    monkeypatch.setattr(httpx.Client, "send", tolak)


def _baca(rel: str):
    p = FIX / rel
    if not p.exists():
        pytest.skip(f"fixture {rel} belum ada")
    return json.loads(p.read_text(encoding="utf-8"))


def test_daftar_item_bentuk():
    assert adapter.daftar_item(None) == []
    assert adapter.daftar_item([{"a": 1}, "x"]) == [{"a": 1}]
    assert adapter.daftar_item({"data": [{"a": 1}]}) == [{"a": 1}]
    assert adapter.daftar_item({"success": True, "data": {"a": 1}}) == [{"a": 1}]
    assert adapter.daftar_item({"error": "x"}) == []


def test_gunung_gabung_status_date():
    g = adapter.gunung_dari_api(_baca("volcano_list.json"), _baca("status_date.json"))
    assert len(g) > 60
    per = {x.kode: x for x in g}
    lwk = per["LWK"]
    assert lwk.nama == "Lewotobi Laki-laki"
    assert lwk.lat == pytest.approx(-8.5389) and lwk.lon == pytest.approx(122.7682)
    assert lwk.level in (1, 2, 3, 4)
    assert lwk.status_teks and lwk.status_teks.startswith("Level")
    assert lwk.level_berlaku
    # level dari status-date harus konsisten dengan teks status
    romawi = {1: "Level I ", 2: "Level II ", 3: "Level III ", 4: "Level IV "}
    for x in g:
        if x.status_teks:
            assert x.status_teks.startswith(romawi[x.level])


def test_var_ke_kejadian():
    data = _baca("lewotobi_nov2024/var.json")
    item = next(i for i in data["data"] if i["laporan_terakhir"]["noticenumber"] == "202411111200")
    k = adapter.var_ke_kejadian(item)
    assert k.id == "VAR:LWK:202411111200"
    assert k.jenis == "VAR" and k.nomor == "202411111200"
    assert k.teks_rekomendasi == item["laporan_terakhir"]["rekomendasi"]  # verbatim
    assert k.url_resmi == item["share"]["url"]
    assert k.mentah_json == item
    # periode 12:00-18:00 WITA -> terbit 18:00 WITA
    assert k.waktu_terbit == datetime(2024, 11, 11, 18, 0, tzinfo=WITA)
    assert k.waktu_terbit.tzinfo is not None
    assert k.level_teks == "Level IV (Awas)"


def test_var_laporan_harian_2400():
    data = _baca("lewotobi_nov2024/var.json")
    item = next(i for i in data["data"] if i["laporan_terakhir"]["noticenumber"].endswith("2400"))
    k = adapter.var_ke_kejadian(item)
    tgl = datetime.fromisoformat(item["laporan_terakhir"]["tanggal"]).replace(tzinfo=WITA)
    assert k.waktu_terbit == tgl + timedelta(days=1)


def test_var_cadangan_noticenumber():
    item = {"gunung_api": {"code": "KRA", "status": 3},
            "laporan_terakhir": {"noticenumber": "202609071200", "tanggal": "2026-09-07", "rekomendasi": "x"},
            "share": {"url": "u", "description": "tanpa periode WIB"}}
    k = adapter.var_ke_kejadian(item)
    assert k.waktu_terbit == datetime(2026, 9, 7, 12, 0, tzinfo=timezone(timedelta(hours=7)))


def test_ven_ke_kejadian():
    data = _baca("lewotobi_nov2024/ven.json")
    item = data["data"][0]
    k = adapter.ven_ke_kejadian(item)
    assert k.id == f"VEN:LWK:{item['id']}"
    assert k.teks_rekomendasi == item["rekomendasi"]
    assert k.level_teks == item["tingkat_aktivitas"]
    assert k.url_resmi == item["share"]["url"]
    utc = datetime.fromisoformat(item["iso_datetime"])
    assert k.waktu_terbit == utc
    # local_datetime + time_zone harus menunjuk instan yang sama
    lokal = adapter._lokal(item["local_datetime"], adapter.ZONA_WAKTU[item["time_zone"]])
    assert lokal == utc


def test_vona_ke_kejadian():
    data = _baca("lewotobi_nov2024/vona.json")
    item = data["data"][0]
    k = adapter.vona_ke_kejadian(item)
    assert k.id == f"VONA:LWK:{item['noticenumber']}"
    assert k.teks_ringkas == item["description"]
    assert k.teks_rekomendasi is None
    assert k.waktu_terbit == datetime.fromisoformat(item["issued_utc"])


def test_item_rusak_dilewati():
    hasil = adapter.kejadian_dari_api("VEN", {"data": [{"id": "x"}, {"foo": 1}, None]})
    assert hasil == []


@pytest.mark.parametrize("skenario", daftar_skenario(FIX))
def test_semua_fixture_teradaptasi(skenario):
    r = SumberReplay(skenario, folder=FIX)
    tl = r.semua()
    for jenis in ("var", "ven", "vona"):
        p = FIX / skenario / f"{jenis}.json"
        if p.exists():
            n = len(adapter.daftar_item(json.loads(p.read_text(encoding="utf-8"))))
            dapat = sum(1 for k in tl if k.jenis == jenis.upper())
            assert dapat <= n
            assert n == 0 or dapat > 0
    assert tl == adapter.urut_waktu(tl)
    assert len({k.id for k in tl}) == len(tl)
    assert all(k.waktu_terbit.tzinfo is not None for k in tl)


def test_contoh_postman():
    if not POSTMAN.exists():
        pytest.skip("koleksi Postman tidak ada (tidak di-commit)")
    c = json.loads(POSTMAN.read_text(encoding="utf-8"))
    contoh = {}

    def jalan(items):
        for it in items:
            if "item" in it:
                jalan(it["item"])
            elif it.get("response"):
                try:
                    contoh[it["name"]] = json.loads(it["response"][0].get("body") or "")
                except json.JSONDecodeError:  # contoh CAP berupa XML
                    continue
    jalan(c["item"])
    assert adapter.kejadian_dari_api("VEN", contoh["Kejadian Letusan Terkini"])
    assert adapter.kejadian_dari_api("VONA", contoh["VONA Terkini"])
    assert adapter.kejadian_dari_api("VAR", contoh["Laporan Aktivitas per Gunung Api"])
    assert adapter.kejadian_dari_api("VEN", contoh["Daftar Kejadian Letusan"])
    g = adapter.gunung_dari_api(contoh["Daftar Gunung Api Aktif"],
                                contoh["Tingkat Aktivitas Gunung Api dan Tanggal Berlaku"])
    assert len(g) > 60
