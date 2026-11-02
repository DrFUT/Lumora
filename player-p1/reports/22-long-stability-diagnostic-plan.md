# 长稳失败诊断与复测方案

日期：2026-10-27（Asia/Shanghai）。范围仅 `D:\MyCinema\player-p1\`；P1 仍为 `PARTIAL`，P3 未开始，正式分发 `NOT CLEARED`。本文件在新的长稳复测前固定观测和判定规则。

## 既有失败的只读结论

证据目录：`evidence/local/interactive-soak-20261027T134326-a4d147`。

- 10 秒间隔的 23 个原生采样点覆盖 10.1 至 231.7 秒。每个点都记录宿主窗口 `visible=true`、`iconic=false`，视频区有一个 `mpv` 子窗口；事件位置从 619.167 秒推进到 841.125 秒，状态始终为 `playing`。
- 自有宿主/helper/bridge 的总 RSS 在约 378 至 421 MiB 间波动，最后点约 413 MiB；句柄从 1218 降至 1199，没有单调增长。
- `events.ndjson` 在关闭前持续产生连续 progress，最后为 778 个事件中的 progress 位置 844.75 秒，随后才出现 `stopped/user`。`engine-result.json` 显示文件已加载、`hwdec_current=d3d11va`，无 `error_code` 或 `end_file` 错误，最后快照位置 844.875 秒且 `destroyed=true`。`bridge-result.json` 显示 `failed=false`、`history_saved=true`。
- `setup.log` 的 `run Exit received` 位于原生采样停止之后；driver 的 `CDP_TIMEOUT Runtime.evaluate` 先发生，driver 随后的清理路径点击关闭窗口。宿主退出码为 0，helper/bridge 均 `forced=false` 正常收尾。
- Windows Application 事件日志在 `2026-10-27 13:43:20` 至 `13:48:00` 未发现匹配 Lumora、Python、Node、WebView2 或 Application Error/Windows Error Reporting 的崩溃记录。

结论：**该次运行不能独立证明播放器先故障**。已有证据更支持“CDP/UI 观测通道超时，随后测试驱动主动关闭”；渲染线程短时卡顿仍不能从现有数据排除，所以长稳结果保持 `FAIL / NOT VERIFIED`，不能回填为通过。

## 固定复测规则

1. 单独启动一次真实本机 4K 样本，先用 CDP 完成打开和一次起始 seek；确认 `playing` 后断开 CDP。断开后 1800 秒循环不调用 CDP、不调用前端 `p1Evidence`。
2. 每 10 秒记录：宿主 HWND 是否存在/可见/最小化、视频 STATIC 与 mpv 子窗口是否存在及矩形、宿主/helper/bridge 的 RSS/private bytes/CPU/handles/threads、`events.ndjson` 最新连续 progress 的位置和时间戳。每 300 秒及结束保存桌面截图，但截图失败不能伪造通过。
3. 位置以事件文件中真实 progress 为准；窗口和资源以 Win32/进程查询为准。两类观测互相独立，不能用 CDP 状态补齐缺失值。
4. 通过条件：实测墙钟时间至少 1800 秒；宿主和 mpv 子窗口在所有有效采样点存在且窗口可见；progress 连续、无倒退超过 2 秒、相邻有效点间无超过 15 秒空窗；总自有 RSS 不超过 2 GiB；最后两个 5 分钟窗口 RSS 中位数增长不超过 128 MiB、句柄中位数增长不超过 50；结束时通过 Win32 关闭窗口，宿主及其 helper/bridge 正常释放，隔离 SQLite 完整性和事件重放通过。
5. 任一观测通道失效：若 Win32/事件文件仍可观测则记为 `FAIL` 并继续保留其它证据；若只能依赖 CDP，记为 `NOT VERIFIED`，不主动把提前结束算作通过。驱动主动关闭、超时终止、人工输入干扰和进程异常退出分别记录原因。
6. 两小时建议测试仍不由本次 1800 秒基线替代；本轮未完成前继续 `NOT VERIFIED`。

## 生产 IPC 审查边界

当前主项目 `service/ipc_host.ts` 的 `playback_update` 接收 `workId`、`posSec`、`durSec` 和可选 `episodeId`；Rust `src-tauri/src/lib.rs` 只透传。Service 重新按 `workId/episodeId` 调用 `getPlaybackFile` 选择文件，再以当前 `Date.now()/1000` 生成 `started_at`，调用 `recordPlaySession` 将 `playback_state` upsert、`play_history` append 和 `play_count` 放在同一事务中。

这意味着当前生产接线：

- `media_file_id` 是服务端重新解析出的文件，不由播放器请求携带，也没有 URI 到该文件的绑定校验；主文件选择和版本切换窗口需要沿用主项目既有约束。
- `played_at`/`started_at` 由 Service 接收时生成，不是播放器事件中的原始 `played_at`；现有 `LumoraHistoryPort` 还只传 `workId/episodeId/posSec/durSec`，并用进程内 `Set` 去重。
- `play_history` 是 append-only；同一 `event_id`、同一 `session_id` 的持久去重和冲突拒绝不在生产 IPC 命令中实现。事务原子性只覆盖一次 `recordPlaySession` 的状态/历史/计数。
- P1 的 exact-history projection 是隔离适配器，不改生产 IPC，不写生产库；它证明了真实 schema 上的字段映射和冲突规则，但不能证明主项目接线已经精确。

因此生产精确映射仍为 `BLOCKED / NOT VERIFIED`，直到主项目提供带 `media_file_id`、原始 `played_at` 和持久幂等责任的可审阅契约，并在隔离的真实 Service/Tauri 路径验证。

## 目标 UI 远程层级

真实 AList 上游 Range、鉴权、4K 字节读取、401/404 和新 UI 的 IPC/引擎/事件/隔离 SQLite 证据仍分别保留。当前远程结果没有用户在目标 UI 前观察画面和声音的独立确认，因此：上游 `PASS`、解码 `PASS`、窗口路径 `PASS`，远程人工画面/声音 `NOT VERIFIED`。服务端凭据吊销没有执行，避免触碰管理员身份；若要补齐，只能使用专用可失效测试账号。

本方案和复测结果将由报告23及证据索引更新；历史失败文件不覆盖、不删除。
