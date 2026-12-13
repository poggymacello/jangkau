"""Sumber data dengan antarmuka sama untuk dua mode (config.JANGKAU_MODE):

- live   : API MAGMA lewat client().get(...) (token, cache, jeda 3 dtk ada di client).
- replay : membaca fixtures/ dan memutar kejadian satu skenario secara kronologis.

Antarmuka bersama:
    daftar_gunung() -> list[Gunung]
    kejadian_baru() -> list[Kejadian]   # kandidat; store yang menyaring yang benar-benar baru
    riwayat(kode)   -> list[Kejadian]   # semua kejadian yang diketahui untuk satu gunung
Khusus replay: langkah(n), maju_sampai(waktu), reset(), status(), pilih_skenario(nama).
"""
from __future__ import annotations

import json
import logging
import os
import threading
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app import config
from app.gateway import adapter
from app.models import Gunung, Kejadian

log = logging.getLogger(__name__)

FIXTURES = config.ROOT / "fixtures"
SKENARIO_BAWAAN = os.getenv("JANGKAU_SKENARIO", "lewotobi_nov2024")
# Gunung yang VAR-nya dipantau di mode live (tiap panggilan butuh jeda >=3 dtk).
PANTAU_BAWAAN = [k.strip() for k in os.getenv("JANGKAU_PANTAU", "LWK,KRA,DUK,SMR,AWU").split(",") if k.strip()]

EP_LIST = "/api/v2/volcano/list"
EP_STATUS = "/api/v2/volcano/list/status-date"
EP_VAR = "/api/v2/volcano/var/{kode}"
EP_VEN = "/api/v2/volcano/ven"
EP_VONA = "/api/v2/volcano/vona"
EP_FILTER = {"VAR": "/api/v2/volcano/var/filter", "VEN": "/api/v2/volcano/ven/filter",
             "VONA": "/api/v2/volcano/vona/filter"}

# TTL cache per endpoint (detik). Anggaran sehari dengan poller 180 dtk dan 10 gunung VAR:
# VEN + VONA 2 x 480, VAR 10 x ~45, status-date ~120, list ~24 -> sekitar 1.550 panggilan,
# jauh di bawah batas keras client (config.MAGMA_BATAS_KERAS). TTL juga membatasi laju bila
# POLL_INTERVAL_SECONDS diperkecil: VEN/VONA tetap paling sering sekali per 170 dtk.
TTL_DAFTAR = 3600       # koordinat dan nama gunung jarang berubah
TTL_STATUS = 600        # level semua gunung
TTL_VEN_VONA = 170      # pemicu letusan: sekali per putaran poller 180 dtk
TTL_VAR = 1800          # VAR terbit per 6 jam (00, 06, 12, 18); 30 menit cukup
TTL_FILTER = 600


def _utcnow() -> datetime:
    return datetime.now(UTC)


# ====================== LIVE ======================

