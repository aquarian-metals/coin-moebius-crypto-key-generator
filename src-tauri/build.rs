use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{env, fs, path::PathBuf};

fn main() {
    let root = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap()).join("..");
    let read = |path: &str| {
        println!("cargo:rerun-if-changed=../{path}");
        fs::read(root.join(path)).expect("Missing release input")
    };
    let live = cfg!(feature = "mainnet");
    let network = if live { "mainnet" } else { "regtest" };
    let dir = if live { "dist/mainnet" } else { "dist" };
    let approved: Value =
        serde_json::from_slice(&read(&format!("release/{network}.json"))).unwrap();
    let manifest: Value = serde_json::from_slice(&read(&format!("{dir}/manifest.json"))).unwrap();
    let page = read(&format!("{dir}/index.html"));
    let version = env!("CARGO_PKG_VERSION");
    for record in [&approved, &manifest] {
        assert_eq!(record["version"], version);
        assert_eq!(record["network"], network);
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
