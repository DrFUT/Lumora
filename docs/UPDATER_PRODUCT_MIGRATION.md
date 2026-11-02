# Lumora 正式更新布局迁移验证（2026-10-17）

后续 optimized Release 验收、完整 payload 修复及历史安装证据见 [UPDATER_RELEASE_ACCEPTANCE.md](UPDATER_RELEASE_ACCEPTANCE.md)。下文保留本阶段 debug 安装包记录，不能替代 Release 或历史二进制迁移结果。

本报告覆盖当前工作区的正式代码集成，取代 `UPDATER_RECOVERY_IMPLEMENTATION.md` 中“正式链路仍未接入”的历史状态。隔离 Rust fixture 与真实 Tauri/NSIS 安装包的结果分别记录；测试使用独立产品名 `Lumora Launcher E2E`、identifier `com.lumora.launcher-e2e`、测试公钥和本地 HTTP，不是生产发布验收。

## 已接入的代码

| 文件 | 职责 |
|---|---|
| `src-tauri/src/launcher.rs`（新增） | 正式协调器、双槽状态、进程锁、独立安装、健康确认、回退、旧布局快照、显式状态修复 |
| `src-tauri/src/bin/lumora-launcher.rs`（新增） | 独立 Launcher 程序、失败时明确修复提示 |
| `src-tauri/src/main.rs` | 版本 EXE 直接启动转交根 Launcher；主进程持有 application.lock；仅 debug 的入口崩溃注入 |
| `src-tauri/src/lib.rs` | 官方下载验证后交给独立协调器；前端及真实数据库 IPC 健康确认 |
| `prototype/app.js` | 现有 UI 初始化和显示后调用健康确认，不改媒体业务 |
| `src-tauri/nsis/installer.nsi`（新增） | 不可变版本目录、旧布局迁移、稳定入口、快捷方式、原子 Launcher 修复、保留用户数据的卸载 |
| `src-tauri/tauri.conf.json` | 正式打包接入模板；维持原公钥与占位更新地址，禁止降级 |
| `src-tauri/Cargo.toml` / `Cargo.lock` | 独立二进制及校验依赖 |
| `src-tauri/build.rs` / `capabilities/default.json` | 嵌入公钥和健康命令权限 |
| `tools/lumora_product_update_e2e.mjs`（新增） | 真实安装包、WebView2 IPC、数据库、安装失败与恢复测试 |
| `tools/lumora_product_test_build.mjs`（新增） | 隔离版本配置构建三个真实 NSIS 包和 stock 单目录包；仅传测试私钥路径给 Tauri |
| `tools/lumora_launcher_e2e.mjs` | fixture 清理仅按项目内完整 EXE 路径/PID；不按进程名称误杀 |
| `.gitignore` | 新代码可审查；运行产物及私钥保持忽略 |

其余原有 updater UI、协议脚本和文档延续前阶段。不修改媒体源、扫描、播放器、TMDB 业务。

## 安装布局和启动关系

旧布局是安装根 `app.exe` 和相邻资源；新布局如下：

```text
<安装根>/
  app.exe                     稳定独立 Launcher
  uninstall.exe
  launcher-state.0.json       带 SHA-256 的完整状态提交
  launcher-state.1.json       另一代完整提交
  launcher.lock              协调器生存期排他句柄
  application.lock           真实 Tauri 主进程排他句柄
  installation.lock          NSIS 独立生存期排他句柄
  versions/<SemVer>/
    app.exe                   真实 Tauri 应用
    service/, repository/, scanner/, runtime/, migrations/
    .complete                 最后完成标记，内容为版本号
  .staging/<SemVer>/          未发布版本
  .updates/installer.exe      已验证的原始签名安装包
  .updates/job.json           版本/hash/签名
  launcher.log
```

