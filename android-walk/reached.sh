#!/bin/bash
# reached.sh OUT: red, naming the screen, when the walk has no picture of one it must reach.
OUT="$1"; missing=0; checked=0
# ONLY names the screens a shorter walk must reach (space between them); a list that matches none is red.
# The calendar and the chosen date are asked for only by name: the Android calendar is its own dialog.
only=" ${ONLY:-00-welcome 01-step1 02-step2 03-step3 04-step4 06-plan 07-print 08-price} "
for pair in "00-welcome:the welcome screen" "01-step1:step 1" "02-step2:step 2" "03-step3:step 3" "04-step4:step 4" "05-calendar:the calendar" "05-date-chosen:the chosen date" "06-plan:the plan" "07-print:the print screen" "08-price:the price screen"; do
  case "$only" in *" ${pair%%:*} "*) ;; *) continue ;; esac
  checked=1
  ls "$OUT/${pair%%:*}"-*.png >/dev/null 2>&1 || { echo "walk FAILED: never reached ${pair#*:}" | tee -a "$OUT/result.txt"; missing=1; }
done
[ "$checked" = 1 ] || { echo "walk FAILED: no screen named ${ONLY:-}" | tee -a "$OUT/result.txt"; missing=1; }
exit "$missing"
