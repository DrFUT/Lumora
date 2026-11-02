# Lumora Release 发布前验收（2026-10-17）

本轮仅修复/验收更新恢复。未操作生产签名私钥、生产更新地址、生产服务器或正式发布。本文与原始 JSON/日志共同构成证据，不以此前 fixture 13/13、debug 安装包 18/18 或专项 4/4 代替 Release 结果。

## 当前结论

optimized Release 主套件 **19/19 通过**（2026-10-17 11:03–11:15 UTC，退出码0），包含实际 NSIS 安装、真实应用健康提交、失败回退、完整签名修复与用户数据复验。随后交互完成页专项发现安装锁释放时机问题，已修复并重新构建；最终受影响路径 **7/7 通过、退出码0**。这7项含重复的前置安装和数据检查，不与19项相加充当26个独立用例。历史真实安装迁移和可信 HTTPS 正向下载链路尚未完成，**不能认定全部发布阻塞已解除**。

## 修改范围

| 文件 | 本轮变化 |
|---|---|
| `src-tauri/src/launcher.rs` | 全 payload 文件清单/逐文件 SHA-256；拒绝缺失、篡改和额外文件；完整同版本签名修复；目录隔离与可恢复发布日志；修复失败保持 previous 和有界拒绝状态；增加两项回归测试 |
| `src-tauri/src/bin/lumora-launcher.rs` | 内部安装 helper 失败直接返回错误码，不弹窗阻塞静默安装器和恢复协调器 |
| `src-tauri/nsis/installer.nsi` | 安装期间排他 application.lock；prepare/publish helper；显式完整 payload 修复；统一 ReleaseInstallGuards，在交互完成页及静默 /R 启动前幂等释放安装锁；卸载仅增加安装目录内修复备份清理 |
| `tools/lumora_release_test_build.mjs` | 实际 optimized Release NSIS 构建、独立身份/测试签名/故障 hook、源码与产物指纹 |
| `tools/lumora_release_acceptance.mjs` | 实际 Release 安装/GUI/IPC/SQLite/Windows 进程故障/ACL/修复/安全验收；保留旧用例目录与失败证据 |
| `tools/lumora_release_gui.ps1` | 仅针对测试安装器 PID 操作真实 NSIS 页面；记录按钮事件及安装器窗口截图；不直接替代启动应用 |
| `tools/lumora_release_tls.ps1` | 短期 localhost 测试 TLS 证书准备和精确指纹清理；不生成 updater 生产密钥 |
| `.gitignore` 与 updater 文档 | 新脚本和报告可审查；私钥、安装包与本地证据保持忽略 |

没有修改媒体业务、扫描、播放器、媒体源或 TMDB 逻辑。当前工作区的其他既有未提交变更不属于本轮新增。

## Release 构建及证据边界

命令（工作目录为项目根）：

```powershell
node tools/lumora_release_test_build.mjs *> .rc-runtime/release-acceptance/build-final2.log
node tools/lumora_release_acceptance.mjs *> .rc-runtime/release-acceptance/runtime-final.log
```

脚本实际运行 `cargo tauri build --bundles nsis --config <隔离配置>`，没有 `--debug`，产物为 optimized Release。身份 `com.lumora.release-acceptance`，产品名 `Lumora Release Acceptance`，测试公钥及 HTTPS loopback 地址。版本分别 1.0.0/1.0.1。NSIS 使用正式默认模板，测试配置加 zlib 压缩、currentUser、受控失败 hook；没有替换 payload 为 fixture，没有关闭 Release HTTPS 验证，也没有给 Release 加 debug 数据目录或崩溃后门。这是正式源码的隔离身份 Release 安装包，**不是生产公钥/生产地址的可发布安装包**。

主套件批次源码联合 SHA-256：`f9db22f870f824db8381e05875a5d8cf3d046d83d978ae6e690b1208cb1d1c3c`。该批次指纹见 `.rc-runtime/release-acceptance/package-build-main19.json`。下表为主套件包，后续完成页修复批次另列，不能把19/19当作后续源码全部重跑。验收开始再次核对源码与两个包。正式 `tauri.conf.json` 的产品版本/公钥没有被测试配置覆盖写回。

| 安装包 | SHA-256 |
|---|---|
| `1.0.0.exe` | `ff762ed2ab7cb7ee0e4be168305014d5ea2dc612c39722ddae77c06112986d1c` |
| `1.0.1.exe` | `fd533bc1c13bc9cb1d267ead007dbd98178daafcde064a43ebfba6fb0c55d9ad` |

