"""Parser rekomendasi PVMBG: teks resmi -> radius, sektor, sungai (berbasis aturan).

Tanda tangan `parse(teks: str) -> HasilParser` tetap; engine memakainya.

Prinsip:
- Tanpa LLM saat runtime. Semua aturan ada di modul ini dan bisa diaudit.
- Tidak pernah menebak angka. Setiap angka jarak di teks harus terpakai oleh
  salah satu pola (radius, sektor, sungai, sempadan). Angka yang tersisa
  membuat hasil `perlu_cek=True` dan disebut di `alasan`.
- Yang tidak bisa dipetakan pasti dari teks saja (alur sungai, pusat lain seperti
  pulau baru, kawah bernama, desa relokasi, batas garis pantai) -> `perlu_cek=True`.
  Koridor sungai digambar engine bila ada data sungai, tetapi tetap perlu dicek.
- Jarak "berpotensi ... hingga N km" adalah jangkauan potensi, bukan batas larangan.
- Teks asli selalu dikembalikan utuh di `teks_asli`.

Pola yang dikenali (contoh nyata ada di `korpus/*.json`):
- radius tunggal: "radius 4 kilometer dari kawah puncak", "radius 1,5 km", "radius 3km",
  "radius 1500 meter", "radius radial 3 km", kata bilangan ("radius tiga kilometer");
- sektor dengan jarak masing-masing, arah sebelum atau sesudah angka:
  "sektoral 9 km pada arah Barat Daya - Barat Laut", "4 Km arah sektoral Utara-Timur laut
  dan 5 Km pada sektor Timur laut", "3 km sektor selatan dan tenggara",
  "sektoral arah barat-baratlaut sejauh 2.5 km", "radius 4 km untuk sektoral selatan-timur",
  "perluasan sektoral berjarak 3.5 km ke arah bukaan kawah di bagian utara";
- pusat: kawah, puncak, pusat erupsi, pusat aktivitas; kawah bernama; pusat lain
  ("pulau baru", gunung lain seperti "G. Barujari");
- alur sungai + sempadan: "sepanjang Besuk Kobokan, sejauh 13 km dari puncak ...
  500 meter dari tepi sungai"; daftar sungai tanpa jarak ("Besuk Bang, Besuk Kembar").
"""
from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field

from app.models import HasilParser, RadiusLain, SektorParser, SungaiParser

ARAH = ("timur laut", "tenggara", "barat daya", "barat laut", "utara", "timur", "selatan", "barat")

# ---------- angka & satuan ----------

_KATA_SATUAN = {
    "satu": 1, "dua": 2, "tiga": 3, "empat": 4, "lima": 5,
    "enam": 6, "tujuh": 7, "delapan": 8, "sembilan": 9,
}
_KATA = (r"satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|seribu"
         r"|setengah|belas|puluh|ratus|ribu")
_NUM = r"(?P<angka>\d+(?:[.,]\d+)?)"
_KATA_NUM = rf"(?P<kata>\b(?:(?:{_KATA})\s+)*(?:{_KATA}))"
_RE_JARAK = re.compile(rf"(?<![\w.,])(?:{_NUM}|{_KATA_NUM})\s*(?P<satuan>km|kilometer|meter|m)\b",
                       re.IGNORECASE)


def _kata_ke_angka(kata: str) -> float | None:
    """'tiga' -> 3, 'dua setengah' -> 2.5, 'lima ratus' -> 500, 'seribu lima ratus' -> 1500."""
    total, kini, setengah = 0, 0, False
    for t in kata.lower().split():
        if t == "setengah":
            if setengah:
                return None
            setengah = True
        elif t == "sepuluh":
            kini += 10
        elif t == "sebelas":
            kini += 11
        elif t == "seratus":
            kini += 100
        elif t == "seribu":
            total += 1000
        elif t in _KATA_SATUAN:
            kini += _KATA_SATUAN[t]
        elif t == "belas":
            kini += 10
        elif t == "puluh":
            kini = (kini or 1) * 10
        elif t == "ratus":
            kini = (kini or 1) * 100
        elif t == "ribu":
            total += (kini or 1) * 1000
            kini = 0
        else:
            return None
    nilai = total + kini + (0.5 if setengah else 0)
    return float(nilai) if nilai > 0 else None


def _ke_km(m: re.Match) -> float | None:
    """None bila angka ambigu (mis. '1.500 meter': ribuan atau desimal?)."""
    satuan = m.group("satuan").lower()
    if m.group("angka"):
        a = m.group("angka")
        if re.fullmatch(r"\d{1,3}[.,]\d{3}", a):
            return None
        nilai = float(a.replace(",", "."))
    else:
        nilai = _kata_ke_angka(m.group("kata"))
        if nilai is None:
            return None
    return round(nilai / 1000, 4) if satuan in ("m", "meter") else nilai