桌面、开始菜单、安装后启动及关联入口均指向根 `app.exe`。直接打开版本 EXE 也转回根。Launcher 启动候选后等待前端完成初始化、真实 `channel_list`/`library_list` 成功，校验 token/version/PID，再观察存活 3 秒。45 秒未完成或退出则回退。进程创建成功不能算健康。正常 Launcher 在健康提交后退出，实际应用独立持有运行锁。

未提交候选另持有协调器的 Windows 进程句柄，独立观察持久化状态。协调器在提交前退出，候选主动退出（上限 60 秒，不依赖主协调器存活）；提交成功则结束观察，正常应用不受 Launcher 退出影响。下次启动遇到 pending 且运行锁尚未释放时，最多等待 5 秒；仍被占用则明确停止并提示关闭未确认进程再恢复，绝不同时运行两个版本。

用户数据库和配置继续使用原 identifier 对应的 `<app_data_dir>/Lumora/`，不随版本移动。测试数据库覆盖只存在于 debug 构建。程序回滚不回滚数据库、不清除用户数据。

## 更新状态与恢复

真实调用链：现有前端 → `updater_check` → Tauri updater 2.10.1 → `download` 的 Minisign 验证 → 同一字节 SHA-256 → 可信签名 comment 中唯一 `version:` 绑定 → `launcher::handoff` → 独立根 Launcher → 再次验证固定公钥、hash、签名和版本 → 比较活动版本 → NSIS `/S /UPDATE /NS /D=<运行安装根>`。

安装器只写 `.staging`，写完资源及 `.complete` 后目录 rename 到 `versions`，不会覆盖旧版。状态含 `generation/active/previous/pending/rejected`。双槽交替写，文件 sync 后用 Windows `MoveFileExW(REPLACE_EXISTING|WRITE_THROUGH)` 替换，只有持久化成功才更新内存 generation。选择最高有效提交；一个槽损坏仍可读另一槽。两个槽损坏时明确停止，不推测活动版本。

`active=旧版` → 持久化 `pending=新版` → 安装/健康检查 → 成功提交 `active=新版,previous=旧版,pending=空`；失败或下次启动发现 pending → 隔离该候选 → 启动旧版。全部版本保留。拒绝版本不在普通启动时反复重试；恢复次数有界。NSIS 独立持有 installation.lock，协调器被杀但安装器仍在运行时禁止并发恢复。

旧布局通过安装器调用迁移组件，仅快照已知二进制和资源树。快照完成后保留旧入口，并原子替换根 Launcher；不先卸载、不遍历用户媒体目录。`.legacy-layout` 标记覆盖入口替换中断后的重试。真正历史二进制没有健康 IPC，因此旧快照只能作为已安装恢复目标存活检查，日志明确注明不能视为新版健康确认。

可信安装器支持 `/S /REPAIRLAUNCHER /D=<安装根>`：先提取 `.launcher-repair.exe`，再原子替换根入口；替换被拒绝返回 18，原入口不删。版本更新不会自动覆盖 Launcher；需要受控修复安装器升级其自身。状态同时损坏时，停止所有该安装的进程，再使用可信根 Launcher `--lumora-repair-state <人工确认的已知可用版本>`；保存坏槽副本，隔离更高版本，然后正常启动。不能把这个人工步骤描述为自动修复。

## 本轮命令及证据

本地产物根：`.rc-runtime/product-launcher-e2e/`；不提交安装包、运行日志、测试私钥。

