#!/bin/bash
# Temporary proof only: pictures the Release app on one Simulator at the normal and the largest text.
set -u
APP="$1"; OUT="$2"; KIND="$3"; NAME="$4"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
TYPE=$(xcrun simctl list devicetypes | grep -E "$KIND" | tail -1 | sed -E 's/.*\((com\.apple[^)]*)\)$/\1/')
[ -n "$TYPE" ] || { echo "no device type matching $KIND"; xcrun simctl list devicetypes; exit 1; }
UDID=$(xcrun simctl create look "$TYPE") || exit 1
xcrun simctl boot "$UDID" && xcrun simctl bootstatus "$UDID" -b >/dev/null
echo "device: $TYPE" ; mkdir -p "$OUT"; echo "$TYPE" > "$OUT/$NAME-device.txt"
for pair in normal:large largest:accessibility-extra-extra-extra-large; do
  xcrun simctl uninstall "$UDID" com.weddingchecklistpdf.dreamwedding 2>/dev/null
  xcrun simctl install "$UDID" "$APP" || exit 1
  xcrun simctl ui "$UDID" content_size "${pair#*:}"
  echo "== ${pair%:*}: $(xcrun simctl ui "$UDID" content_size)"
  bash android-look/walk.sh "$OUT/$NAME-${pair%:*}" --device "$UDID"
done
