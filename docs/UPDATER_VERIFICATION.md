# Lumora updater 发布前验证报告

> 最新 Release 验收与 payload 修复见 [UPDATER_RELEASE_ACCEPTANCE.md](UPDATER_RELEASE_ACCEPTANCE.md)；本文件保留较早阶段的测试结论。

> 历史阶段记录：下文的原位安装结论保留为当时实测。当前版本目录与正式 Launcher 迁移进展、真实安装包故障测试见 [UPDATER_PRODUCT_MIGRATION.md](UPDATER_PRODUCT_MIGRATION.md)。

验证日期：2026-10-17，Windows x64 26100。范围仅为现有软件内更新实现的审计、修复和验证；没有发布正式版本，没有部署远端服务器。

## 发布判断

**暂不能正式发布。** 本地隔离的真实 Windows NSIS 更新闭环已完成，安装前的安全拒绝路径已实测；但当前官方插件的安装器启动失败处理和 NSIS 原位安装不提供自动恢复/回滚，未达到“更新失败不会损坏当前可运行版本”的完整要求。生产 updater 密钥和真实 HTTPS endpoint 也尚未准备就绪。

这里的“闭环完成”仅指下面记录的独立 debug 测试安装：真实应用、Rust IPC、网络下载、密码学验证、NSIS 执行、旧进程退出、自动启动新进程。不是 mock 页面或协议脚本；也不等于正式 release 构建、真实服务器和故障回滚全部通过。

## 实际架构与调用链

- Tauri 2.12.0；`tauri-plugin-updater` 2.10.1；Tauri CLI 2.12.0；bundler 2.10.0。
- 前端为现有 `prototype/index.html`、`app.js`、`styles.css`，不是 React/Vite。
- Windows x64 NSIS；当前正式配置仍为 `productName: MyCinema`、`identifier: com.mycinema.app`、版本 1.0.0，本次未改名或提升正式版本。
- 当前版本由 `app.package_info().version` 提供。插件默认比较 `release.version > current_version`，只接受更高 SemVer。
- 启动后 1.2 秒在真实 `window.__TAURI_INTERNALS__` 存在时静默检查；设置 → 系统 → 软件更新可手动检查。无更新不打开页面、不弹窗。
- UI → `window.LUMORA.invokeSafe` → Tauri command ACL → `updater_check` / `updater_install` / `updater_progress` / `updater_version` → Rust updater 插件。没有通过独立脚本代替更新验证。
- 检查时 `app.updater_builder().build().check()` 解析静态清单，插件优先查 `windows-x86_64-nsis`，兼容 `windows-x86_64`。
- 下载时真实 `Update::download()` 先用固定公钥验证下载字节及 Minisign 全局签名；应用随后对返回的同一字节数组计算 SHA-256，再要求签名可信注释中的唯一 `version:` 与清单版本完全相同，最后才调用 `Update::install(bytes)`。
- 进度来自真实下载 chunk 回调，UI 每 250ms 通过 IPC 读取。更新状态以原子 guard 防止检查/安装并发；失败后清除待安装任务。
- 检查 10 秒、连接 10 秒、下载 15 分钟超时。前端等待 Rust 真实结果，避免 bridge 默认 15 秒使 UI 提前失败而 Rust 继续更新。release 客户端强制 HTTPS，含重定向后的请求；debug 隔离测试允许回环 HTTP。

### 签名格式与安装参数

`plugins.updater.pubkey` 是 Base64 编码的 Minisign 公钥文本。清单 `signature` 放 Tauri `.exe.sig` 文件全文（该文件本身为 Base64 编码的四行 Minisign 签名文本），不是签名 URL、SHA-256 或 Authenticode 签名。

插件 2.10.1 使用 `minisign_verify::PublicKey::verify(data, signature, true)`；不仅校验包内容，也校验 trusted comment 的全局签名。CLI 2.12.0 构建签名自动包含 `version:<版本>`。插件 2.10.1 配置没有 `requireSignedVersion`，应用显式补上版本绑定校验，不能把新 CLI 的选项直接当作此插件已支持的配置字段。

Windows 默认 passive 模式参数为 `/P /R /UPDATE /ARGS`，保留应用启动参数。NSIS 成功后通过 `/R` 和 `RunAsUser` 重新启动安装目录里的程序。应用没有另行调用前端 relaunch。

**安装失败风险：** 插件调用 `ShellExecuteW` 不检查返回值，随后立即 `std::process::exit(0)`；不等待安装器退出、不监督安装成功。NSIS 在原目录覆盖文件，没有事务备份/回滚。不能将 Rust 的 `install(...).map_err(...)` 解释为已捕获安装器启动失败或安装过程失败。

