#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
hero=${1:?Pass a hero}
round=${2:?Pass a round}
motion=${3:-no}
[[ $hero =~ ^(kade|halvar)$ && $round =~ ^[a-z0-9-]+$ ]]
exec "$HOME/kade-build/after-kade/bin/heavy" bash -euo pipefail -c '
hero=$1
round=$2
motion=$3
mkdir -p "pictures/$round" tmp
export TMPDIR="$PWD/tmp"
kade_build="$HOME/kade-build/after-kade/kade2"
export CHROME="$(find -L "$kade_build/chrome" -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
export CHROME_FLAGS="--enable-features=Vulkan,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox"
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });'"'"')
node node_modules/vite/bin/vite.js --config vite.config.mjs --port "$port" --strictPort >"pictures/$round/vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for ((i=0; i<30; i++)); do
  if curl -fsS "http://127.0.0.1:$port/kade.html" >/dev/null 2>&1; then break; fi
  sleep .2
done
args=
for shot in "0,1.30" ".63,1.30" "1.57,1.30" ".43,1.5" ".43,3" ".43,8" ".43,15" \
            "0,1.30,\"blink\"" "0,1.30,\"speech\"" "0,1.30,\"left\"" \
            "0,1.30,\"right\"" "0,1.30,\"anger\"" "0,1.30,\"pain\"" ".63,3,\"silhouette\"" "-.59,1.5,\"kit\""; do
  args+="headFrame(\"$hero\",$shot);;"
done
extra=()
prepare="import(\"/head-frames.js\")"
if [[ $motion == yes ]]; then
  extra=(--audio-data --eval "headMotion(\"$hero\")")
  prepare+=";;headSaveForReload(\"$hero\");;"
  prepare+="(async()=>{const deadline=Date.now()+40000;while(!window.kade&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));if(kade.active().name!==\"$hero\"||Math.abs(kade.active().pos.x-1.8)>.02)throw Error(\"The saved hero did not reload\");sessionStorage.setItem(\"head-proof-reloaded\",\"$hero\");await import(\"/head-frames.js\")})()"
fi
flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 210 node "$kade_build/scripts/shot.mjs" \
  "http://127.0.0.1:$port/kade.html?capture&res=1" "pictures/$round/head.png" \
  --wait 13000 --size 1920x1080 --no-shot --gap 160 \
  --do "$prepare" --strip "${args%;;}" "${extra[@]}"
python3 head-sheet.py "pictures/$round" "lab/concepts/$hero.jpg" "$hero"
if [[ $motion == yes ]]; then
  ffmpeg -v error -y -threads 2 -i "pictures/$round/head.webm" -filter_threads 1 \
    -vf "fps=1/1.8,scale=320:-1,tile=3x2" -frames:v 1 "pictures/$round/motion.jpg"
fi
' review "$hero" "$round" "$motion"
