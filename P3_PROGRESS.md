# Lumora Player P3 进度记录

更新：2026-11-01。**P3-A～E 已实现，P3-F 本地验收及 P3-G 两种真实服务/异常回归已通过；最新测试构建 1.0.13 / Player 0.0.7。安装与生产发布验收尚未执行。**

## 实际可用能力

Lumora 详情页“开始观看”已通过生产 `play_launch` 打开独立 Lumora Player 原生窗口，播放真实《流浪地球2》视频和字幕。主项目可以查询状态、播放/暂停、seek、停止；播放器音轨/字幕等继续由 P1 管理。主项目新增简洁播放条，沿用原有 UI；已有最近观看/历史链路继续读取主库。

主库 `play_history` 保存冻结的真实 `workId/mediaFileId` 和首次实际播放时间，每个真实 session 一条；`playback_state` 保存秒级小数进度、时长与次数。失败启动不写历史，重复事件返回 durable duplicate；旧 session、身份变更、顺序缺失和冲突重放均拒绝且不污染进度。沿用原有追加型历史语义，进度以 `playback_state` 为权威，不把 `play_history.position_to` 的空值当作进度丢失。

## Integration v1 / Jarvis 边界

`repository/player_contract.mjs` 是主项目、P1 和 P0 共用的可执行协议，P0 原路径仅重新导出。打开请求字段为 `schemaVersion/request_id/context/location/startPolicy`；context 固定 `work_id/work_kind/media_file_id/episode_id`。Player Core 创建唯一 `session_id`。可靠事件包含 UUID `event_id`、递增 `sequence`、UTC `occurred_at` 和固定媒体身份。

父进程输入 `{schemaVersion:1,kind:"control",command:{schemaVersion:1,request_id,session_id,action,args}}` 或 `{schemaVersion:1,kind:"close"}`；子进程输出 `{schemaVersion:1,message:{kind:"state"|"response"|"fatal",...}}`。主窗口从缓存快照查询，打开过程不占状态锁；切换串行化，最新已接受媒体胜出，通知 epoch 隔离旧窗口。父管道关闭、主窗口关闭和 Windows Job 回收均由 Rust 管理。

UI/Jarvis 业务端口位于 `bridge/playback-business.js`：

```js
await LumoraPlayback.openMedia({workId: 'movie:1', mediaFileId: 2});
await LumoraPlayback.queryState();
await LumoraPlayback.currentContext();
await LumoraPlayback.pause();
await LumoraPlayback.seek(602.708);
await LumoraPlayback.play();
await LumoraPlayback.stop();
```

调用方只提供业务选择；不传 session、不接触 libmpv 或窗口句柄。保留 `backend:"potplayer"` 显式兼容配置。v1 从头打开，已保存继续观看所需进度，未新增自动续播策略。

## 实际修改文件

- 主库与 Service：新增 `repository/player_contract.mjs`、`repository/player_integration.ts`、`service/lumora_player_bridge.mjs`、`src-tauri/migrations/0010_player_integration.sql`；修改 `repository/db.ts`、`service/ipc_host.ts`。
- 主 Rust：新增 `src-tauri/src/lumora_player.rs`；修改 `src-tauri/src/lib.rs`、`src-tauri/src/player.rs`、`src-tauri/build.rs`、`src-tauri/capabilities/default.json`、`src-tauri/tauri.conf.json`；新增 `playback_status/control` 权限文件。保存兼容播放器路径时合并原配置，保留 backend 与自定义 runtime 字段。
- P1 最小适配：新增 `player-p1/host/tauri-window/src/integration.rs`；修改其 `src/main.rs`、`src/interactive.rs`、`ui/player.mjs`。复用 Core、helper 和窗口，不另建播放器。集成模式隐藏 P1 测试标识，桥接断线转 fatal 状态；Python helper 加 `-B`。`player-p0/contracts/protocol.mjs` 重新导出公共协议。
- 主 UI/Jarvis：新增 `bridge/playback-business.js`、`prototype/player-integration.js`、`.css`；修改 `prototype/app.js`、`prototype/index.html`。打开超时与 loading guard 对齐为 60 秒。
- 构建工具：新增 `tools/build_player_runtime.mjs`、`prepare_player_runtime.mjs`、`stage_player_python.py`。自动构建已有 P1 host，并精确收录 Core/helper/libmpv、独立 Python 标准库及 SHA-256 清单；不带 P1 证据、数据库、site-packages 或编译缓存。
- 验收工具：新增 `tools/p3_real_playback.mjs`、`p3_capture_window.ps1`、`p3_runtime_immutability.mjs`、`p3_process_ownership.mjs`。
- 测试：新增 `tests/player-integration.test.mjs`、`playback-business.test.mjs`、`player-bridge.test.mjs`、`p3-process-ownership.test.mjs`；更新原 `tests/playback-history.test.mjs` 的 migration10 预期和 v8 fixture 清理。
- 记录和排除：本计划/进度；`.gitignore` 精确放开上述主项目源码/测试/记录，继续排除 staging 与私有 P0/P1 树。P1 本地适配修改不在普通 `git diff` 中，审阅时须读取上列私有路径及 baseline；未擅自将私有播放器整体公开。

