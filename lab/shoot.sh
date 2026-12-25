#!/usr/bin/env bash
# Builds the look test and photographs it on the server's graphics card. lab/shoot.sh <view> [query] -> /tmp/lab-<view>.png
set -euo pipefail; cd "$(dirname "$0")/.."; H="${KADE_BUILD_HOST:?}"; R=kade-build/lab
[[ "${1:-}" == build ]] && { pnpm exec vite build lab --base ./ --outDir ../.cache/lab --emptyOutDir --logLevel error; ssh "$H" "mkdir -p $R/game $R/scripts $R/out; ln -sfn ../web/chrome $R/chrome"; rsync -a --delete .cache/lab/ "$H:$R/game/"; rsync -a scripts/shot.mjs scripts/play.mjs scripts/remote-run.sh "$H:$R/scripts/"; shift; }
for v in "$@"; do ssh "$H" "cd $R && sed -i 's/chrome -type f/-L chrome -type f/' scripts/remote-run.sh && bash scripts/remote-run.sh $v '?view=$v&res=1${KADE_Q:-}' --size ${KADE_SIZE:-1920x1080} --wait 9000 --eval 'JSON.stringify({text:document.querySelector(\"#fps\").textContent})'; tail -8 out/$v.txt"; rsync -a "$H:$R/out/$v.png" "/tmp/lab-$v.png"; done
