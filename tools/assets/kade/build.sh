#!/usr/bin/env bash
# Run from the dedicated server checkout. The shared wrapper caps the whole build.
set -euo pipefail
case "$PWD" in "$HOME/kade-build/after-kade/kade2") ;; *) echo "Run in the Kade build folder" >&2; exit 1 ;; esac
exec ../bin/heavy bash -euo pipefail -c '
export KADE_ROOT="$PWD" KADE_INPUT="$PWD/inputs" KADE_OUT="$PWD/out"
export BLENDER_USER_EXTENSIONS="$PWD/extensions" BLENDER_USER_CONFIG="$PWD/config"
ktx="$HOME/kade-build/pack/ktx/usr"
export LD_LIBRARY_PATH="$ktx/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p "$KADE_OUT"
if [[ ${1:-} != paint ]]; then
    ../../assets/runtime/blender-4.5.16-linux-x64/blender -b -t 8 --python-exit-code 1 -P body.py >build.log 2>&1 ||
        { tail -45 build.log; exit 1; }
fi
python3 paint.py "$KADE_ROOT" "$KADE_OUT"
for set in wardrobe skin boots eyes hair; do
    levels=$(ls "$KADE_OUT"/mips/"$set"-*.png | wc -l)
    files=()
    for ((i = 0; i < levels; i++)); do files+=("$KADE_OUT/mips/$set-$i.png"); done
    args=(--encode etc1s --qlevel 227 --clevel 4)
    if [[ $set == wardrobe || $set == skin ]]; then
        args=(--encode uastc --uastc_quality 2 --uastc_rdo_l 1.8 --zcmp 16)
    fi
    "$ktx/bin/toktx" --t2 --mipmap --levels "$levels" --threads 6 --assign_oetf srgb \
        "${args[@]}" "$KADE_OUT/$set.ktx2" "${files[@]}"
done
python3 pack.py "$KADE_OUT" "$KADE_INPUT" "$KADE_OUT/kade-raw.glb"
node compress.mjs "$KADE_OUT/kade-raw.glb" "$KADE_OUT" "$KADE_OUT/kade.glb"
' build "${1:-}"
