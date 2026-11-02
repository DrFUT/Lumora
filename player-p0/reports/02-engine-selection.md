# P0 播放引擎选型与风险比较

## 结论

libmpv 适合作为下一阶段的首选实验引擎，但 P0 只证明了“可动态加载、可初始化、可打开本地 4K 文件、可读元数据、可发控制命令”。尚未证明 Tauri 窗口嵌入、HDR 输出、硬件解码状态、字幕/多音轨 UI 和 WebDAV/OpenList 真实服务链路。

| 方案 | 控制/状态 | 远程流 | 窗口嵌入 | 4K/HDR/字幕/音轨 | 结论 |
|---|---|---|---|---|---|
| 当前 PotPlayer 外部进程 | 进程退出可见，播放位置不可可靠读取 | 由 URL/本机网关交给 PotPlayer | 不嵌入 | 由用户安装版本决定 | 保留兼容兜底；不能作为长期 Core |
| libmpv | `mpv_wait_event`、属性观察、命令和客户端 API；可自建 session/event 层 | HTTP/WebDAV URL 可由 mpv 读取；认证需由网关或受控 headers 提供 | Windows 可先用 `wid` 外部窗口句柄，或 `mpv_render_context`；两条路径都需原型 | mpv/FFmpeg 能力强，但硬件和 HDR 是运行时探测，不可只凭构建包声称 | P1 首选 |
| VLC/libVLC | API 成熟，Windows 集成可行 | 强 | 可嵌入 | 能力较强，具体 HDR/硬解取决于构建 | 备选，需另做 ABI/许可证评估 |
| 浏览器 `<video>` | UI 简单，状态事件容易 | WebDAV/CORS/鉴权和 Range 受 WebView 限制 | 原生在 Tauri WebView | Windows HDR/高阶音轨能力不可作为长期保证 | 仅轻量 fallback，不作为主引擎 |

## libmpv 实测

隔离依赖是 `player-p0/deps/mpv-dev/libmpv-2.dll`，来源为 Windows x64 开发包 `mpv-dev-x86_64-20261021-git-e471496c56.7z`。下载文件 SHA-256 为 `efc719eff3dc5954b4a5efc800632808bcec01cc9034940dd14e5eb7fe9ea633`，记录在 `evidence/libmpv-download.json`。它只用于 P0 研究，不进入 Lumora 分发。

`probe/mpv_probe.py` 通过 C API 动态加载 DLL，执行 `mpv_create → mpv_set_option_string → mpv_initialize → loadfile → mpv_wait_event`，然后读取 `duration`、`width`、`height`、`seekable`，发送暂停、音量、绝对跳转和恢复命令。对用户给出的文件实测结果：

- API 版本：`131078`，即客户端 API 2.6。
- `MPV_EVENT_FILE_LOADED` 到达，`pass=true`。
- 分辨率 `3840×1608`，时长 `6420.7586` 秒，`seekable=true`。
- 四条控制命令返回码均为 `0`。

这证明了引擎和本地文件解复用/控制接口可用，不证明窗口渲染、声音输出、HDR passthrough 或硬件解码实际启用。

## Windows 集成路径

P1 应先做“外部 HWND 路径”原型：创建 Tauri 子窗口，取得 Windows HWND，以 `wid` 传给 libmpv；同时保留 `mpv_render_context` 方案作为后续渲染路径。渲染回调、线程归属、窗口关闭和 DPI/全屏处理必须在 Windows 真机验证，不能由 `cargo check` 代替。所有 UI 只能调用 Core 命令，不直接调用 mpv。

## 远程流和能力边界

现有 WebDAV 网关会把凭据留在 Rust→Node stdin，不进命令行和回环 URL，转发 `Range` 并限制同源重定向。合成 gateway 测试已通过；本轮还用本地 Range HTTP server 将同一真实 4K 文件交给 libmpv，收到 `FILE_LOADED` 并完成控制，证据为 `evidence/local/mpv-http-range-result.json`。这仍不等于真实 WebDAV/OpenList 服务验证：401/403、206 Content-Range、HEAD、断线重试、慢速网络、服务端忽略 Range、OpenList 的 WebDAV 路径编码，以及长时间 seek 仍需 P2 验证。

