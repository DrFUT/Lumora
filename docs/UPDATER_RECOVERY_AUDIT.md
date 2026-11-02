# Lumora updater 安装失败恢复专项审计

日期：2026-10-17  
范围：Tauri 2.12.0、`tauri-plugin-updater` 2.10.1、Windows x64 NSIS。只审计自动更新安装阶段，不改变媒体库、扫描或播放器。

## 结论

本阶段没有把未经证明的回滚器接入产品。当前更新仍使用 Tauri 官方 NSIS 原位安装，**安装失败恢复不通过发布门槛**。NSIS 在安装目录中依次写入 `app.exe`、资源、外部文件、卸载器和注册表；它没有事务日志、旧文件快照或回滚协议。更新插件在 Windows 上解压安装包后调用 `ShellExecuteW`，不检查返回值，随后立即 `std::process::exit(0)`。因此主进程退出并不表示安装器已经启动或安装成功。

## 实际调用链

`prototype/app.js` 调用 `updater_check` / `updater_install`；`src-tauri/src/lib.rs` 通过 `app.updater_builder()` 请求 `latest.json`，使用插件的 Minisign/Ed25519 公钥验证签名，再对实际下载字节计算 SHA-256，并检查签名注释中的 `version:<manifest version>`，最后调用 `pending.update.install(bytes)`。

插件 2.10.1 的 Windows NSIS 路径生成 `/P /R /UPDATE /ARGS` 参数，`/R` 由 NSIS 在成功安装后启动 `$INSTDIR\\app.exe`。NSIS 的 `CheckIfAppIsRunning` 会先请求 Restart Manager 关闭旧进程，安装段随后原位覆盖文件；成功回调才执行 `RunAsUser` 重启。没有等待安装状态或新版健康确认。

Windows x64 平台标识是 `windows-x86_64-nsis`。清单当前结构仍为：

```json
{
  "version": "1.0.1",
  "notes": "...",
  "pub_date": "2026-10-17T00:00:00Z",
  "sha256": "<64 lowercase hex>",
  "platforms": {
    "windows-x86_64-nsis": {
      "url": "https://<host>/update/MyCinema_1.0.1_x64-setup.exe",
      "signature": "<base64 Minisign signature>"
    }
  }
}
```

SHA-256 确实在真实更新链中执行：下载的 27,018,257 字节在 `updater_install` 中重新哈希；故意错误的清单 hash 被拒绝，且 EXE 原 hash 不变。插件先验签，再由应用执行 SHA-256 和签名版本绑定检查。测试公钥只存在于隔离 E2E 配置；正式配置和现有私钥没有被读取、覆盖或替换。

## 方案评估

保留 NSIS 并增加独立协调器可以保留安装包和用户入口，但需要协调器位于安装目录之外，持久化快照/状态，等待旧进程退出，启动安装器，检测安装结果，启动新版并等待健康确认，失败时恢复完整资源、卸载器和注册表，并在协调器自身崩溃或重启后继续处理。原位覆盖在恢复期间仍受文件锁、权限、磁盘空间和断电影响；只增加 helper、退出码检查或 `RunOnce` 不能提供原子恢复。

版本目录切换（每版一个目录，稳定 launcher 原子切换活动目录）能把新版本写入旧目录之外，失败时保留旧目录，恢复边界更清楚；但它需要重做 NSIS 布局、launcher、快捷方式、卸载和升级路径，属于明显更大的发布架构改动。当前以“不重写已有实现”为边界，未实施任一方案。

## 故障注入结果

测试脚本：`tools/updater_recovery_audit.mjs --isolated-fault-injection`。所有目录位于 `.rc-runtime/updater-recovery-audit`，产品标识为隔离的 `com.lumora.updater-e2e`；没有使用日常安装目录或生产密钥。

| 故障 | 结果 | 自动恢复 | 用户动作 |
|---|---|---:|---|
| 安装器不可启动 | `spawn UNKNOWN`；旧文件清单完整，1.0.0 IPC 烟测通过 | 否 | 重新启动旧版 |
| 安装器在写文件前退出 | 真实 NSIS fixture 返回 42；旧文件完整，旧版可启动 | 否 | 重新启动旧版 |
| 真实安装中途写入后退出 | 真实模板 fixture 已实际改写资源；NSIS 没有恢复日志或快照 | 否 | 手动重装旧版；产品不能保证可启动 |
| 安装器进程中途终止 | 当前产品没有独立协调器；未将未完成任务持久化 | 否 | 手动重装/恢复 |
| 新文件写入失败（共享冲突） | NSIS 错误范围取决于发生位置；没有跨文件回滚 | 否 | 手动重装 |
| ACL 权限不足 | 可模拟单文件拒绝；没有事务恢复 | 否 | 修复权限后手动重装 |
| 磁盘空间不足 | 未在真实磁盘配额上注入；不能声称通过 | 否 | 清理空间后手动重装 |
| 更新期间主进程异常退出 | 下载阶段没有安装器写入，旧文件保持；安装阶段由 NSIS 接管 | 否 | 启动旧版或手动修复 |
| 安装完成但新版不能启动 | NSIS 可能已写完文件并执行 `/R`；没有健康确认或自动回退 | 否 | 手动重装旧版 |
| 服务器不可达/下载中断/hash/签名错误 | 已由真实 Tauri E2E 验证，旧 EXE 不变 | 不适用 | 稍后重试 |

“真实 NSIS 中途写入”使用生成的 Tauri NSIS 模板和实际安装资源，不是只返回错误码的 fixture。一次扩展测试在生成被 `makensis` 卡住后终止；该次不计为通过，也不改变上述结论。

## 已通过的回归检查

* `cargo check --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target`：通过（仅既有 `discover_scan` 警告）。
* `cargo test --offline --manifest-path src-tauri/Cargo.toml --target-dir .cargo-target updater_tests`：3 通过。
* `node --test tools/updater_protocol_check.test.mjs`：3 通过。
* `npx playwright test tests/updater.spec.ts --workers=1`：2 通过。
* 既有真实 Windows Tauri E2E：正常 1.0.0 → 1.0.1 NSIS 更新、`/R` 自动重启、版本/`channel_list`/`library_list` 烟测以及下载、hash、签名、降级和断网拒绝均通过；它不证明安装回滚。

## 当前状态与后续门槛

生产密钥、真实 HTTPS 域名和服务器没有在本阶段准备或部署。没有修改正式 updater 公钥，也没有生成新的生产密钥。当前不能进入正式发布阶段：必须先选定并实现可证明的恢复架构。

推荐下一阶段先做版本目录切换的最小 spike：稳定 launcher + 版本目录 + 持久化切换状态，在隔离安装中注入进程终止、ACL 拒绝、磁盘不足和新版健康失败，再决定是否替换 NSIS 原位更新。若坚持 NSIS 原位安装，则需要独立签名协调器、完整安装树快照、原子状态日志和重启后恢复入口；在这些机制经过真实 Windows 故障测试前，不应宣称“安装失败恢复通过”。
# 后续隔离恢复实现

本审计结论对应的隔离 Launcher 实施和真实 Windows 故障注入见 [`UPDATER_RECOVERY_IMPLEMENTATION.md`](UPDATER_RECOVERY_IMPLEMENTATION.md)。该实现尚未接入正式 NSIS 原位安装链路。

