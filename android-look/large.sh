#!/bin/bash
# Temporary proof only: launch the release APK at the largest Android text and take pictures.
set -u
APK="$1"; OUT="$2"
mkdir -p "$OUT"
adb install -r "$APK" || exit 1
PKG=$(adb shell pm list packages -3 | tr -d '\r' | sed 's/^package://' | grep -v '^dev\.mobile\.maestro' | head -1)
echo "package: $PKG" | tee "$OUT/package.txt"
[ -n "$PKG" ] || exit 1
adb shell settings put system font_scale 2.0
echo "font_scale: $(adb shell settings get system font_scale)" | tee -a "$OUT/package.txt"
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 45
adb exec-out screencap -p > "$OUT/large-1.png"
for i in 2 3 4; do
  adb shell input swipe 540 1700 540 700 600
  sleep 5
  adb exec-out screencap -p > "$OUT/large-$i.png"
done
if adb shell pidof "$PKG" >/dev/null; then echo "app still running" | tee -a "$OUT/package.txt"; else echo "app not running" | tee -a "$OUT/package.txt"; adb logcat -d -t 300 > "$OUT/logcat.txt"; exit 1; fi
