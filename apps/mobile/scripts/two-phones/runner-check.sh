#!/bin/bash
# Two phones, one plan runs two iOS Simulators side by side (device-gate.yml, job two-phones). On the 7 GB, 3-core
# Apple Silicon runner they starve each other: booting the pair took 14 to 15 minutes and `simctl install` or
# `launch` ran past its two-minute limit, so main went red about every other time (runs 52029069234 to
# 52638917937). A machine that small is refused here by name, before the 30-minute build, instead of failing late.
need=12
bytes=$(sysctl -n hw.memsize 2>/dev/null)
case $bytes in
  ''|*[!0-9]*) echo "NAMED STOP [TWO_PHONES_RUNNER_UNKNOWN] this machine's memory could not be read"; exit 1 ;;
esac
gb=$((bytes / 1073741824))
if [ "$gb" -lt "$need" ]; then
  echo "NAMED STOP [TWO_PHONES_RUNNER_TOO_SMALL] two Simulators need ${need} GB and this runner has ${gb} GB: use macos-26-intel"
  exit 1
fi
echo "Runner: $(sysctl -n hw.ncpu) CPUs, ${gb} GB"
