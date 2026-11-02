# Lumora 1.1.0 发布实施与验收记录

状态：**本地生产候选包已构建；正式发布 BLOCKED，未完成。** 日期：2026-11-01。

最新 P4-D：已另行构建 **1.1.0-rc.2 / Player 0.0.7**，补入从精确源码构建的本地 Vulkan Loader；原 1.1.0 候选及 SHA-256 保留。正式发布仍 BLOCKED，见文末 P4-D。

本轮明确授权覆盖正式发布、提交、tag、push 与上传；未执行发布是因为验收和引擎分发材料尚未达到门槛，不是沿用上一轮禁止发布的限制。P3-G 的既有真实服务验收仍成立，不能替代本轮正式安装环境验收。

## 版本、源码与产品边界

独立发布源码：`D:\MyCinema\.rc-runtime\release-1.1.0\source`，基于已发布 v1.0.6 的 `da48e12343f67bd3b0b609cd7fa97fc0d3d74592`。从本机既有发布仓库安全克隆，没有 checkout/reset/clean/stash 原工作区。主工作区分支仍为 `feature/lumora-tv-mode`，HEAD `7a0e0f58527986e3c9146bf8561b8032e3ede738`。

发布源码中的 package.json、package-lock.json、Cargo.toml、Cargo.lock、Tauri 配置全部为 **1.1.0**。组件的 Cargo/Tauri 配置均为 **0.0.7**。原开发工作区的版本配置与未提交源码保持原状；不要在主工作区直接重跑旧测试 hook 作为正式构建。

Player 作为 Lumora 内部组件随包安装，不创建独立 Player 产品安装包。保留独立 P1 研发源码、测试、报告及历史证据。资源 hook 打包优化版 EXE、P1 Core/event、共享契约、Python helper、libmpv 和隔离 Python；Node 随主包提供。正式组件构建固定版本，拒绝覆盖已有保留目录；显式预构建输入必须匹配版本、release profile、大小和 SHA-256。

保留 identifier `com.mycinema.app` 与安装产品名 `MyCinema`，维持 1.0.6 的安装/数据兼容性；窗口标题为 Lumora，交付文件命名为 Lumora。保留稳定版搜索与元数据路径，没有混入 Cloud 或未发布更新器。现有更新器的测试信任根和占位地址未提升为生产配置。本轮不提供新的自动更新能力。

## 构建环境与命令

Windows x64；Rust/cargo 1.98.1；Tauri CLI 2.12.0；构建 Node 24.21.0；随包 Node 22.22.2；Python 3.14.0。两个组件均为 optimized release，未使用 --debug。

工作目录为独立发布源码，实际命令：

```powershell
$env:LUMORA_PLAYER_CARGO_TARGET='D:\MyCinema\.cargo-target'
$env:LUMORA_PLAYER_BUILD_ARCHIVE='D:\MyCinema\.rc-runtime\release-1.1.0\player-build-attempt-2'
node tools/build_player_runtime.mjs
$env:CARGO_TARGET_DIR='D:\MyCinema\.cargo-target'
$env:LUMORA_PLAYER_EXE='D:\MyCinema\.rc-runtime\release-1.1.0\player-build-attempt-2\production\0.0.7\lumora-player.exe'
$env:LUMORA_PLAYER_BUILD_RECORD='D:\MyCinema\.rc-runtime\release-1.1.0\player-build-attempt-2\production\0.0.7\build.json'
cargo tauri build --bundles nsis --config D:/MyCinema/.rc-runtime/release-1.1.0/local-tools.json -- --offline
```

local-tools.json 只启用已存在的本机 NSIS 工具缓存。未生成/覆盖签名私钥。安装包 Authenticode 状态为 **NotSigned**，不能把 SHA-256 称作代码签名。

首次 Player 构建因缺少图标失败，已补入主项目自有 Lumora 图标并在独立路径重建。首次主包虽 bundle 为 1.1.0，但 Cargo 仍为旧版，已拒收并移至 `rejected-attempt-1/`，保留大小/hash/原因；修正全部版本后重新构建，未将其当作正式产物。

## 当前候选产物

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `.rc-runtime/release-1.1.0/artifacts/Lumora_1.1.0_x64-setup.exe` | 71,165,896 | `620dd378d0fb0eee80ce6a0d8fcba3181b69895575039003730b5b819bfc4f78` |
| `.rc-runtime/release-1.1.0/player-build-attempt-2/production/0.0.7/lumora-player.exe` | 9,015,296 | `ce11a272c70e0df14e85fb561e5d6347b55b3b4138ebc622eeb0e3966a1daae6` |

候选包、SHA256SUMS、build-record.json 和 source-manifest.json 均本机保留。source-manifest.json 记录 255 个候选源码/资源文件的精确 hash；并不代表已经提交或得到发布许可。

## 测试与修复结果

| 检查 | 最终结果 | 原始日志（`.rc-runtime/release-1.1.0/`） |
|---|---|---|
| 播放器、历史、业务接口、进程归属定向 Node 测试 | 33/33 PASS | `directed-final.log` |
| 主项目 Node 回归 | 43/43 PASS | `main-node-tests.log` |
| 生产组件构建策略（版本固定、保留目录冲突、非法版本） | 3/3 PASS，先观察 RED | `build-policy-red.log` / `build-policy-green.log` |
| 主项目 Rust optimized 单元测试 | 15 PASS，26 ignored | `rust-tests-final.log` |
| 详情、hero、设置、窗口前端 | 22/22 PASS | `frontend-tests-final.log` |
| TypeScript | PASS | `typescript.log`（空输出，退出 0） |
| 实际 NSIS 文件级安装验收 | 17 PASS，4 项 GUI BLOCKED | `installer-files-7e744e2a-bfd2-4c7f-9701-f35b92e0a3b5/result.json` |

测试命令：

