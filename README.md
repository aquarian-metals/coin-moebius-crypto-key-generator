# Coin Moebius Crypto Key Generator

The Coin Moebius Crypto Key Generator creates a separate account and backup for each coin. It makes Bitcoin, Monero, Ethereum and Zano accounts. The browser and desktop app use the same code. The generator cannot take payments or spend funds.

## Bitcoin setup

Open **Providers → Connect a provider → Crypto Direct** in the dashboard. Name the wallet and choose **Bitcoin**. For an existing Crypto Direct wallet, open it and choose **Add a coin**. Select **Create a new recovery phrase here** to begin in your browser. Record all 12 words offline and answer the three backup questions. Compare the public receiving key and first address with your wallet. Only after you agree does the generator share the public receiving key and account format with the dashboard. The recovery words and private keys stay on your device.

## Offline setup

Choose **Create a recovery phrase in the desktop app** and download the app for your computer. Before opening the download, compare its SHA-256 hash with the published checksums for the same version. If they differ, stop. Disconnect from the internet, open the app and choose Bitcoin, Monero, Ethereum or Zano. Write down the words in order and answer the three questions. Never enter an existing recovery phrase into the generator. A build marked **Test mode** is for practice only.

For Bitcoin, restore the backup in a separate wallet. Choose native SegWit (BIP84), account zero, with no extra passphrase. The receiving branch is `m/84'/0'/0'/0`. In the dashboard, choose **Continue** and paste only the public receiving key starting with `xpub`. Check the first address and key against your wallet before saving. Keep your backup safe. Only your wallet can spend the bitcoin.

Build with `npm run build:mainnet` and verify with `npm run check:mainnet`. The self-contained file is `dist/mainnet/index.html`. Use `npm run desktop:mainnet` for the desktop app. Compare the complete HTML against [the reviewed release](release/mainnet.json) and inspect the resulting executable with `node tools/desktop-check.mjs --mainnet <executable>`.

## Monero

Select **Monero** on the coin screen. The generator makes a standard 25-word Monero recovery phrase. Cake Wallet restores it as a Legacy seed, and the Monero GUI wallet and Feather Wallet restore it too. Record the words and the restore date shown under them. Your wallet asks for that date when you restore.

The last screen shows the **Monero main address** and the **Monero private view key**. Restore the backup in your wallet first and check that its main address matches. The private view key finds payments to the wallet and cannot spend. The recovery phrase and the private spend key never leave the page.

When you add Monero in Crypto Direct, use a separate wallet for your store with its own recovery phrase. A second account in your personal wallet shares the same private view key. Anyone with your main address and private view key can see the amounts of past and future payments to every account in that wallet.

For personal use, we recommend moving your Monero to a separate personal wallet once the funds are available to spend. You can do this whenever you like. Moving the funds keeps later activity in your personal wallet private, but the original payment remains visible in your store wallet.

