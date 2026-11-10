# Lumora 原生播放引擎进程内整合

状态：按用户明确任务执行，隔离开发，不发布。

## 决策

仅 Lumora 的 `src-tauri/src/main.rs` / `lib.rs` 启动 Tauri。原外置 `lumora_player.rs` 的子进程承载改为应用管理的 Rust actor。actor 在同一 PID 动态载入现有 libmpv DLL，沿用 P1 的 create / options / initialize / command / property / event / terminate_destroy API 和 D3D11/D3D11VA 参数。Python helper 的薄 FFI 与会话规则迁至 Rust，不改 mpv。

应用内部保留一个原生视频宿主与 owned 透明 WebView2 窗口；窗口均由同一 AppHandle 创建。复用 c01 的 video_surface、cinema_input、Cinema UI、Cinema Info 2.0、控件状态机和长按速度管理。主窗口关闭统一销毁；播放窗口关闭只结束当前播放并返回影视库。

`play_launch`、`playback_status`、`playback_control` 保留业务契约，命令通过 Rust 通道到同进程 actor，不走 Player.exe、Python、Node Core、localhost 或跨进程播放控制。Lumora 现有 catalog TS 服务继续处理库查询和媒体地址解析；它不是播放引擎，也不接收 mpv 命令。既有非播放模块与 TV Mode 文件不改。

播放事件序号、session/context 隔离、event_id 去重、冲突检测与事务持久化迁至 Rust，使用 Windows 系统 SQLite API 打开同一配置数据库。逐项对照 `repository/player_integration.ts`，保持原表、canonical JSON、开始历史、progress 和 terminal 语义，不新增数据库结构。事务成功后才通知 UI；失败明确暴露并允许关闭和重新播放。

## 迁移映射

| 已验证来源 | 目标 | 保留内容 |
| --- | --- | --- |
| P1 interactive-engine.py / c01 受控版本 | native_player/engine.rs | libmpv 调用、选项、事件、属性、轨道、速度、统计与销毁 |
| P1 core/state-machine/session + EventBridge | native_player 会话 actor / history.rs | 单会话、单序号、去重、started 一次、terminal、资源释放 |
| repository/player_integration.ts + playback.ts | native_player/history.rs | 同一 SQLite 表及准确事务语义 |
| c01 video_surface.rs / cinema_input.rs | native_player 原生窗口子模块 | HWND 父子关系、透明 owned WebView2、鼠标穿透、焦点和快捷键 |
| c01 host/ui | prototype/cinema | 已批准 Cinema UI、状态机、Cinema Info 2.0；仅更换同进程适配层 |
| Lumora lumora_player.rs | 同名统一播放服务 | 原业务入口和响应，取消启动独立 Player |

## 构建与保护

新分支 `codex/lumora-native-player`，新工作树 `.worktrees/lumora-native-player`。当前主工作区源码以文件 SHA-256 快照导入；主 index 与所有旧工作树不改。原 P1 仅作为只读来源，不删除。独立 debug 构建使用新 target 和不同 Tauri identifier，不更改正式版本号、不使用 beforeBuildCommand、不 bundle、不上传、不清理。

## 验证与风险

Rust 定向测试和真实 SQLite 兼容性测试先于实现；真实 Lumora 库选择→解码→操作→关闭→重开→重启，保存 PID、mpv DLL 模块、HWND PID、日志和数据库。仅编译成功不算播放通过。WebDAV、字幕/音轨、TV Mode 和失败恢复分别记录实测状态，未测试不标 PASS。

进程内 mpv 崩溃隔离能力低于子进程；不添加第二套后备引擎。仍使用 P1 验证的同一 DLL 与参数，必须在真实硬件验收。
