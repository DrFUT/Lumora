# P1-B 观看记录最小闭环

## 实施边界

历史记录（2026-10-28复核）：播放器只在首个真实 `playing` 状态生成 `started` 事件；当时 Lumora 适配器调用既有 `playback_update` 形状。该报告原结论仅是单 primary、同秒、同进程内 Set 的兼容性测试，**不能证明精确媒体映射、played_at 透传或跨进程持久去重**。后续反证和当前状态以[精确历史 IPC 收口复核](25-production-ipc-history-closure.md)及[准入记录](../integration/EXACT-HISTORY-ADMISSION.md)为准。没有把 progress 写成续播位置。

## 真实步骤与结果

1. 在临时 SQLite 中按当前 schema 创建 source、library、work 和 media_file 行。
2. 构造包含真实 work/media 主键的 `started` 事件，通过 `LumoraHistoryPort` 调用现有 IPC handler。
3. 查询 `playback_state` 和 `play_history`，关闭数据库后重新打开并再次查询。
4. 使用同一个 `event_id` 重放事件。

结果：legacy compatibility test 通过。首次调用写入一条与该夹具主文件对应的历史；关闭并重开后仍可读；同 port 内同 event_id 返回 `duplicate: true`。测试命令：

```powershell
node --experimental-strip-types --experimental-sqlite --test player-p1/tests/history.integration.test.mjs
```

当前结果为 1 pass / 0 fail。Core 测试另验证终态关闭后重新打开会创建新 `session_id` 并再次记录新 session 的 started；因此 `started` 去重范围是事件/session，而不是错误地跨所有播放永久抑制。

## 限制

`LumoraHistoryPort` 的 event_id 去重集合目前是进程内集合；数据库端现有一期记录表没有 event_id 唯一列。本轮已验证同进程重放，跨进程重复投递的幂等性仍需在正式 Integration 层增加持久化幂等键或事务策略后再验收。
