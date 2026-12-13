#!/usr/bin/env bash
# Runs Hallmark's sloplint over the page as one group. sloplint groups files
# by folder, and Astro spreads one page over src/layouts, src/components and
# src/styles, so the layout would be linted without its stylesheet. This links
# every source file into one temporary folder first.
# usage: scripts/hallmark-lint.sh [url-of-running-site] [--stage hero]
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:-}"; shift || true
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
for f in src/styles/*.css src/layouts/*.astro src/components/*.astro src/pages/*.astro; do
  ln -s "$PWD/$f" "$TMP/$(basename "$f")"
done
ARGS=("$TMP" --genre atmospheric)
if [ -n "$URL" ]; then ARGS+=(--render --url "$URL"); fi
node "$HOME/.claude/skills/hallmark/scripts/sloplint.mjs" "${ARGS[@]}" "$@"
