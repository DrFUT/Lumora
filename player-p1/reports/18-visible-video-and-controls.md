# P1 可见视频修复、基础交互与最低稳定性审阅

日期：2026-10-26。**P1 = PARTIAL；本轮修复项可提交重新审阅；P3 未开始；正式分发 NOT CLEARED。** 本报告更新报告16中的当前缺口，原始失败报告、截图和测试目录全部保留。[证据及 SHA-256 索引](../evidence/manifests/p1-video-repair-20261026.json)。

## 结论和证据等级

| 项目 | 状态 | 本次证据与限定 |
|---|---|---|
| 本机 Tauri 窗口实际显示电影 | **PASS** | 修复后客户区截图含真实电影，用户回复“看到了，也听到”。不是以解码或 IPC 成功替代画面 |
| 基础控制面板 | **PASS** | 打开、播放、暂停、seek、音量、全屏/Esc、缩放、停止、新会话重开、关闭均通过真实 Win32 鼠标/键盘操作；前端事件 isTrusted=true |
| 前端 IPC → Rust → Core.control → libmpv | **PASS** | 命令结果、位置/音量回显、暂停位置稳定、恢复进度、旧会话拒绝，以及版本/动作/活动会话重复打开拒绝均有记录 |
| EventBridge → SQLite → 进程退出后读取/重放 | **PASS** | 每会话一次 started，work_id=101/media_file_id=202 隔离夹具关联；新会话独立记录，双重事件重放不增行，integrity_check=ok |
| 最低稳定性 | **PASS（下表范围）** | 正常关闭、显式停止/重开、缺失媒体、片尾 EOF、外部终止引擎、外部终止宿主；均核对自有 PID 退出和 SQLite |
| 声音实际输出 | **PASS（本次可听）** | 用户本轮确认听到；输出设备型号、声道布局和不同语言音轨正确性 NOT VERIFIED |
| 中文字幕画面可见 | **PASS（此样本默认中文轨）** | seek约608秒及缩放截图可读中文字幕。字幕切换后的画面对照、更多格式 NOT VERIFIED |
| HDR 实际显示 | **NOT VERIFIED** | 用户开启HDR；日志有PQ/BT.2020/d3d11va和swapchain色彩空间选择，但屏幕映射/实际输出元数据/显示效果未验收。GDI截图不能证明HDR或色彩准确性 |
| 真实远程资源在新交互布局中完整复验 | **NOT VERIFIED** | 旧AList鉴权/Range/远距离seek/错误/显式重开证据有效；本次聚焦本机可见视频，未把本地结果当作新远程UI验收 |
| 受限桌面WebView2启动 | **BLOCKED** | 本轮实测在可创建WebView2的普通用户桌面；受限上下文问题未宣称修复 |
| 正式分发 | **NOT CLEARED** | 见[报告17](17-distribution-obligations.md)，功能修复不关闭许可证、对应源码、NOTICE及运行时分发义务 |

“真实界面操作”由自动化通过系统鼠标/键盘完成，CDP只读取DOM位置和状态；负向IPC检查单独执行。它不是人工逐项操作通过。人工证据仅确认看到画面、听到声音；原话没有逐项确认字幕切换或HDR。

## 根因：可重复的遮挡实验

修复前以同一媒体、同一libmpv、同一解码器和同一目标HWND运行，仅临时隐藏直接子窗口 `WRY_WEBVIEW`：

1. [before.png](../evidence/local/video-layer-20261026T052438363/before.png)：只有WebView测试文字，没有电影。
2. [webview-hidden.png](../evidence/local/video-layer-20261026T052438363/webview-hidden.png)：电影及中文字幕出现。
3. [restored.png](../evidence/local/video-layer-20261026T052438363/restored.png)：恢复WebView后电影再次被遮挡。

[HWND与矩形记录](../evidence/local/video-layer-20261026T052438363/layer-result.json)显示，WRY和mpv为同一宿主下覆盖同一区域的子窗口。**该次“有声无画”由不透明的全窗口WebView遮住mpv视频窗口造成。** 这项可逆干预排除了该次故障为“完全没有解码/输出”或“无效目标HWND”的解释，不外推到所有驱动和设备。

修复后又发现第二个独立问题：Python/libmpv子进程DPI上下文与宿主不一致，在125%缩放下视频占据偏小区域并留灰。设置子进程Per-Monitor V2 DPI awareness后，记录为 `per_monitor_v2=true`，电影填入视频画布并保留正确黑边；缩放截图和子窗口矩形已核对。多显示器混合DPI迁移尚未验收。

