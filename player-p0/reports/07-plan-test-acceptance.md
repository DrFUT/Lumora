# 分阶段计划、测试矩阵与验收标准

## 研发阶段

| 阶段 | 交付 | 通过条件 |
|---|---|---|
| P0 | 审计、libmpv 隔离探针、架构与契约 | E1–E4 PASS；窗口/HDR/远程等风险明确列为未验证；无主项目集成 |
| P1 | Core、libmpv Adapter、状态和事件服务、观看记录最小闭环 | 本地文件真实播放；播放/暂停/跳转/音量/全屏/退出；`started` 只写一次正式记录；关闭重开可读 `work_id/media_file_id/played_at` |
| P2 | 字幕、音轨、4K/HDR、WebDAV/OpenList、稳定性 | 真机矩阵通过；Range/401/重试/断线/seek 和高分辨率运行时能力有证据 |
| P3 | Lumora 集成、配置统一、端到端 | 不重复实现业务数据库；从库中选择到播放、事件、历史和 `work_continue` 回流全链路验收 |

## 测试矩阵

| 维度 | P0 | P1 | P2/P3 |
|---|---|---|---|
| 本地 MP4/HEVC 4K | libmpv headless PASS | 窗口/声音/控制 | 长时间播放、完成、退出 |
| WebDAV | 合成 gateway Range PASS | 本机真实 WebDAV | OpenList、401、重定向、Range 忽略、慢速/断线 |
| 数据库 | 现有 RC 23 PASS | started/history/reopen | 与主库迁移和并发写入 |
| 状态事件 | 隔离契约 4 PASS | Tauri bridge、session | 丢包、重复、乱序、重连、替换会话 |
| 渲染 | 未验证 | HWND/render_context | 全屏、DPI、HDR、休眠唤醒、多显示器 |
| 音频/字幕 | 未验证 | track-list 读取 | 切换、外挂字幕、语言/编码、7.1/杜比兼容性 |
| 安全 | URI/错误边界测试 | AI 白名单/凭据隔离 | 模糊测试、日志脱敏、升级/回滚 |

## P1 验收禁止项

仅进程启动、仅生成 URL、仅写固定 `posSec:1`、仅显示 UI 成功提示，都不能单独算播放闭环通过。必须有引擎状态/事件和数据库记录的双重证据。

