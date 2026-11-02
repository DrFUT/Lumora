# P0 当前播放架构审计（2026-10-24）

审计依据是工作区实际代码、隔离 Node 测试、Rust `cargo check` 和本轮 libmpv 探针。当前分支存在用户未提交的更新器、云模块和前端修改；本轮未覆盖或重置这些修改。

## 现状判定

| 范围 | 实际代码 | 判定 |
|---|---|---|
| UI 入口 | `prototype/app.js` 的 `playWork()` 调用 `invokeSafe('play_launch')`；详情页把 `episodeId` 一并传递 | 已实现入口 |
| 播放解析 | `service/playback_location.ts` 读取 `work → media_file → library → source`，通过 Provider 生成 `PlayableLocation {uri,type}` | 已实现；同步本地和异步 WebDAV 两条路径 |
| 本地文件 | `LocalProvider` 生成 `file:` URI；异步解析前检查普通文件存在 | 已实现 |
| WebDAV | `WebDavProvider.resolveUrl()` 生成 URL；Rust 启动 `service/webdav_gateway.mjs`，只监听回环，转发 Range 和白名单响应头 | 已实现并有合成 Range/鉴权测试 |
| OpenList | 没有专用 Provider；须作为 `webdav` source 使用 WebDAV 接口 | 部分实现，实际 OpenList 服务未验证 |
| Adapter | `src-tauri/src/player_adapter.rs` 只有 `PlayerAdapter::PotPlayer`，能力是 `discover()` 和 `launch()` | 已实现的最小外部播放器边界 |
| PotPlayer | `src-tauri/src/player.rs` 三级发现：手动配置、注册表、常见目录；进程退出后回收网关 | 已实现；仅启动，不提供播放控制/状态 |
| IPC | `play_launch`、`playback_update`、`player_config_get/set` 已注册；Rust 透传 Service | 已实现 |
| 观看历史 | `repository/playback.ts` 的 `recordPlaySession()` 在同一事务中 upsert `playback_state`、append `play_history`、增加 `play_count` | 已实现数据库闭环 |
| 当前 UI 记录 | `playWork()` 启动成功后立即调用 `playback_update`，固定 `posSec: 1`、`durSec: null` | 部分实现；不是引擎真实进度 |
| `work_continue` | 只查询 `playback_state.completed=0 AND position_sec>0` | 已实现查询 |
| 结束事件 | `playback://ended` 只在 `docs/ipc-contract.md` 等文档中定义；`bridge/ipc-bridge.js` 的 `on/emit` 是本地监听器，未接 Tauri `listen` | 仅契约/接口定义，未接线 |
| `work_continue` 回流失效 | 文档预留 `playback://ended → invalidate`，代码没有由播放器产生的事件源 | 未实现 |
| AI/Jarvis | 现有 Jarvis 是本地规则评分；没有播放器受控命令或厂商绑定 | 未实现，符合本轮不开发 AI 功能 |

## 数据库与契约

`src-tauri/migrations/0001_init.sql` 已有 `playback_state` 和 `play_history`。正式数据库字段比本轮一期记录范围丰富：包括 `media_file_id`、`work_id`、`started_at`、`ended_at`、位置、时长、播放器和完成状态。本轮规定的正式持久化最小事实可映射为：`work_id`、`media_file_id`、`played_at`，其中当前实现使用 `play_history.started_at` / `playback_state.last_played_at` 表达时间。播放器内部可以保留实时位置，但 P0/P1 不应把它误写成自动续播承诺。

`PlayableLocation` 在 `service/adapter.ts` 是开放 `type: string`，URI 由 Provider 自己生成。Rust 不拼接 URI，也不查询业务数据库；这是适合后续 Engine Adapter 的边界。当前 `play_launch` 回 `{ok:true}` 只表示外部进程已拉起，不能证明文件已解码或开始播放。

## 构建和验证

- 根 `package.json` 版本为 `1.0.0`；`src-tauri/Cargo.toml` 和 `tauri.conf.json` 也为 `1.0.0`。
- README 定义 Tauri Rust 检查、构建、单元测试和 `cargo tauri dev` 流程。
- 默认 `cargo check --locked` 受环境变量/现有配置指向的 `D:\cargo-target` 锁权限阻断；使用隔离的 `player-p0/out/cargo-target` 后 `cargo check --locked` 通过，仅有既有 `discover_scan` dead-code 警告。
- 本轮未生成 Lumora 安装包、未递增版本、未上传 Release、未删除历史产物。`archive/versions/README.md` 的 LOCAL ONLY 约束继续有效。

## 关键缺口

1. 没有内嵌渲染窗口和统一 Engine Adapter；PotPlayer 是外部进程。
2. 没有真实引擎状态机、session_id、event_id、sequence 或可靠结束事件。
3. UI 固定写入 `posSec:1`，启动成功与真实播放成功混淆。
4. 远程播放只验证了隔离回环网关，不代表目标 WebDAV/OpenList 凭据、重定向、Range 和播放器兼容性已验证。
5. 当前测试覆盖数据库与网关，但没有 Windows 原生窗口、4K HDR、硬件解码、字幕/音轨或真实 PotPlayer 进程端到端测试。