审计依据是本机实际使用的官方 crate 源码：`tauri-plugin-updater-2.10.1/src/updater.rs`（check、download、verify_signature、Windows install_inner）、`src/config.rs`；`tauri-cli-2.12.0/src/bundle.rs`、`helpers/updater_signature.rs`；`tauri-bundler-2.10.0/src/bundle/windows/nsis/installer.nsi`。这些依赖源码未修改。

## 本阶段修复及涉及文件

| 文件 | 修复/用途 |
|---|---|
| `src-tauri/src/lib.rs` | 真实下载 SHA-256、签名版本绑定审计及测试；并发操作 guard；失败清除 pending；运行时版本来源；检查/连接/下载超时；release 强制 HTTPS |
| `prototype/app.js` | 下载/检查等待 Rust 真实结果；检查与安装互斥；清除旧提示；失败恢复可检查状态 |
| `tools/updater_protocol_check.mjs` | 对齐官方清单 schema，校验 SemVer/hash/平台/签名版本文本与 detached 内容，明确不执行密码学验签 |
| `tools/updater_protocol_check.test.mjs` | 协议检查器的有效/非法输入回归 |
| `tests/updater.spec.ts` | 无更新和有更新/进度的 UI mock 回归，明确不是 native E2E |
| `tools/updater_windows_e2e.mjs` | 本地隔离真实 Windows 验收脚本；校验独立标识/配置，故障注入及成功安装重启证据 |
| `docs/UPDATER.md` | 准确部署 schema、实际文件名、缓存、发布、签名环境变量与密钥迁移说明 |
| `docs/UPDATER_VERIFICATION.md` | 本报告 |
| `.gitignore` | 纳入 updater 说明与测试，继续排除私钥 |

现有实现中已经涉及的其他文件保留：`prototype/index.html`、`prototype/styles.css`、`src-tauri/Cargo.toml`、`Cargo.lock`、`build.rs`、`capabilities/default.json`、`tauri.conf.json`。它们负责 updater UI、依赖、命令权限、插件公钥/endpoint 与构建产物。工作区原有 `.lumora-updater.key.pub` 是公钥，不是生产私钥。本次没有重写业务模块、修改媒体库功能或升级正式应用版本。

## 实际验证记录

### 编译、单元及 UI 回归

| 命令 | 结果/限制 |
|---|---|
| `cargo check --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target` | 通过；已有 `discover_scan` dead-code 警告 |
| `cargo test --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target updater_tests` | 3 通过：真实下载字节 hash helper、清单 hash 格式、签名版本绑定；最初测试缺少 Digest trait 导入，修正后通过 |
| `node --test tools/updater_protocol_check.test.mjs` | 3 通过；合成协议样例，不代表密码学验签或安装通过 |
| `node --check prototype/app.js`、`node --check tools/updater_protocol_check.mjs`、`node --check tools/updater_windows_e2e.mjs` | 通过 |
| `npx playwright test tests/updater.spec.ts --workers=1` | 2 通过；mock IPC UI 测试 |
| `npx playwright test --workers=1` | 沙箱内 58 通过、1 失败，WebDAV source 创建后未出现卡片；同次加载的旧 Node 测试也出现凭据存储失败信息，不能称全套通过 |
| `npx playwright test tests/media-sources.spec.ts --grep 'WebDAV source' --workers=1`（沙箱外） | 1 通过，确认该项在真实 Windows 权限环境正常；未改动 WebDAV 代码 |
| `$env:CARGO_TARGET_DIR='D:\MyCinema\.cargo-target'; cargo tauri build --no-bundle` | 最终代码 release 编译通过；不是安装 E2E。未指定 target-dir 的最初尝试因全局 `D:/cargo-target` 写权限失败 |
| `git -c core.whitespace=cr-at-eol diff --check` | 通过；普通 diff --check 将原有 CRLF 文件新增行的 CR 标为尾空格，未为此全仓换行 |
| `cargo fmt --check` | 未通过：现有 build.rs/player.rs/scan_scheduler 等存在格式差异；未为 updater 任务改写无关文件 |

### 真实 Windows 隔离安装环境

- 安装目录：`.rc-runtime/updater-e2e/install`（在工作区内）。
- 产品名：`Lumora Updater E2E`；应用标识：`com.lumora.updater-e2e`，独立于正常应用。
- 数据库：`.rc-runtime/updater-e2e/isolated.db`；测试用户数据由独立应用标识隔离。
- 新生成的临时测试 key 放在工作区外的受控本地产物目录；未读取现有私钥，未覆盖现有 key，未将临时私钥放入仓库/服务器/本报告。临时 key 无密码，仅供隔离验收，禁止用于生产。
- 本地 HTTP 服务仅绑定 `127.0.0.1:18765`；WebView2 CDP 19222 只用于本地自动化，测试结束进程关闭，不写入产品配置。
- 测试使用真实 debug NSIS 包（约 25.77 MiB），而非替代应用/仅页面。最终安装后的 EXE `FileVersion`、`ProductVersion` 均为 1.0.1。
- 旧包 SHA-256：`6ff2caa5636f2caeb81d06b9eaf442263cdfa17136a1c96b8b795c778ae99361`。
- 新包 SHA-256：`578a9d577ca4d36f6fba65a8d784e723c28d04abac210f64976a4bf5f1a35c49`。

