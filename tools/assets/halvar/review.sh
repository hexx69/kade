#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
round=${1:?Pass a round directory}
hero=${2:-halvar}
mode=${3:-standard}
[[ $round =~ ^[a-z0-9-]+$ && $hero =~ ^(halvar|kade)$ ]]
exec ../bin/heavy bash -euo pipefail -c '
round=$1
hero=$2
mode=$3
mkdir -p "pictures/$round" tmp
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L ../kade2/chrome -type f -name chrome -print -quit)"
export CHROME_FLAGS="--use-angle=swiftshader --enable-unsafe-swiftshader --disable-dev-shm-usage --no-sandbox"
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });'"'"')
node node_modules/vite/bin/vite.js --config vite.config.mjs --port "$port" --strictPort >"pictures/$round/vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for ((i=0; i<30; i++)); do
    if curl -fsS "http://127.0.0.1:$port/lab/$hero.html" >/dev/null 2>&1; then break; fi
    sleep .2
done
shot() {
  local query=$1 dest=$2 strip=$3
  flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 95 node ../kade2/scripts/shot.mjs \
    "http://127.0.0.1:$port/lab/$hero.html?webgl&$query" "pictures/$round/$dest.png" \
    --size 1920x1080 --wait 6200 --gap 500 --strip "$strip" --no-shot \
    --eval '"'"'((() => { if (!kadeReview.ready) throw Error("Render unavailable"); return {ready:true, backend:kadeReview.backend}; })())'"'"'
}
if [[ $mode == silhouette ]]; then
  shot "plate&pair&silhouette&t=.37" silhouette '"'"'kadeReview.show("front",.37,"middle");;kadeReview.show("far",.37);;kadeReview.show("distant",.37)'"'"'
  python3 review.py "pictures/$round" lab/concepts/halvar.jpg silhouette
  exit
fi
if [[ $hero == kade ]]; then
  shot "plate&t=.37" pose '"'"'kadeReview.show("front",.37,"near");;kadeReview.show("side",.37,"near");;kadeReview.show("back",.37,"near");;kadeReview.show("face",.37);;kadeReview.show("jacket",.37);;kadeReview.show("boots",.37);;kadeReview.show("run",.16);;kadeReview.show("crouch",.37);;kadeReview.show("armsup",.37);;kadeReview.show("sit",.37);;kadeReview.show("far",.37)'"'"'
  python3 ../kade2/review.py "pictures/$round" lab/concepts/kade.jpg pose
  exit
fi
shot "plate&t=.37" pose '"'"'kadeReview.show("front",.37,"near");;kadeReview.show("side",.37,"near");;kadeReview.show("back",.37,"near");;kadeReview.show("face",.37);;kadeReview.show("jacket",.37);;kadeReview.show("cloak",.37);;kadeReview.show("run",.16);;kadeReview.show("run",.56);;kadeReview.show("crouch",.37);;kadeReview.show("armsup",.37);;kadeReview.show("stairs",.40)'"'"'
shot "plate&pair&t=.37" pair '"'"'kadeReview.show("far",.37);;kadeReview.show("distant",.37)'"'"'
python3 review.py "pictures/$round" lab/concepts/halvar.jpg
' review "$round" "$hero" "$mode"
