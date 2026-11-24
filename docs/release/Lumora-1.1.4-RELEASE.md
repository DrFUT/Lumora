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
- Public Release URL: `https://github.com/DrFUT/Lumora-Releases/releases/tag/v1.1.4` (pending creation).

## Validation

- Rust full suite: PASS — app library 98 passed, 26 ignored; launcher 9/9 passed.
- Updater Playwright suite: PASS — 2/2 serial tests.
- Release pipeline, preflight, updater protocol, and public-tree tests: PASS — 10/10 Node tests. The pipeline's generated test key exists only in an OS temporary directory and is removed by the test.
- Frontend JavaScript syntax: PASS — 40 JavaScript/module files. TypeScript: PASS — `npx tsc --noEmit`.
- `cargo check --locked --offline` and Tauri release NSIS build: PASS.
- Production signing environment: PASS. The existing key was moved (not copied or regenerated) to a protected local signing directory. Its SHA-256 remains `798A15091775C52DD20783636189D385C6CC633707D68CFF0F8E152367DCF49D`; configured updater Key ID remains `CD5E0F810FCE56F8`. The key file and parent ACLs are protected from inheritance; SYSTEM and Administrators have full control, the release account has read access, and Authenticated Users / BUILTIN Users have no ACEs.
- Formal NSIS artifact signature: PASS. Independent `minisign-verify 0.2.5` verification succeeded against the configured public key; the trusted version is 1.1.4. The PE FileVersion and ProductVersion are both 1.1.4.
- Package content scan: PASS — no secret-key marker, PEM private key marker, signing key path, test fixture text, or test key filename detected.
- Local candidate Manifest protocol and hash checks: PASS. Staged public metadata tree audit: PASS. The source repository's Stable mirror and public Stable Manifest are still 1.1.3 pending asset upload.
- GitHub v1.1.4 source tag/Release/assets and remote Stable Manifest update: PENDING.
- Installed upgrade/data-retention check: PENDING. The current `Lumora` uninstall registration reports 1.1.2; no assumption of 1.1.3 installation is made.

## Release gate

The local signed artifact is verified and retained. Do not move the public Stable pointer until the GitHub Release assets are uploaded and re-downloaded for size and SHA-256 verification; then update the Manifest and complete real installed upgrade/data-retention validation.