```text
node --experimental-strip-types --test tests/player-integration.test.mjs tests/playback-business.test.mjs tests/player-bridge.test.mjs tests/playback-history.test.mjs tests/playback-gateway-config.test.mjs tests/p3-process-ownership.test.mjs
node --experimental-strip-types --test tests/library-presentation.test.mjs tests/media-sources.test.mjs tests/webdav-gateway.test.mjs tests/scan-jobs.test.mjs tests/personal-library.test.mjs
node --test tests/player-runtime-build.test.mjs
cargo test --offline --release --manifest-path src-tauri/Cargo.toml --lib
node D:/MyCinema/node_modules/@playwright/test/cli.js test tests/detail-presentation.spec.ts tests/hero-actions.spec.ts tests/media-settings.spec.ts tests/window-chrome.spec.ts --workers=1 --timeout=60000
node D:/MyCinema/node_modules/typescript/bin/tsc --noEmit
node --experimental-strip-types .rc-runtime/release-1.1.0/installer_files_acceptance.mjs
```

26 个 ignored 是原有 strict-player 专用 fixture 测试的既定标记，不计入通过数量；本轮没有为了通过而新增跳过。合计 116 项 Node/Rust/浏览器测试通过，另有 17 项安装文件检查通过。

组装源码时曾遗漏既有事务 BEGIN 失败后的 depth 修复和历史 worker，原定向测试实际报错后补回已验收实现，随后 33 项全部通过。详情旧夹具仍预期按作品补写历史，与 P3 事件重试契约不符，已同步既有事件 ID/精确身份夹具；初轮 21 PASS/1 FAIL、定向复跑 15 PASS、最终完整 22 PASS 的日志全部保留。

## 实际安装、升级和卸载范围

使用当前候选安装器，安装到独立项目内目录，执行 `/S /NS /D=<精确路径>`。测试前确认没有 MyCinema 安装注册项会被替换；没有启动正式 app.exe，未移动、改名或替换真实用户数据。

| 项目 | 结果 | 已证实的范围 |
|---|---|---|
| NSIS 全新安装 | PASS | 真正执行安装器；安装文件完整，PE 版本 1.1.0 / Player 0.0.7 |
| Player 安装资源 | PASS | 59 个 manifest 文件大小/hash 匹配，运行后仍一致 |
| 随包服务初始化 | PASS | 使用安装目录 Node、Service、migrations，在独立数据库初始化 schema 10，integrity_check=ok |
| Python/helper/libmpv | PASS | 使用随包 Python，PATH 仅指向随包解释器；helper 和实际 DLL 可加载，无开发 Python 依赖 |
| 首次 GUI 启动 | BLOCKED | 缺少可用隔离 Windows 用户/VM，未执行 |
| 安装后本地/真实 AList/OpenList 视频与控制 | BLOCKED | P3-G 已通过，但本轮安装后二进制未实际播放，不能沿用为安装验收 PASS |
| 安装后事件/历史/精确进度及生命周期 | BLOCKED | 定向测试通过，安装后的实际 GUI 链路未验证 |
| 真实 1.0.6→1.1.0 安装器覆盖升级 | PASS（文件级） | 使用远端已核验 hash 的历史 1.0.6 安装包，再执行新安装器；资源/版本正确 |
| 历史库通过 GUI 迁移并继续播放 | BLOCKED | 没有用真实用户库做试验，也未以新建 schema 10 冒充历史升级 |
| 全新安装后卸载 | PASS（默认保留数据路径） | app.exe 被卸载，原用户数据 hash 不变 |
| 升级后卸载 | PASS（默认保留数据路径） | app.exe 被卸载，原用户数据 hash 不变 |

独立目录安装、升级、卸载与用户配置/数据库只读 hash 核验均实际执行；这不等于全新安装和升级的完整产品验收通过。没有点击“删除用户数据”选项。

## 未通过的发布门槛

1. **正式 GUI 安装验收环境不可用。** 当前执行账号不是管理员，Windows Sandbox 不存在，默认沙箱命令也在 setup refresh 阶段失败。生产版按设计忽略测试数据库覆盖。自动审批拒绝了“临时移开 `%APPDATA%/com.mycinema.app` 再恢复”的方案，理由是脚本失败可能导致用户数据被移位且应采用独立环境。该方案没有执行，已标记 NOT_RUN；随后完成了不碰用户数据的安装文件级替代验证。继续 GUI 验收需要可用的独立 Windows 账号或 VM。
2. **libmpv 分发材料不完整。** 实际 DLL SHA-256 `04e4d27dc385dc18ddd93fbe69c75e635b864f3c6ec53a9122df54c2f7842f4a`；查询实际库得到 mpv `v0.41.0-1227-ge471496c5`、FFmpeg `N-127893-g9a861e968`。构建参数没有 `-Dgpl=false`。原研究包只含头文件与二进制，P0 记录明确标注 research-only / redistribution not cleared。已从对应上游 commit 获取 6 份 Copyright/GPL/LGPL 文本并装入候选包，但完整对应源码、构建脚本与静态链接依赖的许可证清单尚未建立。许可证文本与链接不能替代缺失材料，不能直接将该研究 DLL 宣称可正式分发。需补齐对应源码分发方案；替换为经核实的其他引擎构建则会影响已验收引擎，需另做受影响回归。

独立只读代码评审未发现其他高置信源码/打包阻断问题，确认资源映射和预构建校验完整；指出的 CR 换行空白属于非阻断项，未在产物核验后悄悄改包内源码。评审不替代实际 GUI 或完整第三方许可证核验。

## GitHub 与清理

仓库 `DrFUT/Lumora`；目标 tag `v1.1.0`、Release `Lumora 1.1.0`，目前 **均未创建**。最后查询 Release 返回 release not found；此前 tag 查询也为空。原仓库使用 keyring 的 gh 身份可访问；Git HTTPS fetch 两次失败，本机历史发布仓库包含精确稳定 commit，发布源码从该仓库克隆得到。

没有发布 commit、tag、push、Release 上传或远端下载核验；因此没有可报告的 1.1.0 Release 地址和正式远端 hash 验证结果。此前 v1.0.6 Release 及 tags 均未修改。

