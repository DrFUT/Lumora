# P1 定向结果与审阅索引

> 后续更新：无画面故障已定位并修复，基础UI和最低稳定性实测见[报告18](18-visible-video-and-controls.md)。以下保留该轮历史结果，当前以[总报告](05-p1-results.md)及报告18为准；P1仍PARTIAL，分发NOT CLEARED。

> 2026-10-26最后收口新增证据：用户本次实播确认声音可听但无电影画面，截图只有WebView测试文字。此前自动化PASS不等于可见渲染通过；本次视频FAIL、字幕/HDR效果BLOCKED。最新[收口及三份条件清单](16-p1-final-scope-review.md)、[分发义务](17-distribution-obligations.md)。

更新：2026-10-26。当前 PARTIAL，先提交审阅。范围仍为 D:\MyCinema\player-p1\；不修改 Core、Lumora 主项目、PotPlayer 或生产数据库，不做版本发布/归档/旧文件清理。唯一构建为保持0.0.1的隔离dev harness，用于前端并发重放断言修正。

| 项目 | 当前结果 |
|---|---|
| WebView2启动 | 普通Default桌面可创建；受限上下文仍BLOCKED；具体Chromium根因未穷尽 |
| 真实前端IPC→SQLite | PASS；本地正常/重启/EOF/不存在/helper91，以及真实远程5次运行均有证据 |
| 真实WebDAV | 鉴权、4K播放、3个远距离seek、真实206、测试连接断流/error、显式重开、401/404通过；整体PARTIAL |
| 服务端权限到期 | BLOCKED / NOT VERIFIED；无效客户端凭据不替代它 |
| 媒体能力 | d3d11va实际运行；真实aid/sid切换和继续进度有观察；声音本次可听已确认；可见视频本次FAIL、字幕/HDR效果受阻 |
| 回归/依赖 | 9单元+5集成通过；来源/版本/哈希/PE47项和运行模块有记录；分发许可未完成 |

## 审阅入口

- [实测补充](15-real-remote-and-capability-evidence.md)：真实环境、步骤、预期/实际、故障、修正、失败保留与限制。
- [本轮证据索引](../evidence/manifests/p1-targeted-20261026.json)：本地5次、远程5次、2份媒体能力结果、关键证据SHA-256和回归日志。
- [Tauri启动诊断及原始IPC](11-tauri-startup-and-ipc.md)：目标桌面对比、退出信息、Windows事件/崩溃材料和已验证边界。
- [远程验收矩阵](12-remote-acceptance-matrix.md)、[媒体能力](07-media-capabilities.md)、[依赖/释放](08-dependencies-and-resource-release.md)。

## 保留失败和剩余工作

早期远程属性取样/截断误报、前端计数竞争、中文轨道UTF-8读取错误已修正并复验，原始失败文件保留。双音轨样本首次提前退出的原因仍未完全解释，不能把后续通过当成没有发生过。截断保护在lab helper中，Core未重构；业务层仍是泛化ENGINE_PLAYBACK_FAILED，不宣称精细权限分类或自动恢复。

需要先解决可见视频，再完成人工或测量的HDR实际显示、字幕画面/音轨语言及输出设备确认；需要可安全到期的专用测试身份验收服务端权限失效。随机seek压力、长期网络稳定性、未知时长、完整前端控制/实时订阅、Rust宿主强杀/断电和分发合规尚未验收。当前不自动结束P1或进入P3。
