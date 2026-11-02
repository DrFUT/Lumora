# Lumora 软件内更新

当前实现使用 Tauri 2.12.0、`tauri-plugin-updater` 2.10.1、原生 HTML/CSS/JavaScript 设置页和 Windows x64 NSIS 安装包。更新服务器只提供静态文件，不需要额外服务。

## 静态部署目录

将本地目录映射到你自己的 HTTPS 主机，不要把示例域名直接用于发布：

```text
update/
├── latest.json
├── MyCinema_1.0.1_x64-setup.exe
└── MyCinema_1.0.1_x64-setup.exe.sig
```

客户端清单地址配置在 `src-tauri/tauri.conf.json` 的 `plugins.updater.endpoints`。目前值仍是占位地址；真实域名确定后替换它，再构建发布客户端。运行中的 release 客户端必须使用 HTTPS。开发构建可通过 `LUMORA_UPDATE_ENDPOINT` 临时覆盖 endpoint；这只用于本地验收，不依赖固定开发机路径。

建议为 `latest.json` 返回 `Cache-Control: no-store`（或 `no-cache, must-revalidate`），避免客户端拿到旧版本清单；带版本号的安装包和 `.sig` 文件可设置长期缓存。服务器须支持正常 GET 和准确的 `Content-Length`，不要对 JSON、安装包或签名文件做内容转换。

## `latest.json` 格式

以下字段与 Tauri 静态清单兼容；`sha256` 是 Lumora 在签名验证后对实际下载字节执行的额外检查：

```json
{
  "version": "1.0.1",
  "notes": "修复媒体源导入问题，并改善稳定性。",
  "pub_date": "2026-10-17T00:00:00Z",
  "sha256": "<安装包 64 位小写 SHA-256>",
  "platforms": {
    "windows-x86_64-nsis": {
      "url": "https://<你的域名>/update/MyCinema_1.0.1_x64-setup.exe",
      "signature": "<对应 .sig 文件的完整内容>"
    }
  }
}
```

updater 插件 2.10.1 从 `platforms.windows-x86_64-nsis.url` 和 `.signature` 读取 Windows x64 NSIS 更新，也兼容后备标识 `windows-x86_64`。这里的签名是 Tauri 生成的 `.sig` 文件全文（该文件本身是 Base64 编码的 Minisign 签名文本）；JSON 中不需要另加 `download_url`。`version` 必须是合法 SemVer，且插件只返回高于当前包版本的更新。`pub_date` 若提供必须是 RFC3339 日期；发布规范要求 `notes` 有内容，插件本身允许省略，此时 UI 使用默认说明。

`tools/updater_protocol_check.mjs` 可在上传前校验清单字段、签名内的可信版本注释、`.sig` 与 JSON 一致性，以及本地安装包的 SHA-256。该脚本不替代客户端的密码学签名验证。

## 发布 1.0.1、1.0.2

