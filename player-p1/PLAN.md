# Lumora Player P1 实施计划（先行提交）

**当前阶段状态：COMPLETED。** 收尾日期：2026-11-01（Asia/Shanghai）。用户已明确决定 P1 完成，正式完成总结与遗留事项归档见[报告31](reports/31-p1-completion-summary-20261101.md)。

本计划保留原始目标、实施顺序与历次记录供追溯；下列历史门槛和 PARTIAL/BLOCKED 表述不是当前阶段状态。音频冻结、不支持 Range 场景、P1-D 部分证据边界及其他未验证事项按用户收尾决策归为已知限制或后续改进，不再作为 P1 待完成任务，也不改写为 PASS。P1 不再自动安排开发或验收；P3 未启动、未授权，正式分发仍 NOT CLEARED，均待独立决策。

日期：2026-10-24。范围：隔离播放器原型和真实验收，不替换 PotPlayer、不集成主项目、不修改无关功能。

## 目标与硬边界

P1 的目标是得到一个可重复测试的最小播放器闭环：真实 Windows 视频窗口、播放/暂停/seek、声音、全屏、缩放、退出；真实媒体上下文绑定；`started` 事件驱动的一期观看记录；关闭后读取；重复事件去重；真实 WebDAV/OpenList 验证；Lumora/AI 契约能力验证。

硬边界如下：

- 主项目仍使用 PotPlayer。P1 只通过隔离 harness 或独立 Tauri 原型运行。
- 不新增或修改 `src-tauri` 命令、生产迁移、前端播放入口、应用版本和正式构建配置。
- 不把 `progress` 自动转换成续播持久化；一期正式事实仍是 `work_id`、`media_file_id`、`played_at`。
- AI 只验证白名单能力和契约，不接模型、网络代理或任意系统命令。
- HDR、硬件解码、字幕、多音轨在有真实证据前均保持 `unknown/not verified`。

## 目录结构与用途

```text
player-p1/
├─ PLAN.md                         本文件，阶段门槛和实施顺序
├─ README.md                       隔离规则
├─ contracts/                      从 P0 契约导入的 v1 验证与兼容测试
│  ├─ protocol.mjs                 纯数据校验、session、event cursor
│  └─ protocol.test.mjs             去重、排序、版本和命令边界
├─ core/                           播放状态机和 session 管理（P1 新代码）
│  ├─ state-machine.mjs
│  ├─ session.mjs
│  └─ errors.mjs
├─ engine/
│  ├─ libmpv/                      libmpv C API/动态加载适配器
│  └─ fake/                        不访问系统的确定性测试引擎
├─ host/                           Windows 窗口 harness（独立运行）
│  ├─ tauri-window/                仅 P1 实验 Tauri 外壳
│  └─ native-window/               HWND、DPI、全屏、关闭探针
├─ events/                         单一序列分配和快照/resync
├─ integration/                    Lumora 适配器和隔离数据库端口
├─ ai/                             只读能力和受控命令 facade
├─ probes/                         真实本地/真实 WebDAV/OpenList 运行器
├─ tests/                          单元、契约、集成、故障注入和手工步骤
└─ evidence/
   ├─ manifests/                   非敏感环境、版本、哈希和测试元数据
   └─ local/                       本地路径/日志/截图，默认不入 Git
```

P1 允许从 `player-p0/contracts` 复制纯契约代码，但不复制 Lumora 数据访问或 PotPlayer 逻辑。`core`、`engine`、`events`、`integration` 只能通过接口通信。

## 模块边界

