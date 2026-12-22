#!/usr/bin/env bash
# Removes our own abandoned browser profiles and replaced packs. Safe at any time: skips everything a process still uses.
set -uo pipefail; cd "$(dirname "$0")/.."; T=$(getconf DARWIN_USER_TEMP_DIR)
for d in "$T"/kade-chrome-* "$T"/kade-profile-* "$T"/kade-multi-*; do [ -d "$d" ] && ! pgrep -f "$(basename "$d")" >/dev/null && rm -rf "$d"; done
python3 -I - <<'P'
import json, os, time
r = 'public/packs/'; live = {p['url'].split('/')[-1] for p in json.load(open(r + 'index.json'))['packs']}
for f in os.listdir(r):
    if f.endswith('.kpk') and f not in live and time.time() - os.path.getmtime(r + f) > 1200: os.remove(r + f)
P
df -h /System/Volumes/Data | tail -1 | awk '{print $4 " free"}'
