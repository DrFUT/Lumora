# P1 Tauri 事件桥与跨进程持久化

> 历史阶段记录；当前状态以 [2026-10-26审阅索引](14-p1-targeted-results.md) 和 [实测补充](15-real-remote-and-capability-evidence.md) 为准。下列旧阻塞/未验收表述不代表最新结果。

## 已验证范围

`events/event-bridge.mjs` 接受 P0 v1 事件，先用隔离 SQLite `p1_event_receipt` 表事务写入收据，再通知订阅者。收据以 `event_id` 主键，并保存 `session_id`、`sequence`、事件类型、规范化 JSON 和 SHA-256。相同 `event_id` 且内容一致返回 `duplicate`；同 ID 内容不同返回冲突；同一 session 的序号必须连续；终态后、上下文变更、progress-before-started 和序号缺口都会拒绝。不同 session 可独立从 sequence=1 开始。

`tests/core-event-bridge.integration.test.mjs` 先由 `PlayerCore` 生成真实 session 和事件，再经 `EventBridge` 写入隔离 SQLite；它验证 `stateChanged → started → progress → stopped` 的顺序及观看投影。`tests/event-bridge.integration.test.mjs` 另外实际启动两个独立 Node 子进程共享同一个 SQLite 文件，并验证并发提交同一事件只接受一次、重启后再次提交仍是 duplicate、同 session 的下一事件只收一次、不同 session 隔离、冲突 ID 和序号缺口拒绝。测试命令：

```powershell
node --experimental-sqlite --test player-p1/tests/event-bridge.integration.test.mjs
node --experimental-sqlite --test player-p1/tests/core-event-bridge.integration.test.mjs
```

## Tauri 窗口端到端尝试

**2026-10-25 更新：下述建窗阻塞是此前历史尝试。最新普通桌面真实前端 IPC/SQLite 验收已通过，逐项条件和证据以 [11-tauri-startup-and-ipc.md](11-tauri-startup-and-ipc.md) 为准；受限桌面仍不可验收，不能把普通桌面结果外推为所有环境通过。**

当前 Tauri harness 的真实路径是 Rust 窗口 → Python libmpv helper → Win32 HWND。此前窗口控制和 helper 退出清理证据仍有效。本轮新增 bridge host 后，在目标 Windows GUI 会话执行了正常场景：进程退出码为 1，仅留下 `setup begin`，没有完成 WebView2 建窗，也没有生成事件行；证据目录为 `evidence/local/tauri-bridge-normal-20261025T031023-fbb794/`。因此“跨进程收据幂等”已通过独立 Node 进程实测，“Tauri IPC 到事件桥端到端”仍为 `BLOCKED / NOT VERIFIED`。该失败不能合并为通过结论，需在可创建 WebView2 的目标会话重跑。

## 幂等保证的实际范围

- 已保证：同一 SQLite 文件、同一 `event_id`、规范化内容相同的并发/重启重放只产生一条收据。
- 已保证：同一 session 的连续 sequence 和终态规则在事务中校验；不同 session 隔离。
- 未保证：跨机器/网络传输、Lumora 生产库的幂等、Rust 宿主异常终止/断电恢复、事件桥任意订阅消费者的业务事务一致性。普通桌面 Rust IPC 到隔离 SQLite、helper 异常退出已另行实测。
- `p1_watch_history` 只作为隔离验证投影；正式一期观看历史仍由既有 Lumora `playback_update` 适配器负责，且只记录 `work_id`、`media_file_id`、`played_at`。
