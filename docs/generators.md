# Which generators can we use?

Use a maintained open-source project with a proven implementation of a wallet format that many people already use. No custom algorithms, private forks of generation code, or second implementation for desktop. A network stays unavailable until the checks below pass.

The coin picker and permission screen use the same list in `src/generators.ts`. Each entry defines its wallet examples, backup format, permission text and checks for the receiving details. The local worker dispatches to the matching implementation in `src/generate.ts`. Both sides check the version, asset, network and format. An unknown combination stops setup. The two Bitcoin builds each accept exactly one network. The real payment build uses the BIP84 receiving branch at `m/84'/0'/0'/0` with no additional passphrase. The test build uses `m/84'/1'/0'/0`.

## Bitcoin

[Open-source libraries and credits](../THIRD-PARTY-NOTICES.md) is the single public list. Edit the reviewed dependency record, install the locked packages and run `npm run credits`. The build checks the generated file against the record and installed license texts. The desktop shell uses [Tauri](https://github.com/tauri-apps/tauri).

All three Bitcoin packages share a maintainer. Treat a compromise of that publisher as a risk across all three. Review the exact changes and release provenance. A recent release, popularity or a prior review alone cannot establish safety.

The test uses twelve English BIP39 words, no extra password and the BIP84 Bitcoin test path. The normal Bitcoin version of this format is supported by independent implementations such as [BlueWallet](https://github.com/BlueWallet/BlueWallet/blob/master/class/wallets/hd-segwit-bech32-wallet.ts), [Sparrow](https://sparrowwallet.com/features/) and [Trezor](https://github.com/trezor/trezor-firmware/blob/main/core/src/apps/bitcoin/keychain.py). The test runs on a private Bitcoin network. A wallet must support the network, address type and path, and scan far enough to find deposits. No consumer app has been certified by these tests.

## Monero

The backup is the original Monero recovery phrase: 25 English words, the last one a checksum, with no passphrase. [Cake Wallet](https://docs.cakewallet.com/cryptos/monero/) restores it as a Legacy seed. The [Monero GUI and CLI wallets](https://www.getmonero.org/resources/user-guides/restore_account.html) and [Feather Wallet](https://docs.featherwallet.org/guides/seed-scheme) restore it too. Each of them asks for a restore date or height, so the backup screen shows a date one day before the wallet was made.

`src/monero.ts` follows the steps of the Monero project's own wallet. It turns a random private spend key into the 25 words, derives the private view key from the spend key, and builds the main address and the subaddress for each order. The curve math comes from [@noble/curves](https://github.com/paulmillr/noble-curves), Keccak from [@noble/hashes](https://github.com/paulmillr/noble-hashes) and Monero's Base58 from [@scure/base](https://github.com/paulmillr/scure-base). These three share a maintainer with the Bitcoin packages, so the same publisher risk applies. The word list is copied unchanged from [the Monero source](https://github.com/monero-project/monero/blob/master/src/mnemonics/english.h) under its BSD-3-Clause license.

The unit tests compare the result with the fixed wallet in [Monero's own functional tests](https://github.com/monero-project/monero/blob/master/tests/functional_tests/wallet.py): its recovery phrase, spend key, view key, main address and subaddresses 1 and 999. The browser tests compare every wallet the page makes with [monero](https://pypi.org/project/monero/), a separate Python implementation. The test build makes stagenet addresses, which start with `5`, so a test backup can never be mistaken for a real one. No restore in a consumer wallet app has been recorded for this build yet.

The receiving details are the main address and the private view key. The view key finds incoming payments and cannot spend. The recovery phrase and the private spend key never leave the page.

## Before accepting a generator or update

1. Review the public source, authors, project history, issue response, security reports, release activity and license. Reject abandoned, archived or deprecated components. Record the exact version, upstream link, release date, integrity hash and credit in the network’s review record.
2. Check current releases before packaging. `npm run libraries:review` checks the registry, deprecation, release date and integrity against [the library record](../release/libraries.json). Our review rule flags any newer release or any direct package whose latest release is over a year old. Investigate before proceeding. Never upgrade automatically. Historical test builds remain reproducible offline with cached inputs.
3. Pin exact dependency versions and lockfiles. Review transitive changes, run vulnerability checks and keep third-party notices with the code. The Bitcoin build rejects unreviewed runtime packages, missing credit and mismatched package metadata.
4. Check multiple independent wallet implementations for the intended address type and restore path. Run known vectors and prove independent recovery, receipt and spending with test coins. Record exact apps and versions separately before claiming verified wallet support.
5. Build one self-contained page. Confirm the Worker and every desktop package use those bytes. Depend on no online code, accounts, analytics or background updater during generation. Review changes to the trust boundary before adding any other network.
