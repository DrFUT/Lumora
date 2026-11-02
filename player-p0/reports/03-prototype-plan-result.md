# P0 原型方案、通过标准与结果

## 隔离范围

原型目录为 `player-p0/`，不注册 Lumora IPC、不写 Lumora 数据库、不修改 `src-tauri` 播放实现。后续若 P0 通过，P1 只迁移经过评审的 Engine Adapter/Core 和契约测试；该目录不作为第二个永久播放器产品。

## 原型步骤

1. 检查 DLL、API 版本和架构。
2. 初始化 libmpv，关闭实际音视频输出，加载指定本地文件。
3. 监听 `FILE_LOADED`、`END_FILE` 和属性变化；读取时长、分辨率、可 seek 状态。
4. 发送暂停、音量、绝对跳转和恢复命令，记录返回码。
5. 把媒体上下文与 libmpv 事件映射到独立 v1 契约；不把原始 mpv 属性暴露给 AI。

## 通过标准

| ID | 标准 | 结果 |
|---|---|---|
| E1 | x64 DLL 能加载，API 版本可读 | PASS，API 2.6 |
| E2 | 本地真实 4K 文件收到 `FILE_LOADED` | PASS |
| E3 | 读取 duration/width/height/seekable | PASS，3840×1608、6420.7586 秒、可 seek |
| E4 | 播放/暂停/跳转/音量控制返回成功 | PASS，4 条命令 code=0 |
| E5 | 真实视频窗口渲染和声音输出 | NOT RUN；当前探针使用 null 输出 |
| E6 | 硬件解码实际启用 | NOT VERIFIED；只设置 `hwdec=auto-safe`，未读取稳定的运行时解码证据 |
| E7 | HDR passthrough | NOT VERIFIED |
| E8 | 字幕和多音轨选择 | NOT VERIFIED；当前探针未做 track-list Node 解析 |
| E9 | HTTP Range 流 | PASS（本地 Range server + 真实 4K 文件）；真实 WebDAV/OpenList NOT VERIFIED |
| E10 | Lumora session/event/history 端到端 | NOT IMPLEMENTED；契约测试是隔离模型 |

证据：`evidence/local/mpv-local-file-result.json`。本文件不把 E1–E4 夸大为播放器产品验收。

## 运行方式

```powershell
$env:LUMORA_P0_MEDIA = 'C:\Users\Dr.FUT\Videos\测试视频\魔方小姐\魔方小姐.It''s.My.Time.2026.2160p.WEB-DL.H.265.EDR.AAC2.0-PandaQT.mp4'
$env:PYTHONIOENCODING = 'utf-8'
python player-p0/probe/mpv_probe.py
node --test player-p0/contracts/protocol.test.mjs
```