class SumberLive:
    mode = "live"

    def __init__(self, kode_pantau: list[str] | None = None) -> None:
        self.kode_pantau = list(kode_pantau or PANTAU_BAWAAN)
        self._gunung: list[Gunung] = []

    def _get(self, path: str, params: dict | None = None, ttl: float = 60.0) -> Any:
        from app.gateway.client import (
            client,  # impor malas: tes replay tidak menyentuh httpx
        )
        return client().get(path, params=params, ttl=ttl)

    def daftar_gunung(self) -> list[Gunung]:
        daftar = self._get(EP_LIST, ttl=TTL_DAFTAR)
        try:
            status = self._get(EP_STATUS, ttl=TTL_STATUS)
        except Exception as e:  # noqa: BLE001
            if self._gunung:
                # Jangan timpa level dan teks status yang sudah ada dengan data tanpa status-date:
                # store mempertahankan daftar lama beserta jam ambilnya sendiri.
                raise RuntimeError(f"status-date gagal, daftar gunung lama dipertahankan: {e}") from e
            log.warning("status-date gagal, level dari volcano/list saja: %s", e)
            status = None
        self._gunung = adapter.gunung_dari_api(daftar, status)
        return self._gunung

    def _hemat(self) -> bool:
        from app.gateway.client import client
        try:
            return client().hemat()
        except Exception as e:  # noqa: BLE001 - penghitung rusak tidak boleh menghentikan poller
            log.warning("Status kuota tidak terbaca: %s", e)
            return False

    def _pantau(self) -> list[str]:
        # gunung demo + semua gunung Level III/IV yang diketahui.
        # Di atas batas lunak kuota harian: hanya gunung demo.
        kode = list(self.kode_pantau)
        if self._hemat():
            return kode
        for g in self._gunung:
            if (g.level or 0) >= 3 and g.kode not in kode:
                kode.append(g.kode)
        return kode

    def kejadian_baru(self) -> list[Kejadian]:
        hasil: list[Kejadian] = []
        sekarang = _utcnow()
        panggilan: list[tuple[str, str, dict | None, float]] = [
            ("VEN", EP_VEN, {"page": 1}, TTL_VEN_VONA),
            ("VONA", EP_VONA, {"page": 1}, TTL_VEN_VONA),
        ] + [("VAR", EP_VAR.format(kode=k), None, TTL_VAR) for k in self._pantau()]
        for jenis, path, params, ttl in panggilan:
            try:
                data = self._get(path, params=params, ttl=ttl)
            except Exception as e:  # noqa: BLE001 - satu endpoint gagal tidak menghentikan yang lain
                log.warning("Ambil %s %s gagal: %s", jenis, path, e)
                continue
            hasil.extend(adapter.kejadian_dari_api(jenis, data, sekarang))
        return adapter.urut_waktu(hasil)

    def _semua_halaman(self, path: str, params: dict, ttl: float, maks: int = 10) -> dict:
        """Gabung semua halaman. Paginasi VEN/VONA ada di objek "meta" bersarang,
        VAR/filter memakai kunci Laravel di tingkat atas (last_page)."""
        data: list = []
        halaman, terakhir = 1, 1
        while halaman <= min(terakhir, maks):
            r = self._get(path, params={**params, "page": halaman}, ttl=ttl)
            data.extend(adapter.daftar_item(r))
            if isinstance(r, dict):
                meta = r.get("meta") if isinstance(r.get("meta"), dict) else r
                try:
                    terakhir = int(meta.get("last_page") or 1)
                except (TypeError, ValueError):
                    terakhir = 1
            halaman += 1
        if terakhir > maks:
            log.warning("%s: %s halaman, hanya %s yang diambil", path, terakhir, maks)
        return {"data": data}

    def riwayat_filter(self, jenis: str, kode: str, mulai: date, akhir: date) -> list[Kejadian]:
        """Endpoint */filter, semua halaman. API membalas 422 bila end_date >= hari ini
        -> dipotong ke kemarin (WIB)."""
        kemarin = (datetime.now(timezone(timedelta(hours=7))) - timedelta(days=1)).date()
        akhir = min(akhir, kemarin)
        if mulai > akhir:
            return []
        params = {"code": kode, "start_date": mulai.isoformat(), "end_date": akhir.isoformat()}
        data = self._semua_halaman(EP_FILTER[jenis.upper()], params, ttl=TTL_FILTER)
        return adapter.urut_waktu(adapter.kejadian_dari_api(jenis, data, _utcnow()))

    def riwayat(self, kode: str) -> list[Kejadian]:
        try:
            data = self._get(EP_VAR.format(kode=kode), ttl=TTL_VAR)
        except Exception as e:  # noqa: BLE001
            log.warning("Riwayat VAR %s gagal: %s", kode, e)
            return []
        return adapter.urut_waktu(adapter.kejadian_dari_api("VAR", data, _utcnow()))


# ====================== REPLAY ======================

def _baca_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, json.JSONDecodeError) as e:
        log.warning("Fixture %s tidak terbaca: %s", path.name, e)
        return None


def daftar_skenario(folder: Path = FIXTURES) -> list[str]:
    return sorted(p.parent.name for p in folder.glob("*/meta.json"))


