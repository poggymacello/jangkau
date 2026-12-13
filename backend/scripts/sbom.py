"""Tulis docs/KOMPONEN.md: daftar komponen (nama, versi, lisensi, sumber) backend + dasbor.

Syarat lomba (00_INFO §2 no. 8 dan 12): semua komponen open source berlisensi jelas, dengan daftar
nama, versi, sumber, lisensi. Tidak memanggil API MAGMA.

Cara pakai (dari folder backend, di venv yang memasang requirements.txt + requirements-dev.txt):
    cd ../web/dashboard && pnpm licenses list --prod --json > ../../.cache/pnpm-licenses.json
    cd ../../backend && python -m scripts.sbom --pnpm-json ../.cache/pnpm-licenses.json

Python: hanya paket yang ikut terpasang di produksi (penutupan dependensi requirements.txt),
lisensi dari pip-licenses. Dasbor: dependensi produksi dari `pnpm licenses list --prod`.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import date
from importlib import metadata
from pathlib import Path

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
TUJUAN = ROOT / "docs" / "KOMPONEN.md"

# Lisensi yang perlu ditinjau manual bila muncul (copyleft kuat / tidak jelas)
PERLU_TINJAU = re.compile(r"AGPL|GPL(?!.*LGPL)|SSPL|UNKNOWN|UNLICENSED|Commons Clause", re.IGNORECASE)


def _penutupan(req_file: Path) -> set[str]:
    """Nama paket (kanonik) yang terpasang karena requirements.txt, termasuk dependensi turunan."""
    antre: list[tuple[str, frozenset[str]]] = []
    for baris in req_file.read_text(encoding="utf-8").splitlines():
        baris = baris.split("#")[0].strip()
        if baris:
            r = Requirement(baris)
            antre.append((r.name, frozenset(r.extras)))
    hasil: set[str] = set()
    while antre:
        nama, ekstra = antre.pop()
        kanon = canonicalize_name(nama)
        kunci = kanon
        if kunci in hasil and not ekstra:
            continue
        try:
            dist = metadata.distribution(nama)
        except metadata.PackageNotFoundError:
            continue
        hasil.add(kunci)
        for teks in dist.requires or []:
            r = Requirement(teks)
            lingkungan = [{"extra": e} for e in ekstra] or [{"extra": ""}]
            if r.marker is None or any(r.marker.evaluate(env) for env in lingkungan):
                if canonicalize_name(r.name) not in hasil:
                    antre.append((r.name, frozenset(r.extras)))
    return hasil


def _python() -> list[dict]:
    keluar = subprocess.run(
        [sys.executable, "-m", "piplicenses", "--from=mixed", "--format=json", "--with-urls"],
        check=True, capture_output=True, text=True).stdout
    semua = {canonicalize_name(p["Name"]): p for p in json.loads(keluar)}
    pakai = _penutupan(BACKEND / "requirements.txt")
    return sorted((semua[n] for n in pakai if n in semua), key=lambda p: p["Name"].lower())


def _npm(path: Path | None) -> list[dict]:
    if path is None or not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    hasil = []
    for lisensi, paket in data.items():
        for p in paket:
            for v in p.get("versions") or [p.get("version", "?")]:
                hasil.append({"Name": p["name"], "Version": v, "License": lisensi,
                              "URL": p.get("homepage") or f"https://www.npmjs.com/package/{p['name']}"})
    return sorted(hasil, key=lambda p: (p["Name"].lower(), p["Version"]))


def _tabel(baris: list[dict]) -> str:
    keluar = ["| Komponen | Versi | Lisensi | Sumber |", "|---|---|---|---|"]
    for p in baris:
        url = p.get("URL") or ""
        url = "" if url == "UNKNOWN" else url
        lis = str(p["License"]).replace("|", "/").replace("\n", " ")
        keluar.append(f"| {p['Name']} | {p['Version']} | {lis} | {url} |")
    return "\n".join(keluar)


def _ringkas(baris: list[dict]) -> str:
    hitung: dict[str, int] = {}
    for p in baris:
        hitung[str(p["License"])] = hitung.get(str(p["License"]), 0) + 1
    return ", ".join(f"{k} ({v})" for k, v in sorted(hitung.items(), key=lambda x: -x[1]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pnpm-json", type=Path, help="keluaran `pnpm licenses list --prod --json`")
    a = ap.parse_args()
    py, js = _python(), _npm(a.pnpm_json)
    tinjau = [p for p in py + js if PERLU_TINJAU.search(str(p["License"]))]
    bagian = [
        "# Daftar komponen (SBOM)",
        "",
        f"Dibuat otomatis oleh `backend/scripts/sbom.py` pada {date.today().isoformat()}. "
        "Jangan diubah manual; jalankan ulang skripnya setelah dependensi berubah.",
        "",
        "Semua komponen di bawah open source. Layanan luar yang dipakai saat berjalan: API MAGMA "
        "(milik PVMBG, lewat backend saja), OpenFreeMap (data OSM, ODbL) untuk peta dasar, dan "
        "layanan push peramban (protokol Web Push standar W3C/IETF; jalur alternatif open source: "
        "ntfy). Tidak ada SDK Google Maps, Mapbox GL v2+, atau SDK notifikasi proprietary.",
        "",
        "Data terbuka yang dipakai peta: OpenStreetMap lewat OpenFreeMap (ODbL), elevasi Terrain "
        "Tiles (AWS Open Data) dan Open-Meteo (CC BY 4.0), citra Sentinel-2 cloudless 2016 dari EOX "
        "(CC BY 4.0), dan font Inter serta Manrope yang dibundel sendiri lewat Fontsource (OFL-1.1). "
        "Tidak ada citra Esri, Google Street View, atau Google Fonts (dihapus 12 Des 2026 untuk "
        "menekan jumlah komponen proprietary).",
        "",
        "Model bahasa (opsional, hanya untuk draf ringkasan laporan DOCX): Qwen3.8-27B dari Qwen, "
        "bobot terbuka berlisensi Apache-2.0 (https://huggingface.co/Qwen/Qwen3.8-27B). Backend "
        "memanggilnya lewat format OpenAI Chat Completions, jadi server inferensinya diganti lewat env "
        "`LLM_BASE_URL` tanpa mengubah kode. Runtime open source untuk menjalankannya sendiri: llama.cpp "
        "(MIT), Ollama (MIT), atau vLLM (Apache-2.0). Demo daring memanggil model yang sama lewat "
        "penyedia inferensi OpenScale (layanan proprietary berformat OpenAI) karena VM demo tidak punya "
        "GPU; penggantinya salah satu runtime open source di atas (Ketentuan Teknis 10.5). Tanpa model, "
        "laporan tetap dibuat dari templat.",
        "",
        "Hosting: server mana pun yang menjalankan Linux. Stack-nya open source semua: Ubuntu, "
        "Python + uvicorn, Caddy (Apache-2.0), SQLite (public domain). Penyedia VM (mis. Azure) "
        "hanya tempat menyewa mesin dan bisa diganti VPS lain atau server sendiri tanpa mengubah "
        "kode: `deploy/setup.sh` berjalan di Ubuntu biasa.",
        "",
        "## Perlu ditinjau",
        "",
        ("Tidak ada lisensi copyleft kuat atau tidak jelas di dependensi produksi."
         if not tinjau else "\n".join(f"- {p['Name']} {p['Version']}: {p['License']}" for p in tinjau)),
        "",
        f"## Backend (Python, {len(py)} paket produksi)",
        "",
        f"Ringkasan lisensi: {_ringkas(py)}.",
        "",
        _tabel(py),
        "",
        f"## Dasbor dan lembar (npm, {len(js)} paket produksi)",
        "",
    ]
    if js:
        bagian += [f"Ringkasan lisensi: {_ringkas(js)}.", "", _tabel(js)]
    else:
        bagian += ["(Belum dibuat: jalankan dengan `--pnpm-json`.)"]
    bagian += [
        "",
        "## Komponen yang disertakan sebagai kode",
        "",
        "| Komponen | Lisensi | Berkas lisensi |",
        "|---|---|---|",
        "| shadcn-admin (kerangka dasbor) | MIT | `web/dashboard/LICENSE.shadcn-admin` |",
        "| mapcn (komponen peta) | MIT | `web/dashboard/LICENSE.mapcn` |",
        "",
    ]
    TUJUAN.write_text("\n".join(bagian), encoding="utf-8")
    print(f"Ditulis {TUJUAN} ({len(py)} Python, {len(js)} npm, {len(tinjau)} perlu tinjau)")


if __name__ == "__main__":
    main()
