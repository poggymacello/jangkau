"""Pemeriksaan ringan berkas deploy/: ada, tanpa rahasia, dan pengaturan penting tidak hilang."""
from __future__ import annotations

import json
import re

import pytest

from app import config

ROOT = config.ROOT
DEPLOY = ROOT / "deploy"
RAHASIA = ("MAGMA_APP_ID", "MAGMA_SECRET_KEY", "VAPID_PRIVATE_KEY", "NTFY_TOKEN", "OPERATOR_AKUN")


def _baca(path):
    return path.read_text(encoding="utf-8")


@pytest.mark.parametrize("nama", ["Caddyfile", "jangkau.service", "jangkau.env.example", "setup.sh",
                                  "jangkau-cadangan.service", "jangkau-cadangan.timer"])
def test_berkas_deploy_ada(nama):
    assert (DEPLOY / nama).is_file()
    assert "\r\n" not in _baca(DEPLOY / nama), f"{nama} harus LF (dijalankan di Linux)"


def test_dokumen_deploy_ada():
    assert (ROOT / "docs" / "DEPLOY.md").is_file()


def test_caddyfile_satu_origin():
    teks = _baca(DEPLOY / "Caddyfile")
    assert "handle /api/*" in teks and "reverse_proxy 127.0.0.1:8000" in teks
    assert "header_up X-Forwarded-Proto {scheme}" in teks
    assert "try_files {path} /index.html" in teks
    assert "/opt/jangkau/web/dashboard/dist" in teks
    assert "Strict-Transport-Security" in teks
    assert not re.search(r"^\s*log\b", teks, re.MULTILINE), "access log akan mencatat token lembar"


def test_unit_systemd():
    teks = _baca(DEPLOY / "jangkau.service")
    assert re.search(r"^User=jangkau$", teks, re.MULTILINE)
    assert "EnvironmentFile=/etc/jangkau/jangkau.env" in teks
    assert "--proxy-headers --forwarded-allow-ips 127.0.0.1" in teks
    assert "--host 127.0.0.1" in teks and "--workers" not in teks
    for kunci in ("NoNewPrivileges=true", "ProtectSystem=strict", "ReadWritePaths=/opt/jangkau/.cache",
                  "PrivateTmp=true", "ProtectHome=true"):
        assert kunci in teks


def test_env_deploy_tanpa_rahasia():
    teks = _baca(DEPLOY / "jangkau.env.example")
    baris = teks.splitlines()
    for kunci in RAHASIA:
        idx = [i for i, b in enumerate(baris) if b.startswith(f"{kunci}=")]
        assert len(idx) == 1, f"{kunci} harus ada tepat sekali"
        assert baris[idx[0]] == f"{kunci}=", f"{kunci} harus kosong"
    # Kunci kosong harus diikuti baris kosong atau komentar (aturan generic-api-key gitleaks
    # pernah membaca baris berikutnya sebagai nilai).
    for i, b in enumerate(baris):
        if re.fullmatch(r"[A-Z0-9_]+=", b) and i + 1 < len(baris):
            berikut = baris[i + 1].strip()
            assert berikut == "" or berikut.startswith("#"), f"baris setelah {b} harus kosong/komentar"
    # replay sebagai bawaan: live dinyalakan sadar, hanya di server
    assert re.search(r"^JANGKAU_MODE=replay$", teks, re.MULTILINE)


def test_setup_sh_tidak_menimpa_env():
    teks = _baca(DEPLOY / "setup.sh")
    assert teks.startswith("#!/usr/bin/env bash")
    assert "set -euo pipefail" in teks
    assert 'if [ ! -f "$ENV_FILE" ]' in teks
    assert "-m 600" in teks


def test_vercel_rewrite_api_sebelum_spa():
    data = json.loads(_baca(ROOT / "web" / "dashboard" / "vercel.json"))
    rw = data["rewrites"]
    assert rw[0]["source"] == "/api/:path*"
    assert rw[0]["destination"].startswith("https://") and rw[0]["destination"].endswith("/api/:path*")
    assert rw[-1] == {"source": "/(.*)", "destination": "/index.html"}
