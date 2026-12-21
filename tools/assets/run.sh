#!/usr/bin/env bash
set -euo pipefail
cd "$HOME/kade-build/assets"
export PYTHONPATH="$PWD/tools:$PWD/runtime/blender-py"
export KADE_CONTRACT="$PWD/contract.json"
export KADE_REGISTER="$PWD/ASSETS.md"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
exec nice runtime/blender-4.5.16-linux-x64/blender -b -t 1 --factory-startup --disable-autoexec --python-use-system-env --python-exit-code 1 --python "tools/$1" -- "${@:2}"
