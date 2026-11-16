# Stage 1.3.2 booting 启动调查

## 状态机

页面在 `prototype/index.html` 以 `body.booting` 开始。`MOCK.probePhotos().then(init)` 完成后执行 `init()`；`revealWhenReady()` 对首个 Hero 背景注册 `onload/onerror`，并在 2.6 秒兜底中通过 `requestAnimationFrame` 移除 `booting`、加入 `booted`。这不是 Tauri ready 伪造，且没有修改该逻辑。

## 对照实验

- Stage 1.2 并行浏览器全集：61/62，曾出现 1 项 booting 超时。
- Stage 1.3 并行浏览器全集：56/62，6 个 detail-presentation 测试全部在 `body.booting` 等待处超时。
- Stage 1.3 detail 串行 workers=1：14/15 PASS，唯一失败是历史 playback receipt 断言；没有 booting 失败。
- Stage 1.3 真实打包 Tauri/WebView2：30 次独立启动，30/30 在 30 秒内进入 `booted`，耗时 4.1–17.4 秒，0 次 booting 超时。

每次真实启动使用独立资料目录、独立 WebView2 调试端口和 Stage 1.2 完整包 exe。启动记录见 `docs/integration-stage13-evidence/startup-runs.json`。前端页面均为 `readyState=complete`；没有 panic 或启动失败。观察到的非阻断警告是冻结 TV 基线缺少 `tv-gate0.mjs` 导致的 module MIME/404，以及 WebView2 退出时 `Chrome_WidgetWin_0` unregister warning。

## 结论

`booting` 失败只在 Playwright fullyParallel 的静态 HTTP 测试环境中出现，串行浏览器和真实 Tauri/WebView2 均通过。证据支持 **C：测试运行环境并发/资源时序问题**，不支持产品启动生命周期回归。没有通过延长超时、跳过初始化或提前设置 ready 来修复；没有修改产品源码。该问题在“真实应用启动”验收范围内已通过 30 次重复验证，但并行浏览器 harness 仍应在后续测试基础设施阶段单独治理。

