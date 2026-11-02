# Tauri/WebView2 定向诊断与真实 IPC 验收

> 2026-10-26最后收口新增证据：用户本次实播确认声音可听但无电影画面，截图只有WebView测试文字。此前自动化PASS不等于可见渲染通过；本次视频FAIL、字幕/HDR效果BLOCKED。最新[收口及三份条件清单](16-p1-final-scope-review.md)、[分发义务](17-distribution-obligations.md)。

日期：2026-10-25。仅修改隔离 harness、探针和报告，未修改 Player Core 或 Lumora 主项目。本轮沿用隔离 harness 的 `0.0.1` 开发版本，仅编译 debug 可执行文件；不创建 Lumora 新版本、安装包或归档。

## 诊断结论及边界

证据将启动阻塞定位到受限执行上下文与 WebView2 子进程启动/建窗的组合，不能归因为 Runtime 缺失，也不能仅凭 `setup begin` 认定是 Tauri 初始化错误。

| 证据 | 实际结果 | 结论 |
|---|---|---|
| Registry/已运行 WebView2 | Runtime `155.0.4283.62`，可执行文件可读，其他 WebView2 进程响应正常 | 排除“未安装 Runtime” |
| 会话 A | Windows session 18，`WinSta0/CodexSandboxDesktop-…`，restricted token，无管理员提权 | 受限桌面环境 |
| 会话 B | 同一 Windows session 18，`WinSta0/Default`，non-restricted token，无管理员提权 | 普通交互桌面 |
| 受限桌面下 setup 建窗 | `WebviewWindowBuilder::build()` 不返回，20 秒探针主动终止，退出码 -1（0xffffffff） | 这是超时后终止，不是自然退出/崩溃码 |
| 受限桌面下 Ready 建窗 | 已进入 `RunEvent::Ready`，同样停在 build；原运行器 35 秒后 kill，记录码 1 | 改建窗阶段未消除环境问题；此前码 1 不能当成自然崩溃码 |
| 普通桌面下相同 Ready harness | build 约 400ms 返回，真实 HWND 建立，后续完整验收宿主退出码 0 | 普通目标会话可运行 |
| 独立 helper 打开失败 | 首次普通桌面运行报 `FileNotFoundError` | 默认 DLL 路径层级错误；修正并显式锁定到现有 P0 DLL 后恢复 |

没有禁用 Chromium sandbox、关闭安全策略、重装/降级 Runtime 或改 Windows 图形配置。最终保留 `Ready` 阶段建窗以明确记录生命周期；它不是经证实的根因修复。桌面与 restricted token 同时变化，尚未隔离为某一个具体权限/COM/GPU 调用导致的失败。普通桌面运行要求应保留在 P1 限制中。

## Application/WER 与可用崩溃信息

诊断目录为 `evidence/local/tauri-diagnostic-20261025/`。保存了环境、会话 token、完整 stdout/stderr、阶段日志、Application 原始 XML、匹配结果和 Crashpad 索引。

- `Get-WinEvent` 渲染部分 Application 消息失败（消息资源类型不可用），因此改读 `ToXml()`/`wevtutil`，不能把渲染失败等同于没有日志。
- 后续两小时窗口读取到 28 条 Application 记录，匹配 `lumora-player-p1/msedgewebview2/tauri` 为 0；没有匹配的系统 WER 报告或用户 CrashDumps。该事实不代表没有 WebView2 内部崩溃。
- 实际找到隔离 WebView2 profile 中的 Crashpad 转储（共 16 个，包含历史和本轮失败运行）。本轮受限运行的元数据显示 `msedge_elf.dll` 的 `0x0517a7ed` 和 `msedge.dll` 的 `0x80000003`。`minidump-metadata.json` 仅解析 header/异常记录/模块，不输出进程内存，也没有符号化栈；不能据此宣布 Chromium 的具体根因。
- 正常前端 IPC 运行的 stdout/stderr 文件为空；阶段日志、frontend/open/engine/bridge 结果和独立数据库查询均有保存。

## 真实前端调用链

