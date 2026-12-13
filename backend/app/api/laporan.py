"""Draf narasi untuk laporan harian (ke atasan) dan rencana lapangan (petugas BPBD, TNI, atau instansi lain).

Dasbor menyusun fakta dari data Jangkau: status dan teks rekomendasi resmi, daftar lokasi di dalam
zona, status penerimaan, catatan petugas. Fakta itu masuk ke DOCX apa adanya. Model bahasa hanya
menulis paragraf ringkasan dari fakta yang dikirim, lalu jawabannya diperiksa:
- tidak boleh memuat kata "aman" atau "KRB";
- level yang disebut harus sama dengan level pada fakta;
- setiap angka harus ada di fakta (model tidak boleh mengarang jumlah, jarak, atau jam).
Bila model mati, gagal, atau jawabannya ditolak, dasbor memakai kalimat templat. Petugas menyunting
dan menyetujui dokumen sebelum dipakai.

Endpoint ini publik (demo tanpa login) sehingga dibatasi per IP, per hari, dan bentuk masukannya
dikunci: tidak ada prompt bebas dari klien.
"""
from __future__ import annotations

import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app import llm
from app.api.umum import batasi

router = APIRouter(tags=["laporan"])


def _teks(maks: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=maks)]


StatusLokasi = Literal["menerima", "menunggu", "tanpa_respons", "dieskalasi", "belum_dikirim"]

LABEL_STATUS: dict[str, str] = {
    "menerima": "sudah menerima",
    "menunggu": "menunggu konfirmasi",
    "tanpa_respons": "belum merespons",
    "dieskalasi": "dieskalasi",
    "belum_dikirim": "lembar belum dikirim",
}


class LokasiLaporan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nama: _teks(120)
    jenis: _teks(30)
    desa: _teks(120) = ""
    jarak_km: float | None = Field(default=None, ge=0, le=500)
    status: StatusLokasi
    baru_masuk: bool = False
    catatan: _teks(300) = ""


class PermintaanNarasi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    jenis: Literal["harian", "lapangan"]
    gunung: _teks(80)
    level_teks: _teks(80)
    waktu: _teks(60)
    rekomendasi: list[_teks(2000)] = Field(max_length=8)
    lokasi: list[LokasiLaporan] = Field(max_length=300)


SISTEM = (
    "Anda membantu staf Pusdalops BPBD menyusun draf dokumen dinas dalam bahasa Indonesia formal. "
    "Tulis hanya berdasarkan FAKTA yang diberikan. Aturan wajib: "
    "(1) jangan menambah angka, nama tempat, waktu, atau kejadian yang tidak ada di FAKTA; "
    "(2) jangan menyebut level atau status gunung selain yang tertulis di FAKTA; "
    "(3) jangan memprediksi aktivitas gunung dan jangan menyatakan suatu lokasi bebas dari bahaya; "
    "(4) jangan membuat rute evakuasi, titik kumpul, atau perintah baru, karena rekomendasi resmi hanya dikutip dari PVMBG; "
    "(5) jangan memakai kata 'aman' dan singkatan 'KRB'; "
    "(6) tulis setiap angka dengan digit, bukan kata, dan hanya angka yang tertulis di FAKTA; "
    "(7) jangan menghitung, menjumlahkan, atau mengelompokkan lokasi sendiri: bila perlu jumlah, pakai baris Rekap, "
    "selebihnya sebut nama lokasinya; "
    "(8) jangan menyatakan sejak kapan status berlaku; "
    "(9) tanpa judul, tanpa markdown, tanpa daftar; hanya paragraf biasa."
)

