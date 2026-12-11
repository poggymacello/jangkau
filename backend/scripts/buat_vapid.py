"""Buat pasangan kunci VAPID (P-256) untuk Web Push. Tidak memanggil jaringan.

Jalankan dari folder backend: python -m scripts.buat_vapid
Tempel hasilnya ke .env (JANGAN commit). Kunci publik juga dipakai peramban, jadi boleh dibagikan;
kunci privat hanya di server.
"""
from __future__ import annotations

import base64

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def main() -> None:
    kunci = ec.generate_private_key(ec.SECP256R1())
    privat = kunci.private_numbers().private_value.to_bytes(32, "big")
    publik = kunci.public_key().public_bytes(serialization.Encoding.X962,
                                             serialization.PublicFormat.UncompressedPoint)
    print(f"VAPID_PUBLIC_KEY={_b64(publik)}")
    print(f"VAPID_PRIVATE_KEY={_b64(privat)}")


if __name__ == "__main__":
    main()