def _fmt(km: float) -> str:
    if km < 1:
        return f"{km * 1000:g} m"
    return f"{km:g} km".replace(".", ",")


# ---------- arah ----------

_BASE = r"(?:timur\s*laut|barat\s*laut|barat\s*daya|tenggara|utara|timur|selatan|barat)"
_ARAH = rf"{_BASE}(?:\s*(?:-|–|hingga|sampai)\s*{_BASE}|\s+{_BASE})?"
_ARAH_DAFTAR = rf"{_ARAH}(?:(?:\s*,\s*(?:dan\s+)?|\s+dan\s+){_ARAH})*"

# arah SESUDAH angka: "9 km pada arah X", "3 km sektor X dan Y", "4 km untuk sektoral X"
_RE_ARAH_SESUDAH = re.compile(
    r"^\s*(?:untuk\s+sektoral|(?:pada\s+)?arah\s+sektoral"
    r"|ke\s+arah\s+bukaan\s+kawah\s+di\s+bagian"
    r"|(?:ke|pada)\s+(?:arah|sektor(?:al)?)|sektor(?:al)?|arah)"
    rf"\s+(?P<arah>{_ARAH_DAFTAR})\b",
    re.IGNORECASE,
)
# arah SEBELUM angka: "sektor X sejauh", "sektoral ke arah X sejauh", "sektoral X sampai garis pantai"
_RE_ARAH_SEBELUM = re.compile(
    r"(?:sektor(?:al)?|arah)(?:\s+(?:ke|pada))?(?:\s+arah)?"
    rf"\s+(?P<arah>{_ARAH})\s+(?:sejauh|hingga|sampai\s+garis\s+pantai|sampai)"
    r"(?:\s+(?:jarak|maksimal))?\s*$",
    re.IGNORECASE,
)
_RE_RADIUS_SEBELUM = re.compile(r"radius(?:\s+radial)?\s*$", re.IGNORECASE)


def _norm_satu_arah(teks: str) -> list[str]:
    bagian = [re.sub(r"\s+", " ", b.lower()) for b in re.findall(_BASE, teks, re.IGNORECASE)]
    return [re.sub(r"(barat|timur) ?(laut|daya)", r"\1 \2", b) for b in bagian]


def _daftar_arah(teks: str) -> list[str]:
    """'selatan dan tenggara' -> 2 sektor; 'Barat Daya - Barat Laut' -> 1 rentang."""
    hasil = []
    for unsur in re.split(r"\s*,\s*(?:dan\s+)?|\s+dan\s+", teks.strip(), flags=re.IGNORECASE):
        b = _norm_satu_arah(unsur)
        if len(b) == 1:
            hasil.append(b[0])
        elif len(b) == 2:
            hasil.append(f"{b[0]} - {b[1]}")
    return hasil


# ---------- nama gunung, kawah, sungai ----------

_RE_GUNUNG = re.compile(
    r"\b(?:G\s?\.\s*|Gunung\s*[Aa]pi\s+|Gunungapi\s+|Gunung\s+|Gn\.?\s+)"
    r"(?P<nama>[A-Z][\w-]*(?:[ ][A-Z][\w-]+)*)"
)
_RE_KAWAH = re.compile(r"\bKawah\s+(?!G\b|Gunung\b)(?P<nama>[A-Z][\w/-]+(?:[ ][A-Z][\w/-]+)*)")
_KAWAH_UMUM = {"utama", "aktif", "puncak"}
# Kawah bernama yang memang kawah aktif utama di puncak gunungnya, jadi koordinat
# gunung = pusat. Daftar sengaja pendek; kawah bernama lain -> perlu_cek.
_KAWAH_PUSAT_GUNUNG = {"malupang warirang", "verbeek"}

_AWALAN_SUNGAI = r"(?:Sungai|S\.|Kali|K\.)"
_NAMA = r"[A-Z][\w-]*(?:[ ][A-Z][\w-]+)*"
_RE_SUNGAI = re.compile(rf"\b(?:{_AWALAN_SUNGAI}[ ]*(?P<n1>{_NAMA})|(?P<n2>Besuk[ ]{_NAMA}))")
_RE_SUNGAI_LANJUT = re.compile(
    rf"(?:\s*,\s*(?:dan\s+)?|\s+dan\s+)(?:{_AWALAN_SUNGAI}[ ]*)?(?P<n>(?:Besuk[ ])?{_NAMA})"
)
_RE_SUNGAI_SELA = re.compile(r"\s*,?\s*(?:sejauh\s+(?:maksimal\s+)?)?")


