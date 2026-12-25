#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
host=${KADE_BUILD_HOST:?Set KADE_BUILD_HOST to the shared render host}
location=kade-build/after-kade/kade2
build=.cache/kade-lab
game=${KADE_GAME_DIR:-game}
[[ $game =~ ^[a-z0-9_-]+$ ]]
report=${KADE_REVIEW_DIR:-.cache/kade-review}
mkdir -p "$report"
if [[ ${1:-} == build ]]; then
    KADE_LAB_ENTRY="$PWD/lab/kade.html" pnpm exec vite build lab --config tools/assets/kade/vite.config.mjs \
        --base ./ --outDir "$PWD/$build" --emptyOutDir --logLevel error
    ssh "$host" "cd $location && mkdir -p $game scripts && ln -sfn ../../web/chrome chrome"
    rsync -a --delete "$build/" "$host:$location/$game/"
    rsync -a scripts/{shot,play}.mjs tools/assets/kade/server-shot.sh "$host:$location/scripts/"
    shift
fi
if [[ ${1:-} == suite ]]; then
    shift
    steps=''
    for view in "$@"; do
        [[ $view =~ ^[a-z0-9_-]+$ ]]
        steps+="${steps:+;;}kadeReview.show('$view',${KADE_TIME:-.37})"
    done
    q="$(printf %q "view=front&plate&t=.37${KADE_QUERY:-}")"
    remote_steps="$(printf %q "$steps")"
    outcome=0
    batch="suite-$(date +%s)"
    extra=''
    if [[ ${KADE_RECORD:-} == walk || ${KADE_RECORD:-} == run ]]; then
        recording="$(printf %q "(async () => { kadeReview.show('$KADE_RECORD', 0); return {backend: kadeReview.backend, audio: await kadeReview.record(10.5)}; })()")"
        extra="--eval $recording --audio-data"
    fi
    ssh "$host" "cd $location && KADE_SOFTWARE=${KADE_SOFTWARE:-0} KADE_GAME_DIR=$game KADE_RENDER_BACKEND=${KADE_RENDER_BACKEND:-} ../bin/heavy bash scripts/server-shot.sh $batch $q --strip $remote_steps --gap 850 --no-shot $extra" || outcome=$?
    list="$batch.log"
    convert=''
    i=0
    for view in "$@"; do
        ((i+=1))
        image="$batch-$i"
        convert+="ffmpeg -hide_banner -loglevel error -y -i pictures/$image.png -q:v 2 pictures/$image.jpg && "
        list+=$'\n'"$image.jpg"
    done
    ssh "$host" "cd $location && $convert true"
    if [[ -n $extra ]]; then list+=$'\n'"$batch.webm"; fi
    rsync -a --files-from=<(printf '%s\n' "$list") "$host:$location/pictures/" "$report/"
    i=0
    for view in "$@"; do
        ((i+=1))
        mv "$report/$batch-$i.jpg" "$report/$view.jpg"
    done
    mv "$report/$batch.log" "$report/suite.log"
    if [[ -n $extra ]]; then mv "$report/$batch.webm" "$report/motion.webm"; fi
    exit "$outcome"
fi
if [[ ${1:-} == record ]]; then
    shift
    view=${1:-walk}
    [[ $view == walk || $view == run ]]
    q="$(printf %q "view=$view&plate&t=0")"
    record="$(printf %q '(async () => ({backend: kadeReview.backend, audio: await kadeReview.record(10.5)}))()')"
    ssh "$host" "cd $location && KADE_SOFTWARE=${KADE_SOFTWARE:-0} KADE_GAME_DIR=$game KADE_RENDER_BACKEND=${KADE_RENDER_BACKEND:-} ../bin/heavy bash scripts/server-shot.sh motion $q --eval $record --audio-data --no-shot"
    rsync -a "$host:$location/pictures/motion.webm" "$report/"
    exit
fi
for view in "$@"; do
    [[ $view =~ ^[a-z0-9_-]+$ ]]
    query="view=$view&plate&t=${KADE_TIME:-.37}${KADE_QUERY:-}"
    quoted="$(printf %q "$query")"
    ssh "$host" "cd $location && KADE_SOFTWARE=${KADE_SOFTWARE:-0} KADE_GAME_DIR=$game KADE_RENDER_BACKEND=${KADE_RENDER_BACKEND:-} ../bin/heavy bash scripts/server-shot.sh $view $quoted"
    rsync -a "$host:$location/pictures/$view.png" "$host:$location/pictures/$view.log" "$report/"
done
