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
POLL_INTERVAL_SECONDS = max(60, int(os.getenv("POLL_INTERVAL_SECONDS", "60")))  # aturan: >=3 dtk; kita pakai >=60
CACHE_DIR = ROOT / ".cache"