TUGAS = {
    "harian": (
        "Tulis ringkasan dua paragraf (paling banyak 150 kata) untuk laporan harian kepada atasan. "
        "Paragraf pertama: status gunung dan satu kalimat inti rekomendasi resmi (rinciannya sudah dikutip "
        "lengkap di dokumen, jangan diulang). "
        "Paragraf kedua: capaian penyampaian informasi ke lokasi di dalam zona dan lokasi yang perlu tindak lanjut."
    ),
    "lapangan": (
        "Tulis ringkasan briefing satu atau dua paragraf (paling banyak 130 kata) untuk petugas lapangan "
        "(BPBD, TNI, atau instansi lain): situasi singkat, wilayah tugas, dan lokasi yang harus didatangi "
        "lebih dulu untuk memastikan informasi rekomendasi resmi sampai."
    ),
}

MAKS_DAFTAR = 40


def _km(x: float | None) -> str:
    return "" if x is None else f"{x:.1f}".replace(".", ",") + " km"


def susun_fakta(p: PermintaanNarasi) -> str:
    n = len(p.lokasi)
    hitung = {k: sum(1 for x in p.lokasi if x.status == k) for k in LABEL_STATUS}
    baru = sum(1 for x in p.lokasi if x.baru_masuk)
    baris = [
        "FAKTA",
        f"Gunung: {p.gunung}",
        f"Status menurut data MAGMA: {p.level_teks}",
        f"Waktu laporan dibuat: {p.waktu}",
        "Rekomendasi resmi PVMBG (kutipan):",
        *[f"- {r}" for r in p.rekomendasi if r],
        f"Rekap lokasi di dalam zona: {n}",
        *[f"Rekap lokasi {LABEL_STATUS[k]}: {v}" for k, v in hitung.items() if v],
    ]
    if baru:
        baris.append(f"Rekap lokasi yang baru masuk zona: {baru}")
    perlu = [x for x in p.lokasi if x.status != "menerima"]
    if perlu:
        baris.append(f"Rekap lokasi perlu tindak lanjut: {len(perlu)}")
        per_jenis: dict[str, int] = {}
        for x in perlu:
            per_jenis[x.jenis] = per_jenis.get(x.jenis, 0) + 1
        baris.append("Rekap lokasi perlu tindak lanjut per jenis: "
                     + ", ".join(f"{j} {v}" for j, v in sorted(per_jenis.items(), key=lambda kv: -kv[1])))
        baris.append("Lokasi yang perlu tindak lanjut:")
        for x in perlu[:MAKS_DAFTAR]:
            rinci = ", ".join(v for v in (x.jenis, x.desa, _km(x.jarak_km), LABEL_STATUS[x.status]) if v)
            baris.append(f"- {x.nama} ({rinci}{', baru masuk zona' if x.baru_masuk else ''})")
    catatan = [x for x in p.lokasi if x.catatan]
    if catatan:
        baris.append("Catatan petugas:")
        baris += [f"- {x.nama}: {x.catatan}" for x in catatan[:MAKS_DAFTAR]]
    # Linimasa kejadian sengaja tidak dikirim: sudah dikutip utuh di dokumen, dan merangkumnya
    # mengundang model mengarang jumlah (mis. rombongan pendaki) yang lolos pemeriksa angka.
    return "\n".join(baris)


# ---------- pemeriksa jawaban ----------

_TERLARANG = re.compile(r"\baman\b|\bKRB\b", re.I)
_LEVEL = re.compile(r"\bLevel\s+(IV|III|II|I|[1-4])\b", re.I)
_ROMAWI = {"I": 1, "II": 2, "III": 3, "IV": 4}
_ANGKA = re.compile(r"\d+(?:[.,]\d+)?")
_SATUAN = {"nol": 0, "satu": 1, "dua": 2, "tiga": 3, "empat": 4, "lima": 5, "enam": 6, "tujuh": 7,
           "delapan": 8, "sembilan": 9, "sepuluh": 10, "sebelas": 11}
_KATA_ANGKA = re.compile(
    r"\b(" + "|".join(_SATUAN) + r")(?:\s+(belas|puluh))?(?:\s+(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan))?\b",
    re.I)


