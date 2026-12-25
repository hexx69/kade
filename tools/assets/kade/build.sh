#!/usr/bin/env bash
# Rebuild inside ~/kade-build/after-kade/kade2 on the shared host. `build.sh paint` skips the Blender stage.
set -euo pipefail
case "$PWD" in "$HOME/kade-build/after-kade/kade2") ;; *) echo "Run in the Kade build folder" >&2; exit 1 ;; esac
export KADE_ROOT="$PWD" KADE_INPUT="$PWD/inputs" KADE_OUT="$PWD/out"
export BLENDER_USER_EXTENSIONS="$PWD/extensions" BLENDER_USER_CONFIG="$PWD/config"
blender=../../assets/runtime/blender-4.5.16-linux-x64/blender
ktx="$HOME/kade-build/pack/ktx/usr"
export LD_LIBRARY_PATH="$ktx/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p "$KADE_OUT/mips"
if [[ ${1:-} != paint ]]; then
    nice taskset -c 16-31 "$blender" -b -t 12 --python-exit-code 1 -P body.py >build.log 2>&1 || { tail -45 build.log; exit 1; }
    grep -E "^(jacket|trousers|boots|form|head|arms|eyes|teeth) " build.log
fi
nice taskset -c 16-31 python3 -I -c 'import runpy,sys; sys.path.insert(0,"."); sys.argv=["paint.py"]; runpy.run_path("paint.py", run_name="__main__")'
rm -f "$KADE_OUT"/*.ktx2
for set in $(ls "$KADE_OUT"/mips/*-0.png | sed 's#.*/##; s/-0\.png$//'); do
    levels=$(ls "$KADE_OUT"/mips/$set-*.png | wc -l)
    files=()
    for ((i = 0; i < levels; i++)); do files+=("$KADE_OUT/mips/$set-$i.png"); done
    # Drawn strokes fall apart under ETC1S, so the two large surfaces close to the camera use UASTC.
    args=(--encode etc1s --qlevel 225 --clevel 4)
    case $set in
        jacket) args=(--encode uastc --uastc_quality 2 --uastc_rdo_l 2.0 --zcmp 18) ;;
        skin) args=(--encode uastc --uastc_quality 2 --uastc_rdo_l 1.6 --zcmp 18) ;;
    esac
    nice taskset -c 16-31 "$ktx/bin/toktx" --t2 --mipmap --levels "$levels" --threads 12 --assign_oetf srgb \
        "${args[@]}" "$KADE_OUT/$set.ktx2" "${files[@]}"
done
nice taskset -c 16-31 python3 pack.py "$KADE_OUT" "$KADE_INPUT" "$KADE_OUT/kade-raw.glb"
nice taskset -c 16-31 node compress.mjs "$KADE_OUT/kade-raw.glb" "$KADE_OUT" "$KADE_OUT/kade.glb"
ls -l "$KADE_OUT"/*.ktx2
