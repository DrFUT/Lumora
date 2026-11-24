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
- Production signing environment: RESTORED by the administrator. The existing key was moved (not copied or regenerated) to a protected local signing directory. Its SHA-256 remains `798A15091775C52DD20783636189D385C6CC633707D68CFF0F8E152367DCF49D`; configured updater Key ID remains `CD5E0F810FCE56F8`. The key file and parent ACLs are protected from inheritance; SYSTEM and Administrators have full control, the release account has read access, and Authenticated Users / BUILTIN Users have no ACEs.
- Isolated signing check: PASS. The v1.1.4 signer read the existing key through `LUMORA_UPDATER_SIGNING_KEY_PATH`, signed only a temporary fixture file, and the `minisign-verify 0.2.5` verifier accepted it against the configured public key and trusted version. No private key content was printed or persisted by the test.
- Formal signed NSIS artifact: NOT BUILT in the key-recovery task; no formal installer was signed.
- GitHub v1.1.4 tag/Release/assets and Stable Manifest update: NOT CREATED in the key-recovery task.
- Installed 1.1.3-to-1.1.4 upgrade and data-retention check: NOT RUN. The current `Lumora` uninstall registration on this machine reports 1.1.2, and no signed v1.1.4 installer exists yet.

## Release gate

The production signing environment is now safe and has passed an isolated signature round-trip. This completes key-recovery only; the formal release, immutable asset upload, Stable Manifest update, and installed upgrade/data-retention validation remain pending and were not performed in this task.
