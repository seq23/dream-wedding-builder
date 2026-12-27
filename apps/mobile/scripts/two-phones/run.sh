#!/bin/bash
# Two phones, one plan: the walk, made again when the Mac was too slow to make it (device-gate.yml, job two-phones).
#
#   scripts/two-phones/run.sh <udid A> <udid B> <path to the .app> <folder for pictures>
#
# Only exit 2 (the walk could not be made: an install or a screen read ran out of time) is tried again, up to three
# times, each on restarted Simulators and a new, empty server. A wrong answer from the app (exit 1) is final on the
# first try, so a retry can never hide a lost tick. Three walks that could not be made stay red.
A=$1 B=$2 APP=$3 OUT=$4
TSX=${TSX:-node_modules/.bin/tsx}
server=
trap '[ -z "$server" ] || kill "$server" 2>/dev/null' EXIT

for try in 1 2 3; do
  if [ "$try" -gt 1 ]; then
    echo "The Mac was too slow for try $((try - 1)). Restarting both Simulators for try $try of 3."
    for udid in "$A" "$B"; do xcrun simctl shutdown "$udid"; done
    for udid in "$A" "$B"; do xcrun simctl bootstatus "$udid" -b > /dev/null; done
  fi
  "$TSX" --experimental-sqlite scripts/two-phones/server.ts >> server.log 2>&1 &
  server=$!
  for _ in $(seq 1 30); do curl -fs -m 2 http://127.0.0.1:8787/__test/rows > /dev/null && break; sleep 1; done
  curl -fs -m 2 http://127.0.0.1:8787/__test/rows > /dev/null || { cat server.log; echo "NAMED STOP [TWO_PHONES_NO_SERVER] the sharing server did not start"; exit 2; }
  "$TSX" --experimental-sqlite scripts/two-phones/walk.ts "$A" "$B" "$APP" "$OUT/try-$try"
  code=$?
  kill "$server" 2>/dev/null; wait "$server" 2>/dev/null; server=
  # The next try needs its own empty server, so the old one must be gone first.
  for _ in $(seq 1 20); do curl -fs -m 2 http://127.0.0.1:8787/__test/rows > /dev/null || break; sleep 0.5; done
  [ "$code" = 2 ] || exit "$code"
done
echo "NAMED STOP [TWO_PHONES_MAC_TOO_SLOW] three walks could not be made; the app was not judged"
exit 2
