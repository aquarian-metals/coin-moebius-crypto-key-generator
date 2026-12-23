# Review and reporting

The two builds have separate release fingerprints. Use disposable accounts for every automated check, including checks of the Bitcoin mainnet format. Never reuse test words. Keep real recovery words offline. Only the public receiving branch is intended for the Dashboard.

Report concerns privately to the project owner. Provide versions, the affected boundary, how to reproduce with harmless data and expected vs. actual behavior. Never include wallet words, private keys, unredacted public branches, customer information or real credentials.

- Critical findings include disclosure of spending data, destination substitution, or any payment or signing path in the generator. Stop the test, isolate the build and withhold distribution until independently retested.
- High findings include unauthorized export, replay of closed sessions, address mismatch, delivery of an unapproved release, failure to isolate the setup host, or a missing security control that exposes material. Block the affected flow.
- Medium findings include a recoverable interruption with no exposure. Fix and add a regression test.
- Cosmetic requests that affect no safety decision belong in product review.

See [the threat model](docs/security/threat-model.md). Review code with its exact dependency lock, distribution path and browser policies. An automated review alone cannot approve release.

Treat a mismatch between the approved fingerprint and either copy as a stop condition. Keep the suspect file closed and retain only non-sensitive evidence. See [release checks](docs/security/release.md) for the roles and paths that can change the first response.

Copying and displaying a QR code are explicit private data transfers initiated by the user. Report any clipboard write or QR display without a user action, persistence of a visible phrase after leaving backup, a public key displayed before all three questions are answered, or any unauthorized public record transfer. The local test displays the public details before consent and must not upload or persist them even after agreement. Use only synthetic test data. Never include screenshots of a recovery phrase or its QR code.

The offline app embeds the same generator as the matching browser release. In the Dashboard, only the isolated generator may display the recovery words. The Dashboard must never receive them, any private key or a receiving key without consent. Report any unexpected network request, file, native permission, popup, update attempt or difference from the reviewed browser page. The desktop shell depends on the operating system’s WebView. No public signing or distribution is authorized. See the [desktop boundaries](docs/security/threat-model.md) and [generator selection rules](docs/generators.md).
