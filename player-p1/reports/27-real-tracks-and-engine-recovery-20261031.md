# P1 真实多轨与引擎恢复验收

日期：2026-10-31。范围仅为隔离 P1；不进入 P3，不改变主项目接口，不触碰真实业务库或日常播放器/音频配置。音频验收继续冻结。

## 当前结论

P1 仍为 **PARTIAL**。代码测试已通过；真实 GUI 的轨道控制、正常停止和可控引擎断线后显式重开已通过。字幕实际画面变化和重开后视频真实可见性仍没有合格屏幕证据，不能标记 PASS。

| 项目 | 状态 | 证据范围 |
|---|---|---|
| 字幕/音轨 UI 列表与引擎一致 | PASS | 当前构建、真实多轨媒体、真实 libmpv；通过 DOM 事件触发 |
| sid=1、sid=2、禁用字幕 | PASS | 引擎选中状态和聚焦 UI 值同步；不代表字幕画面已验收 |
| aid=2→1 | PASS | 引擎/聚焦 UI 同步；不判断听感或语言正确性 |
| 无字幕轨道媒体 | PASS | 引擎无 sub 轨；UI 空且禁用；不存在的 sid 拒绝 |
| 无效 track_type / track_id | PASS | video、999、0、audio+null 均拒绝 |
| 正常 stop 与异常断线区分 | PASS | 持久终态分别为 stopped(user) 与 error(ENGINE_DISCONNECTED) |
| 可控 helper 终止后重开 | PASS | 真实 Tauri/libmpv、注入故障、空快照、重开后 8 条轨道、sid=2 可选 |
| 恢复后视频画面可见 | NOT VERIFIED | current_vo/video_params/位置有证据，屏幕画面被前台归属门槛阻止 |
| 自发引擎崩溃 | NOT VERIFIED | 本轮只做归属已核实的 helper 终止注入，不冒充自发故障 |
| 字幕实际画面对照 | BLOCKED / NOT VERIFIED | 前台属于其他进程；被动截图门槛拒绝，不抢占用户窗口 |
| 人工原生输入、听音 | NOT VERIFIED | 自动化为非可信 DOM 事件；音频保持冻结 |

## 已修复的问题

1. **关闭字幕未发命令。** 只允许 `{track_type:'sub',track_id:null}` 表达关闭，映射为 `set sid no`。音频 null、零/负/布尔/不存在的 ID 仍拒绝；TypeScript 使用可区分联合，不能把 audio+null 当作合法类型。
2. **UI 保留旧值覆盖引擎。** 新 `ui/track-select-model.mjs` 以实时 track-list 中的 selected 值生成选项与当前值。只有选项内容改变才重建 DOM；焦点不再阻止引擎状态同步。空快照、轨道消失和禁用字幕均清空值。
3. **旧回调/异步工作污染重开会话。** Core 对 open 成功/失败、control 回调、等待事件监听器的 playing 通知，以及等待 dispose 的 close，按原始 session 校验归属。新增延迟失败/监听器门控/延迟 close 的先红后绿回归，避免误写新会话 started 或将新会话停止/置错。
4. **正常关闭被重标为断线。** Rust 统一 `mark_disconnected`：清空 engine 快照，但保留既有 stopped/ended/error 和原错误；只有非终态才变为断线 error。
5. **旧历史适配测试与契约不一致。** 旧 port 发 work-only 参数，当前 IPC 仅接受 launch exact event。直接把 P1 playing 事件重标为 player_launch 同样错误。本轮 port 只转发调用方原始扁平 launch acknowledgement，明确拒绝 P1 context/payload 信封；删除内存 Set 去重捷径，交给数据库返回 duplicate 或冲突。测试保留并加强原始身份/时间、落库重读、跨 port 重放、内容冲突、历史/计数/receipt 各一条及旧契约拒绝。**P1 Core 仍使用隔离 EventReceiptStore，不通过这个兼容 port 接入主项目。**

## 代码测试（与真实 GUI 证据分开）

原始输出：`evidence/local/p1-track-recovery-20261031-r2/`。

| 命令 | 结果 | 原始日志 |
|---|---|---|
| `node --experimental-strip-types --experimental-sqlite --test player-p0/contracts/protocol.test.mjs player-p1/tests/*.test.mjs` | 25/25，退出码 0，无跳过 | node-tests.log |
| `python -m unittest player-p1/host/tauri-window/track_selection_test.py` | 6/6，退出码 0 | python-tests.log |
| `cargo test --offline --manifest-path player-p1/host/tauri-window/Cargo.toml interactive::tests` | 4/4，退出码 0 | rust-tests.log |

旧 `history.integration.test.mjs` 已真实修复，没有删除、跳过或恢复 unsafe work-only 写入。兼容端口测试仍是隔离测试，不授权 P3，不代表 P1 playing 事件可被当作生产 launch event。

## 当前构建及真实 GUI 运行

新输出 `out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe`。

SHA-256：`0dc39e91f98ecbf5e53d2133a1a93ad48cd1a8ddc6dd358fd441a3d8f4f25c3d`。

构建命令：`cargo build --offline --manifest-path player-p1/host/tauri-window/Cargo.toml --target-dir D:/MyCinema/player-p1/out/recovery-reviewed-20261031`。退出码 0；日志 `p1-track-recovery-20261031-r2/build.log`。仅新目录的 0.0.1 debug harness；沿用 P1 实验版本作为明确例外，不生成新发行版本、不覆盖旧二进制、不归档/发布。

