#!/usr/bin/env bash
# Pasang atau perbarui Jangkau di Ubuntu 24.04. Aman dijalankan berulang (idempoten).
#
#   sudo JANGKAU_DOMAIN=jangkau.contoh.id bash deploy/setup.sh
#
# Variabel (opsional kecuali JANGKAU_DOMAIN):
#   JANGKAU_DOMAIN   domain yang A record-nya sudah mengarah ke IP server ini (wajib)
#   JANGKAU_REPO     URL git repo (bawaan: https://github.com/poggymacello/jangkau.git)
#   JANGKAU_BRANCH   branch yang dipasang (bawaan: main)
#   JANGKAU_DIST     folder build dasbor yang sudah diunggah (mis. /tmp/dist). Bila kosong dan
#                    Node >= 20 tersedia, dasbor dibangun di server; bila tidak, langkah dilewati.
#
# Yang TIDAK dilakukan skrip ini: mengisi rahasia. /etc/jangkau/jangkau.env dibuat dari templat
# sekali saja dan diisi manual (lihat docs/DEPLOY.md bagian 4).
set -euo pipefail

DOMAIN="${JANGKAU_DOMAIN:-}"
REPO="${JANGKAU_REPO:-https://github.com/poggymacello/jangkau.git}"
BRANCH="${JANGKAU_BRANCH:-main}"
DIST="${JANGKAU_DIST:-}"
APP=/opt/jangkau
ENV_DIR=/etc/jangkau
ENV_FILE="$ENV_DIR/jangkau.env"
SVC_USER=jangkau

log() { printf '\n==> %s\n' "$*"; }
gagal() { printf 'GAGAL: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || gagal "jalankan dengan sudo"
[ -n "$DOMAIN" ] || gagal "isi JANGKAU_DOMAIN, mis. sudo JANGKAU_DOMAIN=jangkau.contoh.id bash deploy/setup.sh"
case "$DOMAIN" in
  *[!A-Za-z0-9.-]*) gagal "JANGKAU_DOMAIN hanya boleh huruf, angka, titik, dan tanda minus" ;;
esac
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  [ "${VERSION_ID:-}" = "24.04" ] || echo "Peringatan: diuji di Ubuntu 24.04, ini ${PRETTY_NAME:-?}"
fi

# ---------- 1. Paket ----------
log "Paket sistem"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q git python3 python3-venv python3-pip sqlite3 ufw curl gnupg \
  debian-keyring debian-archive-keyring apt-transport-https

if ! command -v caddy >/dev/null 2>&1; then
  log "Caddy dari repo resmi (cloudsmith)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -y -q caddy
fi

# ---------- 2. User layanan ----------
log "User $SVC_USER"
if ! id "$SVC_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$APP" --no-create-home --shell /usr/sbin/nologin "$SVC_USER"
fi

# ---------- 3. Kode ----------
# Kode dimiliki root (layanan hanya bisa membaca). Hanya .cache yang bisa ditulis layanan.
log "Kode di $APP ($BRANCH)"
if [ -d "$APP/.git" ]; then
  git -C "$APP" fetch --quiet origin "$BRANCH"
  git -C "$APP" checkout --quiet "$BRANCH"
  git -C "$APP" reset --quiet --hard "origin/$BRANCH"
else
  git clone --quiet --branch "$BRANCH" "$REPO" "$APP"
fi
chmod 755 "$APP"
install -d -o "$SVC_USER" -g "$SVC_USER" -m 700 "$APP/.cache"
echo "Commit terpasang: $(git -C "$APP" rev-parse --short HEAD)"

# ---------- 4. Python venv ----------
log "Virtualenv backend"
[ -x "$APP/.venv/bin/python" ] || python3 -m venv "$APP/.venv"
"$APP/.venv/bin/pip" install --quiet --upgrade pip
"$APP/.venv/bin/pip" install --quiet -r "$APP/backend/requirements.txt"