`artifact-inventory.json` 列出 28 个候选安装包/组件证据（合计 972,311,302 文件字节），逐项记录路径、产品、版本、大小、SHA-256、已知远端匹配、回滚属性、显式路径引用和保留原因。没有将“未搜到引用”当作“没有引用”。

**删除清单为空，释放空间 0 字节。** 1.1.0 未通过远端核验，清理前置条件不成立。保留当前稳定回滚版本 1.0.6（安装器 hash `fb393452a74af2a4378631b1120ec2fad949010ad9800285d7bef98c845a3384`）、1.0.13/Player 0.0.7 测试证据、P1/P3 报告、所有未确认文件。没有删除源码、数据库、配置、媒体、运行时依赖、编译缓存或 Git 历史。

## 修改范围与下一步

主工作区仅新增本记录，并追加 P3_PROGRESS.md / P3_IMPLEMENTATION_PLAN.md 的发布阶段说明。原 `.git/index` SHA-256 仍为 `24567d6263edd4f4d2d120247b6bede4200a21400cdefdd70cc4437c31e537f0`，与开工备份相同；原 tracked 源码修改不覆盖。

独立发布树的变更包括：主/组件版本配置；bridge/playback-business、播放器 UI 连接；共享契约/历史事务/迁移 0009/0010；播放器业务 Rust 模块和已有 Player P1 必需源码；构建与 Python staging；相关测试和 license 文本。精确文件/hash 见 source-manifest.json，tracked 差异见该独立仓库 git diff；运行时二进制、凭据、服务数据库、私人媒体和测试运行证据不在候选源码清单中。

- [x] 工作区、稳定基线与版本冲突检查；保护原暂存区。
- [x] 组装选定集成源码；固定主 1.1.0 / Player 0.0.7 优化生产候选构建。
- [x] 定向、主项目 Rust/Node、前端与构建策略回归；实际安装文件级检查。
- [ ] 独立 Windows 环境中的正式 GUI 首启、真实本地/DAV、历史库升级和生命周期验收。
- [ ] 完成当前引擎的对应源码/构建/第三方分发材料。
- [ ] 门槛通过后再做源/包最终审查、发布提交、tag/push、Release 上传及下载 hash 核验。
- [ ] 远端核验后才评估逐项旧产物清理；目前全部保留。

结论：已完成可安全推进的生产候选构建与安装器文件验收，**Lumora 1.1.0 尚未正式发布，不能宣布正式交付完成**。以上为此前阶段快照；下面的 P4 记录更新其环境、测试和材料状态，不要求用户提供其他 Windows 账号或虚拟机。

## P4 继续执行：Sandbox、当前账号隔离、源码材料与剩余回归（2026-11-01）

本轮没有发布、commit、tag、push、创建 Release 或删除旧产物；没有移动/改名/覆盖真实用户目录，没有更改 Windows 可选功能、服务、驱动或重启。没有生成新产品构建，主候选 1.1.0 / Player 0.0.7 及其已有归档不变。

使用了 systematic-debugging / verification-before-completion 对实际问题和最终证据作核查，没有为审计引入新产品架构。证据目录统一为 `.rc-runtime/release-1.1.0/p4-20261101-audit/`；第三方材料说明为 [1.1.0-third-party-audit.md](docs/release/1.1.0-third-party-audit.md)，机器清单为 [1.1.0-third-party-components.json](docs/release/1.1.0-third-party-components.json)。

### 当前状态

| 项目 | 状态 | 实际范围 |
|---|---|---|
| 剩余 26 项 Rust | PASS | 实际生产候选源树、optimized release、全新无害桩、专属目录；26 PASS / 0 FAIL / 0 ignored |
| 既有定向/Node/Rust/浏览器回归 | 已通过（既有证据） | 原 116 项保留；本轮源码未变，不无意义重跑全部。加本轮 26 项，累计 142 项通过 |
| 既有安装/升级/卸载/运行文件检查 | 已验证但有限制 | 原 17 PASS 保留，范围仍为文件级和独立服务/引擎，不升级为完整 GUI PASS |
| 候选生产 Player 空闲窗口 GUI | PASS（组件级） | 新增 3 项检查：真实 WebView 就绪、原生窗口截图、关闭按钮正常退出；没有打开主程序或媒体，不冒充完整安装播放验收 |
| 随包解释器与 libmpv 独立 probe | PASS（加载/身份） | 实际 Python isolated mode、`-B`；无窗口/媒体/业务库；null 音视频输出；引擎版本/构建参数可查询 |
| Windows Sandbox 可用性 | BLOCKED | Home SKU 不受官方支持，程序不存在；功能状态查询需要管理员，未查得状态，不将未知写成已禁用 |
| 当前账号运行正式主 GUI 的隔离 | BLOCKED | 安装目录能分离，生产 Roaming DB/config 与 LocalAppData WebView 不能通过现有 release 配置隔离 |
| 完整 GUI 的既定 4 项 | BLOCKED | 首启、安装后真实本地/DAV 播放控制、历史/生命周期、历史库 GUI 升级仍未执行 |
| libmpv 精确身份、源码与配方补取 | 已验证但有限制 | mpv/FFmpeg 两份完整上游源码均逐文件通过；实际依赖/最终配置尚未闭合 |
| 完整 GPL 分发材料及许可范围 | BLOCKED | 87 个保守依赖候选项中 84 项缺实际构建 revision，对应源码/许可和第一方适用范围尚需解决 |
| 干净 Windows 上的 Vulkan 前置依赖 | NOT VERIFIED | 直接导入 `vulkan-1.dll`，包内缺该文件，本机借用系统 Loader；独立目录/缩减 PATH 不消除此依赖 |
| 候选包/源码 SHA-256 对应关系 | PASS | 候选 hash 不变，255 个 manifest 源码/资源零差异 |
| 用户文件与暂存区保护 | PASS | Roaming/Local 的 1,854 个受保护文件前后记录一致，`.git/index` hash 不变；Player 所属进程检查为空 |

### Windows Sandbox 与启用条件

