"""Poller: tiap config.POLL_INTERVAL_SECONDS (>=60 dtk) ambil data lewat sumber, simpan, dan
teruskan setiap kejadian BARU ke app.engine.proses_kejadian.

Mode replay: satu run_once = satu langkah replay. Interval otomatis di replay hanya jalan bila
JANGKAU_REPLAY_OTOMATIS=1; selain itu presenter memajukan replay lewat run_once() (mis. dari endpoint demo).
"""
from __future__ import annotations

import logging
import os
import threading
from collections.abc import Callable
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler

from app import config, store
from app.gateway import sumber as sumber_mod
from app.models import Kejadian

log = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None
_run_lock = threading.Lock()
_terakhir: dict[str, Any] = {}


def _engine() -> Callable[[Kejadian], Any] | None:
    try:
        from app.engine import proses_kejadian  # disediakan agen mesin
    except ImportError as e:
        log.warning("Engine belum tersedia: %s", e)
        return None
    return proses_kejadian


def run_once(refresh_gunung: bool = True, maju: bool = True) -> dict[str, Any]:
    """Satu siklus polling. maju=False: hanya perbarui gunung (replay tidak bergeser)."""
    with _run_lock:
        src = sumber_mod.get_sumber()
        hasil: dict[str, Any] = {"mode": src.mode, "gunung": None, "kandidat": 0, "baru": [], "galat": []}

        if refresh_gunung:
            try:
                daftar = src.daftar_gunung()
                if daftar:
                    store.simpan_gunung(daftar)
                hasil["gunung"] = len(daftar)
            except Exception as e:
                log.exception("Gagal memperbarui daftar gunung")
                hasil["galat"].append(f"gunung: {e}")

        try:
            kandidat = src.kejadian_baru() if maju else []
        except Exception as e:
            log.exception("Gagal mengambil kejadian")
            hasil["galat"].append(f"kejadian: {e}")
            kandidat = []
        hasil["kandidat"] = len(kandidat)

        baru = [k for k in kandidat if store.simpan_kejadian(k)]
        hasil["baru"] = [k.id for k in baru]

        if baru:
            proses = _engine()
            if proses is not None:
                for k in baru:  # urut kronologis dari sumber
                    try:
                        proses(k)
                    except Exception as e:
                        log.exception("Engine gagal memproses %s", k.id)
                        hasil["galat"].append(f"engine {k.id}: {e}")

        if hasattr(src, "status"):
            hasil["replay"] = src.status()
        _terakhir.clear()
        _terakhir.update(hasil)
        return hasil


def ringkasan_terakhir() -> dict[str, Any]:
    return dict(_terakhir)


def _tugas() -> None:
    try:
        run_once()
    except Exception:
        log.exception("Siklus polling gagal")


def _tugas_awal() -> None:
    try:
        run_once(maju=sumber_mod.get_sumber().mode != "replay")
    except Exception:
        log.exception("Siklus awal gagal")


def start() -> BackgroundScheduler:
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        return _scheduler
    interval = max(60, int(config.POLL_INTERVAL_SECONDS))
    replay = sumber_mod.get_sumber().mode == "replay"
    otomatis = not replay or os.getenv("JANGKAU_REPLAY_OTOMATIS") == "1"
    _scheduler = BackgroundScheduler(timezone="UTC")
    if otomatis:
        _scheduler.add_job(_tugas, "interval", seconds=interval, id="poll_magma",
                           max_instances=1, coalesce=True)
    _scheduler.start()
    # siklus pertama langsung (di replay: hanya daftar gunung, belum maju)
    _scheduler.add_job(_tugas_awal, id="poll_awal", max_instances=1)
    log.info("Scheduler jalan, interval %s dtk, otomatis=%s, mode %s", interval, otomatis, config.JANGKAU_MODE)
    return _scheduler


def stop() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
