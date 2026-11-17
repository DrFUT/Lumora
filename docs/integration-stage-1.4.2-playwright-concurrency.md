# Stage 1.4.2 — Playwright 并发边界

## 有直接证据的启动根因

Python3.14 ThreadingHTTPServer/TCPServer 默认 request_queue_size=5。Windows 本机高并发静态资源请求出现 net::ERR_CONNECTION_REFUSED，app.js 未加载，init undefined，document complete 但 body booting。`queue5-failures.json` 保存4项调用链，完整 trace 在 output/playwright/stage14-queue5-control-w4。

只改测试 HTTP 接收队列，不改产品初始化、ready、超时或断言：相同4 Worker×2轮，backlog5为30PASS/4FAIL；backlog128为34/34PASS。原 python -m http.server 对照也出现3项同类启动失败（另外2项为新增测试变量访问问题，单独修正，未混算启动）。

## 隔离核查

每项默认独立 BrowserContext，无共享 cookies/localStorage；可选隔离 launchPersistentContext 的17项2Worker全部PASS。端口每轮独立，拒绝复用服务器和输出目录。Chromium浏览器测试不启动 Tauri，无 WebView2 Profile/HWND/本地应用单实例争用。清理只关闭自己的 context。真实保护 Stage12 Tauri 独立启动另测6/6PASS，不能用浏览器结果替代。

## 全集扩大后发现的其他边界

原捕获模式（持续视频及 trace snapshots）单Worker61PASS/3FAIL，多Worker54PASS/10FAIL，均64项（原62+新增2），没有再出现脚本拒绝型booting。trace明确记录导航失败时 body booted is-idle；产品CSS故意 pointer-events:none，Playwright先命中检查再移动鼠标会卡住。测试在导航操作前发真实鼠标移动进行唤醒，不强制点击、不伪造状态、不关闭产品空闲设置。加入唤醒后4Worker61PASS/3FAIL，剩余为30秒总预算耗尽；mouseMove最高6秒、click4秒，详见interaction-timing.json。

持续捕获开销对照和最终串行结果在最终报告补全。现阶段不声称全部并发问题已经解决。关闭持续录像/trace的对照仍保留失败截图、日志、业务断言和30秒原超时；不以调大时间制造通过。所有历史失败输出保留。

新增 tools/desktop-test-server.py、playwright.stage14.config.ts、tests/fixtures/desktop-diagnostics.ts、desktop-interaction.ts；截图转为逐测试独立路径。测试错误/不通过与真实产品缺陷分别记录，无法仅从30秒预算失败推断产品启动有错。
