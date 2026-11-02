# P1 播放历史 IPC 收口复核

日期：2026-10-28（Asia/Shanghai）。本报告记录 P1 隔离 harness 的代码修复和测试结果，覆盖状态为 **P1 harness: PASS；Lumora 主项目生产 IPC: BLOCKED；P3 准入: BLOCKED**。本报告不授权主项目/P3 接线、生产数据库变更、版本构建或分发。

## 根因与修改

旧 Lumora 适配器 `integration/lumora-history-port.mjs` 只传 `workId`、`episodeId`、位置和时长，旧主项目 `service/ipc_host.ts` 的 `playback_update` 再次调用 `getPlaybackFile()` 选 primary，并以 Service 接收时刻覆盖 `started_at`。旧 port 的 `Set` 只在单进程有效。这条主项目路径的复现实测仍见 [精确历史准入草案](../integration/EXACT-HISTORY-ADMISSION.md) 和其中保留的 2026-10-28 P1 隔离证据；本任务未修改该主项目路径。

P1 自有 interactive Tauri host 还有一处身份分叉：Rust 从 `LUMORA_P1_MEDIA` 环境变量启动 mpv，而 Node bridge 校验的是打开请求里的 `location.uri`。因此请求身份校验通过并不能证明引擎实际加载同一 URI。

修复限定于 P1：`host/tauri-window/src/interactive.rs` 在启动 helper 前读取打开请求文件，从同一请求的 `location.uri` 启动引擎；URI 缺失或空白时拒绝启动。`host/tauri-window/interactive-bridge.mjs` 固定启用精确历史投影，并在打开引擎前验证请求中的 work/media/episode 目录归属与媒体 URI 哈希绑定，不再允许环境变量关闭校验。

## 字段和事务规则

- `media_file_id` 和 `work_id` 来自 Core 打开请求中已冻结的 context。Rust 引擎 URI 也取自这份请求；事件上下文通过 `PlayerCore` session 保持不变。目录校验要求媒体文件仍属于所声明作品、种类和 episode，URI 必须匹配该文件在隔离 P1 binding 中的摘要。不会在写历史时重选 primary。
- `played_at` 在 `PlayerCore` 收到首次真实 `playing` 时生成为 UTC epoch 整秒，作为 started 事件 payload 透传，落到 `play_history.started_at`。SQLite `created_at` 是独立写入时间，不替代业务事件时间。
- 持久幂等键是 started 事件 `event_id`，数据库主键及 canonical SHA-256 内容比较在 `BEGIN IMMEDIATE` 事务中执行；相同 ID/相同规范内容返回 duplicate，相同 ID/不同内容拒绝。`session_id` 是一次播放的历史投影键，同 session 同映射不追加第二条 history，work/media/time 冲突回滚。`UNIQUE(session_id, sequence)` 与序号校验处理并发和乱序。
- receipt、started 历史以及 P1 projection 在同一 SQLite 事务提交。历史 insert 失败会回滚 receipt；同一事件可在修复写入条件后重试。不同 session 的同一媒体是独立播放，不按 work 或路径去重。没有持久化续播进度。

## 测试结果

- `node --experimental-strip-types --experimental-sqlite --test tests/*.test.mjs`：12/12 通过。新增 `tests/interactive-bridge-history.test.mjs`，启动真实 Node IPC bridge 子进程，经 Core open/engine command/playing 事件路径写隔离 Lumora migration schema，确认非 primary `media_file_id=202`、`work_id=101` 和 started 原时间最终落库，并检查 SQLite integrity。
- `node --experimental-strip-types --experimental-sqlite probes/precise-history-restart-audit.mjs`：PASS。独立 worker/PID、重启后重复、同 session 重复/冲突、不同 session、episode 归属、primary 切换、同 ID 异内容、四进程并发、commit 后 worker 被终止再重放、历史 insert 触发器失败及原事件重试全部通过；最新运行证据保存在 `evidence/local/precise-history-restart-2026-10-28T06-59-07-326Z/result.json`。这是隔离 P1 projection/SQLite 跨进程证据，不是 Lumora 主项目 IPC 覆盖。
- `CARGO_TARGET_DIR=player-p1/.cargo-target-ipc-closure cargo test --offline --manifest-path host/tauri-window/Cargo.toml --bin lumora-player-p1-tauri interactive::tests`：2/2 通过，覆盖引擎 URI 来自请求及缺失/空白拒绝。
- 现有 `tests/event-bridge.integration.test.mjs` 和 `tests/ipc-replay-concurrency.test.mjs` 已实际启动多个 Node worker 共用 SQLite 并检查唯一提交；上述定向审计再次覆盖四个并发独立进程。

## 覆盖边界和状态

**已验证（P1 harness 范围）：** Core 首次播放事件到 Node IPC bridge 和隔离 Lumora schema 的贯通；同作品非 primary 媒体精确映射；原始 played_at；固定 exact 校验；事件/会话冲突；跨进程持久去重、并发唯一写入和事务失败重试。

**NOT VERIFIED：** 新 Rust host 二进制尚未在真实 WebView/Tauri GUI 会话运行本次修改；没有真实用户库目录解析和签名媒体 URI 鉴权；也没有 series/episode 经实际 Tauri 窗口的端到端启动；journal 与 SQLite 不构成跨系统 exactly-once；机器时钟偏差/未来时间策略未实现。保留历史 232 秒 soak 失败，不对其原因作组件归因。

**Lumora 主项目生产 IPC: BLOCKED。** 旧 `playback_update` 仍重新选 primary、覆盖事件时间且无持久 event ID；其调用方与正式数据库/事务所有权在本 P1 授权范围之外。这里新增的 P1 bridge 与隔离 SQLite 不能代替主项目命令改造或生产 Tauri IPC 实测。**P3 准入继续 BLOCKED**，不得将 P1 harness 的 PASS 扩大为生产接线通过。

## 工作区保护

父仓库 `player-p1` 在 `.git/info/exclude` 中被整体排除。开始前主仓库存在多项 staged/unstaged/untracked 用户修改；均未重置或覆盖。此轮源码和报告写入范围仅为 `player-p1/`，数据库测试使用新建隔离目录；既有失败证据保留，未改版本号、打包、发布、上传归档或清理文件。Cargo 单测缓存位于 P1 子目录。

测试与审计摘要索引：[`evidence/manifests/p1-production-ipc-history-closure-20261028.json`](../evidence/manifests/p1-production-ipc-history-closure-20261028.json)。
