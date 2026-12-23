#!/usr/bin/env bash
# Tests the game on the server's graphics card, never on this Mac.
#   scripts/remote.sh sync                          builds the game and sends it (only what changed)
#   scripts/remote.sh shot <query> <out.png> [shot.mjs options]   opens the game there; pictures and text come back
set -euo pipefail
HOST="${KADE_BUILD_HOST:?set KADE_BUILD_HOST to the build server}"; R=kade-build/web; SSH="ssh -o BatchMode=yes -o ConnectTimeout=25"; cd "$(dirname "$0")/.."
case "$1" in
  check)
    if [[ "$HOST" == github && "${GITHUB_ACTIONS:-}" == true ]]; then
      pnpm check
      node --experimental-strip-types --test tools/tests/*.test.mjs
      exit 0
    fi
    # The deployment builder can run the headless suite even when the GPU
    # host is offline. Browser captures still run only on the graphics host.
    if [[ "$HOST" == vercel && "${VERCEL:-}" == 1 ]]; then
      tsc --noEmit
      node --experimental-strip-types --test tools/tests/*.test.mjs
      exit 0
    fi
    $SSH "$HOST" "mkdir -p $R/check"
    rsync -aR -e "$SSH" package.json pnpm-lock.yaml tsconfig.json src story/barks.json tools/profile-compare.mjs tools/tests public/city/audio/voice-index.json public/city/buildings/index.json public/city/garage/specs.json public/city/melt/garage "$HOST:$R/check/"
    $SSH "$HOST" "cd $R/check && npx --yes pnpm@10 install --frozen-lockfile && npx --yes pnpm@10 check && node --experimental-strip-types --test tools/tests/*.test.mjs" ;;
  sync) pnpm exec vite build --logLevel error; $SSH "$HOST" "mkdir -p $R/game $R/scripts $R/out"; rsync -a --delete -e "$SSH" dist/ "$HOST:$R/game/"; rsync -a -e "$SSH" scripts/shot.mjs scripts/play.mjs scripts/remote-run.sh "$HOST:$R/scripts/" ;;
  shot) q="$2"; out="$3"; shift 3; args=$(printf '%q ' "$@"); name=$(basename "$out" .png); try() { for _ in 1 2 3 4 5 6 7 8; do "$@" && return 0; sleep 12; done; return 1; }
    try $SSH "$HOST" "cd $R && (setsid nohup env KADE_SOFTWARE=${KADE_SOFTWARE:-0} KADE_URL='${KADE_URL:-}' bash scripts/remote-run.sh $name '$q' $args >/dev/null 2>&1 &)"; for _ in $(seq 1 90); do sleep 8; $SSH "$HOST" "tail -1 $R/out/$name.txt" 2>/dev/null | grep -q '^done$' && break; done
    try rsync -a -e "$SSH" "$HOST:$R/out/$name*" "$(dirname "$out")/"; cat "$(dirname "$out")/$name.txt" ;;
esac
