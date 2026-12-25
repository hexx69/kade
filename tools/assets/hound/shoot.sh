#!/usr/bin/env bash
# Same Chrome and WebGPU setup as lab/shoot.sh, with an isolated server port and GPU lock.
set -euo pipefail
cd "$(dirname "$0")/../../.."
host="${KADE_BUILD_HOST:?}"
work=kade-build/after-kade/hound
if [[ "${1:-}" == build ]]; then
  pnpm exec vite build --config tools/assets/hound/vite.config.mjs --logLevel error
  ssh "$host" "mkdir -p $work/game $work/scripts $work/out $work/tmp"
  rsync -a --delete .cache/hound/ "$host:$work/game/"
  rsync -a scripts/{shot,play}.mjs tools/assets/hound/capture.sh "$host:$work/scripts/"
  shift
fi
ssh "$host" "cd $work && bash scripts/capture.sh $(printf ' %q' "$@")"