The test build makes Monero stagenet addresses, which start with `5`. Never reuse a test backup for real payments. See [how the Monero steps are checked](docs/generators.md#monero).

| Setting | Value |
| --- | --- |
| Backup | A private spend key from browser secure randomness, written as 25 English words in the original Monero format, with a checksum word and no passphrase |
| Private view key | Keccak-256 of the private spend key, reduced to the curve order |
| Main address | Account 0, index 0. Starts with `4` for real payments and `5` in the test build |
| First order address | Account 0, subaddress 1. Starts with `8` for real payments and `7` in the test build |
| Approved fields | `version` 1, `asset` XMR, `network` stagenet, `format` subaddress, `receive` containing the main address and `view` containing the private view key |

## Ethereum

Select **Ethereum** on the coin screen. The generator makes a 12-word recovery phrase and shows the first Ethereum account it opens. One address receives ETH and every coin on Ethereum that Crypto Direct supports, so you set it up once.

The last screen shows the **Ethereum receiving address**. Restore the backup in your wallet first and check that its first Ethereum address matches. This public address lets Coin Moebius check payments. The recovery phrase and private key stay on your device.

Use a separate, regular Ethereum account for your store. Some wallet apps offer smart features that change how the address receives ETH. If Crypto Direct confirms this change, new ETH orders pause. Other coins are unaffected.

To resume, open **Providers** and select **Edit Ethereum address** in the notice. Copy a receiving address from a regular account without smart features, compare it with your wallet and save. ETH and all five tokens on this connection will use that address for new orders. Keep access to the old wallet for open orders. Never enter recovery words or a spending key in the dashboard.

The test build is for the Sepolia test network. An Ethereum address looks the same on every network, so never reuse a test backup for real payments. See [how the Ethereum steps are checked](docs/generators.md#ethereum).

| Setting | Value |
| --- | --- |
| Backup | 128 bits from browser secure randomness, written as 12 English BIP39 words with no passphrase |
| Receiving address | The account at `m/44'/60'/0'/0/0`, written in mixed case with its EIP-55 checksum |
| Approved fields | `version` 1, `asset` ETH, `network` sepolia, `format` account and `receive` containing the receiving address |

## Zano

Select **Zano** on the coin screen. The generator makes a standard 26-word Zano seed phrase. Zano Wallet and Edge Wallet restore it. The phrase carries its own creation date, so there is no restore date to record.

The last screen shows the **Zano address** and the **Zano private view key**. Restore the backup in your wallet first and check that its address matches. The private view key finds payments to the wallet and cannot spend. The recovery phrase and the private spend key never leave the page.

One address receives ZANO and Freedom Dollar (fUSD), so you set it up once. Each order gets its own payment address, made from your address and a payment ID.

When you add Zano in Crypto Direct, use a separate wallet for your store with its own recovery phrase. Anyone with your address and private view key can see the amounts of past and future payments to that wallet.

The test build names the Zano test network in its record. A Zano address looks the same on both networks, so never reuse a test backup for real payments. See [how the Zano steps are checked](docs/generators.md#zano).

| Setting | Value |
| --- | --- |
| Backup | 32 bytes from browser secure randomness, written as 24 English words in the Zano format, then a creation date word and a checksum word, with no passphrase |
| Private spend key | The 32 bytes followed by their Keccak-256 hash, reduced to the curve order |
| Private view key | Keccak-256 of the private spend key, reduced to the curve order |
| Address | The standard Zano address. Starts with `Zx` |
| Approved fields | `version` 1, `asset` ZANO, `network` testnet, `format` integrated, `receive` containing the address and `view` containing the private view key |

## Run a local test

The default build uses Bitcoin Core regtest, a private test network. Never reuse a test backup for real payments. Choose **Bitcoin** on the coin screen. The hosted path needs no software installation by a merchant. During this trial a developer runs a local copy of Cloudflare’s Worker runtime.

For offline use, start the matching Tauri test build. The Mac zip includes Intel and Apple silicon. Extract the Windows x64 ZIP with its WebView2 loader and use a system with Microsoft Edge WebView2 already installed. The Linux x64 Debian package needs WebKitGTK 4.1. These are private test packages. Verify the source and checksums before opening. Never disable system security to run a build.

In the desktop app, finish the three word checks and copy the **Bitcoin public receiving key**. **Done** clears the screen and returns to the coin list. It does not open a website or send any account details.

In the Crypto Direct mockup, go to **Providers → Crypto Direct → Bitcoin**. Choose **Already have your public receiving key? Enter it manually.** Paste the public test key into the field, choose **Continue**, check the same key on the agreement and choose **I agree and save**. Only the mockup changes. Never paste a recovery phrase or a private key into this field.

### Browser test for contributors

1. Use a current security-patched Node.js 24 release, at least the version in `.nvmrc`. Install the pinned packages with `npm ci`. This project disables package install scripts.
2. Run `npm start` from the project directory. Open [the local setup page](http://127.0.0.1:4180/) directly. It only accepts the exact IPv4 loopback origin and path served by the test server. Stop the server with Control-C.
3. Select **Bitcoin**. **See Bitcoin wallets** opens a list of examples. No consumer wallet has been verified with this private test. Choose **Create a new Bitcoin Account**.
4. Record all 12 words in order. Anyone with the phrase can access the account. **Copy** writes the whole phrase to the device clipboard. **Show QR code** displays it for a trusted offline scanner. Both are optional. Never send the phrase to a website, search engine, support agent or personal wallet.
5. Select **Continue**. For each of three different word numbers, select the right word from three choices. If a word doesn’t match, select another word for the same number. You can retry immediately.
6. In the browser, **Review** displays **Review your Bitcoin details** immediately. **Copy** beside the Bitcoin receiving key copies just that public key. **View technical details** shows the fields that would be used to monitor payments. This key allows observation of incoming payments but cannot authorize spending.
7. **I agree** completes the local preview. It never saves or sends the key. **I don’t agree** opens a warning that leaving means starting setup again. **Go back** preserves the current review. **Leave without saving** clears it.

A clipboard may sync or retain a copy after setup closes. The page cannot cancel a pending copy or clear the operating system’s clipboard. Clear the clipboard and any history yourself after copying. QR codes contain the full text with no encryption. Anyone who sees or photographs the code can read the phrase.

If you switch apps while the words are visible, the page hides them. After a successful copy, returning to the same open tab takes you to verification. Otherwise, leaving the backup screen ends the session. Closing the tab or losing it from memory ends setup. The backup and questions have no time limit. Keep the device private while the words or QR code are visible. Review also has no timer. Leaving the tab hides the key and technical details until you return.

You can run the automated trial without handling a recovery phrase or setting up a wallet app. The tests intercept clipboard calls and compare the requested text in memory. They do not write generated phrases to the system clipboard.

## Run the checks

The test suite uses the pinned workerd runtime, Chrome, Python 3.12, a separate Bitcoin library called embit and a separate Monero library called monero. The full recovery trial also needs Bitcoin Core with `bitcoind` and `bitcoin-cli` on the path. It runs its own isolated local chain with peer networking off. It uses a fresh temporary directory for the chain and test wallets.

```sh
npm ci
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r test/requirements.txt
export PLAYWRIGHT_NODEJS_PATH="$(command -v node)"
npm run verify
npm run test:core
```

- `verify` checks formatting, strict TypeScript, both Bitcoin builds, account and server tests, and real Chrome sessions at desktop and phone sizes. The desktop file is also tested with Chrome offline before it opens. The test harness reads its own disposable words in memory to act as a separate wallet. Keep tracing, debugging, video and recording tools off.
- `test:core` rebuilds the page and runs the browser trial. After closing the browser and setup server, it derives addresses using just the approved public record. Bitcoin Core pays two addresses using disposable coins. The watcher is unloaded. The recovery test independently derives signing keys from the words and known settings, scans a specified range and spends both outputs. The generator never signs. The full recovery runs separately for a Worker account and a desktop account.
- `npm run build` produces `dist/index.html` and `dist/manifest.json`. Rebuild from a clean installation and compare the reported SHA-256 value to check repeatability. A hash served alongside a page cannot establish who built that page. Run `npm run release:check` to compare the page, version, policy and Worker source against the reviewed local record. To compare an exported file too, run `npm run release:check -- /path/to/file.html` after building. See [release and hosting checks](docs/security/release.md).

## What the records mean

| Setting | Value |
| --- | --- |
| Backup | 128 bits from browser secure randomness, 12 English [BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki) words, empty passphrase |
| Receiving path | [BIP84](https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki) native SegWit, test coin, account zero, external branch `m/84'/1'/0'/0` |
| First address | Index 0 at `m/84'/1'/0'/0/0`, starting with `bcrt1q` |
| Approved fields | `version` 1, `asset` BTC, `network` regtest, `format` p2wpkh and `receive` containing a public key starting with `tpub` |
| Bitcoin Core watcher | Use `wpkh(<receive>/*)` with the checksum returned by `getdescriptorinfo`. The test scans indices 0 through 1,021 inclusive. |

Only the external receiving branch is included. The record omits the account parent, change branch, private keys and words. The key prefix alone cannot verify the network or the path. The automated recovery test checks that the public key matches the backup using a separate implementation. A wallet that stops at twenty empty addresses can miss later deposits. A successful scan with an explicit range says nothing about automatic discovery in any particular wallet.

## Security and scope

See the [open-source libraries and credits](THIRD-PARTY-NOTICES.md). The worker checks the receiving key against the words before sending them to the page. The page checks the chosen network, format, first address and public branch. Before displaying the words it sends the result back to the same local worker once. The worker must confirm an exact match. The page then closes that worker. The first page and its build process are trusted in this trial. A compromised publisher or device could see the words. JavaScript cannot guarantee that every copy is erased from memory.

There is no live build, account import, dashboard save, checkout, payment watcher service or hosted release. See [how to report a concern](SECURITY.md), [the trust boundaries and tests](docs/security/threat-model.md), the [MIT license](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.md).

## Dashboard styles

The setup page uses the Coin Moebius dashboard logo and its four original font files. The build embeds the fonts into the checked stylesheet and keeps all external requests blocked. The desktop icons use the website’s official 512-pixel icon. Run the browser and desktop tests to check that the fonts load offline.

## Desktop builds

Install [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the target and Rust 1.93 or later. Use the same pinned npm dependencies. Run each native check on a graphical test machine with no real wallet data.

```sh
npm ci
npm run libraries:review
npm run build
npm run release:check
npm run desktop:test
npm run desktop:probe
npm run desktop:build
npm run desktop:check -- /path/to/extracted/executable
```

The release build packages the app for the host OS. The separate probe launches its own window, creates a test account, checks three choices and checks the website directions and clears the public key with Done. It logs no recovery words. The probe is excluded from the generator binary.

The app loads the document through a local WebView protocol. `src-tauri/build.rs` checks the page, policy, network, version and digest before embedding it. The stock Tauri asset list contains only the manifest. It never serves an alternative generator. No JavaScript bridge commands, plugins, remote start page or updater are configured. The desktop check looks for the approved HTML bytes in the executable. Run the actual interface too.

## Private test downloads

Use [generator selection](docs/generators.md) and [release checks](docs/security/release.md). Run `npm run package:source` for the source ZIP alone. To prepare the download page, put the following three test packages in `dist/downloads`.

- `Crypto-Direct-macOS-test.zip` contains the universal app and its notices. Build the two Mac targets with identical sources, combine the executables with `lipo` and sign the combined app locally before archiving.
- `Crypto-Direct-Windows-test.zip` contains the x64 executable, matching WebView2Loader.dll and notices. A portable zip lets this test run without a network installer.
- `crypto-direct-linux-test-amd64.deb` contains `./usr/bin/coin-moebius-generator`, its application entry, icons and notices. Use xz for the data archive.

Run `npm run package:downloads`. It checks the upstream packages, release record, download links and embedded page in all three packages. It writes the source, the browser file, `Crypto-Direct.html` and a SHA-256 list. Open that page locally with its sibling files. The GitHub link points to Aquarian Metals until a dedicated repository is publicly available. The local source ZIP contains this version’s generator.
