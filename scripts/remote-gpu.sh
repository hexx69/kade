#!/usr/bin/env bash
# Called under the shared GPU queue from the isolated run directory.
set -euo pipefail
name="$1"; query="$2"; shift 2
chrome=$(find ../../web/chrome -type f -name chrome -print -quit 2>/dev/null || true)
if [[ -z "$chrome" ]]; then
  chrome=$(command -v google-chrome || command -v chromium)
fi
export CHROME="$chrome"
export CHROME_FLAGS='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
if [[ -r /usr/share/vulkan/icd.d/nvidia_icd.json ]]; then
  export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json VK_DRIVER_FILES=/usr/share/vulkan/icd.d/nvidia_icd.json
fi
nvidia-smi --query-gpu=name,memory.total,memory.used,memory.free --format=csv
nvidia-smi --query-gpu=timestamp,memory.used,memory.free --format=csv -l 2 > "out/$name-vram.csv" &
vram=$!
port=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
access=0
for arg in "$@"; do
  if [[ "$arg" == --startup ]]; then access=1; fi
done
KADE_ACCESS_LOG=$access node source/scripts/play.mjs source/dist "$port" > "out/$name-server.log" 2>&1 &
server=$!
trap 'kill "$server" "$vram" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  if curl -fsS --max-time 1 "http://localhost:$port/" >/dev/null 2>&1; then break; fi
  sleep 1
done
timeout 600 node source/scripts/shot.mjs "http://localhost:$port/$query" "out/$name.png" "$@" 2>&1 | tee "out/$name.txt"
nvidia-smi --query-gpu=name,memory.total,memory.used,memory.free --format=csv
