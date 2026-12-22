#!/usr/bin/env bash
# Stage a complete ordered review of the independent browser gate.
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
remote=imai-ssh.hiteshraj.com:kade-build/assets/work
port=${KADE_ASSET_GATE_PORT:-48743}
work="$(mktemp -d /tmp/kade-round2-gate.XXXXXX)"
mkdir -p "$work/web/scripts" "$work/cache"
cp scripts/check-packs.html "$work/web/scripts/"
for file in public/packs/*.kpk; do
    ln "$file" "$work/cache/$(basename "$file")" 2>/dev/null || ln -s "$root/$file" "$work/cache/$(basename "$file")"
done
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$work/web" > "$work/http.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; rm -rf -- "$work"' EXIT
for stage in "$@"; do
    mkdir -p "$work/$stage"
    rsync -a --size-only --link-dest="$work/cache" "$remote/$stage/" "$work/$stage/"
    unlink "$work/web/packs" 2>/dev/null || true
    ln -s "$work/$stage" "$work/web/packs"
    scripts/gpu.sh assets node scripts/shot.mjs "http://127.0.0.1:$port/scripts/check-packs.html" "$work/$stage.png" \
        --size 320x200 --wait 600 --eval 'globalThis.result' | tee "$work/$stage.log"
    node --input-type=module - "$work/$stage.log" "$work/$stage/index.json" "$work/$stage" <<'JS'
import fs from 'node:fs';
import path from 'node:path';
const [log,index,dir]=process.argv.slice(2);
const outputs=fs.readFileSync(log,'utf8').split('\n').filter(x=>x.startsWith('eval: '));
if(outputs.length!==1 || JSON.parse(outputs[0].slice(6))?.failed!==0) {
  throw Error('Independent browser gate did not pass');
}
const manifest=JSON.parse(fs.readFileSync(index,'utf8'));
let slots=0;
for (const {url} of manifest.packs) {
  const b=fs.readFileSync(path.join(dir,path.basename(url)));
  const {meshes}=JSON.parse(b.toString('utf8',8,8+b.readUInt32LE(4)));
  for(const {lods} of meshes) slots+=lods.length;
}
const renderer=await import('./src/render/consts.ts');
const {MESH}=await import('./src/shared/contract.ts');
const capacity=(renderer.drawBucketCapacity?.(manifest.catalog.length) ?? renderer.DRAW_BUCKETS)-MESH.COUNT;
if(!capacity || slots>capacity) throw Error(`Asset draw buckets ${slots}/${capacity}`);
console.log(`Asset draw buckets ${slots}/${capacity}`);
JS
    for file in "$work/$stage/"*.kpk; do
        if [[ ! -e "$work/cache/$(basename "$file")" ]]; then
            ln "$file" "$work/cache/$(basename "$file")"
        fi
    done
    if [[ "$stage" == round2-sedan || "$stage" == round2-street ]]; then
        # Keep standalone manifests for review as well as the live assembly.
        rsync -a --ignore-existing "$work/$stage/"*.kpk public/packs/
        cp "$work/$stage/index.json" "public/packs/${stage#round2-}.json"
    else
        rsync -a --ignore-existing "$work/$stage/"*.kpk public/packs/
        if [[ "$stage" == round6-* ]]; then
            cp "$work/$stage/planned.json" public/packs/planned.round6.tmp
            mv public/packs/planned.round6.tmp public/packs/planned.json
        fi
        cp "$work/$stage/index.json" public/packs/index.round2.tmp
        mv public/packs/index.round2.tmp public/packs/index.json
        printf '%s\n' "$stage published"
    fi
done
