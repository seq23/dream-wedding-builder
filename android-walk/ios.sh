#!/bin/bash
# ios.sh APP OUT: the core walk on an iPhone SE at the largest text. Red, by name, when a screen is never reached.
APP="$1"; OUT="$2"
HERE="$(cd "$(dirname "$0")" && pwd)"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
TYPE=$(xcrun simctl list devicetypes | grep -E 'iPhone SE \(3rd generation\)' | tail -1 | sed -E 's/.*\((com\.apple[^)]*)\)$/\1/')
[ -n "$TYPE" ] || { echo "walk FAILED: no iPhone SE simulator"; exit 1; }
UDID=$(xcrun simctl create walk "$TYPE") || exit 1
xcrun simctl boot "$UDID" && xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP" || exit 1
xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
echo "text size: $(xcrun simctl ui "$UDID" content_size)"
mkdir -p "$OUT"; touch "$OUT/.stamp"; failed=0
if (cd "$OUT" && "$HOME/.maestro/bin/maestro" --device "$UDID" test "$HERE/${FLOW:-core.yaml}" > walk.log 2>&1); then
  echo "walk ok" > "$OUT/result.txt"
else
  echo "walk FAILED" > "$OUT/result.txt"; failed=1
  tail -30 "$OUT/walk.log"
  xcrun simctl io "$UDID" screenshot "$OUT/zz-where-it-failed.png"
  "$HOME/.maestro/bin/maestro" --device "$UDID" hierarchy > "$OUT/hierarchy.json" 2>/dev/null
fi
find "$HOME/.maestro/tests" -name '*.png' -newer "$OUT/.stamp" -exec cp {} "$OUT/" \; 2>/dev/null
bash "$HERE/reached.sh" "$OUT" || failed=1
cat "$OUT/result.txt"
exit "$failed"
