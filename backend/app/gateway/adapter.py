"""Adaptor JSON MAGMA -> model internal (Gunung, Kejadian).

Berdasarkan bentuk respons asli di fixtures/ dan contoh Postman. Teks resmi
(rekomendasi, deskripsi, status) disalin verbatim, tidak diubah.

Catatan waktu:
- VEN punya `iso_datetime` (UTC) -> dipakai langsung.
- VONA punya `issued_utc` (UTC) -> dipakai langsung.
- VAR tidak punya field zona waktu. Waktu terbit = akhir periode laporan, diambil
  dari share.description ("pukul 06:00-12:00 WITA."). "24:00" = 00:00 hari berikutnya.
  Cadangan: noticenumber (YYYYMMDDHHMM) + zona waktu gunung.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Any

from app.models import Gunung, Kejadian

log = logging.getLogger(__name__)

ZONA_WAKTU = {"WIB": 7, "WITA": 8, "WIT": 9}
ZONA_IANA = {"Asia/Jakarta": 7, "Asia/Pontianak": 7, "Asia/Makassar": 8, "Asia/Jayapura": 9}

# Label level persis seperti dipakai API (status-date, VEN tingkat_aktivitas)
LABEL_LEVEL = {1: "Level I (Normal)", 2: "Level II (Waspada)", 3: "Level III (Siaga)", 4: "Level IV (Awas)"}

# kode gunung -> offset jam (diisi dari volcano/list), cadangan untuk VAR
_tz_gunung: dict[str, int] = {}

_RE_PERIODE = re.compile(r"pukul\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*(WITA|WIB|WIT)\b", re.IGNORECASE)
_RE_ZONA = re.compile(r"\b(WITA|WIB|WIT)\b")


def tz(jam: int) -> timezone:
    return timezone(timedelta(hours=jam))


def _utcnow() -> datetime:
    return datetime.now(UTC)


def daftar_item(respons: Any) -> list[dict]:
    """Ambil list item dari respons: list langsung, {"data": [...]}, atau {"data": {...}}."""
    if respons is None:
        return []
    if isinstance(respons, list):
        return [x for x in respons if isinstance(x, dict)]
    if isinstance(respons, dict):
        data = respons.get("data", None)
        if isinstance(data, list):
            return [x for x in data if isinstance(x, dict)]
        if isinstance(data, dict):
            return [data]
    return []


def _iso(teks: Any) -> datetime | None:
    if not teks or not isinstance(teks, str):
        return None
    try:
        dt = datetime.fromisoformat(teks)
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _lokal(teks: Any, jam: int | None) -> datetime | None:
    """'YYYY-MM-DD HH:MM[:SS]' waktu lokal -> datetime aware."""
    if not teks or jam is None:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(str(teks), fmt).replace(tzinfo=tz(jam))
        except ValueError:
            continue
    return None


def _float(x: Any) -> float | None:
    try:
        return float(x) if x is not None and x != "" else None
    except (TypeError, ValueError):
        return None


def _int(x: Any) -> int | None:
    try:
        return int(x) if x is not None and x != "" else None
    except (TypeError, ValueError):
        return None


def _norm(nama: str) -> str:
    return re.sub(r"\s+", " ", str(nama or "")).strip().lower()


# ---------------- Gunung ----------------

def gunung_dari_api(volcano_list: Any, status_date: Any = None) -> list[Gunung]:
    """Gabung /volcano/list (koordinat, ga_status) dengan /volcano/list/status-date
    (teks status + tanggal). Status-date hanya berisi nama, jadi dicocokkan lewat nama."""
    status_per_nama: dict[str, tuple[int | None, str | None, str | None]] = {}
    if isinstance(status_date, dict):
        for grup in status_date.get("latest") or []:
            lvl, teks = _int(grup.get("level")), grup.get("status")
            for g in grup.get("daftar_gunungapi") or []:
                status_per_nama[_norm(g.get("name"))] = (lvl, teks, g.get("date"))

    hasil: list[Gunung] = []
    for it in daftar_item(volcano_list):
        kode = it.get("ga_code") or it.get("code")
        nama = it.get("ga_nama_gapi") or it.get("nama") or it.get("name")
        lat = _float(it.get("ga_lat_gapi", it.get("latitude")))
        lon = _float(it.get("ga_lon_gapi", it.get("longitude")))
        if not kode or not nama or lat is None or lon is None:
            continue
        since = it.get("since") if isinstance(it.get("since"), dict) else {}
        if since.get("timezone") in ZONA_IANA:
            _tz_gunung[kode] = ZONA_IANA[since["timezone"]]
        lvl, teks, tgl = status_per_nama.get(_norm(nama), (None, None, None))
        hasil.append(Gunung(
            kode=kode, nama=nama, lat=lat, lon=lon,
            elevasi=_float(it.get("ga_elev_gapi", it.get("elevation"))),
            level=lvl if lvl is not None else _int(it.get("ga_status")),
            status_teks=teks,
            level_berlaku=tgl or since.get("date"),
        ))
    return hasil


def set_tz_gunung(kode: str, jam: int) -> None:
    _tz_gunung[kode] = jam


# ---------------- VAR ----------------

def _waktu_var(lap: dict, share_desc: str, kode: str) -> datetime | None:
    m = _RE_PERIODE.search(share_desc or "")
    tgl_s = lap.get("tanggal")
    if m and tgl_s:
        try:
            tgl = date.fromisoformat(tgl_s)
        except ValueError:
            tgl = None
        if tgl:
            jam_akhir, menit_akhir = int(m.group(3)), int(m.group(4))
            off = ZONA_WAKTU[m.group(5).upper()]
            hari = datetime(tgl.year, tgl.month, tgl.day, tzinfo=tz(off))
            return hari + timedelta(hours=jam_akhir, minutes=menit_akhir)
    # cadangan: noticenumber YYYYMMDDHHMM (awal periode) + zona waktu gunung
    nomor = str(lap.get("noticenumber") or "")
    if re.fullmatch(r"\d{12}", nomor):
        z = _RE_ZONA.search(share_desc or "")
        off = ZONA_WAKTU[z.group(1)] if z else _tz_gunung.get(kode)
        if off is None:
            log.warning("Zona waktu VAR %s tidak diketahui, dianggap WIB", nomor)
            off = 7
        hari = datetime.strptime(nomor[:8], "%Y%m%d").replace(tzinfo=tz(off))
        return hari + timedelta(hours=int(nomor[8:10]), minutes=int(nomor[10:12]))
    return None


def var_ke_kejadian(item: dict, diambil_pada: datetime | None = None) -> Kejadian | None:
    ga = item.get("gunung_api") or {}
    lap = item.get("laporan_terakhir") or {}
    share = item.get("share") or {}
    kode = ga.get("code") or item.get("code")
    nomor = lap.get("noticenumber")
    if not kode or not nomor:
        return None
    waktu = _waktu_var(lap, share.get("description") or "", kode)
    if waktu is None:
        log.warning("VAR %s tanpa waktu yang bisa dibaca, dilewati", nomor)
        return None
    visual = lap.get("visual") or {}
    return Kejadian(
        id=f"VAR:{kode}:{nomor}", jenis="VAR", kode_gunung=kode,
        waktu_terbit=waktu, nomor=str(nomor),
        level_teks=LABEL_LEVEL.get(_int(ga.get("status"))),  # VAR hanya memberi angka level
        teks_rekomendasi=lap.get("rekomendasi"),
        teks_ringkas=visual.get("deskripsi") if isinstance(visual, dict) else None,
        url_resmi=share.get("url"),
        mentah_json=item,
        diambil_pada=diambil_pada or _utcnow(),
    )


# ---------------- VEN ----------------

def ven_ke_kejadian(item: dict, diambil_pada: datetime | None = None) -> Kejadian | None:
    kode = item.get("code_ga") or item.get("code")
    nomor = item.get("id") or item.get("uuid")
    if not kode or not nomor:
        return None
    waktu = _iso(item.get("iso_datetime")) or _lokal(
        item.get("local_datetime"), ZONA_WAKTU.get(str(item.get("time_zone") or "").upper()))
    if waktu is None:
        log.warning("VEN %s tanpa waktu yang bisa dibaca, dilewati", nomor)
        return None
    desk = item.get("deskripsi") or {}
    return Kejadian(
        id=f"VEN:{kode}:{nomor}", jenis="VEN", kode_gunung=kode,
        waktu_terbit=waktu, nomor=str(nomor),
        level_teks=item.get("tingkat_aktivitas"),
        teks_rekomendasi=item.get("rekomendasi"),
        teks_ringkas=desk.get("visual") if isinstance(desk, dict) else None,
        url_resmi=(item.get("share") or {}).get("url"),
        mentah_json=item,
        diambil_pada=diambil_pada or _utcnow(),
    )


# ---------------- VONA ----------------

def vona_ke_kejadian(item: dict, diambil_pada: datetime | None = None) -> Kejadian | None:
    info = item.get("volcano_information") or {}
    kode = item.get("code_id") or info.get("code")
    nomor = item.get("noticenumber") or item.get("uuid")
    if not kode or not nomor:
        return None
    waktu = _iso(item.get("issued_utc")) or _lokal(item.get("issued"), _tz_gunung.get(kode))
    if waktu is None:
        log.warning("VONA %s tanpa waktu yang bisa dibaca, dilewati", nomor)
        return None
    kode_warna = item.get("cu_code")
    return Kejadian(
        id=f"VONA:{kode}:{nomor}", jenis="VONA", kode_gunung=kode,
        waktu_terbit=waktu, nomor=str(nomor),
        level_teks=f"Kode warna penerbangan {kode_warna}" if kode_warna else None,
        teks_rekomendasi=None,
        teks_ringkas=item.get("description") or item.get("vas"),
        url_resmi=(item.get("share") or {}).get("url"),
        mentah_json=item,
        diambil_pada=diambil_pada or _utcnow(),
    )


PENGADAPTASI = {"VAR": var_ke_kejadian, "VEN": ven_ke_kejadian, "VONA": vona_ke_kejadian}


def kejadian_dari_api(jenis: str, respons: Any, diambil_pada: datetime | None = None) -> list[Kejadian]:
    """Ubah satu respons endpoint (list/paginasi/objek tunggal) menjadi daftar Kejadian unik."""
    fungsi = PENGADAPTASI[jenis.upper()]
    hasil: dict[str, Kejadian] = {}
    for it in daftar_item(respons):
        try:
            k = fungsi(it, diambil_pada)
        except Exception as e:  # noqa: BLE001 - satu item rusak tidak boleh menggagalkan semuanya
            log.warning("Item %s gagal diadaptasi: %s", jenis, e)
            continue
        if k and k.id not in hasil:
            hasil[k.id] = k
    return list(hasil.values())


def urut_waktu(kejadian: Iterable[Kejadian]) -> list[Kejadian]:
    """Urut kronologis; jika waktu sama: VAR, VEN, VONA, lalu nomor."""
    prioritas = {"STATUS": 0, "VAR": 1, "VEN": 2, "VONA": 3}
    return sorted(kejadian, key=lambda k: (k.waktu_terbit, prioritas.get(k.jenis, 9), k.nomor))