实际系统为 **Windows 11 家庭版 中文版 24H2**，10.0.26100.4652，SKU 99，EditionID `CoreCountrySpecific`。注册表 ProductName 仍写 Windows 10 Home China，不能据此误判为 Windows 10；以实际 OS 和 EditionID 共同判断。32 逻辑处理器、约 16 GiB RAM、HypervisorPresent=true；hypervisor 存在时 WMI 暴露的 CPU virtualization=false 不能直接解释为固件虚拟化关闭。

`WindowsSandbox.exe` / `WindowsSandboxClient.exe` 不存在，相关服务未查到；当前进程不是管理员。`Get-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM` 返回需要 elevation，因此 **可选功能自身状态未验证**。Sandbox 官方支持的 Pro/Enterprise/Education 路径不覆盖本机 Home；不采用修改 SKU、旁加载 Sandbox 或其他非支持启用方法。受支持系统若需启用功能，通常需管理员和可能重启；本轮未尝试启用，也未请求重启。证据：`environment.json`。

### 安装与数据路径审计

审计对象是候选实际生成的 `.cargo-target/release/nsis/x64/installer.nsi`、候选 `src-tauri/tauri.conf.json`、主程序/Player Rust、Node 服务和本机缓存的 Tauri 2.12.0 Windows 实现。

| 范围 | 实际路径/行为 | 隔离判断 |
|---|---|---|
| 安装 | NSIS `currentUser`、RequestExecutionLevel user；默认 `%LOCALAPPDATA%/MyCinema`，支持 `/D=`；不是机器级安装器 | 可选独立目录，但不改变产品数据与注册身份 |
| Roaming / AppData | Tauri `app_data_dir()` → `%APPDATA%/com.mycinema.app` | 正式版固定，不能靠伪造环境 APPDATA 隔离 Windows Known Folder |
| 数据库 | `Lumora/database/lumora.db`，同目录可能有 WAL/SHM；调度器与服务使用此库 | release 不读取 `LUMORA_DB_PATH` 覆盖；不能拿独立服务的覆盖能力当作主 GUI 隔离 |
| 配置 | `Lumora/config/player.json`；服务凭据目录从 DB 的相邻 `../config/source-secrets` 派生 | 与正式库共用，不能移动、替换或临时改名 |
| 凭据 | source-secrets 内 DPAPI CurrentUser 密文；可有显式服务 override | 本轮未解密或修改。单独修改 service override 不能隔离整个 GUI |
| 应用缓存/日志 | `Lumora/cache`、`Lumora/logs` 在 setup 中创建；release 未像 debug 那样注册 log 插件 | 即使只开主窗口也会接触正式数据目录 |
| LocalAppData / Roaming 区别 | 主 WebView 默认 `app_local_data_dir()` → `%LOCALAPPDATA%/com.mycinema.app`；localStorage/浏览器缓存属于该 profile | 改 DB 也不能隔离 WebView；候选没配置独立 release dataDirectory |
| 主实例锁 | `Local/com.mycinema.app.single-instance`（Windows 名称使用反斜线） | 安装到别处仍同一身份，不能并行隔离主应用 |
| Player 会话文件 | 正式配置目录下 `player-sessions/<request_id>/`，含 request/session/log/result 与 WebView | 主程序创建，因此仍归正式数据路径 |
| Player 独立 GUI | Rust 显式接受 `LUMORA_P1_WEBVIEW_DATA`，log/result 路径也可显式指定；interactive + 非 integrated 不自动开媒体 | 可证明空闲窗口子集隔离，已实际执行，未借此宣称主 GUI 隔离 |
| 运行文件 | 安装根相对路径 Node、Python、Player、helper、libmpv、migrations | 独立加载通过，但仍依赖系统 DLL / WebView2 / Vulkan |
| 安装注册表 | HKCU `Software/mycinema/MyCinema`、`Software/Microsoft/Windows/CurrentVersion/Uninstall/MyCinema`；默认卸载保留部分产品设置 | 同产品名共用，独立目录不能独立注册。本轮未运行安装/卸载；审计时 product key 存在、uninstall key 不存在 |
| 文件关联/协议 | bundle 未配置关联；NSIS 只有 include FileAssociation.nsh，无关联注册调用 | 没有发现该候选的关联写入；不是把 include 当作注册 |
| Windows 服务/任务 | 候选应用与 NSIS 未发现服务安装或计划任务注册 | 无此产品级安装动作；不泛化为所有第三方 prerequisite 都不会写系统 |
| 自动启动 | 未发现注册 Run/Startup；默认 NSIS 卸载在非更新模式会删除 HKCU Run 的 MyCinema 值（若存在） | 卸载仍有该 HKCU 副作用，本轮未执行；当前值不存在 |
| 快捷方式 | 同名桌面/开始菜单；`/NS` 可以跳过；卸载核对目标再删除 | 只改变安装目录不能全面隔离 |
| WebView2 | NSIS `downloadBootstrapper`，必要时安装共享 prerequisite | 不是产品私有运行时；本轮不调用安装器，不触发 bootstrapper |
| 卸载数据 | 选中 Delete app data 且非更新时，递归删除 Roaming/Local 的 bundle ID 目录 | 严禁在真实 profile 验证该选项；原 17 PASS 仅覆盖默认保留数据路径 |

结论：**当前账号不具备安全运行正式主 GUI 的现成隔离开关**。没有启用 debug 配置冒充 release，也没有做 API hook/二进制补丁、覆盖 Known Folder 注册表或搬走用户数据。四项受限验收继续 BLOCKED，不要求用户提供新账号或 VM。

### 本轮实际执行与问题处理

剩余 Rust 命令（工作目录为候选 source）：

```powershell
# 先 rustc 编译已审阅无害桩，向本次 cargo 编译设置以下三个显式变量：
# STRICT_PLAYER_TEST_STUB、STRICT_PLAYER_TEST_STUB_SHA256、STRICT_PLAYER_TEST_ROOT
$env:CARGO_TARGET_DIR='D:\MyCinema\.cargo-target'
cargo test --offline --release --manifest-path src-tauri/Cargo.toml --lib player_policy::tests:: -- --ignored --nocapture --test-threads=1
```

