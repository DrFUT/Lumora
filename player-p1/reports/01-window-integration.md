# P1-A 窗口集成验证

> 2026-10-26最后收口新增证据：用户本次实播确认声音可听但无电影画面，截图只有WebView测试文字。此前自动化PASS不等于可见渲染通过；本次视频FAIL、字幕/HDR效果BLOCKED。最新[收口及三份条件清单](16-p1-final-scope-review.md)、[分发义务](17-distribution-obligations.md)。

> 历史阶段记录；当前状态以 [2026-10-26审阅索引](14-p1-targeted-results.md) 和 [实测补充](15-real-remote-and-capability-evidence.md) 为准。下列旧阻塞/未验收表述不代表最新结果。

日期：2026-10-24。媒体为用户提供的本地 4K HEVC MP4；DLL 为隔离目录中的 libmpv x64 DLL。该验证不修改 Lumora 主项目。

## 真实步骤

1. 运行 `player-p1/host/native-window/mpv_window_probe.py`，设置 `LUMORA_P1_MEDIA` 和 `LUMORA_LIBMPV_DLL`。
2. 创建 Win32 HWND，把句柄作为 libmpv `wid`，设置 D3D11/GPU、加载媒体并等待 `FILE_LOADED`。
3. 运行 `player-p1/host/tauri-window` 的离线 Cargo 构建。
4. Tauri helper 在收到 HWND 和 `FILE_LOADED` 后执行 pause、absolute seek、volume、窗口缩放、fullscreen on/off，并请求正常关闭。

## 结果

| 层级 | 结果 | 证据 |
|---|---|---|
| 独立 native HWND + libmpv | PASS | `evidence/local/native-window-result.json`；窗口创建/关闭、`FILE_LOADED`、初始化和加载返回码均成功 |
| libmpv 控制命令 | PASS（命令层） | `evidence/local/manual-helper-result.json`；pause/seek/volume/fullscreen 返回 0，pause/volume 状态可读 |
| Tauri WebView2 窗口 | PASS（原型） | `evidence/local/tauri-window-result-escalated.json`；真实 Tauri HWND、`FILE_LOADED`、pause/seek/volume/fullscreen、1024×576 缩放和 `WM_CLOSE` 均成功 |

native 结果与 Tauri 结果分别记录；本次已取得 Tauri 原型 PASS。命令和状态验证不等于人工听感验收：声音设备实际输出、可见画面截图和长时间稳定性仍未验证。此前无权限运行留下的 WebView2 崩溃转储不作为本次 PASS 依据。

## 已知限制

- `manual-helper-result.json` 是早期实验句柄的命令层检查；最终 Tauri 原型证据以 `tauri-window-result-escalated.json` 为准。
- HDR、硬件解码实际启用、字幕、多音轨和音频设备听感仍未验证。
- 下一步需要在可正常创建 WebView2 的目标 Windows 用户会话中重跑，保存截图、窗口尺寸和无残留进程证据。
