#!/bin/bash
# Temporary proof only: launch the release APK on a clean emulator and take pictures of its first screen.
set -u
APK="$1"; OUT="$2"
mkdir -p "$OUT"
adb install -r "$APK" || exit 1
PKG=$(adb shell pm list packages -3 | tr -d '\r' | sed 's/^package://' | grep -v '^dev\.mobile\.maestro' | head -1)
echo "package: $PKG" | tee "$OUT/package.txt"
[ -n "$PKG" ] || exit 1
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
for i in 01 02 03 04 05 06 07 08 09 10 11 12; do
  sleep 6
  adb exec-out screencap -p > "$OUT/app-$i.png"
done
if adb shell pidof "$PKG" >/dev/null; then echo "app still running" | tee -a "$OUT/package.txt"; else echo "app not running" | tee -a "$OUT/package.txt"; adb logcat -d -t 300 > "$OUT/logcat.txt"; fi
# Control picture: a system screen on the same emulator.
adb shell am start -a android.settings.SETTINGS >/dev/null
sleep 6
adb exec-out screencap -p > "$OUT/control-settings.png"
