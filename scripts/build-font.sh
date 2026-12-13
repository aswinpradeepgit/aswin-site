#!/usr/bin/env bash
# Rebuilds public/fonts/roboto-flex-load.woff2 from the full Roboto Flex in
# @fontsource-variable/roboto-flex. Keeps the axes the concept uses (wght, wdth,
# opsz, YTUC), pins the rest at their defaults and keeps Latin only.
# Needs fonttools and brotli:  python3 -m pip install fonttools brotli
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=node_modules/@fontsource-variable/roboto-flex/files/roboto-flex-latin-full-normal.woff2
TMP="$(mktemp -d)"
fonttools varLib.instancer "$SRC" slnt=0 XOPQ=96 YOPQ=79 XTRA=468 YTLC=514 YTAS=750 YTDE=-203 YTFI=738 GRAD=0 -o "$TMP/rf.ttf"
pyftsubset "$TMP/rf.ttf" \
  --unicodes="U+0020-007E,U+00A0,U+00A9,U+00B7,U+00D7,U+00E9,U+2013-2014,U+2018-201D,U+2026,U+2212" \
  --layout-features='kern,liga,calt,tnum,lnum,case,ccmp,locl' \
  --flavor=woff2 --output-file=public/fonts/roboto-flex-load.woff2
rm -rf "$TMP"
ls -l public/fonts/roboto-flex-load.woff2
