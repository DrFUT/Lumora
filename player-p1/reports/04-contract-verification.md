# P1-D Lumora 与 AI/Jarvis 契约验证

契约来源为 `player-p0/contracts/protocol.mjs`、`player-p0/reports/05-lumora-contract.md` 和 `player-p0/reports/06-ai-capability-contract.md`。P1 没有绑定 AI 厂商，也没有增加生产 IPC。

已验证：`schemaVersion=1`；open context 含 `work_id/media_file_id`；URI 不带凭据；播放命令必须匹配 active `session_id`；seek 和音量边界；事件带 `event_id`、`sequence`、UTC 时间和不可变媒体上下文；重复 event_id 去重；缺号/乱序要求 resync；终态后拒绝事件；错误码为稳定安全格式；一期历史只投影 `{work_id, media_file_id, played_at}`。

测试命令：

```powershell
node --test player-p0/contracts/protocol.test.mjs player-p1/tests/core.test.mjs
```

结果：协议/Core/资源释放 9 pass / 0 fail；历史、Core→EventBridge→SQLite 和跨进程收据测试 4 pass / 0 fail。AI 仍只有契约和白名单能力，不提供实际 AI 功能。普通桌面真实前端 open/查询/重放已通过，前端实际测试了未知 schemaVersion 和 action 被拒绝；详见 `reports/11-tauri-startup-and-ipc.md`。生产 Lumora 接线、完整实时订阅/snapshot-resync 和完整 UI 控制面板未验收。


2026-10-26：最新回归为9单元+5集成（新增实际并发progress写入中的IPC重复event_id核对）。AI仍只有契约，不开发具体AI功能。详见报告15及evidence/manifests/remote-followup-*-20261025.txt。
