# Trust boundaries and pass criteria

A local developer serves a fixed single-page build only on IPv4 loopback. The browser receives all code before setup. One temporary worker creates a fresh 12-word BIP39 backup and the BIP84 test coin external branch. It passes the words and public data to the page and terminates. The page displays the words once. The operator writes them down, hides them and checks the first receiving address from an independent regtest wallet. Permission reveals an exact public record locally. There is no service to save it.

Assets are the backup and derived secrets, the receiving branch, the address the user checks and their decision to disclose. The private branch must never leave the worker. The backup appears in the worker, the page and the operator's copy. Anyone reading it can spend. The public branch links future deposits. The observer can learn this history but cannot sign from it. Never share a descendant private key. A single matching address cannot prove exclusive control or complete wallet discovery.

## Tests required

1. Reject unsupported origins, framing, stale sessions, a failed worker and missing secure randomness. Do not fall back to any other network or entropy source.
2. A fresh session produces exactly twelve words and independently reproducible native SegWit regtest addresses. No preexisting secret import, mainnet setting, wallet signing, Cloud connection or payment path exists.
3. Hide the words before checking an address. End a session on cancellation, timeout, navigation or hiding the backup. Test mismatched addresses, a rejected export and an interrupted worker.
4. No sensitive data in requests, logs, history state or persistent browser storage. Use a harmless request marker and a modified script control. User consent must release only a narrow public record.
5. Independently reconstruct addresses and spend disposable funds after the browser and watcher close. Confirm discovery beyond empty addresses with a stated scan range.
6. Compare two builds from locked inputs. Check installed dependency advisories. Review the source at the first implementation and after changes.

## Limits

Trust the initial document, HTTP policy, dependency distribution, builder, operating system and browser. This test cannot defend against a hostile publisher, altered document and policy together, compromised extensions, device capture, memory forensics or a false address from a compromised wallet. JavaScript cannot promise secure erasure of strings or browser buffers. Timeouts and screen clearing reduce exposure. Never use an existing backup. No one should request these words in a website form.

Separate release approvals, independent distribution monitoring, actual-device testing, wallet compatibility, private hosting, authentication, protection for receiving changes and a security review of the final integration remain outside this local test.