每包约 36.83 MiB（测试 zlib 设置），不代表生产 LZMA 包体积。构建只有既有 unused `discover_scan` 和 linker stdout 警告。

完成页锁修复后的最终构建命令：

```powershell
node tools/lumora_release_test_build.mjs *> .rc-runtime/release-acceptance/build-gui-lock-fix.log
$env:LUMORA_RELEASE_CASE='signed package apply|full payload signed repair: missing|NSIS /R|interactive NSIS|uninstall and reinstall'
node tools/lumora_release_acceptance.mjs *> .rc-runtime/release-acceptance/runtime-gui-lock-fix.log
```

两个最终 Release 包已构建成功，构建命令退出0。最终源码联合 SHA-256：`134cd0d40fcc8c2511a2438732ee65a3f72597f9b2481a93b020f381ea3db6b9`；完整来源列表、各版本独立 Launcher/app hash 位于 `package-build.json`。

| 最终安装包 | SHA-256 |
|---|---|
| `1.0.0.exe` | `9313a1df1340294334b02c737ef244a403062e96b1b04599cb4ba51807f0fe51` |
| `1.0.1.exe` | `0eccf3788b070cf7823fea6788cc991a140ed50cbfd374542ed745fa5a4481c8` |

本轮最初的包指纹验收失败：Tauri 在 NSIS 内把 `__TAURI_BUNDLE_TYPE_VAR_UNK` 改成 `NSS`，随后恢复构建目录的 EXE。测试工具原先比较了未 patch 的 hash，现已按 bundler 行为计算打包 hash。失败日志/JSON 保存在 `runtime-initial-fingerprint-failure.log` 和 `release-results-initial-fingerprint-failure.json`，不是产品签名绕过。

启动故障初次注入太晚，候选已健康提交才被杀，测试失败。已改为启动前预置 Windows 路径限定 watcher，捕获新版本 PID 后立即 Kill/NtSuspendProcess；首次日志保留于 `runtime-first-pass.log`、`release-results-first-pass.json`。最终结果单独记录，不覆盖这些失败。

## 完整 payload 修复与安全边界

安装布局增加：

```text
<安装根>/app.exe                    稳定 Launcher
<安装根>/versions/<version>/        独立完整 payload
  .complete                        纯版本标记，兼容之前 Launcher
  .sealed                          要求逐文件校验
  .payload.json                    version + files{相对路径:SHA256}
<安装根>/.staging/<version>/        未发布 payload
<安装根>/.damaged/<pid>-<timestamp>  修复前目录，保留原始字节
<安装根>/payload-swap.json          同版本目录替换的恢复日志
```

普通启动枚举 sealed 目录的全部文件，拒绝 symlink，验证文件集合、逐文件 hash 和版本；缺失或变化时不启动该目录，有健康 previous 则回退。不存在可用版本时返回错误2、保留 Launcher/所有版本/数据，并提示使用可信安装包修复。坏候选不会在普通启动中无限重试。

完整修复使用明确请求，不在后台擅自重装：

```powershell
& '<安装根>\app.exe' --lumora-repair '<已下载的签名安装包.exe>' '<repair-job.json>'
```

job 的准确结构：

```json
{"version":"1.0.1","sha256":"<64位SHA256>","signature":"<原始安装包.exe.sig全文>"}
```

实际协调器先用构建时固定公钥验证安装包 Minisign 签名、SHA-256 与签名 trusted comment 中的 `version:`；拒绝低于活动版本的 repair。只有显式 repair 允许相同版本，正常更新仍拒绝重放/降级。验证后的原始字节写入 `.updates`，执行 NSIS `/S /UPDATE /NS /REPAIRPAYLOAD /D=<根>`。下载、签名、hash 和版本绑定边界未改变。

NSIS 持有 installation/application 锁，先将全部文件写入新 staging，再生成清单、sync 标记。写入持久化 journal → 将原目录 rename 到 `.damaged` → 将完整 staging rename 到版本目录 → 清理 journal。目录 rename 使用 Windows `MoveFileExW(WRITE_THROUGH)`；原目录从不先删除。中断时下次 Launcher/安装 helper 根据 journal 恢复被隔离的原目录或完成已发布目录的恢复。坏 journal/缺少两份目标均安全停止并提示修复，不猜测。

