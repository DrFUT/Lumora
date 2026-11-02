# P1 长稳诊断、精确历史与目标远程UI补证

日期：2026-10-28（Asia/Shanghai）。**P1=PARTIAL，P3未开始，正式分发NOT CLEARED。** 范围仅player-p1新增/修改探针、隔离数据库、报告和证据；未编译或修改运行时代码，未改Lumora/PotPlayer/生产数据库、版本、正式包或归档，未清理旧文件。主项目已有未提交修改未触碰。

本文是报告21/22的后续更正及新证据，不回填旧PASS、不覆盖旧FAIL。固定复测方案见[22a协议](22a-native-soak-fixed-protocol-20261028.md)及[可见性协议24](24-visible-soak-fixed-protocol.md)，生产字段准入草案见[精确历史文档](../integration/EXACT-HISTORY-ADMISSION.md)。初始运行和hash索引见 `evidence/manifests/p1-diagnostic-followup-20261028.json`（保留不覆盖）；本轮最终索引另行生成。

## 1. 旧232秒运行的诊断与更正

只读诊断：[结构化原始时间线](../evidence/local/soak-diagnosis-20261028T041804/result.json)、[Application事件查询](../evidence/local/soak-diagnosis-20261028T041804/windows-application-events.json)。原始目录 `interactive-soak-20261027T134326-a4d147` 完整保留。

| 证据层 | 实际观测 | 结论 |
|---|---|---|
| 原生窗口/进程 | 23个采样点，每点窗口visible、非iconic、mpv子窗存在；宿主/helper/bridge仍在，RSS约378–421MiB、handles1197–1218 | **PASS（采样点可观测）**，不证明采样间每帧都正常 |
| Core/EventBridge进度 | 位置619.167→841.125秒；日志继续到844.75秒，无error/ended先行 | 没有独立证据证明引擎在宿主退出前冻结或报错 |
| helper最终记录 | file_loaded=true、d3d11va历史快照、last position844.875、destroyed=true，无error_code/end_file错误 | 正常收尾有证据；不是GPU/全程呈现保证 |
| 生命周期 | FILETIME换算后的Exit时间在最后采样后3.609373秒；按旧driver采样后sleep10秒的逻辑，下一次CDP采样应晚于此Exit | 窗口先退出后CDP超时是可能解释；没有逐条CDP请求/超时精确时间戳，不能确定全部因果 |
| 关闭动作 | driver observations中没有native_click=close，frontend interactions没有close | **撤回旧报告“CDP超时后驱动主动关闭”的确定说法**；旧代码有catch cleanup分支不代表该分支实际成功关闭 |
| Windows日志 | 以正确UTC区间查询Application，返回NoMatchingEventsFound | **NOT VERIFIED（无可用崩溃记录）**；不能据此证明没有崩溃 |

结论：旧运行仍 **FAIL**，1800秒未验；宿主退出发起者 **NOT VERIFIED**。现有证据不支持断言libmpv先崩溃，也不支持断言driver先关闭。前次总报告对因果和RSS稳定范围描述过强，本报告予以更正。

后续只读复核见[original-exit-review](../evidence/local/original-exit-review-2026-10-28T05-40-41-361Z/result.json)：原始哈希一致，最后采样后3.609秒发生host Exit，`stopped/user`与Exit相差0.024秒，下一次10秒采样下界晚于Exit；没有WM_CLOSE调用者、CDP逐请求时间戳或有效自动退出截止值。因此退出发起者继续 **NOT VERIFIED**。用户在后续可见性失败后说明“刚才有操作”，只描述后续复测会话，不能回溯为旧运行调用者证据。

## 2. 独立观测复测方法与失败保留

复测只在启动阶段CDP打开当前controls UI及调用真实seek IPC，之后保存cdp-detached并关闭socket。启动是脚本/IPC，不计为可信鼠标操作验收。观测阶段每10秒使用Win32窗口/三个自有PID指标及真实progress journal，8秒原生通道超时，位置按1倍播放差分校验，开始/每5分钟/结束无前台激活截图；清理前记录observer-cleanup的UTC时间和原因。收据/数据库/进程退出最终由其它进程核对。

运行中没有修改播放器UI或禁用用户输入。新增鼠标低级hook仅把命中本次宿主的按钮/滚轮事件写入证据，含OS注入标记，不记键盘，不阻止输入。observer自身资源不计入播放器3进程总量，WebView2共享/GPU进程也未纳入；GPU负载继续NOT VERIFIED。journal进度是helper→Core结果，**不是独立活体mpv API**；helper最终尾部快照只提供结束阶段核对。

