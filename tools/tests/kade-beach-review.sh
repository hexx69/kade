#!/usr/bin/env bash
# Run in the beach workspace on the shared WebGPU server.
set -euo pipefail
export REVIEW_MODE=${1:-views}
export REVIEW_ROUND=${2:-1}
exec ../bin/heavy bash -euo pipefail -c '
mkdir -p tmp pictures
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L ../kade2/chrome -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
export CHROME_FLAGS="--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox"
cat > tmp/review-vite.mjs <<VITE
export default {
  cacheDir: "tmp/vite-cache",
  optimizeDeps: { entries: ["kade.html"] },
  server: { hmr: false, fs: { allow: [".."] } }
};
VITE
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => {console.log(s.address().port); s.close()});'"'"')
node_modules/.bin/vite --config tmp/review-vite.mjs --port "$port" --strictPort > "pictures/$REVIEW_MODE-$REVIEW_ROUND-vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for i in {1..50}; do if curl -fsS "http://127.0.0.1:$port/kade.html" >/dev/null 2>&1; then break; fi; sleep .3; done
size=1920x1080
query="capture&res=1"
flags=()
if [[ "$REVIEW_MODE" == film ]]; then
  query="$query&live"
  size=1280x720
  flags=(--keys --audio-data --no-shot)
fi
flock -w 300 ~/kade-build/audio/studio/gpu.lock timeout 150 node scripts/shot.mjs   "http://127.0.0.1:$port/kade.html?$query" "pictures/$REVIEW_MODE-$REVIEW_ROUND.png" --size "$size" --wait 2500 "${flags[@]}"   --eval "$(cat "tools/tests/kade-beach-$REVIEW_MODE.js")" > "pictures/$REVIEW_MODE-$REVIEW_ROUND.log" 2>&1
'
