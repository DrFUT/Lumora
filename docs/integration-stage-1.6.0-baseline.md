# Stage 1.6.0 — 基线核验

核验时间：2026-11-17。当前 HEAD `0cca03142a11ae756ff56ea08a3ac436ba761e0d`，分支 `integration/lumora-jarvis-v1.1.1`，工作区开始时干净。Stage 1.5 起点和交付提交为 `0cca031`；Stage 1.5 最终状态为 BLOCKED。

RC1完整目录仍为 `output/release-candidate/Lumora-1.1.2-rc1`，644文件；portable/app.exe SHA-256 `71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c`，NSIS SHA-256 `0bca00e56751832b59ff9c4c00887c26277543c927d5d34c0739f4d18f549a51`。Stage 1.2完整641文件，exe SHA-256 `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`。1.1.1正式安装器来源仍为 `.release-dev/release-public/MyCinema_1.1.1_x64-setup.exe`，40576336字节，SHA-256 `232d63a1e716118cb245c2e8af58af10e4c582c142f1e2916d60ab876abaf8c4`。

RC1配置：`src-tauri/tauri.rc1.conf.json` productName=`Lumora`、version=`1.1.2`、identifier=`com.mycinema.app`、currentUser NSIS、endpoint为空、updater artifacts关闭。正式1.1.1配置/渲染脚本 productName=`MyCinema`，但相同 `com.mycinema.app` 应用数据身份。RC1模板当前只用 `UNINSTKEY ...\\Lumora` 与 `MANUPRODUCTKEY ...\\Lumora`；正式旧脚本只写/读 `...\\MyCinema`。默认currentUser安装目录、快捷方式和卸载键随productName变化。

数据路径仍为 `<Tauri app_data_dir>/Lumora/**`：主SQLite `Lumora/database/lumora.db`、播放器配置 `Lumora/config/player.json`、Jarvis `Lumora/jarvis/jarvis.db`及DPAPI credentials。AppData身份由identifier保留，与安装器注册表身份是不同层次。

Cinema链路：`prototype/cinema/controls-state.mjs`负责 Visible/Hidden/Paused/MenuOpen/Seeking；`cinema-ui.mjs`在document pointermove上调用activity，并监听Rust `cinema-native` activity/focus/key/wheel事件。`src-tauri/src/native_player/windows.rs`通过owned host创建透明controls窗口并调用`cinema_input::visible`; `src-tauri/src/native_player/cinema_input.rs`以Win32低级鼠标/键盘钩子检查自身owned foreground和host客户区。Stage 1.5 evidence中mouse callback有计数但隐藏后activity没有可靠到达前端，曾出现唤醒超时；没有修改产品代码解决该问题。

当前机器：Windows build26100.4652/24H2、WebView2 157.0.4341.46，非管理员；WindowsSandbox、vmcompute/vmms和常见VM命令未发现。不能将 `LUMORA_APP_DATA_DIR` 误称为HKCU/安装器隔离。此基线不运行安装器、不切换主仓库、不修改RC1。

保护依据：`docs/integration-stage15-evidence/protection-closeout.json`及RC1/Stage12清单，主仓库和原Jarvis指纹保持不变。所有历史报告和原始失败 evidence 保留。