保留的失败：

| 运行 | 状态 | 原因 |
|---|---|---|
| interactive-native-soak-20261027T144016-ada8a6 | **FAIL** | 初版探针启动目标前台限制，未进入长稳；宿主超时被终止，资源回收 |
| interactive-native-soak-20261027T144341-6d3c99 | **FAIL** | 初版探针在DOM就绪前点open，TypeError；无媒体开始 |
| interactive-native-soak-20261027T144713-773987 | **FAIL** | 31秒出现位置倒退/多次trusted seek，未达到连续播放条件；来源未归因 |
| interactive-native-soak-20261028T041406-9e95cd | **FAIL** | 197秒位置从795.708跳到4964.625；frontend记录两次trusted seek；此次CDP已断开，观测探针不发seek。cleanup时间/原因已保存，宿主/子进程正常退出、SQLite/replay通过 |

完整复测目录：[interactive-native-soak-20261028T042241-629be6](../evidence/local/interactive-native-soak-20261028T042241-629be6/host-result.json)。[独立复核](../evidence/local/interactive-native-soak-20261028T042241-629be6/independent-summary.json)与原始driver结果一致：**PASS（1800秒运行观测范围）**，不是完整视觉长稳PASS。

| 指标 | 原始结果与范围 |
|---|---|
| 时长/样本 | 1803.8679731秒，174点；最大采样间隔10.562643秒；CDP启动后断开，不参与计时观测 |
| 播放进度 | 618.75→2411.25秒，1倍速推进；最大progress间隔0.763秒；无观测期间terminal |
| 自有三进程资源 | RSS 162127872–450912256 bytes（约154.6–430.0MiB）；末两个5分钟RSS中位数差−7086080 bytes；handles1167–1193，末段中位数差0 |
| 收尾 | 2026-10-28T04:52:50.014Z按计划WM_CLOSE，host退出0；helper/bridge退出、engine destroyed、SQLite integrity与精确投影PASS |
| 持久化/重复 | 5781收据；双重重放11562次重复被识别；历史恰好1条，work101/media202/played_at1793161363（隔离夹具） |
| 输入观测 | 只针对播放器的鼠标观察器记录0次按钮/滚轮事件；不能据此归因历史trusted输入来源 |

原始[采样](../evidence/local/interactive-native-soak-20261028T042241-629be6/native-soak-samples.ndjson)、[关闭原因](../evidence/local/interactive-native-soak-20261028T042241-629be6/observer-cleanup.json)、[CDP断开标记](../evidence/local/interactive-native-soak-20261028T042241-629be6/cdp-detached.json)、[精确数据库审核](../evidence/local/interactive-native-soak-20261028T042241-629be6/database-audit.json)均保留。

**视觉限制：NOT VERIFIED。** 开始和5分钟截图实际包含遮挡目标窗口的其它前台应用，不能当作电影画面证据。无前台激活的屏幕复制及IsWindowVisible不能证明窗口未遮挡，更不能证明连续帧呈现；[visual-review](../evidence/local/interactive-native-soak-20261028T042241-629be6/visual-review.json)明确将完整视觉目标保留PARTIAL。其余时点抓取成功也不自动升级为画面验收。遮挡桌面图仅本机保留，不作为交付中的电影示例。单独一次远程可见画面验收不回填本次30分钟视觉覆盖。若准入要求连续可见视频，仍需专用空闲显示会话、无覆盖窗口和独立画面/人工观察的固定复测。

本次自有宿主及观察器均已停止，见[最终进程核对](../evidence/local/followup-baseline-20261028/final-observed-process-release.json)。两小时/设备切换/睡眠与网络长停顿均继续NOT VERIFIED。

## 3. 生产IPC精确历史映射

[真实Service隔离实测](../evidence/local/production-history-audit-2026-10-28T04-16-26-890Z/result.json)使用未修改的生产 `handle` / `getPlaybackFile` / `recordPlaySession`，所有写入明确指定新 `player-p1/evidence/local/.../events.db`。另起Node进程复现重复事件。不是生产Tauri command实测。

