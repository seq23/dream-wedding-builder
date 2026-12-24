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

calm() { # the launcher's "isn't responding" dialog is the emulator's, not the app's
  if adb shell dumpsys window | grep -q "Application Not Responding: com.google.android.apps.nexuslauncher"; then
    adb shell am force-stop com.google.android.apps.nexuslauncher; echo "cleared the launcher dialog" >> "$OUT/reach.txt"; sleep 5
  fi
}
top() { for _ in 1 2 3 4 5 6; do adb shell input swipe 540 800 540 1900 120; done; sleep 2; }
page() { # picture one screen from its top until it stops moving
  local name="$1" i=1 prev=""
  top
  while [ $i -le 9 ]; do
    calm
    adb exec-out screencap -p > "$OUT/tmp/now.png"
    if [ -n "$prev" ] && cmp -s "$prev" "$OUT/tmp/now.png"; then break; fi
    cp "$OUT/tmp/now.png" "$OUT/$name-$i.png"; prev="$OUT/$name-$i.png"
    adb shell input swipe 540 1600 540 850 700; sleep 3; i=$((i+1))
  done
  adb shell pidof "$PKG" >/dev/null || echo "APP NOT RUNNING after $name" >> "$OUT/reach.txt"
  top
}
reach() { # run one tap flow; a screen that cannot be reached is written down, never skipped quietly
  local name="$1"
  calm
  if maestro test "$HERE/walk/$name.yaml" > "$OUT/maestro/$name.log" 2>&1; then echo "reached $name" >> "$OUT/reach.txt"
  else echo "REACH FAIL $name" >> "$OUT/reach.txt"; adb exec-out screencap -p > "$OUT/fail-$name.png"; fi
}
link() { # open one screen by its address
  adb shell "am start -W -a android.intent.action.VIEW -d '$SCHEME:///$2' $PKG" >/dev/null 2>&1 || echo "REACH FAIL $1" >> "$OUT/reach.txt"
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
link 10-paywall more/full-plan
link 11-packet more/packet
link 12-sharing more/sharing
link 13-reminders reminders
link 14-add-task plan/add-task
link 15-wedding-week plan/wedding-week
link 16-ai-draft plan/ai-draft

cat "$OUT/reach.txt"
if grep -q "REACH FAIL\|APP NOT RUNNING" "$OUT/reach.txt"; then adb logcat -d -t 400 > "$OUT/logcat.txt"; exit 1; fi
