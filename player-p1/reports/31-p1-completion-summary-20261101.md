# Lumora Player P1 完成总结

收尾日期：2026-11-01（Asia/Shanghai）。**P1 阶段状态：COMPLETED。**

## 阶段决策

用户已明确决定 P1 完成，并接受下列已知限制与后续改进。本次仅完成文档、阶段状态和遗留事项归档，不追加验收门槛，不自动安排新的 P1 开发或验收任务。

COMPLETED 是本次用户阶段决策，不表示所有未验证项目变为 PASS。历史报告及 manifest 的 PARTIAL/BLOCKED/NOT VERIFIED 保留当时结论；本总结为当前阶段状态入口，不覆盖原始证据。

## 已完成能力与验收依据

| 已完成能力 | 依据及范围 |
|---|---|
| 本地视频播放、暂停、恢复、seek、音量控制 | [报告18](18-visible-video-and-controls.md)：真实窗口与基础控制；音量命令/回显不扩大为当前听音 PASS |
| 全屏、窗口缩放、停止及正常退出 | 报告18的实际窗口操作与资源释放；[报告27](27-real-tracks-and-engine-recovery-20261031.md)的正常停止/断线终态区分 |
| 播放历史、精确媒体身份映射与相关事务闭环 | 报告27及[对应证据索引](../evidence/manifests/p1-track-recovery-20261031.json)：原始身份/时间、持久收据、重读、重放/冲突及隔离事务证据；不把 P1 隔离投影等同于主项目能力 |
| WebDAV/OpenList 远程播放 | [报告15](15-real-remote-and-capability-evidence.md)与[报告23](23-long-stability-and-admission-diagnosis.md)：真实鉴权、Range、播放/seek、列明故障场景、显式重开及交互 UI 可见性；未验证场景仍保留 |
| 音轨和字幕列表、选择及引擎状态同步 | 报告27：真实 GUI 列表、sid/aid 映射、禁用/无字幕、无效参数拒绝；不推断音轨语言听感 |
| 英文字幕、中文字幕及关闭字幕的真实画面对照 | [报告30](30-visual-acceptance-pass-20261031.md)：同一媒体、602.708 秒、目标前台窗口三图，实际视觉复核 PASS |
| 受控引擎断线、状态清理、显式重开和画面恢复 | 报告27/30：ENGINE_DISCONNECTED、空轨道快照、新 session/helper 及恢复后真实可见画面；不冒充自发崩溃或自动重连 |
| 30 分钟持续可见播放稳定性 | 报告23最终复测及[证据索引](../evidence/manifests/p1-visible-soak-20261028-final2.json)：1811 个 1Hz 样本、1811.004 秒、代表帧复核与计划收尾；不扩大到逐帧、全设备或更长运行 |
| 版本、session、事件序号及命令边界契约 | [报告04](04-contract-verification.md)、报告27：版本化数据、会话隔离、事件顺序/去重及受控命令边界；AI 实际功能不在已完成声明内 |

以上能力按各自既有构建、设备、媒体与场景成立，不声称全部历史验收都在同一最新构建上重跑。报告27保存的代码测试为 Node 25/25、Python 6/6、Rust 4/4；本次未运行测试或构建。

## 最终视觉证据入口

指定既有构建：`out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe`。

SHA-256：`0dc39e91f98ecbf5e53d2133a1a93ad48cd1a8ddc6dd358fd441a3d8f4f25c3d`。

最终视觉记录以报告30及[视觉 PASS manifest](../evidence/manifests/p1-visual-pass-20261031.json)为准。run ID 为 `2735d2bd-066e-4ce1-a33c-c56db2b76ff3`，原始运行目录为[final-visual-confirmed-cue-hdr-Klru8w](../evidence/local/final-visual-confirmed-cue-hdr-Klru8w/)，包含截图 SHA-256、主窗口/helper 身份、媒体时间、UI/引擎 sid、断线清空与新会话恢复记录。该目录及所有旧失败证据保持原位、不改写。

## 遗留事项归档（非 P1 未完成任务）

| 事项 | 保留的事实状态 | 收尾处理 |
|---|---|---|
| 当前音频验收冻结 | BLOCKED / NOT VERIFIED | 保留原始记录，列入后续改进；不修改日常播放器/系统设置，不转为 PASS |
| 不支持 Range 的场景 | NOT VERIFIED | 接受为未验证限制，不再作为 P1 阻塞项；正常 Range PASS 不覆盖此场景 |
| P1-D 部分能力查询与安全输出证据 | PARTIAL / 尚未逐项闭合 | 保留现有契约证据边界，后续需要时完善；不声称完整安全验收 PASS |
| 音轨实际听感、语言与声道对照 | NOT VERIFIED 部分保留 | 引擎/UI 选轨同步已完成，实际听感另记后续改进 |
| 自发引擎崩溃恢复 | NOT VERIFIED | 后续质量增强；已完成的受控断线/显式重开不等于自发崩溃验证 |
| HDR / Dolby Vision 实际输出等扩展能力 | NOT VERIFIED | 不纳入 P1 已完成能力宣传；解码元数据和截图不证明显示链路 |
| 更多字幕格式、原生输入扩展覆盖、多屏/DPI、睡眠/设备切换、长网络停顿、更长耐久与专用凭据吊销 | 保留既有报告中的未验证/阻塞边界 | 作为已知限制或后续阶段候选，不自动安排实施或重验 |
| 自动重连、自动续播、实际 AI 功能 | 不作已支持声明 | 不扩大 P1；当前恢复仍为显式新 session 重开，进度事件不等于续播持久化 |

历史失败和未知根因（包括旧 232 秒退出发起者）继续保留，不为收尾推测或修改结论。后续事项仅归档；如需实施，另行决定范围和授权。

## 独立阶段边界

| 决策 | 当前状态 |
|---|---|
| P1 阶段 | **COMPLETED**，本次正式收尾 |
| P3 主项目集成 | **未启动、未授权**；完成 P1 不自动接入或合并主项目 |
| 正式分发 | **NOT CLEARED**；[报告17](17-distribution-obligations.md)的许可、源码/NOTICE、依赖及运行时交付事项继续独立等待决策 |

已完成的生产 IPC、历史和事务工作不在本次重新审计或改动。P1 隔离实现、主项目生产链路及跨系统通知的语义保持各自边界，不宣称跨系统 exactly-once。

## 文档与证据保留

本次仅更新 `PLAN.md`、`README.md`，新增本总结作为阶段状态索引。无需修改 evidence manifest：它们记录原验收时间的状态与哈希；本次 PLAN/README 文档更新不会回填旧 manifest 的文档哈希。

未修改产品源码、配置、数据库、测试代码、旧报告、原始日志、截图或 manifest；未运行构建、测试、GUI、播放器或数据库操作；未删除、移动或覆盖证据和构建产物。保留现有 Git 修改和暂存内容，不执行 reset、clean、checkout、stash 或提交。P1 至此进入完成状态。