def _norm_nama(n: str) -> str:
    return re.sub(r"\s+", " ", n.strip()).lower()


# ---------- kalimat ----------

def _kalimat_semua(teks: str) -> list[str]:
    """Pecah per butir (1., (2), A.) lalu per kalimat; baris putus di tengah kalimat disatukan."""
    butir = re.split(r"\n\s*\n|\n(?=\s*(?:\(?\d+\s*[.)]|[A-Z]\.\s))", teks)
    kalimat = []
    for b in butir:
        b = re.sub(r"\s+", " ", b).strip()
        if b:
            kalimat.extend(k for k in re.split(r"(?<!\b[A-Za-z])\.\s+(?=[A-Z0-9(])", b) if k.strip())
    return kalimat


_RE_JANGKAUAN_POTENSI = re.compile(r"\bberpotensi\b[^.;]*\bhingga\s+(?:jarak\s+)?$", re.IGNORECASE)
_RE_LARANGAN = re.compile(
    r"\btidak\s+(?:melakukan|beraktivitas|memasuki|mendekati|berada|diperbolehkan|mendaki)|\bdilarang",
    re.IGNORECASE,
)
_RE_PUSAT = re.compile(r"pusat\s+erupsi|pusat\s+aktivitas|kawah|puncak", re.IGNORECASE)
_RE_DARI_PUSAT = re.compile(rf"\bdari\s+(?:{_RE_PUSAT.pattern})", re.IGNORECASE)
_RE_POTONG_FRASA = re.compile(
    r"[,;]|(?<!\b[A-Za-z])\.(?:\s|$)|\s+serta\s+|\s+karena\s+|\s+untuk\s+|\s+yang\s+|\s+dan\s+(?!G\s?\.|Gunung|Kawah)",
    re.IGNORECASE,
)

# hal yang disebut teks tetapi tidak bisa dipetakan Jangkau
_TIDAK_TERPETAKAN = [
    (re.compile(r"garis\s+pantai", re.I), "batas 'sampai garis pantai' tidak dipetakan"),
    (re.compile(r"direlokasi", re.I), "larangan di desa yang sudah direlokasi tidak dipetakan"),
    (re.compile(r"kerucut\s+parasit", re.I), "kerucut parasit yang disebut tidak dipetakan"),
    (re.compile(r"terutama\s+daerah\s+[A-Z]"), "daerah yang disebut namanya tidak dipetakan"),
    (re.compile(r"\bKRB\b|kawasan\s+rawan\s+bencana", re.I),
     "teks merujuk kawasan rawan bencana resmi; Jangkau tidak menggambarnya"),
]


@dataclass
class _Kumpul:
    radius: dict[float, str] = field(default_factory=dict)   # km -> pusat (gunung utama)
    radius_luar: list[float] = field(default_factory=list)   # "di luar radius X"
    radius_lain: list[RadiusLain] = field(default_factory=list)
    sektor: list[SektorParser] = field(default_factory=list)
    sungai: dict[str, SungaiParser] = field(default_factory=dict)
    alasan: list[str] = field(default_factory=list)
    kawah_pusat: set[str] = field(default_factory=set)

    def tambah_alasan(self, a: str) -> None:
        if a not in self.alasan:
            self.alasan.append(a)

    def tambah_sungai(self, nama: str, jarak: float | None = None, sempadan: float | None = None) -> None:
        kunci = _norm_nama(nama)
        lama = self.sungai.get(kunci)
        if lama is None:
            self.sungai[kunci] = SungaiParser(nama=nama, jarak_km=jarak, sempadan_m=sempadan)
            return
        if jarak is not None:
            if lama.jarak_km is not None and lama.jarak_km != jarak:
                self.tambah_alasan(f"jarak sungai {nama} berbeda ({_fmt(lama.jarak_km)} dan {_fmt(jarak)})")
            else:
                lama.jarak_km = jarak
        if sempadan is not None:
            lama.sempadan_m = sempadan


def _gunung_utama(teks: str) -> str | None:
    """Nama gunung yang paling sering disebut = gunung pemilik rekomendasi."""
    hitung = Counter(_norm_nama(m.group("nama")) for m in _RE_GUNUNG.finditer(teks))
    return hitung.most_common(1)[0][0] if hitung else None