随后仍按正式健康协议：实际前端初始化和数据库 IPC 成功，token/version/PID 匹配，存活3秒；45秒超时或退出回退。持久化 pending → 健康 → active 提交；修复同一 active 时保留原 previous，不把 previous 改成自身。失败候选写入 rejected，旧版本保留。

清单由已经验证的安装器提取后生成，作用是检测安装文件损坏/篡改，**不能抵抗能同时改写 Launcher、清单和所有安装文件的本地管理员**；不把清单本身称为独立数字签名。此前未 sealed 的安装仍走兼容完成标记和健康检查，无法事后证明原始字节真实性，需签名完整修复才能获得清单。

旧稳定 Launcher 不会由普通版本安装自动替换，旧代码也不具备本轮 repair CLI。迁移到本轮 Launcher 的明确离线修复入口是停止该安装全部进程后运行可信独立安装器：

```powershell
& '<可信安装器.exe>' /S /REPAIRLAUNCHER /REPAIRPAYLOAD '/D=<原安装根>'
```

Launcher 原子替换失败保留旧入口；离线安装器的可信来源/发布签名必须由操作人确认，不将直接执行 EXE 描述为自动 Minisign 验证。正式迁移验收仍见下文，不宣称旧 Launcher 已自动获得新能力。

## Release 实际运行结果

所有安装/启动用例使用实际 Release 包与 WebView2/真实 IPC，非 mock。安全 apply 用例从已经签名的真实包进入独立 Launcher 的 job/handoff 入口，**没有经过网络下载 UI**；只证明签名安装→健康/回退链路，不能称为完整 HTTPS 下载→安装 E2E。

| # | 主套件用例 | 结果与证明范围 |
|---:|---|---|
| 1 | 全新安装、启动、源码/包/Launcher/payload 指纹 | 通过，实际 Release/NSIS/前端/数据库 |
| 2 | 稳定 APPDATA 和用户数据种子 | 通过，真实 SQLite 与 IPC，合成数据 |
| 3 | 服务器不可达、不可信 HTTPS | 通过，仅真实负向请求，旧版可用 |
| 4 | 签名 apply → 安装 → 健康 → 活动版本切换 | 通过，active=1.0.1、previous=1.0.0，旧文件 hash 不变 |
| 5 | 候选资源篡改 | 通过，真实文件修改后在进程创建前拒绝，旧版可用 |
| 6 | 文件缺失后的完整签名修复与重复请求 | 通过，原损坏目录保留，实际应用健康 |
| 7 | 文件篡改后的完整签名修复与重复请求 | 通过，原损坏目录保留，实际应用健康 |
| 8 | 新版启动即终止 | 通过，实际 OS Kill PID8616，自动回退1.0.0并拒绝坏候选 |
| 9 | 新版健康超时 | 通过，实际 NtSuspendProcess PID6964，超时后自动回退 |
| 10 | pending 切换时终止协调器 | 通过，实际 kill，下次启动回退旧版 |
| 11 | 安装写入后磁盘不足错误 | 通过，受控 NSIS exit112，**不等同真实满盘** |
| 12 | 新版本目录权限拒绝 | 通过，真实 Windows 写 ACL 拒绝，旧版恢复 |
| 13 | 写入 staging 后终止安装器 | 通过，实际 kill，下一次启动旧版 |
| 14 | 两个状态槽均损坏 | 通过，安全停止后明确人工选1.0.0修复；非自动恢复 |
| 15 | active 缺失、全部版本损坏、重复启动与签名修复 | 通过，先回退，再有界停止，根 Launcher 保留，修复后启动 |
| 16 | 完整修复目录发布中断 | 通过，受控磁盘 journal 快照；非断电，下一次启动恢复 |
| 17 | 静默 NSIS /R 启动 | 通过，安装器退出前经根 Launcher 启动并健康 |
| 18 | hash、签名、版本绑定、降级拒绝 | 通过，实际 Release Launcher 拒绝4种修复请求，活动版继续可用 |
| 19 | 快捷方式目标、卸载、重装及数据保留 | 通过，两个目标为根 Launcher；实际卸载/重装。真实点击另见交互专项 |

主套件19/19是本轮实际执行结果，没有复用历史 fixture/debug 计数。没有执行物理重启；“下次启动恢复”指杀进程后的实际再次启动。

