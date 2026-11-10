# Lumora Cinema UI V2 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Refine the existing Cinema UI into a restrained, cinema-first presentation without changing native playback or state semantics.

**Architecture:** Add a dedicated presentation stylesheet after the existing legacy-compatible rules, make playback performance a collapsed disclosure, and retain all existing IDs and event bindings. Validate with the existing Cinema UI tests and one real Tauri/WebView2 run.

**Tech Stack:** Existing HTML/CSS, native ES modules, Tauri/WebView2, current Playwright harness.

**Spec:** `docs/superpowers/specs/2026-11-09-lumora-cinema-ui-v2-design.md`

## Global Constraints

- Preserve native mpv HWND and transparent WebView2 overlay.
- Preserve Hidden / Visible / Paused / MenuOpen / Seeking semantics.
- Preserve existing IDs, IPC commands, track menus and Cinema Info data sources.
- Do not add dependencies or alter playback engine, database or IPC contracts.

## Review Focus

- Hidden overlay must remain hit-test transparent.
- Paused and menu-open states must keep controls visible.
- Info/performance disclosure must not break existing metric refresh.
- Long titles and narrow windows must remain readable.
- Reduced-motion users must not receive delayed interaction.

### Task 1: Cinema UI V2 presentation layer

**Files:**
- Create: `prototype/cinema/cinema-v2.css`
- Modify: `prototype/cinema/index.html`
- Test: existing `prototype/cinema/player.test.mjs` and `.native-dev/accept-native.mjs`

- [ ] Add scoped variables, rails, controls, menus and info-sheet styles.
- [ ] Collapse performance section without changing metric IDs.
- [ ] Run static and browser tests.
- [ ] Run real Tauri/WebView2 UI suite and record evidence.
