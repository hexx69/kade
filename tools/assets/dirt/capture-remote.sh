#!/usr/bin/env bash
# Invoked only by remote.sh inside its dedicated build-host directory.
set -euo pipefail
export TMPDIR="$PWD/tmp"
export LD_LIBRARY_PATH="$HOME/kade-build/web/lib"
export VK_ICD_FILENAMES="$HOME/kade-build/web/icd.json" VK_DRIVER_FILES="$HOME/kade-build/web/icd.json"
export CHROME="$(find "$HOME/kade-build/web/chrome" -type f -name chrome | head -1)"
export CHROME_FLAGS=${DIRT_CHROME_FLAGS:-'--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox --disable-dev-shm-usage'}
if [[ "${DIRT_MODE:-native}" == dawn ]]; then
  export CHROME_FLAGS='--enable-features=Vulkan,WebGPUDeveloperFeatures --enable-dawn-features=allow_unsafe_apis --use-angle=vulkan --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox --disable-dev-shm-usage'
fi
exec timeout 55 systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 nice -n 10 bash -s <<'SCOPE'
set -euo pipefail
node scripts/play.mjs site 5393 >out/server.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for _ in {1..20}; do
  if curl -fs -o /dev/null http://localhost:5393/tools/assets/dirt/view.html; then break; fi
  sleep .15
done
kill -0 "$server"
node scripts/shot.mjs http://localhost:5393/tools/assets/dirt/view.html "out/$NAME.png" --size 1280x800 --wait 5600 \
  --strip 'dirtYard.view("wall");;dirtYard.view("road");;dirtYard.view("fence");;dirtYard.view("wide"); dirtYard.light(true);;dirtYard.view("near"); dirtYard.light(false);;dirtYard.view("wide")' \
  --eval 'dirtYard.stats()'
SCOPE