class SumberReplay:
    """Memutar kejadian fixture secara kronologis. Satu langkah = satu kejadian (default)."""
    mode = "replay"

    def __init__(self, skenario: str | None = None, folder: Path | str = FIXTURES, per_langkah: int = 1) -> None:
        self.folder = Path(folder)
        self.per_langkah = max(1, per_langkah)
        self._lock = threading.Lock()
        self._linimasa: list[Kejadian] = []
        self._posisi = 0
        self.skenario = ""
        self.hilang: list[str] = []   # file fixture yang tidak ada / rusak
        self.pilih_skenario(skenario or SKENARIO_BAWAAN)

    # ---- memuat ----
    def pilih_skenario(self, nama: str) -> None:
        """Muat skenario ('semua' = gabung semua skenario) dan kembali ke awal."""
        nama_list = daftar_skenario(self.folder) if nama == "semua" else [nama]
        kejadian: dict[str, Kejadian] = {}
        hilang: list[str] = []
        self._muat_gunung_tz()
        for s in nama_list:
            d = self.folder / s
            meta = _baca_json(d / "meta.json") or {}
            diambil = adapter._iso(meta.get("diambil_pada")) or _utcnow()
            for jenis in ("var", "ven", "vona"):
                data = _baca_json(d / f"{jenis}.json")
                if data is None:
                    hilang.append(f"{s}/{jenis}.json")
                    continue
                for k in adapter.kejadian_dari_api(jenis.upper(), data, diambil):
                    kejadian.setdefault(k.id, k)
        if not kejadian:
            log.warning("Skenario %s kosong (file hilang: %s)", nama, hilang)
        with self._lock:
            self.skenario = nama
            self.hilang = hilang
            self._linimasa = adapter.urut_waktu(kejadian.values())
            self._posisi = 0

    def _muat_gunung_tz(self) -> None:
        # mengisi peta zona waktu adaptor sebagai cadangan VAR
        adapter.gunung_dari_api(_baca_json(self.folder / "volcano_list.json"))

    # ---- antarmuka bersama ----
    def daftar_gunung(self) -> list[Gunung]:
        return adapter.gunung_dari_api(_baca_json(self.folder / "volcano_list.json"),
                                       _baca_json(self.folder / "status_date.json"))

    def kejadian_baru(self) -> list[Kejadian]:
        return self.langkah(self.per_langkah)

    def riwayat(self, kode: str) -> list[Kejadian]:
        """Kejadian yang SUDAH diputar untuk gunung ini (tidak membocorkan yang akan datang)."""
        with self._lock:
            return [k for k in self._linimasa[: self._posisi] if k.kode_gunung == kode]

    # ---- kendali replay ----
    def langkah(self, n: int = 1) -> list[Kejadian]:
        with self._lock:
            awal = self._posisi
            self._posisi = min(len(self._linimasa), awal + max(0, n))
            return self._linimasa[awal: self._posisi]

    def langkah_jenis(self, jenis: str) -> list[Kejadian]:
        """Maju sampai kejadian berikut berjenis `jenis` (termasuk yang dilewati)."""
        with self._lock:
            awal = self._posisi
            i = awal
            while i < len(self._linimasa):
                i += 1
                if self._linimasa[i - 1].jenis == jenis.upper():
                    break
            self._posisi = i
            return self._linimasa[awal:i]

    def maju_sampai(self, waktu: datetime) -> list[Kejadian]:
        if waktu.tzinfo is None:
            waktu = waktu.replace(tzinfo=UTC)
        with self._lock:
            awal = i = self._posisi
            while i < len(self._linimasa) and self._linimasa[i].waktu_terbit <= waktu:
                i += 1
            self._posisi = i
            return self._linimasa[awal:i]

    def reset(self) -> None:
        with self._lock:
            self._posisi = 0

    def semua(self) -> list[Kejadian]:
        return list(self._linimasa)

    def selesai(self) -> bool:
        return self._posisi >= len(self._linimasa)

    def status(self) -> dict[str, Any]:
        with self._lock:
            berikut = self._linimasa[self._posisi] if self._posisi < len(self._linimasa) else None
            return {
                "skenario": self.skenario,
                "posisi": self._posisi,
                "total": len(self._linimasa),
                "berikut": None if berikut is None else {
                    "id": berikut.id, "jenis": berikut.jenis, "waktu_terbit": berikut.waktu_terbit.isoformat()},
                "file_hilang": list(self.hilang),
            }


# ====================== pemilih ======================

_sumber: SumberLive | SumberReplay | None = None
_sumber_lock = threading.Lock()


def get_sumber() -> SumberLive | SumberReplay:
    global _sumber
    with _sumber_lock:
        if _sumber is None:
            _sumber = SumberLive() if config.JANGKAU_MODE == "live" else SumberReplay()
        return _sumber


def set_sumber(s: SumberLive | SumberReplay | None) -> None:
    """Untuk tes / ganti skenario dari API demo."""
    global _sumber
    with _sumber_lock:
        _sumber = s


def daftar_gunung() -> list[Gunung]:
    return get_sumber().daftar_gunung()


def kejadian_baru() -> list[Kejadian]:
    return get_sumber().kejadian_baru()
