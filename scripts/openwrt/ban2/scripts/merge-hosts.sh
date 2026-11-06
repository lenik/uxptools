#!/bin/sh
# Merge ssfail host lines into /etc/hosts without duplicating names.
# Usage: merge-hosts.sh /path/to/hosts.ssfail
set -eu
FRAG="${1:?fragment}"
HOSTS="${HOSTS_FILE:-/etc/hosts}"

[ -f "$FRAG" ] || { echo "missing $FRAG" >&2; exit 1; }
[ -f "$HOSTS" ] || touch "$HOSTS"

tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

# Collect names to replace from fragment
: >"$tmpdir/names"
while read -r line || [ -n "${line:-}" ]; do
	case "$line" in ''|\#*) continue ;; esac
	set -- $line
	addr=$1
	shift
	[ $# -ge 1 ] || continue
	for name; do
		echo "$name" >>"$tmpdir/names"
	done
	echo "$addr $*" >>"$tmpdir/add"
done <"$FRAG"

# Filter out lines that mention any of those names
if [ -s "$tmpdir/names" ]; then
	grep -v -F -f "$tmpdir/names" "$HOSTS" >"$tmpdir/hosts" || true
	# grep -F -f matches substrings — tighten: rebuild with awk
	awk '
		BEGIN {
			while ((getline n < NFILE) > 0) { gsub(/^[ \t]+|[ \t]+$/, "", n); if (n != "") drop[n] = 1 }
		}
		{
			line = $0
			sub(/#.*/, "", line)
			n = split(line, a, /[ \t]+/)
			if (n < 2) { print; next }
			hit = 0
			for (i = 2; i <= n; i++) if (a[i] in drop) hit = 1
			if (!hit) print
		}
	' NFILE="$tmpdir/names" "$HOSTS" >"$tmpdir/hosts"
	cp "$tmpdir/hosts" "$HOSTS"
fi

if [ -f "$tmpdir/add" ]; then
	while read -r addr names; do
		[ -n "$addr" ] || continue
		printf '%s\t%s\n' "$addr" "$names" >>"$HOSTS"
		echo "hosts: $addr $names"
	done <"$tmpdir/add"
fi
