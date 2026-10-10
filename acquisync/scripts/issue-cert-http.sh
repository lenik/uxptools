#!/bin/bash
# Issue LE cert via HTTP-01 once DNS A for acquisync.com/www/ww points to this host.
set -euo pipefail
SUDO_PASS="${SUDO_PASS:-nono;onon}"
WEBROOT=/home/instance/acquisync.1/web
run_sudo() { echo "$SUDO_PASS" | sudo -S -p '' "$@"; }

mkdir -p "$WEBROOT/.well-known/acme-challenge"
run_sudo certbot certonly --webroot -w "$WEBROOT" \
  --agree-tos --non-interactive --email hostmaster@bodz.net \
  --cert-name acquisync.com --expand \
  -d acquisync.com -d www.acquisync.com -d ww.acquisync.com

# Publish into nginx.1 vhost ssl + cert.1 data (best-effort)
live=/etc/letsencrypt/live/acquisync.com
dst=/home/instance/nginx.1/vhost/acquisync/ssl
run_sudo cp -L "$live/fullchain.pem" "$dst/cert.pem"
run_sudo cp -L "$live/privkey.pem" "$dst/privkey.pem"
run_sudo chown lenik:dev "$dst/cert.pem" "$dst/privkey.pem"
run_sudo chmod 644 "$dst/cert.pem"
run_sudo chmod 640 "$dst/privkey.pem"
cd /home/instance/nginx.1 && make reload
echo "acquisync.com cert installed"
