#!/usr/bin/env bash
set -euo pipefail
case "$PWD" in "$HOME/kade-build/after-kade/halvar") ;; *) echo "Run in the Halvar build folder" >&2; exit 1;; esac
exec ../bin/heavy bash -euo pipefail -c '
ktx="$HOME/kade-build/pack/ktx/usr"
export LD_LIBRARY_PATH="$ktx/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p out
if [[ ${1:-} != paint ]]; then
    ../../assets/runtime/blender-4.5.16-linux-x64/blender -b -t 8 --python-exit-code 1 -P shape.py >shape.log 2>&1 ||
        { tail -40 shape.log; exit 1; }
fi
python3 engrave.py
for set in wardrobe skin eyes locks; do
    levels=$(ls out/mips/"$set"-*.png | wc -l)
    files=()
    for ((i = 0; i < levels; i++)); do files+=("out/mips/$set-$i.png"); done
    "$ktx/bin/toktx" --t2 --mipmap --levels "$levels" --threads 6 --assign_oetf srgb \
        --encode uastc --uastc_quality 2 --uastc_rdo_l 1.8 --zcmp 16 "out/$set.ktx2" "${files[@]}"
done
node ../kade2/compress.mjs out/halvar-raw.glb out out/halvar.glb
test "$(wc -c <out/halvar.glb)" -lt 5000000
' build "${1:-}"