构建与执行命令（临时密钥路径以变量代称，配置/密钥均不进入正式应用配置）：

```powershell
$env:CARGO_TARGET_DIR = 'D:\MyCinema\.cargo-target'
$env:TAURI_SIGNING_PRIVATE_KEY = '<独立临时测试 key 文件路径>'
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
cargo tauri build --debug --bundles nsis --config D:/MyCinema/.rc-runtime/updater-e2e/old.json
cargo tauri build --debug --bundles nsis --config D:/MyCinema/.rc-runtime/updater-e2e/new.json
```

两份局部配置分别覆盖 version 为 1.0.0 / 1.0.1，并覆盖独立 identifier、productName、临时公钥、localhost endpoint、`dangerousInsecureTransportProtocol: true`、`bundle.useLocalToolsDir: true`。它们没有修改正式 `tauri.conf.json`。构建器首次从 GitHub 获取 NSIS 在沙箱内及沙箱外均 `timeout: global`；经授权复用本机 NSIS 缓存到 `.cargo-target/.tauri/NSIS` 后构建成功。曾有一次重复打包提示 bundle type 已被 patch；最终重新编译的两包无此警告，且实际 NSIS 平台清单查找/更新成功。

故障 fixture 命令：`rustc --crate-name updater_failure_fixture .rc-runtime/updater-e2e/failing-installer.rs -o .rc-runtime/updater-e2e/failing-installer.exe`；`cargo tauri signer sign --private-key-path <临时 key> --app-version 1.0.1 <fixture.exe>`。非法 EXE fixture 仅含 MZ 头；失败执行 fixture 写测试标记后返回 42，不修改应用文件。

最初执行命令为 `node .rc-runtime/updater-e2e/run.mjs`（沙箱外，经授权）；脚本随后保留为 `tools/updater_windows_e2e.mjs`，并用 `node tools/updater_windows_e2e.mjs` 最终复验通过。最终运行进程 exit 0；15 个记录均按预期完成，**其中安装失败两项只是行为确认，不能算安全恢复要求通过**。

| 真实路径测试 | 实测结果 |
|---|---|
| 旧版安装 → 启动 | NSIS `/S /NS /D=<隔离目录>` exit 0，真实 IPC 报 1.0.0 |
| 启动自动检查、无更新静默 | 服务器记录到真实 latest.json 请求；状态 idle、发布提示隐藏、无错误文本 |
| 手动无更新 | 显示“当前已是最新版本”，未显示新版本 |
| 降级清单 0.9.9 | 拒绝；旧版 1.0.0 仍运行 |
| 非法 SemVer | 真实插件解析失败，未进入下载/安装 |
| 缺少 sha256 | 真实 Rust 检查失败，未进入安装 |
| 服务器断连 | 失败但应用和频道读取仍正常 |
| 连接后一直不返回响应 | 约 10 秒检查失败、状态释放，可重试；旧版可用 |
| 下载中断 | 65536 字节后断连，拒绝安装，旧 EXE hash 不变 |
| 正确内容、错误签名 | 插件报 `The signature verification failed`，拒绝安装 |
| 被篡改的安装包 | 插件签名校验失败，拒绝安装 |
| 正确签名但清单 hash 错误 | 下载完 27018257 字节，应用报 SHA-256 不一致，拒绝安装，证明校验在真实更新流程执行 |
| 把 1.0.1 签名包伪装为清单 1.0.2 | 真实签名通过后被版本绑定检查拒绝，防止较旧包配虚高版本重放 |
| 上述下载失败后的重试 | pending 已清除；直接再次 install 被拒绝；重新 check 可继续；旧 EXE hash 不变，真实 channel_list 正常 |
| 签名正确但安装器不可执行 | 旧进程仍退出 0；文件未修改；未自动恢复，测试手动启动旧程序后可用。**不满足自动恢复要求** |
| 签名正确、可执行但返回失败的 fixture | fixture 确实执行并写标记/返回 42；旧进程退出，未自动恢复；旧文件未变，手动启动可用。此 fixture 未模拟写到一半的 NSIS，不能证明回滚 |
| 有新版本 → 下载进度 | 真实 UI 显示 Lumora 1.0.1，观测下载 262144 / 27018257 字节，UI 百分比实际显示 9%，有截图 |
| 完整签名 NSIS 安装 → 自动重启 | 旧 PID 8976 退出；安装目录 EXE hash 改变；脚本没有启动新版本进程，由 NSIS `/R` 自动启动 |
| 新版运行检查 | 真实 `updater_version` = 1.0.1；channel_list、library_list 均 ok，主页可见，设置页显示当前版本 1.0.1 并截图；不是用户媒体播放/所有核心功能的全覆盖测试 |

