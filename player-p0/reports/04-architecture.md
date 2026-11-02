# Lumora Player 目标架构（P0 定案草案）

```mermaid
flowchart LR
  UI[Player UI] --> Core[Player Core\n状态机/会话/错误]
  Core --> Adapter[Engine Adapter\nlibmpv / fallback]
  Adapter --> Engine[Playback Engine]
  Core --> Events[Playback Event Service\nsequence/event_id]
  Events --> Lumora[Lumora Integration Adapter]
  Lumora --> DB[(Lumora DB\nwork_id/media_file_id/played_at)]
  Lumora --> UI
  AI[AI Capability Interface\n版本化/白名单] --> Core
  AI -.只读状态/受控命令.-> Events
```

## 模块职责

- **Player UI**：渲染播放控件、错误和字幕/音轨选择；只调用 Core/Capability Interface，不持有 DLL 指针或 URI 解析逻辑。
- **Player Core**：管理 `session_id`、媒体上下文、状态转移、命令超时、替换旧会话和关闭清理。Core 的输入是已解析的 `PlayableLocation` 与不可变媒体上下文。
- **Engine Adapter**：把通用 `open/control/snapshot/dispose` 映射到 libmpv；未来可加 PotPlayer/其他后端。原始 mpv 错误必须映射为受控错误码。
- **Playback Event Service**：单一事件序列分配者，产生 `event_id`、`sequence`、UTC 时间和 session 绑定事件。不能让 UI、AI、引擎各自发序号。
- **Lumora Integration Adapter**：负责 `work_id/media_file_id` 解析、`played_at` 持久化、历史读取和 `work_continue` 刷新。播放器不直接读写 Lumora 表。
- **AI Capability Interface**：只暴露能力、快照和白名单动作；不传递文件系统路径、凭据、任意 mpv 属性，也不执行任意系统命令。

## 状态机要点

`opening → playing | error`；`playing ↔ paused/buffering/seeking`；`playing → ended/stopped/error`；终态只能由新 session 替换。每次事件都必须属于单一 session，消费方遇到序号缺口应请求 snapshot/resync，而不是猜测中间状态。

