# P1 阶段结果

更新：2026-10-26（可见视频修复与基础交互回归）。**P1 = PARTIAL，待用户重新审阅；P3 未开始；正式分发 NOT CLEARED。**

当前报告：[可见视频修复、根因、步骤和剩余条件](18-visible-video-and-controls.md)；[证据及SHA-256索引](../evidence/manifests/p1-video-repair-20261026.json)。

全窗口不透明WebView遮挡mpv子窗口的根因已通过隐藏/恢复实验确认。独立原生视频画布与底部WebView控制区修复后，真实电影及中文字幕可见；用户确认“看到了，也听到”。同时补齐基础控制面板和实时受控命令链路，修正子进程DPI及聚焦进度条刷新，补充异常退出的进程所有权与终态回显。

| 验收项 | 状态与范围 |
|---|---|
| 本机Tauri可见电影 | PASS：截图与人工观察；不泛化到全部设备/格式 |
| 基础控制面板 | PASS：系统鼠标/键盘操作打开、播放、暂停、seek、音量、全屏/Esc、缩放、停止/重开、关闭 |
| 前端IPC→Rust→Core.control→libmpv | PASS：真实UI触发、引擎回显；旧session/非法版本/任意动作/播放中重复打开拒绝 |
| EventBridge/SQLite/历史 | PASS：隔离真实SQLite，work_id/media_file_id/played_at；双重重放不增行，新会话独立记录，进程退出后可读 |
| 最低稳定性 | PASS：正常关闭、缺失媒体、片尾EOF、终止引擎、终止宿主；自有子进程回收、DB完整性。强杀不保证终态送达 |
| 声音、中文字幕 | PASS：本次声音可听与默认中文字幕可见；声道/语言切换正确性及字幕切换画面对照NOT VERIFIED |
| d3d11va | PASS：此HEVC样本本机实际运行；驱动/设备广泛兼容与持续负载NOT VERIFIED |
| HDR实际显示 | NOT VERIFIED：引擎和色彩空间参数不代替实际显示验收 |
| 真实AList | 旧鉴权/4K解码/Range/三个远距离seek/故障及显式重开证据有效；新布局真实远程UI复验NOT VERIFIED |
| 401/404与恢复 | 旧实际测试PASS，仍映射ENGINE_PLAYBACK_FAILED；显式新会话重开，无自动重连/续播。服务端权限到期NOT VERIFIED |
| 受限上下文WebView2 | BLOCKED：本轮在普通用户目标桌面运行 |
| 单元/契约与集成 | PASS：9项单元/契约、5项集成；实际GUI验收另列，AI仍仅契约/受控接口 |
| 许可与分发 | NOT CLEARED：对应源码/实际许可模式/NOTICE/完整运行时义务未关闭 |

旧[报告16](16-p1-final-scope-review.md)和其无画面FAIL截图/失败捕获完整保留；新结果不反向扩大旧IPC/引擎PASS的范围。依赖义务见[报告17](17-distribution-obligations.md)，既有远程取证见[报告15](15-real-remote-and-capability-evidence.md)。

修改仅限player-p1，Core/EventBridge/收据实现未重构，Lumora主项目、PotPlayer及生产DB未修改。隔离调试构建保持0.0.1，各构建以哈希区分；未生成正式发布包、上传归档或删除旧文件。

尚需条件：用户决定是否收口P1；主项目接线授权与边界方案；新UI真实远程复验；长时运行、长网络停顿与混合DPI/设备边界；HDR及音轨/字幕完整验收可按阶段另定；正式分发必须先关闭报告17的阻塞。未经用户确认，不启动P3。
