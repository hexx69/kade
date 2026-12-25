#!/usr/bin/env bash
# Rebuild inside ~/kade-build/after-kade/kade on the shared host.
set -euo pipefail
case "$PWD" in "$HOME/kade-build/after-kade/kade") ;; *) echo "Run in the Kade build folder" >&2; exit 1 ;; esac
export KADE_INPUT="$PWD/inputs"
export KADE_OUT="$PWD/out"
export BLENDER_USER_EXTENSIONS="$PWD/extensions"
export BLENDER_USER_CONFIG="$PWD/config"
blender=../../assets/runtime/blender-4.5.16-linux-x64/blender
ktx="$HOME/kade-build/pack/ktx/usr"
export LD_LIBRARY_PATH="$ktx/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p "$KADE_OUT"
nice taskset -c 0-15 "$blender" -b -t 12 --python-exit-code 1 -P build.py >build.log 2>&1 || { tail -45 build.log; exit 1; }
nice taskset -c 0-15 python3 textures.py "$KADE_INPUT" "$KADE_OUT"
for image in skin fabric boots eyes hair; do
    args=(--encode etc1s --qlevel 185)
    if [[ $image == skin ]]; then args=(--encode uastc --uastc_quality 2 --uastc_rdo_l 1.25 --zcmp 6); fi
    nice taskset -c 0-15 "$ktx/bin/toktx" --t2 --genmipmap --threads 10 --assign_oetf srgb \
        "${args[@]}" "$KADE_OUT/$image.ktx2" "$KADE_OUT/$image.png"
done
python3 pack.py "$KADE_INPUT" "$KADE_OUT" "$KADE_OUT/kade-raw.glb"