- `node tools/lumora_product_test_build.mjs`：实际构建 debug 1.0.0/1.0.1/1.0.2 NSIS 和 stock 单目录 NSIS；日志 `final-build.log`。
- 构建脚本从源码生成隔离配置和故障 hook，不依赖此前忽略目录中的配置；仅要求既有测试 key pair（`test-signing.key` 与 `.pub`），绝不回退到生产 key。`node tools/lumora_product_test_build.mjs --prepare-only` 已执行通过，只准备测试配置，不签名、不构建、不生成密钥。
- `package-build.json`：记录构建前后相同的源码指纹及三个安装包 SHA-256；产品 E2E 开始前核对两者，避免用旧安装包验证新源码。
- `node tools/lumora_product_update_e2e.mjs`：真实 Windows NSIS/WebView2/IPC；逐用例结果 `product-results.json`，先前失败运行归档为 `product-results-before-*.json`；每个安装 `cases/<case>/launcher.log`。
- 定向复验可设置 `LUMORA_PRODUCT_E2E_CASE` 为用例名子串，仍强制执行真实基础安装和数据准备；结果写独立 `product-results-focused.json`，不覆盖完整套件结果。定向结果不能冒充完整重跑。
- `node tools/lumora_launcher_e2e.mjs`：另一个隔离 fixture 套件，结果 `.rc-runtime/launcher-recovery-e2e/results.json`，不得替代产品结果。
- `cargo test --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target --lib launcher::tests`：7/7，通过双槽交替、临时文件持久化失败、真实 Windows 文件锁拒绝原子替换、坏 checksum/非法版本、单/双槽损坏、pending 恢复、不完整目录排除。
- 同命令筛选 `updater_tests`：3/3。
- `cargo check --offline --release --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target --bins`：最新协调器观察逻辑的 release 编译通过；`release-check.log`。不将编译检查计入 Windows 更新 E2E。
- `node --test tools/updater_protocol_check.test.mjs`：3/3。
- `npx playwright test tests/updater.spec.ts --workers=1`：2/2。
- `npx playwright test tests/window-chrome.spec.ts tests/media-settings.spec.ts tests/smoke.spec.ts --workers=1 --timeout=60000`：6 通过，主页 smoke 在 `page.goto(..., waitUntil=load)` 超时；页面快照已有主页，远程 picsum 占位图片阻塞 load。未改产品/原测试；临时包装相同 smoke 并仅阻断 picsum 后 1/1 通过：`npx playwright test --config .rc-runtime/product-launcher-e2e/smoke.config.ts`。原始失败记录保留 `ui-regression.log`。

本轮已修正实际暴露的问题：NSIS 保持 staging 为当前目录导致目录 rename 失败；可选故障 hook 遗留错误标志；卸载遍历变量被 NSIS 宏覆盖；ACL 测试在拒绝权限期间枚举目录；并发普通 Launcher 锁竞争误报；Launcher 修复删除旧入口的风险。失败运行没有删除或改写成通过。

本轮 fixture 于 `2026-10-17T10:02:06.075Z` 重跑 13/13，独立记录于 `.rc-runtime/launcher-recovery-e2e/results.json`。下表使用随后重新构建的实际产品包；不沿用 fixture 数量作为产品验收。

## 真实产品测试结果

2026-10-17 本轮完整运行 **18/18 通过，进程退出码 0**；逐项原始记录见 `.rc-runtime/product-launcher-e2e/product-results.json`，控制台记录 `final-e2e.log`。均使用实际 Windows NSIS/Tauri/WebView2，故障开关只在隔离 debug 配置生效。这里的“通过”按每行的具体预期判断，**双槽同时损坏的安全停止与人工修复不是自动恢复**。

