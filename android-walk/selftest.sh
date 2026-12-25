#!/bin/bash
# Proves walk.sh goes red on a failed walk, a walk that stops early (by name) and an app crash, and
# green otherwise. No phone needed.
D="$1"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$D/shots"
printf '#!/bin/bash\nif [ "$1" = logcat ] && [ "$2" = -d ]; then echo "$FAKE_LOG"; fi\n' > "$D/adb"
printf '#!/bin/bash\n[ "$1" = test ] || exit 0\nsleep 1\nfor n in $FAKE_SHOTS; do : > "%s/$n-10.png"; done\nexit "${FAKE_WALK:-0}"\n' "$D/shots" > "$D/maestro"
chmod +x "$D/adb" "$D/maestro"
ALL="00-welcome 01-step1 02-step2 03-step3 04-step4 06-plan 07-print 08-price"
n=0
run() { n=$((n+1)); OUT="$D/out$n"; ADB="$D/adb" MAESTRO="$D/maestro" SHOTS="$D/shots" SETTLE=0 SIZE=1x1 bash "$HERE/walk.sh" none.apk "$OUT" >/dev/null 2>&1; }
FAKE_SHOTS="$ALL" FAKE_WALK=0 FAKE_LOG=quiet run || { echo "a good walk went red"; exit 1; }
sleep 1
FAKE_SHOTS="$ALL" FAKE_WALK=1 FAKE_LOG=quiet run && { echo "a failed walk stayed green"; exit 1; }
sleep 1
FAKE_SHOTS="00-welcome 01-step1 02-step2" FAKE_WALK=0 FAKE_LOG=quiet run && { echo "a walk that stopped at step 2 stayed green"; exit 1; }
for name in "step 3" "step 4" "the plan" "the print screen" "the price screen"; do
  grep -q "never reached $name" "$OUT/result.txt" || { echo "the stop did not name $name"; exit 1; }
done
grep -q "never reached step 2" "$OUT/result.txt" && { echo "a reached step was named"; exit 1; }
sleep 1
FAKE_SHOTS="$ALL" FAKE_WALK=0 FAKE_LOG="ANR in com.weddingchecklistpdf.dreamwedding" run && { echo "a hung app stayed green"; exit 1; }
sleep 1
FAKE_SHOTS="$ALL" FAKE_WALK=0 FAKE_LOG="Process: com.weddingchecklistpdf.dreamwedding, PID: 1" run && { echo "a crashed app stayed green"; exit 1; }
sleep 1
ONLY=08-price FAKE_SHOTS="08-price" FAKE_WALK=0 FAKE_LOG=quiet run || { echo "a good price-only walk went red"; exit 1; }
sleep 1
ONLY=08-price FAKE_SHOTS="00-welcome" FAKE_WALK=0 FAKE_LOG=quiet run && { echo "a price-only walk with no price picture stayed green"; exit 1; }
sleep 1
ONLY=08-prcie FAKE_SHOTS="$ALL" FAKE_WALK=0 FAKE_LOG=quiet run && { echo "a misspelt screen name stayed green"; exit 1; }
echo "walk.sh: green on a good walk; red on a failed walk, a walk stopped at step 2 (named), a hung app and a crashed app"
