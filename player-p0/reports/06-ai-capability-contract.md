# AI/Jarvis 能力接口草案 v1

AI 属于 Lumora 业务层。Player 只提供版本化的 Capability Interface，不绑定模型厂商，也不暴露底层引擎接口。

## 可查询能力

- `getSnapshot()`：session、work/media 上下文、状态、位置、时长、音量和安全错误。
- `getCapabilities()`：引擎标识、支持的白名单动作、全屏、硬解状态（`active/software/unknown`）和 HDR 状态（`unknown/sdr-tonemap/passthrough`）。
- `getTracks()`：字幕/音轨 id、语言、标题、当前选择；不返回远程 URL 或凭据。

## 受控动作

`play`、`pause`、`stop`、`seek(position_sec)`、`setVolume(0..100)`。每条命令必须带 `request_id` 和当前 `session_id`，由 Lumora 的权限/意图层决定是否放行。AI 不能调用 `mpv_command`、PowerShell、cmd、文件系统或播放器进程管理。

## 事件

事件类型为 `started`、`stateChanged`、`progress`、`ended`、`stopped`、`error`；每条事件带 `schemaVersion`、`event_id`、`session_id`、单调 `sequence`、UTC 时间和不可变媒体上下文。消费端按 event_id 去重、按 sequence 检测缺口，发现缺口请求 snapshot/resync。

`started` 才能触发正式观看记录：`{work_id, media_file_id, played_at}`。`progress` 可以被 UI/AI 查询，但 P0 不自动保存为续播位置。`ended` 只有 EOF；用户关闭属于 `stopped`。

## 契约测试覆盖

`protocol.test.mjs` 已验证：版本和 URI 边界、session 隔离、动作范围、事件去重、序号缺口、终态拒绝、错误码清洗和最小历史投影。尚未接入 Tauri 事件桥和真实 AI。

