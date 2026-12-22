use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{env, fs, path::PathBuf};

fn main() {
    let root = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap()).join("..");
    let read = |path: &str| {
        println!("cargo:rerun-if-changed=../{path}");
        fs::read(root.join(path)).expect("Missing test release input")
    };
    let approved: Value = serde_json::from_slice(&read("release/regtest.json")).unwrap();
    let manifest: Value = serde_json::from_slice(&read("dist/manifest.json")).unwrap();
    let page = read("dist/index.html");
    let version = env!("CARGO_PKG_VERSION");
    assert!(version.ends_with("-regtest.0"));
    for record in [&approved, &manifest] {
        assert_eq!(record["version"], version);
        assert_eq!(record["network"], "regtest");
        assert_eq!(record["sha256"], format!("{:x}", Sha256::digest(&page)));
    }
    let policy = std::str::from_utf8(&page)
        .unwrap()
        .split_once("http-equiv=\"Content-Security-Policy\" content=\"")
        .unwrap()
        .1
        .split_once('"')
        .unwrap()
        .0;
    assert_eq!(
        manifest["policy"],
        format!("{policy}; frame-ancestors 'none'")
    );
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    fs::write(out.join("setup.html"), page).unwrap();
    fs::write(out.join("policy.txt"), manifest["policy"].as_str().unwrap()).unwrap();
    tauri_build::build()
}
