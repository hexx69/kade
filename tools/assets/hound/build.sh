#!/usr/bin/env bash
# Run on the shared build server from ~/kade-build/after-kade/hound.
set -euo pipefail
python3 coat.py
nice taskset -c 0-15 "$HOME/kade-build/assets/runtime/blender-4.5.16-linux-x64/blender" \
  -b -t 8 --python-exit-code 1 --python build.py
