"""Login operator BPBD untuk aksi yang berdampak: setujui zona dan kirim paket.

- Akun dari env OPERATOR_AKUN="nama:hash;nama2:hash" (hash dibuat dengan
  `python -m scripts.buat_operator`). Sandi mentah tidak pernah disimpan.
- Hash: PBKDF2-HMAC-SHA256 (stdlib), format "pbkdf2_sha256$iterasi$salt_hex$hash_hex".
- Sesi: token Bearer acak 256-bit, hanya hash-nya yang disimpan (di memori),
  berlaku 12 jam. Bearer (bukan cookie) -> tidak perlu proteksi CSRF.
- Gagal login dibatasi per IP. Tanpa akun terkonfigurasi -> aksi operator ditolak (503).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

ITERASI = 600_000
DURASI_SESI = 12 * 3600
MAKS_GAGAL = 5
JENDELA_GAGAL = 15 * 60
POLA_NAMA = re.compile(r"^[a-z0-9_.-]{2,40}$")

_lock = threading.Lock()
_sesi: dict[str, tuple[str, float]] = {}       # hash token -> (nama, kedaluwarsa)
_gagal: dict[str, list[float]] = {}             # ip -> waktu gagal
_DUMMY = None


def hash_sandi(sandi: str, iterasi: int = ITERASI) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.pbkdf2_hmac("sha256", sandi.encode(), salt, iterasi)
    return f"pbkdf2_sha256${iterasi}${salt.hex()}${h.hex()}"


def cek_sandi(sandi: str, tersimpan: str) -> bool:
    try:
        algo, it, salt_hex, h_hex = tersimpan.split("$")
        if algo != "pbkdf2_sha256":
            return False
        h = hashlib.pbkdf2_hmac("sha256", sandi.encode(), bytes.fromhex(salt_hex), int(it))
        return hmac.compare_digest(h.hex(), h_hex)
    except (ValueError, TypeError):
        return False


def akun() -> dict[str, str]:
    """Dibaca dari env setiap kali, agar akun bisa diganti tanpa ubah kode."""
    hasil = {}
    for bagian in os.getenv("OPERATOR_AKUN", "").split(";"):
        nama, _, h = bagian.strip().partition(":")
        if POLA_NAMA.match(nama) and h.startswith("pbkdf2_sha256$"):
            hasil[nama] = h
    return hasil


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _ip(request: Request) -> str:
    return request.client.host if request.client else "?"


def _cek_batas_gagal(ip: str) -> None:
    now = time.time()
    with _lock:
        daftar = [t for t in _gagal.get(ip, []) if now - t < JENDELA_GAGAL]
        _gagal[ip] = daftar
        if len(daftar) >= MAKS_GAGAL:
            raise HTTPException(429, "Terlalu banyak percobaan masuk. Coba lagi nanti.")


def _catat_gagal(ip: str) -> None:
    with _lock:
        _gagal.setdefault(ip, []).append(time.time())


@dataclass
class Sesi:
    token: str
    nama: str
    kedaluwarsa: float


def masuk(nama: str, sandi: str, request: Request) -> Sesi:
    global _DUMMY
    ip = _ip(request)
    _cek_batas_gagal(ip)
    daftar = akun()
    if not daftar:
        raise HTTPException(503, "Akun operator belum dikonfigurasi di server")
    tersimpan = daftar.get(nama)
    if tersimpan is None:
        # samakan waktu proses agar nama yang tidak ada tidak bisa ditebak dari durasi
        if _DUMMY is None:
            _DUMMY = hash_sandi("x")
        cek_sandi(sandi, _DUMMY)
        ok = False
    else:
        ok = cek_sandi(sandi, tersimpan)
    if not ok:
        _catat_gagal(ip)
        raise HTTPException(401, "Nama atau sandi salah")
    token = secrets.token_urlsafe(32)
    exp = time.time() + DURASI_SESI
    with _lock:
        _sesi[_hash_token(token)] = (nama, exp)
        _gagal.pop(ip, None)
    return Sesi(token, nama, exp)


def keluar(token: str) -> None:
    with _lock:
        _sesi.pop(_hash_token(token), None)


def reset() -> None:
    """Untuk tes."""
    with _lock:
        _sesi.clear()
        _gagal.clear()


_bearer = HTTPBearer(auto_error=False)
Kredensial = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


def operator_wajib(cred: Kredensial) -> str:
    """Dependency FastAPI: kembalikan nama operator atau tolak 401."""
    if not akun():
        raise HTTPException(503, "Akun operator belum dikonfigurasi di server")
    if cred is None or cred.scheme.lower() != "bearer":
        raise HTTPException(401, "Perlu masuk sebagai operator", headers={"WWW-Authenticate": "Bearer"})
    h = _hash_token(cred.credentials)
    with _lock:
        data = _sesi.get(h)
        if data and data[1] < time.time():
            _sesi.pop(h, None)
            data = None
    if data is None or data[0] not in akun():
        raise HTTPException(401, "Sesi tidak valid atau kedaluwarsa", headers={"WWW-Authenticate": "Bearer"})
    return data[0]


Operator = Annotated[str, Depends(operator_wajib)]
