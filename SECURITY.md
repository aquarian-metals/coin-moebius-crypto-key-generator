# Review and reporting

This is an experimental browser generator for a private Bitcoin Core regtest chain. Treat every generated phrase as disposable. A BIP39 phrase is portable across networks. Never reuse one outside a disposable test.

Report concerns privately to the project owner. Provide versions, the affected boundary, how to reproduce with harmless data and expected vs. actual behavior. Never include wallet words, private keys, unredacted public branches, customer information or real credentials.

- Critical findings include disclosure of spending data, destination substitution, or any live payment path. Stop the test, isolate the build and withhold distribution until independently retested.
- High findings include unauthorized export, replay of closed sessions, address mismatch, or a missing security control that exposes material. Block the affected flow.
- Medium findings include a recoverable interruption with no exposure. Fix and add a regression test.
- Cosmetic requests that affect no safety decision belong in product review.

See [the threat model](docs/security/threat-model.md). Review code with its exact dependency lock, distribution path and browser policies. An automated review alone cannot approve release.
