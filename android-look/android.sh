#!/bin/bash
# Temporary proof only: pictures the release APK on a small phone (360x640dp) and a Pixel 6.
set -u
APK="$1"; OUT="$2"
export MAESTRO_CLI_NO_ANALYTICS=1
adb install -r "$APK" || exit 1
one() {
  adb shell settings put system font_scale "$2"
  echo "== $1 font_scale=$(adb shell settings get system font_scale | tr -d '\r')"
  bash android-look/walk.sh "$OUT/$1"
}
# Density 320 is two pixels to the point, so SIZE is twice the screen's width and height.
adb shell wm size "$SIZE"; adb shell wm density 320
one "$NAME-normal" 1.0
one "$NAME-largest" 2.0