def _sungai_kalimat(k: str, kp: _Kumpul) -> tuple[set[int], list[list[str]]]:
    """Kelompok sungai di kalimat + jaraknya. Kembalikan posisi angka yang sudah terpakai."""
    terpakai: set[int] = set()
    kelompok: list[list[str]] = []
    akhir = 0
    for m in _RE_SUNGAI.finditer(k):
        if m.start() < akhir:
            continue
        nama = [m.group("n1") or m.group("n2")]
        pos = m.end()
        while lanjut := _RE_SUNGAI_LANJUT.match(k, pos):
            nama.append(lanjut.group("n"))
            pos = lanjut.end()
        jarak = None
        mj = _RE_JARAK.match(k, _RE_SUNGAI_SELA.match(k, pos).end())
        if mj and (jarak := _ke_km(mj)) is not None:
            terpakai.add(mj.start())
            pos = mj.end()
        for n in nama:
            kp.tambah_sungai(n, jarak)
        kelompok.append(nama)
        akhir = pos
    return terpakai, kelompok


def _pusat_radius(k: str, m: re.Match, utama: str | None, kp: _Kumpul, km: float) -> None:
    """Tentukan pusat radius (gunung utama atau pusat lain) lalu catat."""
    sesudah = _RE_POTONG_FRASA.split(k[m.end():], maxsplit=1)[0]
    sebelum = k[:m.start()]
    if re.match(r"\s*dari\b", sesudah, re.IGNORECASE):
        frasa, frasa_dekat = sesudah, sesudah
    else:
        frasa, frasa_dekat = sebelum, re.split(r"[,;]", sebelum)[-1]

    if re.search(r"pulau\s+baru", frasa, re.IGNORECASE):
        kp.radius_lain.append(RadiusLain(km=km, pusat="pulau baru"))
        return

    gunung = [(x.group(0).strip(), _norm_nama(x.group("nama"))) for x in _RE_GUNUNG.finditer(frasa)]
    lain = {n: asli for asli, n in gunung if utama and n != utama}
    for asli in lain.values():
        kp.radius_lain.append(RadiusLain(km=km, pusat=asli))
    if lain and not any(n == utama for _, n in gunung):
        return  # radius hanya dari pusat lain: tidak digambar di koordinat gunung

    # kawah bernama di kalimat yang sama dianggap pusat radius ini
    kawah = list(dict.fromkeys(x.group("nama") for x in _RE_KAWAH.finditer(k)))
    kp.kawah_pusat.update(_norm_nama(x) for x in kawah)
    bernama = [x for x in kawah if _norm_nama(x) not in _KAWAH_UMUM]
    if len(kawah) >= 2 or re.search(r"kawah-kawah", frasa, re.IGNORECASE):
        kp.tambah_alasan("radius berlaku dari beberapa kawah; koordinat tiap kawah belum dipetakan")
    elif bernama and _norm_nama(bernama[0]) not in _KAWAH_PUSAT_GUNUNG:
        kp.tambah_alasan(f"pusat radius adalah Kawah {bernama[0]}; pastikan sama dengan koordinat gunung")

    # "radius 2 km dan 3 km sektor X dari pusat aktivitas": pusat disebut di ujung kalimat
    p = _RE_PUSAT.search(frasa_dekat) or _RE_PUSAT.search(frasa)
    if p is None and (ujung := _RE_DARI_PUSAT.search(k, m.end())):
        p = _RE_PUSAT.search(ujung.group(0))
    kp.radius.setdefault(km, re.sub(r"\s+", " ", p.group(0).lower()) if p else "tidak disebut")