| # | 实际执行项 | 本轮结果和证明范围 |
|---|---|---|
| 1 | 安装 1.0.0、启动及前端/数据库健康 | 通过，真实 IPC 返回 1.0.0，双槽初始化 |
| 2 | 无更新、降级、非法版本、断网、下载中断、错 hash、错签名、签名版本重放 | 8 个场景通过；无更新提示隐藏；非法更新未安装，旧版继续可用 |
| 3 | 准备并读取真实库、播放记录、设置 | 通过，SQLite integrity_check=ok |
| 4 | 签名包 1.0.0→1.0.1、独立重启、健康提交 | 通过，active=1.0.1、previous=1.0.0；旧 EXE hash 和根 Launcher hash 不变 |
| 5 | 新版进入 Tauri 前立即退出 | 自动回退 1.0.0；随后两次普通启动不重试已拒绝候选；数据正常 |
| 6 | 新版真实健康 IPC 中崩溃 | 自动回退 1.0.0；核心 IPC、数据正常 |
| 7 | 新版健康确认超时 | 等待真实 45 秒后自动回退；数据正常 |
| 8 | 候选发布后、启动前强杀 | 下次根入口启动识别 pending 并恢复 1.0.0 |
| 9 | 新版仍在运行时只杀协调器 | 新版自行观察 OS 句柄并退出；下次启动恢复 1.0.0，日志和数据核对通过 |
| 10 | NSIS 真实写入后受控返回 ERROR_DISK_FULL(112) | 自动恢复旧版；旧文件 hash 不变，失败候选无 .complete；不是实际填满卷 |
| 11 | 真实 Windows ACL 拒绝 staging 写入 | 自动恢复旧版；旧文件 hash、数据完整；测试结束移除仅本用例 deny ACE |
| 12 | 真实 NSIS payload 写入期间强杀相关进程 | 下次启动恢复旧版；未完成文件留在 staging，用户数据可读 |
| 13 | 两个并发普通 Launcher 启动 | 返回 [0,0]，活动应用继续使用且状态不变 |
| 14 | 连续 1.0.0→1.0.1→1.0.2 | active=1.0.2、previous=1.0.1，三个完整版本均保留，数据正常 |
| 15 | 桌面/开始菜单、卸载、重装 | 两个真实 .lnk 均指向安装根 app.exe；卸载退出 0，重装可启动，外部用户数据保留；另一次定向运行已验证先升级到 1.0.1 再卸载重装 |
| 16 | 单槽/双槽状态损坏 | 单槽自动恢复；双槽启动退出 2、保留文件，显式指定 1.0.0 修复后可启动并读取数据 |
| 17 | 根入口被锁/损坏时可信安装器修复 | 锁定替换退出 18 且原 hash 不变；破坏仅测试入口后修复成功、恢复原 hash，并正常启动 |
| 18 | 平铺 NSIS 安装迁移、健康提交、回退快照 | 无需卸载；旧 EXE 快照 hash 不变；新版提交成功后注入启动失败，回退旧版、数据正常；仅证明当前源码 stock 平铺包 |

数据证据来自真实 SQLite `library/playback_state` 记录与真实 `player_config_get` IPC：库名 `Rollback test library`，位置 123 秒、时长 3600 秒、测试播放器设置不变。未对用户日常数据库进行故障注入，也未宣称这些测试覆盖实际媒体播放或未来不兼容的 schema 迁移。

安装包构建完成时间 `2026-10-17T10:15:39.930Z`，源码指纹 `dffc0f0ce3ae2fe2e1bb8b38e460da1d78d895bc1ff2b068b9aa486cbb2204d8`。三个包的 SHA-256：

```text
1.0.0 72b22681b386c874929112281aff46b2827b9de3d73054adacb9cf99fb2c7b55
1.0.1 b12445ec8dfbf530599b1f98899923bd94b8c1c61168e53c59e2fe6c49076714
1.0.2 5231f01d24ce638e421ee8793f1b6413d54a1ed75668c48d8979ae882b70a7e9
```

测试脚本随后加强了真实下载进度采集和“升级后卸载重装”。定向运行 **4/4 通过**，独立记录 `product-results-focused.json` 与 `focused-e2e.log`，不覆盖以上完整运行。命令（PowerShell）：

```powershell
$env:LUMORA_PRODUCT_E2E_CASE='normal signed NSIS|desktop and start menu'
node tools/lumora_product_update_e2e.mjs
```

这四项为真实基础安装、数据准备、正常更新、升级后入口/卸载重装。真实 `updater_progress` IPC 采样从 2,031,493 字节持续增加至 41,074,095/41,074,095 字节；随后签名/hash/版本验证、NSIS 安装、独立重启及健康提交成功。两个升级后的快捷方式指向根 Launcher，卸载返回 0，再装 1.0.1 后可读原数据。此为在完整运行之后进行的专项复验，不将两组数字相加为 22 个独立用例。

