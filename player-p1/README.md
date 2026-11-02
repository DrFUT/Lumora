# Lumora Player P1 隔离实现区

**P1 阶段状态：COMPLETED。** 2026-11-01（Asia/Shanghai）按用户明确决策正式收尾。当前完成总结、证据入口及已知限制统一见[报告31：Lumora Player P1 完成总结](reports/31-p1-completion-summary-20261101.md)。

已完成本地播放及控制、全屏/缩放/退出、精确媒体身份与播放历史事务闭环、真实 WebDAV/OpenList 播放、音轨/字幕列表与选择同步、英文/中文/关闭字幕的真实画面对照、受控断线状态清理与显式重开画面恢复、30 分钟持续可见播放，以及版本/session/事件序号/命令边界契约。各能力仍以对应验收记录的构建、样本与场景范围为限；P1 隔离实现不等同于主项目集成或跨系统 exactly-once。

音频冻结、不支持 Range、P1-D 部分能力查询/安全输出证据、音轨听感、自发崩溃及 HDR/Dolby Vision 等限制已归档；未验证事项不标 PASS，也不再列为 P1 未完成任务。P1 不再自动安排开发或验收。**P3 未启动、未授权；正式分发 NOT CLEARED**，分别等待单独决策。

P1 在独立目录验证可接入 Lumora 的播放器闭环。它不会替换当前 PotPlayer 链路，不注册新的主项目 IPC，不修改 Lumora 无关功能，也不写主项目生产数据库。

目录约定、阶段门槛和真实环境前置条件见 [PLAN.md](PLAN.md)。只有 P1 验收证据齐全并经审阅，才讨论 P3 集成。

`deps/` 与 `out/` 只放本机实验依赖/产物；真实媒体、远程地址、凭据和数据库副本只允许放在 `evidence/local/`，默认不入 Git。

## 历史 P1 结果（原阶段结论留档）

以下保留历次 PARTIAL、BLOCKED、NOT VERIFIED 和 PASS 的原有时间与证据边界，不代表当前阶段状态；当前状态由报告31的用户阶段决策更新为 COMPLETED，原始报告、manifest、日志及截图不改写。

**最新有效视觉结论：** [报告30](reports/30-visual-acceptance-pass-20261031.md)及[视觉 PASS manifest](evidence/manifests/p1-visual-pass-20261031.json)。同一电影 602.708 秒的 sid=1 英文、sid=2 中文、关闭字幕画面对照，以及可控断线后显式重开的视频可见性均已实际截图并逐张审阅 **PASS**。主窗口/前台/遮挡和新旧 helper 身份均有记录；指定构建哈希不变，未改产品代码。**P1 仍 PARTIAL**，音频冻结、自发崩溃等未验证项见报告30；不进入 P3、不发布。以下报告29/28保留为此前失败尝试，不能当作最新视觉状态。

最终视觉执行见[报告29](reports/29-final-visual-acceptance-20261031.md)及[本轮 manifest](evidence/manifests/p1-final-visual-20261031.json)。指定构建哈希未变；一张目标窗口电影截图有效，但 600 秒处无字幕，后续采集因前台丢失被安全拒绝。选定 602.7 秒候选点后已提示手动切换，等待 5 分钟仍未通过前台门槛，停止该轮。字幕画面对照与恢复后视频可见性均 BLOCKED / NOT VERIFIED，P1 仍 PARTIAL；音频状态不变，未进入 P3。

本轮视觉收尾见[报告28](reports/28-visual-closeout-20261031.md)及[视觉证据索引](evidence/manifests/p1-visual-closeout-20261031.json)：已核实目标窗口和指定二进制哈希，但普通前台激活失败，依要求在播放前停止。没有新增有效截图，未重复故障注入或既有全量测试；视觉仍 BLOCKED / NOT VERIFIED，P1=PARTIAL，音频冻结。

