"""Penyimpanan SQLite (stdlib). Model pydantic disimpan sebagai kolom JSON + kolom kunci berindeks.

Satu koneksi bersama (check_same_thread=False) dijaga satu lock: cukup untuk FastAPI + scheduler.
Waktu di kolom kunci disimpan sebagai ISO UTC agar urutan teks = urutan waktu.
"""
from __future__ import annotations

import sqlite3
import threading
from datetime import UTC, datetime
from pathlib import Path

from app import config
from app.models import Gunung, Kejadian, Konfirmasi, KutipanResmi, Langganan, Paket, Zona

DEFAULT_PATH = config.CACHE_DIR / "jangkau.db"

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None

_SKEMA = """
CREATE TABLE IF NOT EXISTS gunung (
    kode TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kejadian (
    id TEXT PRIMARY KEY, jenis TEXT NOT NULL, kode_gunung TEXT NOT NULL,
    waktu_terbit TEXT NOT NULL, diambil_pada TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_kejadian_kode ON kejadian(kode_gunung, waktu_terbit);
CREATE INDEX IF NOT EXISTS ix_kejadian_waktu ON kejadian(waktu_terbit);
CREATE TABLE IF NOT EXISTS zona (
    id TEXT PRIMARY KEY, kode_gunung TEXT NOT NULL, kejadian_id TEXT NOT NULL,
    dibuat_pada TEXT NOT NULL, urutan INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_zona_kode ON zona(kode_gunung, dibuat_pada, urutan);
CREATE TABLE IF NOT EXISTS paket (
    id TEXT PRIMARY KEY, zona_id TEXT NOT NULL, lokasi_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_paket_zona ON paket(zona_id);
CREATE TABLE IF NOT EXISTS konfirmasi (
    id TEXT PRIMARY KEY, paket_id TEXT NOT NULL, token_hash TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_konf_paket ON konfirmasi(paket_id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_konf_hash ON konfirmasi(token_hash);
CREATE TABLE IF NOT EXISTS kutipan (
    id TEXT PRIMARY KEY, kode_gunung TEXT NOT NULL, terbit_pada TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_kutipan_kode ON kutipan(kode_gunung, terbit_pada);
CREATE TABLE IF NOT EXISTS langganan (
    id TEXT PRIMARY KEY, lokasi_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_langganan_lokasi ON langganan(lokasi_id);
CREATE TABLE IF NOT EXISTS meta (
    kunci TEXT PRIMARY KEY, nilai TEXT);
"""


def _utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat()


def init_db(path: str | None = None) -> None:
    """Buka (atau buat) basis data. Dipanggil ulang dengan path lain = ganti DB (untuk tes)."""
    global _conn
    p = Path(path) if path else DEFAULT_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    with _lock:
        if _conn is not None:
            _conn.close()
        _conn = sqlite3.connect(str(p), check_same_thread=False, isolation_level=None)
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("PRAGMA busy_timeout=5000")
        _conn.executescript(_SKEMA)


def _db() -> sqlite3.Connection:
    if _conn is None:
        init_db()
    assert _conn is not None
    return _conn


def _ambil(sql: str, args: tuple = ()) -> list[tuple]:
    with _lock:
        return _db().execute(sql, args).fetchall()


def _tulis(sql: str, args: tuple = ()) -> int:
    with _lock:
        return _db().execute(sql, args).rowcount


# ---------- gunung ----------

def simpan_gunung(daftar: list[Gunung]) -> None:
    with _lock:
        db = _db()
        db.execute("BEGIN")
        try:
            db.executemany("INSERT OR REPLACE INTO gunung(kode, data) VALUES (?, ?)",
                           [(g.kode, g.model_dump_json()) for g in daftar])
            db.execute("INSERT OR REPLACE INTO meta(kunci, nilai) VALUES ('gunung_diambil', ?)",
                       (_utc(datetime.now(UTC)),))
            db.execute("COMMIT")
        except Exception:
            db.execute("ROLLBACK")
            raise


def daftar_gunung() -> list[Gunung]:
    return [Gunung.model_validate_json(r[0]) for r in _ambil("SELECT data FROM gunung ORDER BY kode")]


def gunung(kode: str) -> Gunung | None:
    r = _ambil("SELECT data FROM gunung WHERE kode = ?", (kode,))
    return Gunung.model_validate_json(r[0][0]) if r else None


# ---------- kejadian ----------

