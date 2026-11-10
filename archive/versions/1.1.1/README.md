# Lumora 1.1.1 — private Windows x64 release

Version basis: the previously published private 1.1.0 archive (`private-archive-2026-11-02`). This release is **1.1.1**, not 1.0.7. Target: private `DrFUT/Lumora`, tag `v1.1.1`. No existing tag or asset is replaced.

## Integrated source and runtime

The isolated release branch combines the accepted native-player/Cinema UI V2 work with published 1.0.6 commit `da48e12343f67bd3b0b609cd7fa97fc0d3d74592`. Library search, continue-watching artwork and source fixes are retained. Existing TV Mode worktrees are preserved; production TV Mode is outside this release's validated scope.

`play_launch` defaults to `lumora_player::open` inside the single Lumora Tauri Core. The Rust playback actor, libmpv, native video HWND and transparent Cinema WebView share the application PID. WebView2 browser subprocesses and the existing Node database/service helper are separate runtime components, not a second Player application. The versioned launcher only bootstraps Lumora and does not host playback. Explicit user-selected PotPlayer compatibility remains available separately.

The existing `com.mycinema.app` / `MyCinema` installation identity is retained for upgrades. There is no Player.exe or Python runtime in this payload. The default build hook no longer invokes the standalone Player build/version-increment/Python staging chain. Updater signing remains enabled; the existing example updater endpoint is not a configured distribution service. This private release supports installer download and manual upgrade, not a claimed automatic-update rollout.

The controlled dynamic engine closure is unchanged from the accepted integration and verified private 1.1.0 installer. `libmpv-2.dll`: 2,726,400 bytes, SHA-256 `f5ef7ada412747930a7afaee976c7dfc3a32e741e654dd10cdd1b082446abf1e`. All 16 engine DLLs plus Node are enumerated in [runtime-inputs.json](runtime-inputs.json).

## Changes and release fixes

- Cinema UI V2: compact cleaned title, restrained gradient controls, consistent line icons and focus states, collapsed volume slider and narrow media information view.
- Performance and technical details remain available and collapsed by default; displayed values retain actual mpv/system sources.
- Added the missing `controls` window Tauri capability to the release integration.
- Fixed native-host keyboard routing when controls are visible but the host HWND still owns focus. Visible WebView keyboard input keeps its DOM route; other applications are not intercepted.
- Retained session IDs, event receipts/deduplication, precise progress and history persistence. No existing database/history semantics are rewritten.
- Preserved exact engine/Node licenses, supplemented exact locked Rust package notices, and supplied corresponding engine/MPL source materials.

## Actual verification — final package payload

| Check | Result | Evidence scope |
|---|---|---|
| Rust library tests | PASS — 54 passed, 26 ignored | Includes native input policy, actor/session, history, launcher sealing/recovery and updater checks. Ignored external-player fixture tests are not passes. |
| Cinema/business/history/published regressions | PASS — 25/25 | Cinema V2, bridge/session ordering, history transactions, search and credential routing. |
| Lumora core related regressions | PASS — 53/53 | Library/search, personal pages, media sources, scan jobs, credential persistence and local WebDAV gateway. Overlaps the 25-test run; counts are not added. |
| Release bins and Tauri NSIS | PASS | Offline, locked, Windows x64 optimized build. |
| NSIS compressed integrity | PASS | Bandizip test: All OK. |
| Payload inventory/runtime identity | PASS | 639 files; all 17 pinned runtime inputs match size and SHA-256; no database, key file, standalone Player or Python payload found. Text signature scan is heuristic, not a proof against every possible secret format. |
| Real WebView2 + mpv | PASS — 41/41 | Actual extracted final installer payload, 3840×1608 HEVC/D3D11VA/WASAPI, controls, seek, volume/mute, held-key restoration, menus, info/performance, fullscreen, stop/reopen, stale sessions. |
| Native Windows input | PASS — 3/3 | Actual owned foreground HWND, hidden Space pause/resume and held Right 2×/release recovery. Human-scale 100ms Space input; no claim for 5ms injected presses. |
| Actual multi-audio/Chinese subtitle media | PASS — 7/7 | Existing 4K MKV, real Cinema menu audio/subtitle switching, selected state and selection retained through seek/play/pause. No HDR/Dolby Vision certification implied. |
| Real history/lifecycle/restart | PASS — 26/26 | Isolated SQLite, exact paused-frame persistence, original receipt replay, contiguous events, invalid-media recovery, shutdown/restart and new PID playback. Includes per-session assertions. |
| Versioned installation layout | PASS — 7/7 | Original bundled launcher prepare/publish, seal, frontend/database health, real 4K in versioned payload and shutdown. No NSIS wizard execution. |
| Full NSIS installation/upgrade on a clean Windows user | NOT TESTED | Live-machine registry/install identity left intact. Isolated layout verification does not substitute for this check. |
| External real WebDAV playback | BLOCKED | No configured isolated external WebDAV acceptance account. Local gateway tests do not establish this result. |
| Production TV Mode / long controlled soak | NOT TESTED | Not release claims. |
| Independent reviewer | NOT TESTED | Reviewer tooling failed to read the candidate; no independent PASS claimed. |

