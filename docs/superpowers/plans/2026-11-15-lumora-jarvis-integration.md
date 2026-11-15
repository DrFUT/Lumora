# Lumora Jarvis Integration Implementation Plan

> For agentic workers: use superpowers:executing-plans task by task.

Goal: one Lumora Windows Desktop app on v1.1.1 with Jarvis UI/Core and verified in-process playback.
Architecture: preserve release player actor/IPC/history/Cinema; add Jarvis and adapt its boundary.
Tech Stack: existing native JS, Tauri 2, Rust, SQLite/DPAPI, OpenAI-compatible SSE.
Spec: docs/superpowers/specs/2026-11-15-lumora-jarvis-integration-design.md

## Global Constraints
Only new Worktree writes; protected main and original Jarvis untouched. TV frozen. No legacy Player/Python, extra long-running Jarvis executable, merge/push/release/deletion. Per-stage commits. Candidate 1.1.2 isolated dev identity.

## Review Focus
- Confirmation after session changes must fail under native open gate.
- Timeout/cancellation after dispatch must never claim undo.
- Context heartbeat must not replace real playback with UI assumptions.
- Companion mode switches preserve stream/conversation and native Cinema lifecycle.
- Latest search/stills/credentials/updater/history must survive shared-file edits.

### Task 1 / A: Baseline
- [x] Check/tag/status/target, create new Worktree and snapshot protected files.
- [ ] Verify pinned native runtime and existing Node baseline; commit Stage A report/design/plan.

### Task 2 / B: Jarvis migration
Files: jarvis/*, src-tauri/src/jarvis/*, capabilities/jarvis.json, service/media_library.ts, tests/jarvis/*; minimal lib/build/Cargo/service hooks.
Interfaces: Core/DPAPI/provider/store/tasks stay unchanged except documented adapter points.
- [ ] Run original state/media/task tests before migration for missing import RED; migrate selected modules.
- [ ] Add media_library_query and deletion to published adapter without replacing search/stills.
- [ ] Run Node+Rust compile/tests; record migration manifest and commit B.

### Task 3 / C: Player adapter
Files: src-tauri/src/jarvis/player_api.rs and native service additive expected-session guard; no new player IPC.
- [ ] Test state projection, command mapping, stale confirmation, timeout classification RED.
- [ ] Adapt existing playback_status/control/play_launch and verify actual snapshot properties.
- [ ] Relay official playback events to Jarvis; run tests; commit C.

### Task 4 / D: Unified UI/lifecycle
Files: prototype/app.js/personal.js, frontend staging tool/config, lib.rs shutdown.
- [ ] Migrate only Jarvis route/hooks, preserve published UI/Cinema and launcher.
- [ ] Verify asset inventory and lifecycle; commit D.

### Task 5 / E: Real acceptance
Files: focused new native acceptance scripts and docs/integration-evidence.
- [ ] New target build, Node/Rust full and Desktop regressions.
- [ ] Real WebView2 + same-PID libmpv video/Cinema, Jarvis query/pause/resume/seek/volume/stop/events, mode switch mid-stream and restart.
- [ ] Record errors and minimal fixes, screenshots/JSON, external model BLOCKED if unavailable. Commit E.

### Task 6 / F: Delivery
- [ ] Final review, source/runtime/artifact hashes, protected-source verification.
- [ ] Six reports and final PARTIAL/CLOSED/BLOCKED, artifact + SHA, phase commit list. Commit F and stop.
