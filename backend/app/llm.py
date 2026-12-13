"""Klien model bahasa untuk draf narasi laporan. Opsional: tanpa konfigurasi, laporan tetap dibuat dari templat.

Memakai format OpenAI Chat Completions, format yang juga dipakai server open source yang dijalankan
sendiri (llama.cpp `llama-server`, Ollama, vLLM). Model default tim: Qwen3.8-27B (Apache 2.0).
Pindah server cukup lewat env: LLM_BASE_URL, LLM_MODEL, LLM_API_KEY (kosong untuk server lokal).
Kunci hanya dibaca dari env di backend dan tidak pernah dikirim ke peramban atau ditulis ke log.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from datetime import UTC, datetime

import httpx

log = logging.getLogger(__name__)

# Diisi tes dengan httpx.MockTransport; None = jaringan sungguhan
_TRANSPORT: httpx.BaseTransport | None = None

_THINK = re.compile(r"<think>.*?</think>", re.S | re.I)

_kunci = threading.Lock()
_jatah: dict = {"hari": None, "n": 0}


class LLMTidakAktif(RuntimeError):
    """LLM_BASE_URL atau LLM_MODEL belum diisi."""


class LLMGagal(RuntimeError):
    """Server model tidak terhubung, menolak, atau jawabannya tidak bisa dipakai."""


def aktif() -> bool:
    return bool(os.getenv("LLM_BASE_URL", "").strip() and os.getenv("LLM_MODEL", "").strip())


def nama_model() -> str:
    return os.getenv("LLM_MODEL", "").strip()


def reset_jatah() -> None:
    with _kunci:
        _jatah.update(hari=None, n=0)


def _ambil_jatah() -> None:
    """Batas harian permintaan ke model (hari UTC), supaya endpoint publik tidak menghabiskan kuota."""
    batas = int(os.getenv("LLM_BATAS_HARIAN", "300"))
    hari = datetime.now(UTC).date()
    with _kunci:
        if _jatah["hari"] != hari:
            _jatah.update(hari=hari, n=0)
        if _jatah["n"] >= batas:
            raise LLMGagal("jatah harian narasi habis")
        _jatah["n"] += 1


def tulis(sistem: str, pengguna: str, maks_token: int = 3000) -> str:
    """Satu permintaan chat completion. Mengembalikan teks jawaban tanpa blok <think>."""
    if not aktif():
        raise LLMTidakAktif("LLM_BASE_URL/LLM_MODEL belum diisi")
    _ambil_jatah()
    url = os.environ["LLM_BASE_URL"].strip().rstrip("/") + "/chat/completions"
    kepala = {"Content-Type": "application/json"}
    kunci = os.getenv("LLM_API_KEY", "").strip()
    if kunci:
        kepala["Authorization"] = f"Bearer {kunci}"
    badan = {
        "model": nama_model(),
        "messages": [{"role": "system", "content": sistem}, {"role": "user", "content": pengguna}],
        "temperature": 0.2,
        "max_tokens": maks_token,
    }
    # Model penalaran (Qwen3.x): batasi penalaran supaya token tidak habis sebelum jawaban.
    # Kosongkan untuk server yang tidak mengenal parameter ini.
    penalaran = os.getenv("LLM_REASONING_EFFORT", "").strip()
    if penalaran:
        badan["reasoning_effort"] = penalaran
    batas_waktu = float(os.getenv("LLM_TIMEOUT", "60"))
    try:
        with httpx.Client(timeout=batas_waktu, transport=_TRANSPORT) as klien:
            r = klien.post(url, json=badan, headers=kepala)
    except httpx.HTTPError as e:
        log.warning("server model tidak terhubung: %s", type(e).__name__)
        raise LLMGagal("server model tidak terhubung") from e
    if r.status_code != 200:
        log.warning("server model menjawab status %s", r.status_code)
        raise LLMGagal(f"server model menjawab status {r.status_code}")
    try:
        teks = r.json()["choices"][0]["message"]["content"] or ""
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise LLMGagal("format jawaban server model tidak dikenal") from e
    teks = _THINK.sub("", teks).strip()
    if not teks:
        raise LLMGagal("jawaban server model kosong")
    return teks
