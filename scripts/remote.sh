#!/usr/bin/env bash
# Tests the game on the server's graphics card, never on this Mac.
#   scripts/remote.sh sync                          builds world.html and sends it with all assets (only what changed)
#   scripts/remote.sh shot <query> <out.png> [shot.mjs options]   opens the game there; pictures and text come back
set -euo pipefail
HOST="${KADE_BUILD_HOST:-imai-ssh.hiteshraj.com}"; R=kade-build/web; SSH="ssh -o BatchMode=yes -o ConnectTimeout=25"; cd "$(dirname "$0")/.."
case "$1" in
  sync) PAGE=world.html pnpm exec vite build --config vite.yard.config.ts --outDir /tmp/kade-web --emptyOutDir --logLevel error; mv /tmp/kade-web/world.html /tmp/kade-web/index.html; cp public/load.jpg /tmp/kade-web/
    $SSH "$HOST" "mkdir -p $R/game $R/scripts $R/out"; rsync -a --delete --exclude /yard --exclude /audio -e "$SSH" /tmp/kade-web/ "$HOST:$R/game/"; rsync -a --delete --exclude /sky --exclude /photo --exclude /cars --exclude /garage --exclude "/models" --exclude "/people/*man_*.glb" --exclude /people/player.glb --include /kit/downtown.glb --exclude "/kit/*.glb" -e "$SSH" public/yard/ "$HOST:$R/game/yard/"; rsync -a -e "$SSH" public/audio/ "$HOST:$R/game/audio/"; rsync -a -e "$SSH" scripts/shot.mjs scripts/play.mjs scripts/remote-run.sh "$HOST:$R/scripts/" ;;
  shot) q="$2"; out="$3"; shift 3; args=$(printf '%q ' "$@"); name=$(basename "$out" .png); try() { for _ in 1 2 3 4 5 6 7 8; do "$@" && return 0; sleep 12; done; return 1; }
    try $SSH "$HOST" "cd $R && (setsid nohup bash scripts/remote-run.sh $name '$q' $args >/dev/null 2>&1 &)"; for _ in $(seq 1 90); do sleep 8; $SSH "$HOST" "tail -1 $R/out/$name.txt" 2>/dev/null | grep -q '^done$' && break; done
    try rsync -a -e "$SSH" "$HOST:$R/out/$name*" "$(dirname "$out")/"; cat "$(dirname "$out")/$name.txt" ;;
esac