真实运行命令（仓库根目录）：

```text
node --experimental-strip-types --experimental-sqlite player-p1/probes/track-recovery-acceptance.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
node --experimental-strip-types --experimental-sqlite player-p1/probes/track-recovery-acceptance.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe no-sub
```

- 多轨及恢复：`evidence/local/track-recovery-hdr-GLJbfO/result.json`，状态 **PARTIAL**，退出码 0。UI/引擎列表相同；在 select 仍持有焦点时验证 sid=1/2/null、aid=2/1，避免只检查后台状态。
- 无字幕轨道：`evidence/local/track-recovery-no-sub-a8tImU/result.json`，该边界状态 **PASS**，退出码 0。此 profile 只开停一次，不据此宣称断线恢复。
- 两次运行各有独立 DB、request、APPDATA、LOCALAPPDATA、TEMP/TMP、WebView、stdout/stderr、setup log、源码哈希。清除继承的 LUMORA/MPV/WebView 控制环境变量，指定 Node/Python/helper/libmpv 路径；只使用既有真实本地样本，不写媒体文件。
- `snapshots` 保存 UI 值、轨道列表、状态、位置和 UTC 时间。`session-audit.json`、`database-before.json`、`database-after.json` 是运行前后对照。

恢复运行的三个新会话按执行顺序：

| 会话 | 结束状态 | started / progress | 历史投影 |
|---|---|---|---|
| 1b6403d3-1c8e-4cad-ac30-2678bc77f5c1 | stopped(user) | 1 / 9 | 1 |
| 1d7e8b42-7b9c-4aff-9fd2-b01dd6f07abc | error(ENGINE_DISCONNECTED) | 1 / 4 | 1 |
| e37d97ee-6ba3-4090-8ac3-c033dedd11d1 | stopped(user) | 1 / 4 | 1 |

序列各自连续且不重复。新 session 是显式重开的新播放事件，三条历史符合设计；每个 session 不重复追加。`playback_state` 为空：P1 progress 仅保留事件，不写自动续播位置，也不由该隔离投影递增主项目 play_count。不得把此处结果扩大成生产 IPC 或跨系统 exactly-once。

helper 注入前核对 setup log 中 PID、父 PID、本次绝对脚本参数、Python 映像路径、创建时间并取得进程句柄；仅通过该句柄终止它。Windows PowerShell 的 CIM 时间为微秒精度、Process.StartTime 为 100ns；实测原始差为 6 ticks，门槛仅容许小于 1 微秒的表示精度差，并保存两种原始时间。没有按映像名批量清理，也未终止已有用户进程。

## 屏幕证据纠正及保留的失败

- `ui-track-selection-20261031-VfSohS` 的旧截图实际是其他桌面内容；其 capture=true 只能说明产生了文件，**四张截图全部无效，不能作为 Lumora 视觉证据**。原结果和图片保留，另加纠正记录。
- 修正后的采集器先检查目标 PID/window/mpv 子窗口、前台归属和遮挡；当前 `TARGET_NOT_FOREGROUND`，不采集、不抢占/关闭其他窗口。因此 sid=1、sid=2、disabled、recovered 的画面项目均未通过。
- `track-recovery-hdr-3ulN31`：驱动早于 DOM 初始化点击，失败发生于播放前。加入 UI-ready 条件等待。
- `track-recovery-hdr-Cheeld`：正常停止等检查已过，但 helper 创建时间门槛拒绝，未执行终止。核实 Windows PowerShell 的精度差后，仅按 API 表示精度修正比较；成功证据为 GLJbfO，旧失败保留。
- 先前截图脚本的编译错误和其他失败目录均保留，不覆盖为 PASS。

## 改动与保护

修改：P0 `protocol.mjs/.ts/.test.mjs`；P1 `core/player-core.mjs`、`tests/core.test.mjs`、`host/tauri-window/src/interactive.rs`、`track_selection.py` 及其测试、`ui/player.mjs`、`integration/lumora-history-port.mjs`、`tests/history.integration.test.mjs`、PLAN/README/报告26。

新增：`ui/track-select-model.mjs`、`tests/track-select-model.test.mjs`、`probes/track-recovery-acceptance.mjs`、本报告和证据索引。临时截图/早期驱动位于 `.rc-runtime/`，旧文件保留。

P0/P1 被 `.git/info/exclude:2 /*` 忽略；`.rc-runtime` 被 `.gitignore` 忽略，因此空 git diff **不证明没有改动**。索引包含当前文件 SHA-256。未改忽略规则、未暂存/提交、未 reset/clean/stash、未覆盖旧构建或原始证据。

## 下一项 P1 工作

本轮已继续补齐可独立开发的异步会话恢复与 UI 一致性缺陷，并通过真实无字幕边界。剩余本批门槛是短时、同一时间点的英文/中文/关闭字幕画面对照及重开后可见画面；需可供本次 P1 窗口使用的前台桌面，不能用引擎返回值替代。自发崩溃、原生可信输入和音频仍未验证；音频冻结不阻断本轮代码收口。P1=PARTIAL，P3 未授权，正式分发 NOT CLEARED。
