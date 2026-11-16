# Stage 1.2.0 Desktop 回归失败审计

日期：2026-11-16。工作区 `D:\MyCinema.worktrees\lumora-jarvis-integration`，基线 `ef0385db69790e30854f4a43796106320a2e7a7d`，版本 `1.1.2-dev`。

## 证据与保护

复现输出均位于 [stage12-evidence](integration-stage12-evidence/)。旧完整开发包 `output/integration/Lumora-Jarvis-1.1.2-dev-51b7c6b2cf79` 保持原样，旧 exe SHA-256 `51b7c6b2cf79091160e61195d5a471b42ff9955e78fa86d1fb6145291f959a28`；新包使用独立目录，exe SHA-256 `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`。主仓库、原 Jarvis worktree、TV Mode 均未修改。

## 失败分类

| 失败 | 结果 | 分类 | 依据 |
|---|---|---|---|
| detail-presentation 启动时 `body.booting` 超时 | 初始复现偶发；重复诊断中页面最终为 `booted`，资源正常，未发现 pageerror | **E 原因未明**（外部资源为环境因素候选） | `desktop-initial.log`、`desktop-diagnostic-persist.log` 启动 JSON；不能证明是融合代码因果，未改断言或放宽超时 |
| detail 正式播放后的 `playback_update` 计数 | v1.1.1 对照与集成均可复现；当前真实服务在 `play_launch` 内完成历史写入，浏览器 fixture 的 `play_launch` 返回空对象，因此旧断言期待的二次写入不发生 | **D 测试契约问题 / A 历史遗留** | `desktop-baseline-full.log`、`desktop-diagnostic-persist.log`、`prototype/app.js` 播放历史逻辑 |
| horizontal wheel timeout | v1.1.1 对照亦失败，未见融合新增证据 | **A 历史遗留** | 基线报告与 `desktop-baseline-full.log` |
| 旧首轮 hero click、scan goto、其余 booting failures | 本轮未复现；首轮属于既有重复运行的不稳定记录 | **E/C 待定环境时序** | `stage-e-desktop.log` 与本轮复现差异；不宣称已修复 |
| `tv-gate0.mjs` 404 | 基线已有，TV Mode 冻结，本阶段不修复 | **A 历史遗留** | 所有 Playwright web server 日志 |

本轮独立 Desktop 全集成回归为 61/62；唯一失败是上述历史测试契约项。基线对照结果保留在日志中，未删除任何失败证据。

## 结论

没有证据表明需要修改 Lumora/Jarvis 应用源码。修改测试断言会掩盖正式服务契约，因此未实施。启动偶发项仍标记 E，后续应在真实 WebView2 启动时序下继续观察。
