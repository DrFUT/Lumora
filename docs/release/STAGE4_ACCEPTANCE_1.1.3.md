# Stage 4 acceptance — Lumora 1.1.3

Date: 2026-11-21  
Version: `1.1.3`  
Acceptance JSON: `.rc-runtime/release-1.1.3/acceptance.json`

## Results

| Check | Result | Evidence |
|---|---|---|
| Versions and Stable endpoint all equal 1.1.3 | PASS | `node tools/release_preflight.mjs --channel stable` |
| Public tree contains only reviewed metadata | PASS | `node tools/public_release_audit.mjs release/public-repo` |
| Local installer hash equals Manifest | PASS | SHA-256 `00c756dd801568b34805791c24fdb987204d6ebfe3d9736258ae2c17e27d52c7`, 40029813 bytes |
| GitHub Release asset metadata equals local artifact | PASS | API reports same size/digest for `v1.1.3` |
| Raw public Manifest available and protocol-valid | PASS | Raw fetch succeeded; `updater_protocol_check` passed |
| Updater UI cancellation path | PASS (fixture) | Playwright `tests/updater.spec.ts`: 1 passed; production installed binary remains unverified |
| Signature/hash/version failure handling | PARTIAL | Protocol tests 2/2 and Rust updater tests 4/4 passed with local staging assets; production installed binary remains unverified |
| Direct remote installer byte download | PARTIAL | Current network timed out after 120 seconds at 4,382,667 bytes; complete downloaded-byte comparison unavailable |
| Old 1.1.2 install detects and installs 1.1.3 | NOT VERIFIED | Requires complete remote download and isolated installed WebView2 run |
| Post-install user data, Jarvis, playback and WebDAV regression | NOT VERIFIED | Requires real installed package and external/device fixtures |

## Build and release evidence

- Local `cargo tauri build --ci --bundles nsis` completed with a protected signing key; final installer is 40029813 bytes.
- Rust updater unit tests passed 4/4 when the existing local `staging/player-runtime` and integration frontend assets were mounted into the isolated Worktree; those ignored assets are not part of the release branch.
- Tauri signature carries `version:1.1.3`; detached signature and Manifest are consistent.
- Public repository: <https://github.com/DrFUT/Lumora-Releases>
- Release: <https://github.com/DrFUT/Lumora-Releases/releases/tag/v1.1.3>
- No source, database, debug symbol, cache or private key was uploaded.
- No historical local artifact was deleted. The partial direct-download verification means local installer and signature remain retained.

The release is suitable as a published GitHub artifact with API digest evidence, but full production acceptance remains **PARTIAL** until a complete remote installer download and real Windows/WebView2 installed update run succeed.
