# Stage 1.3.1 唯一 Desktop 失败调查

## 重现

原始测试是 `tests/detail-presentation.spec.ts` 的 “official logos, sharp backdrop, full episode rail, seasons and exact playback selection”。它点击可播放第 2 季第 3 集，然后要求 mock `play_launch` 后出现一次 `playback_update`，并检查 `episodeId=201`。在 Stage 1.3 用相同断言、串行 workers=1 重跑，结果 14 PASS / 1 FAIL；把该测试重复 3 次，3/3 在同一断言失败，`Received: 0`。

## 设计对照

Stage C 的正式契约和当前代码说明 `play_launch` 返回 `historySaved` 与不可变 `historyEvent`。Rust 的 `play_launch` 在播放器进程成功启动后调用 `playback_history::commit_started`，由正式 Service 写入历史；只有历史写入失败时才返回 `historySaved:false` 和 `historyEvent`，前端 `prototype/app.js` 才用同一个事件调用 `playback_update` 重试。它不会在正常成功响应后再写一次。

该浏览器 fixture 的 `play_launch` 分支始终返回 `{ok:true,data:{}}`，既不模拟正式 `historySaved:true`，也不提供可重试的 `historyEvent`。因此前端按当前契约不会调用 `playback_update`。真实播放器验收已经验证正式路径的历史记录和幂等 receipt；Stage 1.2 的 33/33 结果没有发现产品回归。

## 结论

结论为 **C：测试 fixture 与现行正式契约不一致**，同时属于 Stage 1.2 以前就存在的测试遗留。不是产品回归，也不是 Jarvis 融合引入。没有删除断言、修改预期值或放宽标准。后续若维护该测试，应保留旧契约记录，并将 fixture 改为显式返回正式成功 receipt，另加一个独立测试覆盖 `historySaved:false + historyEvent` 的重试分支；那将是测试契约更新，不是原测试 PASS。