| 要求 | 实际结果 | 准入状态 |
|---|---|---|
| work_id | context101转换movie:101，Service重新查work，最终仍101 | **PASS（此夹具）** |
| 指定media_file_id | context选非主202，Service按primary选成10202 | **BLOCKED**：精确性不满足 |
| 原始played_at | 测试固定1700000123，生产写成当前1793160987 | **BLOCKED**：旧port不传、Service重新生时 |
| 同进程同event | LumoraHistoryPort内存Set拦截第二次调用 | **PASS（内存范围）** |
| 跨进程同event/session | 新进程再次接受，历史两行、play_count2 | **BLOCKED**：无持久幂等 |
| 额外传精确字段 | 直接Service测试额外media/time/event/session未被使用，仍primary/当前时间/追加 | **BLOCKED**；Rust签名更不包含这些字段，不能靠多传字段解决 |
| 失败原子性 | 注入history trigger失败→internal；history/state/count与前值相同，position99未提交 | **PASS（事务边界）**；错误尚无专用存储分类 |

测试检查为PASS表示缺口成功复现，不是生产接口满足精确映射。旧单一primary、同秒、同port历史测试不能证明上述能力。P1 exact投影已在真实schema夹具证明三字段，但没有生产授权/DB生命周期接线、完整episode夹具或production最近观看同步验收。

后续候选方案：独立版本化recordStarted port，以可信媒体解析结果绑定context/URI，保留原played_at；receipt/hash与历史在同事务中做持久去重、session冲突拒绝，不重新选primary。不增加续播字段；是否/如何同步production playback_state与最近观看需另行定案。契约草案未实现，不改现有生产命令。

## 4. 真实远程目标UI

**更正证据归属：** 报告21/22引用 `remote-acceptance-2026-10-27T13-39-44-448Z` 走的是 `run-tauri-bridge.py` / legacy-check，而不是当前interactive controls。它可证明真实AList鉴权、Range、引擎、旧前端IPC和故障场景，**不能证明新控制面板可见远程视频**。历史原始PASS不删除，但原报告范围陈述撤回。

当前interactive远程结果：**PASS（本次短时真实远程画面、声音与脚本控制链路）**。运行入口明确为 `run-interactive.py --case remote-observation`；凭据仅DPAPI内存读取。[真实上游与运行结果](../evidence/local/interactive-remote-observation-2026-10-28T04-59-05-287Z/result.json)、[当前UI宿主结果](../evidence/local/interactive-remote-observation-20261028T045907-29b967/host-result.json)、[用户确认原话](../evidence/local/interactive-remote-observation-2026-10-28T04-59-05-287Z/human-observation.json)分别保存，不改写运行结束时仍为PENDING的原始自动化字段。

| 验收层级 | 结果与证据边界 |
|---|---|
| 真实上游 | 本机真实AList，Basic鉴权，2592204942字节《魔方小姐》4K样本；首段与seek请求上游206，随机seek请求bytes=932369285-；转发真实上游字节，不以模拟Range替代 |
| 引擎 | 3840×1608，d3d11va/gpu/wasapi运行记录；这些参数本身不证明可见画面或可听声音 |
| 当前目标UI | remote-visible-start.png人工核查可见电影与Lumora控制区，进度37:28/107:00；不是旧legacy-check截图 |
| 用户实际观察 | 用户答复“看到电影，也听到声音”：本次当前UI真实远程视频可见和声音可听 **PASS**；未由此确认HDR、可切换字幕或音轨 |
| 控制通路 | 脚本DOM事件→真实前端处理→Tauri IPC→Rust/helper→Core/EventBridge→SQLite：open、35% seek、45秒观察、pause/resume、stop、close完成；**不计为可信原生鼠标操作验收**，也不覆盖本次未操作的音量/全屏 |
| 记录/关闭 | 204收据、408重放重复，精确历史1条work8/media13/played_at1793163550；host退出0，自有helper/bridge退出，数据库审核和资源释放PASS |

本机配置source/library4/4仅是此测试标识；隔离schema种子901仍为夹具，不能把4/4称为生产媒体目录关联验收。真实远程媒体地址经安全转发取流；审计中部分请求aborted_or_failed可由seek/stop主动取消产生，不单独等同网络故障。

首次新UI远程尝试[原始FAIL](../evidence/local/interactive-remote-observation-2026-10-28T04-55-14-366Z/result.json)保留：原生open未可靠送达，playing超时，没有实际引擎媒体请求；预取上游206不算播放成功。之后只调整该探针分支为脚本DOM启动/控制，运行时代码未修改；成功运行不覆盖首次失败。此次不重新宣称全部原生输入稳定。

专用可失效账号未提供，服务端凭据吊销 **BLOCKED / NOT VERIFIED**；不操作管理员身份，不把错误Basic凭据401当服务端吊销。

## 5. 不变边界和下一步

