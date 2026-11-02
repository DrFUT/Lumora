# P1 后续验收提交

> 历史阶段记录；当前状态以 [2026-10-26审阅索引](14-p1-targeted-results.md) 和 [实测补充](15-real-remote-and-capability-evidence.md) 为准。下列旧阻塞/未验收表述不代表最新结果。

日期：2026-10-25。范围严格限定 `player-p1/`；没有修改 Lumora 主项目、PotPlayer 链路、生产数据库迁移或版本号，没有正式打包、发布归档或清理旧文件。

本文件保留上一轮提交时的状态；后续定向推进已解开普通桌面的 Tauri IPC 阻塞。最新结果见 [14-p1-targeted-results.md](14-p1-targeted-results.md)，不要把下表作为当前总状态。

## 证据索引

| 项目 | 结果 | 证据 |
|---|---|---|
| Core → EventBridge → SQLite | PASS | `tests/core-event-bridge.integration.test.mjs`，`evidence/manifests/p1-test-output.txt` |
| 两个独立进程共享 SQLite 去重 | PASS | `tests/event-bridge.integration.test.mjs` |
| 应用重启/重复 event_id/序号冲突 | PASS | 同上；`reports/09-event-bridge-cross-process.md` |
| 本机 4K HEVC 元数据和硬解观察 | PARTIAL | `evidence/manifests/media-capabilities.json` |
| Tauri 原窗口控制 | PASS（既有证据） | `evidence/local/tauri-window-result-escalated.json` |
| Tauri IPC → EventBridge → SQLite | BLOCKED | `evidence/local/tauri-bridge-normal-20261025T031023-fbb794/`；WebView2 建窗前退出 |
| 真实 WebDAV/OpenList | BLOCKED | `evidence/manifests/remote-webdav-blocked.json`；无 endpoint/凭据 |

## 剩余验收

1. 在可创建 WebView2 的目标 Windows 会话重跑 Tauri bridge harness，取得 `stateChanged/started/progress/stopped` 的窗口端到端证据，并运行异常退出场景。
2. 提供不含秘密的真实 WebDAV/OpenList endpoint、source/library 标识；凭据写入本机安全文件后执行鉴权、真实 4K 播放、随机 seek、Range、断流/恢复、权限失效和 404。
3. 用目标音频设备、HDR 显示器和含字幕/多音轨样本补人工证据。当前探针仅观察到 `d3d11va`/`nv12`，声音、HDR 显示和轨道切换仍不能标记通过。
4. 在正式集成前完成 libmpv/FFmpeg 完整 DLL 依赖扫描、许可证文本和分发义务核对。
