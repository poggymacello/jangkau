"""Notifikasi ke penanggung jawab lokasi saat operator mengirim lembar (PRD F12).

Dua jalur, keduanya open source dan bisa berdiri sendiri:
- Web Push (VAPID, RFC 8030/8292) lewat `pywebpush`. Isi pesan terenkripsi ujung ke ujung,
  jadi tautan lembar bertoken boleh ikut di dalamnya.
- ntfy (HTTP POST ke server ntfy, bisa self-host). Topik ntfy dapat dibaca siapa saja yang
  tahu namanya, jadi tautan bertoken HANYA ikut bila server memakai kontrol akses
  (NTFY_TOKEN diisi). Tanpa itu, pesan ntfy hanya berisi pemberitahuan + halaman info publik.

Semua konfigurasi dibaca dari env saat dipakai. Tanpa konfigurasi, jalur itu nonaktif
dan pengiriman lembar tetap berjalan (operator tetap bisa menyalin tautan ke WA).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field

from app import store
from app.notify import ntfy, webpush

log = logging.getLogger(__name__)


@dataclass
class ItemPemberitahuan:
    lokasi_id: str
    lokasi_nama: str
    gunung_nama: str
    tautan: str               # "/l/{token}" (relatif)
    ulang: bool = False       # operator mengirim ulang lembar yang sama


@dataclass
class Ringkasan:
    webpush_terkirim: int = 0
    webpush_gagal: int = 0
    webpush_dihapus: int = 0
    ntfy_terkirim: int = 0
    ntfy_gagal: int = 0
    catatan: list[str] = field(default_factory=list)


def judul(item: ItemPemberitahuan) -> str:
    if item.ulang:
        return f"{item.gunung_nama}: lembar untuk {item.lokasi_nama} dikirim ulang"
    return f"{item.gunung_nama}: lembar baru untuk {item.lokasi_nama}"


ISI = "Buka lembar untuk membaca rekomendasi resmi PVMBG, lalu tekan Diterima."


def beri_tahu(daftar: list[ItemPemberitahuan]) -> Ringkasan:
    """Dijalankan di latar belakang setelah respons /paket/kirim. Tidak pernah melempar galat."""
    r = Ringkasan()
    for item in daftar:
        if webpush.aktif():
            for lg in store.langganan_lokasi(item.lokasi_id):
                hasil = webpush.kirim(lg, {"judul": judul(item), "isi": ISI, "tautan": item.tautan})
                if hasil == "ok":
                    r.webpush_terkirim += 1
                elif hasil == "kedaluwarsa":
                    store.hapus_langganan(lg.id)
                    r.webpush_dihapus += 1
                else:
                    r.webpush_gagal += 1
        if ntfy.aktif():
            if ntfy.kirim(item.lokasi_id, judul(item), ISI, item.tautan):
                r.ntfy_terkirim += 1
            else:
                r.ntfy_gagal += 1
    log.info("Notifikasi: %s", r)
    return r