2026-10-31 最新进度见[报告27：真实多轨与引擎恢复](reports/27-real-tracks-and-engine-recovery-20261031.md)及[证据索引](evidence/manifests/p1-track-recovery-20261031.json)。25/25 Node、6/6 Python、4/4 Rust 通过。真实隔离 GUI 已验证轨道列表、sid=1/2/关闭、aid=2/1、无字幕媒体、正常停止、可控 helper 断线与显式重开。字幕实际画面对照和恢复后视频可见性仍 BLOCKED / NOT VERIFIED（目标无法取得前台；早期截到其他窗口的图片已标为无效）。音频冻结，P1=PARTIAL，P3 未授权、分发 NOT CLEARED。以下旧报告保留历史阶段结论，不覆盖本次证据。

2026-10-28最新诊断与准入状态见[报告23](reports/23-long-stability-and-admission-diagnosis.md)、[固定复测协议22a](reports/22a-native-soak-fixed-protocol-20261028.md)及[本轮证据索引](evidence/manifests/p1-diagnostic-followup-20261028.json)。1803.87秒独立运行观测PASS，连续可见画面因截图遮挡仍NOT VERIFIED；当前UI真实AList画面/声音已有截图和用户确认PASS。精确生产IPC历史映射仍BLOCKED。P1=PARTIAL、P3未授权、分发NOT CLEARED。下列历史报告保留原始阶段状态，最新更正以报告23为准。

最新结果见[报告18：可见视频修复与基础交互](reports/18-visible-video-and-controls.md)、[总报告](reports/05-p1-results.md)及[修复证据索引](evidence/manifests/p1-video-repair-20261026.json)。全窗口WebView遮挡mpv的根因已通过隐藏/恢复实验证实，独立画布与底部控制区修复后，真实电影和默认中文字幕可见，用户确认“看到了，也听到”。基础控制面板、真实UI/IPC/Core/SQLite链路及最低稳定性回归通过。


当前仍为P1=PARTIAL，待用户重新审阅；不进入P3。HDR实际显示、字幕/音轨完整切换验收、新UI真实远程复验及长时间稳定性未验收。既有AList鉴权/Range/seek/错误/显式重开证据保留，见[报告15](reports/15-real-remote-and-capability-evidence.md)。[报告17：分发义务](reports/17-distribution-obligations.md)仍为NOT CLEARED。

[历史报告16](reports/16-p1-final-scope-review.md)及[历史证据索引](evidence/manifests/p1-closeout-20261026.json)保留修复前FAIL，不因本轮通过而删除。只编译隔离0.0.1调试宿主；不递增版本、不生成正式包、不上传归档、不删除旧文件。

## 2026-10-31 开发进度（历史记录）

已完成一条隔离 P1 的音轨/字幕选择实现：`selectTrack(track_type, track_id)` 经过 P0 纯契约、P1 Core、Rust 中继、Node bridge、Python/libmpv helper 和交互 UI；轨道类型与 ID 必须来自当前 `track-list`，音轨只映射到 `aid`，字幕只映射到 `sid`，未知轨道或视频轨拒绝。自动化契约、Core、Python 映射和 Rust 编译测试通过；隔离真实多轨 GUI 已确认 UI 与引擎轨道列表一致，并确认 `sid=1`、`sid=2` 的引擎状态切换，详见报告26。

引擎断线恢复也已收口为显式终态：桥接/引擎断线会清空失效快照并进入 `error`，正常停止保留 `stopped`；只有终态允许重新打开。真实隔离 GUI 的可控断线与重开及 Core 异步旧回调隔离已通过；自发崩溃和重开后的实际可见画面仍未验证。

该项是代码与自动化测试完成，不等于真实 GUI 中切换后的画面/听感验收；字幕切换对照、多音轨语言/声道和音频输出仍为 `NOT VERIFIED`，音频验收继续 `BLOCKED / NOT VERIFIED`。P1 仍为 `PARTIAL`，主项目生产 IPC、P3 和正式分发状态不变。
