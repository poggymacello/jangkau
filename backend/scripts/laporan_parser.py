"""Tulis app/parser/LAPORAN.md dari hasil parser terhadap korpus berlabel.

Jalankan dari folder backend:  python -m scripts.laporan_parser
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path

from app.parser.evaluasi import DIR_KORPUS, DIR_UJI, Nilai, nilai_semua, uraian_beda

KELUAR = Path(__file__).resolve().parents[1] / "app" / "parser" / "LAPORAN.md"


def _pct(a: int, b: int) -> str:
    return f"{100 * a / b:.0f}%" if b else "-"


def _sel(t: str) -> str:
    return t.replace("|", "/").replace("\n", " ")


def _ringkasan(judul: str, ns: list[Nilai]) -> list[str]:
    n = len(ns)
    kat = Counter(x.kategori for x in ns)
    cek = sum(x.hasil.perlu_cek for x in ns)
    berjarak = sum(1 for x in ns if x.entri["harapan"]["radius_km"] is not None
                   or x.entri["harapan"]["sektor_semua"] or x.entri["harapan"]["sungai"]
                   or x.entri["harapan"]["radius_lain"])
    sumber = Counter(x.entri["sumber"].split(" (")[0].split(" tersimpan")[0] for x in ns)
    baris = [
        f"### {judul}",
        "",
        f"- Jumlah teks: **{n}** ({berjarak} memuat jarak, {n - berjarak} tanpa angka jarak).",
    ]
    baris += [f"  - {s}: {j}" for s, j in sumber.most_common()]
    baris += [
        f"- Terurai benar penuh (semua bagian sama dengan label): **{kat['benar']} ({_pct(kat['benar'], n)})**",
        f"- Belum benar tetapi tertahan `perlu_cek`: **{kat['perlu_cek']} ({_pct(kat['perlu_cek'], n)})**",
        f"- Salah (berbeda dari label dan lolos tanpa `perlu_cek`): **{kat['salah']} ({_pct(kat['salah'], n)})**",
        f"- Keluaran parser bertanda `perlu_cek` (termasuk yang benar karena memang tidak bisa digambar penuh): "
        f"**{cek} ({_pct(cek, n)})**",
        f"- Bagian yang digambar (radius + sektor) sama dengan label: "
        f"**{sum(x.gambar_sesuai for x in ns)} dari {n}**",
        "",
    ]
    return baris


def _tabel_gagal(ns: list[Nilai]) -> list[str]:
    gagal = [x for x in ns if x.kategori != "benar"]
    if not gagal:
        return ["Tidak ada teks yang keluarannya berbeda dari label.", ""]
    baris = ["| id | kategori | beda dengan label | alasan parser |", "|---|---|---|---|"]
    baris += [f"| {x.entri['id']} | {x.kategori} | {_sel(uraian_beda(x))} | {_sel(x.hasil.alasan)} |"
              for x in gagal]
    return baris + [""]


def _tabel_cek(ns: list[Nilai]) -> list[str]:
    baris = ["| id | gunung | yang digambar | alasan `perlu_cek` |", "|---|---|---|---|"]
    for x in ns:
        if not x.hasil.perlu_cek:
            continue
        h = x.hasil
        gambar = []
        if h.radius_km is not None:
            gambar.append(f"radius {h.radius_km:g} km")
        gambar += [f"sektor {s.arah} {s.km:g} km" for s in h.sektor_semua]
        baris.append(f"| {x.entri['id']} | {x.entri['gunung']} | {', '.join(gambar) or 'tidak ada'} "
                     f"| {_sel(h.alasan)} |")
    return baris + [""]


def buat() -> str:
    dev, uji = nilai_semua(DIR_KORPUS), nilai_semua(DIR_UJI)
    baris = [
        "# Laporan parser rekomendasi PVMBG",
        "",
        "Dibuat oleh `python -m scripts.laporan_parser` (folder `backend`). Jangan disunting tangan;",
        "ubah korpus atau parser lalu jalankan ulang skrip.",
        "",
        "Setiap teks di korpus diberi label tangan (`harapan`): radius, pusat, semua sektor, sungai",
        "(nama, jarak, sempadan), radius dari pusat lain, dan apakah teks itu seharusnya `perlu_cek`.",
        "Sebuah teks dihitung **benar penuh** hanya bila semua bagian itu sama persis dengan label.",
        "",
        "## Angka",
        "",
    ]
    baris += _ringkasan("Korpus utama (`korpus/`)", dev)
    baris += _ringkasan("Uji terpisah (`korpus_uji/`)", uji)
    baris += [
        "## Cara membaca angka ini (wajib dibaca)",
        "",
        "- Aturan parser disusun sambil membaca teks korpus utama. Angka korpus utama adalah hasil",
        "  pada data pengembangan, bukan perkiraan untuk teks baru.",
        "- Korpus uji terpisah berisi teks dokumentasi API yang tidak dipakai saat menyusun aturan, dan",
        "  labelnya ditulis sebelum parser dijalankan. Namun hampir semuanya tanpa angka jarak atau",
        "  hanya radius sederhana. Pola sektor, rentang arah, sungai, dan sempadan hanya teruji pada",
        "  korpus utama, jadi keandalan pola itu untuk teks baru belum terukur.",
        "- Kata bilangan (\"radius tiga kilometer\") tidak muncul di satu pun teks nyata yang terkumpul;",
        "  pola ini hanya diuji dengan kalimat buatan di `tests/test_parser.py`.",
        "- Semua teks berasal dari VAR. Teks rekomendasi di VEN yang ada di fixture sama dengan teks VAR.",
        "",
        "## Contoh gagal",
        "",
        "Korpus utama:",
        "",
    ]
    baris += _tabel_gagal(dev)
    baris += ["Uji terpisah:", ""] + _tabel_gagal(uji)
    baris += [
        "## Teks yang tidak bisa digambar penuh (keluaran `perlu_cek`, korpus utama)",
        "",
        "Bagian yang yakin tetap digambar; sisanya tampil sebagai teks asli dan zona menunggu",
        "persetujuan operator sebelum paket bisa dikirim.",
        "",
    ]
    baris += _tabel_cek(dev)
    baris += [
        "## Batas yang diketahui",
        "",
        "- Parser hanya mengurai nama, jarak, dan sempadan sungai. Koridornya digambar engine bila",
        "  `data/sungai/{KODE}.geojson` ada (saat ini Besuk Kobokan, Semeru); lebar koridor di dalam",
        "  jarak, ujung sempadan, dan pengukuran dari garis tengah alur dicatat di `alasan_cek`. Sungai",
        "  tanpa jarak (mis. butir \"Mewaspadai\") tidak digambar. Arah sektor yang menyertai sungai",
        "  (mis. \"sektor tenggara di sepanjang Besuk Kobokan\") tidak disimpan.",
        "- Kawah bernama dianggap sama dengan koordinat gunung hanya untuk Malupang Warirang (Dukono)",
        "  dan Verbeek (Marapi). Kawah bernama lain selalu `perlu_cek`.",
        "- Gunung pemilik rekomendasi ditebak dari nama \"G. ...\" yang paling sering muncul. Teks yang",
        "  lebih sering menyebut gunung lain bisa salah menentukan pusat lain.",
        "- Jangkauan potensi (\"berpotensi terlanda ... hingga jarak 17 km\") dikenali dan dicatat sebagai",
        "  jangkauan potensi, bukan batas larangan; tidak diubah menjadi zona.",
        "- Angka seperti \"1.500 meter\" dianggap ambigu (ribuan atau desimal) dan tidak ditebak.",
        "",
    ]
    return "\n".join(baris)


if __name__ == "__main__":
    KELUAR.write_text(buat(), encoding="utf-8")
    print(f"Ditulis: {KELUAR}")
