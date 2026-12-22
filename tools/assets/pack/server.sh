#!/usr/bin/env bash
# Run from ~/kade-build/pack. All output, caches, and browser profiles stay here.
set -euo pipefail
case "$PWD" in
  "$HOME"/kade-build/pack) ;;
  *) echo "Run from ~/kade-build/pack" >&2; exit 2 ;;
esac
mkdir -p temp
export TMPDIR="$PWD/temp"
export YARD_SOURCE="$PWD/yard" YARD_TARGET="$PWD/melt-packed"
export TOKTX="$PWD/ktx/usr/bin/toktx"

run() {
  systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 nice taskset -c 12-14 "$@"
}

case "${1:-}" in
  pack)
    shift
    run node tools/assets/pack/pack.mjs "$@"
    ;;
  verify)
    shift
    run node tools/assets/pack/verify.mjs "$@"
    ;;
  compare)
    shift
    web="$HOME/kade-build/web"
    export LD_LIBRARY_PATH="$web/lib" VK_ICD_FILENAMES="$web/icd.json" VK_DRIVER_FILES="$web/icd.json"
    export CHROME="$(find "$web/chrome" -type f -name chrome -print -quit)"
    export CHROME_FLAGS='--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist --disable-vulkan-surface --no-sandbox'
    export XDG_CACHE_HOME="$PWD/temp/browser-cache" XDG_CONFIG_HOME="$PWD/temp/browser-config"
    mkdir -p reports
    if (( $# == 0 )); then set -- faces cars trees houses surfaces; fi
    run bash -c '
      set -euo pipefail
      node play.mjs compare-root 5391 >reports/server.log 2>&1 &
      server=$!
      trap "kill $server 2>/dev/null || true" EXIT
      for attempt in {1..20}; do
        if curl -fsS -o /dev/null http://localhost:5391/tools/assets/pack/compare.html; then break; fi
        sleep 0.25
      done
      for group in "$@"; do
        case "$group" in
          faces) cases=1,2,3,4; height=1660 ;;
          cars) cases=5,6,7; height=1280 ;;
          trees) cases=8,9; height=920 ;;
          houses) cases=10,11; height=920 ;;
          surfaces) cases=12,13,14; height=1280 ;;
          *) echo "Unknown comparison group: $group" >&2; exit 2 ;;
        esac
        timeout 120 node shot.mjs \
          "http://localhost:5391/tools/assets/pack/compare.html?case=$cases" \
          "reports/$group.png" --size "1272x$height" --wait 900 --eval "window.comparison" \
          | tee "reports/$group.log"
      done
    ' compare "$@"
    ;;
  *)
    echo "Usage: bash tools/assets/pack/server.sh pack|verify|compare [groups or paths]" >&2
    exit 2
    ;;
esac
