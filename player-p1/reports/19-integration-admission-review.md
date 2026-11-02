# P1 定向集成准入审查

审查日期：2026-10-27（Asia/Shanghai）。**P1 = PARTIAL，正式复审待用户决定；P3 未获授权、未开始；正式分发 NOT CLEARED。**

**建议：认可本机可见视频、基础控制通路及列明的最小闭环验证成果；暂不建议将当前harness直接接入主项目。先关闭下文G1–G6准入条件，再由用户决定是否授权P3。** HDR、完整字幕/音轨和实际AI功能可以另排；窗口恢复、记录失败处理与真实远程基本链路属于基础可靠性，不应以高级能力延期为由省略。

本轮只审查现有实现、复核原始截图/日志及哈希，并新增本报告和独立审查索引。未修改播放器运行代码、旧报告、旧索引或原始证据，未启动新的播放/故障注入，未重新编译。所有新增文件在 `D:\MyCinema\player-p1\`；未改Lumora、PotPlayer、生产数据库、版本，无正式包、上传归档或清理。历史测试PASS仍限于其运行时间、二进制、媒体、设备与步骤，不能理解成本轮重新测试。

审查证据：[本轮审查索引](../evidence/manifests/p1-admission-review-verified-20261027.json)；[上轮修复索引](../evidence/manifests/p1-video-repair-20261026.json)；[修复报告18](18-visible-video-and-controls.md)。本轮索引区分“原文件完整性PASS”和“功能准入尚有BLOCKED”，前者不代替后者。

## 1. 遮挡根因与修复前后证据

| 证据 | 实际内容 | 状态与含义 |
|---|---|---|
| [修复前before](../evidence/local/video-layer-20261026T052438363/before.png) | 满屏WebView测试文字，无电影 | **FAIL（历史）**：当时可见视频失败，IPC文字PASS不证明电影可见 |
| [仅隐藏WRY子窗口](../evidence/local/video-layer-20261026T052438363/webview-hidden.png) | 相同引擎、解码器、媒体和目标HWND下，电影及中文PGS字幕出现 | **PASS（定位实验）**：说明该次libmpv已有可呈现内容 |
| [恢复WRY子窗口](../evidence/local/video-layer-20261026T052438363/restored.png) | 电影再次被WebView遮住 | **PASS（定位实验）**：可逆干预证实全区域不透明WebView遮挡，非单凭截图猜测 |
| [原始窗口树](../evidence/local/video-layer-20261026T052438363/layer-result.json) | WRY与mpv在同一父窗口下覆盖同一区域 | **PASS（记录）**：支持层级/重叠根因；不证明所有无画面故障均同源 |
| [修复后电影与字幕](../evidence/local/interactive-controls-20261026T061316-97a6d4/04-seek.png) | 电影与控制面板同时可见 | **PASS（此样本画面）** |
| [最终构建缩放画面](../evidence/local/interactive-controls-20261026T070024-2c2259/07-resized.png) | 电影、中文字幕与控制区同时可见，音量32% | **PASS（该尺寸/DPI）** |
| [人工观察原话](../evidence/local/interactive-controls-20261026T055754-ec0c9f/human-observation.json) | 用户回复“看到了，也听到” | **PASS（电影可见、声音可听）**；未逐项确认HDR、声道、字幕/音轨切换或每个按钮 |

首轮修复后还有DPI上下文不一致导致的留灰，见 `interactive-controls-20261026T054759-f58fdb`。之后helper在创建libmpv视频窗口前调用Per-Monitor V2设置；后续结果记录成功，修复后图片不再是偏小视频加灰底。只有本机当前DPI证据，跨显示器/混合DPI仍NOT VERIFIED。

历史失败目录完整保留：上述DPI/音量等待超时；`interactive-controls-20261026T055110-5e4624`取前台窗口超时；`video-layer-20261026T052326134`初次捕获失败；两份 `av-observation-20261026T053326449` / `...053525611` 为0帧捕获，仍NOT VERIFIED。后续PASS不回填这些目录。旧报告16、旧manifests也保留当时结论。

## 2. 实际窗口实现与生命周期

实现依据：[main.rs](../host/tauri-window/src/main.rs)、[video_surface.rs](../host/tauri-window/src/video_surface.rs)、[interactive.rs](../host/tauri-window/src/interactive.rs)、[helper](../host/tauri-window/interactive-engine.py)、[私有Job](../host/tauri-window/src/child_job.rs)。本轮源码哈希均与修复索引一致。

| 阶段 | 当前代码的实际行为 | 证据等级、缺口 |
|---|---|---|
| 创建顺序 | RunEvent::Ready创建外层Window，1280×720逻辑尺寸、最小800×480；先创建WS_CHILD/WS_VISIBLE的STATIC视频画布，再add_child创建controls WebView，最后layout。前端加载后用户点击打开才启动helper | **PASS（既有正常建窗实测）**。不是先hidden建立全部子窗口再show；初始硬编码子窗口尺寸到最终layout之间可能短暂变化，首帧无闪烁未测 |
| 视频目标与窗口关系 | helper的 `wid` 指向STATIC画布；外层宿主句柄另传。画布和WebView同属外层窗口，mpv为画布内的子窗口。宿主及画布设置裁剪兄弟/子窗口样式 | **PASS（现有窗口树与电影截图）**。IsWindow只检查句柄有效，不检查class/parent/generation；没有多窗口映射或原生窗口重建后重新绑定机制 |
| 显示与布局 | 视频在上方，controls占底部约190逻辑像素×scale factor；以物理像素SetWindowPos和WebView.set_bounds设置矩形，分区无重叠 | **PASS（当前截图和矩形）**。修复不靠隐藏WebView，也不依赖透明WebView叠加；没有产品级浮层/菜单遮挡兼容承诺 |
| 整窗隐藏/恢复 | 应用没有显式hide/show命令或对应恢复状态机；原生子窗口通常随父窗口有效可见性变化。helper循环仅看IsWindow，不以IsWindowVisible暂停；隐藏不等于停播/停音 | **NOT VERIFIED（修复后整窗实播）**。根因实验只隐藏旧WRY，不是此测试；OS通常行为不能记PASS |
| 尺寸变化 | 监听Resized及ScaleFactorChanged重新layout；零宽/高时直接返回，保留原布局。非零尺寸按当前scale重新分区 | **PASS（一次约1100×720外层缩放）**；最小尺寸反复拖拽、最大化、快速resize、多屏DPI及设备丢失NOT VERIFIED |
| 全屏/退出 | 前端通过p1_fullscreen切换外层Tauri Window；WebView接到Escape时退出，尺寸事件重新分区。前端fullscreen布尔值来自命令返回，不是独立OS订阅 | **PASS（按钮进入、WebView焦点下Escape退出与截图）**；视频区域获得焦点后Escape、外部改变全屏、最小化后全屏恢复NOT VERIFIED。不是所有焦点状态下的快捷键保证 |
| 最小化/恢复 | 没有最小化专门处理；若收到零尺寸Resized则跳过；若恢复产生非零尺寸事件则重新布局。helper不因最小化自动pause，是否降载由下层行为决定 | **NOT VERIFIED**：没有最小化输入、IsIconic与恢复后电影帧记录。原输入工具每次Foreground调用ShowWindow(SW_RESTORE)，不能将其当成有意最小化/恢复验收 |
| 播放、暂停与重开 | 暂停/恢复保持同一画布；终态允许open，先shutdown旧会话helper/bridge，再创建新会话和引擎实例。画布不重建 | **PASS（两会话实测）**；并发打开/关闭、连续20次循环、窗口销毁后重建NOT VERIFIED |
| 正常关闭 | 按钮p1_close→Window.close→单窗口宿主退出，在RunEvent::Exit收尾；helper可因画布失效或shutdown退出，finally调用mpv_terminate_destroy；每个child等待约3秒后kill兜底 | **PASS（原PID/退出日志及destroyed记录）**。收尾挂在整个App的Exit，不是播放器窗口的CloseRequested/Destroyed；未来主App仍运行时关播放器窗口，不能直接假设走相同路径 |
| 异常关闭 | 当前交互模式helper/bridge加入私有KILL_ON_JOB_CLOSE Job；宿主被终止时OS关闭Job句柄，回收其进程。无强杀时finally执行保证 | **PASS（指定helper/host外部终止）**；bridge单独退出、引擎挂死、驱动崩溃、启动与Job分配失败分支NOT VERIFIED。旧legacy模式不使用该交互Job，不能外推 |

创建失败只记setup日志并return，可能留下不完整宿主；layout返回错误在调用点被 `let _=`忽略，缺少对用户可见的错误与失败后禁播策略。画布句柄存于App级单个AtomicIsize，适用于当前单窗口harness；与主App共存、多播放器窗口、native子窗口销毁后重建均需明确所有权。以上为代码核对结论，不是新增失败实测。

## 3. 基础控制、业务记录和最低稳定性的准确范围

### 控制面板与真实控制通路

面板含打开、播放、暂停、停止、位置/时长与seek滑块、音量、全屏和关闭，以及opening/playing/paused/terminal/error反馈。只打开环境中预配置的测试媒体；无影视库入口、通用媒体选择、字幕/音轨选择器、完整快捷键/无障碍和产品设置。

媒体控制走 `UI → p1_control → Rust白名单中继 → Node Core.control → helper白名单命令 → libmpv`；全屏和关闭属于外层窗口命令，直接走Tauri，不声称经过Core。UI每约500ms查询状态，不是前端订阅事件流。session/epoch防护能忽略旧会话返回，但UI snapshot不携带/比较完整event sequence；并发命令、超时后迟到响应和高速操作顺序未完整验收。事件独立经过Core/EventBridge/收据事务。

| 验证层 | 通过内容 | 不应外推的内容 |
|---|---|---|
| 单元/契约 | 历史9项PASS；状态、会话、资源释放及v1协议等 | 本轮没有重跑；不等于画面、真实设备或所有错误分支通过 |
| 集成 | 历史5项PASS；临时DB、跨进程收据去重、IPC重放并发、Lumora schema适配测试 | 不等于当前GUI写入生产schema或生产DB接线完成 |
| 真实前端IPC | 真实invoke、引擎响应、旧session拒绝、v2/任意exec/活动中重复open拒绝 | 不等于AI能力描述已完整或跨版本迁移兼容；queryCapabilities目前与查询snapshot共用分支，无完整能力协商结果 |
| 可见实际UI操作 | Win32鼠标/键盘，浏览器isTrusted=true；暂停位置稳定、恢复推进、seek、32%音量回显、全屏/Esc、缩放、停止/新session重开、关闭 | 自动化操作；非用户逐按钮验收。CDP读DOM/状态，负向IPC单独执行。捕获成功本身不等于图片含视频，本轮另作图像复核 |
| 人工观察 | 用户看到电影、听到声音 | 无逐项按钮确认、音频声道/设备型号或HDR确认 |

### 观看记录闭环与幂等范围

交互GUI实际写 `p1_event_receipt` / `p1_watch_history` 隔离表。started收据与历史在同一SQLite事务中提交，work_id、media_file_id、played_at按真实播放事件保存；session_id为隔离收据/每会话唯一键，不是扩大正式一期历史业务字段。进度事件实时可用，不做自动续播或持久化进度恢复。

**重要边界：** GUI的history.recordStarted为no-op，实际记录由onEvent→EventBridge→EventReceiptStore完成；它没有在该链路中调用LumoraHistoryPort。GUI夹具101/202在收据表上核对相同ID，不存在生产媒体表外键验证。另一个历史集成测试在临时库使用真实schema/服务接口，但该port仅传workId/episodeId/posSec/durSec，未传指定media_file_id或event.played_at；其#seen去重为内存Set。故“生产适配可准确记录任意选定媒体文件、时间且跨进程去重”**NOT VERIFIED**，不得从收据表事务PASS推定。

已验证同event_id重复、不同session、同session顺序/冲突拒绝、进程重开后读取与数据库完整性。约束为 `(event_id)` 唯一、`(session_id,sequence)` 唯一、每session历史一次；同event_id不同内容拒绝，顺序缺口拒绝，终态后新事件拒绝。它不对重复控制request_id提供持久幂等，Rust只拒绝同时在途的重复ID；也不是所有同session新event_id均自动合并。

数据库COMMIT后才写events.ndjson/发送状态，二者不是同一事务；断电/任意时点强杀可能只有数据库记录而无文件行或通知。EventBridge订阅也非exactly-once。未承诺自动补发/事务outbox。当前跨进程收据去重证据不等于LumoraHistoryPort或跨系统幂等已实现。

### 回归证据汇总（既有2026-10-26实测，本轮复核）

| 场景 | 既有结果、覆盖 | 未覆盖/限制 |
|---|---|---|
| [最终controls](../evidence/local/interactive-controls-20261026T070024-2c2259/host-result.json) | **PASS**；22项driver检查；59个事件、2条历史；宿主0退出，进程释放与重放/DB审核PASS | 实际事件窗口约17.7秒，非长稳；包含截图/IPC等不同检查，不是22种独立用户能力 |
| [较早recovery构建controls](../evidence/local/interactive-controls-20261026T061316-97a6d4/host-result.json) | **PASS**；54事件、2条历史，正常stop/reopen/close | 与最终构建不同哈希，不能改写成最终构建重跑 |
| [missing](../evidence/local/interactive-missing-20261026T062102-23a519/host-result.json) | **PASS**；本地缺失资源→error，2事件、0历史，UI错误、关闭回收 | 不是新UI真实HTTP404；不是损坏文件/解码失败矩阵 |
| [eof](../evidence/local/interactive-eof-20261026T062504-85b2f1/host-result.json) | **PASS**；跳片尾收到libmpv真实ended，18事件、1历史 | 非173分钟完整播放 |
| [helper-crash](../evidence/local/interactive-helper-crash-20261026T062950-19daf1/host-result.json) | **PASS**；只杀本次helper，ENGINE_DISCONNECTED，14事件、1历史；host正常关闭 | helper退出1为注入预期，不是访问冲突或引擎挂死复现；未测试bridge单独死亡 |
| [host-kill](../evidence/local/interactive-host-kill-20261026T063333-3e59ae/host-result.json) | **PASS（故障预期）**；host退出1、子进程回收，13事件、1历史仍可读 | 无ended/stopped/error末事件，符合强杀不承诺终态；非任意指令/断电时点恢复保证 |

资源审核只覆盖此次宿主、helper及bridge PID，不涵盖所有共享WebView2/GPU进程；正常destroyed=true与强杀后OS回收是两类证据。fault场景使用recovery构建，最终构建仅改进度条焦点刷新并重跑controls；原launch中的二进制hash均保留。9/5项测试日志也是历史记录；本轮没有新增功能PASS。

## 4. 审查发现与集成前关闭条件

以下是审查建议的技术准入门槛，不是既有AGENTS.md额外审批规则。本轮只记录条件，不修复或扩展功能，也不自行进入P3。

| ID | 当前状态与依据 | 集成前需要的动作及关闭标准 |
|---|---|---|
| G1 窗口恢复/窗口级所有权 | **BLOCKED（准入缺证）**。修复后整窗hide/show、minimize/restore、视频焦点Esc及主App继续运行时关播放器窗口均NOT VERIFIED；App级AtomicIsize和RunEvent::Exit收尾见main/video_surface | 先在隔离区验证播放及暂停两态的隐藏/恢复、最小化/恢复、全屏往返，至少各3次；记录HWND父子关系、有效可见性、IsIconic、恢复后不同电影帧/位置与声音策略、控制区无重叠。定义单窗口或多窗口限制；为主App仍存活的窗口关闭提供窗口级资源所有权方案并隔离验证。原生重建若不支持须明确拒绝/报错，不能复用陈旧HWND |
| G2 失败可观测性与中继退出 | **BLOCKED（实现缺口）**。main忽略layout错误；interactive.rs bridge reader EOF只改terminal/cache和pending，没有主动shutdown helper；interactive-bridge通知catch仅failed=true，写库/日志失败不保证及时传到UI | 后续在隔离区修复/定案：初始化或布局失败明确阻止误报成功，bridge单独死亡后引擎按策略停止并回收，记录失败可感知且不声称历史已保存；故障注入验证bridge退出、DB写失败/锁超时、记录日志写失败及helper挂死/有界关闭。以上尚未实测，不能称已发生资源泄漏或已有故障PASS |
| G3 业务边界与记录适配 | **BLOCKED（适配未定案）**。隔离GUI收据闭环PASS，LumoraHistoryPort路径、指定media_file_id/played_at与跨进程幂等不是该GUI闭环 | 确认Lumora请求/context/媒体URI对应关系、正式一期3字段映射、去重责任与事务边界，以及重复调用/主次媒体/episode行为；用隔离真实schema夹具验证。不得直接对生产DB试写；不擅自新增生产迁移或续播字段 |
| G4 新UI真实远程闭环 | **BLOCKED（准入缺证）**。新UI远程复验仍NOT VERIFIED；报告15的旧AList传输证据不替代新控制链 | 使用本机安全配置，真实鉴权与4K视频可见、真实界面seek/Range、测试连接中断→可见error→显式新session重开、401/404；核对事件/媒体context/DB。密码令牌不进入源码/报告/普通日志/命令行。实际服务端到期若仍无可控测试身份，继续单列NOT VERIFIED |
| G5 最低持续与重复稳定性 | **BLOCKED（准入缺证）**。长时间运行、长网络停顿均NOT VERIFIED；helper的commands/runtime_samples及bridge accepted、UI interactions持续累积 | 建议最低2小时真实连续播放、20次open/stop/close或重开循环、真实远程停顿超过5秒与约60秒后显式恢复。记录CPU/RAM/GPU趋势、句柄/PID、事件与DB、画面恢复；先为证据数组/日志设有界保留或解释可接受增长，不能只靠短时无崩溃 |
| G6 接线/运行时/安全与许可路线 | **BLOCKED（方案与准入待定）**。隔离harness读取player-p0契约/DLL、依赖环境路径/Node/Python；CSP=null、全局invoke、测试CDP端口、unstable child-WebView尚未形成产品边界 | 先形成可审阅的接线/配置和引擎运行布局方案，明确迁移/保留测试工具方式、宿主/窗口授权、命令来源/白名单、调试入口关闭、固定依赖及许可兼容路线。不得将当前环境变量路径或任意远程页面作为生产入口；P3实际接线仍须用户另行授权 |

G2与G3尤其不能以“播放成功”“某条SQL存在”替代：记录失败时能否反馈、事件桥失效时谁停止引擎、GUI是否准确关联用户选定媒体，决定了闭环能否可靠嵌入主App。代码差距已确认；对应异常的真实用户影响仍需故障实测，因此表中没有虚造新的FAIL运行记录。

## 5. 可延期能力与必须保持的NOT VERIFIED

| 能力 | 当前状态 | 可延期条件/限制 |
|---|---|---|
| HDR实际显示 | **NOT VERIFIED** | 默认SDR基础范围可先讨论；先明确输出策略。引擎PQ/BT.2020、HDR开关或swapchain选择不能当HDR验收；色彩准确性也未验收 |
| 完整字幕/音轨切换 | **NOT VERIFIED** | 默认中文字幕画面PASS保留；当前无选轨UI，旧sid/aid变化不证明切换画面/语言/声道。若降为基础可选能力，必须明确不承诺完整切换 |
| 新UI真实远程复验 | **NOT VERIFIED** | Lumora若保留远程播放为基础目标，则按G4作为集成阻塞；不能借“高级能力延期”略过。只有用户明确缩减接线范围后才可另议延期 |
| 长时间运行 | **NOT VERIFIED** | 按G5列为最低可靠性缺证；不建议直接延期后声称可稳定集成 |
| 自动重连/自动续播 | **NOT VERIFIED（未实现）** | 可延期；现有恢复仅显式新session从头重开，不保存进度恢复 |
| 具体AI/Jarvis功能/供应商 | **NOT VERIFIED（未开发）** | 可延期；继续保留受控、版本化接口，不给任意系统命令通路。v2拒绝仅证明当前版本边界，不等于协议升级全兼容 |
| 广泛格式、多屏、睡眠唤醒/设备切换 | **NOT VERIFIED** | 可分阶段扩展；当前只承诺已验本机/样本/窗口步骤。基础隐藏/最小化恢复仍需G1先补 |

旧401/404泛化为ENGINE_PLAYBACK_FAILED的说明继续保留；错误细分类可随后按可信传输状态增加AUTH_REQUIRED/FORBIDDEN、NOT_FOUND、NETWORK_TIMEOUT/INTERRUPTED和解码/输出类。当前retryable字段不是自动重连承诺。

## 6. 正式分发剩余义务（独立门禁）

**NOT CLEARED保持。** [报告17](17-distribution-obligations.md)的47个PE直接import、一次运行模块快照、旧Cargo缓存材料均不是完整最终依赖清单。此修复启用了Tauri unstable child-WebView，目标feature graph须按当前锁文件/实际运行布局复核。以下无需在本轮打包或上传即可明确；实际关闭情况没有新增PASS。

| 义务 | 当前材料/缺失 | 状态与关闭要求 |
|---|---|---|
| 实际许可模式与组合兼容 | shinchiro libmpv来源/版本/DLL hash已记录；mpv/FFmpeg实际构建选项、GPL/LGPL版本及外链库许可尚未完整锁定 | **NOT CLEARED**：确认精确构建模式与链接组合；排除未经允许nonfree组合，确认与Lumora最终组合兼容。独立进程/FFI/DLL名称不自动豁免 |
| 完整依赖/SBOM | Cargo.lock含跨平台/构建项；PE只看动态import，不含静态链接或所有LoadLibrary；Node/Python是否保留未定 | **NOT CLEARED**：最终Windows目标/feature过滤，组件版本、来源、hash、许可证、实际静态/动态链接、运行前置条件全部对应到物料 |
| 许可证全文和NOTICE | 已有部分Tauri/Wry/Tao及mpv/FFmpeg说明，存在许可正文获取/覆盖缺口；尚无最终THIRD-PARTY-NOTICES | **NOT CLEARED**：按实际所选许可保留版权、全文、适用Apache NOTICE/修改说明及各依赖额外署名；元数据声明不代替正文，NOTICE不代替对应源码 |
| 对应源码与重链接义务 | 运行时短提交号和上游网页不能映射全部实际DLL/链接依赖 | **NOT CLEARED**：精确完整提交、补丁、构建脚本/选项/工具链、各实际链接库源码；按具体GPL/LGPL版本和交付方式履行源码获取、必要的替换/重链接与权利保留。提供可核验的二进制→源码映射 |
| 运行时分发方案 | WebView2 Evergreen/Fixed、VC/UCRT、Vulkan loader/驱动、Node/Python以及libmpv摆放/更新未定 | **NOT CLEARED**：确定随附与前置安装边界、各Microsoft/PSF/Node等适用条款和通知、来源/架构/更新策略；不得复制本机System32或实验解释器当产品依赖；最终需干净机验证 |
| 格式/地域相关权利 | HEVC、HDR/Dolby功能观察不代表分发权利已获授权 | **NOT CLEARED**：按实际交付主体、地域、用途及所选组件确认义务，不借本次播放PASS放行 |

选择许可/运行时路线及兼容性属于G6的集成前设计条件；完整源码/NOTICE发行物、干净机分发核验属于正式分发门禁。不得混淆为“现在必须发布才能审查”，也不得把可在后续准备的物料称为已经清除。

## 7. 准入建议与交付

**已满足（PASS，限既有证据）：** 遮挡根因可重复定位；本机Tauri实际电影和默认中文字幕可见；声音人工可听；基础真实UI控制和媒体Core通路；隔离SQLite三字段业务记录及收据幂等；列明的正常/故障退出最小回归；历史失败完整保留。

**可延期：** HDR、完整字幕/音轨产品能力、自动重连/续播、具体AI功能及更广设备/格式矩阵；延期必须缩小对外能力描述。新UI真实远程和最低长稳虽继续NOT VERIFIED，按现有目标建议列入G4/G5，不默认延期。

**集成前阻塞：** G1窗口恢复/窗口级生命周期，G2失败可观测性与事件桥失效处理，G3精确媒体/历史适配，G4新UI真实远程，G5最低持续与重复稳定性，G6接线/运行时/安全及许可路线。每项都有待关闭标准；当前没有“自动准入”。用户可以在复审时调整范围，但本轮不假定该决定。

本轮只新增报告、只读审查脚本及独立manifest。旧20份源码、6份报告、242份证据的sha256复核结果及六组运行统计见本轮审查索引；它们没有被覆盖。**保持P1=PARTIAL，提交本报告供正式复审，等待用户决定下一步；未经明确授权不执行P3。**

审查工具初次运行把尚未写出的索引自身链接记为缺失，产生[初次审查FAIL索引](../evidence/manifests/p1-admission-review-20261027.json)。其源码/报告/证据哈希差异均为空；修正自引用检查时序后生成独立verified索引，原记录保留。该工具失败不是新的播放或文件篡改结果。