def simpan_kejadian(k: Kejadian) -> bool:
    """True bila id belum pernah tersimpan. Kejadian lama tidak ditimpa."""
    n = _tulis(
        "INSERT OR IGNORE INTO kejadian(id, jenis, kode_gunung, waktu_terbit, diambil_pada, data) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (k.id, k.jenis, k.kode_gunung, _utc(k.waktu_terbit), _utc(k.diambil_pada), k.model_dump_json()))
    return n == 1


def daftar_kejadian(kode: str | None = None, limit: int = 50) -> list[Kejadian]:
    if kode:
        rows = _ambil("SELECT data FROM kejadian WHERE kode_gunung = ? "
                      "ORDER BY waktu_terbit DESC, rowid DESC LIMIT ?", (kode, limit))
    else:
        rows = _ambil("SELECT data FROM kejadian ORDER BY waktu_terbit DESC, rowid DESC LIMIT ?", (limit,))
    return [Kejadian.model_validate_json(r[0]) for r in rows]


def kejadian(id: str) -> Kejadian | None:
    r = _ambil("SELECT data FROM kejadian WHERE id = ?", (id,))
    return Kejadian.model_validate_json(r[0][0]) if r else None


def kejadian_rentang(kode: str, dari: datetime, sampai: datetime | None = None,
                     limit: int = 50, jenis: tuple[str, ...] | None = None,
                     ) -> tuple[list[Kejadian], dict[str, int]]:
    """Kejadian gunung dengan dari <= waktu_terbit < sampai (sampai None = sampai sekarang),
    opsional hanya jenis tertentu.

    Kembalikan (terbaru dulu, paling banyak `limit`) dan jumlah per jenis untuk seluruh rentang.
    """
    syarat, args = "kode_gunung = ? AND waktu_terbit >= ?", [kode, _utc(dari)]
    if sampai is not None:
        syarat += " AND waktu_terbit < ?"
        args.append(_utc(sampai))
    if jenis:
        syarat += f" AND jenis IN ({','.join('?' * len(jenis))})"
        args.extend(jenis)
    jumlah = {j: n for j, n in _ambil(f"SELECT jenis, COUNT(*) FROM kejadian WHERE {syarat} "
                                      "GROUP BY jenis", tuple(args))}
    rows = _ambil(f"SELECT data FROM kejadian WHERE {syarat} "
                  "ORDER BY waktu_terbit DESC, rowid DESC LIMIT ?", (*args, limit))
    return [Kejadian.model_validate_json(r[0]) for r in rows], jumlah


# ---------- zona ----------

def simpan_zona(z: Zona) -> None:
    with _lock:
        db = _db()
        lama = db.execute("SELECT urutan FROM zona WHERE id = ?", (z.id,)).fetchone()
        urutan = lama[0] if lama else db.execute("SELECT COALESCE(MAX(urutan), 0) + 1 FROM zona").fetchone()[0]
        db.execute("INSERT OR REPLACE INTO zona(id, kode_gunung, kejadian_id, dibuat_pada, urutan, data) "
                   "VALUES (?, ?, ?, ?, ?, ?)",
                   (z.id, z.kode_gunung, z.kejadian_id, _utc(z.dibuat_pada), urutan, z.model_dump_json()))


def zona(id: str) -> Zona | None:
    r = _ambil("SELECT data FROM zona WHERE id = ?", (id,))
    return Zona.model_validate_json(r[0][0]) if r else None


def zona_aktif(kode: str) -> Zona | None:
    r = _ambil("SELECT data FROM zona WHERE kode_gunung = ? ORDER BY dibuat_pada DESC, urutan DESC LIMIT 1",
               (kode,))
    return Zona.model_validate_json(r[0][0]) if r else None


def zona_sebelumnya(kode: str, zona_id: str) -> Zona | None:
    """Zona gunung yang sama tepat sebelum zona_id (urut dibuat_pada, lalu urutan simpan)."""
    acuan = _ambil("SELECT dibuat_pada, urutan FROM zona WHERE id = ?", (zona_id,))
    if not acuan:
        return None
    t, u = acuan[0]
    r = _ambil("SELECT data FROM zona WHERE kode_gunung = ? AND id != ? "
               "AND (dibuat_pada < ? OR (dibuat_pada = ? AND urutan < ?)) "
               "ORDER BY dibuat_pada DESC, urutan DESC LIMIT 1", (kode, zona_id, t, t, u))
    return Zona.model_validate_json(r[0][0]) if r else None


def zona_berikutnya(kode: str, zona_id: str) -> Zona | None:
    """Zona gunung yang sama tepat sesudah zona_id (kebalikan zona_sebelumnya)."""
    acuan = _ambil("SELECT dibuat_pada, urutan FROM zona WHERE id = ?", (zona_id,))
    if not acuan:
        return None
    t, u = acuan[0]
    r = _ambil("SELECT data FROM zona WHERE kode_gunung = ? AND id != ? "
               "AND (dibuat_pada > ? OR (dibuat_pada = ? AND urutan > ?)) "
               "ORDER BY dibuat_pada ASC, urutan ASC LIMIT 1", (kode, zona_id, t, t, u))
    return Zona.model_validate_json(r[0][0]) if r else None


# ---------- paket ----------

def simpan_paket(items: list[Paket]) -> None:
    with _lock:
        _db().executemany("INSERT OR REPLACE INTO paket(id, zona_id, lokasi_id, data) VALUES (?, ?, ?, ?)",
                          [(p.id, p.zona_id, p.lokasi_id, p.model_dump_json()) for p in items])


def paket_zona(zona_id: str) -> list[Paket]:
    return [Paket.model_validate_json(r[0])
            for r in _ambil("SELECT data FROM paket WHERE zona_id = ? ORDER BY rowid", (zona_id,))]


def paket(id: str) -> Paket | None:
    r = _ambil("SELECT data FROM paket WHERE id = ?", (id,))
    return Paket.model_validate_json(r[0][0]) if r else None


# ---------- konfirmasi ----------

def simpan_konfirmasi(k: Konfirmasi) -> None:
    _tulis("INSERT OR REPLACE INTO konfirmasi(id, paket_id, token_hash, data) VALUES (?, ?, ?, ?)",
           (k.id, k.paket_id, k.token_hash, k.model_dump_json()))


def konfirmasi_by_hash(h: str) -> Konfirmasi | None:
    r = _ambil("SELECT data FROM konfirmasi WHERE token_hash = ?", (h,))
    return Konfirmasi.model_validate_json(r[0][0]) if r else None


def konfirmasi_paket(paket_id: str) -> list[Konfirmasi]:
    return [Konfirmasi.model_validate_json(r[0])
            for r in _ambil("SELECT data FROM konfirmasi WHERE paket_id = ? ORDER BY rowid", (paket_id,))]


def tandai_diterima(id: str, waktu: datetime) -> None:
    with _lock:
        r = _db().execute("SELECT data FROM konfirmasi WHERE id = ?", (id,)).fetchone()
        if not r:
            return
        k = Konfirmasi.model_validate_json(r[0])
        k.diterima_pada = waktu
        _db().execute("UPDATE konfirmasi SET data = ? WHERE id = ?", (k.model_dump_json(), id))


# ---------- kutipan resmi ----------

def simpan_kutipan(k: KutipanResmi) -> None:
    _tulis("INSERT OR REPLACE INTO kutipan(id, kode_gunung, terbit_pada, data) VALUES (?, ?, ?, ?)",
           (k.id, k.kode_gunung, _utc(k.terbit_pada), k.model_dump_json()))


def kutipan(id: str) -> KutipanResmi | None:
    r = _ambil("SELECT data FROM kutipan WHERE id = ?", (id,))
    return KutipanResmi.model_validate_json(r[0][0]) if r else None


def daftar_kutipan(kode: str, limit: int = 5, termasuk_ditarik: bool = False) -> list[KutipanResmi]:
    rows = _ambil("SELECT data FROM kutipan WHERE kode_gunung = ? ORDER BY terbit_pada DESC, rowid DESC",
                  (kode,))
    hasil = [KutipanResmi.model_validate_json(r[0]) for r in rows]
    if not termasuk_ditarik:
        hasil = [k for k in hasil if k.ditarik_pada is None]
    return hasil[:limit]


# ---------- langganan notifikasi ----------

def simpan_langganan(lg: Langganan) -> None:
    _tulis("INSERT OR REPLACE INTO langganan(id, lokasi_id, data) VALUES (?, ?, ?)",
           (lg.id, lg.lokasi_id, lg.model_dump_json()))


def langganan_lokasi(lokasi_id: str) -> list[Langganan]:
    return [Langganan.model_validate_json(r[0])
            for r in _ambil("SELECT data FROM langganan WHERE lokasi_id = ? ORDER BY rowid", (lokasi_id,))]


def jumlah_langganan(lokasi_id: str) -> int:
    return _ambil("SELECT COUNT(*) FROM langganan WHERE lokasi_id = ?", (lokasi_id,))[0][0]


def hapus_langganan(id: str) -> bool:
    return _tulis("DELETE FROM langganan WHERE id = ?", (id,)) == 1


# ---------- kesehatan ----------

def umur_data() -> dict[str, str | None]:
    """diambil_pada terbaru per jenis (ISO UTC), plus 'gunung' = waktu simpan daftar gunung."""
    hasil: dict[str, str | None] = {"VAR": None, "VEN": None, "VONA": None, "STATUS": None}
    for jenis, t in _ambil("SELECT jenis, MAX(diambil_pada) FROM kejadian GROUP BY jenis"):
        hasil[jenis] = t
    r = _ambil("SELECT nilai FROM meta WHERE kunci = 'gunung_diambil'")
    hasil["gunung"] = r[0][0] if r else None
    return hasil
