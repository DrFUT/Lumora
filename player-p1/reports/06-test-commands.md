# P1 可复现测试命令

```powershell
node --test player-p0/contracts/protocol.test.mjs player-p1/tests/core.test.mjs
node --test player-p1/tests/resource-release.test.mjs
node --experimental-strip-types --experimental-sqlite --test player-p1/tests/history.integration.test.mjs
node --experimental-sqlite --test player-p1/tests/event-bridge.integration.test.mjs
$env:LUMORA_P1_MEDIA="C:\Users\Dr.FUT\Videos\测试视频\魔方小姐\魔方小姐.It's.My.Time.2026.2160p.WEB-DL.H.265.EDR.AAC2.0-PandaQT.mp4"
python player-p1/probes/media-capabilities.py
node player-p1/probes/remote-webdav.mjs
python player-p1/probes/run-tauri-bridge.py --scenario normal
python player-p1/probes/run-tauri-bridge.py --scenario eof
python player-p1/probes/run-tauri-bridge.py --scenario missing
python player-p1/probes/run-tauri-bridge.py --scenario crash
$env:CARGO_TARGET_DIR='D:\MyCinema\player-p1\out\tauri-target'
cargo check --offline --manifest-path player-p1/host/tauri-window/Cargo.toml
```

真实媒体路径由用户提供，探针通过环境变量注入并将结果写入 `evidence/manifests/media-capabilities.json`；DLL 路径通过 `LUMORA_LIBMPV_DLL` 注入。远程探针只接受 `LUMORA_P1_REMOTE_CONFIG` 与 `LUMORA_P1_SECRET_FILE`，不会从命令行读取秘密。Tauri 与 native helper 的真实运行需要 Windows GUI 用户会话和 WebView2 可创建的临时数据目录。

2026-10-25：`run-tauri-bridge.py` 必须在普通 Windows Default 桌面运行，受限 Codex 桌面仍会建窗失败。它使用现有 `player-p1/out/tauri-target/debug/lumora-player-p1-tauri.exe`，不会自动构建/递增版本/打包。`--reuse-db <player-p1/evidence/local 下某次 events.db>` 可重复同库跨应用重启检查。每次生成新时间戳目录，不覆盖旧证据；通过条件含真实前端结果、open request/session 关联、序号/终态、engine、重放后数据库、子进程自然退出。当前最终证据索引为 `evidence/manifests/p1-targeted-20261025.json`。

2026-10-26补充：ACL/DPAPI已在普通用户上下文实际读取，真实AList鉴权/媒体/故障证据见报告15。以下命令在player-p1目录、普通目标桌面运行；不手动执行或重定向read-remote-secret.ps1。凭据始终只放本机DPAPI文件。

```powershell
node probes/remote-acceptance.mjs
python probes/run-local-capabilities.py
python probes/dependency-inventory.py
python probes/summarize-evidence.py
node --test tests/ipc-replay-concurrency.test.mjs
```

remote-acceptance固定目标资源，端口为临时实验传输；remote-webdav HTTP前置检查不能代替它。每次运行新建时间戳目录；报告15列明验收使用的具体运行，不自动把最新或曾经PASS的记录当作全面通过。
