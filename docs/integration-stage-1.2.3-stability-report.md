# Stage 1.2.3 真实运行稳定性

使用新完整包 `output/integration/Lumora-Jarvis-1.1.2-dev-stage12-0d153c944b4b/app.exe`，同进程 libmpv、真实 Tauri/WebView2、隔离资料目录和真实测试视频。当地时间 2026-11-16，单调时钟连续运行 `1,800,005 ms`（30 分钟），`60` 个周期采样，全部采样 PASS，错误 0。

每个周期查询真实播放状态、执行 Jarvis 本地 SSE 协议夹具请求、切换 Floating/Hidden/Embedded、关闭再打开 Assistant，并抽样暂停/恢复/设置音量；记录了 native PID、播放 session、Companion 状态、请求终态和进程内存。证据：[results.json](../output/playwright/player-1794823720149/results.json) 与 `stability-live.json`。SSE 夹具只证明协议和生命周期，不证明外部模型质量。

真实播放器收尾验收 33/33：同 PID libmpv、Cinema UI V2、播放控制、事件、EOF、历史、确认重放保护和播放中退出均通过。
