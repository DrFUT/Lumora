# Lumora Player P0 交付索引

| 交付物 | 文件 |
|---|---|
| 当前播放架构审计 | `reports/01-current-audit.md` |
| 引擎选型与风险 | `reports/02-engine-selection.md` |
| 原型方案、通过标准、结果 | `reports/03-prototype-plan-result.md` |
| 模块架构图 | `reports/04-architecture.md` |
| Lumora 接口契约草案 | `reports/05-lumora-contract.md` |
| AI/Jarvis 接口草案 | `reports/06-ai-capability-contract.md` |
| 分阶段计划、测试矩阵、验收 | `reports/07-plan-test-acceptance.md` |
| 依赖、许可证、分发风险 | `reports/08-dependencies-licenses.md` |

## 本轮验证摘要

- `node --test player-p0/contracts/protocol.test.mjs`：4 pass / 0 fail。
- `node --test tests/webdav-gateway.test.mjs tests/playback-gateway-config.test.mjs tests/personal-library.test.mjs`：6 pass / 0 fail。
- `node --experimental-strip-types tools/t3_3_rc_playback_closure_check.mjs`：23 pass / 0 fail；这是现有隔离本地播放定位/历史闭环检查，不是 libmpv 窗口测试。
- `cargo check --locked --manifest-path src-tauri/Cargo.toml`：使用 P0 隔离 `CARGO_TARGET_DIR` 后通过；默认目标目录因权限锁失败，见审计报告。
- `python player-p0/probe/mpv_probe.py`：对用户提供的本地 4K MP4 通过；证据 `evidence/local/mpv-local-file-result.json`。
- `python player-p0/probe/mpv_range_probe.py`：本地 Range HTTP server + 同一 4K MP4 通过；证据 `evidence/local/mpv-http-range-result.json`。

## 尚未通过/未验证

真实 WebDAV/OpenList 端点、Tauri HWND/render_context 窗口、声音输出、硬件解码、HDR、字幕、多音轨、Tauri 事件桥和生产 AI 均未在本轮宣称通过。
