# Lumora 1.1.2 — Stage 1.6 最终报告

## 结论：BLOCKED

本阶段起点为 `0cca03142a11ae756ff56ea08a3ac436ba761e0d`；实现提交为 `2ce1aaf`，最终交付报告提交为 `def4ddb`。修改只发生在 `D:\MyCinema.worktrees\lumora-jarvis-integration`，未修改主仓库、原 Jarvis Worktree 或 TV Mode。

### 修改文件

- `src-tauri/nsis/installer.nsi`
- `src-tauri/src/native_player/cinema_input.rs`
- `tests/installer-identity-stage16.test.mjs`
- `tests/cinema-wake-stage16.test.mjs`
- Stage 1.6 baseline/design/acceptance/final reports under `docs/`

### 已完成

- 安装器静态兼容合同通过，提交 `9092d36`；保留 Lumora 身份并读取旧 MyCinema 卸载/位置键。
- Cinema 原生唤醒合同与 Rust 单元测试通过，提交 `6e0e412`；增加有界事件重试，不绕过 HWND ownership。
- 独立 RC2 构建成功，未覆盖 RC1 或 Stage 1.2 包。
- RC2 目录：`output/release-candidate/Lumora-1.1.2-rc2-stage16-6e0e412`，642 文件。
- RC2 `portable/app.exe` SHA-256：`f41f32a6b7b57febb2fe05e3a7a9139ffeb32c2f1f502b3e0a48c4b61b2b61c0`。
- RC2 安装器 SHA-256：`c77b84cd8e592c431be1c324fd50746f2fe11b7012b2553791dea7412d8aaca7`。
- RC2 真实 Tauri/WebView2/libmpv/Jarvis 验收：33 项中 32 PASS、1 BLOCKED；真实同进程 libmpv、播放器控制、Jarvis Context/Capability/任务确认、数据历史和退出均有证据。

### 未关闭阻塞

- 没有隔离 Windows 环境，无法安全执行 NSIS 首装、MyCinema 1.1.1 升级、卸载和 WebView2 缺失验收。
- Cinema 真实隐藏→唤醒 30 次循环未完成；当前一次 RC2 运行因前台 HWND 控制边界被测试工具拒绝而 BLOCKED。修复后的重复真实行为尚无充分证据。
- RC2 未签名。
- 外部真实模型无凭据，保持 BLOCKED。

### 保护核验

RC1 仍为 644 文件，`app.exe` SHA-256 `71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c`；Stage 1.2 包仍为 641 文件，`app.exe` SHA-256 `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`。两者未被覆盖。未执行 reset、clean、stash、merge、push、publish 或正式 Tag 操作。

Stage 1.6 不能标记 CLOSED，也不具备正式发布条件。下一步需要用户提供或授权隔离 Windows 测试环境、正式签名配置，并完成真实 Cinema 唤醒循环后再复评。
