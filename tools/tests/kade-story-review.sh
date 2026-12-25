#!/usr/bin/env bash
set -euo pipefail
mode=${1:-views}
export mode
exec ../bin/heavy bash -euo pipefail -c '
mkdir -p tmp pictures
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L ../kade2/chrome -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
export CHROME_FLAGS="--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox"
cat > tmp/story-vite.mjs <<VITE
export default {
  cacheDir: "tmp/vite-cache",
  optimizeDeps: { entries: ["kade.html"] },
  server: { hmr: false, fs: { allow: [".."] } }
};
VITE
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => {console.log(s.address().port); s.close();});'"'"')
node_modules/.bin/vite --config tmp/story-vite.mjs --port "$port" --strictPort > "pictures/$mode-vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for i in {1..50}; do if curl -fsS "http://127.0.0.1:$port/kade.html" >/dev/null 2>&1; then break; fi; sleep .3; done
args=(--keys --no-shot --wait 1000)
res=1
extra=""
if [[ "$mode" == views ]]; then
  args+=(--size 1920x1080 --gap 350 --strip "$(cat tools/tests/kade-story-views.js);;$(node -e '"'"'console.log(Array.from({length:15},(_,i)=>"storyView("+i+")").join(";;"))'"'"')")
else
  res=.85
  if [[ "$mode" == finish ]]; then extra="&storyCheckpoint"; fi
  args+=(--size 1280x720 --audio-data --eval "$(cat tools/tests/kade-story-film.js)")
fi
flock -w 300 ~/kade-build/audio/studio/gpu.lock timeout 900 node scripts/shot.mjs "http://127.0.0.1:$port/kade.html?capture&res=$res&live$extra" "pictures/$mode.png" "${args[@]}" > "pictures/$mode.log" 2>&1
'
