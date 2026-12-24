#!/bin/bash
# Temporary proof only: walk the release APK at the largest Android text and take pictures.
set -u
APK="$1"; OUT="$2"; PKG="com.weddingchecklistpdf.dreamwedding"; SCHEME="dreamwedding"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/tmp" "$OUT/maestro"
adb install -r "$APK" || exit 1
adb shell settings put global hide_error_dialogs 1
adb shell settings put system font_scale 2.0
echo "font_scale: $(adb shell settings get system font_scale)" | tee "$OUT/reach.txt"

calm() { # the launcher's "isn't responding" dialog and the notification shade are the emulator's, not the app's
  if adb shell dumpsys window | grep -q "Application Not Responding: com.google.android.apps.nexuslauncher"; then
    adb shell am force-stop com.google.android.apps.nexuslauncher; echo "cleared the launcher dialog" >> "$OUT/reach.txt"; sleep 5
  fi
  adb shell cmd statusbar collapse >/dev/null 2>&1
}
front() { adb shell dumpsys window | grep mCurrentFocus | grep -q "$PKG"; }
lost() { # the app is not the screen in front: write down what is, keep the crash lines, never photograph it as the app
  echo "NOT IN FRONT at $1: $(adb shell dumpsys window | grep mCurrentFocus | tr -d '\r' | head -1)" >> "$OUT/reach.txt"
  adb shell pidof "$PKG" >/dev/null || echo "APP NOT RUNNING at $1" >> "$OUT/reach.txt"
  adb exec-out screencap -p > "$OUT/lost-$1.png"
  adb logcat -b crash -d > "$OUT/crash-$1.txt" 2>&1
  adb logcat -d -t 600 > "$OUT/log-$1.txt" 2>&1
}
top() { for _ in 1 2 3 4 5 6; do front || break; adb shell input swipe 540 800 540 1900 120; done; sleep 2; }
page() { # picture one screen from its top until it stops moving
  local name="$1" i=1 prev=""
  calm
  if ! front; then lost "$name"; return; fi
  top
  while [ $i -le 9 ]; do
    calm
    if ! front; then lost "$name"; return; fi
    adb exec-out screencap -p > "$OUT/tmp/now.png"
    if [ -n "$prev" ] && cmp -s "$prev" "$OUT/tmp/now.png"; then break; fi
    cp "$OUT/tmp/now.png" "$OUT/$name-$i.png"; prev="$OUT/$name-$i.png"
    adb shell input swipe 540 1600 540 850 700; sleep 3; i=$((i+1))
  done
  top
}
reach() { # run one tap flow; a screen that cannot be reached is written down, never skipped quietly
  local name="$1"
  calm
  if maestro test "$HERE/walk/$name.yaml" > "$OUT/maestro/$name.log" 2>&1; then echo "reached $name" >> "$OUT/reach.txt"
  else echo "REACH FAIL $name" >> "$OUT/reach.txt"; adb exec-out screencap -p > "$OUT/fail-$name.png"; fi
}
open() { # start the app on one address
  adb shell "am start -W -a android.intent.action.VIEW -d '$SCHEME:///$1' $PKG" >/dev/null 2>&1
}
link() { # open one screen by its address
  calm
  adb logcat -b crash -c >/dev/null 2>&1
  open "$2" || echo "REACH FAIL $1" >> "$OUT/reach.txt"
  sleep 8
  page "$1"
}

sleep 60
calm
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 45
page 01-step1
reach 01-choose
page 02-step1-chosen
reach 02-continue1
page 03-results
reach 03-continue2
page 04-step3
reach 04-continue3
page 05-step4
reach 05-nodate
sleep 8
page 06-plan
link 07-traditions traditions
link 08-payments payments
link 09-settings more
# The paywall the way a person gets there: More, then the button.
calm; open more; sleep 8
adb logcat -b crash -c >/dev/null 2>&1
reach 10-paywall
sleep 5
page 10-paywall-tapped
link 10-paywall-link more/full-plan
link 11-packet more/packet
link 12-sharing more/sharing
link 13-reminders reminders
link 14-add-task plan/add-task
link 15-wedding-week plan/wedding-week
link 16-ai-draft plan/ai-draft

adb logcat -b crash -d > "$OUT/crash-end.txt" 2>&1
cat "$OUT/reach.txt"
if grep -q "REACH FAIL\|APP NOT RUNNING\|NOT IN FRONT" "$OUT/reach.txt"; then adb logcat -d -t 2000 > "$OUT/logcat.txt"; exit 1; fi