桩只短暂存活后退出，不解析/打开 argv 媒体、不访问网络、注册表或 GUI。测试只在专属目录造文件、审计记录及内部 junction，不发现/启动真实 PotPlayer，也不清理或终止同名外部进程。26 项全部通过，15 项已有普通 Rust 测试本次被过滤而不是重计数。原有 ignore 属性未改。证据：`harmless_stub.rs`、`run_remaining_rust.ps1`、`rust-26-result.json`、`rust-26-attempt2.stdout.txt` / stderr。首次运行被 Windows PowerShell 的 NativeCommandError 误将普通 cargo stderr 编译进度当作终止错误；修复的仅是测试驱动脚本的 stderr 处理，保留初次日志，不计为通过。

其他必要验证命令：

```text
node .rc-runtime/release-1.1.0/p4-20261101-audit/player_idle_gui.mjs
<随包 python.exe> -B <p4>/probe_runtime.py <p4> <候选 libmpv-2.dll>
python .rc-runtime/release-1.1.0/p4-20261101-audit/verify_sources.py
python .rc-runtime/release-1.1.0/p4-20261101-audit/collect_rust_notices.py
python .rc-runtime/release-1.1.0/p4-20261101-audit/make_deliverables.py
python .rc-runtime/release-1.1.0/p4-20261101-audit/audit_local.py final
```

Player GUI 测试消费与候选 manifest 相同 SHA 的生产版 EXE，启动前删除继承的 LUMORA/WEBVIEW2 配置，再显式设置专属 WebView/log/frontend 路径，interactive 空闲模式无自动开媒体。实际画面已检查，关闭按钮退出码 0，日志无 helper/bridge spawn，后续进程枚举无所属残留。证据：`player-idle-gui/result.json`、`controls.png`、`native-window.png`、`setup.log`、`remaining-player-processes.json`。没有执行此前的 NOT_RUN profile 搬移方案。

本轮未发现剩余 Rust 的产品逻辑失败，未修改生产源码。新查明的 Vulkan 依赖缺口和 GPL/对应源码未闭合均作为未解决门槛保留，没有通过增加超时、吞掉产品错误、跳过断言或复制来历不明 DLL 处理。

### 源码/许可证材料交付与限制

mpv 完整上游源码归档 7,494,230 字节，SHA-256 `562674ce7a0f6ac0681291037abc4c8595e0d1202d86d27eb341113eb7d984ba`；FFmpeg 完整上游源码归档 17,963,570 字节，SHA-256 `c1b0fd16eae5b06838e456ab58924553a94aba087e3ad2e7d983c288003d6f6a`。逐文件 Git blob 核验零差异；实际构建仓库 173 个文件、脚本及补丁亦按 blob 核验。

新增审查包（仅本机，不发布）：`<p4>/Lumora-1.1.0-third-party-audit-materials-NOT-A-RELEASE.zip`，26,910,206 字节，SHA-256 `b1d8f32167f6bffc8c6240d459c6a5b9b9531bfac158add61120e556f47a6128`。650 个清单文件 ZIP 回读/hash 核验通过；无真实用户配置、凭据、数据库、媒体或产品二进制。该包包含已取得的上游源码/配方/补丁/notices/MPL crate，**不等于完整 Corresponding Source**。

重要许可事实：FFmpeg 实际对应配方启用 GPL + version3，精确源码 configure 将其归为 GPLv3-or-later，不能仅写 mpv GPLv2+ 就结束。Python helper 同进程 ctypes 加载引擎的许可范围，以及现有第一方 All Rights Reserved 限制与所需许可的关系仍需明确；没有未经授权改为开源或声称 IPC 自动豁免 GPL。详细文件清单、依赖声明、缺失项目及源码 URL 见第三方审查文档和 JSON。额外材料不在原候选安装包中；未来纳入需新候选归档/重新构建与核验。

### 完整性与下一步

`final-integrity-after-player-gui.json` 确认：255 个 manifest 文件 SHA 全部不变，源码 manifest SHA 仍为 `c283367ea670d7a07a55ff645e49f6c32158cd8b119a007d2ec625a3ce595bb5`；候选包仍是 71,165,896 字节 / SHA `620dd378d0fb0eee80ce6a0d8fcba3181b69895575039003730b5b819bfc4f78`，Authenticode 仍 NotSigned。1,854 个受保护用户文件前后记录完全一致，`.git/index` 仍为 `24567d6263edd4f4d2d120247b6bede4200a21400cdefdd70cc4437c31e537f0`。没有将本轮外部材料补取算作新产品构建。

实际新增/修改：本进度记录、`docs/release/1.1.0-third-party-audit.md`、`docs/release/1.1.0-third-party-components.json`，以及独立 P4 证据目录中的驱动脚本、日志、原生依赖/源码清单、上游材料及审查 ZIP。主项目/Player 业务代码和候选包未改。没有暂存、提交、上传或清理；释放旧产物空间 0 字节。

**本轮已完成安全可执行的剩余回归、Sandbox/隔离审计、独立 Player 空闲 GUI 与材料补取；P4 发布门槛尚未全部通过，暂不建议正式发布。** 后续需要解决主 GUI 的正式数据隔离后再跑四项完整验收、确认 Vulkan 前置/分发方案、取得实际引擎全部对应依赖材料并明确许可范围，再在唯一新候选路径纳入材料并核验构建/hash。本轮不创建 GitHub Release、不发布、不删除任何旧产物。

## P4-D：运行依赖修复与材料收尾（2026-11-01）

本轮工作与证据统一放在 `D:\MyCinema\.rc-runtime\release-1.1.0\p4-d-runtime-closure`（下文 `<p4d>`）。**已完成可安全执行的构建、依赖修复、真实 Player 回归及材料包；发布准入仍 BLOCKED。** 不把 GPL 或主 GUI 未决问题标记为完成。

