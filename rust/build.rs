use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let out = PathBuf::from(env::var("OUT_DIR").unwrap());
    let root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("..").join("shaders");

    for name in [
        "fullscreen.vert",
        "ntsc_encode.frag",
        "ntsc_decode.frag",
        "bloom_pre.frag",
        "bloom_blur.frag",
        "composite.frag",
        "paper_field.frag",
        "ink_press.frag",
        "scan_blur.frag",
        "paper_scan.frag",
    ] {
        let src = root.join(name);
        println!("cargo:rerun-if-changed={}", src.display());
        let text = fs::read_to_string(&src)
            .unwrap_or_else(|e| panic!("не удалось прочитать {}: {e}", src.display()));
        fs::write(out.join(name), text).unwrap();
    }
    println!("cargo:rerun-if-changed=build.rs");
}
