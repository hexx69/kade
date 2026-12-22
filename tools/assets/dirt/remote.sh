#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
case "${1:-}" in (*[!a-zA-Z0-9_-]*|'') echo "Usage: $0 capture-name"; exit 2;; esac
name="$1"
mode="${2:-native}"
case "$mode" in native|dawn) ;; *) echo "Use native or dawn"; exit 2;; esac
host="${KADE_BUILD_HOST:?set KADE_BUILD_HOST to the build server}"
output=raw/dirt
stage="$output/stage"
mkdir -p "$stage/scripts"
PAGE=tools/assets/dirt/view.html pnpm exec vite build --config vite.yard.config.ts \
  --outDir "$stage/site" --emptyOutDir --logLevel error
mkdir -p "$stage/site/yard/dirt"
cp "$output"/atlas.json "$output"/*.webp "$stage/site/yard/dirt/"
for model in pigeon-lod.glb washing-lod.glb; do
  if [[ -f "$output/$model" ]]; then cp "$output/$model" "$stage/site/yard/dirt/"; fi
done
for mat in brick_wall_001 painted_metal_shutter old_planks_02 concrete_pavement asphalt_04; do
  target="$stage/site/yard/tex/$mat"
  normal=nor-1k.jpg
  case "$mat" in painted_metal_shutter|old_planks_02|asphalt_04) normal=nor.jpg;; esac
  mkdir -p "$target"
  for file in diff.jpg "$normal"; do
    source="raw/tex/$mat/$file"
    if command -v sips >/dev/null; then
      sips -Z 1024 "$source" --out "$target/$file" >/dev/null
    else
      cp "$source" "$target/$file"
    fi
  done
done
cp scripts/play.mjs scripts/shot.mjs tools/assets/dirt/capture-remote.sh "$stage/scripts/"
# One connection keeps assets, capture and result transfer together on the intermittent tunnel.
COPYFILE_DISABLE=1 tar -czf "$output/yard-upload.tgz" -C "$stage" scripts site
for attempt in 1 2 3; do
  if ssh -o BatchMode=yes -o ConnectTimeout=11 "$host" \
      "set -e; cd ~/kade-build; mkdir -p dirt-yard; cd dirt-yard; mkdir -p out tmp; tar -xzf -; NAME=$name DIRT_MODE=$mode bash scripts/capture-remote.sh >&2; cd out; tar -czf - $name*.png" \
      < "$output/yard-upload.tgz" > "$output/$name.tgz"; then
    tar -xzf "$output/$name.tgz" -C "$output"
    exit 0
  else
    status=$?
  fi
  if [[ $status != 255 && $status != 0 ]]; then exit "$status"; fi
done
exit 1
