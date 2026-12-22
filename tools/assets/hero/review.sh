#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
round=${1:?round required}
mkdir -p out
exec 9>out/review.lock
flock 9
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5394 --strictPort > out/server.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
export LD_LIBRARY_PATH="$PWD/../web/lib"
export VK_DRIVER_FILES="$PWD/../web/icd.json"
export VK_ICD_FILENAMES="$VK_DRIVER_FILES"
export CHROME="$(realpath "$(find ../web/chrome -type f -name chrome -print -quit)")"
export CHROME_FLAGS='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:5394/tools/assets/hero/view.html >/dev/null 2>&1 && break
  sleep 1
done
case "$round" in
  1) strip='heroReview.set({time:3.2,angle:"back"});;heroReview.set({time:3.45,angle:"side"});;heroReview.set({time:1.8,angle:"front"})' ;;
  2) strip='heroReview.set({time:8.6,angle:"side",rate:.25});;heroReview.set({time:13.2,angle:"side",rate:.25});;heroReview.set({time:18.4,angle:"back",light:"evening"});;heroReview.set({time:23.9,angle:"side",light:"day",rate:.25})' ;;
  3) strip='heroReview.set({time:1.8,angle:"front",light:"night"});;heroReview.set({time:32.40,angle:"side",light:"evening"});;heroReview.set({time:39.8,angle:"back",light:"day",rate:.25});;heroReview.set({time:45.48,angle:"side",rate:.25})' ;;
  4) strip='heroReview.set({time:1.9,angle:"front",light:"day"});;heroReview.set({time:3.2,angle:"back",light:"day"});;heroReview.set({time:8.2,angle:"side",rate:.25});;heroReview.set({time:13.6,angle:"side",rate:.25});;heroReview.set({time:1.8,angle:"front",light:"night"});;heroReview.set({time:32.4,angle:"side",light:"evening"})' ;;
  actions) strip='heroReview.set({action:"punch_left",time:.23,angle:"side"});;heroReview.set({action:"punch_heavy",time:.43,angle:"front"});;heroReview.set({action:"roll",time:.49,angle:"side"});;heroReview.set({action:"swim_forward",time:.24,angle:"side"});;heroReview.set({action:"car_drive",time:1.2,angle:"side"});;heroReview.set({action:"climb_high",time:.49,angle:"side"})' ;;
  slow)
    strip=
    for angle in back side front; do
      for time in 3.120 3.162 3.204 3.246; do
        strip+="heroReview.set({time:$time,angle:'$angle',light:'day',rate:.25});;"
      done
    done
    ;;
  *) echo "Unknown review round $round" >&2; exit 2 ;;
esac
node scripts/shot.mjs http://127.0.0.1:5394/tools/assets/hero/view.html "out/round-$round.png" --size 960x720 --wait 7500 --gap 450 --strip "$strip" --eval '({webgpu:heroReview.webgpu, ...heroReview.measure(), diagnostics:heroReview.diagnostics(), actions:heroReview.verifyActions()})'