| 模块 | 允许依赖 | 禁止依赖 | P1 产物 |
|---|---|---|---|
| UI/window host | Core facade、窗口平台适配 | 数据库、AI、mpv 原始 API | 视频窗口操作日志/截图 |
| Player Core | Engine Adapter、Event Service、Integration Port | Tauri invoke、SQLite SQL、PotPlayer | 状态机转移和 session 测试 |
| libmpv Adapter | libmpv C API、窗口句柄 | Lumora 表、AI、任意 shell | 真实窗口控制与能力快照 |
| Event Service | Core snapshot/context | 引擎私有事件直接外发 | event_id/sequence/去重日志 |
| Lumora Integration | 明确 HistoryPort/ContextPort | 直接操作 UI/引擎 | 隔离真实数据库闭环 |
| AI facade | Capability/Command/Subscription port | 任意系统命令、任意 mpv 属性 | 能力/错误/版本兼容测试 |

## 原计划实施顺序与门槛（历史留档）

以下保留原定标准；2026-11-01 的阶段完成决策及已接受限制以报告31为准，不据此自动重开 P1。

### P1-A：真实窗口集成

1. 复制 P0 已核验的 x64 libmpv 依赖到隔离 `deps/`，记录来源和 SHA-256。
2. 先实现 `native-window` harness：启动/创建 HWND、libmpv `wid` 或 render context、最小消息循环。
3. 再接独立 Tauri window；UI 只向 Core 发命令。
4. 用真实视频完成播放、暂停、seek、音量、全屏、缩放、退出，并分别记录“libmpv headless PASS”和“Tauri window PASS”。

P1-A 通过条件：视频画面真实可见、声音设备有输出、暂停/恢复和随机 seek 可观察、全屏/缩放不丢窗口、关闭无残留进程/句柄；日志包含窗口尺寸、session 和错误码。

### P1-B：最小历史闭环

1. Lumora 适配器在隔离数据库中创建/读取已存在的 `work_id/media_file_id`。
2. 只有引擎确认首个真实播放状态后发 `started`，Integration 记录 `played_at`。
3. 重复 `started`（同 event_id、同 session 或重放）不得重复插入；不同 session 可以形成不同观看事件。
4. 关闭播放器后重新打开数据库，按 `work_id + media_file_id` 读取历史；不写自动续播位置。

P1-B 通过条件：数据库记录与事件上下文一一对应、关闭/重开可读、重复事件结果可预测、事务失败可回滚。

### P1-C：真实 WebDAV/OpenList

前置条件：用户提供不含密码的服务地址、source/library 标识，并在本机安全配置凭据。测试步骤必须记录 HTTP 状态、Range、Content-Range、seek 时间、断流和恢复结果，日志脱敏。

通过条件：真实鉴权成功；首次播放和随机 seek 成功；主动断流产生可识别错误并释放 session/gateway；错误凭据、404、Range 不支持、服务端断开均不崩溃或伪报成功。

### P1-D：契约与能力

1. 固定 `schemaVersion=1`、`session_id`、`event_id`、单调 `sequence`。
2. 验证状态查询、能力查询、字幕/音轨查询、播放/暂停/停止/seek/音量白名单。
3. 验证重复、乱序、缺号、旧 session、未知版本、未知字段和不安全错误数据。
4. 验证 AI facade 不能传递 URI 凭据、文件绝对路径或任意引擎命令。

### 2026-10-31 进度收口（历史记录）

最新有效视觉结论：[报告30](reports/30-visual-acceptance-pass-20261031.md)及 `evidence/manifests/p1-visual-pass-20261031.json`。同一 602.708 秒帧的 sid=1 英文、sid=2 中文、禁用字幕三图已实际审阅 PASS；本次 helper 可控断线清空后显式重开的视频/中文字幕真实可见 PASS。报告28/29保留前台失败历史。本轮未重跑全量/长时测试；P1 仍 PARTIAL，音频继续冻结，自发崩溃/原生可信输入等缺口见报告30。

最终视觉授权执行结果：[报告29](reports/29-final-visual-acceptance-20261031.md)及 `evidence/manifests/p1-final-visual-20261031.json`。取得一张身份/前台/遮挡门槛通过的 600 秒电影截图，但没有可见字幕；sid=2 采集因前台丢失被拒绝。只读定位共同字幕候选时间 602.7 秒后，新隔离运行等待手动前台 5 分钟仍未满足门槛，在播放前退出。字幕画面对照、恢复后视频可见性分别保持 **BLOCKED / NOT VERIFIED**；本轮未执行故障注入，P1 仍 PARTIAL，音频冻结。

