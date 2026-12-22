#!/usr/bin/env bash
# Pictures as a player gets them: walking and turning from the normal start, no posed cameras.  scripts/look.sh <name> [port]
set -uo pipefail
n=$1; port=${2:-5190}
W='await new Promise(r=>setTimeout(r,'
node scripts/shot.mjs http://localhost:$port/ /tmp/look-$n.png --wait 17000 --click 1500,300 --after 6500 --gap 1500 --strip "(async()=>{await kade.move(0,1,900)})();;(async()=>{kade.look(1.55,0);$W 300))})();;(async()=>{kade.look(1.55,0);$W 300))})();;(async()=>{await kade.move(0,1,3500)})();;(async()=>{kade.look(-1.2,0);await kade.move(0,1,2500)})();;(async()=>{kade.look(-1.2,.12);await kade.move(0,1,2500)})()" 2>&1 | grep -vE 'debug|saved'
python3 - "$n" <<'P'
import subprocess,sys
n=sys.argv[1]
P=f'/tmp/look-{n}'
for i in range(1,7): subprocess.run(['sips','-Z','900',f'{P}-{i}.png'],stdout=subprocess.DEVNULL)
P
