#!/bin/bash
# Temporary proof only: the same three taps on the app as main has it and on the fixed app.
# The emulator's network is off the whole time: no store, and nothing can reach production.
set -u
DIR="$GITHUB_WORKSPACE/status-look"
APP=com.weddingchecklistpdf.dreamwedding
export MAESTRO_CLI_NO_ANALYTICS=1
adb shell settings put global hide_error_dialogs 1
adb shell svc wifi disable
adb shell svc data disable
for build in before after; do
  out="$1/look/$build"
  mkdir -p "$out"
  adb uninstall "$APP" >/dev/null 2>&1
  adb install -r "$1/$build.apk" || exit 1
  for flow in plan sharing traditions; do
    adb shell am force-stop "$APP"
    adb logcat -c
    (cd "$out" && maestro test -e NAME="$build-$flow" "$DIR/$flow.yaml")
    rc=$?
    find "$HOME/.maestro/tests" -name "$build-$flow-*.png" -exec cp {} "$out/" \; 2>/dev/null
    sleep 3
    adb logcat -d > "$out/$flow-logcat.txt"
    crashes=$(grep -c 'Invalid accessibility role value' "$out/$flow-logcat.txt")
    pid=$(adb shell pidof "$APP" | tr -d '\r')
    adb exec-out screencap -p > "$out/$build-$flow-end.png"
    echo "$build $flow flow_exit=$rc role_crash_lines=$crashes app_alive=${pid:+yes}${pid:-no}" | sed -E 's/app_alive=yes[0-9 ]+$/app_alive=yes/' | tee -a "$1/look/result.txt"
    grep -m1 'Invalid accessibility role value' "$out/$flow-logcat.txt" | cut -c1-200 | tee -a "$1/look/result.txt"
    rm "$out/$flow-logcat.txt"
  done
done
cat "$1/look/result.txt"
# The fixed app must pass all three: flow finished, no role error, still running.
test "$(grep -cE '^after (plan|sharing|traditions) flow_exit=0 role_crash_lines=0 app_alive=yes$' "$1/look/result.txt")" -eq 3 || exit 1
# The app as main has it must show the error, or this run proves nothing.
grep -qE '^before plan .*role_crash_lines=[1-9]' "$1/look/result.txt"
