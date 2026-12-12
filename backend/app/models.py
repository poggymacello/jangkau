"""Kontrak data bersama (PRD §7, MEGA_PROMPT §3). Ubah hanya lewat kesepakatan tim.

Geometri disimpan sebagai GeoJSON dict (EPSG:4326, urutan [lon, lat]).
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

DISCLAIMER = "Bukan kanal peringatan resmi PVMBG. Ikuti arahan resmi PVMBG dan BPBD setempat."
SUMBER = "MAGMA Indonesia, PVMBG"

JenisKejadian = Literal["VAR", "VEN", "VONA", "STATUS"]
JenisLokasi = Literal["desa", "sekolah", "faskes", "jalur", "pos", "pelabuhan", "tambang", "wisata"]
StatusPaket = Literal["baru", "tetap", "keluar"]


class Atribusi(BaseModel):
    """Wajib ada di setiap respons yang memuat informasi bencana."""
    sumber: str = SUMBER
    waktu_terbit: Optional[datetime] = None   # waktu terbit laporan resmi
    diambil_pada: Optional[datetime] = None   # waktu Jangkau mengambil dari API
    url_resmi: Optional[str] = None           # tautan laporan di magma.esdm.go.id
    disclaimer: str = DISCLAIMER


class Gunung(BaseModel):
    kode: str                 # ga_code, mis. "LWK"
    nama: str
    lat: float
    lon: float
    elevasi: Optional[float] = None
    level: Optional[int] = None          # 1..4, persis dari API
    status_teks: Optional[str] = None    # mis. "Level III (Siaga)", persis dari API
    level_berlaku: Optional[str] = None  # tanggal level berlaku (Y-m-d)


class Kejadian(BaseModel):
    id: str                   # "{jenis}:{kode}:{nomor}" (stabil, untuk deteksi baru)
    jenis: JenisKejadian
    kode_gunung: str
    waktu_terbit: datetime
    nomor: str                # noticenumber VAR / uuid VEN / notice VONA
    level_teks: Optional[str] = None
    teks_rekomendasi: Optional[str] = None   # VERBATIM dari API
    teks_ringkas: Optional[str] = None       # deskripsi visual/VONA verbatim
    url_resmi: Optional[str] = None
    mentah_json: dict[str, Any] = Field(default_factory=dict)
    diambil_pada: datetime


class SektorParser(BaseModel):
    arah: str                 # mis. "tenggara" atau rentang "barat daya - barat laut"
    km: float


class SungaiParser(BaseModel):
    """Alur sungai yang disebut rekomendasi.

    Engine menggambar koridornya hanya bila jarak_km/sempadan_m disebut dan
    data/sungai/{KODE}.geojson punya geometrinya; selain itu hanya teks.
    """
    nama: str                 # mis. "Besuk Kobokan", "Boyong" (tanpa awalan "Sungai"/"S.")
    jarak_km: Optional[float] = None    # "sejauh 13 km dari puncak"; None bila tidak disebut
    sempadan_m: Optional[float] = None  # "500 meter dari tepi sungai"


class RadiusLain(BaseModel):
    """Radius dari pusat selain koordinat gunung (pulau baru, gunung lain). Tidak digambar."""
    km: float
    pusat: str                # mis. "pulau baru", "G. Barujari"


class HasilParser(BaseModel):
    """Format keluaran parser rekomendasi (MEGA_PROMPT §3). Diisi modul parser (tim data).

    Perluasan aditif (Des 2026): `sektor_semua`, `sungai`, `radius_lain`. Field lama
    tetap: `sektor` = sektor pertama dari `sektor_semua` agar kode lama tetap jalan.
    """
    radius_km: Optional[float] = None
    sektor: Optional[SektorParser] = None
    pusat: str = "kawah"
    kepercayaan: float = 0.0  # 0..1
    perlu_cek: bool = True
    alasan: str = ""
    teks_asli: str
    sektor_semua: list[SektorParser] = Field(default_factory=list)
    sungai: list[SungaiParser] = Field(default_factory=list)
    radius_lain: list[RadiusLain] = Field(default_factory=list)


class Zona(BaseModel):
    id: str
    kejadian_id: str          # kejadian yang menjadi sumber rekomendasi
    kode_gunung: str
    geom: dict[str, Any]      # GeoJSON geometry
    radius_km: Optional[float] = None
    sektor: Optional[SektorParser] = None
    sektor_semua: list[SektorParser] = Field(default_factory=list)   # aditif: semua sektor yakin
    sungai: list[SungaiParser] = Field(default_factory=list)         # aditif: koridor bila ada data sungai
    alasan_cek: str = ""      # aditif: alasan perlu_cek dari parser/engine
    perlu_cek: bool = True
    disetujui_oleh: Optional[str] = None
    label: str                # "Berdasarkan rekomendasi PVMBG no. {nomor}" — JANGAN "KRB", JANGAN "aman"
    teks_asli: str
    dibuat_pada: datetime


class Lokasi(BaseModel):
    id: str
    jenis: JenisLokasi
    nama: str
    geom: dict[str, Any]
    sumber: str               # mis. "OSM (ODbL)", "COD-AB (CC BY-IGO)"
    kode_desa: Optional[str] = None
    penduduk: Optional[int] = None   # hanya untuk desa, dari data pra-hitung bersumber


class Paket(BaseModel):
    id: str
    zona_id: str
    lokasi_id: str
    kejadian_id: str          # kejadian pemicu (bisa VEN/VONA walau zona tetap)
    status: StatusPaket
    jarak_km: Optional[float] = None   # jarak lokasi ke pusat erupsi
    dibuat_pada: datetime


class Konfirmasi(BaseModel):
    id: str
    paket_id: str
    token_hash: str           # sha256 token; token mentah hanya ada di tautan
    dikirim_pada: datetime
    diterima_pada: Optional[datetime] = None
    kedaluwarsa: datetime


class KutipanResmi(BaseModel):
    """Kutipan resmi bertanggal (PRD F10), diisi operator dari rilis/laporan resmi.

    Teks disalin VERBATIM, tidak ditulis ulang. Sumber dan tautan wajib.
    """
    id: str
    kode_gunung: str
    teks: str
    sumber_nama: str          # mis. "Badan Geologi, siaran pers"
    sumber_url: str           # https
    terbit_pada: datetime     # waktu rilis resmi
    dibuat_oleh: str          # nama operator
    dibuat_pada: datetime
    ditarik_pada: Optional[datetime] = None


class Langganan(BaseModel):
    """Langganan Web Push penanggung jawab lokasi. Tidak menyimpan data pribadi."""
    id: str                   # sha256(endpoint)[:32]
    lokasi_id: str
    endpoint: str
    p256dh: str
    auth: str
    dibuat_pada: datetime
