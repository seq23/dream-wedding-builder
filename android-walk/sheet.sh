#!/bin/bash
# sheet.sh DIR NAME: drops a picture that repeats the one before (status bar aside), then makes one sheet.
cd "$1" || exit 1
mkdir -p keep
last=""
for f in $(ls *.png | sort); do
  h=$(convert "$f" -crop +0+64 +repage rgb:- | md5sum | cut -d' ' -f1)
  [ "$h" = "$last" ] && continue
  last="$h"; cp "$f" keep/
done
n=$(ls keep | wc -l)
[ "$n" -gt 0 ] || { echo "no pictures"; exit 1; }
montage -label '%t' -pointsize 18 -tile 6x -geometry 320x+8+8 keep/*.png "sheet-$2.png" || exit 1
echo "pictures on the sheet: $n"
