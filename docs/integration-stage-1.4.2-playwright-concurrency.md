# Stage 1.4.2 — Playwright 并发边界

## 有直接证据的启动根因

Python3.14 ThreadingHTTPServer/TCPServer 默认 request_queue_size=5。Windows 本机高并发静态资源请求出现 net::ERR_CONNECTION_REFUSED，app.js 未加载，init undefined，document complete 但 body booting。`queue5-failures.json` 保存4项调用链，完整 trace 在 output/playwright/stage14-queue5-control-w4。

只改测试 HTTP 接收队列，不改产品初始化、ready、超时或断言：相同4 Worker×2轮，backlog5为30PASS/4FAIL；backlog128为34/34PASS。原 python -m http.server 对照也出现3项同类启动失败（另外2项为新增测试变量访问问题，单独修正，未混算启动）。

## 隔离核查

每项默认独立 BrowserContext，无共享 cookies/localStorage；可选隔离 launchPersistentContext 的17项2Worker全部PASS。端口每轮独立，拒绝复用服务器和输出目录。Chromium浏览器测试不启动 Tauri，无 WebView2 Profile/HWND/本地应用单实例争用。清理只关闭自己的 context。真实保护 Stage12 Tauri 独立启动另测6/6PASS，不能用浏览器结果替代。

## 全集扩大后发现的其他边界

原捕获模式（持续视频及 trace snapshots）单Worker61PASS/3FAIL，多Worker54PASS/10FAIL，均64项（原62+新增2），没有再出现脚本拒绝型booting。trace明确记录导航失败时 body booted is-idle；产品CSS故意 pointer-events:none，Playwright先命中检查再移动鼠标会卡住。测试在导航操作前发真实鼠标移动进行唤醒，不强制点击、不伪造状态、不关闭产品空闲设置。加入唤醒后4Worker61PASS/3FAIL，剩余为30秒总预算耗尽；mouseMove最高6秒、click4秒，详见interaction-timing.json。

关闭持续捕获后4Worker为63PASS/1FAIL；最终1Worker为63PASS/1FAIL。唯一剩余失败均是 tests/horizontal-common.spec.ts:34 的全流程拖拽测试30秒总预算耗尽，未改原测试/断言/超时。原历史fixture测试已通过。捕获开销影响部分用例，但不能解释所有残余失败；保留原因未完全确定的交互性能/环境缺口，不宣称64/64或全部并发问题解决。关闭持续录像/trace的对照仍保留失败截图、日志、业务断言和30秒原超时；不以调大时间制造通过。所有历史失败输出保留。

新增 tools/desktop-test-server.py、playwright.stage14.config.ts、tests/fixtures/desktop-diagnostics.ts、desktop-interaction.ts；截图转为逐测试独立路径。测试错误/不通过与真实产品缺陷分别记录，无法仅从30秒预算失败推断产品启动有错。

## 可重复执行入口

设置 NODE_PATH=D:/MyCinema/node_modules、LUMORA_DESKTOP_RUN=新的唯一名称、LUMORA_DESKTOP_PORT=空闲独立端口，运行 `node D:/MyCinema/node_modules/@playwright/test/cli.js test --config playwright.stage14.config.ts --workers 1`。需要持续trace/video时显式设置LUMORA_DESKTOP_CAPTURE=1。新配置为本阶段审计入口，原默认playwright.config.ts保留原样，不能声称默认入口已通过或已消除全部环境边界。

本轮原生控制组6/6、RC1新Profile6/6及版本化布局2/2启动成功，未复现真实Tauri booting失败。这是该机器该构建的观察结果，不能当成所有Windows机器无启动缺陷的证明。

## 审查修正后的最后一次全量

full-w4-reviewed.log：四Worker67/67PASS，2.6分钟；包含新增3项审查回归，原有horizontal-common测试、原业务断言和30秒总预算未改。前序63/64和54/64等失败均保留，不重写为PASS。横向拖拽在本轮未复现，不代表它已有已确认根因或修复。此前实例捕获/并行编译等负载差异只提示环境边界，不足以单独宣称唯一原因。
