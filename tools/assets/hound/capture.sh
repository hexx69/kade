#!/usr/bin/env bash
set -euo pipefail
exec 9>"$HOME/kade-build/audio/studio/gpu.lock"
flock 9
export CHROME=${CHROME:-$(find ../../web/chrome -type f -name chrome | head -1)}
export TMPDIR="$PWD/tmp"
system_icd=/usr/share/vulkan/icd.d/nvidia_icd.json
gpu_flags='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
cpu_flags='--use-angle=swiftshader --use-webgpu-adapter=swiftshader --disable-dev-shm-usage --enable-unsafe-swiftshader --no-sandbox'
port=${KADE_HOUND_PORT:-5489}
node scripts/play.mjs game "$port" > out/server.log 2>&1 9>&- &
server=$!
trap 'kill "$server"' EXIT
sleep 1
first_attempt=${KADE_HOUND_FIRST_ATTEMPT:-1}
for shot_spec in "$@"; do
  # NAME=VIEW&phase=... gives fixed poses distinct evidence filenames.
  if [[ "$shot_spec" =~ ^([a-zA-Z0-9_-]+)=(.+)$ ]]; then
    name=${BASH_REMATCH[1]}
    view=${BASH_REMATCH[2]}
  else
    view=$shot_spec
    name=${shot_spec%%&*}
  fi
  if [[ "$view" != *phase=* ]]; then view="$view&phase=0"; fi
  accepted=false
  for ((attempt=first_attempt; attempt<=6; attempt++)); do
    extra=""
    rm -f "out/${name}.png"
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
      taskset -c 16-23 node scripts/shot.mjs "http://localhost:$port/hound.html?view=$view&res=1$extra" \
      "out/${name}.png" --size 1920x1080 --wait 1800 \
      --eval '(async () => { const end = performance.now() + 30000; while ((window.hound?.frames ?? 0) < 3 && performance.now() < end) await new Promise(r => setTimeout(r, 125)); return window.hound?.frames >= 3 ? window.hound : {error:"render timed out"}; })()' > "out/${name}.txt" 2>&1 || cat "out/${name}.txt"
    tail -5 "out/${name}.txt"
    log="out/${name}.txt"
    shot="out/${name}.png"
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