### 新候选及源码边界

新版本 **Lumora `1.1.0-rc.2` / 内部 Player `0.0.7`**。为保持正式目标 1.1.0 并区分旧候选，采用唯一 prerelease 版本，作为默认 +0.0.1 规则的明确例外。Player 使用已保存的同一生产 EXE/hash，没有重建并复用 0.0.7 版本号。所有产品源码变更在 `<p4d>/source` 的独立副本实施；主工作区历史业务修改不覆盖、不混入新候选。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `<p4d>/artifacts/Lumora_1.1.0-rc.2_x64-setup.exe` | 71,491,542 | `8c972254ea60f0a5278277fbd8725a321f1a1f0dc509a9f36c8ec53530c6ebf7` |
| 安装包内 `app.exe` | 11,140,608 | `dc332cbfec7cd9bb9eb44c5065f768f71bb97a6298a290eadf651d54300c2681` |
| Player 0.0.7 | 9,015,296 | `ce11a272c70e0df14e85fb561e5d6347b55b3b4138ebc622eeb0e3966a1daae6` |
| 本地构建 `vulkan-1.dll` 1.4.313.0 | 733,696 | `fe4523835d5cdcdd5bddba0a8aee94975b0a7201aa59a1e901f1141f9fd09ace` |

安装包与包内主 EXE 的 FileVersion/ProductVersion 均为 `1.1.0-rc.2`，未签名。NSIS 的数值版本为 1.1.0.0，显示/语义版本包含 rc.2；不得作为最终 1.1.0 安装升级验收通过。Tauri 打包临时将 EXE 的 `__TAURI_BUNDLE_TYPE_VAR_UNK` 改为 `..._NSS`；解包主 EXE 与 Cargo 输出逐字节比较仅此 3 字节不同，记录两个 hash，以包内 EXE 为正式核验对象，未手工修改二进制。

### Vulkan 根因、实现和实测

实际加载链：Lumora → Player 原生窗口 → 独立 Python helper → `ctypes.WinDLL(libmpv-2.dll)` → **普通 PE 导入** `vulkan-1.dll`。主 EXE 和 Player shell 无直接 Vulkan 普通/延迟导入；它不是 libmpv 的可选延迟加载。`vo=gpu` / `gpu-api=d3d11` 只能选择渲染器，不能在 Loader 缺失时绕过 Windows DLL 装载失败。原包没有自动回退可解决这一加载错误。

修复采用应用私有 Loader，未复制系统 DLL、安装 GPU 驱动或改系统搜索路径：

- Loader v1.4.313，commit `fb78607414e154c7a5c01b23177ba719c8a44909`，248 Git blob 逐一一致。
- Headers v1.4.313，commit `409c16be502e39fe70dd6fe2d9ad4842ef2c9a53`，84 Git blob 逐一一致。
- 无补丁；MSVC 14.44.35207、Windows SDK 10.0.26100.0、CMake 3.31.6-msvc6、Ninja 1.12.1；Release、静态 CRT `/MT`、UPDATE_DEPS/BUILD_TESTS/LOADER_CODEGEN OFF、USE_MASM ON。完整命令与 configure/build 日志保留。
- Loader 只普通导入 CFGMGR32、KERNEL32、ADVAPI32，无额外第三方 DLL、无延迟导入。Apache-2.0、cJSON MIT、dirent 许可及 Headers 许可原文随包保留。
- 暂存前核验来源版本、commit、DLL hash/大小与 x64 PE；打包到 `player-p0/deps/mpv-dev/`，与 libmpv 相邻，并列入 runtime manifest。

实际验证：

| 场景 | 结果及范围 |
|---|---|
| 原包在进程级排除系统 Loader 搜索时加载 libmpv | FAIL，WinError 126；作为修复前失败证据保留 |
| 新文件在同一搜索隔离下加载 | PASS，实际 Loader 来自相邻目录，mpv_initialize=0 |
| 测试夹具可靠性 | 两组均预加载相同的 Windows/API-set/转发依赖闭包，确认装载前没有 Vulkan；不把夹具缺少 OS 依赖的早期失败计入产品结论 |
| 禁用 Vulkan ICD 驱动发现 | PASS，进程私有 VK_DRIVER_FILES/VK_ICD_FILENAMES 指向不存在文件，vkCreateInstance=-9（无可用驱动），系统驱动不变 |
| 实际暂存生产 Player、本地真实视频 | 10 项 PASS：显示画面、暂停、seek、恢复前进、相邻 Loader、原生截图、停止、DB、正常退出、引擎销毁 |
| 从新安装包解出的生产 Player 重复上述场景 | 同一组 10 项全部 PASS，所有 Node/Python/helper/engine 文件来自解包目录，不依赖开发 Player 路径 |
| 完全没有 Vulkan 安装的干净 Windows | NOT VERIFIED；进程搜索隔离和无 ICD 测试不能冒充干净操作系统 |
| 主程序真实 GUI 无 Vulkan 启动 | BLOCKED，固定正式用户数据目录仍无法安全隔离；只验证了主 EXE 导入表，不声称已运行 |

实测为明确使用 D3D11/D3D11VA，**没有宣称测试了自动后端回退**。测试主机仍有 NVIDIA 驱动；“无 ICD”只通过进程环境隔离。原生截图已人工查看，有实际视频画面。第二次解包运行：workId=1、mediaFileId=1、session=`79418ed7-c972-4eee-850f-e5f2b4f09b64`、started_at/last_played_at=1793522114、1 条历史、33 个唯一事件回执、进度 15.458 秒、confidence=exact、session terminal=1。第一次暂存运行独立库：35 个事件、15.625 秒。未将两份测试库算作用户库；没有模拟引擎成功结果。

### 本轮命令和回归

环境：Windows 11 Home 24H2 / 26100.4652；既有生产 Player 0.0.7、Python 3.14.0、随包 Node 22.22.2；测试驱动 Node 24.21.0；Tauri CLI 2.12.0。Cargo 使用独立 `D:\MyCinema\.cargo-target-p4d-rc2`。

