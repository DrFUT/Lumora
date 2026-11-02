# P1 定向准入补证结果

日期：2026-10-27（Asia/Shanghai）。**P1 = PARTIAL；未授权、未开始 P3；正式分发 NOT CLEARED。** 本轮范围仅 `D:\MyCinema\player-p1\`，没有修改 Lumora 主项目、PotPlayer或生产数据库；未递增版本、打正式包、上传或清理旧文件。此前历史失败及本轮失败均保留。

测试前固定方案见[报告20](20-targeted-verification-plan.md)。方案把本轮长稳基线定为单一真实4K会话连续1800秒，并明确不替代报告19提出的2小时测试。所有GUI操作均串行运行；其它测试只运行不触碰GUI的隔离Node契约测试。

## 结果

| 项目 | 状态 | 实测结果及范围 |
|---|---|---|
| 最小化/恢复、隐藏/显示 | **PASS（测试覆盖范围）** | 最新成功窗口回归 `interactive-lifecycle-20261027T071820-d205d2`：播放、暂停各3轮最小化与隐藏/恢复；检查IsIconic、可见性、同一HWND、视频/controls子窗口矩形和状态；恢复截图中能看到电影画面。暂停位置稳定，播放位置推进。该证据为自动化原生窗口操作和画面截图，不是跨显示器或混合DPI验证。 |
| 改变尺寸、全屏、控制和再次打开 | **PASS（测试覆盖范围）** | 同一lifecycle运行覆盖三个窗口尺寸、按钮全屏和Escape、seek、音量、stop后以新session重开和关闭；视频区域/控件矩形分离。此前已见电影且用户确认声音可听。本轮未重新取得用户人工声音确认。全屏时视频焦点Escape、外部最大化、系统休眠唤醒仍 **NOT VERIFIED**。 |
| 20次真实会话循环 | **PASS** | `interactive-cycles-20261027T131654-822889`：真实窗口打开并开始播放20次，每轮停止；20个不同session，started/终止事件及精确历史逐轮核对，重放去重、SQLite完整性与FK、正常关闭后宿主/helper/bridge PID释放均PASS。截图保留第1、10、20轮。未覆盖20轮中每次销毁并重新创建宿主窗口或并发窗口。 |
| 本地缺失媒体错误 | **PASS（边界覆盖）** | `interactive-missing-20261027T132349-242937`：真实前端打开不存在的隔离本地URI，显示 `ENGINE_PLAYBACK_FAILED`，无started历史，正常关闭并回收进程。损坏文件、解码初始化失败、磁盘满未测。 |
| 历史数据库写失败 | **PASS（错误边界）** | `interactive-history-failure-20261027T132602-31ae56`：隔离SQLite触发器拒绝 `play_history` insert；IPC/UI返回 `HISTORY_WRITE_FAILED`，started及历史记录事务回滚，DB integrity与进程释放PASS。未注入锁超时/磁盘满。 |
| 桥接进程异常退出 | **PASS（故障注入范围）** | `interactive-bridge-crash-20261027T133216-d15c0d`：只终止本次bridge PID；真实UI显示 `BRIDGE_DISCONNECTED`，引擎随之停止，宿主关闭，helper/bridge回收。非bridge挂起或无响应的测试。 |
| 事件日志写失败 | **PASS（失败已显式暴露）** | `interactive-journal-failure-20261027T133719-357d24`：在started SQLite事务提交后让journal路径写入失败；UI显示 `EVENT_JOURNAL_FAILED`，engine停止且进程释放。**此场景 `play_history` 已成功提交**（work101/media202/played_at原值），receipt也已提交；普通events.ndjson缺少该事件，不能当作所有事件同一原子事务。没有伪称历史回滚。 |
| 精确历史映射/幂等 | **PASS（隔离原型）；主项目适配 BLOCKED** | 新测试 `tests/exact-history-projection.test.mjs` 基于Lumora实际迁移schema新建隔离库：选中非primary media202且work101，按事件原始秒级 `played_at` 写 `play_history.started_at`；progress不写入位置字段；同event_id跨重新打开store为duplicate；同session同映射重复started只保留一行；played_at冲突和上下文冲突拒绝且不增加receipt/history。`p1_history_projection` 只存隔离技术session映射。旧Lumora IPC/`LumoraHistoryPort`尚未携带用户选中media_file_id与原始played_at的生产跨进程契约，故不得声称生产历史已接线。TV episode夹具仍未验。 |
| 新UI真实WebDAV/AList | **PASS（列出的实测场景）；总体仍 PARTIAL** | `remote-acceptance-2026-10-27T13-39-44-448Z/result.json`：真实AList v3.63.0、DPAPI本机凭据、真实2,592,204,942字节4K媒体。上游起始/中段/尾部Range分别返回206及正确Content-Range；新Tauri UI/IPC→Rust→引擎→bridge/isolated SQLite正常播放；运行真实断流、恢复新session、无效凭据401、资源不存在404，所有列出的scenario核对通过。远程运行没有新的人眼/耳朵确认截图；声音、远程字幕可见性因此 **NOT VERIFIED**。服务端真实账号吊销/过期 **NOT VERIFIED**，本轮401为传输层错误凭据注入；显式重开是唯一恢复策略，不承诺自动重连。 |
| 30分钟真实持续播放 | **FAIL（基线未通过）；最终1800秒 NOT VERIFIED** | `interactive-soak-20261027T134326-a4d147`：成功显示真实4K画面并开始播放，最初约232秒的23个10秒采样点均为playing且位置连续推进，累计自有进程RSS约428–434MB、handles约1199–1209。其后CDP `Runtime.evaluate`超过8秒超时，driver失败清理主动点关闭，事件流记录stopped/user，Tauri退出码0，helper/bridge资源释放及DB审计通过。证据不能确定是CDP通道/测试前端失联还是渲染线程短时卡顿；不能归因引擎崩溃，也不满足1800秒连续验收。此前失败运行完整保留：`interactive-soak-20261027T063003-749fab`（与并行窗口交互冲突）、`interactive-soak-20261027T130123-27ad3f`（未启动）、`interactive-soak-20261027T130340-e25b64`（输入位置检查失败）。两小时运行未执行，仍 **NOT VERIFIED**。 |
| 单元/集成契约回归 | **PASS** | `node --test tests/*.test.mjs`：11/11通过，含新精确历史测试；测试临时文件均位于隔离 `evidence/local`。不替代长稳、目标界面人工听音或生产SQLite接线。 |

## 错误与恢复边界

实际已测错误：本地资源不存在和真实AList 401/404当前仍被libmpv/Core合并报告为 `ENGINE_PLAYBACK_FAILED`；日志、桥接断开和history失败有独立错误码。建议未来在可信传输适配器层分类 `AUTH_REQUIRED`、`FORBIDDEN`、`NOT_FOUND`、`NETWORK_INTERRUPTED`、`NETWORK_TIMEOUT`、`DECODE_FAILED`、`VIDEO_OUTPUT_FAILED`、`HISTORY_WRITE_FAILED`、`EVENT_JOURNAL_FAILED`，避免从libmpv文本推测HTTP身份。实际恢复策略是关闭/终止失败会话并由用户显式开新session；不自动重连、不保存恢复位置、不续播。

## 修改文件

- 新增 `tests/exact-history-projection.test.mjs`，对隔离真实Lumora迁移schema的映射、重复、冲突和事务边界做可复现测试。
- `probes/native-ui-input.ps1` 在本轮没有净修改：曾短暂尝试光标读回校验，但Windows pointer acceleration/DPI坐标不兼容，造成 `CURSOR_MOVED_BEFORE_CLICK` 测试工具误失败；已撤销该实验。对应失败目录保留，不列为播放器故障。
- 依据既有P1实现和本轮证据新增本报告及证据索引；运行时代码未因本轮功能审查而改动。

## 准入清单

**已满足（限隔离证据）：** 本机可见4K视频与基础真实窗口交互；当前harness生命周期中的最小化/恢复、隐藏/恢复、尺寸变化、全屏、关闭后新session；20次停止重开；所列bridge/history/journal错误边界；真实AList新UI控制链路所列HTTP场景；隔离精确三字段历史投影。

**可延期：** HDR实际显示、完整字幕/音轨切换、自动重连、续播、实际AI/Jarvis功能。延期不表示能力已实现；保持 **NOT VERIFIED**。

**集成前阻塞：** 30分钟实播基线失败，1800秒长稳必须另行通过；新UI远程尚缺人工画面/声音复验；精确历史生产IPC映射未定；长网络停顿/bridge挂起、重复打开窗口而非会话、窗口销毁/主App保持运行的资源所有权，以及跨DPI/显示器仍未验证。按报告19 G1-G6条件逐项审阅，当前准入建议仍为暂不直接集成。

**正式分发：NOT CLEARED。** 许可模式与GPL/LGPL链接组合、完整Windows目标依赖/SBOM、许可证全文及NOTICE、每个DLL对应的源码/补丁/构建脚本和重链接义务、WebView2/VC/UCRT/Node/Python/Vulkan/libmpv运行时分发方案与干净机核验仍未关闭。功能测试及证据哈希不解除这些义务。

所有结论范围、失败和下一步记录在[证据索引21](../evidence/manifests/p1-admission-targeted-results-20261027.json)。**等待用户正式复审，未宣布P1完成，不执行P3。**
