"""Konfigurasi dari environment. Rahasia hanya dibaca dari .env, tidak pernah di-hardcode."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

MAGMA_BASE_URL = os.getenv("MAGMA_BASE_URL", "https://vsi.esdm.go.id/data").rstrip("/")
MAGMA_APP_ID = os.getenv("MAGMA_APP_ID", "")
MAGMA_SECRET_KEY = os.getenv("MAGMA_SECRET_KEY", "")
JANGKAU_MODE = os.getenv("JANGKAU_MODE", "replay")  # live | replay
POLL_INTERVAL_SECONDS = max(60, int(os.getenv("POLL_INTERVAL_SECONDS", "180")))  # aturan: >=3 dtk; kita pakai >=60
# Kuota API MAGMA per app_id per hari (reset 00:00 UTC = 07:00 WIB). Angka resmi ada di dokumentasi API;
# yang dikutip peserta: 60/menit dan 5.000/hari. Jangkau berhemat di batas lunak dan berhenti di batas keras.
MAGMA_KUOTA_HARIAN = int(os.getenv("MAGMA_KUOTA_HARIAN", "5000"))
MAGMA_BATAS_LUNAK = int(os.getenv("MAGMA_BATAS_LUNAK", "3500"))
MAGMA_BATAS_KERAS = int(os.getenv("MAGMA_BATAS_KERAS", "4500"))
CACHE_DIR = ROOT / ".cache"