原始证据：`.rc-runtime/release-acceptance/release-results.json`、`runtime-final.log`、`cases/<case>/launcher.log`、`watch-*.json`、`release-baseline.png`、`release-upgraded.png`。测试旧目录通过 rename 保留在 `previous-cases`，不会混用为最终结果。

### 交互完成页发现的问题与复验批次

真实交互 NSIS 完成页 `RunMainBinary` 调用早于 `.onInstSuccess`。之前仅在 `.onInstSuccess` 释放排他锁，导致存在旧状态的安装在完成页启动时返回 `already running; no state change`，实际前端未启动。证据：`gui-final.log`、`release-results-gui-install-lock-failure.json` 和 `cases/gui-finish-1792236292952/launcher.log`。已将释放逻辑提取为幂等 `ReleaseInstallGuards`，在两条启动路径调用；没有修改健康检查或放松锁保护的安装写入阶段。

此前自动化也出现过隐藏窗口无法点击、BM_CLICK 在完成页无效，以及对不存在的安装根使用 `/UPDATE` 却期待创建快捷方式的测试前置错误。分别保留 `gui-original.log`、`gui-visible.log`、`gui-command.log` 及对应失败 JSON，不计通过。现 helper 使用真实窗口 WM_COMMAND 按钮事件，保存安装器自身截图；先在同根安装旧版，再交互升级，最后实际通过桌面与开始菜单 `.lnk` 启动并复验 IPC/健康/数据，未由测试脚本直接启动主程序替代。

最终针对性运行覆盖全新安装/指纹、用户数据、签名升级、完整修复、静默 /R、交互完成页/两个快捷方式及卸载重装；结果单独保存在 `release-results-focused.json`，不将主套件19/19套用到最终改动后的所有故障。

**最终批次7/7通过，命令退出0**。11:30:26 UTC 实际点击完成页，随后该安装的 Launcher 日志记录：PID37012 启动并健康提交1.0.1、previous=1.0.0；桌面链接再次启动 PID37376 并健康；开始菜单链接启动 PID29188 并健康。证据目录 `cases/gui-finish-1792236614606/launcher.log`，按钮事件 `gui-finish-1792236618184.json` 和同名 `.json.png` 截图。两个 `.lnk` 实际目标均为该根目录 `app.exe`；三次启动均通过实际版本 IPC 和数据读取，不以进程创建成功代替健康确认。

| 最终代码针对性复验 | 结果 |
|---|---|
| 全新安装、启动、产物指纹 | 通过 |
| 稳定 APPDATA/真实数据库种子 | 通过 |
| 签名1.0.0→1.0.1升级和健康提交 | 通过 |
| 完整缺失 payload 修复及重复修复 | 通过 |
| 静默 NSIS /R 启动 | 通过 |
| 交互完成页启动、桌面及开始菜单实际启动 | 通过 |
| 卸载、重装、用户数据保留 | 通过 |

## 历史安装兼容性：未执行真实运行迁移

已保留并实际计算 hash：

| 真实存在的本地旧产物 | 字节 | SHA-256 |
|---|---:|---|
| `historical/MyCinema_1.0.0_x64-setup.exe` | 24877363 | `fc4b8cf9f23aea6e3e82e2156f43e540f993ce1f7a8cd5cad25bc0225c800c6e` |
| `.rc-runtime/Lumora-RC-windowrails-production.exe` | 10702848 | `f3f35a42e9342e20f4c008245b91ab686baba6d50ecc3553092f1cc8a358e6e9` |

旧 `.rc-runtime/formal-install` 中 service/runtime/repository/scanner/migrations 都为0个实际文件，不能作为完整历史安装。已删除拟使用这些残留目录的测试，未计通过。`historical-evidence.json` 保存库存与 hash。现有发布报告 `docs/release/PUBLIC_RELEASE_FINAL_REPORT.md` 记录的是源码公开、无 Release/发行二进制；无法证明这些本地 EXE 曾正式发给用户。

旧安装器使用日常产品注册表/快捷方式及原 app identifier；当前没有独立 Windows 用户/VM，直接运行可能读写日常数据库并覆盖卸载入口。因此没有运行，不以新源码重建旧布局或 fixture 代替。以下全部 **未执行**：真实历史安装→新布局、旧快捷方式、历史配置/数据库/媒体路径、迁移中断、历史回退及历史卸载。需在独立 Windows 用户/VM 使用实际分发过的包与脱敏旧数据库补验。

