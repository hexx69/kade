#!/usr/bin/env bash
set -euo pipefail
exec 9>"$HOME/kade-build/audio/studio/gpu.lock"
flock 9
export CHROME=$(find ../../web/chrome -type f -name chrome | head -1)
export TMPDIR="$PWD/tmp"
system_icd=/usr/share/vulkan/icd.d/nvidia_icd.json
gpu_flags='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
cpu_flags='--use-angle=swiftshader --use-webgpu-adapter=swiftshader --disable-dev-shm-usage --enable-unsafe-swiftshader --no-sandbox'
port=5489
node scripts/play.mjs game "$port" > out/server.log 2>&1 9>&- &
server=$!
trap 'kill "$server"' EXIT
sleep 1
first_attempt=1
for view in "$@"; do
  accepted=false
  for ((attempt=first_attempt; attempt<=6; attempt++)); do
    extra=""
    rm -f "out/${view%%&*}.png"
    if [[ $attempt == 3 ]]; then
      unset VK_ICD_FILENAMES VK_DRIVER_FILES
      export CHROME_FLAGS="$cpu_flags"
    elif (( attempt >= 4 )); then
      extra="&webgl"
      if (( attempt == 4 )); then
        export VK_ICD_FILENAMES="$system_icd" VK_DRIVER_FILES="$system_icd"
        export CHROME_FLAGS="$gpu_flags"
      else
        unset VK_ICD_FILENAMES VK_DRIVER_FILES
        export CHROME_FLAGS="$cpu_flags"
      fi
    else
      export VK_ICD_FILENAMES="$system_icd" VK_DRIVER_FILES="$system_icd"
      export CHROME_FLAGS="$gpu_flags"
      if [[ $attempt == 2 ]]; then
        export CHROME_FLAGS="$gpu_flags --enable-dawn-features=allow_unsafe_apis"
      fi
    fi
    timeout 90 systemd-run --user --scope -q -p MemoryMax=4500M -p MemorySwapMax=0 \
      taskset -c 16-23 node scripts/shot.mjs "http://localhost:$port/hound.html?view=$view&res=1&phase=0$extra" \
      "out/${view%%&*}.png" --size 1920x1080 --wait 1800 \
      --eval '(async () => { const end = performance.now() + 30000; while ((window.hound?.frames ?? 0) < 3 && performance.now() < end) await new Promise(r => setTimeout(r, 125)); return window.hound?.frames >= 3 ? window.hound : {error:"render timed out"}; })()' > "out/${view%%&*}.txt" 2>&1 || cat "out/${view%%&*}.txt"
    tail -5 "out/${view%%&*}.txt"
    log="out/${view%%&*}.txt"
    shot="out/${view%%&*}.png"
    # An adapter can report WebGPU even when its lost device produced a blank canvas.
    if [[ -f "$shot" ]] && (( $(stat -c %s "$shot") > 25000 )) &&
      ! rg -q '\[EXCEPTION\]|GPUValidationError' "$log"; then
      if rg -q '"backend":"WebGPU"' "$log"; then
        accepted=true
        first_attempt=$attempt
        break
      elif (( attempt >= 4 )) && rg -q '"backend":"WebGL2 fallback"' "$log"; then
        accepted=true
        first_attempt=$attempt
        break
      fi
    fi
  done
  "$accepted"
done