HDR实际显示、完整字幕/音轨切换、自动重连、续播、实际AI功能均 **NOT VERIFIED**。现有恢复仅显式新session。分发 **NOT CLEARED**：实际GPL/LGPL组合、完整目标SBOM/链接清单、许可证与NOTICE、对应源码/补丁/构建配方及重链接义务、运行时布局/干净机验证仍按[报告17](17-distribution-obligations.md)未关闭。

| 最终审阅项 | 状态 | 准入含义/缺失条件 |
|---|---|---|
| 1800秒独立运行观测、精确隔离历史、收尾释放 | **PASS** | 仅上述自有进程/窗口/Core事件范围；不覆盖共享GPU资源及连续视觉 |
| 新UI真实AList可见视频/声音 | **PASS** | 截图与用户原话相互补充，控制使用脚本DOM，不新增原生鼠标验收结论 |
| 历史232秒/早期复测/首次远程启动 | **FAIL** | 原始失败保留；旧退出发起者仍NOT VERIFIED，不能宣称根因已修复 |
| 精确生产IPC历史接线 | **BLOCKED** | 非primary媒体、原played_at、跨进程持久去重均有可复现缺口；须版本化端口、可信context绑定、失败事务/冲突方案审阅后再在隔离环境验证 |
| 30分钟连续可见呈现 | **PASS（限定范围）** | 新的空闲桌面 1Hz/1800秒无遮挡复测已通过；不覆盖逐帧、HDR、音频或更长时间稳定性，见本节最终运行 |
| 窗口销毁后主App仍存活的所有权/运行布局 | **NOT VERIFIED** | 当前独立宿主关闭即退出；多窗口主App所有权尚无集成实现与验收，不能直接搬入主项目 |
| 服务端凭据吊销 | **BLOCKED / NOT VERIFIED** | 需专用可失效测试身份；未操作管理员凭据 |
| 长网络停顿/两小时运行/睡眠与设备切换 | **NOT VERIFIED** | 尚无相应持续与故障证据；至少网络停顿终止/释放与窗口所有权策略应在集成前定案 |
| 正式分发 | **NOT CLEARED** | 许可证模式、完整依赖清单、NOTICE、对应源码和运行时分发仍待关闭，与功能测试独立 |

准入建议：已满足隔离环境真实远程可见/可听、基本脚本控制链路、精确隔离记录、1800秒运行观测、1Hz连续可见性及计划关闭释放的限定证据条件。当前仍不建议直接接入主项目：生产精确历史缺口必须解决，窗口/引擎所有权必须定案；网络长停顿、睡眠/设备切换和更长时间运行仍需按后续门槛补验。HDR、完整字幕/音轨切换、自动重连、续播、实际AI可延期，不作已支持承诺。P1仍PARTIAL，等待正式复审，不自行进入P3。

## 6. 修改清单与证据完整性

本轮仅修改/新增测试探针与文档：`probes/diagnose-soak-timeline.py`、`native-soak-driver.mjs`、`observe-player-mouse.py`、`native-ui-input.ps1`、`run-interactive.py`、`interactive-ui-driver.mjs`、`interactive-remote-observation.mjs`、`production-history-audit.mjs`、`summarize-native-soak.mjs`、`index-diagnostic-followup.mjs`、`index-visible-soak-20261028.mjs`；报告22/22a/23、README最新指针、`integration/EXACT-HISTORY-ADMISSION.md`及对应隔离证据。播放器Core、前端运行时、Rust宿主、helper、已有debug二进制与DLL均未修改或重编译。

已有[针对性单元/集成验证日志](../evidence/manifests/diagnostic-unit-integration-20261028.txt)11/11通过，不代替真实长稳、画面或生产接线验收。[最终证据索引](../evidence/manifests/p1-diagnostic-followup-20261028.json)登记新报告/探针、成功与失败运行、原始证据hash及25个选定运行时/生产文件与本轮采样基线的比较。hash只证明所列文件身份，基线并非本项目最初快照，也不是整个主项目完整无变化证明。未读取/输出凭据；索引不遍历安全配置或WebView用户配置目录。无版本递增、正式构建、上传、归档或清理。

## 7. 本轮定向补证（2026-10-28）

### 精确历史映射：PASS（隔离验证）/生产接线 BLOCKED