源码保留迁移路线：快照旧 EXE 和已知资源到 `versions/<old>`，保留 `legacy-entry.exe`，原子提升根 Launcher，保持原 APPDATA；snapshot 后通过 `.legacy-layout` 恢复根提升。旧二进制没有健康 IPC，仅有旧目标存活检查，不能当作新候选健康确认。**legacy snapshot 复制中途失败仍明确安全停止，需原可信安装器修复，尚未实现自动续拷，也未通过历史运行验证。**

## 用户数据与未覆盖边界

测试固定身份的实际数据根：`%APPDATA%/com.lumora.release-acceptance/Lumora`。通过实际 SQLite 与 IPC 验证 library 名称/媒体根路径、播放位置321/3600秒、播放器设置及 `PRAGMA integrity_check=ok`。回退、修复、卸载和重装均不迁移或回滚这份数据。合成 ID9292 的脱敏数据用于回归；没有播放真实媒体、运行全库扫描或验证未来不兼容 schema 的回退。未访问/删除日常用户媒体库。

Windows 证书信任导入返回 `ERROR_CANCELLED (1223)`，未建立可信 localhost HTTPS。测试证书按唯一指纹 `5956CA54603062ABAE32AD5AF1B4EF295B591ADD` 从 CurrentUser My/Root 清理；未修改任何生产 updater 私钥。正向 Release HTTPS 清单→下载→进度→安装仍 **未执行/环境阻塞**；离线、TLS拒绝和签名 apply 分别记录，不合并冒充全链路。

其他边界：磁盘不足为真实文件写入后的 NSIS 受控 exit112，未填满系统盘；目录发布恢复为受控持久化中断快照，非断电；kill/suspend/ACL 是实际 Windows 操作；未做物理重启/电源中断、perMachine/UAC、多用户、多卷/网络文件系统、未来 schema 降级、长期磁盘回收。`.damaged` 和已知版本暂不自动删除，修复重复会增加磁盘占用。两个状态槽同时损坏需操作者明确选择可信完整版本修复；不是自动推断。

## 回归命令及结论

- Launcher 单测：`cargo test --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target --bin lumora-launcher launcher::tests`，9/9，`unit-tests.log`（包括新增文件清单和修复 journal；不是 Windows 安装 E2E）。
- 协议脚本：`node --test tools/updater_protocol_check.test.mjs`，3/3，`protocol-tests.log`；不是客户端真实下载证据。
- UI：`npx playwright test tests/updater.spec.ts --workers=1`，2/2，`ui-tests.log`；mock UI 回归，不是 Release IPC E2E。
- 本轮没有重复完整旧 fixture/debug E2E，以最终 Release 安装包结果单独验收。
- 最终 `node --check` 两个新 `.mjs` 工具、`git -c core.whitespace=cr-at-eol diff --check` 均退出0。安装模板修复后两个 optimized Release 重新构建成功，Launcher/UI/协议源码在此前回归后没有变化，未无故重复这些测试。
- `node .rc-runtime/release-acceptance/final-check.mjs` 再次核对最终源码联合指纹、两个安装包 hash、主19/19与专项7/7 JSON，退出0；结果 `final-artifact-check.json`。19项仍对应归档的主批次，7项对应最终指纹。
- 收尾 `environment-final.json`：该 Release 测试目录下无残留运行进程、测试证书指纹在 CurrentUser My/Root 均无残留、权限拒绝用例 staging 无 Deny ACE。测试安装目录、APPDATA 合成数据及失败证据保留，不删除已知可用测试版本或日常数据。

## 剩余发布门槛

1. 在有系统信任证书的隔离 HTTPS 测试服务上补齐 Release 从检查、下载、进度到安装、重启的正向链路；不能关闭 TLS 或依赖 debug HTTP。
2. 获得实际曾分发的旧安装包/入口/脱敏数据，并在独立用户或 VM 完成历史迁移、失败恢复、快捷方式和卸载验收；若从未分发二进制，可确认首发，不声称历史兼容已验证。
3. 旧 Launcher 的修复迁移、snapshot 中断恢复仍需上述旧环境验收。没有生产密钥准备就绪的结论，没有对生产证书、HTTPS 地址或最终包签名作假设。

可以继续准备静态服务器配置草案，但本轮 **不进入生产配置或发布执行**。全部验收通过前不能宣布正式发布就绪；本阶段结束等待审查。