1. 更新 `src-tauri/tauri.conf.json` 的 `version`；同步 `src-tauri/Cargo.toml` 的 crate 版本，避免构建元数据漂移。运行时显示和 updater 比较的版本来自 Tauri `package_info().version`，插件也使用同一个值。根目录 `package.json` 是前端包元数据，不是 updater 的版本比较来源。
2. 用正式 updater 私钥构建 NSIS 和 updater artifacts：

   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY = '受保护的私钥文件路径'
   $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '私钥密码'
   cargo tauri build --bundles nsis
   ```

   本项目当前 `productName` 为 `MyCinema`，实际产物名称是 `MyCinema_1.0.1_x64-setup.exe` 与 `MyCinema_1.0.1_x64-setup.exe.sig`。本次不更改应用标识和产品名称；清单 URL 必须与实际产物文件名一致。

3. 计算安装包 SHA-256：

   ```powershell
   (Get-FileHash .\MyCinema_1.0.1_x64-setup.exe -Algorithm SHA256).Hash.ToLower()
   ```

4. 将 `.exe` 和 `.sig` 放入服务器 `/update/`。把 `.sig` 文件完整文本复制到 `platforms.windows-x86_64-nsis.signature`，再更新 `version`、`notes`、`pub_date`、`sha256` 和平台 `url`。先上传不可变的版本文件，最后原子替换 `latest.json`。
5. 本地校验，然后从旧版客户端手动检查更新：

   ```powershell
   node tools/updater_protocol_check.mjs latest.json .\MyCinema_1.0.1_x64-setup.exe .\MyCinema_1.0.1_x64-setup.exe.sig
   ```

发布 1.0.2 时重复上述步骤，改用 1.0.2 安装包、签名、版本说明、发布日期、hash 和 URL。服务器文件布局无需变化。

## 真实客户端流程与安全校验

应用启动后，前端在真实 Tauri 运行时静默调用 updater IPC；设置 → 系统 → 软件更新可手动检查。检查、下载、进度读取和版本读取都经 `window.LUMORA.invokeSafe` 到 Rust command，再调用 Tauri updater 插件。

检查请求限时 10 秒，下载限时 15 分钟，连接限时 10 秒；前端等待真实 Rust 结果，避免桥接层默认 15 秒超时让后台下载继续但 UI 已报失败。release HTTP 客户端强制 HTTPS，包括重定向后的请求。debug 本地验收可使用回环 HTTP，这不是生产部署配置。

插件以当前 Tauri `package_info().version` 比较清单版本，只接受更高的 SemVer。用户点击更新后，真实 `Update::download()` 拉取完整包并先验证固定公钥对应的 Minisign/Ed25519 签名；Lumora 随后对返回的同一字节数组计算 SHA-256，并验证签名可信注释中恰有一个版本且与清单版本完全相同。任一下载、签名、hash 或版本检查失败都会在启动安装器之前拒绝更新并清除待安装任务。

这些校验提供的保护：

- 下载中断、服务器不可达、非法 SemVer 或不完整清单：更新失败，当前安装不被触碰。
- hash 不一致、签名错误或签名版本与清单不符：拒绝进入安装器。
- 低于或等于当前版本的清单：由 Tauri 插件的 SemVer 比较拒绝。
- 清单被改写成较高版本并配上旧签名：签名可信注释版本不匹配，拒绝安装。
- 服务器或传输内容被篡改：固定公钥的 Minisign 校验失败；单独改 hash 也会导致拒绝安装。

**安装阶段仍有发布阻断项。** Tauri 2.10.1 Windows 实现会把 NSIS 包写入临时文件，再调用 `ShellExecuteW`，传入默认 `/P /R /UPDATE /ARGS` 参数；源码不检查 `ShellExecuteW` 是否成功，并在调用后退出旧进程。NSIS updater 是原位安装，没有旧文件备份或失败回滚。因此，安装器启动前的校验失败保留旧版，但安装器无法启动或安装中途失败时不能承诺自动恢复。必须先解决并实测安装事务/回滚，不能把当前行为描述为安全回滚。

## 更新签名密钥与代码签名证书

仓库工作区已有本地 updater key material；私钥被 Git 忽略，本次不读取、不导出、不覆盖，也不提交。配置中的公钥目前是测试用途，不可作为生产信任根。生产密钥尚未准备就绪。

正式密钥迁移建议：

1. 在受控发布机上为正式 key 选择一个全新、此前不存在的路径，通过 `cargo tauri signer generate --write-keys <新路径>` 生成，并在交互提示中设置强密码，避免把密码写入命令历史；不要用 `--force`，也不要覆盖现有文件。
2. 给私钥设置强密码，将私钥与密码分开加密备份，至少保留一份离线恢复副本；私钥不得放入仓库、服务器或构建产物。
3. 用 `TAURI_SIGNING_PRIVATE_KEY` 指向私钥文件，并通过 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 提供密码；这正是 Tauri CLI 构建 updater artifacts 读取的环境变量。确认对应公钥后更新 `src-tauri/tauri.conf.json` 的 updater `pubkey`，再使用这把私钥重新构建所有准备首发的客户端。首发前更换 key 不需要迁移用户端；若测试安装包已发给外部用户，切换公钥后他们需手动安装新信任根版本。
4. 发布时只把 `.exe`、`.sig`、`latest.json` 放到静态服务器，绝不上传私钥。

现在已可实现 Tauri updater 的 Ed25519/Minisign 文件真实性校验与 SHA-256 完整性检查，不需要 Windows 代码签名证书。Authenticode 证书以后可用于减少 SmartScreen 未知发布者提示，但它不是 updater 的签名校验前提。

## 当前部署状态

真实域名尚未提供，服务器未部署，配置仍留有占位 endpoint；本说明中的域名仅作格式示例。正式版本发布前，还需确认生产公钥、真实 HTTPS endpoint，并解决与实测安装失败恢复策略。
