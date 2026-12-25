#!/usr/bin/env bash
# Run inside the dedicated Kade build folder on the shared render host.
set -euo pipefail
view=$1
query=$2
shift 2
name=$view
game=${KADE_GAME_DIR:-game}
[[ $name =~ ^[a-z0-9_-]+$ && $game =~ ^[a-z0-9_-]+$ ]]
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L chrome -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
gpu_flags=${KADE_GPU_FLAGS:-'--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'}
mkdir -p "$TMPDIR" pictures
port=$(node -e 'const server = require("net").createServer(); server.listen(0, "127.0.0.1", () => { console.log(server.address().port); server.close(); });')
node scripts/play.mjs "$game" "$port" >"pictures/$name-server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for ((i=0; i<20; i++)); do
    if curl --silent --fail http://localhost:$port/kade.html >/dev/null; then break; fi
    sleep .2
done
attempts=(1 2 3)
if [[ ${KADE_SOFTWARE:-0} == 1 ]]; then attempts=(2 3); fi
if [[ ${KADE_RENDER_BACKEND:-} == webgl ]]; then attempts=(3); fi
evaluation=(--eval '({ready: kadeReview.ready, backend: kadeReview.backend, status: document.querySelector("#fps").textContent})')
expected='"ready":true'
for arg in "$@"; do
    if [[ $arg == --eval ]]; then
        evaluation=()
        expected='"backend":"Web'
        break
    fi
done
for attempt in "${attempts[@]}"; do
    export CHROME_FLAGS="$gpu_flags"
    if [[ $attempt == 2 || $attempt == 3 ]]; then
        unset VK_ICD_FILENAMES VK_DRIVER_FILES
        CHROME_FLAGS="--use-angle=swiftshader --use-webgpu-adapter=swiftshader --disable-dev-shm-usage --enable-unsafe-swiftshader --no-sandbox"
    else
        export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
        export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
    fi
    capture_query=$query
    if [[ $attempt == 3 ]]; then capture_query="$query&webgl"; fi
    preflight=()
    if [[ $attempt != 3 ]]; then
        preflight=(--do 'if (kadeReview.backend !== "WebGPU" || !kadeReview.ready) throw Error("WebGPU frame unavailable")')
    fi
    code=0
    flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 50 taskset -c 16-23 node scripts/shot.mjs \
        "http://localhost:$port/kade.html?${capture_query}" "pictures/$name.png" --size "${KADE_CAPTURE_SIZE:-1920x1080}" --wait 4700 \
        "${preflight[@]}" "$@" \
        "${evaluation[@]}" \
        >"pictures/$name.log" 2>&1 || code=$?
    if [[ $code == 0 ]] && grep -Fq "$expected" "pictures/$name.log"; then
        tail -3 "pictures/$name.log"
        exit 0
    fi
    cp "pictures/$name.log" "pictures/$name-attempt-$attempt.log"
    cat "pictures/$name.log"
done
exit 1
