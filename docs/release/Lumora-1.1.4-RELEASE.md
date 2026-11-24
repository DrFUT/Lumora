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
- Installer: `.rc-runtime/release-1.1.4/Lumora_1.1.4_x64-setup.exe`
- Size: `40029474` bytes
- SHA-256: `3cf10954b3b95c901dafdf3d26235dbe8f31531b0ee2d232dfa16f7d5622f899`
- Detached signature SHA-256: `b66b55c1cffd118c277c317783c7e825156f520b8f3f266fc79b73fbac99c111`
- Signed trusted version: `1.1.4`; verified using configured updater public Key ID `CD5E0F810FCE56F8`.
- Stable Manifest candidate: `.rc-runtime/release-1.1.4/stable/latest.json`; it references the v1.1.4 GitHub Release URL and matches the installer hash/signature.
- Stable Manifest candidate SHA-256: `b3b9587404160de2ae716779783d1f19ba2bcf64fa702625aeb338ee1f355886`.
- Public Release URL: `https://github.com/DrFUT/Lumora-Releases/releases/tag/v1.1.4`.
- Private source commit: `b2803f0f0d7c7fb5befc090574d1db0d16c00d4f`; annotated tag `v1.1.4` points to that commit (`72cee3b5bd91777dcf388bcf6ee6246f04098264` tag object).
- Public Manifest commit: `1c5e30b05e9eb5c38882262507ee98bc52e10aee`.
- Private release-closure record and Stable mirror are finalized in a follow-up source commit after runtime acceptance.

## Validation

- Rust full suite: PASS — app library 98 passed, 26 ignored; launcher 9/9 passed.
- Updater Playwright suite: PASS — 2/2 serial tests.
- Release pipeline, preflight, updater protocol, and public-tree tests: PASS — 10/10 Node tests. The pipeline's generated test key exists only in an OS temporary directory and is removed by the test.
- Frontend JavaScript syntax: PASS — 40 JavaScript/module files. TypeScript: PASS — `npx tsc --noEmit`.
- `cargo check --locked --offline` and Tauri release NSIS build: PASS.
- Production signing environment: PASS. The existing key was moved (not copied or regenerated) to a protected local signing directory. Its SHA-256 remains `798A15091775C52DD20783636189D385C6CC633707D68CFF0F8E152367DCF49D`; configured updater Key ID remains `CD5E0F810FCE56F8`. The key file and parent ACLs are protected from inheritance; SYSTEM and Administrators have full control, the release account has read access, and Authenticated Users / BUILTIN Users have no ACEs.
- Formal NSIS artifact signature: PASS. Independent `minisign-verify 0.2.5` verification succeeded against the configured public key; the trusted version is 1.1.4. The PE FileVersion and ProductVersion are both 1.1.4.
- Package content scan: PASS — no secret-key marker, PEM private key marker, signing key path, test fixture text, or test key filename detected.
- Local candidate Manifest protocol and hash checks: PASS. Staged public metadata tree audit: PASS.
- GitHub Release v1.1.4 created and uploaded assets re-downloaded for byte-level validation: PASS — both downloaded sizes and SHA-256 digests match the locally signed files and GitHub Release API metadata.
- Remote Stable Manifest: PASS — HTTP 200, version `1.1.4`, signed trusted version `1.1.4`, asset URL correct, and SHA-256 equals the Release/API/local installer digest.
- Historical v1.1.3: PASS — Release and installer remain available with original API SHA-256 `00c756dd801568b34805791c24fdb987204d6ebfe3d9736258ae2c17e27d52c7`.
- Starting isolated installation registered 1.1.2. The signed v1.1.4 NSIS installer completed with exit 0; launcher state committed active `1.1.4` and kept `1.1.2` as previous. A real installed WebView2 process reported version `1.1.4`; source/library/player-config IPC succeeded and Settings reported “当前已是最新版本”. This validates the signed installer upgrade path from the current 1.1.2 test installation.
- **In-app update from v1.1.3: NOT VERIFIED / BLOCKED in this WinINet-only network environment.** The officially downloaded v1.1.3 installer passed SHA-256 and Minisign verification. The pre-populated directory rolled its health candidate back; running its v1.1.3 payload directly and invoking real updater IPC returned a Stable Manifest network error. Version 1.1.3 predates the system-proxy fix. No proxy override or security bypass was used. The subsequent successful upgrade used the signed v1.1.4 NSIS installer, not an in-app v1.1.3 download.
- Data retention: PARTIAL. A snapshot of 1,160 files under default `%APPDATA%` had zero changes. In the dedicated test data root, `player.json` and `lumora.db` retained their pre-install SHA-256; SQLite integrity is `ok`, and `lumora.db` still has one `play_history` row and one `playback_state` row. `jarvis.db` changed SHA-256 on first 1.1.4 startup but remains 32,768 bytes with SQLite integrity `ok`; it contains the companion/meta tables and zero conversation/message rows. Because only the pre-upgrade Jarvis DB hash (not a row-level snapshot) was saved, exact row-by-row Jarvis retention cannot be asserted.
- The isolated Windows Uninstall registry has both an old `Lumora` 1.1.2 entry and a `Lumora Jarvis Integration` 1.1.4 entry pointing at the same test directory. The launcher active slot and application IPC report 1.1.4; this duplicate display registration was not manually edited.

## Release gate

The official v1.1.4 Release and Stable Manifest are published and verified. The isolated installation is active at 1.1.4 and the current app checks Stable successfully. This report does not claim that the unfixed v1.1.3 binary can self-update in place; the author's signed installer upgrade was performed with the official v1.1.4 NSIS installer. Distribution is PASS; legacy v1.1.3 in-app discovery and exact Jarvis row-level retention remain PARTIAL.
