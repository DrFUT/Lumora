# Stage 1.5.1 — Cinema UI V2真实前台交互

**部分通过；自动隐藏后鼠标唤醒仍未完成验收，最终尝试受到其他应用占用前台的真实保护限制。没有修改产品窗口代码。**

全部使用受保护RC1（exe SHA `71be06e8…6402c`）、真实90秒960×540动态视频、同进程libmpv和正式Tauri IPC。CDP仅用于读取DOM/定位坐标/截图和观察正式状态；前台交互使用Win32 SendInput、SetCursorPos及键盘输入，不调用DOM click/dispatchEvent冒充用户输入。所有鼠标/键盘操作前检查目标PID、host/controls归属、实际前台以及坐标是否被其他窗口遮挡；拒绝后不向其他应用发送输入。

## 旧阻塞的根因

`native_player/windows.rs:87`创建独立顶层透明controls，`owner_raw(host_hwnd)`；mpv视频在host子窗口，透明controls覆盖相同客户区。ensure()显示并聚焦controls。实际拓扑见 `output/playwright/stage15-player-diagnostic/window-diagnostic.json`：host6752414、controls7669136、视频surface5113798，核心PID4808；前台是同PID、owner=host的controls，SetForegroundWindow(host)返回true但前台继续是controls。

旧 `integration-capture-player.ps1:30`要求前台HWND必须精确等于host，因而误把有效的controls前台判成blocked。新验收工具明确验证host/controls这对窗口，不接受任意“同进程窗口”，没有修改Windows焦点保护、产品HWND或窗口层级。旧脚本/报告/证据保持原样。

## 实际结果

主要前台证据来自 `output/playwright/stage15-player-native-05`，native-input.json保存每次原生操作的前后窗口/参数，cinema-diagnostics.json含trusted DOM事件和原生事件统计。真实引擎的暂停、进度、音量和fullscreen均有对应断言。

| 检查 | 状态/边界 |
|---|---|
| 真实视频、同PID libmpv、V2加载 | PASS；最终08重验；原生HWND截图actual-native-video.png |
| host/controls/mpv层级与合法前台 | PASS：01–05观察到controls合法前台；06–08前台被其他应用占用，拒绝注入 |
| 鼠标按钮暂停/恢复 | PASS：05，真实engine.pause切换 |
| 拖动进度/Seek | PASS：05，实际进度到约34.2秒 |
| 静音/恢复音量按钮 | PASS：05，实际engine.volume=0及恢复 |
| 音量键盘调整 | PASS：05，ArrowDown真实音量减少5 |
| 音量滑块拖动 | NOT TESTED：最终harness已添加断言，08未获得前台，没有把键盘音量当成滑块通过 |
| 自动隐藏 | PASS：05，实际cinema-hidden状态 |
| 隐藏后鼠标重新唤醒 | FAIL（05超时）；原因未定；最终08因前台不属于本应用为BLOCKED，不能称修复 |
| 信息面板/实际960×540及Esc关闭 | PASS：05，截图native-cinema-info.png |
| 全屏按钮/Esc退出 | PASS：05，正式cinema_window query验证 |
| Space暂停/恢复、Esc、音量键 | PASS：05，记录可信DOM键盘事件及实际引擎结果；不是所有快捷键完整矩阵 |
| Jarvis真实查询/暂停/恢复/seek/音量/停止/事件/EOF/历史/退出 | PASS：最终08中31项正式链路检查；本地SSE只用于意图协议 |
| Companion三形态切换时真实播放保持、Assistant交互 | PASS：08正式API检查；前台Cinema与Assistant反复切换组合未完整完成，不混同单独38项Assistant通过 |
| 全套Cinema最终一次完整绿测 | 未达到；不能汇总成全通过 |

## 原始尝试与修正

- diagnostic：确认旧“host必须为前台”假设不成立，继续31项真实Player检查。
- native-01/02：合法前台但初始SetCursorPos唤醒超时；保留输入和状态日志。
- native-03：隐藏态原生Space确实暂停；可见态输入未成功恢复，继续补充原生输入观测，不改产品。
- native-04：SendInput鼠标可真实点击暂停/恢复/面板；mute未命中。增加先悬停、等待布局动画再重取坐标的测试交互，05原静音断言通过；没有改预期值。
- native-05：24项PASS（含共有基础项），随后重新唤醒超时1项FAIL。native事件统计有鼠标回调但没有对应activity，具体是注入方式/钩子/环境或产品路径仍无充分结论。不能仅凭一次超时认定产品真实硬件鼠标唤醒一定失败。
- 后续将零位移鼠标输入改为有实际位移的输入作单一假设验证；06–08前台是其他应用，安全停止输入，因此该假设未被验证。没有通过抢夺输入/隐藏前台应用解决。
- native-06/07原始前台断言记FAIL，属于环境前提不满足；07仍继续正式Player检查。最终08明确分离前提BLOCKED和业务FAIL，32PASS、1组BLOCKED，其中31项是原正式Player检查、1项是新增拓扑断言。08不能抹掉05的未明唤醒失败。

信息面板CDP截图只捕获透明WebView，底部视频区域可能为黑；真实mpv画面以单独owned HWND截图为证，不据WebView截图宣称视频黑屏。

后续需要可独占交互的Windows测试桌面或人工录屏，复核有实际鼠标位移时的隐藏唤醒、音量滑块和组合切换。当前保留缺口，未绕过保护、未篡改产品窗口、未将Mock作为真实播放器验收。
