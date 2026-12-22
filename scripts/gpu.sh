#!/usr/bin/env bash
# One GPU user at a time on this Mac, so that speed measurements mean something and memory is not exhausted.
#   scripts/gpu.sh <who> <command...>     waits for the GPU, runs the command, releases it
set -uo pipefail
LOCK=/tmp/kade-gpu.lock; who="$1"; shift
until mkdir "$LOCK" 2>/dev/null; do
  pid=$(cat "$LOCK/pid" 2>/dev/null || true)
  # A crashed owner must not block everyone; a lock without a pid is only being created.
  if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$LOCK"; continue; fi
  echo "GPU in use by $(cat "$LOCK/who" 2>/dev/null)" >&2; sleep 10
done
echo $$ > "$LOCK/pid"; echo "$who since $(date +%H:%M)" > "$LOCK/who"
trap 'rm -rf "$LOCK"' EXIT
"$@"