## 修复实现与生命周期

宿主改为Tauri原生Window，先创建独立原生视频子窗口，再创建底部190逻辑像素高的WebView控制区；两区无重叠。libmpv `wid` 指向视频子窗口，缩放/全屏针对外层宿主；Resized/ScaleFactorChanged重新布局。重开时保留画布，先退出旧helper/bridge，再建立新会话与引擎实例。

交互链路为：HTML按钮/滑块 → Tauri IPC → Rust受限中继 → Node PlayerCore.control → 白名单管道 → libmpv。事件走原有Core/EventBridge/SQLite收据事务。Core、EventBridge及数据库收据实现未重构；进度为实时状态，不保存续播位置。UI约500ms查询，按session/epoch忽略旧返回；跳转后有焦点的滑块也继续随进度更新。当前打开按钮只打开本机预配置测试媒体，不是影视库入口或文件选择产品。

Rust管理helper和bridge，正常关闭先发shutdown并有界等待；私有Windows Job Object设置KILL_ON_JOB_CLOSE，宿主被强制终止时回收子进程。配置在spawn前解析，部分启动失败有资源收尾；但启动各失败分支尚未逐项故障注入。引擎断开时保存末次终态快照供UI查询，界面可显示错误并允许显式重开。每会话bridge结果及每helper PID的引擎结果单独保存，避免重开覆盖唯一证据。

## 测试环境与修复后画面

Windows x64普通用户桌面，Tauri 2.12.0 / WebView2，本机NVIDIA GeForce RTX 5070 Laptop GPU；日志确认HEVC使用d3d11va、D3D11视频输出及WASAPI音频。窗口初始客户区1600×900，缩放后约1082×673，全屏2560×1440。显示器型号与实际输出映射仍待核对。

本机真实《流浪地球2》MKV：3840×1608，时长10391.467秒，20,898,346,521 bytes；既有SHA-256为 `3b7c034ee9afcaad4e9d94f345e9b6b6184cd532b20d55e3a34271b51b47e347`。本轮沿用已核验样本，未重新读取20GB计算哈希。原始路径见本地样本清单，不含凭据。

- [修复后电影与中文字幕](../evidence/local/interactive-controls-20261026T061316-97a6d4/04-seek.png)
- [缩放后电影、字幕与32%音量](../evidence/local/interactive-controls-20261026T061316-97a6d4/07-resized.png)
- [全屏画面](../evidence/local/interactive-controls-20261026T055754-ec0c9f/05-fullscreen.png)：含系统桌面叠加通知，保留原图；截图仅证明可见内容，不证明HDR。
- [人工反馈原话与范围](../evidence/local/interactive-controls-20261026T055754-ec0c9f/human-observation.json)
- [最终UI回归](../evidence/local/interactive-controls-20261026T070024-2c2259/ui-driver-result.json)：包括聚焦滑块持续更新及IPC拒绝检查。

## 真实界面步骤和结果

