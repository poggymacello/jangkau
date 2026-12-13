"""Satu-satunya pintu ke API MAGMA.

Aturan lomba yang ditegakkan di sini:
- Login maks 1x/jam per app_id -> token disimpan di .cache/token.json dan dipakai ulang
  sampai kedaluwarsa; login hanya jika belum ada token atau API membalas 401. Jam login
  terakhir ikut disimpan (juga untuk login yang gagal), jadi kredensial yang ditolak atau
  sudah berakhir tidak memicu login berulang, juga setelah restart. 429 saat login menahan
  semua permintaan sampai Retry-After lewat.
- Wajib cache, tidak boleh polling < 3 detik -> cache TTL per path + jeda minimum antar-panggilan.
- Batas per hari per app_id -> setiap permintaan jaringan dihitung (.cache/kuota.json, reset 00:00 UTC).
  Di atas config.MAGMA_BATAS_LUNAK sumber berhemat (lihat hemat()); di config.MAGMA_BATAS_KERAS
  tidak ada permintaan baru sampai hari berganti.
- Jawaban 429 -> semua permintaan ditahan sampai Retry-After lewat (tersimpan, tahan restart).
  Selama ditahan, store tetap menyajikan data terakhir dengan jam ambilnya sendiri.
- Hanya endpoint terdokumentasi (lihat ALLOWED_PREFIXES).
- Secret tidak pernah dicetak ke log.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from datetime import UTC, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx

from app import config

log = logging.getLogger(__name__)

ALLOWED_PREFIXES = (
    "/api/v2/volcano/", "/api/v2/press-release", "/api/v2/home/esdm",
    "/api/v2/ground-movement", "/api/v2/earthquake-tsunami",
    "/api/v2/geohazard-dashboard/", "/api/v2/area/",
    "/api/public/cap/", "/api/public/geohazard/",
)
MIN_GAP_SECONDS = 3.0
DEFAULT_TTL = 60.0
TOKEN_FILE = config.CACHE_DIR / "token.json"
KUOTA_FILE = config.CACHE_DIR / "kuota.json"
RETRY_AFTER_BAWAAN = 60.0     # bila 429 datang tanpa Retry-After yang terbaca
RETRY_AFTER_MAKS = 86400.0
LOGIN_JEDA_DETIK = 3600.0     # aturan lomba: login maks 1x/jam per kredensial, termasuk yang gagal


class MagmaError(RuntimeError):
    pass


class MagmaDitahan(MagmaError):
    """Jangkau sendiri menahan permintaan (batas harian keras atau Retry-After). Tidak ada yang dikirim."""


def _hari_utc(t: float) -> str:
    return datetime.fromtimestamp(t, UTC).date().isoformat()


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, UTC).isoformat().replace("+00:00", "Z")


def baca_retry_after(nilai: str | None, sekarang: float) -> float:
    """Detik tunggu dari header Retry-After (angka detik atau tanggal HTTP)."""
    if nilai:
        nilai = nilai.strip()
        try:
            detik = float(nilai)
        except ValueError:
            try:
                detik = parsedate_to_datetime(nilai).timestamp() - sekarang
            except (TypeError, ValueError, IndexError):
                detik = RETRY_AFTER_BAWAAN
        return min(max(detik, 1.0), RETRY_AFTER_MAKS)
    return RETRY_AFTER_BAWAAN


class MagmaClient:
    def __init__(self) -> None:
        self._http = httpx.Client(base_url=config.MAGMA_BASE_URL, timeout=20.0,
                                  headers={"User-Agent": "Jangkau/0.1 (MAGMA API HACK 2026)"})
        self._lock = threading.Lock()
        self._cache: dict[str, tuple[float, object]] = {}
        self._last_call = 0.0
        self._token: str | None = None
        self._token_exp: float = 0.0
        self._login_terakhir: float = 0.0
        self._kuota: dict = {"hari": _hari_utc(time.time()), "total": 0, "per_endpoint": {}}
        self._tahan_sampai = 0.0
        self._load_token()
        self._load_kuota()

    # ---------- token ----------
    def _load_token(self) -> None:
        if TOKEN_FILE.exists():
            data = json.loads(TOKEN_FILE.read_text(encoding="utf-8"))
            self._token, self._token_exp = data.get("token"), float(data.get("exp", 0))
            self._login_terakhir = float(data.get("login_terakhir") or 0)

    def _save_token(self) -> None:
        config.CACHE_DIR.mkdir(exist_ok=True)
        TOKEN_FILE.write_text(json.dumps({"token": self._token, "exp": self._token_exp,
                                          "login_terakhir": self._login_terakhir}), encoding="utf-8")

    def _login(self) -> None:
        if not (config.MAGMA_APP_ID and config.MAGMA_SECRET_KEY):
            raise MagmaError("MAGMA_APP_ID / MAGMA_SECRET_KEY belum diisi di .env")
        berikutnya = self._login_terakhir + LOGIN_JEDA_DETIK
        if time.time() < berikutnya:
            raise MagmaDitahan(f"login MAGMA berikutnya paling cepat {_iso(berikutnya)} (maks 1x/jam)")
        # Dicatat sebelum dikirim: login yang gagal juga dihitung, dan tetap berlaku setelah restart.
        self._login_terakhir = time.time()
        self._save_token()
        self._catat("/api/login/stakeholder")
        r = self._http.post("/api/login/stakeholder",
                            params={"app_id": config.MAGMA_APP_ID, "secret_key": config.MAGMA_SECRET_KEY})
        if r.status_code == 429:
            detik = baca_retry_after(r.headers.get("Retry-After"), time.time())
            self._tahan_sampai = time.time() + detik
            self._save_kuota()
            log.warning("MAGMA 429 saat login: semua permintaan ditahan %.0f dtk", detik)
            raise MagmaDitahan(f"login: HTTP 429, ditahan {detik:.0f} dtk")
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

    # ---------- kuota harian + Retry-After ----------
    def _load_kuota(self) -> None:
        if not KUOTA_FILE.exists():
            return
        try:
            data = json.loads(KUOTA_FILE.read_text(encoding="utf-8"))
            self._tahan_sampai = float(data.get("tahan_sampai") or 0)
            if data.get("hari") == self._kuota["hari"]:
                self._kuota = {"hari": data["hari"], "total": int(data.get("total") or 0),
                               "per_endpoint": dict(data.get("per_endpoint") or {})}
        except (ValueError, TypeError, KeyError, OSError) as e:
            log.warning("kuota.json tidak terbaca, mulai dari nol: %s", e)

    def _save_kuota(self) -> None:
        try:
            config.CACHE_DIR.mkdir(exist_ok=True)
            sementara = KUOTA_FILE.with_suffix(".tmp")
            sementara.write_text(json.dumps({**self._kuota, "tahan_sampai": self._tahan_sampai}),
                                 encoding="utf-8")
            sementara.replace(KUOTA_FILE)
        except OSError as e:  # penghitung di memori tetap jalan
            log.warning("kuota.json gagal disimpan: %s", e)

    def _ganti_hari(self) -> None:
        hari = _hari_utc(time.time())
        if self._kuota["hari"] != hari:
            log.info("Kuota MAGMA %s: %s panggilan. Reset untuk %s.", self._kuota["hari"], self._kuota["total"], hari)
            self._kuota = {"hari": hari, "total": 0, "per_endpoint": {}}
            self._save_kuota()

    def _catat(self, path: str) -> None:
        self._ganti_hari()
        self._kuota["total"] += 1
        per = self._kuota["per_endpoint"]
        per[path] = per.get(path, 0) + 1
        self._save_kuota()

    def _cek_boleh(self, path: str) -> None:
        sekarang = time.time()
        if sekarang < self._tahan_sampai:
            raise MagmaDitahan(f"{path}: ditahan sampai {_iso(self._tahan_sampai)} (Retry-After dari MAGMA)")
        self._ganti_hari()
        if self._kuota["total"] >= config.MAGMA_BATAS_KERAS:
            raise MagmaDitahan(f"{path}: batas harian Jangkau {config.MAGMA_BATAS_KERAS} tercapai, "
                               "menunggu reset 00:00 UTC")

    def hemat(self) -> bool:
        """True bila panggilan hari ini sudah melewati batas lunak: sumber mengurangi permintaan."""
        with self._lock:
            self._ganti_hari()
            return self._kuota["total"] >= config.MAGMA_BATAS_LUNAK

    def ringkasan_kuota(self) -> dict:
        with self._lock:
            self._ganti_hari()
            sekarang = time.time()
            besok = datetime.fromisoformat(self._kuota["hari"]).replace(tzinfo=UTC) + timedelta(days=1)
            per = sorted(self._kuota["per_endpoint"].items(), key=lambda kv: (-kv[1], kv[0]))
            return {
                "hari_utc": self._kuota["hari"],
                "reset_pada": _iso(besok.timestamp()),
                "total": self._kuota["total"],
                "kuota_harian": config.MAGMA_KUOTA_HARIAN,
                "batas_lunak": config.MAGMA_BATAS_LUNAK,
                "batas_keras": config.MAGMA_BATAS_KERAS,
                "hemat": self._kuota["total"] >= config.MAGMA_BATAS_LUNAK,
                "ditahan_sampai": _iso(self._tahan_sampai) if sekarang < self._tahan_sampai else None,
                "per_endpoint": [{"path": p, "jumlah": n} for p, n in per],
            }

    # ---------- request ----------
    def _kirim(self, path: str, params: dict | None, headers: dict[str, str]) -> httpx.Response:
        self._catat(path)
        return self._http.get(path, params=params, headers=headers)

    def get(self, path: str, params: dict | None = None, ttl: float = DEFAULT_TTL) -> object:
        if not path.startswith(ALLOWED_PREFIXES):
            raise MagmaError(f"Endpoint tidak ada di dokumentasi resmi: {path}")
        key = path + "?" + json.dumps(params or {}, sort_keys=True)
        with self._lock:
            hit = self._cache.get(key)
            if hit and time.time() - hit[0] < ttl:
                return hit[1]
            self._cek_boleh(path)
            wait = MIN_GAP_SECONDS - (time.time() - self._last_call)
            if wait > 0:
                time.sleep(wait)
            headers = {} if path.startswith("/api/public/") else self._auth_header()
            r = self._kirim(path, params, headers)
            if r.status_code == 401 and headers:
                self._token = None
                r = self._kirim(path, params, self._auth_header())
            self._last_call = time.time()
            if r.status_code == 429:
                detik = baca_retry_after(r.headers.get("Retry-After"), time.time())
                self._tahan_sampai = time.time() + detik
                self._save_kuota()
                log.warning("MAGMA 429 di %s: semua permintaan ditahan %.0f dtk", path, detik)
                raise MagmaDitahan(f"{path}: HTTP 429, ditahan {detik:.0f} dtk")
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
