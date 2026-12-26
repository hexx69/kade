#!/usr/bin/env bash
# Tests the game on the server's graphics card, never on this Mac.
#   scripts/remote.sh sync                          builds the game and sends it (only what changed)
#   scripts/remote.sh shot <query> <out.png> [shot.mjs options]   opens the game there; pictures and text come back
set -euo pipefail
HOST="${KADE_BUILD_HOST:?set KADE_BUILD_HOST to the build server}"; R=kade-build/web; SSH="ssh -o BatchMode=yes -o ConnectTimeout=25"; cd "$(dirname "$0")/.."
if [[ -n "${KADE_REMOTE_RUN:-}" ]]; then
  [[ "$KADE_REMOTE_RUN" =~ ^[a-zA-Z0-9_-]+$ ]] || { echo "Invalid remote run name" >&2; exit 2; }
  R="kade-build/runs/$KADE_REMOTE_RUN"
  if [[ -n "${KADE_REMOTE_CONTROL:-}" ]]; then
    [[ "$KADE_REMOTE_CONTROL" =~ ^/[a-zA-Z0-9/._-]+$ ]] || exit 2
    SSH="$SSH -o ControlMaster=auto -o ControlPersist=120 -o ControlPath=$KADE_REMOTE_CONTROL"
  fi
fi
case "$1" in
  prepare|refresh)
    [[ -n "${KADE_REMOTE_RUN:-}" ]] || { echo "Set KADE_REMOTE_RUN for an isolated build" >&2; exit 2; }
    repo="${2:-$PWD}"; stamp="${3:-worktree}"
    [[ "$stamp" =~ ^[a-zA-Z0-9._-]+$ ]] || exit 2
    reuse=()
    $SSH "$HOST" "mkdir -p $R/source $R/out"
    if [[ "$1" == refresh ]]; then
      # Use only when the shipped asset bundle is identical.
      reuse=(--exclude /public)
      if [[ -n "${KADE_REMOTE_BASE:-}" ]]; then
        [[ "$KADE_REMOTE_BASE" =~ ^[a-zA-Z0-9_-]+$ && "$KADE_REMOTE_BASE" != "$KADE_REMOTE_RUN" ]] || exit 2
        $SSH "$HOST" "test -d $R/source/public || cp -a --reflink=auto kade-build/runs/$KADE_REMOTE_BASE/source/public $R/source/"
      fi
    fi
    rsync -a --delete -e "$SSH" ${reuse[@]+"${reuse[@]}"} --exclude /.git --exclude /node_modules --exclude /dist --exclude /raw --exclude /.cache --exclude /.agents --exclude /tools/assets "$repo/" "$HOST:$R/source/"
    $SSH "$HOST" "cd $R/source && npx --yes pnpm@10 install --frozen-lockfile && VERCEL_GIT_COMMIT_SHA=$stamp npx --yes pnpm@10 build" ;;
  verify)
    [[ -n "${KADE_REMOTE_RUN:-}" ]] || exit 2
    $SSH "$HOST" "cd $R/source && npx --yes pnpm@10 check && node --experimental-strip-types --test tools/tests/*.test.mjs" ;;
  fetch)
    [[ -n "${KADE_REMOTE_RUN:-}" && "$2" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
    rsync -a -e "$SSH" "$HOST:$R/out/$2*" "$3/" ;;
  gpu)
    [[ -n "${KADE_REMOTE_RUN:-}" ]] || exit 2
    q="$2"; out="$3"; shift 3
    name=$(basename "$out" .png); args=$(printf ' %q' "$@"); printf -v query '%q' "$q"
    [[ "$name" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
    status=0
    lock=
    if [[ "${KADE_AUDIO_GPU_LOCK:-0}" == 1 ]]; then
      lock='flock -w 600 "$HOME/kade-build/audio/studio/gpu.lock" '
    fi
    heavy=
    if [[ "${KADE_REMOTE_HEAVY:-0}" == 1 ]]; then
      heavy='"$HOME/kade-build/after-kade/bin/heavy" '
    fi
    command="bash source/scripts/gpu.sh $KADE_REMOTE_RUN ${lock}${heavy}bash source/scripts/remote-gpu.sh $name $query$args"
    if [[ "${KADE_GPU_DETACH:-0}" == 1 ]]; then
      $SSH "$HOST" "cd $R && (setsid nohup bash -c $(printf '%q' "$command") > out/$name-run.log 2>&1 < /dev/null &)"
      exit
    fi
    $SSH "$HOST" "cd $R && $command" || status=$?
    if [[ "${KADE_GPU_REMOTE_ONLY:-0}" != 1 ]]; then
      rsync -a -e "$SSH" "$HOST:$R/out/$name*" "$(dirname "$out")/" || exit "$((status > 0 ? status : 1))"
    fi
    exit "$status" ;;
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
    rsync -aR -e "$SSH" package.json pnpm-lock.yaml tsconfig.json src story/barks.json tools/profile-compare.mjs tools/tests \
      public/harbor/district.json public/city/audio/voice-index.json public/city/buildings/index.json \
      public/city/garage/specs.json public/city/melt/garage public/city/hero "$HOST:$R/check/"
    $SSH "$HOST" "cd $R/check && npx --yes pnpm@10 install --frozen-lockfile && npx --yes pnpm@10 check && node --experimental-strip-types --test tools/tests/*.test.mjs" ;;
  sync) pnpm exec vite build --logLevel error; $SSH "$HOST" "mkdir -p $R/game $R/scripts $R/out"; rsync -a --delete -e "$SSH" dist/ "$HOST:$R/game/"; rsync -a -e "$SSH" scripts/shot.mjs scripts/play.mjs scripts/remote-run.sh "$HOST:$R/scripts/" ;;
  shot) q="$2"; out="$3"; shift 3; args=$(printf '%q ' "$@"); name=$(basename "$out" .png); try() { for _ in 1 2 3 4 5 6 7 8; do "$@" && return 0; sleep 12; done; return 1; }
    try $SSH "$HOST" "cd $R && (setsid nohup env KADE_SOFTWARE=${KADE_SOFTWARE:-0} KADE_URL='${KADE_URL:-}' bash scripts/remote-run.sh $name '$q' $args >/dev/null 2>&1 &)"; for _ in $(seq 1 90); do sleep 8; $SSH "$HOST" "tail -1 $R/out/$name.txt" 2>/dev/null | grep -q '^done$' && break; done
    try rsync -a -e "$SSH" "$HOST:$R/out/$name*" "$(dirname "$out")/"; cat "$(dirname "$out")/$name.txt" ;;
esac
