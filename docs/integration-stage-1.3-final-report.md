# Lumora × Jarvis Integration Stage 1.3 最终报告

**最终状态：PARTIAL**。

1. **61/62 唯一失败**：detail-presentation 的播放后 `playback_update` 计数断言；当前 fixture 返回空 `play_launch` 数据，而正式 Rust 服务已在 launch receipt 路径完成历史写入。重复 3/3，结论为测试 fixture 契约问题，不是产品回归。
2. **产品回归**：未发现。Stage C/当前代码和真实播放器历史验收支持现行设计。
3. **测试契约**：建议后续更新 fixture 以表达 `historySaved:true` 或显式重试事件；本阶段没有修改原断言。
4. **booting 根因**：在并行浏览器 harness 中由并发/资源时序触发；串行浏览器和真实 Tauri/WebView2 均通过。未发现 Rust、Jarvis Core、窗口创建或前端状态遗漏。
5. **真实启动**：30/30 独立 Tauri/WebView2 启动进入 `booted`，0 次超时。
6. **新增 Desktop 回归**：串行全集 61 PASS / 1 FAIL（同一历史 fixture）；并行全集额外 6 项 booting 环境失败，未在真实启动中复现。
7. **Stage 1.2 稳定性**：30 分钟结果继续适用，应用源码未修改；旧完整包保持不变。
8. **正式发布准备**：不建议立即进入 CLOSED 发布门槛。测试 fixture、并行 harness、Cinema HWND 焦点和 Node WebDAV fixture 仍有明确环境/测试清理项；可进入发布准备调查，但不应宣称正式验收闭环。
9. **剩余风险**：TV 基线 `tv-gate0.mjs` 404、外部真实模型凭据缺失、真实播放器本次焦点保护阻断、安装升级/全新 Windows/DPI/HDR 等未测。

## 保护与交付

- Worktree: `D:\MyCinema.worktrees\lumora-jarvis-integration`
- Branch: `integration/lumora-jarvis-v1.1.1`
- Base: `2f4d13aa3fd9884cf6a7c5d1ee07a232254f2720`
- Product source unchanged; no merge/push/release.
- Stage 1.2 package and its SHA `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6` preserved.
