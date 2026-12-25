#!/bin/bash
# reached.sh OUT: red, naming the screen, when the walk has no picture of one it must reach.
OUT="$1"; missing=0; checked=0
# ONLY=08-price asks for that one screen (the price-only walk); a name that matches none is red.
for pair in "00-welcome:the welcome screen" "01-step1:step 1" "02-step2:step 2" "03-step3:step 3" "04-step4:step 4" "06-plan:the plan" "07-print:the print screen" "08-price:the price screen"; do
  [ -n "${ONLY:-}" ] && [ "${pair%%:*}" != "$ONLY" ] && continue
  checked=1
  ls "$OUT/${pair%%:*}"-*.png >/dev/null 2>&1 || { echo "walk FAILED: never reached ${pair#*:}" | tee -a "$OUT/result.txt"; missing=1; }
done
[ "$checked" = 1 ] || { echo "walk FAILED: no screen named ${ONLY:-}" | tee -a "$OUT/result.txt"; missing=1; }
exit "$missing"
