# P1 音轨与字幕选择实现记录

日期：2026-10-31（Asia/Shanghai）。本记录只覆盖隔离 `player-p1` 的开发实现，不修改 Lumora 主项目生产 IPC、数据库、PotPlayer 配置或音频环境。

后续验收以[报告27](27-real-tracks-and-engine-recovery-20261031.md)为准：字幕禁用/无字幕边界及可控引擎断线重开已通过真实 GUI 状态验证，完整 Node 集合为 25/25；本报告保留较早运行状态。`ui-track-selection-20261031-VfSohS` 的截图经检查属于其他桌面窗口，全部无效；不得把 capture 文件生成成功当作字幕或视频画面通过。字幕画面仍 BLOCKED / NOT VERIFIED。

## 目标与边界

报告18和 PLAN.md 已将“字幕切换画面对照、多音轨语言/声道正确性”列为未完成项。此次先完成可审计的命令与 UI 纵切：UI 只能选择引擎当前 `track-list` 中的正整数 ID；选择后由受限 helper 把音轨映射为 `aid`、字幕映射为 `sid`。不提供任意 mpv 属性或命令，不把自动化结果当作真实听感/画面验收。

## 实现

- `player-p0/contracts/protocol.mjs`、`protocol.ts`：加入 `selectTrack`，严格要求 `{ track_type, track_id }`，类型为 `audio|sub`，ID 为正整数；类型字段避免 mpv 视频/音频/字幕共享数字 ID 造成歧义。
- `player-p1/core` 通过既有 `PlayerCore.control` 转发该命令，保持 session 校验和既有状态边界。
- `player-p1/host/tauri-window/src/interactive.rs`：Rust helper 中继白名单加入 `selectTrack`。
- `player-p1/host/tauri-window/interactive-engine.py` 与 `track_selection.py`：仅接受当前 `track-list` 中匹配类型的 audio/sub 轨道，分别生成 `set aid <id>` 或 `set sid <id>`；视频轨、不存在的轨道、非正整数、布尔值和无效类型均拒绝。由于请求已明确要求 `audio|sub`，仅存在视频轨的同 ID 请求统一返回 `track_not_found`。
- `player-p1/host/tauri-window/ui/index.html`、`ui/player.mjs`：增加音轨和字幕选择器，选项来自实时快照；没有对应轨道时禁用，不改变打开媒体、历史或音频设备配置。

## 测试证据

- `node --test player-p0/contracts/protocol.test.mjs player-p1/tests/core.test.mjs`：10/10 通过；覆盖类型化契约边界和 Core 转发测试。
- `python -m unittest player-p1/host/tauri-window/track_selection_test.py`：5/5 通过；覆盖 audio→aid、sub→sid、共享 ID 类型消歧、未知/视频轨拒绝及 ID 类型边界。
- 早期基线 `cargo test --offline --manifest-path player-p1/host/tauri-window/Cargo.toml interactive::tests`：2/2 通过；Rust 中继编译与既有请求媒体身份测试通过。后续加入断线重开测试后，本轮同命令为 3/3。
- JavaScript/Python 语法检查通过。

2026-10-31 后续修正与隔离 GUI 复测：

- 初次 UI 选择字幕失败的根因是旧实现只按数字 ID 查找，视频、音频和字幕可能共享同一 ID；已将请求和映射收口为 `{ track_type: 'audio'|'sub', track_id }`。类型明确后，仅存在视频轨的 `sub` 请求按当前契约返回 `track_not_found`，测试已同步。
- `python -m unittest player-p1/host/tauri-window/track_selection_test.py`：5/5 通过。
- `node --test player-p0/contracts/protocol.test.mjs player-p1/tests/core.test.mjs`：10/10 通过。
- `cargo test --offline --manifest-path player-p1/host/tauri-window/Cargo.toml interactive::tests`：3/3 通过，包含断线/终态显式重开门槛。
- `node --test player-p1/tests/core-event-bridge.integration.test.mjs player-p1/tests/event-bridge.integration.test.mjs player-p1/tests/interactive-bridge-history.test.mjs player-p1/tests/resource-release.test.mjs player-p1/tests/ipc-replay-concurrency.test.mjs`：7/7 通过。
- 新构建隔离产物：`player-p1/out/track-recovery-tracktype-target/debug/lumora-player-p1-tauri.exe`，SHA-256 `8905B37AE8D33A8969BADACAEC68A84DAA1654F20F806662D018403D501BA161`。
- 隔离真实多轨 GUI 证据：`player-p1/evidence/local/ui-track-selection-20261031-HfmJZV/ui-track-selection-result.json`。媒体 SHA-256 为 `3b7c034ee9afcaad4e9d94f345e9b6b6184cd532b20d55e3a34271b51b47e347`；DOM 与引擎字幕 ID 均为 `[1,2,3]`，`sid=1` 与 `sid=2` 均由引擎确认选中，类型化无效轨道被拒绝。驱动事件为非可信 DOM 事件，不能代替人工输入。

一次完整 P0/P1 测试集合为 17/18 通过；唯一失败是既有 `tests/history.integration.test.mjs` 仍以旧 `playback_update` 兼容参数调用已改为 exact event 的 `LumoraHistoryPort`，与本次轨道选择改动无关，也未回退历史收口语义。

## 状态与未验证项

代码实现、定向自动化测试和隔离 GUI 的轨道状态切换：`PASS`（证据限于上述 P1 范围）。字幕切换后的实际画面对照、无字幕/禁用字幕、语言/声道听感、外挂字幕格式和音频输出：`NOT VERIFIED`；音频验收继续 `BLOCKED / NOT VERIFIED`。引擎断线后的显式终态重开、快照清空和桥接回归：`PASS`（自动化证据）；真实异常断线后重新初始化的长链路：`NOT VERIFIED`。主项目生产 IPC、P3 集成和正式分发仍不在本记录范围。
