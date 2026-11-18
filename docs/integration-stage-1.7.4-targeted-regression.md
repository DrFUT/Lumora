# Stage 1.7.4 — RC2 针对性回归

## 结果：PARTIAL

本轮实际执行：

| 范围 | 结果 | 证据 |
|---|---|---|
| Installer identity contract | PASS | `node --test tests/installer-identity-stage16.test.mjs` |
| Cinema wake Node contract | PASS | `node --test tests/cinema-wake-stage16.test.mjs` |
| Jarvis playback business | PASS | `tests/playback-business.test.mjs` |
| Playback gateway/config | PASS | `tests/playback-gateway-config.test.mjs` |
| Player integration/history | PASS | `tests/player-integration.test.mjs` |
| Selected Node tests | 13/13 PASS | combined `node --test` run |
| Rust Cinema input | 2/2 PASS | `cargo test --manifest-path src-tauri/Cargo.toml native_player::cinema_input --lib` |
| Real RC2 Tauri/WebView2/libmpv | 32 PASS / 1 BLOCKED | `output/playwright/stage17-rc2-player/results.json` |
| Browser smoke/window tests | NOT TESTED | Playwright runner could not resolve `@playwright/test`; no dependency installation was performed |
| NSIS install lifecycle | BLOCKED | no isolated Windows environment |
| 30-cycle real wake | BLOCKED | foreground ownership boundary |

RC2 未被修改或覆盖；本轮没有产品代码变更，也没有产生 RC3。
