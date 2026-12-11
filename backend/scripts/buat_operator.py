"""Buat baris akun operator untuk .env (sandi tidak ditampilkan dan tidak disimpan).

    cd backend && python -m scripts.buat_operator bpbd.sangihe
Tempel hasilnya ke OPERATOR_AKUN di .env; beberapa akun dipisah ";".
"""
import getpass
import sys

from app.auth import POLA_NAMA, hash_sandi


def main() -> None:
    nama = sys.argv[1] if len(sys.argv) > 1 else input("Nama operator (a-z0-9_.-): ").strip()
    if not POLA_NAMA.match(nama):
        sys.exit("Nama hanya boleh huruf kecil, angka, _ . - (2-40 karakter)")
    sandi = getpass.getpass("Sandi (min 12 karakter): ")
    if len(sandi) < 12:
        sys.exit("Sandi terlalu pendek")
    if getpass.getpass("Ulangi sandi: ") != sandi:
        sys.exit("Sandi tidak sama")
    print(f"{nama}:{hash_sandi(sandi)}")


if __name__ == "__main__":
    main()