def _urai_kalimat(k: str, utama: str | None, kp: _Kumpul) -> None:
    terpakai, kelompok_sungai = _sungai_kalimat(k, kp)
    ada_sektor = False
    pusat_lain_awal = len(kp.radius_lain)
    for m in _RE_JARAK.finditer(k):
        if m.start() in terpakai:
            continue
        km = _ke_km(m)
        if km is None:
            kp.tambah_alasan(f"angka '{m.group(0)}' ambigu, tidak ditebak")
            continue
        sesudah, sebelum = k[m.end():], k[:m.start()]
        setelah_radius = bool(_RE_RADIUS_SEBELUM.search(sebelum))

        # sempadan sungai: "500 meter dari tepi sungai"
        if re.match(r"\s*dari\s+tepi\s+sungai", sesudah, re.IGNORECASE):
            if kelompok_sungai:
                kp.tambah_sungai(kelompok_sungai[-1][0], sempadan=km * 1000)
            else:
                kp.tambah_alasan(f"sempadan {_fmt(km)} dari tepi sungai tanpa nama sungai")
            continue

        # sektor, arah sesudah angka ("radius N km" hanya bila "untuk sektoral")
        ms = _RE_ARAH_SESUDAH.match(sesudah)
        if ms and (not setelah_radius or re.match(r"\s*untuk\s+sektoral", sesudah, re.I)):
            kp.sektor.extend(SektorParser(arah=a, km=km) for a in _daftar_arah(ms.group("arah")))
            ada_sektor = True
            continue

        if setelah_radius:
            if re.search(r"di\s+luar\s+(?:wilayah\s+)?radius(?:\s+radial)?\s*$", sebelum, re.IGNORECASE):
                kp.radius_luar.append(km)
            else:
                _pusat_radius(k, m, utama, kp, km)
            continue

        # sektor, arah sebelum angka
        mb = _RE_ARAH_SEBELUM.search(sebelum)
        if mb:
            kp.sektor.extend(SektorParser(arah=a, km=km) for a in _daftar_arah(mb.group("arah")))
            ada_sektor = True
            continue

        # "berpotensi terlanda ... hingga jarak 17 km": jangkauan potensi, bukan batas larangan
        if _RE_JANGKAUAN_POTENSI.search(sebelum):
            kp.tambah_alasan(f"jarak {_fmt(km)} adalah jangkauan potensi, bukan batas larangan "
                             "(tidak digambar)")
            continue

        kp.tambah_alasan(f"jarak {_fmt(km)} di teks tidak terurai")

    if (re.search(r"\bsektor", k, re.IGNORECASE) and _RE_LARANGAN.search(k)
            and not ada_sektor and not kelompok_sungai and len(kp.radius_lain) == pusat_lain_awal):
        kp.tambah_alasan("larangan menyebut sektor tanpa jarak")


def parse(teks: str) -> HasilParser:
    teks = teks or ""
    kp = _Kumpul()
    utama = _gunung_utama(teks)
    for k in _kalimat_semua(teks):
        _urai_kalimat(k, utama, kp)

    for m in _RE_KAWAH.finditer(teks):
        n = _norm_nama(m.group("nama"))
        if n not in kp.kawah_pusat and n not in _KAWAH_UMUM:
            kp.tambah_alasan(f"Kawah {m.group('nama')} disebut tetapi tidak dipetakan")
    for pola, alasan in _TIDAK_TERPETAKAN:
        if pola.search(teks):
            kp.tambah_alasan(alasan)

    radius = None
    if len(kp.radius) == 1:
        radius = next(iter(kp.radius))
    elif len(kp.radius) > 1:
        kp.tambah_alasan("lebih dari satu nilai radius ("
                         + ", ".join(_fmt(r) for r in sorted(kp.radius)) + "), tidak dipilih")
    pusat = kp.radius[radius] if radius is not None else "kawah"

    radius_lain = list({(r.km, r.pusat): r for r in kp.radius_lain}.values())
    dikenal = set(kp.radius) | {r.km for r in radius_lain}
    for r in kp.radius_luar:
        if r not in dikenal:
            kp.tambah_alasan(f"'di luar radius {_fmt(r)}' tidak cocok dengan radius larangan")
    for r in radius_lain:
        kp.tambah_alasan(f"radius {_fmt(r.km)} dari {r.pusat} tidak digambar (pusat lain)")

    sektor_semua = list({(s.arah, s.km): s for s in kp.sektor}.values())
    sungai = list(kp.sungai.values())
    if sungai:
        # parser tidak tahu apakah geometri sungai tersedia; engine yang mencatat
        # apa yang benar-benar digambar dan asumsinya
        kp.tambah_alasan("alur sungai disebut, cocokkan gambar zona dengan teks: "
                         + ", ".join(s.nama for s in sungai))
    if radius is None and not sektor_semua:
        kp.tambah_alasan("tidak ada radius atau sektor yang bisa digambar")

    perlu_cek = bool(kp.alasan)
    if radius is None and not sektor_semua:
        kepercayaan = 0.0
    elif perlu_cek:
        kepercayaan = 0.5
    else:
        kepercayaan = 0.9
    return HasilParser(
        radius_km=radius,
        sektor=sektor_semua[0] if sektor_semua else None,
        sektor_semua=sektor_semua,
        sungai=sungai,
        radius_lain=radius_lain,
        pusat=pusat,
        kepercayaan=kepercayaan,
        perlu_cek=perlu_cek,
        alasan="; ".join(kp.alasan) if kp.alasan else "radius/sektor terurai penuh",
        teks_asli=teks,
    )
