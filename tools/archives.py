import hashlib
import io
import json
import tarfile
import re
import sys
import zipfile
from pathlib import Path

source_files = """
.gitignore .npmrc .nvmrc .prettierrc LICENSE README.md SECURITY.md THIRD-PARTY-NOTICES.md
package.json package-lock.json tsconfig.json
docs/generators.md docs/security/release.md docs/security/threat-model.md
downloads/index.html release/fonts.json release/libraries.json release/regtest.json release/mainnet.json src-tauri/tauri.mainnet.conf.json
src/fonts/cinzel-variable.woff2 src/fonts/jetbrains-mono-variable.woff2 src/fonts/lato-400.woff2 src/fonts/lato-700.woff2
src/fonts/cinzel-OFL.txt src/fonts/jetbrainsmono-OFL.txt src/fonts/lato-OFL.txt
src/bitcoin.ts src/bitcoin-backup.ts src/ethereum.ts src/ethereum-backup.ts src/monero.ts src/monero-backup.ts src/monero-words.ts src/monero-words-LICENSE.txt src/zano.ts src/zano-backup.ts src/zano-words.ts src/zano-words-LICENSE.txt src/generators.ts src/generate.ts src/backup.ts src/create.worker.ts src/delivery.mjs src/main.ts
src/page.html src/permission.ts src/network.ts src/style.css
src-tauri/Cargo.lock src-tauri/Cargo.toml src-tauri/build.rs src-tauri/tauri.conf.json
src-tauri/src/main.rs src-tauri/src/desktop.rs
src-tauri/examples/offline_check.rs src-tauri/examples/offline_check.js
src-tauri/icons/32x32.png src-tauri/icons/128x128.png src-tauri/icons/128x128@2x.png
src-tauri/icons/icon.ico src-tauri/icons/icon.icns src-tauri/icons/icon.png
test/account.test.mjs test/ethereum.test.mjs test/generators.test.mjs test/monero.test.mjs test/monero-stagenet.test.mjs test/zano.test.mjs test/zano-testnet.test.mjs test/zano_check.py test/browser.py test/mainnet.py test/mainnet.test.mjs test/build.test.mjs test/core.py
test/delivery.test.mjs test/desktop.test.mjs test/requirements.txt
tools/archives.py tools/build.mjs tools/desktop-check.mjs tools/libraries.mjs
tools/release.mjs tools/review-libraries.mjs tools/serve.mjs
""".split()
source_name = "Crypto-Direct-source-test.zip"
browser_name = "Crypto-Direct-browser-test.html"
sums_name = "Crypto-Direct-SHA256SUMS.txt"
platforms = ["Crypto-Direct-macOS-test.zip", "Crypto-Direct-Windows-test.zip", "crypto-direct-linux-test-amd64.deb"]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def source(output, name_for_archive=source_name):
    required = {
        str(path)
        for folder in ("src", "test")
        for path in Path(folder).glob("*")
        if path.is_file() and not path.name.startswith(".")
    }
    missing = required.difference(source_files)
    if missing:
        raise ValueError(f"Source archive missing {sorted(missing)}")
    with zipfile.ZipFile(output / name_for_archive, "w") as package:
        for name in sorted(source_files):
            path = Path(name)
            if path.resolve() != Path.cwd() / path:
                raise ValueError(name)
            data = path.read_bytes()
            if re.search(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----", data):
                raise ValueError(name)
            item = zipfile.ZipInfo("coin-moebius-crypto-key-generator/" + name)
            item.external_attr = 0o100644 << 16
            package.writestr(item, data, compress_type=zipfile.ZIP_DEFLATED)
    print(name_for_archive, len(source_files), "files")


def linux_binary(data):
    if not data.startswith(b"!<arch>\n"):
        raise ValueError("Expected a Debian archive")
    pos = 8
    while pos + 60 <= len(data):
        header = data[pos : pos + 60]
        size = int(header[48:58])
        if size < 0 or header[-2:] != b"`\n":
            raise ValueError("Invalid Debian member")
        pos += 60
        if header.startswith(b"data.tar."):
            member = "./usr/bin/coin-moebius-generator"
            with tarfile.open(fileobj=io.BytesIO(data[pos : pos + size])) as package:
                if package.getmember(member).isfile():
                    return package.extractfile(member).read()
        pos += size + size % 2
    raise ValueError("Missing Linux binary")


def downloads(output, mainnet=False):
    network = "mainnet" if mainnet else "regtest"
    page = Path("dist/mainnet/index.html" if mainnet else "dist/index.html").read_bytes()
    record = json.loads(Path(f"release/{network}.json").read_text())
    if digest(page) != record["sha256"] or record["network"] != network:
        raise ValueError("Check the generator fingerprint")
    version = record["version"].split("-")[0]
    names = [name.replace("-test", "-" + version) if mainnet else name for name in platforms]
    source_file = source_name.replace("-test", "-" + version) if mainnet else source_name
    entry = "/dashboard/providers/crypto-direct" if mainnet else browser_name
    landing = Path("downloads/index.html").read_text()
    for before, after in zip([source_name, browser_name, *platforms], [source_file, entry, *names]):
        landing = landing.replace(before, after)
    document = page.decode("utf8")
    header = re.search(r"<header>.*?</header>", document, re.S)[0]
    header = re.sub(r"(?m)^[ \t]+$", "", header)
    styles = re.search(r"<style>.*?</style>", document, re.S)[0]
    landing = landing.replace('<template id="app-header"></template>', header)
    landing = landing.replace("<style>", styles + "\n    <style>", 1)
    if landing.count(header) != 1 or landing.count(styles) != 1:
        raise ValueError("Missing shared dashboard styles or brand")
    links = set(re.findall(r'href="(?!https:)([^"]+)"', landing))
    if links != {source_file, entry, sums_name, *names} or record["version"].split("-")[0] not in landing:
        raise ValueError("Review download links")
    for name in names:
        path = output / name
        if not path.is_file() or path.is_symlink():
            raise ValueError(name)
        if name.endswith(".zip"):
            with zipfile.ZipFile(path) as z:
                windows = name == names[1]
                suffix = ".exe" if windows else "/MacOS/coin-moebius-generator"
                if windows and "WebView2Loader.dll" not in z.namelist():
                    raise ValueError("Missing WebView2 loader")
                targets = [s for s in z.namelist() if s.endswith(suffix)]
                if z.testzip() or len(targets) != 1 or z.read(targets[0]).count(page) != (1 if windows else 2):
                    raise ValueError(name)
        elif linux_binary(path.read_bytes()).count(page) != 1:
            raise ValueError(name)
    source(output, source_file)
    index = "index.html" if mainnet else "Crypto-Direct.html"
    files = [*names, source_file]
    if not mainnet:
        (output / browser_name).write_bytes(page)
        files = [index, *files, browser_name]
    (output / index).write_text(landing)
    listing = "".join(f"{digest((output / name).read_bytes())}  {name}\n" for name in files)
    (output / sums_name).write_text(listing)
    print(listing, end="")


if __name__ == "__main__":
    destination = Path(sys.argv[2] if len(sys.argv) > 2 else "dist/downloads")
    destination.mkdir(parents=True, exist_ok=True)
    {"source": source, "downloads": downloads, "mainnet": lambda out: downloads(out, True)}[sys.argv[1]](destination)
