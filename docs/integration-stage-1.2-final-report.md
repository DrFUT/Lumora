# Lumora × Jarvis Integration Stage 1.2 最终报告

**最终状态：PARTIAL**。Desktop 主体、真实 Tauri/WebView2、同进程 libmpv、Jarvis 播放控制和 30 分钟稳定性已完成；仍有一项历史 Desktop 测试契约失败、启动偶发项原因未明，以及外部真实模型 BLOCKED，因此不降低标准宣称 CLOSED。

- Worktree：`D:\MyCinema.worktrees\lumora-jarvis-integration`
- Branch：`integration/lumora-jarvis-v1.1.1`
- Application source HEAD：`ef0385db69790e30854f4a43796106320a2e7a7d`；本阶段报告提交见 `git log`
- 旧基线：`ef0385db69790e30854f4a43796106320a2e7a7d`
- 新包：`output/integration/Lumora-Jarvis-1.1.2-dev-stage12-0d153c944b4b/`
- exe SHA-256：`0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`；旧包 SHA-256：`51b7c6b2cf79091160e61195d5a471b42ff9955e78fa86d1fb6145291f959a28`

## 交付结果

Node 93/93、Cloud 41/41、Rust 92/0/26 ignored、显式 ignored 26/26、Assistant 38/38、真实 Player 33/33、连续稳定性 30 分钟/60 样本/0 错误。Desktop 集成 61/62；未确认 B 类融合回归。

## 未完成与风险

1. detail 启动偶发 `booting` 的根因尚未确证（E）；需后续真实 WebView2 多机/冷启动观察。
2. history receipt 断言和 wheel 项在 v1.1.1 对照也失败，保留为历史测试问题，不修改产品行为。
3. `tv-gate0.mjs` 404 属冻结 TV 基线。
4. 外部真实模型 BLOCKED；本地 SSE 不替代真实模型。
5. 未执行安装升级、全新 Windows、多显示器/DPI、HDR/复杂媒体、外部 WebDAV 长测。

不合并、不推送、不发布。保留原 Jarvis Worktree、旧完整开发包及全部证据。