本地证据：`.rc-runtime/updater-e2e/results.json`、`requests.json`、`download-progress.png`、`new-version-running.png`、`failing-installer-ran.txt`，保留在被忽略的验收产物目录。测试已关闭自己的应用/服务；原先 `.rc-target-public-check/release/app.exe` 实例 PID 23384 未终止、未替换。

## 服务器部署准备

继续采用现有 2C2G / 4Mbps Windows 服务器静态 HTTPS 托管，不增加数据库、Docker、账号、CDN 或网站。实际可选择现有静态服务器的一个目录作为站点根；路径由服务器现有环境决定，不依赖本开发机目录。

```text
<静态站点根>/
└── update/
    ├── latest.json
    ├── MyCinema_1.0.1_x64-setup.exe
    └── MyCinema_1.0.1_x64-setup.exe.sig
```

准确清单 schema、完整示例和发布步骤见同目录 `UPDATER.md`。顶层 `version` / `sha256`，平台 `windows-x86_64-nsis` 下 `url` / `signature`，建议同时写 notes、pub_date；无必需顶层 download_url。`.sig` 为发布留档，客户端从 JSON 读取其全文，不另外下载签名文件。

客户端配置位置：`src-tauri/tauri.conf.json` → `plugins.updater.endpoints`，请求 `https://<真实 HTTPS 主机>/update/latest.json`。当前仍为占位地址；没有声称已部署，也没有构造可访问的假域名。`latest.json` 返回 `Cache-Control: no-store` 或 `no-cache, must-revalidate`；版本化 exe/sig 可长期缓存，不能覆盖同版本文件。

发布 1.0.1/1.0.2 时同步 Tauri config 和 Cargo crate version，以正式私钥构建，上传对应 exe/sig，计算 SHA-256，填 version/notes/pub_date/sha256/url/signature；先上传不可变文件，最后原子替换 latest.json。Tauri CLI build 使用 `TAURI_SIGNING_PRIVATE_KEY`（可为路径）及 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；`TAURI_SIGNING_PRIVATE_KEY_PATH` 是独立 signer sign 的选项，不是 build 的签名文件配置。

## 密钥与证书状态

**生产密钥未就绪。** 正式配置仍为现有测试公钥，未把临时 E2E 公钥写回正式配置。现有私钥未读取/导出/覆盖/提交；私钥仍被 Git 忽略。无法据此证明其加密强度或备份已完成。

安全迁移：在受控发布机的全新路径交互生成带强密码的正式 key，不用 --force；私钥和密码分开保管并离线加密备份，做恢复演练；仅将公钥写入客户端，再重新构建首发旧版及后续新版。私钥不得发给静态服务器。已分发测试信任根的客户端需手动迁移，不能直接从不受其信任的新 key 更新。

Updater Minisign/Ed25519 与 SHA-256 不依赖购买代码签名证书。Authenticode 可后续改善未知发布者/SmartScreen 提示，但不能替代 updater 签名，也不能解决安装回滚缺失。

## 尚未通过或尚未覆盖

1. 安装器启动/执行失败自动恢复：实测不满足；不得承诺安全回滚。需要在 updater 范围内增加能监督启动与安装结果、保留可恢复旧文件的安装策略，然后故障注入复验。当前阶段遵守“不重写已有实现”，未临时拼装未经验证的自定义替换器。
2. 真实 NSIS 写文件中途失败、断电、磁盘满、权限失败后的原子恢复：未验证，现有架构无事务保证。
3. 生产信任根、真实 HTTPS 证书/域名、服务器目录和缓存、远端 4Mbps 下载与生产 release 版本更新闭环：未配置/未验证；本地 HTTP debug 测试不能代替它们。release HTTPS/重定向策略已编译，但未在真实 TLS 服务器上动态验收。
4. 新版本核心烟测覆盖主页/真实频道与媒体库 IPC；未使用日常数据库、真实媒体或外部播放器做全面功能验收。
5. 初次 E2E 脚本测试后清理调用因应用关闭而等待；修改清理超时后最终运行 exit 0。证据记录的是测试步骤，而非把脚本静态解析当 E2E。

服务器部署前，用户需要确定一个可用 HTTPS 主机/证书及静态目录，完成受控正式密钥生成与备份，并确认安装恢复方案完成和复验。无需现在提供私钥给 Agent。以上阻断项完成后，再做正式签名 release 的隔离旧→新与真实服务器验收，最后由用户决定发布。