## 测试与真实运行证据

所有 GUI 测试用隔离应用目录和真实 SQLite，媒体库引用已有真实影片；未修改用户生产库、媒体或凭据。最后运行的是实际主程序 **1.0.11**，`launch.json` 的二进制 SHA-256 与最终产物一致。Service、Node、migration 均从 exe 相邻资源加载；主 Rust 优先选择随包 Python，不依赖验收脚本继承的 Python 环境变量。

| 验证 | 结果 | 证据（相对仓库根） |
|---|---|---|
| 主项目定向 Node：协议、桥接真子进程、业务端口、历史/网关配置 | 28/28 PASS | `.rc-runtime/p3-integration/final-node-1.0.11.log` |
| GUI 进程归属：PID 复用、父退出、创建时间 | 3/3 PASS | `tests/p3-process-ownership.test.mjs` |
| 主 Rust player 配置/路径/网关 | 12/12 PASS | `.rc-runtime/p3-integration/rust-player-tests.log` |
| 主 Rust 原兼容播放/历史路径 | 3/3 PASS | `.rc-runtime/p3-integration/rust-history-tests.log` |
| 受影响 P1 Rust | 4/4 PASS | `.rc-runtime/p3-integration/final-p1-rust-1.0.11.log` |
| 受影响 P1 Core bridge/history Node | 2/2 PASS | `.rc-runtime/p3-integration/p1-affected-node-tests.log` |
| 最终实际 Tauri/原生视频/主库 GUI | 15/15 PASS | `.rc-runtime/p3-integration/real-gui-nInV79/result.json` |
| 远程打开过程中关闭主窗口 | 2/2 PASS | `.rc-runtime/p3-integration/real-gui-ZpK9yn/result.json` |
| 冷 Python 导入不写字节码，59 项文件未变 | PASS | `.rc-runtime/p3-integration/sealed-runtime-3ee104ae-b7dd-40e8-9fb4-0d26460ffd31/verification.json` |
| staged 与 exe 相邻运行时逐项大小/SHA-256 | 59/59 一致 | `.rc-runtime/p3-integration/build-record-1.0.11.json` |

最后在恢复原换行格式后的工作区合并运行上述主 Node 与进程归属测试，**31/31 PASS**，日志 `.rc-runtime/p3-integration/final-source-check.log`。按原 CRLF 配置执行 `git -c core.whitespace=cr-at-eol diff --check` 通过。

15 项 GUI 覆盖实际详情点击、失败启动无历史、暂停/播放/602.708 秒 seek、精确身份/时间/进度、非主文件切换、新 session、旧命令拒绝、实际引擎事件重放去重、播放器正常关闭、bridge 异常退出、真实视频经 DAV 302/Range/seek、player 异常退出、并发打开最新媒体、主窗口退出释放所属进程、主库完整性。最终 **5 条历史、5 个已播放 session，各计一次，`PRAGMA integrity_check=ok`**。事件乱序/身份变更/事务回滚由定向主库测试补充。

该目录保留 `database-audit.json`、`remote-requests.json`、`owned-processes.json`、`launch.json`、`main-detail.png`、`main-playing.png`、`player-real-frame.png`、`player-remote-frame.png`。已目视核对主窗口播放条和真实视频/字幕。

复现定向 Node：

```powershell
node --experimental-strip-types --test tests/player-integration.test.mjs tests/playback-business.test.mjs tests/player-bridge.test.mjs tests/playback-history.test.mjs tests/playback-gateway-config.test.mjs tests/p3-process-ownership.test.mjs
node --experimental-strip-types tools/p3_real_playback.mjs
node --experimental-strip-types tools/p3_real_playback.mjs --close-during-open
node tools/p3_runtime_immutability.mjs
```

真实 GUI 工具需要现有 P1 样本媒体或 `LUMORA_P3_REAL_MEDIA` 指定真实文件；会使用回环 CDP 端口 19483、隔离 DB，并主动关闭自己启动的应用/播放器。不要与同端口任务同时运行。

## 调试与审查结果

已修复：共享协议误依赖未打包 P0 导致 Service 加载失败；打开超时过短；长持有状态锁；快速切换旧通知污染；bridge EOF 没有转错误；兼容配置保存丢失新增字段；启动中关闭竞态；Python isolated `._pth` 忽略环境字节码标志。只打包明确资源并使用 `-B`，不删除已有缓存。

