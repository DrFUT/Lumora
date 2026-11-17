# Stage 1.4.1 — 历史 fixture 契约修复

本阶段仅修改测试，没有修改正式产品代码。旧 fixture 原文保留于 `integration-stage14-evidence/old-detail-presentation.spec.ts.txt`，原始不改断言失败重新执行记录为 `original-red.log`。这不是将历史失败改写为 PASS。

## 契约依据

`28e17ea` 已将历史写入所有权交给 Rust。`src-tauri/src/lib.rs` 的 play_launch/playback_update、`src-tauri/src/playback_history.rs` 和 `src-tauri/src/lumora_player.rs` 定义 receipt：historySaved=true 时前端不重复写；historySaved=false 时以完全相同的 historyEvent 进行一次补偿，DTO 是 `{event:{schemaVersion,event_id,session_id,work_id,work_kind,media_file_id,episode_id,played_at,time_source}}`。不是旧 `{episodeId}` 请求。这一变化早于 Jarvis 融合，设计没有歧义。

旧 fixture 对 play_launch 返回空 data，却要求产生旧 episodeId 形式的补偿调用，无法表示成功落库或补偿事件。现 fixture 显式返回 historySaved 和不可变 event；拒绝错误 work/episode，拒绝任何非原事件的 playback_update。

## 业务覆盖保留和补充

原测试的 logo、高清背景、完整28集、切季、未入库禁用、精确第201集播放、补偿一次断言保留。仅 DTO 字段路径 episodeId→event.episode_id 同步正式契约，额外逐字段核对完整事件。新增成功 receipt 不重复写入、补偿失败提示且不重新播放两项测试。测试目标未降低，产品错误仍会被捕获。

定向修正后同一4 Worker×2轮17项测试得到34/34 PASS，见 `queue128-detail-w4-v2.log`。初次新增测试使用 window.playBusy 访问 lexical 变量错误，已改为读取实际 lexical playBusy，原失败日志 `fixture-green.log` 保留。全集结果在1.4.2和最终报告记录。

其他 Desktop spec 仅将固定截图路径改为 testInfo.outputPath，以免覆盖历史证据或并发争用；没有改业务预期、等待时长或跳过项。

## 独立审查补强

审查发现初版canonical/receipt共享引用，可能漏掉前端原地改写事件。review-mutation-red.log确认篡改played_at会同时改掉预期值而被错误接受。现基准事件Object.freeze、响应structuredClone、调用参数structuredClone快照；原地篡改必须被拒绝。另补缺失/畸形receipt反馈与不重新launch断言。详情20/20PASS，最新四Worker全集67/67PASS（full-w4-reviewed.log）。所有旧失败日志和fixture仍保留，业务源码未改。
