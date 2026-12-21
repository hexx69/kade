#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
host=imai-ssh.hiteshraj.com
root=kade-build/assets
ssh -o BatchMode=yes "$host" 'mkdir -p ~/kade-build/assets/tools ~/kade-build/assets/out'
rsync -a tools/assets/ "$host:$root/tools/"
node --experimental-strip-types tools/assets/contract.mjs | ssh -o BatchMode=yes "$host" "cat > $root/contract.json"
scp -q docs/ASSETS.md "$host:$root/ASSETS.md"
ssh -o BatchMode=yes "$host" bash "$root/tools/run.sh" "$@"
rsync -a --delay-updates --delete-after "$host:$root/out/" public/packs/
