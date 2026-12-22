# Coin Moebius Bitcoin account generator

This is the first browser component for **Direct crypto payments**. It creates one disposable Bitcoin receiving account and lets you check the backup in a separate test wallet. The page cannot take orders, view a balance, sign a payment or connect to Coin Moebius Cloud.

**Only use this with Bitcoin Core regtest, a private test network with worthless coins.** Never reuse these words for real money. The test addresses are specific to regtest, but the words could control real funds if reused elsewhere. Never enter existing recovery words into this page.

## Run a local test

The following tools are for contributors. The page itself runs in a browser.

1. Use a current security-patched Node.js 24 release, at least the version in `.nvmrc`. Install the pinned packages with `npm ci`. This project disables package install scripts.
2. Run `npm start` from the project directory. Open [the local setup page](http://127.0.0.1:4178/) directly. It only accepts the exact IPv4 loopback origin and path served by the test server. Stop the server with Control-C.
3. Choose **Create test account**. Write the twelve test words in order on paper. They disappear after three minutes or if you leave the tab. Select **Hide words and continue** before switching to your separate test wallet.
4. Restore from paper in a trusted, disposable regtest wallet that supports the settings below. Paste only its first receiving address into this page. A mismatch keeps the receiving key hidden. The comparison expires in ten minutes.
5. Choose **Don’t share** to discard the setup or **Show receiving details** to display the public record for up to two minutes. Neither choice uploads anything. A local watcher can use the public key to follow incoming activity. Treat it as private financial information.

You can run the entire automated trial without handling recovery words or setting up a separate wallet app. There is no need to put a personal wallet into test mode.

## Run the checks

The test suite uses Chrome, Python 3.12 and a separate Bitcoin library called embit. The full recovery trial also needs Bitcoin Core with `bitcoind` and `bitcoin-cli` on the path. It runs its own isolated local chain with peer networking off. It uses a fresh temporary directory for the chain and test wallets.

```sh
npm ci
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r test/requirements.txt
export PLAYWRIGHT_NODEJS_PATH="$(command -v node)"
npm run verify
npm run test:core
```

- `verify` checks formatting, strict TypeScript, the regtest build, account and server tests, and real Chrome sessions at desktop and phone sizes. The test harness reads its own disposable words in memory to act as a separate wallet. Keep tracing, debugging, video and recording tools off.
- `test:core` rebuilds the page and runs the browser trial. After closing the browser and setup server, it derives addresses using just the approved public record. Bitcoin Core pays two addresses using disposable coins. The watcher is unloaded. The recovery test independently derives signing keys from the words and known settings, scans a specified range and spends both outputs. The generator never signs.
- `npm run build` produces `dist/index.html` and `dist/manifest.json`. Rebuild from a clean installation and compare the reported SHA-256 value to check repeatability. A hash served alongside a page cannot establish who built that page. Only serve a build you trust.

## What the records mean

| Setting | Value |
| --- | --- |
| Backup | 128 bits from browser secure randomness, 12 English [BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki) words, empty passphrase |
| Receiving path | [BIP84](https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki) native SegWit, test coin, account zero, external branch `m/84'/1'/0'/0` |
| First address | Index 0 at `m/84'/1'/0'/0/0`, starting with `bcrt1q` |
| Approved fields | `version` 1, `asset` BTC, `network` regtest, `format` p2wpkh and `receive` containing a public key starting with `tpub` |
| Bitcoin Core watcher | Use `wpkh(<receive>/*)` with the checksum returned by `getdescriptorinfo`. The test scans indices 0 through 1,021 inclusive. |

Only the external receiving branch is included. The record omits the account parent, change branch, private keys and words. The key prefix alone cannot verify the network or the path. Require the matching profile and a separate address check. A wallet that stops at twenty empty addresses can miss later deposits. A successful scan with an explicit range says nothing about automatic discovery in any particular wallet.

## Security and scope

The worker uses [@scure/bip39](https://github.com/paulmillr/scure-bip39), [@scure/bip32](https://github.com/paulmillr/scure-bip32) and [@scure/btc-signer](https://github.com/paulmillr/scure-btc-signer). The page receives the words once and checks the first address against the public branch before disclosure. The first page and its build process are trusted in this trial. A compromised publisher or device could see the words. An address match cannot detect that. JavaScript cannot guarantee that every copy is erased from memory.

There is no live build, account import, dashboard save, checkout, payment watcher service or hosted release. See [how to report a concern](SECURITY.md), [the trust boundaries and tests](docs/security/threat-model.md), the [MIT license](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.md).
