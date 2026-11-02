# 1800秒复测固定补充协议

固定日期：2026-10-28，Asia/Shanghai。在本轮复测启动前写入。补充报告22，不覆盖旧报告/证据。P1 PARTIAL，P3未开始，分发NOT CLEARED。只改player-p1测试探针，运行时代码和已有debug二进制不变。

旧失败归因修正：旧driver没有逐条CDP请求/响应/超时和cleanup时间戳；frontend-result缺少close动作记录。setup的Exit、stopped/user与正常进程退出不能独立证明是driver主动关闭，也不能证明引擎崩溃。report21/22中“driver在CDP超时后主动关闭”的确定说法证据不足。新报告必须撤回其确定性。历史资源实际范围为约378–421 MiB，并非始终428–434MB。

远程证据归属修正：remote-acceptance.mjs调用run-tauri-bridge.py/bridge-host.mjs/mpv_event_helper.py，属于legacy frontend check。旧报告21将其称为新控制面板复验不准确。当前交互UI真实远程渲染、人工画面/声音仍NOT VERIFIED，需另用run-interactive.py实播。不得借旧legacy PASS放行。

探针：native-soak-driver.mjs。启动阶段以CDP操作open DOM及真实Tauri seek IPC（非可信鼠标控制验收），确认playing后保存cdp-detached.json并关闭socket。后续1800秒不读取CDP/UI DOM。

每10秒用Win32读取宿主和mpv子窗/矩形/可见性、指定宿主/helper/bridge PID资源；读取真实Core/EventBridge journal中的progress及sequence。原始行追加保存，包含UTC时间和monotonic elapsed。每300秒及开始/结束无前台激活截图。截图只能证明抓取时的内容，仍需视觉核查。进度事件并非独立读取mpv API：覆盖helper→Core→journal通路；结束后再核对helper原始尾部runtime_samples。不能以窗口存在证明帧持续呈现，更不能证明HDR。

通过标准：连续观测>=1800秒，无通道超时/terminal/进程死亡/窗消失；progress新鲜度<=15秒，采样位置差与monotonic时间差误差<=3秒且无倒退>2秒；事件sequence连续；三自有进程总RSS<=2GiB；末两个5分钟窗口RSS中位数增长<=128MiB、handles增长<=50；正常WM_CLOSE后宿主/helper/bridge全部退出、SQLite integrity及精确历史和重放审核通过。超时观测为FAIL；不能以自动化测试数量代替时长。资源范围只含3个自有进程，未含共享WebView2/GPU进程；GPU负载NOT VERIFIED。

CDP请求8秒超时（仅启动）；原生观测8秒超时；启动ready18秒、playing25秒；driver上限1900秒，宿主兜底1950秒。任何cleanup必须先保存observer-cleanup.json的原因/时间；1800秒之前的主动关闭、观测失效和外部输入干扰都不算PASS。首次时长不足样本均保留。

31秒旧native-soak复测记录多条trusted seek，证实有前端输入造成位置突变；其来源不能仅凭isTrusted归因用户。用户已明确本轮可保持桌面空闲；本轮不并行其他GUI操作，不禁用用户输入，不修改UI来规避干扰。两小时与睡眠/设备切换/网络长停顿仍NOT VERIFIED。
