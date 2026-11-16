# Stage 1.3.0 基线核验

- Worktree: `D:\MyCinema.worktrees\lumora-jarvis-integration`
- Branch: `integration/lumora-jarvis-v1.1.1`
- HEAD: `2f4d13aa3fd9884cf6a7c5d1ee07a232254f2720`
- Product: `1.1.2-dev`
- Working tree: clean at inspection time.
- Stage 1.2 package remains intact at `output/integration/Lumora-Jarvis-1.1.2-dev-stage12-0d153c944b4b`; its exe SHA-256 is `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`.

## Previous failure

The 61/62 Desktop run failed at `tests/detail-presentation.spec.ts:36`, test “official logos, sharp backdrop, full episode rail, seasons and exact playback selection”. The assertion first waited for `body` to leave `booting`; on successful startup repetitions it reached the later assertion at line 58, which expected one `playback_update` call after a mocked `play_launch`.

The complete failure is retained in `docs/integration-stage12-evidence/desktop-initial.log`, `desktop-baseline-full.log`, and `desktop-diagnostic-persist.log`. The 1.2 diagnostics also captured the successful final state `booted` and only the pre-existing `tv-gate0.mjs`/picsum request failures.

## Historical booting evidence

The initial 61/62 run had one `body.booting` timeout. Repeated diagnostic runs produced `booted` pages with `readyState=complete`, loaded `app.js`, `mock.js`, and `ui.js`, and no page errors. The same frontend defines `body.booting` in `prototype/index.html`, starts through `MOCK.probePhotos().then(init)`, and removes the class only in `revealWhenReady()` after the hero image/error or 2.6 s fallback. This establishes the state transition but does not prove the cause of the intermittent timeout.

## Scope decision

Stage 1.3 keeps the original assertions and product behavior. The playback failure is investigated as a contract/environment question; the booting issue is tested with real packaged Tauri/WebView2 launches. No TV Mode or protected worktree/output is changed.
