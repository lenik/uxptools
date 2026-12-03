#!/usr/bin/env bash
# Build libxray.a for iOS or macOS (requires Xcode / osxcross when cross-compiling).
set -euo pipefail
TARGET="${1:?ios|macos}"
PREFIX="${2:?prefix}"
VER="${3:-v25.9.11}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
MOBILE="$ROOT/port/xray-core/mobile"

mkdir -p "$PREFIX/lib" "$PREFIX/include"
cp -f "$MOBILE/xray.h" "$PREFIX/include/xray.h"

case "$TARGET" in
  ios)
    if ! command -v xcrun >/dev/null 2>&1; then
      echo "xcrun not found — staging header only for iOS (build on macOS)" >&2
      echo "libxray.a not built; pin $VER" > "$PREFIX/lib/README.txt"
      exit 0
    fi
    SDK="$(xcrun --sdk iphoneos --show-sdk-path)"
    echo "→ ios arm64"
    (
      cd "$MOBILE"
      export CGO_ENABLED=1 GOOS=ios GOARCH=arm64
      export CC="$(xcrun --sdk iphoneos -f clang)"
      export CGO_CFLAGS="-isysroot $SDK -arch arm64 -miphoneos-version-min=15.0"
      export CGO_LDFLAGS="-isysroot $SDK -arch arm64"
      go build -buildmode=c-archive -o "$PREFIX/lib/libxray.a" ./
    )
    ;;
  macos)
    if [[ "$(uname -s)" != "Darwin" ]] && ! command -v o64-clang >/dev/null 2>&1; then
      echo "macOS toolchain not available — staging header only" >&2
      echo "libxray.a not built; pin $VER" > "$PREFIX/lib/README.txt"
      exit 0
    fi
    echo "→ macos"
    (
      cd "$MOBILE"
      export CGO_ENABLED=1
      if [[ "$(uname -s)" == "Darwin" ]]; then
        export GOOS=darwin
        go build -buildmode=c-archive -o "$PREFIX/lib/libxray.a" ./
      else
        echo "cross macOS build not configured" >&2
        exit 0
      fi
    )
    ;;
  *)
    echo "usage: build-apple.sh ios|macos PREFIX [VER]" >&2
    exit 2
    ;;
esac
echo "installed under $PREFIX (Xray $VER)"
