# Lumora 1.1.2 Stage 1.6 Blocker Resolution Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Resolve the RC1 installer identity blocker and the Cinema UI V2 hidden-to-visible wake blocker, then establish the strongest safe installation and regression evidence available without altering protected environments.

**Architecture:** Keep Lumora's public product name `Lumora` and application identifier `com.mycinema.app`. Extend the existing NSIS template with an explicit one-time compatibility reader for the prior `MyCinema` uninstall/location keys, then write only the current Lumora registry identity after the old installation directory is safely reused. Diagnose Cinema wake through the existing owned host/controls native input path and state machine; make the smallest event-routing change supported by a failing test.

**Tech Stack:** NSIS/Tauri 2, Rust Win32 native input, native JavaScript Cinema controls state machine, Node test scripts, real Windows WebView2/libmpv evidence.

**Spec:** `C:\Users\Dr.FUT\.codex\attachments\7f7942ae-dd8f-439a-bc5f-48f8c6f9d25b\已粘贴的文本.txt`

## Global Constraints

- Work only in `D:\MyCinema.worktrees\lumora-jarvis-integration`.
- Preserve RC1, Stage 1.2, Stage 1.5 evidence, backups, main worktree, original Jarvis worktree and TV Mode.
- No reset, clean, stash, forced checkout, merge, push, publish, formal tag, certificate generation, registry mutation in the daily user environment, or user-data destruction.
- Keep `Lumora` as the public product name and `com.mycinema.app` as the app data identity.
- A real isolated Windows user/VM is required before claiming NSIS install/upgrade/uninstall PASS.
- A local SSE fixture never counts as external model acceptance.

## Review Focus

- Existing MyCinema uninstall/location keys must be detected without creating a second installation: static rendered-script test plus isolated installer evidence if an environment exists.
- Old MyCinema shortcuts must be migrated only when their target belongs to the old installation: static target assertions plus isolated shortcut inspection.
- A failed upgrade must leave the old entry usable: preserve old registry/launcher until new payload registration succeeds; inspect rollback paths.
- Hidden Cinema must wake only for the owned player/controls window and must not inject into another foreground app: Win32 ownership assertions and 30 real cycles.
- A wake event must produce one Visible transition and not immediately re-hide: state-machine regression test and repeated real cycles.

### Task 1: Baseline and design

Files: create `docs/integration-stage-1.6.0-baseline.md` and `docs/integration-stage-1.6.1-installer-identity-design.md`.

- [ ] Record HEAD/state, protected hashes, RC1/old installer provenance, current Tauri and NSIS identities, data paths, Cinema event path, and environment availability.
- [ ] Record the compatibility design and explicit non-goals before editing code.
- [ ] Commit the baseline/design documents.

### Task 2: Installer compatibility contract

Files: create `tests/installer-identity-stage16.test.mjs`; modify `src-tauri/nsis/installer.nsi`.

- [ ] Write a failing static contract test for `LEGACY_PRODUCTNAME=MyCinema`, legacy uninstall/location keys, previous-install detection, old-key location recovery, safe post-install key migration, and target-checked old shortcut handling.
- [ ] Run it and observe the expected missing-contract failure.
- [ ] Add the minimal NSIS compatibility variables/functions and replace current-key-only reads in initialization, reinstall, migration and uninstall selection.
- [ ] Delete old registry keys only after the new Lumora key and install location are written successfully; do not touch user AppData.
- [ ] Run the contract test green and compile the rendered NSIS script with `makensis`/a fresh Tauri bundle when feasible.
- [ ] Commit the installer fix separately.

### Task 3: Cinema wake root cause and fix

Files: create `tests/cinema-wake-stage16.test.mjs`; modify only the owning native/controls files after RED evidence.

- [ ] Add a failing state/native-event test that proves an owned hidden-player mouse activity must transition to Visible exactly once and reset its wake gate.
- [ ] Run it RED.
- [ ] Trace native callback eligibility, foreground ownership, click-through state and `controls-state` transitions with one diagnostic field at a time.
- [ ] Implement the smallest production fix, preserving owned-window checks and preventing foreign foreground input.
- [ ] Run the unit/state test GREEN and the affected Cinema tests.
- [ ] Commit the Cinema fix separately.

### Task 4: Independent RC2 and safe environment audit

- [ ] Re-snapshot protected packages/workspaces before any build.
- [ ] If Tasks 2–3 change product/build inputs, build an independent RC2 directory and hash every file; never touch RC1.
- [ ] Recheck Sandbox/Hyper-V/existing VMs without enabling system features. If unavailable, record the concrete blocker and do not run NSIS against HKCU.
- [ ] If a real isolated environment is already available, run first install, 1.1.1→1.1.2 upgrade, shortcut/registry/path checks, uninstall and data retention; otherwise mark all installation lifecycle outcomes BLOCKED.

### Task 5: 30-cycle Cinema and affected regression

- [ ] Run 30 real hidden→wake cycles with the independent build, recording success/failure, latency, focus HWND/PID and transitions. Stop safely on foreign foreground.
- [ ] Run affected Desktop, Assistant/Companion, Player/libmpv, data compatibility and package tests; retain historical results as historical.
- [ ] Commit reports and final protection snapshot.

### Task 6: Final report and review

- [ ] Produce `docs/integration-stage-1.6.2-cinema-wake-fix.md`, `docs/integration-stage-1.6.3-windows-test-environment.md`, `docs/integration-stage-1.6.4-install-lifecycle-acceptance.md`, `docs/integration-stage-1.6.5-release-dependencies.md` and `docs/integration-stage-1.6-final-report.md`.
- [ ] Perform one fresh read-only review of the whole branch.
- [ ] Classify final status CLOSED/PARTIAL/BLOCKED honestly; stop without publishing.
