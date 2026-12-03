#!/usr/bin/env bash
# Build libxray.so for Android (arm64-v8a + armeabi-v7a when NDK present).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
PREFIX="${1:?prefix}"
VER="${2:-v25.9.11}"
MOBILE="$ROOT/port/xray-core/mobile"
NDK="${ANDROID_NDK_HOME:-${ANDROID_NDK:-}}"

mkdir -p "$PREFIX/lib" "$PREFIX/include"
cp -f "$MOBILE/xray.h" "$PREFIX/include/xray.h"

if [[ -z "$NDK" || ! -d "$NDK" ]]; then
  echo "ANDROID_NDK_HOME not set — staging header only; .so build skipped" >&2
  echo "Set ANDROID_NDK_HOME and re-run: make -C port/xray-core android" >&2
  # Placeholder so PREFIX is usable for app scaffolding
  mkdir -p "$PREFIX/lib/arm64-v8a"
  echo "libxray.so not built (need NDK); version pin $VER" > "$PREFIX/lib/README.txt"
  exit 0
fi

API="${ANDROID_API:-24}"
TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64"
if [[ ! -d "$TOOLCHAIN" ]]; then
  TOOLCHAIN="$(echo "$NDK"/toolchains/llvm/prebuilt/*)"
fi

build_abi() {
  local abi="$1" goarch="$2" triple="$3"
  local outdir="$PREFIX/lib/$abi"
  mkdir -p "$outdir"
  local CC="$TOOLCHAIN/bin/${triple}${API}-clang"
  local CXX="$TOOLCHAIN/bin/${triple}${API}-clang++"
  [[ -x "$CC" ]] || { echo "missing $CC" >&2; return 1; }
  echo "→ android $abi ($goarch)"
  (
    cd "$MOBILE"
    export CGO_ENABLED=1 GOOS=android GOARCH="$goarch"
    export CC CXX
    go build -buildmode=c-shared -o "$outdir/libxray.so" ./
  )
}

build_abi arm64-v8a arm64 aarch64-linux-android
build_abi armeabi-v7a arm armv7a-linux-androideabi || true
echo "installed libxray under $PREFIX/lib (Xray $VER)"
