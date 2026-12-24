#!/bin/bash
# walk.sh APK OUT: one walk at the largest text size. Exits non-zero when the walk, the app or the pictures fail.
APK="$1"; OUT="$2"
HERE="$(cd "$(dirname "$0")" && pwd)"
MAESTRO="${MAESTRO:-$HOME/.maestro/bin/maestro}"
ADB="${ADB:-adb}"
APP=com.weddingchecklistpdf.dreamwedding
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p "$OUT" || exit 1

$ADB install -r "$APK" || exit 1
# Density 320 is two pixels to the point, so SIZE is twice the screen's width and height.
$ADB shell wm size "$SIZE"
$ADB shell wm density 320
$ADB shell settings put system font_scale 2.0
# The test phone's own "isn't responding" boxes (its launcher, never our app: see the log check below).
$ADB shell settings put global hide_error_dialogs 1
sleep "${SETTLE:-30}"
$ADB shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS
$ADB logcat -c

failed=0
# Maestro keeps its pictures in its own folder; only the ones from this walk are copied.
SHOTS="${SHOTS:-$HOME/.maestro/tests}"
touch "$OUT/.stamp"
if (cd "$OUT" && "$MAESTRO" test "$HERE/${FLOW:-walk.yaml}" > walk.log 2>&1); then
  echo "walk ok" > "$OUT/result.txt"
else
  echo "walk FAILED" > "$OUT/result.txt"; failed=1
  tail -30 "$OUT/walk.log"
  $ADB exec-out screencap -p > "$OUT/zz-where-it-failed.png"
  "$MAESTRO" hierarchy > "$OUT/hierarchy.json" 2>/dev/null
fi
$ADB logcat -d > "$OUT/logcat.txt"
find "$SHOTS" -name '*.png' -newer "$OUT/.stamp" -exec cp {} "$OUT/" \; 2>/dev/null
bash "$HERE/reached.sh" "$OUT" || failed=1
if grep -E "ANR in $APP|Process: $APP" "$OUT/logcat.txt"; then
  echo "the app crashed or stopped responding" >> "$OUT/result.txt"; failed=1
fi
cat "$OUT/result.txt"
exit "$failed"
