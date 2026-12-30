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

## Ethereum

The backup is twelve English BIP39 words with no passphrase. The receiving address is the account at `m/44'/60'/0'/0/0`, the first Ethereum account a wallet shows after a restore. The makers of these wallets publish that path: [MetaMask](https://github.com/MetaMask/eth-hd-keyring/blob/main/index.js), [Trust Wallet](https://github.com/trustwallet/wallet-core/blob/master/registry.json), [Exodus](https://www.exodus.com/support/article/1795-derivation-paths-in-exodus) and [Phantom](https://help.phantom.com/hc/en-us/articles/12988493966227). Phantom also shows accounts on two older paths when they hold funds, and the first account still uses this one.

`src/ethereum-backup.ts` derives the account with [@scure/bip39](https://github.com/paulmillr/scure-bip39) and [@scure/bip32](https://github.com/paulmillr/scure-bip32). `src/ethereum.ts` turns the public key into an address with secp256k1 from [@noble/curves](https://github.com/paulmillr/noble-curves) and Keccak-256 from [@noble/hashes](https://github.com/paulmillr/noble-hashes), then writes it with the [EIP-55](https://eips.ethereum.org/EIPS/eip-55) mixed-case checksum. These packages share a maintainer with the Bitcoin and Monero ones, so the same publisher risk applies. No new package was added.

The unit tests compare the result with two well-known wallets: the `test … junk` phrase that Hardhat and Foundry ship, whose first account is `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`, and the `abandon … about` phrase, whose first account is `0x9858EfFD232B4033E47d90003D41EC34EcaEda94`. The browser tests compare every account the page makes with a separate implementation: embit for the words and the key, and pycryptodome for Keccak-256. No restore in a consumer wallet app has been recorded for this build yet.

The receiving detail is the address alone. It shows payments and cannot spend. The recovery phrase and the private key never leave the page. The test build names the Sepolia test network in its record, and an Ethereum address is the same on every network, so a test backup must never be reused for real payments.

## Zano

The backup is Zano's own seed phrase: 26 English words with no passphrase. The first 24 words hold the wallet's secret, word 25 holds the week the wallet was made, and word 26 is a checksum. [Zano Wallet](https://docs.zano.org/docs/use/wallets/gui-wallet/) restores it, and [Edge Wallet](https://github.com/EdgeApp/edge-currency-accountbased/tree/master/src/zano) imports it. The date sits inside the phrase, so the backup screen shows no restore date.

`src/zano.ts` follows the steps of [Zano's own wallet](https://github.com/hyle-team/zano/blob/master/src/currency_core/account.cpp). It turns 32 random bytes into the 26 words, derives the private spend key from those bytes and the private view key from the spend key, and builds the standard address. The curve math comes from [@noble/curves](https://github.com/paulmillr/noble-curves), Keccak from [@noble/hashes](https://github.com/paulmillr/noble-hashes) and the address text from [@scure/base](https://github.com/paulmillr/scure-base). These three share a maintainer with the Bitcoin packages, so the same publisher risk applies. No new package was added. The word list is copied unchanged from [the Zano source](https://github.com/hyle-team/zano/blob/master/src/common/mnemonic-encoding.cpp), which carries the Monero Project's BSD-3-Clause license.

The unit tests compare the result with the fixed wallet in [Zano's own seed test](https://github.com/hyle-team/zano/blob/master/tests/unit_tests/wallet_seed_test.cpp) and with the accounts in the tests of [Zano's JavaScript library](https://github.com/hyle-team/zano-utils-js). The browser tests compare every wallet the page makes with `test/zano_check.py`, a separate Python version that takes its curve math from PyNaCl and Keccak from pycryptodome. The phrase is always a regular one. A phrase marked auditable is refused. No restore in a consumer wallet app has been recorded for this build yet.

The receiving details are the address and the private view key. The view key finds incoming payments and cannot spend. Each order is paid to an integrated address, which is the same address with an 8-byte payment ID added. The recovery phrase and the private spend key never leave the page. The test build names the Zano test network in its record, and a Zano address is the same on both networks, so a test backup must never be reused for real payments.

## Before accepting a generator or update

1. Review the public source, authors, project history, issue response, security reports, release activity and license. Reject abandoned, archived or deprecated components. Record the exact version, upstream link, release date, integrity hash and credit in the network’s review record.
2. Check current releases before packaging. `npm run libraries:review` checks the registry, deprecation, release date and integrity against [the library record](../release/libraries.json). Our review rule flags any newer release or any direct package whose latest release is over a year old. Investigate before proceeding. Never upgrade automatically. Historical test builds remain reproducible offline with cached inputs.
3. Pin exact dependency versions and lockfiles. Review transitive changes, run vulnerability checks and keep third-party notices with the code. The Bitcoin build rejects unreviewed runtime packages, missing credit and mismatched package metadata.
4. Check multiple independent wallet implementations for the intended address type and restore path. Run known vectors and prove independent recovery, receipt and spending with test coins. Record exact apps and versions separately before claiming verified wallet support.
5. Build one self-contained page. Confirm the Worker and every desktop package use those bytes. Depend on no online code, accounts, analytics or background updater during generation. Review changes to the trust boundary before adding any other network.
