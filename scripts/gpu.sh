#!/usr/bin/env bash
# One GPU user at a time on this Mac, first come first served, so that speed measurements mean something and memory is not exhausted.
#   scripts/gpu.sh <who> <command...>     waits its turn, runs the command, releases the GPU
set -uo pipefail
LOCK=/tmp/kade-gpu.lock; QUEUE=/tmp/kade-gpu-queue; who="$1"; shift
mkdir -p "$QUEUE"; ticket="$(perl -MTime::HiRes=time -e 'printf "%.4f", time')-$$"; echo "$who" > "$QUEUE/$ticket"
trap 'rm -f "$QUEUE/$ticket"' EXIT
said=""
while :; do
  first=""
  for t in $(ls "$QUEUE" | sort -n); do
    if kill -0 "${t##*-}" 2>/dev/null; then first="$t"; break; fi
    rm -f "$QUEUE/$t" # its process is gone
  done
  if [ "$first" = "$ticket" ]; then
    mkdir "$LOCK" 2>/dev/null && break
    pid=$(cat "$LOCK/pid" 2>/dev/null || true)
    # A crashed owner must not block everyone; a lock without a pid is only being created.
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$LOCK"; continue; fi
  fi
  now="GPU in use by $(cat "$LOCK/who" 2>/dev/null); $(ls "$QUEUE" | wc -l | tr -d ' ') waiting"
  [ "$now" = "$said" ] || { echo "$now" >&2; said="$now"; }
  sleep 3
done
echo $$ > "$LOCK/pid"; echo "$who since $(date +%H:%M)" > "$LOCK/who"
trap 'rm -rf "$LOCK"; rm -f "$QUEUE/$ticket"' EXIT
rm -f "$QUEUE/$ticket"
"$@"
