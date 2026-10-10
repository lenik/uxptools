#!/bin/bash
# Install acquisync.com zone into kr1 PowerDNS. Run on kr1.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
DB="${PDNS_DB:-/home/instance/pdns.1/data/pdns.sqlite3}"
SUDO_PASS="${SUDO_PASS:-nono;onon}"
CTRL="${PDNS_CTRL:-/home/instance/pdns.1/run/pdns.controlsocket}"

run_sudo() { echo "$SUDO_PASS" | sudo -S -p '' "$@"; }

# stdin of sudo must be the password; feed SQL via bash -c redirect
run_sudo bash -c "sqlite3 '$DB' < '$ROOT/acquisync-zone.sql'"

run_sudo pdns_control --socket-dir=/home/instance/pdns.1/run rediscover 2>/dev/null || true
run_sudo pdns_control --socket-dir=/home/instance/pdns.1/run reload 2>/dev/null || true
# alternate socket path
if [[ -S "$CTRL" ]]; then
    run_sudo pdns_control --socket-dir="$(dirname "$CTRL")" reload 2>/dev/null || true
fi

echo "=== domains ==="
run_sudo sqlite3 "$DB" "select id,name,type from domains where name='acquisync.com';"
echo "=== records ==="
run_sudo sqlite3 "$DB" "select name,type,content from records where domain_id=(select id from domains where name='acquisync.com');"
echo "=== dig @127.0.0.1 ==="
dig @127.0.0.1 acquisync.com A +short
dig @127.0.0.1 www.acquisync.com A +short
dig @127.0.0.1 ww.acquisync.com A +short
dig @127.0.0.1 acquisync.com NS +short