```text
python <p4d>/build_vulkan.py
node tools/prepare_player_runtime.mjs
node --test tests/player-native-runtime.test.mjs tests/player-runtime-build.test.mjs tests/player-integration.test.mjs tests/player-bridge.test.mjs tests/p3-process-ownership.test.mjs
cargo tauri build --bundles nsis --config <release>/local-tools.json -- --offline
cargo test --offline --release --manifest-path src-tauri/Cargo.toml --lib -- --include-ignored --nocapture --test-threads=1
python <p4d>/run_frontend.py
python <p4d>/no_icd_probe.py
python <p4d>/inventory_rc2.py
node <p4d>/player_no_icd.mjs <p4d>/extracted-candidate
python <p4d>/finalize_materials.py
python <p4d>/verify_final.py
```

测试环境变量、实际参数、cwd 和结果见 `run_rc2.py`、`retry_bundle.py`、`run_rust.py`、`run_frontend.py`。**本轮 80 项回归通过**：17 Node（含新增 3 个原生暂存/篡改/来源守卫测试）、41 Rust（含原 26 个 strict 测试）、22 既有前端测试。不是在原 142 上累加重复测试。另有 10 个 Player 实机场景分别在暂存和解包文件上通过，共两轮。

初次 NSIS 下载因独立 target 没有工具缓存而超时；保留失败日志，复制已有 NSIS 缓存到新 target 后第二次生产构建成功。实际 DLL 搜索探针保留了早期缺 OS 转发闭包的夹具失败；真实媒体探针首次错误地试图整文件读入 20.9GB 媒体，已改用 stat 检查，新目录重跑；未改变真实媒体。没有用延长超时、吞掉产品错误或跳过断言伪造通过。

### 实际文件、许可证材料与发布准入

归档读取器 Bandizip bz 7.39 将安装包展开到专属目录，**没有运行安装器**。593 个 File /a 资源与 1 个主程序（共 594 个条目）的大小/hash 全部核对；其中 51 个 EXE/DLL/PYD（含主程序）有导入与来源记录。NSIS 自身插件/生成卸载器另有归档条目，不混入应用原生运行库计数。详见 `candidate.json`、`installer-payload.json`、`native-binaries-final.json`。

新材料包：`<p4d>/Lumora-1.1.0-rc.2-third-party-review-materials-NOT-A-RELEASE.zip`，32,562,708 字节，SHA-256 `4e2b3d25f095f29fb14fe492198f6288aad7dc8e69956ec250ea4e9fe71d180b`。1145 个清单文件 ZIP CRC 回读及逐文件 SHA 核验通过。包含旧材料原样、精确 Loader/Headers 源码、构建参数/缓存/日志、实际二进制清单、随包通知及新补取通知；不含产品二进制、真实用户库、凭据或媒体；**不是完整 Corresponding Source 或正式合规包**。

| 发布门槛 | 判断 |
|---|---|
| 本地 Vulkan Loader 装载缺口 | PASS，修复并经严格进程搜索隔离和真实解包 Player 验证 |
| Loader 源码/构建/许可证材料 | PASS（材料核验），无补丁、精确源码和宽松许可通知齐全；不作法律保证 |
| 新候选生产构建及 SHA 对应 | PASS，独立 rc.2，解包文件逐项核验 |
| 本地真实 Player 控制、状态、历史与资源释放 | PASS（限定独立 Player + 业务 repository/service）；不是主 GUI 安装验收 |
| 原生依赖来源清单 | 已验证但有限制，每个 DLL 有 hash、版本证据等级及源码/许可证映射；不确定项目显式 NOT VERIFIED/BLOCKED |
| 引擎全部 GPL 静态依赖及完整对应源码 | BLOCKED，仍有 84 个保守候选项缺实际构建 revision，不等同 84 个已证明链接的库；缺最终配置、静态链接清单、工具链/sysroot 对应及补丁应用证明 |
| 第一方/GPL 许可范围 | BLOCKED，ctypes helper 同进程加载 GPL 引擎；All Rights Reserved 未更改，需要权利人与许可审查决定 |
| 新增 Rust 通知 | 7 个缺失包精确 VCS 原文已补取并核对 Git blob；selectors 已有准确 MPL crate 与 MPL 文本。7 份新通知在材料包，**未进入已固定的 rc.2 安装包**，后续候选必须纳入 |
| 完整对应源码提供方式 | BLOCKED，目前仅本机材料；未建立符合所选 GPL 分发方式的完整源码交付或要约；不会只用上游链接替代 |
| Python/MS runtime 等间接材料 | 已验证但有限制，libffi/zlib-ng/liblzma build pin 不是精确二进制 provenance；Microsoft 分发条件仍需审查 |
| 主程序首启 | BLOCKED，setup 会创建/迁移固定 Roaming 正式库及配置，WebView 用固定 LocalAppData |
| 安装后主详情页本地/DAV 播放控制 | BLOCKED，独立 Player 子集已推进，主程序固定产品身份未隔离 |
| 安装后主状态/历史/窗口生命周期 | BLOCKED，解包 Player/独立业务库通过，不替代主窗口链路 |
| 历史库通过主 GUI 升级再播放 | BLOCKED，不能对真实用户库试验；也未用新建 schema 10 冒充升级 |
| rc.2 安装/升级/卸载 | NOT VERIFIED；旧候选 17 PASS 仍限旧包/文件级，不自动继承 |
| 全新 Windows 无 Vulkan 环境 | NOT VERIFIED，Windows Home 无官方 Sandbox，未修改功能/重启，也不要求用户提供账号/VM |
| GitHub 发布/旧产物清理 | 未执行（本轮禁止）；本地审查包不是远端归档 |