Actual release payload application PID: **51652**, host HWND **1903732**, video HWND **4853214**. Native-module enumeration confirms the loaded DLL belongs to the same extracted payload. Tests used separate app-data, SQLite and WebView2 profiles. Raw evidence and real native screenshots remain in the isolated release worktree under `.release-dev/evidence/release-ui-04/`; media frames and personal local paths are not uploaded as source assets.

The initial mute timeout was retained, then eight instrumented toggles and subsequent full suites passed. Original native-key failures were retained; the focused-host routing fix passed red/green testing and the final native suite. A 24fps seek to 1234.567s settles to the actual frame at 1234.583333s; history compares that settled position exactly, rather than requiring an impossible sub-frame time.

## Artifact

`MyCinema_1.1.1_x64-setup.exe` — **40,576,336 bytes**.

SHA-256: `232d63a1e716118cb245c2e8af58af10e4c582c142f1e2916d60ab876abaf8c4`

Build completed: 2026-11-10 05:31:23 UTC. The installer is **not Authenticode signed**. The `.sig` is the existing Tauri updater signature, not Windows publisher signing. Exact asset hashes and the release source revision are recorded in the Release's `SHA256SUMS` and `build-record.json`.

## Rebuild inputs

Checkout `v1.1.1`; provide Node in `runtime/node.exe` and the controlled engine files in `staging/player-runtime/player-p0/deps/mpv-dev/`, verifying every size/hash in `runtime-inputs.json` before use. They can be obtained from the verified private 1.1.0 installer (SHA-256 `781941b238edbfad75f3204b0f09ddeeab36c557181d8fc078ba363a6d84d9ed`) without executing it. Retain `native-runtime.json` beside the engine DLLs. No binary is silently rebuilt or upgraded.

Build environment: Windows x64 MSVC, existing Cargo.lock, locally available dependencies and Tauri tooling. With `CARGO_TARGET_DIR` pointing at a new isolated directory, first run `cargo build --offline --locked --release --bins --manifest-path src-tauri/Cargo.toml`, then `cargo tauri build --ci --bundles nsis -- --offline --locked`. Supply the existing signing key through the Tauri signing environment; it is never a repository input or Release asset. Do not invoke the legacy standalone-player preparation script.

## Preservation

Only the isolated release branch/worktree is changed. Main `feature/lumora-tv-mode`, native-player and Cinema UI worktrees remain preserved. No reset, clean, force push, old-tag replacement, data migration, old artifact deletion or public visibility change is part of this release. The historical 1.1.0 source-recovery Gate remains BLOCKED; successful development/release validation does not rewrite that historical conclusion.
