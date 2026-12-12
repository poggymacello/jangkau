"""Pembentukan Paket per lokasi + token konfirmasi lembar."""
from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from app.engine.diff import HasilDiff
from app.models import Kejadian, Konfirmasi, Paket, Zona

UMUR_TOKEN = timedelta(hours=72)


def buat_id(*bagian: str) -> str:
    return hashlib.sha1("|".join(bagian).encode()).hexdigest()[:16]


def buat_paket(zona: Zona, kejadian: Kejadian, diff: HasilDiff,
               sekarang: datetime | None = None) -> list[Paket]:
    """Satu paket per lokasi (baru/tetap/keluar). ID stabil per zona+lokasi: satu lembar per
    lokasi per zona. `kejadian` = pemicu yang pertama membuat lembar itu."""
    waktu = sekarang or datetime.now(UTC)
    hasil: list[Paket] = []
    for status, daftar in (("baru", diff.baru), ("tetap", diff.tetap), ("keluar", diff.keluar)):
        for lz in daftar:
            hasil.append(Paket(
                id=f"paket-{buat_id(zona.id, lz.lokasi.id)}",
                zona_id=zona.id,
                lokasi_id=lz.lokasi.id,
                kejadian_id=kejadian.id,
                status=status,
                jarak_km=lz.jarak_km,
                dibuat_pada=waktu,
            ))
    return hasil


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def buat_token(paket_id: str, sekarang: datetime | None = None) -> tuple[str, Konfirmasi]:
    """Token 128-bit acak. Yang disimpan hanya hash; token mentah hanya untuk tautan."""
    waktu = sekarang or datetime.now(UTC)
    token = secrets.token_urlsafe(16)
    k = Konfirmasi(
        id=f"konf-{secrets.token_hex(8)}",
        paket_id=paket_id,
        token_hash=hash_token(token),
        dikirim_pada=waktu,
        kedaluwarsa=waktu + UMUR_TOKEN,
    )
    return token, k


def kedaluwarsa(k: Konfirmasi, sekarang: datetime | None = None) -> bool:
    waktu = sekarang or datetime.now(UTC)
    batas = k.kedaluwarsa if k.kedaluwarsa.tzinfo else k.kedaluwarsa.replace(tzinfo=UTC)
    return waktu >= batas
