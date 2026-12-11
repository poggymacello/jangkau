"""Bandingkan lokasi zona sekarang dengan zona sebelumnya (gunung sama)."""
from __future__ import annotations

from dataclasses import dataclass, field

from app.engine.irisan import LokasiZona, irisan
from app.models import Gunung, Zona


@dataclass
class HasilDiff:
    baru: list[LokasiZona] = field(default_factory=list)
    tetap: list[LokasiZona] = field(default_factory=list)
    keluar: list[LokasiZona] = field(default_factory=list)   # dari zona sebelumnya
    zona_sebelumnya_id: str | None = None


def hitung_diff(sekarang: list[LokasiZona], sebelumnya: list[LokasiZona] | None,
                zona_sebelumnya_id: str | None = None) -> HasilDiff:
    """Tanpa zona sebelumnya: semua lokasi dianggap baru."""
    if sebelumnya is None:
        return HasilDiff(baru=list(sekarang))
    id_lama = {x.lokasi.id for x in sebelumnya}
    id_baru = {x.lokasi.id for x in sekarang}
    return HasilDiff(
        baru=[x for x in sekarang if x.lokasi.id not in id_lama],
        tetap=[x for x in sekarang if x.lokasi.id in id_lama],
        keluar=[x for x in sebelumnya if x.lokasi.id not in id_baru],
        zona_sebelumnya_id=zona_sebelumnya_id,
    )


def diff_zona(zona: Zona, g: Gunung, zona_lama: Zona | None) -> HasilDiff:
    sekarang = irisan(zona, g)
    if zona_lama is None:
        return hitung_diff(sekarang, None)
    return hitung_diff(sekarang, irisan(zona_lama, g), zona_lama.id)