两次独立只读审查发现的问题均修正；最后聚焦审查无剩余 actionable finding。早期失败日志保留，没有改写成成功。真实 GUI 曾因资源布局、预期 WebView 断开、窗口未置前和写库式检查失败，均定位后修正；最终一轮退出检查又发现工具仅按 PID 跟踪导致 Windows PID 复用误报，现改为 PID+创建时间，并新增 3 项回归。`real-gui-KhBrN3` 仍保留该 FAIL 证据，最终有效通过记录是 `real-gui-nInV79`。

原 staged 仍为 `.gitignore` 与 `docs/adr/ADR-0035-lumora-cloud-boundaries.md`；未执行任何 Git index 写入或提交/推送。对照 baseline 的语义差异仅为必要集成变更，已逐行恢复原文件换行；归档记录保留构建时源码哈希，换行恢复后的工作区指纹另记，未为格式变化重复生成版本。

本轮对已有文件的增量差异（包含被排除的 P1 适配）见 `.rc-runtime/p3-integration/changes-from-baseline.patch`；最终源码/记录指纹见 `final-workspace-fingerprints.json`。新文件以本节清单和实际路径为准。

## P3-F 基线构建、版本与本地保留

主项目 **1.0.11**、Player **0.0.5** 均为成功构建的本地 debug/no-bundle 集成测试，PE 版本已核对。源配置仍是主 `1.0.0` / P1 `0.0.1`，用隔离 overlay 避免覆盖原生产更新身份。主测试从已有版本之后的 1.0.7 逐次补丁递增到 1.0.11；Player 从 0.0.2 逐次递增到 0.0.5。

- 主产物：`.rc-runtime/p3-integration/artifacts/Lumora-P3-1.0.11.exe`，22,410,752 字节，SHA-256 `d2e56e5f8ec6d32fcbc2b252b993b777e7190cbcba090186b2d916759104ded2`。
- Player：`.rc-runtime/player-integration/versions/0.0.5/lumora-player.exe`，13,295,104 字节，SHA-256 `da48d951e3a3c958133cbc4ffb02a74fbebdfead21a825f8a891c4ccea551afc`。
- 记录：`.rc-runtime/p3-integration/build-record-1.0.11.json`、`main-build-1.0.11.log`、`.rc-runtime/player-integration/versions/0.0.5/build.json`、`staging/player-runtime/player-runtime-manifest.json`。
- 可运行布局为 `src-tauri/target/debug/app.exe` 及其相邻资源；归档的单个 exe 不代表便携完整应用。
- 主构建 hook `node tools/prepare_player_runtime.mjs` 自动构建并暂存 P1 精确依赖。P3-F 之后使用新 overlay 构建了 1.0.12/1.0.13；下一版本要求见 P3-G 记录。Player hook 自动选择下一未用版本。重建前重新检查现有版本，禁止直接以源配置 1.0.0 重用历史版本。
- 最终构建日志仅有原有 `discover_scan` dead-code 和 Windows linker 信息两条非阻断警告。测试应用日志还显示原 updater 占位地址检查失败；未修改 updater，本轮不将生产更新计为通过。

归档策略仍为 `archive/versions/README.md` 的 **LOCAL ONLY**；GitHub Release/私有远端目标未配置，**没有上传、没有远端下载/哈希核验、没有删除任何旧文件**。主 1.0.7～1.0.10、旧 Player、全部失败日志和已有历史安装产物继续保留。

## P3-G：真实 AList/OpenList 与异常回归（完成）

完整报告见 `P3_G_ACCEPTANCE.md`。已启动并验证真实 AList **3.63.0** / OpenList **4.2.5** 各自的隔离配置与数据库副本，均由 Lumora 详情页播放同一真实 Quark 云盘视频《魔方小姐》；无凭据/错误凭据 401、认证目录 207、媒体 Range 206、缺失资源 404 均有真实服务证据。原 AList 的 5244 服务保留运行；故障注入仅作用于所属隔离服务/测试连接/测试主库。

OpenList 使用专用隔离测试账号和有效 Quark 挂载副本，用户原 OpenList 账号/配置不改；其原失效云盘登录未恢复。未将兼容性验收表述为原账号和所有驱动已验证。

最终 **GUI 62/62 PASS、定向测试 33/33 PASS、独立只读主库审计 2/2 PASS**。覆盖连续播放 30 秒、暂停/恢复、13%/51%/89% seek、停止、服务/连接中断及新 session 恢复、真实读取截断、正常/异常/启动中退出、不同真实影片并发切换、主窗口反复开关、重复/乱序/旧事件、进度写库失败和恢复。

主库独立审计：AList **13 历史 / 17 session / 351 事件**，OpenList **13 历史 / 17 session / 324 事件**；各有 13 个实际 started，各计一次；事件 ID 唯一、序列连续、context/played_at 与历史精确一致、播放次数匹配，integrity/外键均正常。

