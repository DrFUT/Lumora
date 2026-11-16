# Stage 1.3.3 最终 Desktop 回归

| 检查 | 结果 | 证据 |
|---|---|---|
| 唯一失败串行重跑 | FAIL（历史 fixture 契约，14/15） | `integration-stage13-detail-serial.log` |
| 唯一失败重复 3 次 | FAIL 3/3，同一断言 | `integration-stage13-failure-repeat.log` |
| Desktop 全集成并行 | 56 PASS / 6 FAIL，6 项均 booting | `integration-stage13-desktop-final.log` |
| Desktop 全集成串行 | 61 PASS / 1 FAIL | `integration-stage13-desktop-serial.log` |
| 真实 Tauri/WebView2 启动 | PASS 30/30 | `integration-stage13-evidence/startup-runs.json` |
| Assistant/Companion 真实验收 | PASS 38/38 | `integration-stage13-assistant.log` 与 native results |
| Player 关键验收 | BLOCKED（两次 Cinema HWND 前台焦点保护） | `integration-stage13-player.log`、`integration-stage13-player-retry.log` |
| Stage 1.2 Player 33/33 | 仍适用（应用源码未改） | `output/playwright/player-1794823720149/results.json` |
| Rust | PASS 92，FAIL 0，26 ignored | `integration-stage13-rust.log` |
| Cloud | PASS 41/41 | `integration-stage13-cloud.log` |
| Node | FAIL 1 / PASS 40；WebDAV refused-port fixture 的 `port+1` 被环境占用返回 404 | `integration-stage13-node.log` |
| 外部真实模型 | BLOCKED，无凭据 | Stage 1.2 boundary evidence |

本阶段没有修改 Lumora/Jarvis/Player/IPC/TV 源码。Stage 1.2 的 30 分钟稳定性结果（1,800,005 ms、60 样本、0 错误）继续适用，因为应用源码没有改变。
