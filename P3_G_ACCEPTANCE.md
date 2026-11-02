# Lumora Player P3-G 真实服务与异常回归验收

日期：2026-11-01。**P3-G 完成（以下实测范围）。AList 与 OpenList 均 PASS；可以进入后续安装与生产发布验收，本轮未执行安装、签名、发布或生产更新。**

## 环境、来源与隔离

- Windows 11 家庭版中文版 x64，10.0.26100。测试驱动 Node 24.21.0；应用随包 Node 22.22.2、Python 3.14.0、已有 libmpv/P1 原生窗口。
- 最终测试主程序 **1.0.13** / Player **0.0.7**，真实 Tauri WebView + 原生视频窗口；没有 mock IPC。源码工作区基于 `7a0e0f58527986e3c9146bf8561b8032e3ede738`，保留既有未提交内容。
- AList 实际二进制 `D:/alist/alist.exe`，v3.63.0；原服务 `http://127.0.0.1:5244/dav/`。检查期间原服务已经启动，保留其进程，不用它做停服注入。
- OpenList 实际二进制 `D:/openlist/openlist-windows-amd64/openlist.exe`，v4.2.5，commit `cc87e88`。原配置也使用 5244；没有覆盖端口、原账号或原挂载。
- 每种服务使用其自身数据库的只读 SQLite backup 和隔离配置，绑定临时 loopback 端口。最终 **AList `http://127.0.0.1:15515/dav/`，OpenList `http://127.0.0.1:16662/dav/`**。
- AList 使用已有 DPAPI/ACL 保护的 Basic 凭据和真实 Quark 挂载副本。原 OpenList 的 Quark 登录状态失效且 AList 凭据不适用；只在隔离副本中建立专用测试账号和有效 Quark 挂载副本 `/P3-Remote`。原账号、原配置和原数据库保持只读；没有重置用户密码或恢复其失效登录。
- 真实远程媒体：《魔方小姐 / It's My Time》既有 Quark 云盘文件，**2,592,204,942 字节，3840×1608 HEVC，时长约 6420.758639 秒**。经真实服务取得目录 207 和视频 206。路径含中文、空格、英文单引号，已核对 DAV 转义路径。服务在回环部署，媒体来自实际云盘，不是模拟 Range 或本地替代视频。
- 快速切换的第二影片为已有本地《流浪地球2》真实样本，使用不同 `workId/mediaFileId`；原文件未复制、修改或删除。
- 主程序全部观看记录写入本轮隔离主库；WebDAV 明文口令经安全读取管道进入内存，主项目使用隔离 DPAPI 存储；不进入源码、报告、普通日志或命令行。服务副本含原私有配置的本机副本，保留在忽略的证据目录，不作为分发包。

## 最终结果矩阵

| 验收项目 | 结果 | 实际范围 |
|---|---|---|
| AList 真实服务 | PASS | v3.63.0 + 实际 Quark 媒体 + 主程序详情入口 |
| OpenList 真实服务 | PASS | v4.2.5 + 隔离专用账号/有效 Quark 挂载副本 + 主程序详情入口 |
| WebDAV 认证 | PASS | 无凭据与错误凭据均实际 401，正确认证目录 207；Player 无效认证失败且不写历史 |
| 远程真实视频播放 | PASS | 两种服务均目视核对画面，连续播放 30 秒、真实解码与进度推进 |
| 播放控制 | PASS | 暂停位置稳定、恢复推进、13%/51%/89% seek、停止 |
| 播放历史回写 | PASS | 精确业务身份/started 时间、小数进度；控制确认前提交进度 |
| 服务中断恢复 | PASS | 实际停止各自 Go 服务，首次打开失败、播放中停止转 error；两次重启后显式新 session 播放 |
| 网络中断恢复 | PASS | 仅中断本测试真实连接，error 后恢复传输并显式新 session 重开 |
| Player 异常退出 | PASS | 真实杀死所属 Player，主状态 PLAYER_DISCONNECTED，已开始历史保留一次 |
| session 隔离 | PASS | 不同影片快速并发打开、未结束切换、旧 session 延迟事件拒绝 |
| 事件去重与乱序 | PASS | 重放实际 started 为 duplicate；乱序及旧事件 conflict，媒体状态不受污染 |
| 数据库一致性 | PASS | 独立只读重开：完整性、外键、连续序列、事件唯一、身份/时间、次数均一致 |
| 资源释放 | PASS | 引擎/桥接/网关随主程序退出，随后所属 WebView2 全部退出；各服务副本也已停止 |

**最终 GUI 62/62 PASS（每种服务 31 项），受影响 P3 定向测试 33/33 PASS，独立数据库审计 2/2 PASS。** 未重复无变化的完整 P1 验收。

## 实际步骤与异常注入