视觉收尾最新记录：[报告28](reports/28-visual-closeout-20261031.md)。指定构建哈希复核一致；目标窗口普通前台激活返回 false，已在打开媒体前停止，未产生截图、未再次注入故障。字幕画面和恢复可见性仍 `BLOCKED / NOT VERIFIED`，既有代码/GUI 状态成果不变，P1 保持 PARTIAL。最新索引：`evidence/manifests/p1-visual-closeout-20261031.json`。

- [x] 音轨/字幕控制及 UI 一致性：真实多轨 GUI 中 sid=1/2/null、aid=2/1、列表一致性、无效类型/ID 拒绝均通过；无字幕媒体列表为空且控件禁用。只有 `sub+null` 表达禁用字幕。
- [x] 可控引擎断线恢复：核实本次 helper 身份后终止，真实 GUI 进入 ENGINE_DISCONNECTED、清空引擎/UI 轨道，显式重开后加载 8 条轨道且 sid=2 可选择；正常停止保持 stopped，独立于 error。
- [x] 恢复隔离：旧 control 回调、延迟 open 失败、等待事件监听器的旧 playing 通知、延迟 close 均不能污染新 session；25/25 Node、6/6 Python、4/4 Rust 通过。
- [x] 旧历史测试修复：原始 launch exact-event 重放/冲突由 SQLite 保证；旧参数和 P1 playing 信封明确拒绝，P1 Core 保持隔离投影，不重标时间来源、不接入主项目。
- [x] 字幕画面与恢复后可见画面：报告30限定范围 PASS；同一 602.708 秒英文/中文/关闭字幕画面对照通过，受控断线显式重开后电影画面与中文字幕重新可见。全部目标窗口前台/遮挡/身份门槛通过，旧失败图仍保留且不用于本次验收。
- 已知限制（已归档，非 P1 待办）：自发崩溃、该批次原生可信输入和人工听感的未验证边界保留；断线证据是可控故障注入，不冒充自发故障。原始状态见[报告27](reports/27-real-tracks-and-engine-recovery-20261031.md)，收尾归类见[报告31](reports/31-p1-completion-summary-20261101.md)。
- 音频原始验收状态继续 `BLOCKED / NOT VERIFIED`，冻结并归入后续改进，不阻塞 P1 的 COMPLETED 决策；P3 集成和正式分发仍待独立决策。

## 测试方案

| 层级 | 真实对象 | 结果证据 | 失败时处理 |
|---|---|---|---|
| 契约单测 | fake engine + JSON | TAP/JUnit、事件序列 | 不进入窗口测试 |
| Core 集成 | fake engine + fake history | 状态/事务日志 | 修正状态机后重跑 |
| libmpv 原生 | Windows x64、真实文件 | mpv event/property 日志 | 标记引擎通过、窗口未通过 |
| Tauri window | Windows Tauri harness、真实文件 | 截图、窗口尺寸、进程/句柄、人工步骤 | 不触碰主项目 |
| 远程流 | 真实 WebDAV/OpenList | 脱敏 HTTP/Range/seek/断流日志 | 记录服务端限制 |
| 历史闭环 | 隔离真实 SQLite 副本 | SQL 查询前后快照、重开结果 | 事务回滚、保留失败证据 |
| 回归 | 主项目既有 PotPlayer tests | 原测试输出 | P1 不修改主项目 |

## P1 原交付标准（留档）

必须同时提交：实施日志、环境清单、每项测试步骤和结果、失败/未验证清单、已知限制、依赖哈希和契约测试输出。任何“窗口看起来打开”“进程启动”“URL 生成”都不能替代真实视频/声音/事件/数据库闭环证据。

正式构建、版本递增、发布归档和 P3 集成不属于本阶段；若范围发生变化，另行记录版本和归档计划。
