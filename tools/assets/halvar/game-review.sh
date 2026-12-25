#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
exec ../bin/heavy bash -euo pipefail -c '
round=$1
mode=$2
mkdir -p "pictures/$round" tmp
export TMPDIR="$PWD/tmp"
export CHROME="$(find -L ../kade2/chrome -type f -name chrome -print -quit)"
export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json
export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
export CHROME_FLAGS="--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox"
port=$(node -e '"'"'const s = require("net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });'"'"')
node node_modules/vite/bin/vite.js --config vite.config.mjs --port "$port" --strictPort >"pictures/$round/vite.log" 2>&1 &
server=$!
trap '"'"'kill "$server" 2>/dev/null || true'"'"' EXIT
for ((i=0; i<30; i++)); do
    if curl -fsS "http://127.0.0.1:$port/kade.html" >/dev/null 2>&1; then break; fi
    sleep .2
done
if [[ $mode == portraits ]]; then
  flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 155 node ../kade2/scripts/shot.mjs \
    "http://127.0.0.1:$port/kade.html?capture&res=1" "pictures/$round/game.png" --wait 14000 \
    --size 1920x1080 --no-shot --gap 180 \
    --do '"'"'import("/pose.js")'"'"' \
    --strip '"'"'halvarFrame("front");;halvarFrame("side");;halvarFrame("back");;halvarFrame("face");;halvarFrame("mail");;halvarFrame("sword");;halvarFrame("guard");;halvarFrame("run");;halvarFrame("crouch");;halvarFrame("far");;halvarFrame("distant")'"'"'
  python3 review.py "pictures/$round" lab/concepts/halvar.jpg game
  exit
fi
flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 105 node ../kade2/scripts/shot.mjs \
  "http://127.0.0.1:$port/kade.html?capture&res=1" "pictures/$round/frame.png" --wait 14000 \
  --size 1920x1080 --no-shot --gap 400 \
  --do '"'"'kade.world.active=1; document.querySelector("#menu").hidden=true; window.reviewFrame=async (side=-1)=>{const h=kade.active(),{x,y,z}=h.pos;kade.view.frame={eye:[x+side*2.6,y+1.34,z-2.0],at:[x,y+.87,z],fov:43};await kade.view.draw(kade.world,1);return {action:h.action,height:y,traverse:h.move.kind}}'"'"' \
  --strip '"'"'(async()=>{kade.put(2,4.03,11,0);kade.world.camera.yaw=0;await kade.sim(120,c=>{c.moveY=1;c.walk=true});return await reviewFrame()})();;(async()=>{await kade.sim(120,c=>{c.moveY=1;c.run=true});return await reviewFrame()})();;(async()=>{kade.put(0,.09,-8.5,0);await kade.sim(118,c=>{c.moveY=1;c.walk=true});return await reviewFrame(1)})();;(async()=>{kade.put(5,4.03,6.75,0);await kade.sim(32,(c,n)=>{c.moveY=1;c.jump=n===9});return await reviewFrame(1)})();;(async()=>{await kade.sim(36,c=>{c.moveY=1});return await reviewFrame(1)})();;(async()=>{await kade.sim(180);return await reviewFrame()})()'"'"' \
  --eval '"'"'({backend:kade.view.backend, heroes:kade.view.figures.map(f=>f.root.children[0].name), simulationSteps:kade.world.steps})'"'"'
flock -w 300 "$HOME/kade-build/audio/studio/gpu.lock" timeout 90 node ../kade2/scripts/shot.mjs \
  "http://127.0.0.1:$port/kade.html?capture&res=1" "pictures/$round/motion.png" \
  --size 1920x1080 --wait 14000 --no-shot --audio-data --eval "$(cat record.js)"
' review "${1:-game}" "${2:-motion}"