最终检查本项目两个测试根目录中的 EXE 进程为 0，测试 HTTP/CDP 端口未继续监听；保留安装包、失败 staging 与日志用于审查，没有删除正式安装或用户数据。

## 正式接入与仍未验证的边界

稳定入口、版本目录、双槽提交、独立安装协调、健康确认、回退、NSIS 迁移/卸载和根入口修复均已接入**正式源码和默认打包模板**，并用测试身份的真实安装包运行。`tools/lumora_launcher*.rs` 仍是独立原型，不再承担上述正式实现；原型额外故障组合不能直接算作正式产品通过。

明确未执行：历史已发布平铺二进制升级；真实 release 优化安装包的运行闭环（本轮只有 release 编译检查）；真实 HTTPS/生产信任根；真实物理空间耗尽、系统断电；并发卸载/启动、两个独立安装任务竞争的正式包故障注入；完整损坏 payload 的专用修复。没有将这些项目写成通过。

## 限制和发布门槛

1. 本地 HTTP、独立测试 key、debug 实际安装包不等于 production release + HTTPS 的发布验收；无服务器部署、正式地址、生产密钥或正式发布。
2. 真实系统断电、内核崩溃、物理磁盘耗尽、杀毒隔离、per-machine/UAC 环境未验证。受控磁盘满是在真实 NSIS 写完 payload 后返回 ERROR_DISK_FULL，不是填满系统盘，也不证明所有文件系统断电语义。
3. 双槽都坏、持续只读或不能持久化时保留全部版本并安全停止/明确修复；不能承诺所有状态损坏均自动恢复。
4. 健康确认是 UI+数据库读取+3 秒存活，不是全媒体播放覆盖或长期进程监督。提交后稍晚崩溃在下一次启动检测；不承诺运行中无限自动重启。
5. 跨版本数据库 schema 向后兼容仍需发布约束；当前包只递增版本号、同一 schema。不能据此证明将来破坏性 schema 升级可程序回滚。
6. 旧版完整目录均保留，无自动垃圾回收；需预留下载、展开、迁移快照及旧版同时存在的空间。失败 staging 保留以便诊断；同版本重试可能需要人工清理仅属于该失败任务的 staging。
7. Windows 卸载注册表 DisplayVersion 是最近安装候选版本，回退后以程序 IPC/状态 active 为实际版本；同版本完整目录默认不覆盖，损坏 payload 的完整修复仍需后续专用流程。生产上线前需收口修复 UX。
8. 最新平铺安装迁移测试使用同源 stock 模板包；没有用用户日常安装或其数据进行风险试验，也不能替代历史已发二进制兼容性验收。
9. Launcher 固定信任根，密钥轮换需同时规划可信修复安装器。生产密钥备份状态未审验。Updater 签名不需要 Authenticode 证书；Authenticode/SmartScreen 是后续独立能力，不能替代 updater 签名。
10. 正式包已分别实测候选目录发布后启动前的强杀，以及候选运行、健康确认前只杀协调器；后一场景中候选独立退出，下次启动回退。提交状态的极窄文件系统窗口、真实系统断电没有做同等强杀覆盖；双槽持久化失败另由 Windows 文件锁回归验证，不冒充断电测试。
11. 平铺布局迁移包版本应严格高于旧版；相同版本名不能同时代表旧快照与不同的新 payload。不得覆盖同版本目录以绕开此约束。卸载与另一个进程恰好同时启动的竞态尚未故障注入。

正式产品的本地版本切换/恢复主链路已验证，当前仍不宣布可发布或具备生产服务器配置验收条件。下一步先审查本报告及迁移/修复边界，准备可供隔离测试的历史安装包，完成 release 安装包与历史安装升级验收，收口损坏 payload 修复和 Launcher 信任根维护流程；再进入另行授权的生产信任根与 HTTPS 配置阶段。没有读取/生成/覆盖生产私钥、配置生产地址、部署服务器或发布版本，本阶段至此停止。