1. 原配置、服务版本、监听和 Git 工作区检查；安全读取现有凭据；隔离服务就绪必须同时满足有效 public settings 和真实目录发现。
2. 无鉴权/错误鉴权请求返回 401；Depth=1 PROPFIND 发现目标真实文件；真实视频 `bytes=0-65535` 返回 `206 / bytes 0-65535/2592204942`；不存在路径实际 404。
3. 启动真实主程序，点击详情页播放按钮，连续播放 30 秒；保存原生窗口截图和主窗口截图，执行暂停/恢复与三个远距离 seek，立即暂停后查询主库。
4. 停止、重放真实 started、切换到另一真实影片；向生产内部事件事务提交带原 context 的乱序/旧 session 事件，核对拒绝及主库状态。
5. 正常关闭 Player 必须同步为 **stopped**，不能以 error 充当正常关闭；随后异常杀死 Player，核对错误和历史保留。
6. 实际停止所属 AList/OpenList 服务：离线打开不产生历史，运行中停止转 error 而非伪 ended；分别重启恢复并确认新 session。
7. 测试连接适配器仅转发实际服务响应及字节，不生成媒体、Range 或伪成功。断网注入关闭已有真实传输/后续连接；审计记录 `interruptedBy/drop/aborted` 或实际连接 reset。读取失败注入在真实上游已提供超过 64 KiB 后截断响应；要求明确 error。恢复只采用显式重开，不承诺原 session 自动重连或自动续播。
8. 仅在隔离主库创建 progress 收据写入失败 trigger，确认 HISTORY_WRITE_FAILED、原历史不重复；删除本轮 trigger 后新 session 可播放。新增单元回归另外严格验证状态、收据、序列全部回滚，同一事件可原样重试。
9. 快速打开两个不同影片，最新被接受媒体胜出；Player 启动中真实退出不写新历史；播放时关闭主窗口；主窗口/Player 反复开关；主窗口在远程打开中关闭。
10. 关闭后逐次记录完整进程树和创建时间。主程序退出后的首次快照不允许残留 Player/helper/bridge/gateway；仅 WebView2 可有短暂自然退出阶段，5 秒内必须为零。本轮 AList 最大 3351ms、OpenList 最大 3615ms，各 4 次关闭全部为零。
11. 所有进程关闭后，以独立进程只读重开两份实际主库，逐事件、逐 session、逐历史核对，而非依赖前端状态。

## 最终数据库证据

隔离 `workId=1/mediaFileId=1` 为直接云盘视频，`workId=2/mediaFileId=2` 为第二真实影片；失败鉴权、404 和测试连接使用独立文件身份。所有实际 session UUID、event UUID、秒级 started 和小数进度保存在本机证据，未用 P1 独立历史替代主库。

| 主库 | 历史 / 实际 started | session | 事件收据 | 独立审计 |
|---|---:|---:|---:|---|
| AList | 13 / 13 | 17 | 351 | integrity=ok，外键正常，序列连续，身份/时间精确，次数一致 |
| OpenList | 13 / 13 | 17 | 324 | integrity=ok，外键正常，序列连续，身份/时间精确，次数一致 |

17 个 session 包括失败启动/未产生 started 的会话；它们不产生播放历史。异常终止不伪造完成或新 started。`play_history` 继续沿用已有追加语义，精确进度权威为 `playback_state`。

最终证据根：`.rc-runtime/p3-g/acceptance-8lxIuh/`。

- `result.json`：62 项结果和实际服务身份；`binary.json`：实测主程序 SHA-256。
- `independent-database-audit.json`：独立重开审计；两种服务目录的 `database-audit.json`、`library.db`：逐条历史/session/event；`discovery.xml`：实际发现。
- `transport-audit.json`：实际上游状态/Range/字节数和注入标记；`shutdown-timelines.ndjson`、`app-starts.ndjson`：进程归属和实际退出时序。
- `real-cloud-frame.png`、`main-playing.png`：已目视核对；各服务副本的 `startup-sanitized.log`、`service-lifecycle.json`：真实服务日志与三次启动/停止。
- `.rc-runtime/p3-g/final-real-services2.log`：最终驱动 PASS；`targeted-after-deadline-fix.log`：33 项定向 PASS。

## 修复与失败记录

**实际产品缺陷已修复：** 两种服务均复现远距离 seek 后立即暂停，Player 快照为 5714.475189 秒，主库仍为上次周期值 3274.586906 秒。主项目 Service bridge 现通过 Core 的有序事件流，在 seek/暂停/queryState 确认前提交真实引擎快照；停止前先查询并提交位置，再允许 terminal。保持唯一 Core/session、主库权威和显式写库错误。

新增 bridge 子进程回归在无周期 progress 情况下复现 `12.5 != 321.875`，修复后验证立即暂停保存 321.875、停止前保存 444.5，仍只有一次历史。红/绿日志：`control-progress-red.log`、`control-progress-green.log`。

审查又发现 stop 的两次请求可能累计超过 P1 外层 8 秒。新增 4.5 秒 + 4.5 秒延迟回归，原实现晚成功约 9 秒；现每个业务控制共用 **6.5 秒总引擎预算**，不延长外层时限，超时在外层前明确失败。`stop-deadline-red.log` 保留原失败，最终定向测试通过。只读复审无剩余 actionable finding。

