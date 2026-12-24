#!/bin/bash
# Proves walk.sh goes red on a failed walk and on an app crash, and green otherwise. No phone needed.
D="$1"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$D"
printf '#!/bin/bash\nif [ "$1" = logcat ] && [ "$2" = -d ]; then echo "$FAKE_LOG"; fi\n' > "$D/adb"
printf '#!/bin/bash\n[ "$1" = test ] && exit "${FAKE_WALK:-0}"\nexit 0\n' > "$D/maestro"
chmod +x "$D/adb" "$D/maestro"
run() { ADB="$D/adb" MAESTRO="$D/maestro" SETTLE=0 SIZE=1x1 bash "$HERE/walk.sh" none.apk "$D/out" >/dev/null 2>&1; }
FAKE_WALK=0 FAKE_LOG=quiet run || { echo "a good walk went red"; exit 1; }
FAKE_WALK=1 FAKE_LOG=quiet run && { echo "a failed walk stayed green"; exit 1; }
FAKE_WALK=0 FAKE_LOG="ANR in com.weddingchecklistpdf.dreamwedding" run && { echo "a hung app stayed green"; exit 1; }
FAKE_WALK=0 FAKE_LOG="Process: com.weddingchecklistpdf.dreamwedding, PID: 1" run && { echo "a crashed app stayed green"; exit 1; }
echo "walk.sh: green on a good walk, red on a failed walk, a hung app and a crashed app"