在目标普通桌面，从 `D:\MyCinema\player-p1\` 执行 `python probes/run-interactive.py --case controls`。脚本在evidence/local创建唯一目录、配置固定样本和隔离DB，启动调试宿主和仅本机回环调试端口；通过Win32输入点击真实UI，CDP读状态/布局，关闭后重开SQLite并重放事件。运行时会占用鼠标焦点；同轮人工输入可能干扰自动化。

| 步骤/预期 | 实际 | 状态 |
|---|---|---|
| 打开后电影可见且位置推进 | 0.125→2.125秒，截图为不同电影帧；窗口句柄/画布/WRY矩形已记录 | PASS |
| 暂停后位置稳定，播放后推进 | 稳定等待1.2秒，误差阈值0.2秒；恢复后推进 | PASS |
| 真实进度条跳转并继续播放 | 跳至约607秒，截图约608秒；最终补测聚焦滑块值随引擎位置更新 | PASS |
| 音量调节和回显 | native click后引擎及UI均32%（点击轨道约35%处，滑块拇指宽度影响落点） | PASS |
| 全屏、Esc恢复、缩放 | 外层窗口进入全屏并恢复；视频与控制区保持分离，电影可见 | PASS |
| 停止后显式打开 | 旧会话stopped，新session从0开始；数据库各一次started/观看记录 | PASS |
| 关闭按钮 | trusted close记录，宿主0退出，正常helper/bridge均0且forced=false；PID核对无残留 | PASS |
| 旧session/非法版本/任意动作/活动中重复打开 | 请求被拒绝，新会话仍playing；这是IPC负向测试，不记作人工按钮操作 | PASS |

## 最低稳定性和持久化

| 场景与命令参数 | 实测目录 | 结果/边界 |
|---|---|---|
| controls：停止/重开、正常关闭 | [最终结果](../evidence/local/interactive-controls-20261026T070024-2c2259/host-result.json) | **PASS**；两会话、退出0、DB/重放/自有进程释放均通过 |
| missing：不存在本地媒体 | [结果](../evidence/local/interactive-missing-20261026T062102-23a519/host-result.json) | **PASS**；ENGINE_PLAYBACK_FAILED，0条历史，UI错误和关闭；不是HTTP404的新测试 |
| eof：真实进度条键盘End跳到片尾 | [结果](../evidence/local/interactive-eof-20261026T062504-85b2f1/host-result.json) | **PASS**；libmpv真实EOF→ended，1条历史；这是跳片尾测试，不是完整播放173分钟 |
| helper-crash：终止本次mpv PID | [结果](../evidence/local/interactive-helper-crash-20261026T062950-19daf1/host-result.json) | **PASS**；helper退出1，ENGINE_DISCONNECTED，UI错误，bridge/宿主正常退出，历史保留；非访问冲突复现 |
| host-kill：终止本次宿主PID | [结果](../evidence/local/interactive-host-kill-20261026T063333-3e59ae/host-result.json) | **PASS（故障预期）**；宿主退出1，两个自有子进程已退出，DB完整、已提交历史保留。没有伪造终态事件；不承诺强杀时事件完整送达 |

每个目录包含launch、setup/stdout/stderr、UI输入/状态、events.ndjson、events.db、database-audit和host-result；正常退出还包含engine-result及bridge-result。外部杀死引擎/宿主不要求不存在的finally结果文件。`database-audit.json`核对连续sequence、稳定媒体上下文、started最多一次、终态最后、历史与started逐一对应。收据事务保证数据库重放幂等；文件日志与数据库不是同一事务，断电/任意指令时刻强杀不承诺两者完全一致，也不承诺实时订阅exactly-once。

资源核验范围为本次宿主、Python/helper、Node/bridge PID；不是Windows所有WebView2/GPU共享进程扫描。正常运行检查libmpv destroyed=true；被强杀时依靠OS回收，不将其描述为执行过mpv_terminate_destroy。

9项单元/契约测试及5项集成测试 **PASS**，见[单元日志](../evidence/manifests/video-fix-unit-tests-20261026.txt)、[集成日志](../evidence/manifests/video-fix-integration-tests-20261026.txt)。稳定性场景基于recovery调试构建，之后仅修正UI滑块焦点更新并重跑controls；两个二进制哈希均在各launch及证据索引保留，不宣称所有场景重跑了最终二进制。

## 保留的失败与未解决事项

| 记录/事项 | 状态 | 处理/下一条件 |
|---|---|---|
| 旧有声无画 | FAIL（历史，已定位修复） | 原截图及隐藏/恢复实验保留；本轮通过新布局实测关闭该故障 |
| `interactive-controls-20261026T054759-f58fdb` | FAIL（历史） | 电影已可见但DPI留灰，volume等待超时；记录期间有额外pause/play输入，不能仅凭超时断定音量代码故障。之后DPI修复及串行控制通过 |
| `interactive-controls-20261026T055110-5e4624` | FAIL（历史） | 取前台窗口失败、超时强制结束，未打开媒体；观察器改为按PID和窗口标题找宿主，不再依赖MainWindowHandle猜测。原记录不足以倒推唯一失败原因 |
| `av-observation-20261026T053326449`、`...053525611` | NOT VERIFIED（历史） | 0帧捕获，不能作为可见修复证据；后续采用逐动作前台检查与客户区截图 |
| HDR/色彩准确性 | NOT VERIFIED | 固定目标显示器、映射活动输出、核实Advanced Color/swapchain实际输出/元数据并人工或设备验证；本轮画面不能据此承诺HDR |
| 字幕切换画面对照、多音轨语言/声道正确性 | NOT VERIFIED | 默认中文字幕可见已通过；需独立切换对照和听感确认。UI尚无字幕/音轨选择器 |
| 长时间播放、长网络停顿、多屏混合DPI、睡眠唤醒、设备丢失 | NOT VERIFIED | 集成前最低建议：目标媒体连续2小时，20次开关/切换循环，网络停顿超过超时阈值及1分钟恢复，跨屏/DPI与音频设备切换；先约定通过标准再执行 |
| 引擎/bridge启动失败每一分支、Job分配失败、引擎挂死 | NOT VERIFIED | 有代码收尾，尚未逐分支故障注入；本次外部终止不等于挂死/驱动崩溃 |
| 新UI真实远程全链复验 | NOT VERIFIED | 沿用安全DPAPI凭据和既有AList配置，另跑实际UI鉴权/seek/中断/显式重开；不以本地测试替代 |
| 生产接线、配置/UI安全收紧、运行时布局 | BLOCKED（待阶段授权与设计） | 当前调试CDP、CSP=null、unstable child-WebView API及Node/Python均属隔离harness选择；产品化前关闭调试端口、约束IPC/资源、确定adapter/runtime与能力策略 |

错误边界保持：既有真实401/404均映射ENGINE_PLAYBACK_FAILED，未在本轮宣称完成HTTP细分类。建议未来按可信传输元数据分为AUTH_REQUIRED/AUTH_FORBIDDEN、MEDIA_NOT_FOUND、NETWORK_TIMEOUT/INTERRUPTED、DECODER/VIDEO_OUTPUT_FAILED，同时保留脱敏底层诊断。当前恢复为**显式新会话从头重开**；无自动重连、无持久化进度恢复。

## 修改文件清单与范围

| 文件（均相对player-p1） | 修改用途 |
|---|---|
| `host/tauri-window/Cargo.toml`、`Cargo.lock` | child WebView所需unstable feature、serde_json直接依赖；版本保持0.0.1 |
| `host/tauri-window/src/main.rs` | 原生Window/child WebView创建、IPC、全屏/关闭、退出协调 |
| `host/tauri-window/src/video_surface.rs`（新增） | 独立视频画布、HWND校验、DPI/窗口尺寸布局 |
| `host/tauri-window/src/interactive.rs`（新增） | 受限命令中继、会话进程所有权、终态快照与退出 |
| `host/tauri-window/src/child_job.rs`（新增） | Windows私有Job生命周期保护 |
| `host/tauri-window/interactive-engine.py`（新增） | libmpv实时命令/事件、DPI、可控退出和每进程证据 |
| `host/tauri-window/interactive-bridge.mjs`（新增） | 对接原Core/EventBridge/SQLite、命令响应和每会话证据 |
| `host/tauri-window/mpv_event_helper.py` | 历史harness区分视频HWND与宿主HWND，保留旧脚本路径 |
| `host/tauri-window/ui/index.html`、`player.mjs`、`legacy-check.mjs` | 基础面板/实际IPC交互；原自动检查抽取为legacy模式 |
| `probes/diagnose-video-layer.ps1`、`observe-av.ps1` | 遮挡定位、前台截图观察；保留失败捕获 |
| `probes/run-interactive.py`、`interactive-ui-driver.mjs`、`native-ui-input.ps1`、`audit-interactive-db.mjs`（新增） | 可重现真实GUI、故障注入、自有进程释放和DB验收 |
| 本报告、README、总报告/索引及evidence | 原始证据、人工反馈、日志、截图、哈希与审阅状态 |

只在 `D:\MyCinema\player-p1\` 修改。Lumora主项目、PotPlayer、生产数据库、版本号均未修改；Core/EventBridge/收据源码哈希与收口审计一致。工作区已有无关修改保留，未reset/clean/提交。仅生成隔离0.0.1 debug exe，未打正式包、未上传归档、未删除旧文件；当前debug二进制与构建日志都有哈希，不能把相同实验版本号当作正式版本发布。

## 三份决策清单

**可进入主项目集成的条件**：可见视频、基本真实UI链路、最低稳定性和隔离记录闭环本轮PASS；主项目接线方案、生产DB/配置映射、正式引擎adapter/runtime边界、新UI真实远程回归和用户进入P3授权仍缺失（BLOCKED/NOT VERIFIED）。本报告仅供P1重新审阅，不自动进入P3。

**可延期但不得宣称支持的能力**：HDR实际显示、字幕/多音轨完整UI及格式兼容、自动重连、自动续播、多屏/设备切换广泛兼容均NOT VERIFIED。长时播放/网络停顿/重复开关建议作为集成前最低回归补齐，不能因短时测试延期后仍宣称全面稳定。

**正式分发前必须关闭的阻塞**：实际libmpv/FFmpeg许可模式及全部链接依赖、精确对应源码/补丁/构建配方、许可证全文/NOTICE、Tauri及新目标feature依赖清单、Node/Python保留与否、WebView2/VC运行时条款和干净机依赖验证、调试入口关闭与发布安全配置。详见报告17；整体 **NOT CLEARED**。
