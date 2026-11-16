# Stage E — 自动化与真实验收

结论：核心融合真实验收 PASS；完整 Desktop 浏览器回归仍 PARTIAL。不得把下列失败/阻塞合并为全量通过。

| 项目 | 结果 | 实际范围/证据 |
| --- | --- | --- |
| 最终 Node | PASS | 93/93，tests/*.test.mjs、tests/jarvis/*.test.mjs、prototype/cinema/*.test.mjs；stage-e-final-node.log |
| 原有 Cloud Node 独立测试 | PASS | 41/41；stage-e-cloud.log，本地/临时fixture，无外部服务请求验收 |
| 最终 Rust/Tauri 库 | PASS | 92 passed /26 ignored /0 failed；stage-e-final-rust.log。忽略项不计验收通过 |
| 真实 Tauri/WebView2 Assistant/Companion | PASS | 38/38；assistant-native-results.json |
| 真实开发 exe + libmpv | PASS | 33/33；先前 stage-e-player-run5.log |
| 完整本地交付目录真实播放器 | PASS | 33/33；portable-player-results.json、stage-e-portable-player.log，自动定位自带 Node/服务/迁移/libmpv，无源码路径运行时覆盖 |
| Desktop 全套浏览器第一次 | FAIL | 54 passed /8 failed；stage-e-desktop.log |
| 同类 23 项在 v1.1.1 只读导出基线 | FAIL | 21 passed /2 failed；stage-e-desktop-baseline.log |
| 融合同类 23 项较低并发复验 | FAIL | 20 passed /3 failed；stage-e-desktop-repeat.log |
| 单项启动诊断 | PASS | cast/external detail 1/1，未出现页面脚本异常；stage-e-detail-diagnostic.log |
| 外部真实模型 API | BLOCKED | 未提供本阶段可用凭据；仅本地明确标注的 SSE 协议 fixture，不代表真实外部模型验收 |
| 全新 Windows / 安装升级 / HDR / 长时间多媒体 soak | NOT TESTED | 本轮为本机开发候选，不是发布验收 |
| Jarvis 独立静音 API | DEFERRED | 不伪造 muted；正式 Cinema 自己的音量0/恢复行为保留 |

## 真实运行内容

Assistant/Companion 使用新集成程序三块真实 WebView2。验证：多轮与会话隔离/切换/重命名/删除，Enter、Shift+Enter、Quick Panel，SSE 断流/无效数据/HTTP错误/空回复/超时/取消，DPAPI 加密和配置回滚，六态角色、Embedded/Floating/Hidden/恢复，跨形态/窗口关闭/重载保持请求，真实鼠标拖动、透明角/置顶、紧凑窗口布局，正常退出及强制退出后的中断恢复。60 秒形态切换观察中无额外模型请求；不是长时间稳定性保证。

真实播放器使用 FFmpeg 生成的 960×540、24 fps、90 秒 MPEG-4 运动视频和隔离 SQLite 媒体库。实际加载 DLL 位于交付目录 player-p0/deps/mpv-dev/libmpv-2.dll，native_pid 等于 app.exe PID，进程树没有旧 Player.exe/Python/Jarvis.exe。Library/详情/首页导航走正式服务与主窗；播放链路保留原始媒体文件 ID 和正式历史记录。

Jarvis 经本地 SSE 意图 → Capability Registry → Adapter → 正式 Tauri playback_status/control/play_launch → 原 PlayerManager → 同进程 libmpv，实际完成：查询标题/进度、暂停并观察时间停止、恢复、跳到20秒、音量23、停止确认/执行、防重复确认、切片/会话变化拒绝旧确认、EOF事件和历史。验证播放事件更新上下文，UI心跳不覆盖真实状态，形态切换不中断播放，播放中退出按正式生命周期结束。Cinema UI V2 真实按钮暂停/恢复成功，信息面板显示960×540/24fps，性能与高级信息默认折叠。

## 失败与复验解释

第一次播放器脚本在测试建库时使用重复 rel_path，触发正式唯一约束；只修复 fixture，为第二条记录保留 ./ 路径身份，没有改媒体库约束。第一次屏幕裁剪被前台其他应用遮挡：该图片不作视频证据。改为先验证窗口 PID、直接 PrintWindow 捕获原生 HWND，已人工复核运动测试图；Cinema 控制层截图与底层原生视频分开记录，控制层透明背景在 WebView 截图中呈黑色，不代表视频黑屏。自动隐藏的控制栏不能强制点；验收改为将所属播放器窗口置前并正常唤醒后点击。

Desktop 失败不能全部归为融合引入，也不能全部免责：v1.1.1 导出同范围失败包括旧测试要求 play_launch 后手工 playback_update（已发布原生服务拥有历史链路）、横向 wheel 超时。融合复验三项停在 body.booting；单线程 cast 诊断通过，无新增脚本异常。原始/复验日志保留；未修改旧测试来强行变绿，完整 Desktop 稳定回归仍未收口。基线 index 的 tv-gate0.mjs 引用缺文件产生404，原样保留，未修改冻结的 TV Mode。

## 截图

- [实际原生视频](integration-evidence/actual-native-video.png)
- [Assistant 控制真实播放](integration-evidence/assistant-real-player.png)
- [Cinema UI V2 实际信息面板](integration-evidence/cinema-ui-v2-visible.png)
- [真实透明悬浮 Companion](integration-evidence/floating-companion.png)

机器结果：integration-evidence/assistant-native-results.json、portable-player-results.json；每项均记录实际 PASS/FAIL。外部模型明确 BLOCKED，不影响已完成的本地和原生验收。