```mermaid
sequenceDiagram
    participant UI as WebView 前端
    participant Rust as Tauri Rust
    participant Engine as Python/libmpv
    participant Core as Node PlayerCore
    participant Bridge as EventBridge
    participant DB as 隔离 SQLite
    UI->>Rust: window_handle / p1_open_playback(v1, request_id)
    Rust->>Core: 启动 bridge-host，传递同一 request_id
    Rust->>Engine: 打开真实文件与 HWND
    Engine->>Rust: playback-restart / pause / time-pos / EOF 或 error
    Rust->>Core: NDJSON 通知
    Core->>Bridge: session + event_id + sequence
    Bridge->>DB: 事务写收据 + started 的一期历史投影
    UI->>Rust: p1_query_evidence(v1, request_id)
    Rust->>Bridge: 独立 Node worker 重放真实已落库事件
    Bridge->>DB: duplicate 校验 + 读取历史
    DB-->>UI: 经 Rust 返回 session/event_id/历史/数量
```

前端不再发送伪造 `playing/progress` 来制造记录。只有实际 libmpv 的 `MPV_EVENT_PLAYBACK_RESTART` 和属性读取产生播放通知。前端真实 invoke 的 open request_id 与 Node Core session、数据库 event_id 和返回内容逐一关联。前端还实际验证 v2 和未知 action 被拒绝。

隔离库 `p1_watch_history` 是最小投影 `{work_id,media_file_id,played_at}`，加内部 session 去重键。`101/202` 是与真实媒体请求绑定的隔离测试 ID，不是 Lumora 生产库 ID；没有写生产库，也不保存自动续播进度。既有 Lumora 实际 schema 测试与本次 Tauri 隔离投影验收是不同层级，不能混称生产集成通过。

## 最终逐项结果

最终完整校验包括：前端结果、请求/session 关联、宿主退出、连续序号、终态、引擎行为、观看记录、独立进程重放、子进程自然退出。可复核索引为 `evidence/manifests/p1-targeted-20261025.json`。

| 场景 | 真实步骤/预期 | 实际结果 | 最终证据目录（`evidence/local/` 下） |
|---|---|---|---|
| 正常 | 前端打开 4K 文件，暂停、seek 到 10s、恢复、音量、全屏/退出、缩放，停止后核对历史 | 宿主 0；21 条连续事件；1 条历史；两轮重放均 duplicate；helper/bridge 均自然 0 | `tauri-bridge-normal-20261025T045746-5369c1` |
| 重启同库 | 关闭整个宿主，再启动新前端/新 session，复用前一 SQLite | 宿主 0；合计 42 条收据、2 条不同 session 的观看记录；重放不增行 | `tauri-bridge-normal-20261025T050405-f307de` |
| EOF | 打开同一真实文件，精确 seek 到末尾约 1 秒并实际解码到 EOF | 7 条事件，以 ended 结束；1 条历史；不是用户停止映射 EOF | `tauri-bridge-eof-20261025T050415-947476` |
| 不存在 | 请求隔离目录里明确不存在的本地媒体 | opening → error；2 条收据、0 条历史；mpv end-file reason=4；helper 自然 2、bridge 0；故障处理符合预期 | `tauri-bridge-missing-20261025T050418-c671af` |
| helper 异常退出 | 实播后在 helper 内执行测试专用 `os._exit(91)` | 首个 started 已持久化；EOF 管道断开转换 `ENGINE_DISCONNECTED`；12 条收据、1 条历史；helper 91、bridge 0，宿主 0 | `tauri-bridge-crash-20261025T050420-65738c` |

退出采样曾发现宿主在 WM_CLOSE 后立即 kill 仍在收尾的 helper/bridge。最终修复只在 harness 增加每子进程最多 2 秒自然退出等待，超过时才 kill/wait。最终 5 个运行均为 `forced=false`。早期 `tauri-bridge-normal-20261025T045301-46174a` 的 PASS 只覆盖旧检查条件，不能用于“自然释放通过”；旧证据保留，最终索引使用修复后运行。

## 未覆盖范围

没有完整 Lumora 生产 IPC/事件订阅接入；UI 播放/暂停/seek 的完整交互面板尚未做，本次 UI 验证是 open、状态/证据查询、事件重放与协议拒绝。自动脚本控制走 libmpv helper。`helper crash` 不等同于 Rust 宿主/Windows 整机被强杀、断电、磁盘损坏；这些没有借本轮测试宣称通过。
