#!/usr/bin/env bash
# Run from ~/kade-build/assets/furniture. Constrain Blender and its subprocesses.
set -euo pipefail
export TMPDIR="$PWD/tmp" XDG_CACHE_HOME="$PWD/cache" BLENDER_USER_RESOURCES="$PWD/blender-user"
mkdir -p "$TMPDIR" "$XDG_CACHE_HOME" "$BLENDER_USER_RESOURCES"
exec systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 \
  nice -n 15 taskset -c "${KADE_FURNITURE_CPUS:-24-26}" ../runtime/blender-4.5.16-linux-x64/blender \
  -b -t 3 --python-exit-code 1 --python "$@"
