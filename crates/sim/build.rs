// The generated contract.rs cannot be included as-is: it declares `pub mod in` (a Rust keyword) and starts with an inner
// attribute. Rewrite it into OUT_DIR instead of editing the generated file. The module becomes `inp`.
use std::{env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=src/contract.rs");
    let src = fs::read_to_string("src/contract.rs").expect("src/contract.rs (run `pnpm gen`)");
    let fixed = src
        .replace("#![allow(dead_code)]", "")
        .replace("pub mod in {", "pub mod inp {");
    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("contract.rs");
    fs::write(out, fixed).unwrap();
}
