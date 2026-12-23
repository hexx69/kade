#!/usr/bin/env bash
# Runs on the server: opens the game folder in a browser on the graphics card. Args: <name> <query> <shot.mjs options...>. Everything lands in out/.
cd "$(dirname "$0")/.." || exit 1; name="$1"; q="$2"; shift 2; exec 9>run.lock; flock 9; rm -f out/"$name"*
export CHROME=$(find chrome -type f -name chrome | head -1)
system_icd=/usr/share/vulkan/icd.d/nvidia_icd.json
if [[ -r $system_icd ]]; then
  export VK_ICD_FILENAMES=$system_icd VK_DRIVER_FILES=$system_icd
else
  export LD_LIBRARY_PATH="$PWD/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" VK_ICD_FILENAMES=$PWD/icd.json VK_DRIVER_FILES=$PWD/icd.json
fi
export CHROME_FLAGS='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
if [[ $KADE_SOFTWARE == 1 ]]; then
  unset VK_ICD_FILENAMES VK_DRIVER_FILES
  export CHROME_FLAGS="--use-angle=swiftshader --use-webgpu-adapter=swiftshader --disable-dev-shm-usage --enable-unsafe-swiftshader --no-sandbox"
fi
node scripts/play.mjs game 5390 >/dev/null 2>&1 & srv=$!; sleep 1
timeout 600 systemd-run --user --scope -q -p MemoryMax=4500M -p MemorySwapMax=0 taskset -c 16-23 node scripts/shot.mjs "${KADE_URL:-http://localhost:5390/}$q" "out/$name.png" "$@" > "out/$name.txt" 2>&1; kill $srv; echo done >> "out/$name.txt"
