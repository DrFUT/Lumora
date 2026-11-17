# Final independent read-only review and one fix pass

Reviewer: stage14_final_review (gpt-6-astra), range3125c59..e2307b2. No Critical; two Important evidence gaps. Reviewer independently validated RC644files/643manifest entries, all768build-input hashes, native index hashes, oldStage12 641files, main277/Jarvis329sourcehashes, Gitstate/tags and absence of business/TV/migration edits. Verdict PARTIAL.

## Important1: shared receipt reference

Before: play_launch returned f.event, retry validator and expected assertion read same mutable reference. Adversarial in-place played_at mutation reproduced false acceptance: canonical1794873601/rejected=false/sameReference=true (review-mutation-red.log). Fixed: Object.freeze canonical flat DTO, structuredClone response and captured arguments. New regression expects independent object, canonical1794873600 and rejected=true. Added missing/malformed receipt feedback coverage. Full detail20/20PASS (review-detail-green.log), no product code/old assertions/timeouts changed.

## Important2: native channel clicks unverified

Before: check(...,true) after click could pass with handler disabled. Negative control explicitly clones only movie nav element in own test WebView to remove its event handler; old harness still14/14 (rc1-desktop-negative-before.log), proving weak assertion. New assertion waits for formal currentMode=desktop/currentPage=channel/channel=target plus active nav and visible #content .chan. Same negative control now FAILs target-channel timeout (rc1-desktop-negative-after.log), as intended. Normal actual RC new isolated profile then14/14PASS (rc1-desktop-reviewed.log/results). No forced clicks or mocked IPC/navigation in positive acceptance.

Original result/index and source archive retained. native-acceptance-index.json describes scripts at e2307b2; before-review script snapshot hash matches its original entry. native-acceptance-index-reviewed.json records current desktop script/result. Negative controls are intentional test-of-the-harness cases, never counted as product acceptance passes or product regressions.

## Declined-to-judge rulings and costs

- Unchanged horizontal30s failure: evidence insufficient for product vs environment; keepFAIL/PARTIAL. Final unchanged-budget rerun67/67PASS, but this does not establish a fixed root cause for earlier intermittent failure. Cost of dismissing it would be overstating stability.
- Proven backlog chain only: no assertion that all startup defects are solved. Cost of extrapolation would be missing real Windows initialization failures.
- Real mouse wake/capture-off scheduling: retained actual input/assertions/budgets and historical failures; allowed test lifecycle repair. Performance envelope still limited.
- Cinema foreground2checks: BLOCKED,31otherPASS, never33PASS. User foreground interaction evidence remains missing.
- Real model/no credential: BLOCKED; localSSE does not prove external model behavior. No fake credential configured.
- NSIS install/upgrade/uninstall and old-user-data upgrade, cleanWindows, HDR/DPI/multi-machine, externalWebDAV, RC30min: NOTTESTED; user-only-worktree scope and bounded stage, no registry/old-data risk taken. These gaps constrain release readiness.
- TV module/1412 exit logs: inherited in native control, retain and do not alter frozenTV; not declared harmless. Possible driver/system variance remains.
- Signing/updater/local-only: NotSigned/empty endpoint, no release action. Users would need an explicit distribution/signing decision.
- Credential-named code and original mock/UI snapshot: storage implementation and inherited UI assets, no user secrets found; do not represent them as realAI or real user data. Existing fallback UI boundary remains.

No minor findings deferred. No second reviewer or review loop. Final status remainsPARTIAL after evidence fixes.

Final full Desktop suite after this single fix pass:67/67PASS in2.6min (full-w4-reviewed.log), original assertions and30s budgets retained. All new detail20/20 and normal native Desktop14/14PASS. No application or RCbinary changes.
