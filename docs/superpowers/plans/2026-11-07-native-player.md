# Lumora Native Player Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans, with independent history and window modules delegated under dispatching-parallel-agents. Preserve all existing work and evidence.

**Goal:** Run libmpv, native playback windows, Cinema UI and reliable history under the one Lumora Tauri Core PID.

**Architecture:** A Rust-owned bounded actor performs all libmpv calls; existing public playback commands target it directly. Native windows and a transparent owned WebView2 use the same AppHandle. SQLite event writes preserve the existing receipt protocol.

**Tech Stack:** Existing Rust/Tauri, Windows APIs, existing libmpv DLL, plain JavaScript Cinema UI, existing SQLite tables.

**Spec:** `docs/adr/ADR-native-player-in-process.md` and user's explicit integration task.

## Constraints and review focus

No Player.exe, Python or Node engine sidecar; no localhost playback-command server. No mpv upgrade, schema changes, formal release, artifact replacement or TV source edits. Test stale commands, duplicate/conflicting receipts, rapid media changes, close/reopen, initialization/decoder failure and teardown before HWND destruction.

## Tasks

- [ ] 1. Freeze source inputs and preserve main/index identities; map source modules (Phase 0).
- [ ] 2. Port existing SQLite receipt transaction to `native_player/history.rs`, with real database compatibility and rollback/duplicate/stale tests. Interface `History::open(path)`, `record(event) -> Result<Value,String>`.
- [ ] 3. Port c01 video_surface/input and owned windows to `native_player/windows.rs`, retaining tested UI. Interface `ensure(app,title)->Result<(u64,u64),String>`, `hide(app)`, `shutdown(app)`; window close requests call `request_close(app)`.
- [ ] 4. Add FFI engine actor, command validation, sessions and ordered events; red-green Rust tests and real DLL initialization. Integrate through existing `play_launch/status/control`, preserve data identity and history semantics.
- [ ] 5. Register native window commands/capabilities and replace Cinema UI backend adapter only. Build one isolated Lumora debug application with new target/identifier, bundle disabled and default hook unchanged.
- [ ] 6. Run genuine 4K HEVC through library selection; inspect PID, modules and HWND ownership; test pause/resume/seek/stop/close/reopen, history replay/restart, failed media recovery, overlay and input, Desktop/TV. Record untested hardware/features honestly.
- [ ] 7. Independent final code review, fix consequential findings with regressions, and produce hashes, source diff and acceptance report. No merge/publish/cleanup.

## Execution ledger

2026-11-07: User explicitly requests execution; no new product/design interview required. Snapshot of 277 current main-worktree files imported into a fresh branch/worktree; original files and index untouched. Additional existing frontend/TV source copied read-only. P1 FFI currently Python and Core/EventBridge JavaScript: translating these thin adapters is necessary for the stated same-PID constraint; no engine replacement.

## Checkpoint ledger — 2026-11-09

- Ruling: keep the Node catalog/WebDAV gateway only for media resolution and authenticated byte delivery; playback commands remain Rust actor → libmpv in the Lumora PID. This satisfies the no playback-command IPC constraint while preserving existing media source behavior; cost if wrong is that gateway boundaries would need redesign.
- Input diagnosis: low-level hook handles were non-zero but real callbacks stayed at 2 while `GetMessageW` blocked. Changed the dedicated input thread to a bounded message pump plus `GetAsyncKeyState` edge sampling for nine player shortcuts; retained hook, focus and mouse paths.
- Verification: focused Rust edge test 1/1; isolated cargo build exit 0; real 4K `real-input-19` showed same PID, D3D11VA, valid HWND ownership, long ArrowRight 2x/restoration. Five-millisecond synthetic Space remained PARTIAL; 100ms hold paused successfully in `real-input-19/native-input-diagnostic.json` before the probe's paused-state hide assumption blocked its resume phase.
- Gate status: single-process engine, history and controlled network are PASS within evidence scope; native OS input and production TV/external WebDAV keep overall integration PARTIAL/BLOCKED.