# ---------- 5. Dasbor ----------
log "Build dasbor"
DASBOR="$APP/web/dashboard"
if [ -n "$DIST" ]; then
  [ -f "$DIST/index.html" ] || gagal "$DIST/index.html tidak ada; unggah isi web/dashboard/dist"
  if [ -d "$DASBOR/dist" ]; then
    rm -rf "$DASBOR/dist.lama"
    mv "$DASBOR/dist" "$DASBOR/dist.lama"   # untuk rollback (DEPLOY.md bagian 12)
  fi
  cp -r "$DIST" "$DASBOR/dist"
  echo "Dasbor disalin dari $DIST"
elif command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then
  (cd "$DASBOR" && corepack enable && pnpm install --frozen-lockfile && pnpm build)
else
  echo "Dilewati: tidak ada JANGKAU_DIST dan Node >= 20. Bangun di laptop lalu unggah (DEPLOY.md bagian 3)."
fi
if [ -d "$DASBOR/dist" ]; then
  chmod -R a+rX "$DASBOR/dist"
fi

# ---------- 6. Env (rahasia) ----------
log "Berkas env $ENV_FILE"
install -d -o root -g root -m 700 "$ENV_DIR"
if [ ! -f "$ENV_FILE" ]; then
  install -o root -g root -m 600 "$APP/deploy/jangkau.env.example" "$ENV_FILE"
  sed -i "s#https://jangkau.example.com#https://$DOMAIN#" "$ENV_FILE"
  echo "Dibuat dari templat. ISI rahasianya: sudo nano $ENV_FILE"
else
  chown root:root "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Sudah ada, tidak ditimpa."
fi

# ---------- 7. systemd ----------
log "Unit systemd"
install -m 644 "$APP/deploy/jangkau.service" /etc/systemd/system/jangkau.service
install -m 644 "$APP/deploy/jangkau-cadangan.service" /etc/systemd/system/jangkau-cadangan.service
install -m 644 "$APP/deploy/jangkau-cadangan.timer" /etc/systemd/system/jangkau-cadangan.timer
install -d -m 755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/jangkau.conf <<'EOF'
# Batas ukuran journal (log uvicorn dan Caddy) agar disk VPS kecil tidak penuh.
[Journal]
SystemMaxUse=200M
MaxRetentionSec=14day
EOF
systemctl restart systemd-journald
systemctl daemon-reload
systemctl enable --quiet jangkau.service jangkau-cadangan.timer
systemctl restart jangkau.service
systemctl start jangkau-cadangan.timer

# ---------- 8. Caddy ----------
log "Caddy untuk $DOMAIN"
sed "s/jangkau\.example\.com/$DOMAIN/" "$APP/deploy/Caddyfile" > /etc/caddy/Caddyfile.baru
caddy validate --config /etc/caddy/Caddyfile.baru --adapter caddyfile
if [ -f /etc/caddy/Caddyfile ] && ! cmp -s /etc/caddy/Caddyfile /etc/caddy/Caddyfile.baru; then
  cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.lama
fi
mv /etc/caddy/Caddyfile.baru /etc/caddy/Caddyfile
systemctl enable --quiet caddy
systemctl reload-or-restart caddy

# ---------- 9. Firewall ----------
log "ufw: 22, 80, 443"
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null   # HTTP/3
ufw --force enable >/dev/null
ufw status

# ---------- 10. Ringkasan ----------
log "Selesai"
sehat=0
for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8000/api/health; then sehat=1; echo; break; fi
  sleep 1
done
[ "$sehat" -eq 1 ] || echo "Backend belum menjawab. Cek: journalctl -u jangkau -n 50"
echo "Mode: $(grep -E '^JANGKAU_MODE=' "$ENV_FILE" | cut -d= -f2)"
echo "Buka https://$DOMAIN setelah DNS mengarah ke server ini."
