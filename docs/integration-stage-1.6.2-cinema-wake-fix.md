# Stage 1.6.2 — Cinema 隐藏唤醒修复

## 结果：PARTIAL

Stage 1.5 的证据显示原生鼠标 hook 有回调，但隐藏后唤醒事件不稳定。`6e0e412` 在既有 owned host/controls 检查上增加了有限重试窗口：原生事件发出后 250ms 内可再次发出 activity，前端调用 `cinema_overlay(true)` 后会清除唤醒门闩。没有关闭自动隐藏、抢占外部窗口前台或注入外部应用输入。

合同测试先以 RED 复现，再通过：

```text
node --test tests/cinema-wake-stage16.test.mjs
2 passed
cargo test --manifest-path src-tauri/Cargo.toml native_player::cinema_input --lib
2 passed
```

RC2 真实 WebView2/libmpv 运行中，33 项播放器/Jarvis检查有 32 PASS、1 BLOCKED。阻塞发生在测试工具无法合法把前台保持在 owned host/controls pair，随后主动停止原生输入；这次没有获得 30 次隐藏→唤醒循环证据。因此不能宣称真实唤醒问题已关闭。
