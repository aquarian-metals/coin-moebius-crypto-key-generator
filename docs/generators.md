# Which generators can we use?

Use a maintained open-source project with a proven implementation of a wallet format that many people already use. No custom algorithms, private forks of generation code, or second implementation for desktop. A network stays unavailable until the checks below pass.

## Bitcoin

We use Paul Miller’s [scure-bip39](https://github.com/paulmillr/scure-bip39) for recovery words, [scure-bip32](https://github.com/paulmillr/scure-bip32) for the receiving branch and [scure-btc-signer](https://github.com/paulmillr/scure-btc-signer) for addresses. His [qr](https://github.com/paulmillr/qr) draws the optional transfer code. The shell uses [Tauri](https://github.com/tauri-apps/tauri). The wizard credits each direct JavaScript dependency under **Open-source tools**. The full JavaScript notices are also available there, offline.

All three Bitcoin packages share a maintainer. Treat a compromise of that publisher as a risk across all three. Review the exact changes and release provenance. A recent release, popularity or a prior review alone cannot establish safety.

The test uses twelve English BIP39 words, no extra password and the BIP84 Bitcoin test path. The normal Bitcoin version of this format is supported by independent implementations such as [BlueWallet](https://github.com/BlueWallet/BlueWallet/blob/master/class/wallets/hd-segwit-bech32-wallet.ts), [Sparrow](https://sparrowwallet.com/features/) and [Trezor](https://github.com/trezor/trezor-firmware/blob/main/core/src/apps/bitcoin/keychain.py). The test runs on a private Bitcoin network. A wallet must support the network, address type and path, and scan far enough to find deposits. No consumer app has been certified by these tests.

## Before accepting a generator or update

1. Review the public source, authors, project history, issue response, security reports, release activity and license. Reject abandoned, archived or deprecated components. Record the exact version, upstream link, release date, integrity hash and credit in the network’s review record.
2. Check current releases before packaging. `npm run libraries:review` checks the registry, deprecation, release date and integrity against [the Bitcoin record](../release/bitcoin-libraries.json). Our review rule flags any newer release or any direct package whose latest release is over a year old. Investigate before proceeding. Never upgrade automatically. Historical test builds remain reproducible offline with cached inputs.
3. Pin exact dependency versions and lockfiles. Review transitive changes, run vulnerability checks and keep third-party notices with the code. The Bitcoin build rejects unreviewed runtime packages, missing credit and mismatched package metadata.
4. Check multiple independent wallet implementations for the intended address type and restore path. Run known vectors and prove independent recovery, receipt and spending with test coins. Record exact apps and versions separately before claiming verified wallet support.
5. Build one self-contained page. Confirm the Worker and every desktop package use those bytes. Depend on no online code, accounts, analytics or background updater during generation. Review changes to the trust boundary before adding any other network.
