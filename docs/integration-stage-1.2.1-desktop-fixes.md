# Stage 1.2.1 Desktop 回归修复

本阶段采用最小修复原则。审计没有确认 Jarvis 融合引入的应用回归，因此未修改 Lumora、Jarvis、Player Service、IPC 或 TV Mode 源码。

已完成的安全处置：

- 保存独立启动诊断与重复运行证据；没有删除失败断言。
- 修正仅用于一次长测脚本的内部终态拼写（`completed`），没有改变产品源码。
- 将旧 `playback_update` 失败保留为测试契约问题：正式 `play_launch` 已由 Rust 服务写历史，前端只在收到可重放的 history event 时补偿；浏览器 fixture 返回空响应不代表真实服务失败。

验证：Node 93/93，Cloud 41/41，Rust 92 passed/26 ignored；显式无害夹具 Rust ignored 26/26；真实 Assistant/Companion 38/38；真实播放器验收 33/33。应用修复项：0（无已确认 B 类回归）。
