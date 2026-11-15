# Stage C — 正式 Player API 适配

基线 v1.1.1 的 PlayerManager、libmpv actor、Cinema UI V2、原生 HWND 所有权、历史事件与现有 IPC 均保留。Jarvis 调用链：Capability Registry → jarvis/player_api.rs → 原 playback_status / playback_control / play_launch 命令函数 → PlayerManager → 同进程 libmpv。未注册第二套播放器 IPC，未迁入 Player.exe/Python。

适配：查询真实会话/媒体/时间/音量；暂停、恢复、停止、跳转、音量携带官方 schemaVersion=1、UUID request_id、session_id。控制后核对实际快照，超时/取消可能已产生效果时报告 outcome_unknown。play_launch 新增可选 expectedSessionId 对象，旧调用保持兼容；播放替换前在原 open_gate 内原子核对确认绑定会话（含显式空闲）。真实媒体名称通过正式 work_get 服务取得，Jarvis 不读取 Lumora 表、不触碰 HWND/mpv。

原生正式播放事件同步 jarvis:context，含错误终态；UI 心跳仅管理应用上下文租约。外部 PotPlayer 不伪造可观测状态。静音单独 DEFERRED，muted=null / setMute=false。

新增测试先观察 RED 后实现：快照投影、实际控制状态验证、超时分类、空闲/旧会话确认保护、跳转与音量数值 Schema。Rust：92 PASS /26 ignored /0 FAIL。Node：92 PASS /0 FAIL，完整范围包含 Cinema UI 两组测试（见 stage-c-node.log）。真实 Tauri/播放器验收在阶段 E，当前 NOT TESTED。
