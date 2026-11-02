# P1 视觉验收收尾：前台门槛阻塞

日期：2026-10-31。P1 保持 **PARTIAL**；本轮视觉验收 **BLOCKED / NOT VERIFIED**。未修改产品源码，未构建或发布。

## 本轮实际结果

使用既有构建 `out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe`，启动前及窗口身份检查均核对 SHA-256：`0dc39e91f98ecbf5e53d2133a1a93ad48cd1a8ddc6dd358fd441a3d8f4f25c3d`。

最终运行 ID：`314163b8-7b5d-4bb2-822c-407c3ac9f6c9`。证据目录：`evidence/local/visual-closeout-hdr-TMVMbQ/`。

- 2026-10-31T11:12:38.0983576Z，目标 PID `31568`、HWND `1445448`、标题 `Lumora Player P1`、窗口类 `Tauri Window`，映像路径和哈希符合基线。
- 窗口 visible=true，但前台为 PID `35164`、HWND `723922`。仅一次普通 `SetForegroundWindow` 返回 false，前后台没有改变；未推断 Windows 拒绝激活的具体原因。
- 因 `TARGET_NOT_FOREGROUND`，在打开媒体之前停止。不继续播放、不选轨、不采集截图、不进行故障注入。`video_hwnd=0` 是尚未播放的状态，不据此诊断视频回归。
- 本次 GUI 通过 `p1_close` 正常退出，退出码 0，未使用强制清理。随后进程查询没有发现 P1、mpv、PotPlayer 或此隔离 interactive-engine helper 残留。
- 驱动退出码 0 表示 BLOCKED 结果已保存、正常收尾，**不表示视觉验收 PASS**。result 的 snapshots/screenshots/checks 均为空。

| 分类 | 状态 | 证据范围 |
|---|---|---|
| 代码测试 | 历史 PASS，本轮未重跑 | 报告27及既有 25/25 Node、6/6 Python、4/4 Rust |
| 真实 GUI 轨道状态 | 历史 PASS，本轮未重跑 | `track-recovery-hdr-GLJbfO`、`track-recovery-no-sub-a8tImU` |
| 可控断线/重开 | 历史 PASS，本轮未重跑 | 已核实 helper 终止注入，不等于自发崩溃 |
| sid=1 / sid=2 / 关闭字幕画面对照 | BLOCKED / NOT VERIFIED | 本轮前台身份门槛失败，没有合格截图 |
| 恢复后视频可见 | BLOCKED / NOT VERIFIED | 依赖同一视觉门槛；本轮未重新注入故障 |
| 自发崩溃 | NOT VERIFIED | 未执行 |
| 音频 | BLOCKED / NOT VERIFIED（冻结） | 状态不变 |

## 命令、前置失败与原始记录

仓库根目录运行：

```text
node --experimental-strip-types --experimental-sqlite .rc-runtime/p1-visual-closeout-20261031.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
node --experimental-strip-types --experimental-sqlite .rc-runtime/p1-visual-closeout-20261031-r2.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
```

首轮 `visual-closeout-hdr-vTCctd/result.json` 为 FAIL、命令退出码 1：验收子进程内 `Get-FileHash` 无法识别，在身份核验完成和前台激活之前退出，host 退出码 0。外层 PowerShell 和单独 Windows PowerShell 检查可找到该命令，因此未证实具体子进程环境差异根因。使用标准 .NET SHA256 流式计算替换临时门槛脚本中的 cmdlet 依赖，结果与 Node 哈希和指定基线一致；新脚本另存 r2，保留原脚本及失败证据。没有削弱任何路径、哈希、前台或遮挡校验。

两个驱动 `node --check` 均退出码 0；这只是语法检查，不是产品测试。第二轮在一次普通激活失败后停止，没有再次尝试抢前台，也没有产生无效截图。

每轮独立目录保留 request、合成隔离 DB、APPDATA/LOCALAPPDATA/TEMP/WebView、launch/source-hashes、host stdout/stderr、setup 和 result。合成 DB 仅为复用隔离宿主启动准备，不执行生产 migration 0009，不重验数据库迁移或历史闭环。媒体为既有 HDR 多轨真实样本，路径记录于本地 result；媒体 SHA 引用既有基线，未重新声称本轮已读取/播放该媒体。

第二轮额外记录 `preflight-window.json`，包含 PID、创建时间、规范映像路径、哈希、HWND、标题及前后台信息。新证据索引为 `evidence/manifests/p1-visual-closeout-20261031.json`。

## 保护与下一步

Git status 在两个运行前后保持一致；staged 仍仅 `.gitignore` 和 `docs/adr/ADR-0035-lumora-cloud-boundaries.md`。未暂存、提交、reset、clean、stash，也未覆盖旧产物或旧截图。只新增验收脚本/证据/报告/索引，并向 PLAN、README 添加最新结果链接。P0/P1 受 `.git/info/exclude:2 /*` 忽略，`.rc-runtime` 受 `.gitignore:23` 忽略。

旧 `p1-track-recovery-20261031.json` 保持原文件不变。其中 PLAN/README 哈希代表先前历史快照；本轮新索引保存更新后的文档哈希，不把旧值当作当前值。

解除条件是提供可将已核实 P1 窗口置于前台、无遮挡的交互桌面。之后只重做固定时间点 sid=1/2/关闭字幕及恢复后画面对照；600 秒是计划时间，尚未验证该点恰有字幕。每张图片必须核对目标窗口、媒体、时间、sid/引擎状态和 SHA-256，并实际审阅内容后才能判 PASS。本轮遵照指示停止视觉验收，不绕过安全门槛。P3 未授权，正式分发 NOT CLEARED。
