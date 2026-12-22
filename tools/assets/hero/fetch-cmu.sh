#!/usr/bin/env bash
set -euo pipefail
target=${1:?CMU destination required}
mkdir -p "$target"
base=https://huggingface.co/datasets/codepawl/cmu-mocap-glb/resolve/main/skeleton
while read -r id slug; do
  file="$target/$id.glb"
  if ! test -s "$file"; then
    curl -fsSL --max-time 60 --retry 3 "$base/${id}-$slug/${id}-${slug}_skeleton.glb" -o "$file.part"
    head -c 4 "$file.part" | grep -q '^glTF$'
    mv "$file.part" "$file"
  fi
done <<'TAKES'
02_05 punch-strike
127_24 run-dive-over-roll-run
125_06 free-style
TAKES
