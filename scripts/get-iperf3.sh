#!/usr/bin/env bash
# Puts iperf3 (BSD licence, by ESnet) in vendor/iperf3/, so the installers carry it for the WiFi speed test
# (package.json build.extraResources copies the folder into the app's resources/iperf3/; electron/nettools.js finds it).
#   Mac and Linux: built here from ESnet's source release, checked against its published SHA-256, without OpenSSL.
#                  Linux is linked statically so the AppImage runs on any distribution; the Mac one is universal
#                  (Intel and Apple silicon).
#   Windows:       ESnet publishes no Windows build, so the widely used Cygwin build from github.com/ar51an/iperf3-win-builds
#                  is downloaded (iperf3.exe and the Cygwin DLLs it needs). Its SHA-256 is printed in the build log.
# Run on the machine the installer is made for: `npm run iperf3`, then `npm run dist:<os>`.
set -euo pipefail
VER="3.22"
SHA="1c0d0fb02c52626111d6e132db80edfbf27bbaff8bd9245df2a371dcb0b35a92"   # iperf-3.22.tar.gz, from ESnet's release note
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vendor/iperf3"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
rm -rf "$OUT"; mkdir -p "$OUT"

case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*|Windows_NT)
    zip="iperf-${VER}-win64.zip"
    auth=(); [ -n "${GH_TOKEN:-}" ] && auth=(-H "Authorization: Bearer $GH_TOKEN")
    curl -fsSL --retry 4 "${auth[@]}" -o "$WORK/rel.json" "https://api.github.com/repos/ar51an/iperf3-win-builds/releases?per_page=30"
    url="$(node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const x of r)for(const a of x.assets||[])if(a.name===process.argv[2]){console.log(a.browser_download_url);process.exit(0)}process.exit(1)' "$WORK/rel.json" "$zip")" \
      || { echo "No $zip in github.com/ar51an/iperf3-win-builds releases"; exit 1; }
    curl -fsSL --retry 4 -o "$WORK/$zip" "$url"
    echo "sha256 $(sha256sum "$WORK/$zip")"
    mkdir "$WORK/x"
    # The Windows build machine's Git Bash has no unzip (CI failed here since 14 Dec 2026); PowerShell can always unpack it.
    if command -v unzip >/dev/null; then unzip -q "$WORK/$zip" -d "$WORK/x"
    else powershell.exe -NoProfile -Command "Expand-Archive -LiteralPath '$(cygpath -w "$WORK/$zip")' -DestinationPath '$(cygpath -w "$WORK/x")' -Force"; fi
    exe="$(find "$WORK/x" -iname iperf3.exe | head -1)"
    [ -n "$exe" ] || { echo "iperf3.exe is not in $zip"; exit 1; }
    cp "$(dirname "$exe")"/*.exe "$OUT/"
    cp "$(dirname "$exe")"/*.dll "$OUT/" 2>/dev/null || true
    ;;
  Darwin|Linux)
    curl -fsSL --retry 4 -o "$WORK/iperf.tgz" "https://downloads.es.net/pub/iperf/iperf-${VER}.tar.gz"
    echo "$SHA  $WORK/iperf.tgz" | shasum -a 256 -c -
    tar -xzf "$WORK/iperf.tgz" -C "$WORK"
    cd "$WORK/iperf-${VER}"
    if [ "$(uname -s)" = "Darwin" ]; then
      ./configure --disable-shared --without-openssl --disable-dependency-tracking \
        CFLAGS="-O2 -arch x86_64 -arch arm64 -mmacosx-version-min=11.0" LDFLAGS="-arch x86_64 -arch arm64 -mmacosx-version-min=11.0" >/dev/null
    else
      ./configure --disable-shared --without-openssl --enable-static-bin CFLAGS="-O2" >/dev/null
    fi
    make -j4 >/dev/null
    cp src/iperf3 "$OUT/iperf3"; chmod 755 "$OUT/iperf3"
    cp LICENSE "$OUT/LICENSE-iperf3.txt"
    ;;
  *) echo "Unknown system $(uname -s)"; exit 1 ;;
esac
[ -f "$OUT/LICENSE-iperf3.txt" ] || cat > "$OUT/LICENSE-iperf3.txt" <<'TXT'
iperf3 is Copyright (c) 2014-2026, The Regents of the University of California, through Lawrence Berkeley National
Laboratory (subject to receipt of any required approvals from the U.S. Dept. of Energy). All rights reserved.
It is distributed under the 3-clause BSD licence: https://github.com/esnet/iperf/blob/master/LICENSE
The Windows build is by github.com/ar51an/iperf3-win-builds and includes the Cygwin DLL (LGPLv3: https://cygwin.com/licensing.html).
TXT
ls -l "$OUT"
