# Checking a release

Each network has a separate pinned build. Run `npm run build:mainnet` and `npm run check:mainnet` for the Bitcoin mainnet file. Compare its bytes with [the mainnet release record](../../release/mainnet.json), the offline desktop build and the copy offered for download. Use a separately supplied fingerprint. An operator with permission to replace the Dashboard could replace its fingerprint too. Keep the generator outside the Dashboard origin. For browser setup verify the separate API response, frame restrictions, exact release hash, sender checks and explicit approval with a disposable account. The browser path depends on both publishers. The independent hosting controls below remain a separate deployment requirement for wider access.

## Test builds

There is one test release for two ways to start setup. The online path runs locally in [workerd](https://github.com/cloudflare/workerd). A desktop user can open the exact same HTML offline. Both use fresh, disposable Bitcoin regtest accounts. No live origin, deployment command or publishing credential belongs in this project.

## Prepare a release

1. Review the source, dependency lock, Worker, launcher and tests. Give each release a new regtest version in the package and lockfile. Keep an independent copy of the last trusted record.
2. Run `npm ci` and `npm run build` in two clean directories from the same reviewed source. Compare the full HTML bytes and the SHA-256 of `src/delivery.mjs`. Inspect the proposed changes. A matching build only establishes repeatability.
3. After review, record the version, network and two SHA-256 values in [the release record](../../release/regtest.json). The build must never update it. A new page or Worker needs a new review. One operator can perform this process.
4. Run `npm run verify` and `npm run test:core`. Run `npm start` and compare the actual response with the exported file. The launcher checks the complete page, header values, status and absence of redirects before printing the link. The runtime has a single loopback socket and blocks outbound connections.
5. For any future publication, retain each version’s source, file and hashes. Make the fingerprints available through a separately protected release channel. Copying a digest from the same untrusted download does not authenticate it. A file’s own code cannot check itself before it runs. Verify a new desktop file before replacing an old one and never ask for earlier recovery words. An older copy stays usable offline and cannot learn of a recall.

## Before any hosted trial

The loopback test build rejects public origins. The steps below need separate authorization and a new reviewed build. They describe a future test with worthless coins.

| Who | Access needed | What must stay out of reach |
| --- | --- | --- |
| Dashboard publisher | Only the dashboard resources it uses | Setup code, its releases, routes, DNS, response rewriting and access management |
| Setup publisher | Editor for the one existing setup Worker | Other Workers, route changes, DNS, account policies and the dashboard pipeline |
| Account owner | Initial provisioning, emergency access and recovery | Keep this identity out of routine publishing and automation |

Cloudflare’s [Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) require product Admin to create a Worker. Configure its hostname once, then remove that broad access from everyday releases. Check every direct role, group, legacy scope, personal token, automation token and build connection. Adding a narrow role does not remove a broad one. The setup Editor can still change the code, settings and rollback target. An [account administrator](https://developers.cloudflare.com/fundamentals/manage-members/roles/) can replace the controls. Protect the administrator and registrar with hardware-backed sign-in, recovery controls and change alerts.

1. Use a fresh, dedicated hostname with one exact HTTPS URL. Review every matching wildcard and exact [route](https://developers.cloudflare.com/workers/configuration/routing/routes/). A route can run ahead of the intended custom domain. Check DNS, redirects, response transformations, script injection, cache rules and prior service workers. A compromised dashboard can still direct people to a lookalike.
2. Keep the page inside the Worker. Do not add a static file origin, remote asset, analytics, external fetch, credential, data binding or service to save the public record. Local outbound restrictions apply only to this runtime. Recheck hosted controls separately.
3. Disable [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) and [version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) explicitly. Verify preview and deployment URLs independently. Restrict or disable alternate endpoints and confirm the page only loads on the intended origin.
4. On disposable resources, test the two publishing identities separately. The dashboard must be denied a harmless setup update and route or DNS changes. The setup identity must only update its own Worker. Confirm a denied cross-update in both directions, document the role scope and check audit records. Never run a write test on a live merchant host.
5. From outside the account, compare actual uncached bytes and headers to the trusted release. Check alternate URLs, stale versions and rollback. On mismatch, stop setup and investigate. Monitoring can detect some changes and cannot guarantee what each visitor received.

## Desktop package checks

For a mainnet release, put the versioned Mac and Windows ZIP files and Linux Debian package in one directory. Run `python3 tools/archives.py mainnet <directory>`. It verifies the embedded HTML, adds source and checksums and links back to the Dashboard. The public checksum list covers the Mac, Windows, Linux and source downloads. The host can add metadata to the page that links to them. Check the page links separately and verify all four downloads again after hosting them. Keep the test downloads separate.


Run the [generator review](../generators.md) before updating any locked version. Record the verified HTML, Worker, source, executable and package digests outside the editable project. Compare the downloaded packages with those records. If the only copy of a checksum travels with the package, it can show a mismatch but cannot authenticate the publisher. This private trial has no trusted public signatures.

Build with the locked Cargo dependencies and inspect the effective permissions, native libraries and installer contents. Run `npm run desktop:test` and `npm run desktop:probe`. Extract each actual archive, check the embedded bytes with `npm run desktop:check -- <executable>`, and exercise the shipped application independently. Test both Mac architectures, Windows WebView2 and Linux WebKitGTK. Record unavailable systems explicitly. Use only test accounts and never photograph the words or QR. Verify platform signatures separately before distributing anything outside the private trial.
