#!/bin/bash
# Temporary proof only: the old app and the fixed app, same emulator.
set -u
bash android-look/android.sh "$1/before.apk" "$1/look/before"
bash android-look/android.sh "$1/after.apk" "$1/look/after"