本轮实际修改的产品文件在 `<p4d>/source`：`package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src-tauri/tauri.conf.json`、`release-component.json`；`tools/prepare_player_runtime.mjs`、新增 `tools/player_native_runtime.mjs` / `tests/player-native-runtime.test.mjs`；新增 `player-p0/deps/vulkan-loader/`、`licenses/Vulkan/`、Rust/运行时额外 notices，更新 `THIRD_PARTY_NOTICES.md`。主工作区只更新本记录和第三方审查文档/JSON；历史业务修改保留。独立候选源码清单 SHA：`24d48f7a2221c6583dd41afc758089fca9754d0e47911c97804a27787c31a459`。

最终 `final-integrity.json`：原包 SHA 仍 `620dd378d0fb0eee80ce6a0d8fcba3181b69895575039003730b5b819bfc4f78`，原 255 个 manifest 文件无差异，Git index 不变，1,854 个受保护用户文件完全相同；新候选解包清单零差异，专属 Player/helper/Node/Python 无残留进程。未移动真实数据、未改系统功能/驱动/注册表、未运行主 GUI/安装器、未暂存/提交/推送/发布、未删旧产物，释放空间 0。

**逐项准入结论：Vulkan Loader 缺口真正修复；新候选构建与独立 Player 实机闭环已验证。P4-D 的许可证收尾仍有明确阻断，P4 整体未完成，不建议进入正式发布。** 下一步是恢复供应方精确依赖材料或进行可锁定源码的受控引擎构建，明确第一方许可范围和源码交付，随后在新唯一候选中纳入全部通知；主 GUI 四项需另行证明数据/产品身份隔离或在可用隔离 Windows 环境验收，不能在当前真实 profile 直接尝试。

## Final formal-build verification (2026-11-02)

The independent final source tree `D:\MyCinema\.rc-runtime\release-1.1.0\final-release-work\source-final-1.1.0` was rebuilt with the production version Lumora `1.1.0` and embedded Player `0.0.7`. The final installer is `Lumora_1.1.0-final_x64-setup.exe`, 50,970,308 bytes, SHA-256 `781941b238edbfad75f3204b0f09ddeeab36c557181d8fc078ba363a6d84d9ed`. The rebuild used the dedicated target `D:\MyCinema\.cargo-target-final-formal`; the earlier wrong-cwd build was not adopted.

Final-package checks passed in a fresh isolated installation directory: app ProductVersion/FileVersion `1.1.0`; 835 installed files; `player-runtime-manifest.json` contains 75 entries and all 75 hashes match; `player-p0/deps/mpv-dev/libmpv-2.dll` is 2,726,400 bytes with SHA-256 `f5ef7ada412747930a7afaee976c7dfc3a32e741e654dd10cdd1b082446abf1e`; no legacy engine DLL was installed. The controlled runtime manifest contains no `D:\MyCinema` or `C:\Users` path; its absolute paths are Windows system DLL import records. Isolated install exit code was 0 and the application was removed by the prior isolated uninstall audit without touching user data.

The final installed Player executable created a native window and exited with code 0 under an isolated WebView/profile directory. This is component-level idle-shell evidence only. The four main installed-GUI checks remain BLOCKED because the current Windows 11 Home environment cannot safely isolate the real Roaming/LocalAppData/registry identity and user database. A clean Windows host with no Vulkan installation remains NOT VERIFIED; the controlled engine has no Vulkan Loader import and D3D11 validation passed in the available environment.

Release assets prepared locally:

- `Lumora_1.1.0-final_x64-setup.exe` — 50,970,308 bytes, SHA-256 `781941b238edbfad75f3204b0f09ddeeab36c557181d8fc078ba363a6d84d9ed`.
- `Lumora-1.1.0-controlled-engine-source-materials.zip` — 281,701,278 bytes, SHA-256 `60c9eea4960d5d15ee1df21378b8c59c7cf5e7db00b50b78f0ed1034904e5310`.
- `THIRD_PARTY_NOTICES.md`, `1.1.0-third-party-materials.md`, and `1.1.0-controlled-runtime-manifest.json` with hashes recorded in `final-release-work/RELEASE_ASSET_MANIFEST.json` and `SHA256SUMS.txt`.

GitHub account authentication is available and `gh release view v1.1.0 --repo DrFUT/Lumora` reports `release not found`. No release commit, tag, push, GitHub Release, or old-artifact deletion has been performed. The 1.0.6 rollback package and rc.2 remain preserved; local cleanup released 0 bytes.

**Publication gate:** the technical package and materials are prepared, but the rights-owner decision in `final-release-work/license-boundary/owner-decision-DRAFT.md` is still unresolved. The draft asks the rights holder to confirm control of the three named first-party Python files and authorize the stated GPL-3.0-or-later exception (or provide the exact alternative licensing decision), plus complete the final LGPL/first-party scope review. This is a legal authorization decision and is not marked PASS by technical testing. Until it is supplied, formal `v1.1.0` publication and remote verification must remain pending.

Final package lifecycle correction: the final installer was also uninstalled from the isolated `formal-final-install` directory with the packaged uninstaller (`/S`), exit code 0; the directory and `app.exe` were removed. This did not touch user data or the production profile.

## Private archive decision (2026-11-02)

The rights-owner decision for the three first-party Python files is **DEFERRED**. No GPL-3.0-or-later grant or exception was added; the existing All Rights Reserved declaration remains unchanged. `owner-decision-DRAFT.md` and its exact SHA-256 inventory are retained for a future review.

The current scope is a private GitHub repository backup and internal use only. It is not a public release or a public licensing-compliance determination. Before any public distribution, delivery of these files to a third party, or expansion of distribution, the ownership and license review must be reopened and completed. The independent licenses and notice/source obligations for libmpv, FFmpeg, Vulkan Loader, Rust/runtime components, and other third-party materials remain applicable and are not waived by private archiving.

Private backup evidence is recorded in `final-release-work/license-boundary/owner-decision-status.json`, `FINAL_RELEASE_STATUS.json`, `RELEASE_ASSET_MANIFEST.json`, and `SHA256SUMS.txt`. No `v1.1.0` public Release or public tag is created. Local cleanup remains preparation-only until private backup hashes are remotely verified; deleted bytes remain 0.
