"""Tulis backend/openapi.yaml dari aplikasi FastAPI. Tidak memanggil API MAGMA.

Jalankan dari folder backend: python -m scripts.export_openapi
"""
from __future__ import annotations

import sys
from pathlib import Path

import yaml  # PyYAML, ikut terpasang lewat uvicorn[standard]

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.main import app


def main() -> None:
    tujuan = BACKEND / "openapi.yaml"
    teks = yaml.safe_dump(app.openapi(), allow_unicode=True, sort_keys=False)
    tujuan.write_text(teks, encoding="utf-8")
    print(f"Ditulis: {tujuan} ({len(app.openapi()['paths'])} path)")


if __name__ == "__main__":
    main()
