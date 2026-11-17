# Stage 1.5.5 — 最终关键路径回归

**应用关键运行链路继续通过；安装升级、Cinema剩余交互及交付授权缺口不能计PASS。没有重新构建或修改应用业务代码。**

## 本轮新执行结果

| 范围 | 结果 | 原始证据 |
|---|---|---|
| Desktop真实RC1 | PASS14/14 | output/playwright/stage15-desktop/results.json、docs/integration-stage15-evidence/desktop.log |
| Assistant/Companion真实RC1 | PASS38/38 | stage15-assistant/integration-assistant-native-results.json、assistant.log |
| Player/libmpv真实RC1 | 32PASS、1组BLOCKED | stage15-player-native-08/results.json；31项正式链路+1项拓扑检查，剩余前台整组阻塞 |
| Cinema实际前台交互 | 部分PASS，保留05唤醒FAIL和最终前台BLOCKED | stage15-player-native-05及08；详细逐项表见1.5.1，不能把32项汇总说成Cinema完整通过 |
| 正式旧payload数据 → RC1 → 备份恢复旧payload | PASS21/21，补充范围 | stage15-authentic-data-06/results.json、backup-manifest.json、data-compatibility-06.log |
| 相关Node/状态/播放/历史/媒体源/Cinema逻辑 | PASS68/68，0skip | node-regression.log；明确文件列表node-cases.txt |
| 新验收脚本语法、Python编译检查 | PASS | node --check三份新mjs；Python compile两份新工具 |
| 安装后的真实启动、NSIS升级/卸载 | BLOCKED | 无隔离Windows用户/VM；另有安装身份缺陷 |
| 外部真实模型 | BLOCKED | 真实凭据未配置；本地HTTP/SSE只覆盖协议与生命周期 |
| 自动更新线上/签名 | 未启用/NotSigned；待决 | 1.5.4及signing-audit.json |

Desktop14项覆盖首页/导航、4类频道、真实SQLite搜索和详情、播放入口、最近观看空态、设置与真实跨进程恢复、正常退出。Assistant38项覆盖真实多窗口、会话/隔离/持久化、SSE、超时/错误/取消、DPAPI本地协议fixture、形态/状态/拖动/置顶、切换时请求连续、重启/强退恢复、后台保留及显式退出；含60秒短测，不是新的30分钟测试。

Player31项包含同PID实际视频、Jarvis正式查询/暂停/恢复/Seek/音量/停止/下一媒体、播放事件、确认/重放/stale防护、真实EOF、history3条及播放中有序退出。没有以浏览器预览/模拟播放器/模拟IPC替代。SSE意图输入是明确本地夹具，不等于外部模型验收。

相关Node只跑播放业务、Player integration、media sources、两份Cinema模块测试及现有Jarvis测试；列表已归档。未改共享应用模块，不无意义重跑全部Cloud/Rust/浏览器矩阵。68项中没有ignored被计为通过。

## 继续有效的历史证据（本轮没有重跑）

Stage1.4 Desktop67/67、Rust92PASS/26ignored、Node94/94、Cloud41/41、真实启动6/6；Stage1.3真实启动30/30；Stage1.2真实Player33/33与30分钟60样本0稳定性错误。26项Rust ignored仍按既有逐项审查记录保持ignored，不计PASS。本轮应用768项构建输入逐文件无差异，历史结果继续支持相同实现，但不覆盖NSIS改名升级、干净Windows、当前前台限制或尚未完成Cinema交互。

没有新跑完整30分钟、干净Windows或未配置凭据的真实模型；都不宣称通过。冻结TV模块的既有MIME日志及WebView2退出1412告警也未修复，不把“启动通过”表述为“零运行日志错误”。

## 失败保留和保护核验

全部早期失败原样保留：native01–05的交互超时、06/07前台前提失败、08显式BLOCKED；data01入参错误、02对象序列化顺序假失败、03同身份并行调度冲突、05进程PID复用假关联，分别在1.5.1/1.5.3说明。未删除断言、放宽业务标准或改产品迎合测试。

`integration-stage15-evidence/verification-summary.json`核验主仓库/原Jarvis工作区、HEAD、未提交状态/指纹、Tags、Stage1.2完整641文件与RC1完整644文件未变；Stage1.4原277/329项指纹的额外复核也无差异。RC1全部768构建输入无差异；未动TV、未新增播放器实例、未修改数据库迁移或安装器。验收工具仅新增，原测试入口保留。
