"""Satu-satunya pintu ke API MAGMA.

Aturan lomba yang ditegakkan di sini:
- Login maks 1x/jam per app_id -> token disimpan di .cache/token.json dan dipakai ulang
  sampai kedaluwarsa; login hanya jika belum ada token atau API membalas 401.
- Wajib cache, tidak boleh polling < 3 detik -> cache TTL per path + jeda minimum antar-panggilan.
- Hanya endpoint terdokumentasi (lihat ALLOWED_PREFIXES).
- Secret tidak pernah dicetak ke log.
"""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime, timezone

import httpx

from app import config

ALLOWED_PREFIXES = (
    "/api/v2/volcano/", "/api/v2/press-release", "/api/v2/home/esdm",
    "/api/v2/ground-movement", "/api/v2/earthquake-tsunami",
    "/api/v2/geohazard-dashboard/", "/api/v2/area/",
    "/api/public/cap/", "/api/public/geohazard/",
)
MIN_GAP_SECONDS = 3.0
DEFAULT_TTL = 60.0
TOKEN_FILE = config.CACHE_DIR / "token.json"


class MagmaError(RuntimeError):
    pass


class MagmaClient:
    def __init__(self) -> None:
        self._http = httpx.Client(base_url=config.MAGMA_BASE_URL, timeout=20.0,
                                  headers={"User-Agent": "Jangkau/0.1 (MAGMA API HACK 2026)"})
        self._lock = threading.Lock()
        self._cache: dict[str, tuple[float, object]] = {}
        self._last_call = 0.0
        self._token: str | None = None
        self._token_exp: float = 0.0
        self._load_token()

    # ---------- token ----------
    def _load_token(self) -> None:
        if TOKEN_FILE.exists():
            data = json.loads(TOKEN_FILE.read_text(encoding="utf-8"))
            self._token, self._token_exp = data.get("token"), float(data.get("exp", 0))

    def _save_token(self) -> None:
        config.CACHE_DIR.mkdir(exist_ok=True)
        TOKEN_FILE.write_text(json.dumps({"token": self._token, "exp": self._token_exp}), encoding="utf-8")

    def _login(self) -> None:
        if not (config.MAGMA_APP_ID and config.MAGMA_SECRET_KEY):
            raise MagmaError("MAGMA_APP_ID / MAGMA_SECRET_KEY belum diisi di .env")
        r = self._http.post("/api/login/stakeholder",
                            params={"app_id": config.MAGMA_APP_ID, "secret_key": config.MAGMA_SECRET_KEY})
        if r.status_code == 429:
            raise MagmaError(f"Batas login tercapai, tunggu {r.headers.get('Retry-After')} detik")
        if r.status_code != 200:
            raise MagmaError(f"Login gagal: HTTP {r.status_code}")
        body = r.json()
        self._token = body["token"]
        # Token berlaku s.d. akhir hari expired_at (00:00 UTC hari berikutnya)
        exp = datetime.strptime(body["expired_at"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        self._token_exp = exp.timestamp() + 86400
        self._save_token()

    def _auth_header(self) -> dict[str, str]:
        if not self._token or time.time() > self._token_exp - 300:
            self._login()
        return {"Authorization": f"Bearer {self._token}"}

    # ---------- request ----------
    def get(self, path: str, params: dict | None = None, ttl: float = DEFAULT_TTL) -> object:
        if not path.startswith(ALLOWED_PREFIXES):
            raise MagmaError(f"Endpoint tidak ada di dokumentasi resmi: {path}")
        key = path + "?" + json.dumps(params or {}, sort_keys=True)
        with self._lock:
            hit = self._cache.get(key)
            if hit and time.time() - hit[0] < ttl:
                return hit[1]
            wait = MIN_GAP_SECONDS - (time.time() - self._last_call)
            if wait > 0:
                time.sleep(wait)
            headers = {} if path.startswith("/api/public/") else self._auth_header()
            r = self._http.get(path, params=params, headers=headers)
            if r.status_code == 401 and headers:
                self._token = None
                r = self._http.get(path, params=params, headers=self._auth_header())
            self._last_call = time.time()
            if r.status_code != 200:
                raise MagmaError(f"{path}: HTTP {r.status_code}")
            data = r.json()
            self._cache[key] = (time.time(), data)
            return data


_client: MagmaClient | None = None


def client() -> MagmaClient:
    global _client
    if _client is None:
        _client = MagmaClient()
    return _client
