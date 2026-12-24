#!/bin/bash
# Temporary proof only. walk.sh OUT [maestro device args]: runs every flow, keeps going past a failure.
set -u
OUT="$1"; shift
LOOK="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
for flow in 1-first 2-journey 3-welcome; do
  if (cd "$OUT" && "$HOME/.maestro/bin/maestro" "$@" test "$LOOK/$flow.yaml" > "$OUT/$flow.log" 2>&1); then
    echo "$flow ok" >> "$OUT/result.txt"
  else
    echo "$flow FAILED" >> "$OUT/result.txt"; tail -25 "$OUT/$flow.log"
    "$HOME/.maestro/bin/maestro" "$@" hierarchy > "$OUT/$flow-hierarchy.json" 2>/dev/null || true
  fi
done
cat "$OUT/result.txt"
