#!/usr/bin/env bash
# Copies packages/core/src into supabase/functions/_core (without tests).
# The Edge Runtime only bundles files inside supabase/functions, so the domain package is vendored
# there at build time. packages/core stays the single source of truth; CI fails on drift.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/supabase/functions/_core"
rm -rf "$DEST"
mkdir -p "$DEST"
for f in "$ROOT"/packages/core/src/*.ts; do
  case "$f" in *.test.ts) continue ;; esac
  cp "$f" "$DEST/"
done
echo "synced $(ls "$DEST" | wc -l | tr -d ' ') files to supabase/functions/_core"