def _angka_kata(t: str) -> str:
    """Ubah bilangan yang ditulis dengan kata ("empat sekolah", "dua belas") menjadi digit untuk diperiksa."""
    t = re.sub(r"\b(salah satu|satu per satu|satu-satunya)\b", " ", t, flags=re.I)

    def ganti(m: re.Match) -> str:
        n = _SATUAN[m.group(1).lower()]
        if m.group(2):
            n = 10 + n if m.group(2).lower() == "belas" else n * 10
        if m.group(3):
            n += _SATUAN[m.group(3).lower()]
        return str(n)

    return _KATA_ANGKA.sub(ganti, t)


def _level(t: str) -> set[int]:
    return {int(m) if m.isdigit() else _ROMAWI[m.upper()] for m in _LEVEL.findall(t)}


_JAM = re.compile(r"\b(\d{1,2})[:.](\d{2})\b")
_TANGGAL = re.compile(r"\b(\d{1,2})\s+(jan|feb|mar|apr|mei|jun|jul|agu|agt|sep|okt|nov|des)[a-z]*\.?\s+(\d{4})\b", re.I)


def _token_angka(t: str) -> tuple[set[str], set[str], set[str]]:
    """Jam dan tanggal dibaca utuh, supaya "12" dari "12:06" tidak dianggap jumlah yang sah."""
    jam = {f"{int(h)}:{m}" for h, m in _JAM.findall(t)}
    tgl = {f"{int(d)} {b.lower()[:3]} {y}" for d, b, y in _TANGGAL.findall(t)}
    sisa = _TANGGAL.sub(" ", _JAM.sub(" ", t))
    return jam, tgl, {a.replace(",", ".") for a in _ANGKA.findall(sisa)}


def periksa(narasi: str, fakta: str, level_teks: str) -> str | None:
    """Alasan penolakan, atau None bila narasi boleh dipakai."""
    if _TERLARANG.search(narasi):
        return "memuat kata terlarang"
    disebut = _level(narasi)
    if disebut and not disebut <= _level(level_teks):
        return "menyebut level yang berbeda dari data"
    jam_f, tgl_f, angka_f = _token_angka(fakta)
    jam_n, tgl_n, angka_n = _token_angka(_angka_kata(narasi))
    asing = sorted((jam_n - jam_f) | (tgl_n - tgl_f) | (angka_n - angka_f))
    if asing:
        return f"memuat angka yang tidak ada di data: {', '.join(asing[:3])}"
    return None


def _rapikan(t: str) -> str:
    t = re.sub(r"^\s*#+\s*", "", t, flags=re.M)          # judul markdown
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)                 # tebal markdown
    return re.sub(r"\n{3,}", "\n\n", t).strip()


@router.post("/laporan/narasi", dependencies=[Depends(batasi)])
def narasi(p: PermintaanNarasi):
    if not llm.aktif():
        raise HTTPException(503, "Narasi AI belum diaktifkan di server ini; laporan memakai templat")
    fakta = susun_fakta(p)
    pesan = f"{TUGAS[p.jenis]}\n\n{fakta}"
    alasan = None
    for _ in range(2):  # satu kali tulis ulang bila pemeriksa menolak
        try:
            teks = _rapikan(llm.tulis(SISTEM, pesan))
        except llm.LLMGagal as e:
            raise HTTPException(502, f"Narasi AI gagal: {e}") from e
        alasan = periksa(teks, fakta, p.level_teks)
        if not alasan:
            return {"narasi": teks, "model": llm.nama_model(), "draf": True}
        pesan = (f"{TUGAS[p.jenis]}\n\n{fakta}\n\nDraf sebelumnya ditolak karena {alasan}. "
                 "Tulis ulang; pakai hanya angka yang tertulis di FAKTA dan jangan menjumlahkan sendiri.")
    raise HTTPException(502, f"Draf narasi ditolak pemeriksa: {alasan}")
