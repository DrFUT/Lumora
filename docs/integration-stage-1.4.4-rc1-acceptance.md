# Stage 1.4.4 — RC1 真实 Windows 验收

使用RC1 portable/app.exe，SHA256 `71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c`。全部原生检查通过WebView2 CDP连接真实Tauri窗口及正式IPC，无浏览器预览替代。采用正式LUMORA_APP_DATA_DIR绝对隔离目录；release不支持的LUMORA_DB_PATH/JARVIS_TEST_DATA_DIR及源码Node/IPC/mpv覆盖均移除。打包资源由exe相邻目录自动发现。

| 本轮范围 | 结果与证据 |
|---|---|
| 全新Profile独立启动 | PASS 6/6，output/playwright/stage14-rc1-startup/startup-runs.json；booted不代表零日志告警 |
| Desktop原生业务 | 审查修正后PASS14/14，stage14-rc1-desktop-reviewed/results.json；首页、电影/剧集/纪录片/综艺导航、真实SQLite搜索/详情和播放入口、历史空态、设置及跨进程重启恢复、正常退出 |
| Assistant/Companion | PASS38/38，stage14-rc1-assistant/integration-assistant-native-results.json；同进程3WebViews、多会话隔离/持久化、SSE、本地HTTP错误/超时/取消、DPAPI、设置回滚、三形态/六态/拖动/置顶、切换时流连续、强退恢复、后台保留和显式退出；含60秒短测，不冒充30分钟 |
| 正式Player/libmpv | PASS31项，BLOCKED1组，stage14-rc1-player/results.json；真实90秒FFmpeg动态测试视频，同PID libmpv/实际分辨率、Jarvis查询/暂停/恢复/seek/音量/停止/下一媒体、权限确认和重放防护、事件/EOF/历史3条、播放中退出 |
| Cinema UI V2前台交互 | BLOCKED，integration-capture-player.ps1:30 `App-owned HWND foreground blocked`。UI模块已加载，但原生前台按钮暂停及信息面板分辨率两项未执行；不能记33/33。本轮继续其余正式Player API检查，未使用force-click或降低前台断言。历史Stage1.2的33/33单独保留。 |
| 外部真实模型 | BLOCKED，正式/集成profile元数据未配置provider/key；只读取配置布尔值，未读取或输出密钥。本地SSE是协议夹具，不代表真实外部模型质量或可用性。 |
| 安装/升级/卸载 | NOT TESTED（静态模板检查、隔离launcher payload检查另列），未运行会写现有产品注册表/快捷方式的安装器 |
| 全新Windows、HDR、多显示器/DPI矩阵、外部WebDAV长期运行 | NOT TESTED；不扩大本轮范围 |

真实截图：stage14-rc1-player/actual-native-video.png（PrintWindow捕获本进程拥有的视频HWND，已目视检查动态测试图）；stage14-rc1-assistant/integration-assistant-assistant.png（已目视检查完整助手和明确“本地协议验收响应”）；stage14-rc1-desktop/desktop-real.png。所有路径在output/playwright下，未覆盖旧证据。

本轮startup保留每次前端资源和Rust/WebView2输出。6轮均记录冻结TV的缺失module MIME错误及退出Chrome_WidgetWin_0注销错误1412；旧Stage12构建本轮6次对照也有同类日志。未观察到该日志导致booting、异常退出或Player故障，仍记录为已知噪声，不修改TV，不把“启动PASS”表述成“零错误”。

Stage1.2的30分钟/60样本/0稳定性错误为历史证据。应用业务源码无变更，它继续支持共同逻辑；RC的release编译、正式身份和资源布局是新组合，本轮短测不替代该组合的独立30分钟或安装升级验证。不能据历史稳定性自动认定RC已完成所有验收。

隔离安装布局补充：相同RC launcher在.integration-runtime全新目录完成prepare/publish、payload inventory与seal，然后通过版本化稳定入口实际启动2/2PASS（5.40–7.56秒），output/playwright/stage14-rc1-layout-startup/startup-runs.json。该动作不安装注册表、不创建系统快捷方式、不运行卸载器，不能冒充完整NSIS安装/升级/卸载通过。

原生频道验收审查补充：首次14项结果中4项只确认点击，证据不足。保留首次结果与对应脚本快照；加强为正式导航状态currentPage=channel、channel=目标、active导航与可见频道视图后，正常RC14/14重新通过。负面对照仅在隔离测试WebView中移除movie点击处理器：旧harness错误通过，新harness拒绝到达目标超时，说明新断言可以捕获该真实用户回归。负面对照不计入产品PASS；原生结果索引新版为native-acceptance-index-reviewed.json。
