"""Cek akurasi status gunung: Jangkau dibandingkan dengan MAGMA pada satu waktu.

Panitia mencocokkan status gunung yang tampil di Jangkau dengan MAGMA; tidak cocok = gugur.
Skrip ini membandingkan level dan teks status SEMUA gunung seperti dilayani /api/gunung
(dibaca dari store dengan serialisasi yang sama, atau langsung dari URL /api/gunung) dengan
satu panggilan /api/v2/volcano/list/status-date.

Panggilan MAGMA lewat app.gateway.client.client().get(...): token dipakai ulang dari
.cache/token.json (login maks 1x/jam), cache, dan jeda minimal 3 detik.

    # di server yang JANGKAU_MODE=live (lihat docs/DEPLOY.md bagian 8)
    cd backend && python -m scripts.cek_akurasi --tulis
    # tanpa jaringan, terhadap respons status-date yang tersimpan
    python -m scripts.cek_akurasi --dari-berkas ../fixtures/status_date.json

Exit code: 0 = semua sama, 1 = ada selisih, 2 = tidak bisa dicek.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app import config

EP_STATUS = "/api/v2/volcano/list/status-date"
WIB = timezone(timedelta(hours=7))
FOLDER_DOCS = config.ROOT / "docs"


@dataclass
class Baris:
    kode: str
    nama: str
    level_jangkau: int | None
    teks_jangkau: str | None
    level_magma: int | None
    teks_magma: str | None
    tanggal_magma: str | None
    keterangan: str

    @property
    def cocok(self) -> bool:
        return self.keterangan == ""


def _norm(nama: Any) -> str:
    return re.sub(r"\s+", " ", str(nama or "")).strip().lower()


def _int(x: Any) -> int | None:
    try:
        return int(x) if x is not None and x != "" else None
    except (TypeError, ValueError):
        return None


# ---------------- sumber data ----------------

def gunung_dari_store(db: str | None = None) -> tuple[list[dict], str | None]:
    """Daftar gunung persis seperti isi `data` di respons /api/gunung, plus waktu ambilnya."""
    from app import store
    if db:
        if not Path(db).exists():
            raise FileNotFoundError(f"Basis data tidak ada: {db}")
        store.init_db(db)
    data = [g.model_dump(mode="json") for g in store.daftar_gunung()]
    return data, store.umur_data().get("gunung")


def gunung_dari_url(base: str) -> tuple[list[dict], str | None]:
    """GET {base}/api/gunung dari server Jangkau yang sedang jalan (bukan MAGMA)."""
    import httpx
    r = httpx.get(base.rstrip("/") + "/api/gunung", timeout=20.0)
    r.raise_for_status()
    return list(r.json().get("data") or []), None


def status_magma(respons: Any) -> dict[str, dict]:
    """Respons status-date -> {nama ternormalisasi: {nama, level, status, tanggal}}."""
    hasil: dict[str, dict] = {}
    if not isinstance(respons, dict):
        return hasil
    for grup in respons.get("latest") or []:
        for g in grup.get("daftar_gunungapi") or []:
            hasil[_norm(g.get("name"))] = {"nama": g.get("name"), "level": _int(grup.get("level")),
                                          "status": grup.get("status"), "tanggal": g.get("date")}
    return hasil


# ---------------- pembanding ----------------

def bandingkan(jangkau: list[dict], magma: dict[str, dict]) -> list[Baris]:
    hasil: list[Baris] = []
    terpakai: set[str] = set()
    for g in sorted(jangkau, key=lambda x: str(x.get("kode"))):
        kunci = _norm(g.get("nama"))
        m = magma.get(kunci)
        lvl_j, teks_j = _int(g.get("level")), g.get("status_teks")
        if m is None:
            hasil.append(Baris(str(g.get("kode")), str(g.get("nama")), lvl_j, teks_j, None, None, None,
                               "tidak ada di status-date MAGMA"))
            continue
        terpakai.add(kunci)
        beda = []
        if lvl_j != m["level"]:
            beda.append("level beda")
        if teks_j != m["status"]:
            beda.append("teks status beda")
        hasil.append(Baris(str(g.get("kode")), str(g.get("nama")), lvl_j, teks_j,
                           m["level"], m["status"], m["tanggal"], ", ".join(beda)))
    for kunci, m in sorted(magma.items()):
        if kunci not in terpakai:
            hasil.append(Baris("-", str(m["nama"]), None, None, m["level"], m["status"], m["tanggal"],
                               "tidak ada di Jangkau"))
    return hasil


# ---------------- keluaran ----------------

def _sel(x: Any) -> str:
    return "-" if x is None or x == "" else str(x)


KOLOM = ("Kode", "Gunung", "Jangkau", "MAGMA", "Tgl MAGMA", "Keterangan")


def _baris_tabel(b: Baris) -> tuple[str, ...]:
    return (b.kode, b.nama, _sel(b.teks_jangkau or b.level_jangkau), _sel(b.teks_magma or b.level_magma),
            _sel(b.tanggal_magma), b.keterangan or "sama")


def tabel_teks(baris: list[Baris]) -> str:
    isi = [KOLOM] + [_baris_tabel(b) for b in baris]
    lebar = [max(len(r[i]) for r in isi) for i in range(len(KOLOM))]
    garis = ["  ".join(s.ljust(lebar[i]) for i, s in enumerate(r)).rstrip() for r in isi]
    garis.insert(1, "  ".join("-" * w for w in lebar))
    return "\n".join(garis)


def tabel_md(baris: list[Baris]) -> str:
    def esc(s: str) -> str:
        return s.replace("|", "\\|")
    isi = ["| " + " | ".join(KOLOM) + " |", "|" + "---|" * len(KOLOM)]
    isi += ["| " + " | ".join(esc(s) for s in _baris_tabel(b)) + " |" for b in baris]
    return "\n".join(isi)


def tulis_md(baris: list[Baris], info: dict[str, str], folder: Path = FOLDER_DOCS) -> Path:
    kini = datetime.now(UTC).astimezone(WIB)
    selisih = [b for b in baris if not b.cocok]
    path = folder / f"AKURASI_{kini:%Y-%m-%d}.md"
    teks = [
        f"# Cek akurasi status gunung, {kini:%d-%m-%Y %H.%M} WIB",
        "",
        "Dibuat oleh `backend/scripts/cek_akurasi.py`. Membandingkan level dan teks status setiap gunung "
        "seperti dilayani `/api/gunung` Jangkau dengan satu respons MAGMA "
        f"`{EP_STATUS}`.",
        "",
        f"- Sumber MAGMA: {info.get('magma', '-')}",
        f"- Sumber Jangkau: {info.get('jangkau', '-')}",
        f"- Daftar gunung Jangkau terakhir diambil: {info.get('diambil', '-')}",
        f"- Gunung dibandingkan: {len(baris)}",
        f"- Selisih: {len(selisih)}",
        "",
        "## Selisih",
        "",
        tabel_md(selisih) if selisih else "Tidak ada selisih.",
        "",
        "## Semua gunung",
        "",
        tabel_md(baris),
        "",
    ]
    folder.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(teks), encoding="utf-8")
    return path


# ---------------- CLI ----------------

def main(argv: list[str] | None = None, klien: Any = None) -> int:
    ap = argparse.ArgumentParser(description="Bandingkan status gunung Jangkau dengan MAGMA status-date.")
    ap.add_argument("--tulis", action="store_true", help="tulis docs/AKURASI_<tanggal>.md")
    ap.add_argument("--folder", type=Path, default=FOLDER_DOCS, help="folder tujuan --tulis (bawaan: docs/)")
    ap.add_argument("--db", help="path jangkau.db (bawaan: .cache/jangkau.db)")
    ap.add_argument("--url", help="ambil daftar Jangkau dari {URL}/api/gunung, bukan dari store")
    ap.add_argument("--dari-berkas", type=Path,
                    help="bandingkan dengan respons status-date tersimpan (tanpa jaringan)")
    ap.add_argument("--semua", action="store_true", help="cetak semua gunung, bukan hanya selisih")
    a = ap.parse_args(argv)

    # 1. MAGMA
    if a.dari_berkas:
        try:
            respons = json.loads(a.dari_berkas.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            print(f"Tidak bisa membaca {a.dari_berkas}: {e}", file=sys.stderr)
            return 2
        sumber_magma = f"berkas {a.dari_berkas.name}"
    else:
        if klien is None:
            if config.JANGKAU_MODE != "live":
                print("JANGKAU_MODE bukan live. Hanya satu mesin tim yang boleh memanggil MAGMA; "
                      "jalankan di server itu, atau pakai --dari-berkas.", file=sys.stderr)
                return 2
            from app.gateway.client import client
            klien = client()
        try:
            respons = klien.get(EP_STATUS)
        except Exception as e:  # noqa: BLE001 - laporkan semua kegagalan sebagai "tidak bisa dicek"
            print(f"Panggilan MAGMA gagal: {e}", file=sys.stderr)
            return 2
        sumber_magma = f"{EP_STATUS}, diambil {datetime.now(UTC).astimezone(WIB):%d-%m-%Y %H.%M.%S} WIB"
    magma = status_magma(respons)
    if not magma:
        print("Respons status-date kosong atau bentuknya tidak dikenal.", file=sys.stderr)
        return 2

    # 2. Jangkau
    try:
        if a.url:
            jangkau, diambil = gunung_dari_url(a.url)
            sumber_jangkau = f"{a.url.rstrip('/')}/api/gunung"
        else:
            jangkau, diambil = gunung_dari_store(a.db)
            sumber_jangkau = f"store {a.db or 'bawaan (.cache/jangkau.db)'}"
    except Exception as e:  # noqa: BLE001
        print(f"Daftar gunung Jangkau tidak bisa dibaca: {e}", file=sys.stderr)
        return 2
    if not jangkau:
        print("Daftar gunung Jangkau kosong. Jalankan backend dulu sampai poller mengisi store.",
              file=sys.stderr)
        return 2

    # 3. Banding
    baris = bandingkan(jangkau, magma)
    selisih = [b for b in baris if not b.cocok]
    print(tabel_teks(baris if a.semua else selisih) if (selisih or a.semua) else "Tidak ada selisih.")
    print(f"\n{len(baris)} gunung dibandingkan, {len(selisih)} selisih. "
          f"MAGMA: {sumber_magma}. Jangkau: {sumber_jangkau} (diambil {diambil or '-'}).")
    if a.tulis:
        path = tulis_md(baris, {"magma": sumber_magma, "jangkau": sumber_jangkau, "diambil": diambil or "-"},
                        a.folder)
        print(f"Ditulis: {path}")
    return 1 if selisih else 0


if __name__ == "__main__":
    sys.exit(main())
