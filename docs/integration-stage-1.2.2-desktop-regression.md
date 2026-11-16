# Stage 1.2.2 Desktop 回归

| 范围 | 结果 |
|---|---|
| Lumora/Jarvis Node | PASS 93/93 |
| Cloud | PASS 41/41 |
| Rust 默认 | PASS 92，FAIL 0，26 ignored |
| Rust ignored 安全夹具 | PASS 26/26，使用独立无害 Rust stub，未调用真实播放器 |
| Desktop 集成回归 | 61 PASS，1 FAIL（历史测试契约） |
| Desktop v1.1.1 对照 | 保留在 `desktop-baseline-full.log`；历史 playback receipt 与 wheel 项仍失败 |
| Assistant/Companion 真实 Tauri | PASS 38/38 |
| Player API 真实程序 | PASS 33/33 |

26 ignored 项全部属于 `player_policy_tests.rs`，统一原因是需要显式无害夹具与隔离证据根；通过 `STRICT_PLAYER_TEST_STUB`、哈希和 `STRICT_PLAYER_TEST_ROOT` 显式运行，结果 26/26。默认 `cargo test` 的 ignored 仍按 ignored 统计，未伪装为默认 PASS。

`tv-gate0.mjs` 404、旧 history receipt 断言、wheel timeout 均属基线/测试环境遗留；TV Mode 冻结且未修改。
