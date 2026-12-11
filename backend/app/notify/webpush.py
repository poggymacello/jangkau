"""Web Push VAPID. Kunci dibuat dengan `python -m scripts.buat_vapid`, disimpan di env."""
from __future__ import annotations

import json
import logging
import os
from typing import Literal
from urllib.parse import urlsplit

from app.models import Langganan

log = logging.getLogger(__name__)

# Hanya layanan push peramban yang dikenal. Mencegah server dipakai menembak URL sembarang (SSRF).
HOST_PUSH = (
    "fcm.googleapis.com",                    # Chrome, Edge (Android)
    "updates.push.services.mozilla.com",     # Firefox
    "web.push.apple.com",                    # Safari / iOS 16.4+
    ".notify.windows.com",                   # Edge (Windows)
)


def kunci_publik() -> str | None:
    return os.getenv("VAPID_PUBLIC_KEY", "").strip() or None


def _kunci_privat() -> str | None:
    return os.getenv("VAPID_PRIVATE_KEY", "").strip() or None


def _subjek() -> str:
    return os.getenv("VAPID_SUBJECT", "").strip() or "mailto:tim-jangkau@example.com"


def aktif() -> bool:
    return bool(kunci_publik() and _kunci_privat())


def endpoint_diizinkan(url: str) -> bool:
    try:
        u = urlsplit(url)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    if u.scheme != "https" or not host or u.username or u.password or u.port not in (None, 443):
        return False
    return any(host == h or (h.startswith(".") and host.endswith(h)) for h in HOST_PUSH)


def kirim(lg: Langganan, isi: dict) -> Literal["ok", "kedaluwarsa", "gagal"]:
    """Kirim satu pesan. 404/410 dari layanan push = langganan sudah mati, boleh dihapus."""
    if not endpoint_diizinkan(lg.endpoint):  # pertahanan berlapis, sudah dicek saat simpan
        return "gagal"
    from pywebpush import WebPushException, webpush

    try:
        webpush(
            subscription_info={"endpoint": lg.endpoint, "keys": {"p256dh": lg.p256dh, "auth": lg.auth}},
            data=json.dumps(isi, ensure_ascii=False),
            vapid_private_key=_kunci_privat(),
            vapid_claims={"sub": _subjek()},
            ttl=72 * 3600,
            timeout=10,
        )
        return "ok"
    except WebPushException as e:
        kode = getattr(e.response, "status_code", None)
        if kode in (404, 410):
            return "kedaluwarsa"
        log.warning("Web Push gagal (%s) ke %s", kode, urlsplit(lg.endpoint).hostname)
        return "gagal"
    except Exception as e:  # noqa: BLE001 - jaringan/kunci rusak tidak boleh menghentikan pengiriman lain
        log.warning("Web Push galat: %s", type(e).__name__)
        return "gagal"
