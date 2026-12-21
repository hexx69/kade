#!/usr/bin/env bash
# The server user is limited to a few GB of RAM and a few cores, hence two jobs.
# Tests and builds the Rust sim on the server, then copies only the wasm back. The Mac has no room for Rust build files.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${KADE_BUILD_HOST:-imai-ssh.hiteshraj.com}"
DIR=kade-build
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=25)
rsync -az --delete --exclude target -e "${SSH[*]}" crates/ "$HOST:$DIR/crates/"
"${SSH[@]}" "$HOST" "set -e; cd ~/$DIR/crates/sim
export RUSTUP_HOME=~/$DIR/rustup CARGO_HOME=~/$DIR/cargo PATH=~/$DIR/cargo/bin:\$PATH CARGO_TARGET_DIR=~/$DIR/target
nice -n 10 cargo test --release -j ${KADE_JOBS:-2} ${KADE_TEST_ARGS:-}
RUSTFLAGS='-C target-feature=+simd128,+bulk-memory' nice -n 10 cargo build --release --target wasm32-unknown-unknown -j ${KADE_JOBS:-2}"
scp -q -o BatchMode=yes "$HOST:$DIR/target/wasm32-unknown-unknown/release/sim.wasm" public/sim.wasm
ls -la public/sim.wasm
