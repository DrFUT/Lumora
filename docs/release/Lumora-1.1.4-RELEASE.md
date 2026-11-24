# Lumora 1.1.4

Lumora 1.1.4 fixes update checks on Windows systems that use the current user's WinINet proxy.

- Fixes updater connections on Windows installations that use the current user's WinINet system proxy. The Tauri Updater's reqwest 0.13.4 client now discovers the Windows system proxy.
- Retains bounded retries for transient update-check network failures.
- Preserves HTTPS certificate validation, Tauri updater signature verification, and the SHA-256 payload check.

The fix was checked with five independent reqwest requests and ten real WebView2 updater checks on the author's Windows configuration. All ten WebView2 checks returned the current Stable version and the Settings page reported that Lumora was up to date. These checks validate update discovery; they do not claim external WebDAV, OpenList, media-device, or model-provider service availability.

Security checks remain enabled: HTTPS certificate verification, updater signature verification, and the SHA-256 payload check.

## Release artifact

- Version: `1.1.4`
- Channel: Stable
- Platform: Windows x86_64 NSIS
- Source baseline: `bb230322ea514e1bbe201b5e8b48192bdd415959`
- Installer path, size, SHA-256, signature fingerprint, Git tag, and public Release URL will be recorded in the release closure after the immutable artifact is built and verified.

## Validation

- Rust full suite: PASS — app library 98 passed, 26 ignored; launcher 9/9 passed.
- Updater Playwright suite: PASS — 2/2 serial tests.
- Release pipeline, preflight, updater protocol, and public-tree tests: PASS — 10/10 Node tests. The pipeline's generated test key exists only in an OS temporary directory and is removed by the test.
- Frontend JavaScript syntax: PASS — 40 JavaScript/module files. TypeScript: PASS — `npx tsc --noEmit`.
- `cargo check --locked --offline`: PASS. The complete source suite compiled and passed.
- Formal signed NSIS artifact: BLOCKED before signing. The existing production key inherits Windows ACL entries granting `Authenticated Users` modify access and `BUILTIN\Users` read access. A narrowly scoped ACL hardening attempt was denied by Windows; the key's bytes and ACL remain unchanged. No signature was generated with this key in this release attempt.
- GitHub v1.1.4 tag/Release/assets and Stable Manifest update: NOT CREATED; waiting for production signing access to be made safe.
- Installed 1.1.3-to-1.1.4 upgrade and data-retention check: NOT RUN. The current `Lumora` uninstall registration on this machine reports 1.1.2, and no signed v1.1.4 installer exists yet.

## Release gate

The source preparation is ready, but formal release is **BLOCKED** at the production signing-key access-control gate. Before signing, restrict access to the existing key file so unrelated local users cannot read or modify it, while retaining access for the authorized release identity. Do not generate or replace the key; the configured public updater key must continue to match the protected existing key. Then re-run the signed build, signature verification, upload, Stable Manifest update, and installed upgrade validation.
