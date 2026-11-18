# Stage 1.7.3 — Cinema UI V2 真实鼠标唤醒验收

## 结果：BLOCKED

使用受保护 RC2 进行第二次真实 Tauri/WebView2/libmpv 验收，证据目录为 `output/playwright/stage17-rc2-player`。脚本完成了真实应用启动、媒体加载、同进程 libmpv、播放控制、Jarvis context/capability/task、事件同步和退出检查；33 项中 32 PASS、0 FAIL、1 BLOCKED。

唯一 BLOCKED 为 `Cinema remaining foreground acceptance`：测试工具在原生输入前确认前台属于 owned host/controls pair 时被 Windows 前台窗口保护拒绝，随后按安全规则停止原生输入。记录的诊断包含 `owned_foreground=false`，未注入外部窗口，也未强制抢占前台。

因此本轮没有执行 30 次完整隐藏→唤醒循环，成功次数、失败次数和平均延迟均不能标记为 PASS。状态机合同测试和 Rust 输入测试通过，不能替代真实 30/30。