已修复两项控制问题：seek 后立即暂停时主库仍停在旧周期进度；stop 的查询+停止两次请求可能超过外层时限。Service bridge 通过原 Core 有序事件流，在控制确认前持久化真实快照、在 terminal 前提交停止位置；单次业务控制共用 6.5 秒引擎预算，保持 P1 外层 8 秒/主端 10 秒。两项均有红绿回归，独立只读复审无剩余 actionable finding。P1 引擎/Core/窗口未改。

本轮修改：`service/lumora_player_bridge.mjs`；`tests/player-bridge.test.mjs`、`tests/player-integration.test.mjs`；新增 `tools/p3_g_environment.mjs`、`p3_g_probe.mjs`、`p3_g_acceptance.mjs`、`p3_g_audit.mjs`；本计划/进度/G 报告和 `.gitignore` 精确可见例外。

最终证据 `.rc-runtime/p3-g/acceptance-8lxIuh/`，包括 62 项结果、截图、真实传输审计、逐条主库、独立审计和进程退出时序；驱动日志 `final-real-services2.log`、定向日志 `targeted-after-deadline-fix.log`。早期 FAIL 不覆盖：`acceptance-sh472E` 为真实旧进度问题；`acceptance-OURvRS` 为旧固定窗口时序断言；`acceptance-nV5fGX` 为 AList 连接中断审计竞争（该轮 OpenList 31 项通过）。工具现精确解码实际 DAV 路径、记录逐连接中断及自然 WebView2 退出，正常关闭严格要求 stopped。

最新测试构建 **主 1.0.13 / Player 0.0.7**：

- `.rc-runtime/p3-g/build-1.0.13/Lumora-P3-1.0.13.exe`，SHA-256 `9bcf9f1f57885829f2e05181694d5d1426666ef149220a94276810182fbe0ae6`。
- `.rc-runtime/player-integration/versions/0.0.7/lumora-player.exe`，SHA-256 `22d4426f8bab9cc18c4ff66695c2fc0d92468056bab4b11a624dfed4ddfd7b86`。
- 构建记录 `build-1.0.13/build-record.json`；PE 版本、59 项运行时和已修复 bridge 的部署哈希一致。中间 1.0.12/0.0.6、原 1.0.11/0.0.5 和全部旧产物继续保留；没有以中间版本充当最终验收。后续主版本至少 1.0.14。

## 剩余边界与下一步

P3-G 在报告列明范围内完成，无剩余阻断集成缺陷，可以进入下一阶段安装与生产发布验收；**本轮没有执行安装、签名、更新、发布、Git 提交/推送或远端上传/核验，也没有删除旧文件**。原工作区 staged/unstaged/untracked 内容保留。

网络故障限本测试真实连接，未关闭整机网卡；没有覆盖所有 WAN/DNS/TLS 或存储驱动，未恢复原 OpenList 的失效登录。恢复为显式新 session，未新增自动重连/续播。Jarvis 仍只完成业务接口，未接入 AI；未重复无变化的完整 P1 验收。归档策略继续 LOCAL ONLY，服务副本私有数据不属于分发包。

## Lumora 1.1.0 正式发布阶段（2026-11-01）

本轮用户已明确授权正式版本 **1.1.0 / Player 0.0.7**、安装验证、GitHub 发布及远端核验后的安全清理；该授权替代上一轮“不安装、不发布”的阶段约束。独立发布树基于已发布 1.0.6，未混入 Cloud 或尚未正式配置的更新器；原开发工作区/暂存区保留。

优化生产候选 NSIS 已构建：`.rc-runtime/release-1.1.0/artifacts/Lumora_1.1.0_x64-setup.exe`，71,165,896 字节，SHA-256 `620dd378d0fb0eee80ce6a0d8fcba3181b69895575039003730b5b819bfc4f78`。本轮 Node/Rust/浏览器测试共 116 项通过（Rust 另有 26 个既定 ignored），实际全新安装、1.0.6 覆盖升级、卸载与运行文件检查 17 项通过；4 项完整 GUI/真实播放/实际数据库升级验收为 BLOCKED。

正式发布尚未完成：缺少可用隔离 Windows GUI 环境；自动审批拒绝移动真实用户数据，实际未执行。现有研究 libmpv 仍缺完整对应源码/构建与依赖许可证分发材料。没有用 P3-G 的既有通过结果冒充本轮安装环境验收。未创建发布 commit/tag/Release，未 push/upload，也未删除任何旧产物，释放空间 0。

完整版本、命令、证据、失败/阻塞、产物 hash 和下一步见 `RELEASE_1.1.0_PROGRESS.md`。P3-G 结论保留；它不是 1.1.0 正式发布完成声明。
