#!/usr/bin/env bash
# Run from the fight workspace on the shared WebGPU server.
set -euo pipefail
mode=${1:-probe}
export REVIEW_MODE="$mode"
exec ../bin/heavy bash -euo pipefail -c '
mkdir -p tmp pictures
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L ../kade2/chrome -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
export CHROME_FLAGS="--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox"
printf "export default {cacheDir: \"tmp/vite-cache\", optimizeDeps: {entries: [\"kade.html\"]}, server: {hmr:false}};\n" > tmp/review-vite.mjs
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });'"'"')
node node_modules/vite/bin/vite.js --config tmp/review-vite.mjs --port "$port" --strictPort > "pictures/$REVIEW_MODE-vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for i in {1..30}; do if curl -fsS "http://127.0.0.1:$port/kade.html" >/dev/null 2>&1; then break; fi; sleep .3; done
flags=(--size 1920x1080 --wait 3000 --keys)
query="capture&live&res=1"
if [[ "$REVIEW_MODE" == won || "$REVIEW_MODE" == lost || "$REVIEW_MODE" == crab ]]; then
  flags=(--size 1280x720 --wait 3000 --keys --audio-data --no-shot)
elif [[ "$REVIEW_MODE" == poses || "$REVIEW_MODE" == crab-views ]]; then
  query="capture&res=1"
fi
script=tools/tests/kade-fight-review.js
if [[ "$REVIEW_MODE" == crab ]]; then script=tools/tests/kade-crab-review.js; fi
if [[ "$REVIEW_MODE" == crab-views ]]; then script=tools/tests/kade-crab-views.js; fi
if [[ "$REVIEW_MODE" == poses ]]; then script=tools/tests/kade-fight-poses.js; fi
flock -w 300 ~/kade-build/audio/studio/gpu.lock timeout 155 node ../kade2/scripts/shot.mjs \
  "http://127.0.0.1:$port/kade.html?$query" "pictures/$REVIEW_MODE.png" "${flags[@]}" \
  --eval "globalThis.reviewMode = \"$REVIEW_MODE\"; $(cat "$script")" > "pictures/$REVIEW_MODE.log" 2>&1
'