工具问题及早期失败也保留：DAV 单引号 `%27` 匹配、fixture 唯一路径、跨产品 DB 初始化不兼容、固定 1.5 秒误判主 WebView2 自然退出、断开现有传输后不再产生新请求的审计竞争。分别改为真实路径解码精确比较、不同真实影片、各产品自身 DB 副本、进程逐阶段记录、逐连接中断审计；没有跳过故障或把错误当成功。

`acceptance-sh472E` 保留实际主库旧进度失败；`acceptance-OURvRS` 保留早期窗口时序失败；`acceptance-nV5fGX` 的 AList 网络注入审计断言失败、OpenList 当时 31 项通过，不把其整轮 FAIL 改写为 PASS。**最终有效完整通过记录为 `acceptance-8lxIuh`。**

## 修改清单、命令与构建

- 产品源码：仅修改 `service/lumora_player_bridge.mjs` 的控制进度提交和总截止时间；本轮未改变 P1 引擎/Core/协议/窗口实现。
- 测试：修改 `tests/player-bridge.test.mjs`（立即暂停、停止快照、共享截止时间）；`tests/player-integration.test.mjs`（进度事务回滚及原样重试）。
- 新增工具：`tools/p3_g_environment.mjs`、`p3_g_probe.mjs`、`p3_g_acceptance.mjs`、`p3_g_audit.mjs`。
- 记录：本报告、`P3_IMPLEMENTATION_PLAN.md`、`P3_PROGRESS.md`；`.gitignore` 仅增加本轮源码/记录精确可见例外，证据和服务副本保持本机忽略。

```powershell
node --experimental-strip-types --test tests/player-integration.test.mjs tests/playback-business.test.mjs tests/player-bridge.test.mjs tests/playback-history.test.mjs tests/playback-gateway-config.test.mjs tests/p3-process-ownership.test.mjs
node --experimental-strip-types tools/p3_g_acceptance.mjs
node tools/p3_g_audit.mjs .rc-runtime/p3-g/acceptance-8lxIuh
```

首条 33/33，第二条 62/62，第三条 2/2。GUI 工具可用 `--alist`、`--openlist` 定向执行，`--lifecycle-only` 只做环境与生命周期；需要本机现有安全凭据/服务/样本和空闲 CDP 19484 端口，不能将其误作无环境依赖的单元测试。

最终构建使用新唯一 overlay：`.rc-runtime/p3-g/build-1.0.13/main-test-config.json`，命令在 `src-tauri` 下执行 `cargo tauri build --debug --no-bundle --config D:/MyCinema/.rc-runtime/p3-g/build-1.0.13/main-test-config.json`，复用原 Cargo target；hook 自动生成唯一 Player 版本。源配置生产身份未覆盖。

| 本地产物 | 大小 | SHA-256 |
|---|---:|---|
| `.rc-runtime/p3-g/build-1.0.13/Lumora-P3-1.0.13.exe` | 22,410,752 | `9bcf9f1f57885829f2e05181694d5d1426666ef149220a94276810182fbe0ae6` |
| `.rc-runtime/player-integration/versions/0.0.7/lumora-player.exe` | 13,295,104 | `22d4426f8bab9cc18c4ff66695c2fc0d92468056bab4b11a624dfed4ddfd7b86` |

PE 版本、部署的修复 bridge 与源码 SHA-256、59 项 staged/相邻运行时文件均核对一致。构建日志 `build-1.0.13/build.log`；完整记录 `build-1.0.13/build-record.json`。中间 1.0.12 / Player 0.0.6 产物、旧 1.0.11 / 0.0.5 和全部早期证据保留；1.0.12 标记为编译成功但非最终真实服务验收版本。

## 剩余风险与后续边界

本轮没有剩余阻断 P3-G 的已知集成缺陷。原 OpenList 已失效的云盘登录未恢复；仅验收本报告的专用隔离账号/有效挂载，未覆盖用户所有 115/Quark/QuarkTV 账号和驱动。生产若使用原失效挂载，仍需恢复其登录。HTTP 错误在可信服务日志可区分，播放器端仍可能统一为 ENGINE_PLAYBACK_FAILED，不宣称精细 HTTP 错误分类已完成。

网络异常限本测试连接的中断/截断，没有关闭整机网卡，没有覆盖所有 WAN/DNS/TLS 故障；恢复策略是显式新 session，不是自动重连。未做本轮音频人工听验或完整 P1 重验，未测独立安装布局、签名、更新、卸载或面向用户发布。

可以进入下一阶段的安装与生产发布**验收**；不等于现在可直接发布。归档策略仍为 LOCAL ONLY，远端目标未配置，没有上传或远端下载核验。没有提交/推送 Git，没有删除旧产物。原 staged 项仍为 `.gitignore` 与 ADR-0035，原配置/账号/媒体/生产库未覆盖，原 AList 运行状态保留。服务副本及其私有数据仅留本机，不属于可分发测试包。
