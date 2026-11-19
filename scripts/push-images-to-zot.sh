#!/bin/bash
# Publish local uxpserv/uxplocal images to s1 zot.
# Default: docker save | ssh s1 → load → tag → push 127.0.0.1:2828
set -euo pipefail
HOST="${S1_HOST:-s1}"
ZOT_LOCAL="${ZOT_LOCAL:-127.0.0.1:2828}"
ZOT_PUBLIC="${ZOT_HOST:-115.230.127.131:2828}"
USER_NAME="${ZOT_USER:-lenik}"
PASS="${ZOT_PASS:-}"
IMAGES=(uxpserv:1.0 uxplocal:1.0)
MODE="${PUSH_MODE:-ssh}"   # ssh | direct

need_images() {
  local img
  for img in "${IMAGES[@]}"; do
    docker image inspect "$img" >/dev/null
  done
}

resolve_pass() {
  if [[ -n "$PASS" ]]; then
    return 0
  fi
  PASS=$(ssh -o BatchMode=yes "$HOST" \
    "sed -n 's/.*lenik.*| \`\\([^\\\`]*\\)\`.*/\\1/p' /home/instance/repooci_zot/README.md | head -1")
  if [[ -z "$PASS" ]]; then
    echo "set ZOT_PASS" >&2
    exit 1
  fi
}

push_via_ssh() {
  need_images
  resolve_pass
  # login once on s1
  ssh -o BatchMode=yes "$HOST" "echo '$PASS' | docker login '$ZOT_LOCAL' -u '$USER_NAME' --password-stdin"
  local img name tag remote
  for img in "${IMAGES[@]}"; do
    name="${img%%:*}"
    tag="${img##*:}"
    remote="$ZOT_LOCAL/$name:$tag"
    echo "→ $HOST load+push $remote"
    docker save "$img" | ssh -o BatchMode=yes "$HOST" \
      "docker load && docker tag '$img' '$remote' && docker push '$remote'"
  done
  echo "published:"
  for img in "${IMAGES[@]}"; do
    echo "  $ZOT_PUBLIC/$img"
    echo "  $ZOT_LOCAL/$img  # on s1"
  done
}

push_direct() {
  need_images
  resolve_pass
  echo "$PASS" | docker login "$ZOT_PUBLIC" -u "$USER_NAME" --password-stdin
  local img name tag remote
  for img in "${IMAGES[@]}"; do
    name="${img%%:*}"
    tag="${img##*:}"
    remote="$ZOT_PUBLIC/$name:$tag"
    echo "→ $remote"
    docker tag "$img" "$remote"
    docker push "$remote"
  done
}

case "$MODE" in
  ssh) push_via_ssh ;;
  direct) push_direct ;;
  *) echo "PUSH_MODE=ssh|direct" >&2; exit 1 ;;
esac
