#!/usr/bin/env bash
# On the build host, from coast/cliff-work:
#   ../../bin/heavy bash build.sh
# Keep these scripts and the dependency link in cliff-work alongside this file.
set -euo pipefail
cd "$(dirname "$0")"
coast=..
blender="$HOME/kade-build/assets/runtime/blender-4.5.16-linux-x64/blender"
mkdir -p bake maps game tmp
export TMPDIR="$PWD/tmp"
for name in rock_face_01 mountainside rock_face_02 namaqualand_cliff_01 boulder_01; do
  baked="$coast/bake"
  if [[ ! -s "$baked/$name.npz" ]]; then
    baked=bake
    if [[ ! -s "$baked/$name.json" ]]; then
      "$blender" -b --factory-startup --python-exit-code 1 --python bake_scan.py -- "$coast/dl" "$baked" "$name" 14000 2600 1024
    fi
  fi
  "$coast/venv/bin/python" -I ink.py "$baked" "$coast/dl" maps "$name"
  cp "maps/$name-tone.webp" game/
done
node pack.mjs "$coast" game
