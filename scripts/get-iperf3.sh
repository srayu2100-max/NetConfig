#!/usr/bin/env bash
# Puts iperf3 (BSD licence, by ESnet) in vendor/iperf3/, so the installer carries it for the WiFi speed test
# (package.json build.extraResources copies the folder into the app's resources/iperf3/; electron/nettools.js finds it).
#   Built here from ESnet's source release, checked against its published SHA-256, without OpenSSL, as a universal
#   program (Intel and Apple silicon).
# Run on a Mac: `npm run iperf3`, then `npm run dist:mac`.
set -euo pipefail
VER="3.22"
SHA="1c0d0fb02c52626111d6e132db80edfbf27bbaff8bd9245df2a371dcb0b35a92"   # iperf-3.22.tar.gz, from ESnet's release note
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vendor/iperf3"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
rm -rf "$OUT"; mkdir -p "$OUT"

[ "$(uname -s)" = "Darwin" ] || { echo "NetConfig is made for macOS only: run this on a Mac"; exit 1; }
curl -fsSL --retry 4 -o "$WORK/iperf.tgz" "https://downloads.es.net/pub/iperf/iperf-${VER}.tar.gz"
echo "$SHA  $WORK/iperf.tgz" | shasum -a 256 -c -
tar -xzf "$WORK/iperf.tgz" -C "$WORK"
cd "$WORK/iperf-${VER}"
./configure --disable-shared --without-openssl --disable-dependency-tracking \
  CFLAGS="-O2 -arch x86_64 -arch arm64 -mmacosx-version-min=11.0" LDFLAGS="-arch x86_64 -arch arm64 -mmacosx-version-min=11.0" >/dev/null
make -j4 >/dev/null
cp src/iperf3 "$OUT/iperf3"; chmod 755 "$OUT/iperf3"
cp LICENSE "$OUT/LICENSE-iperf3.txt"
ls -l "$OUT"