[precise-history-restart-2026-10-28T05-36-36-750Z](../evidence/local/precise-history-restart-2026-10-28T05-36-36-750Z/result.json)使用未修改的生产扫描、媒体解析、剧集归属和播放定位代码，并在独立进程、独立 `exact.db` 中运行。全部检查通过：扫描同一 `(source_id,rel_path)` 返回稳定 ID；解析会跟随当前 primary，但现有 `play_resolve` 不返回 `media_file_id`；显式 episode 不回退到其他作品/集；原始 `played_at=1700000123` 保留；新进程重放为 duplicate；相同 session 的一致事件只保留一条历史，event 内容冲突、session 映射冲突和 context 冲突拒绝；事务失败回滚；提交后进程强制终止再重试为 duplicate；4 个并发进程只有一个 accepted；不产生续播状态。`legacy_gap_preserved=true` 证明旧 `playback_update` 仍会重新选择 primary 并以接收当前时刻写历史。

该 PASS 只表示隔离适配和现有生产 Repository/Service 限制已被实测。生产 Rust/Tauri 精确端口未实现、未运行；真实 catalog/library 授权绑定、正式迁移位置和跨系统通知 exactly-once 仍未验证，所以生产精确映射继续 **BLOCKED**。

### 30 分钟连续可见画面：进行中；前次失败保留

[固定方案24](24-visible-soak-fixed-protocol-20261028.md)规定1Hz视频网格命中、遮挡负向校准、画面灰度签名、窗口状态和1800秒/Core/SQLite联合标准。此前新探针尝试目录 `interactive-native-soak-20261028T052231-803951`（Python运行时/策略阻塞）、`...T052517-5d7fae`（初始遮挡）、`...T052652-2ff08b`（初始遮挡）、`...T052819-46bd4c`（用户随后说明当时有桌面操作；第13秒隐藏/最小化，FAIL）均保留，不计时长PASS。第13秒前的 `00000.jpg` 与 `00012.jpg` 已人工核查为实际电影画面和中文字幕，但短时可见不改变整段FAIL。

当前新的空闲桌面复测目录由 `evidence/local/visible-soak-current-20261028.pointer` 指向，启动后会独立保存 `visible-ready.json`、1Hz `visible-samples.ndjson`、原始帧及窗口/进程证据；运行完成后将追加结果和视觉核查。当前不能提前宣称PASS。

### 2026-10-28 空闲桌面 30 分钟连续可见性复测

最终运行目录为 [interactive-native-soak-20261028T054359-794332](../evidence/local/interactive-native-soak-20261028T054359-794332)。用户在运行前确认桌面可保持空闲；运行期间未记录播放器专属鼠标操作或遮挡。独立 Win32 观察器与原生宿主均按计划结束，未由 CDP 状态通道计时或主动关闭。

| 检查项 | 结果 | 证据与边界 |
|---|---|---|
| 连续可见采样 | **PASS（限定范围）** | `visible-result.json`：1811 个 1Hz 样本，1811.004 秒，最大间隔 1.018474 秒，失败数组为空 |
| 窗口/视频归属 | **PASS（限定范围）** | 每点均为目标 Tauri 根窗口与 mpv 子窗，`occlusions=[]`，窗口未隐藏、未最小化、未 DWM cloaked；校准见 `visible-calibration.json` |
| 画面证据 | **PASS（代表性复核）** | `visible-frames/00000.jpg`、`00300.jpg`、`00600.jpg`、`00900.jpg`、`01200.jpg`、`01500.jpg`、`01800.jpg`、`01810.jpg` 均为电影画面；起始、中段、结束帧可见实际画面和中文字幕。原始 1811 帧全部保留 |
| 播放推进/引擎 | **PASS（限定范围）** | `native-soak-result.json`：1810.347 秒、175 个原生状态样本、无失败；位置在 `native-soak-live.json` 持续推进 |
| 计划关闭与释放 | **PASS** | `host-result.json`：host/helper/bridge exit code 0，`resource_release_status=PASS`，隔离数据库审计 PASS；`observer-cleanup.json` 原因 `planned_completion` |
| 音频、HDR、逐帧呈现 | **NOT VERIFIED** | 本运行未建立听感、显示器 HDR 输出或逐帧无撕裂证据；不由可见性采样推断 |

这次运行将此前“30 分钟连续可见画面 NOT VERIFIED”收窄为上述 1Hz、无遮挡、窗口归属和代表性画面复核范围的 **PASS**。它不覆盖逐帧渲染质量、HDR 实际显示、长于 30 分钟运行、睡眠/设备切换、长网络停顿、自动重连，也不改变生产 IPC 精确映射 **BLOCKED**、旧 232 秒退出发起者 **NOT VERIFIED**、正式分发 **NOT CLEARED**。此前所有失败目录和原始哈希继续保留。
